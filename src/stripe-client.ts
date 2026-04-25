import Stripe from "stripe";

import type { AgentpayConfig } from "./types";

const DEFAULT_API_VERSION = "2023-10-16";

export function resolveStripeClient(config: AgentpayConfig["stripe"]): Stripe {
  if (config.client) return config.client;
  if (!config.secretKey) {
    throw new Error("agentpay: stripe.secretKey or stripe.client must be provided");
  }
  return new Stripe(config.secretKey, {
    apiVersion: (config.apiVersion ?? DEFAULT_API_VERSION) as Stripe.LatestApiVersion,
  });
}
