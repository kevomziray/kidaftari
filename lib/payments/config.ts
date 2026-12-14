import "server-only";

import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

export type PaymentProviderId = "manual" | "palmpesa" | "azampay";

export type PaymentGateway = {
  provider: PaymentProviderId;
  baseUrl: string;
  apiToken: string | null;
  signingSecret: string | null;
  source: "database" | "environment" | "none";
};

/** First public origin, used to build absolute callback URLs. */
export function primaryOrigin() {
  const first = (process.env.APP_ORIGIN ?? "").split(",")[0]?.trim();
  return first || "http://localhost:3000";
}

export const PROVIDER_LABELS: Record<PaymentProviderId, string> = {
  manual: "Manual (admin confirms payments)",
  palmpesa: "PalmPesa",
  azampay: "AzamPay",
};

const DEFAULT_BASE_URLS: Record<PaymentProviderId, string> = {
  manual: "",
  palmpesa: "https://palmpesa.co.tz",
  azampay: "https://checkout.azampay.co.tz",
};

function providerOf(value: string | null | undefined): PaymentProviderId {
  return value === "palmpesa" || value === "azampay" ? value : "manual";
}

/**
 * Resolves the active gateway. The database wins; environment variables remain a
 * fallback so an existing deployment keeps working before an admin saves config.
 */
export async function getPaymentGateway(): Promise<PaymentGateway> {
  const row = await prisma.paymentGatewaySetting.findUnique({ where: { id: "singleton" } });
  if (row) {
    const provider = providerOf(row.provider);
    return {
      provider,
      baseUrl: row.baseUrl || DEFAULT_BASE_URLS[provider],
      apiToken: decryptSecret(row.apiTokenEncrypted),
      signingSecret: decryptSecret(row.signingSecretEncrypted),
      source: "database",
    };
  }

  if (process.env.PALMPESA_API_TOKEN) {
    return {
      provider: "palmpesa",
      baseUrl: process.env.PALMPESA_BASE_URL || DEFAULT_BASE_URLS.palmpesa,
      apiToken: process.env.PALMPESA_API_TOKEN,
      signingSecret: process.env.PALMPESA_SIGNING_SECRET ?? null,
      source: "environment",
    };
  }

  if (process.env.AZAMPAY_CLIENT_ID && process.env.AZAMPAY_CLIENT_SECRET) {
    return {
      provider: "azampay",
      baseUrl: DEFAULT_BASE_URLS.azampay,
      apiToken: null,
      signingSecret: process.env.AZAMPAY_CALLBACK_SECRET ?? null,
      source: "environment",
    };
  }

  return { provider: "manual", baseUrl: "", apiToken: null, signingSecret: null, source: "none" };
}
