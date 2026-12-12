import "server-only";

/**
 * AzamPay collections adapter.
 *
 * Sandbox and production live on different hosts. The checkout body follows
 * AzamPay's MNO collect shape; the exact field names used in their callback must
 * be confirmed against the merchant's integration guide before going live, which
 * is why the callback parser accepts several aliases.
 */
export function azamPayConfigured() {
  return Boolean(process.env.AZAMPAY_CLIENT_ID && process.env.AZAMPAY_CLIENT_SECRET);
}

const production = () => process.env.AZAMPAY_ENV === "production";

function checkoutBase() {
  return production() ? "https://checkout.azampay.co.tz" : "https://sandbox.azampay.co.tz";
}

function authUrl() {
  return production()
    ? "https://authenticator.azampay.co.tz/App/Auth/Token"
    : "https://authenticator-sandbox.azampay.co.tz/App/Auth/Token";
}

async function getToken() {
  const response = await fetch(authUrl(), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      appName: process.env.AZAMPAY_APP_NAME ?? "Uzauza",
      clientId: process.env.AZAMPAY_CLIENT_ID,
      clientSecret: process.env.AZAMPAY_CLIENT_SECRET,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`AzamPay authentication failed (HTTP ${response.status}).`);
  }
  let payload: { accessToken?: string; data?: { accessToken?: string } };
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("AzamPay authentication returned an unreadable response.");
  }
  const token = payload.data?.accessToken ?? payload.accessToken;
  if (!token) throw new Error("AzamPay authentication did not return an access token.");
  return token;
}

export type AzamCheckoutInput = {
  amountTzs: number;
  externalId: string;
  phone: string;
  description: string;
};

export async function initiateAzamPayCheckout(input: AzamCheckoutInput) {
  const token = await getToken();
  const accountNumber = input.phone.replace(/\D/g, "");
  const response = await fetch(`${checkoutBase()}/azampay/mno/checkout`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      accountNumber,
      amount: String(input.amountTzs),
      currency: "TZS",
      externalId: input.externalId,
      provider: process.env.AZAMPAY_PROVIDER ?? "Azampay",
      additionalProperties: { description: input.description },
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`AzamPay checkout failed (HTTP ${response.status}): ${raw.slice(0, 160)}`);
  }

  let payload: { success?: boolean; message?: string; transactionId?: string } = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    // A non-JSON body still means the request was accepted; keep the attempt pending.
  }
  return { reference: payload.transactionId ?? null, raw: payload };
}

type CallbackBody = Record<string, unknown>;

function pick(body: CallbackBody, keys: string[]) {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return null;
}

/** Best-effort mapping of AzamPay's callback fields onto our billing record. */
export function readCallback(body: CallbackBody) {
  const externalId = pick(body, [
    "externalId",
    "externalid",
    "thirdPartyConversationId",
    "thirdpartyconversationid",
    "utilityref",
  ]);
  const providerReference = pick(body, [
    "reference",
    "operatorReference",
    "operatortransactionid",
    "transactionId",
  ]);
  const statusText = (
    pick(body, ["transactionstatus", "status", "message", "responseCode"]) ?? ""
  ).toLowerCase();
  const succeeded =
    statusText.includes("success") ||
    statusText.includes("paid") ||
    statusText.includes("completed") ||
    body.success === true;

  return { externalId, providerReference, succeeded, statusText };
}
