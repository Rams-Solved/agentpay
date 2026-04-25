# agentpay

Drop-in agent-authenticated Stripe Checkout for Next.js (and any Node app).
Mount one route handler and one webhook handler — no domain model required.

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

---

## Install

```bash
pnpm add agentpay stripe
# optional — Prisma storage adapter
pnpm add @prisma/client
```

---

## Quickstart (Next.js App Router)

### 1. Donation route

```ts
// app/api/agent/donations/route.ts
import { createAgentDonationRoute } from "agentpay/next";
import { prismaStorage }            from "agentpay/storage-prisma";
import { prisma }                   from "@/server/db/client";

export const POST = createAgentDonationRoute({
  config: {
    storage: prismaStorage(prisma),
    stripe: {
      secretKey:   process.env.STRIPE_SECRET_KEY!,
      productName: "My App donation",
    },
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    auth: ({ apiKey, bearerToken }) => {
      const expected = process.env.AGENT_API_KEY;
      return Boolean(expected) && (apiKey === expected || bearerToken === expected);
    },
    defaultCurrency: "GBP",
  },
  urls: { success: "/donate/success", cancel: "/donate/cancel" },
});
```

### 2. Webhook route

```ts
// app/api/stripe/webhook/route.ts
import { createStripeWebhookRoute } from "agentpay/next";
import { config }                   from "@/server/agentpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST    = createStripeWebhookRoute(config);
```

### 3. Call the endpoint from an agent

```ts
const res = await fetch("https://your-app.com/api/agent/donations", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${process.env.AGENT_API_KEY}`,
  },
  body: JSON.stringify({
    amount:    500,          // minor units — 500 pence = £5.00
    currency:  "GBP",       // GBP | USD | EUR
    agentName: "my-agent",
    metadata:  { taskId: "abc123" },
  }),
});

const { checkoutUrl } = await res.json();
// redirect the user (or return the URL to the orchestrator)
```

---

## Configuration reference

### `AgentpayConfig`

| Field | Type | Required | Description |
|---|---|---|---|
| `storage` | `AgentpayStorage` | Yes | Persistence adapter (see below) |
| `stripe.secretKey` | `string` | Yes* | Stripe secret key. *Pass either this or `stripe.client`. |
| `stripe.client` | `Stripe` | Yes* | Pre-built Stripe instance. |
| `stripe.productName` | `string` | Yes | Line-item name shown in Stripe Checkout. |
| `stripe.apiVersion` | `string` | No | Defaults to `"2023-10-16"`. |
| `webhookSecret` | `string` | No | Stripe webhook signing secret (`whsec_...`). Required if you mount the webhook handler. |
| `auth` | `AuthVerifier` | Yes | `(ctx) => boolean \| Promise<boolean>` — receives `apiKey`, `bearerToken`, and raw `headers`. |
| `defaultCurrency` | `string` | No | ISO 4217 code. Falls back to `"GBP"` if omitted. |

### `CreateCheckoutInput`

| Field | Type | Required | Description |
|---|---|---|---|
| `amount` | `number` | Yes | **Minor units** (pence for GBP, cents for USD/EUR). Passed directly to Stripe — no ×100 conversion. |
| `currency` | `string` | No | Overrides `defaultCurrency` for this session. |
| `agentName` | `string` | Yes | Identifier recorded in the database and Stripe metadata. |
| `metadata` | `object` | No | Arbitrary key/value pairs attached to the Stripe session. |
| `successUrl` | `string` | Yes | Relative or absolute redirect after successful payment. |
| `cancelUrl` | `string` | Yes | Relative or absolute redirect after cancellation. |

---

## Storage interface

Implement `AgentpayStorage` to use any backend. The Prisma adapter is provided out of the box.

```ts
import type { AgentpayStorage } from "agentpay";

export const myStorage: AgentpayStorage = {
  async createCheckoutSession(input) { /* ... */ },
  async updateCheckoutSession(id, patch) { /* ... */ },
  async findCheckoutSessionById(id) { /* ... */ },
  async findCheckoutSessionByStripeSessionId(stripeSessionId) { /* ... */ },
  async findDonationByStripeSessionId(stripeSessionId) { /* ... */ },
  async createDonation(input) { /* ... */ },
  // optional — enables atomic webhook handling
  async transaction(fn) { return fn(this); },
};
```

### Prisma adapter

```ts
import { prismaStorage } from "agentpay/storage-prisma";
import { prisma }        from "@/server/db/client";

const storage = prismaStorage(prisma);
```

The adapter expects `CheckoutSession` and `Donation` models in your Prisma schema. See
[`src/adapters/storage-prisma.ts`](./src/adapters/storage-prisma.ts) for the exact field names.

---

## Auth

You supply the verifier — agentpay just extracts credentials and hands them over:

```ts
auth: ({ apiKey, bearerToken, headers }) => {
  // simple shared secret
  const key = process.env.AGENT_API_KEY;
  return Boolean(key) && (apiKey === key || bearerToken === key);
}
```

Any strategy works: shared secrets, JWTs, per-agent keys, mTLS.
The route returns `401` if the verifier returns `false` or throws.

---

## Exports

| Entry point | Contents |
|---|---|
| `agentpay` | `createAgentCheckout`, `handleAgentpayWebhook`, all types |
| `agentpay/next` | `createAgentDonationRoute`, `createStripeWebhookRoute` |
| `agentpay/storage-prisma` | `prismaStorage` |

---

## License

[MIT](./LICENSE)
