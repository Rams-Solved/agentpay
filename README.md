# agentpay

Drop-in agentic payment portal. Ships an agent-authenticated Stripe Checkout
endpoint and a webhook handler, with pluggable storage. Designed to be mounted
into any Next.js (or other Node) app without dragging in a host's domain
model.

## Install

```bash
pnpm add agentpay stripe
# optional, if using the Prisma storage adapter:
pnpm add @prisma/client
```

## Usage (Next.js App Router)

```ts
// app/api/agent/donations/route.ts
import { createAgentDonationRoute } from "agentpay/next";
import { prismaStorage } from "agentpay/storage-prisma";
import { prisma } from "@/server/db/client";

const config = {
  storage: prismaStorage(prisma),
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY!,
    productName: "MindEthics donation",
  },
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  auth: ({ apiKey, bearerToken }) => {
    const expected = process.env.AGENT_API_KEY;
    return Boolean(expected) && (apiKey === expected || bearerToken === expected);
  },
};

export const POST = createAgentDonationRoute({
  config,
  urls: { success: "/donate/success", cancel: "/donate/cancel" },
});
```

```ts
// app/api/stripe/webhook/route.ts
import { createStripeWebhookRoute } from "agentpay/next";
import { config } from "@/server/agentpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = createStripeWebhookRoute(config);
```

## Bring-your-own storage

Implement `AgentpayStorage` (see `src/types.ts`) for any backend — Postgres,
DynamoDB, an HTTP service, etc. The provided `prismaStorage` adapter assumes
a Prisma schema with `CheckoutSession` and `Donation` models matching the
fields documented in `src/adapters/storage-prisma.ts`.

## API surface

- `createAgentCheckout(config, input)` — pure function, framework-agnostic
- `handleAgentpayWebhook(config, payload, signature)` — pure function
- `createAgentDonationRoute({ config, urls })` — Next.js POST handler
- `createStripeWebhookRoute(config)` — Next.js POST handler
- `prismaStorage(prisma, { sourceType? })` — opt-in Prisma adapter

## Auth

You provide the verifier. The route extracts `Authorization: Bearer <token>`
and `x-api-key` and hands them to your function. Validate with `===`, JWT,
per-agent keys, mTLS — whatever fits your app.
