import type {
  AgentpayConfig,
  CreateCheckoutInput,
  CreateCheckoutResult,
} from "./types";
import { resolveStripeClient } from "./stripe-client";

export async function createAgentCheckout(
  config: AgentpayConfig,
  input: CreateCheckoutInput,
): Promise<CreateCheckoutResult> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error("agentpay: amount must be greater than zero");
  }

  const currency = input.currency ?? config.defaultCurrency ?? "GBP";
  const amountMinorUnits = Math.round(input.amount * 100);
  const metadata = input.metadata ?? {};

  const session = await config.storage.createCheckoutSession({
    status: "PENDING",
    amountMinorUnits,
    currency,
    agentName: input.agentName,
    metadata,
  });

  const stripe = resolveStripeClient(config.stripe);
  const stripeMetadata = serializeMetadata({
    sourceType: "AGENT",
    agentName: input.agentName,
    checkoutSessionId: session.id,
    ...metadata,
  });

  const stripeSession = await stripe.checkout.sessions.create({
    mode: "payment",
    submit_type: "donate",
    payment_intent_data: { metadata: stripeMetadata },
    metadata: stripeMetadata,
    line_items: [
      {
        price_data: {
          currency: currency.toLowerCase(),
          product_data: { name: config.stripe.productName },
          unit_amount: amountMinorUnits,
        },
        quantity: 1,
      },
    ],
    success_url: `${input.successUrl}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.cancelUrl}?session_id={CHECKOUT_SESSION_ID}`,
  });

  await config.storage.updateCheckoutSession(session.id, {
    stripeSessionId: stripeSession.id,
    status: "OPEN",
  });

  if (!stripeSession.url) {
    throw new Error("agentpay: Stripe did not return a checkout URL");
  }

  return {
    checkoutUrl: stripeSession.url,
    checkoutSessionId: session.id,
    stripeSessionId: stripeSession.id,
  };
}

function serializeMetadata(metadata: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (value === undefined || value === null) continue;
    out[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return out;
}
