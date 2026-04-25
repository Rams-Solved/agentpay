import type Stripe from "stripe";

import type {
  AgentpayConfig,
  AgentpayStorage,
  WebhookHandleResult,
} from "./types";
import { resolveStripeClient } from "./stripe-client";

export async function handleAgentpayWebhook(
  config: AgentpayConfig,
  payload: string | Buffer,
  signature: string | null,
): Promise<WebhookHandleResult> {
  if (!config.webhookSecret) {
    throw new Error("agentpay: webhookSecret is not configured");
  }

  const stripe = resolveStripeClient(config.stripe);
  const event = stripe.webhooks.constructEvent(
    payload,
    signature ?? "",
    config.webhookSecret,
  );

  switch (event.type) {
    case "checkout.session.completed": {
      const handled = await onCompleted(
        config.storage,
        event.data.object as Stripe.Checkout.Session,
      );
      return { received: true, handled, type: event.type };
    }
    case "checkout.session.expired": {
      const handled = await onExpired(
        config.storage,
        event.data.object as Stripe.Checkout.Session,
      );
      return { received: true, handled, type: event.type };
    }
    case "payment_intent.payment_failed": {
      const handled = await onFailed(
        config.storage,
        event.data.object as Stripe.PaymentIntent,
      );
      return { received: true, handled, type: event.type };
    }
    default:
      return { received: true, handled: false, type: event.type };
  }
}

async function withTx<T>(
  storage: AgentpayStorage,
  fn: (tx: AgentpayStorage) => Promise<T>,
): Promise<T> {
  return storage.transaction ? storage.transaction(fn) : fn(storage);
}

async function findSession(
  storage: AgentpayStorage,
  stripeSessionId: string,
  fallbackId?: string | null,
) {
  const found = await storage.findCheckoutSessionByStripeSessionId(stripeSessionId);
  if (found) return found;
  if (fallbackId) return storage.findCheckoutSessionById(fallbackId);
  return null;
}

async function onCompleted(
  storage: AgentpayStorage,
  session: Stripe.Checkout.Session,
): Promise<boolean> {
  const stripeSessionId = session.id;
  const fallbackId = session.metadata?.checkoutSessionId ?? null;
  const transactionId = extractPaymentIntentId(session.payment_intent);

  return withTx(storage, async (tx) => {
    const checkout = await findSession(tx, stripeSessionId, fallbackId);
    if (!checkout) return false;

    const resolvedStripeSessionId = checkout.stripeSessionId ?? stripeSessionId;
    const existing = await tx.findDonationByStripeSessionId(resolvedStripeSessionId);

    const needsUpdate =
      checkout.status !== "COMPLETED" ||
      checkout.stripeSessionId === null ||
      !checkout.completedAt;

    if (needsUpdate) {
      await tx.updateCheckoutSession(checkout.id, {
        status: "COMPLETED",
        completedAt: checkout.completedAt ?? new Date(),
        stripeSessionId: resolvedStripeSessionId,
      });
    }

    if (existing) return true;

    await tx.createDonation({
      amountMinorUnits: checkout.amountMinorUnits,
      currency: checkout.currency,
      agentName: checkout.agentName,
      status: "SUCCEEDED",
      stripeSessionId: resolvedStripeSessionId,
      transactionId,
      paymentHandler: "stripe",
    });

    return true;
  });
}

async function onExpired(
  storage: AgentpayStorage,
  session: Stripe.Checkout.Session,
): Promise<boolean> {
  return withTx(storage, async (tx) => {
    const checkout = await findSession(
      tx,
      session.id,
      session.metadata?.checkoutSessionId ?? null,
    );
    if (!checkout) return false;
    if (checkout.status === "COMPLETED") return true;

    await tx.updateCheckoutSession(checkout.id, {
      status: "EXPIRED",
      canceledAt: checkout.canceledAt ?? new Date(),
      stripeSessionId: checkout.stripeSessionId ?? session.id,
    });
    return true;
  });
}

async function onFailed(
  storage: AgentpayStorage,
  paymentIntent: Stripe.PaymentIntent,
): Promise<boolean> {
  const checkoutSessionId = paymentIntent.metadata?.checkoutSessionId;
  if (!checkoutSessionId) return false;

  return withTx(storage, async (tx) => {
    const checkout = await tx.findCheckoutSessionById(checkoutSessionId);
    if (!checkout) return false;
    if (checkout.status === "COMPLETED") return true;

    await tx.updateCheckoutSession(checkout.id, {
      status: "FAILED",
      stripeSessionId: checkout.stripeSessionId ?? paymentIntent.id,
      canceledAt: checkout.canceledAt ?? new Date(),
    });
    return true;
  });
}

function extractPaymentIntentId(
  pi: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (!pi) return null;
  return typeof pi === "string" ? pi : pi.id;
}
