export type Currency = string;

export type CheckoutSessionStatus =
  | "PENDING"
  | "OPEN"
  | "COMPLETED"
  | "EXPIRED"
  | "FAILED"
  | "CANCELED";

export type DonationStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELED";

export type AgentCheckoutSession = {
  id: string;
  status: CheckoutSessionStatus;
  amountMinorUnits: number;
  currency: Currency;
  agentName: string | null;
  metadata: Record<string, unknown> | null;
  stripeSessionId: string | null;
  completedAt: Date | null;
  canceledAt: Date | null;
};

export type AgentDonationRecord = {
  id: string;
  amountMinorUnits: number;
  currency: Currency;
  agentName: string | null;
  status: DonationStatus;
  stripeSessionId: string | null;
  transactionId: string | null;
  paymentHandler: string | null;
};

export type CreateCheckoutInput = {
  /** Amount in minor units (e.g. pence for GBP). Passed directly to Stripe — no ×100 conversion. */
  amount: number;
  currency?: Currency;
  agentName: string;
  metadata?: Record<string, unknown>;
  successUrl: string;
  cancelUrl: string;
};

export type CreateCheckoutResult = {
  checkoutUrl: string;
  checkoutSessionId: string;
  stripeSessionId: string;
};

export type AuthContext = {
  apiKey: string | null;
  bearerToken: string | null;
  headers: Headers;
};

export type AuthVerifier = (ctx: AuthContext) => boolean | Promise<boolean>;

export type AgentpayConfig = {
  storage: AgentpayStorage;
  stripe: {
    secretKey?: string;
    client?: import("stripe").default;
    apiVersion?: string;
    productName: string;
  };
  webhookSecret?: string;
  auth: AuthVerifier;
  defaultCurrency?: Currency;
};

export type WebhookHandleResult = {
  received: true;
  handled: boolean;
  type: string;
};

export interface AgentpayStorage {
  createCheckoutSession(input: {
    status: CheckoutSessionStatus;
    amountMinorUnits: number;
    currency: Currency;
    agentName: string;
    metadata: Record<string, unknown>;
  }): Promise<AgentCheckoutSession>;

  updateCheckoutSession(
    id: string,
    patch: Partial<
      Pick<
        AgentCheckoutSession,
        "status" | "stripeSessionId" | "completedAt" | "canceledAt"
      >
    >,
  ): Promise<AgentCheckoutSession>;

  findCheckoutSessionById(id: string): Promise<AgentCheckoutSession | null>;
  findCheckoutSessionByStripeSessionId(
    stripeSessionId: string,
  ): Promise<AgentCheckoutSession | null>;

  findDonationByStripeSessionId(
    stripeSessionId: string,
  ): Promise<AgentDonationRecord | null>;

  createDonation(input: {
    amountMinorUnits: number;
    currency: Currency;
    agentName: string | null;
    status: DonationStatus;
    stripeSessionId: string;
    transactionId: string | null;
    paymentHandler: string;
  }): Promise<AgentDonationRecord>;

  transaction?<T>(fn: (tx: AgentpayStorage) => Promise<T>): Promise<T>;
}
