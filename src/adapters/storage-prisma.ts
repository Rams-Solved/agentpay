import type {
  AgentCheckoutSession,
  AgentDonationRecord,
  AgentpayStorage,
  CheckoutSessionStatus,
  DonationStatus,
} from "../types";

/**
 * Minimal shape of the Prisma client we need. The host app passes their own
 * client; we only require these models exist with the agreed-upon fields.
 *
 * Required schema (see packages/agentpay/prisma/schema.example.prisma):
 *   model CheckoutSession { id, status, sourceType, amountPence, currency,
 *     metadata Json?, agentName String?, stripeSessionId String? @unique,
 *     completedAt DateTime?, canceledAt DateTime? ... }
 *   model Donation { id, amountPence, currency, sourceType, status,
 *     agentName String?, stripeSessionId String? @unique, transactionId String?,
 *     paymentHandler String? ... }
 */
type AnyPrisma = {
  checkoutSession: {
    create: (args: { data: any }) => Promise<any>;
    update: (args: { where: any; data: any }) => Promise<any>;
    findUnique: (args: { where: any }) => Promise<any | null>;
  };
  donation: {
    create: (args: { data: any }) => Promise<any>;
    findUnique: (args: { where: any }) => Promise<any | null>;
  };
  $transaction: <T>(fn: (tx: AnyPrisma) => Promise<T>) => Promise<T>;
};

export type PrismaStorageOptions = {
  /**
   * Source-type discriminator. Defaults to "AGENT" — assumes a `sourceType`
   * enum on the host's CheckoutSession/Donation models. Pass `null` to omit.
   */
  sourceType?: string | null;
};

export function prismaStorage(
  prisma: AnyPrisma,
  options: PrismaStorageOptions = {},
): AgentpayStorage {
  const sourceType = options.sourceType === undefined ? "AGENT" : options.sourceType;

  function bind(client: AnyPrisma): AgentpayStorage {
    return {
      async createCheckoutSession(input) {
        const row = await client.checkoutSession.create({
          data: {
            status: input.status,
            amountPence: input.amountMinorUnits,
            currency: input.currency,
            agentName: input.agentName,
            metadata: input.metadata,
            ...(sourceType !== null ? { sourceType } : {}),
          },
        });
        return toCheckout(row);
      },

      async updateCheckoutSession(id, patch) {
        const row = await client.checkoutSession.update({
          where: { id },
          data: {
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.stripeSessionId !== undefined
              ? { stripeSessionId: patch.stripeSessionId }
              : {}),
            ...(patch.completedAt !== undefined ? { completedAt: patch.completedAt } : {}),
            ...(patch.canceledAt !== undefined ? { canceledAt: patch.canceledAt } : {}),
          },
        });
        return toCheckout(row);
      },

      async findCheckoutSessionById(id) {
        const row = await client.checkoutSession.findUnique({ where: { id } });
        return row ? toCheckout(row) : null;
      },

      async findCheckoutSessionByStripeSessionId(stripeSessionId) {
        const row = await client.checkoutSession.findUnique({
          where: { stripeSessionId },
        });
        return row ? toCheckout(row) : null;
      },

      async findDonationByStripeSessionId(stripeSessionId) {
        const row = await client.donation.findUnique({ where: { stripeSessionId } });
        return row ? toDonation(row) : null;
      },

      async createDonation(input) {
        const row = await client.donation.create({
          data: {
            amountPence: input.amountMinorUnits,
            currency: input.currency,
            agentName: input.agentName,
            status: input.status,
            stripeSessionId: input.stripeSessionId,
            transactionId: input.transactionId,
            paymentHandler: input.paymentHandler,
            ...(sourceType !== null ? { sourceType } : {}),
          },
        });
        return toDonation(row);
      },

      transaction: async (fn) => client.$transaction((tx) => fn(bind(tx))),
    };
  }

  return bind(prisma);
}

function toCheckout(row: any): AgentCheckoutSession {
  return {
    id: row.id,
    status: row.status as CheckoutSessionStatus,
    amountMinorUnits: row.amountPence,
    currency: row.currency,
    agentName: row.agentName ?? null,
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    stripeSessionId: row.stripeSessionId ?? null,
    completedAt: row.completedAt ?? null,
    canceledAt: row.canceledAt ?? null,
  };
}

function toDonation(row: any): AgentDonationRecord {
  return {
    id: row.id,
    amountMinorUnits: row.amountPence,
    currency: row.currency,
    agentName: row.agentName ?? null,
    status: row.status as DonationStatus,
    stripeSessionId: row.stripeSessionId ?? null,
    transactionId: row.transactionId ?? null,
    paymentHandler: row.paymentHandler ?? null,
  };
}
