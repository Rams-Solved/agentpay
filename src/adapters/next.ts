import { NextResponse } from "next/server";

import { createAgentCheckout } from "../create-checkout";
import { handleAgentpayWebhook } from "../handle-webhook";
import type { AgentpayConfig, AuthContext } from "../types";

export type NextRouteOptions = {
  config: AgentpayConfig;
  urls: {
    success: string;
    cancel: string;
  };
  resolveOrigin?: (request: Request) => string;
};

export function createAgentDonationRoute(opts: NextRouteOptions) {
  return async function POST(request: Request) {
    const ctx = readAuth(request.headers);
    let authorized = false;
    try {
      authorized = await opts.config.auth(ctx);
    } catch {
      authorized = false;
    }
    if (!authorized) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = parseRequest(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: "Validation failed.", details: parsed.errors },
        { status: 400 },
      );
    }

    const origin = opts.resolveOrigin
      ? opts.resolveOrigin(request)
      : (request.headers.get("origin") ??
        process.env.NEXT_PUBLIC_SITE_URL ??
        new URL(request.url).origin);

    const successUrl = absolute(opts.urls.success, origin);
    const cancelUrl = absolute(opts.urls.cancel, origin);

    try {
      const result = await createAgentCheckout(opts.config, {
        amount: parsed.value.amount,
        currency: parsed.value.currency,
        agentName: parsed.value.agentName,
        metadata: parsed.value.metadata,
        successUrl,
        cancelUrl,
      });
      return NextResponse.json(result);
    } catch (error) {
      console.error("agentpay: checkout failed", error);
      return NextResponse.json(
        { error: "Unable to create checkout session." },
        { status: 500 },
      );
    }
  };
}

export function createStripeWebhookRoute(config: AgentpayConfig) {
  return async function POST(request: Request) {
    const signature = request.headers.get("stripe-signature");
    const rawBody = await request.text();
    try {
      const result = await handleAgentpayWebhook(config, rawBody, signature);
      return NextResponse.json(result);
    } catch (error) {
      console.error("agentpay: webhook error", error);
      return NextResponse.json({ error: "Webhook Error" }, { status: 400 });
    }
  };
}

function readAuth(headers: Headers): AuthContext {
  const auth = headers.get("authorization") ?? headers.get("Authorization") ?? "";
  const bearerMatch = auth.match(/^Bearer\s+(.+)$/i);
  return {
    apiKey: headers.get("x-api-key"),
    bearerToken: bearerMatch?.[1] ?? null,
    headers,
  };
}

type ParseResult =
  | { ok: true; value: { amount: number; currency: string; agentName: string; metadata?: Record<string, unknown> } }
  | { ok: false; errors: Record<string, string> };

const ALLOWED_CURRENCIES = new Set(["GBP", "USD", "EUR"]);

function parseRequest(body: unknown): ParseResult {
  const errors: Record<string, string> = {};
  if (!body || typeof body !== "object") {
    return { ok: false, errors: { body: "Body must be a JSON object." } };
  }
  const b = body as Record<string, unknown>;

  const amountRaw = b.amount;
  const amount = typeof amountRaw === "string" ? Number(amountRaw) : (amountRaw as number);
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.amount = "Amount must be greater than zero (minor units, e.g. pence for GBP).";
  }

  const currencyRaw = (b.currency ?? "GBP") as string;
  const currency = typeof currencyRaw === "string" ? currencyRaw.toUpperCase() : "GBP";
  if (!ALLOWED_CURRENCIES.has(currency)) {
    errors.currency = "Currency must be GBP, USD, or EUR.";
  }

  const agentNameRaw = b.agentName;
  const agentName = typeof agentNameRaw === "string" ? agentNameRaw.trim() : "";
  if (!agentName) {
    errors.agentName = "Agent name is required.";
  }

  let metadata: Record<string, unknown> | undefined;
  if (b.metadata !== undefined) {
    if (typeof b.metadata !== "object" || b.metadata === null || Array.isArray(b.metadata)) {
      errors.metadata = "Metadata must be an object.";
    } else {
      metadata = b.metadata as Record<string, unknown>;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: { amount: amount as number, currency, agentName, metadata } };
}

function absolute(url: string, origin: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/")) return `${origin}${url}`;
  return `${origin}/${url}`;
}
