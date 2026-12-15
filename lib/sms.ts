import { randomUUID } from "crypto";
import type { Locale, Prisma, SmsProvider } from "@prisma/client";
import { formatTzs } from "@/lib/formatters";

export type SmsSendInput = {
  to: string;
  body: string;
  senderId?: string | null;
  clientReference: string;
};
export type SmsSendResult = { providerMessageId: string };

export interface SmsProviderClient {
  readonly name: SmsProvider;
  send(input: SmsSendInput): Promise<SmsSendResult>;
}

class ConsoleSmsProvider implements SmsProviderClient {
  readonly name = "MOCK" as const;
  async send(input: SmsSendInput) {
    console.info("[KREDOO SMS — not delivered externally]", input);
    return { providerMessageId: `mock-${randomUUID()}` };
  }
}

class WebhookSmsProvider implements SmsProviderClient {
  readonly name = "CUSTOM" as const;
  async send(input: SmsSendInput) {
    const url = process.env.SMS_WEBHOOK_URL;
    if (!url) throw new Error("SMS_WEBHOOK_URL is required when SMS_PROVIDER=webhook.");
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env.SMS_WEBHOOK_TOKEN
          ? { authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`SMS provider returned ${response.status}.`);
    const body = (await response.json().catch(() => ({}))) as { messageId?: string };
    return { providerMessageId: body.messageId ?? `custom-${randomUUID()}` };
  }
}

/**
 * Normalise a stored number to the `255XXXXXXXXX` form NextSMS requires. Our
 * records hold `+255…`, but a local `07…` may still arrive from older data.
 */
export function toNextSmsMsisdn(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("255")) return digits;
  if (digits.length === 10 && digits.startsWith("0")) return `255${digits.slice(1)}`;
  if (digits.length === 9) return `255${digits}`;
  return null;
}

type NextSmsMessage = {
  to?: string;
  messageId?: string | number;
  status?: { groupName?: string; name?: string; description?: string };
};

type NextSmsResponse = { messages?: NextSmsMessage[] };

/**
 * NextSMS Messaging API v2.
 *
 * Two details from their documentation matter here:
 * - `messageId` is a 64-bit integer, so it is quoted before JSON.parse; plain
 *   JavaScript numbers would silently round it past 2^53.
 * - A 200 response can still carry rejected recipients, so `status.groupName`
 *   decides whether the message was actually accepted.
 */
class NextSmsProvider implements SmsProviderClient {
  readonly name = "NEXTSMS" as const;

  async send(input: SmsSendInput) {
    const token = process.env.NEXTSMS_API_TOKEN?.trim();
    if (!token) throw new Error("NEXTSMS_API_TOKEN is required when SMS_PROVIDER=nextsms.");
    const base = (process.env.NEXTSMS_BASE_URL ?? "https://messaging-service.co.tz").replace(
      /\/$/,
      "",
    );
    const from = input.senderId ?? process.env.NEXTSMS_SENDER_ID ?? process.env.SMS_SENDER_ID;
    if (!from) throw new Error("Set NEXTSMS_SENDER_ID to the Sender ID approved on your account.");
    const to = toNextSmsMsisdn(input.to);
    if (!to) throw new Error("Customer phone number is not a valid Tanzanian mobile number.");

    const response = await fetch(`${base}/api/sms/v2/text/single`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        text: input.body,
        reference: input.clientReference.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 50) || undefined,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const raw = await response.text();
    if (!response.ok) {
      throw new Error(`NextSMS rejected the request (HTTP ${response.status}): ${summarise(raw)}`);
    }

    let payload: NextSmsResponse;
    try {
      // Preserve the exact 64-bit identifier instead of rounding it through a double.
      payload = JSON.parse(raw.replace(/"messageId"\s*:\s*(\d+)/g, '"messageId":"$1"'));
    } catch {
      throw new Error("NextSMS returned a response that could not be read.");
    }

    const message = payload.messages?.[0];
    if (!message) throw new Error("NextSMS returned no message result.");

    const group = message.status?.groupName ?? "";
    if (group === "REJECTED" || group === "FAILED") {
      throw new Error(
        `NextSMS did not accept the message: ${message.status?.name ?? group}${
          message.status?.description ? ` (${message.status.description})` : ""
        }`,
      );
    }

    const messageId = message.messageId;
    return {
      providerMessageId:
        messageId === undefined || messageId === null
          ? `nextsms-${randomUUID()}`
          : String(messageId),
    };
  }
}

function summarise(raw: string) {
  try {
    const body = JSON.parse(raw) as { message?: string; errors?: Record<string, string[]> };
    const fieldError = body.errors ? Object.values(body.errors).flat()[0] : undefined;
    return body.message ?? fieldError ?? "no detail";
  } catch {
    return raw.slice(0, 200) || "no detail";
  }
}

export function getSmsProvider(): SmsProviderClient {
  switch ((process.env.SMS_PROVIDER ?? "console").toLowerCase()) {
    case "console":
    case "mock":
      return new ConsoleSmsProvider();
    case "webhook":
      return new WebhookSmsProvider();
    case "nextsms":
      return new NextSmsProvider();
    default:
      throw new Error("Unsupported SMS_PROVIDER. Use console, webhook or nextsms.");
  }
}

export function paymentConfirmationText(
  locale: Locale,
  businessName: string,
  amountTzs: number,
  balanceTzs: number,
) {
  if (locale === "SW") {
    return `${businessName}: Tumepokea malipo yako ya ${formatTzs(amountTzs)}. Salio lako ni ${formatTzs(balanceTzs)}. Asante.`;
  }
  return `${businessName}: We received your payment of ${formatTzs(amountTzs)}. Your balance is ${formatTzs(balanceTzs)}. Thank you.`;
}

export function reminderText(
  locale: Locale,
  businessName: string,
  customerName: string,
  balanceTzs: number,
  dueDate?: Date | null,
) {
  const due = dueDate
    ? new Intl.DateTimeFormat(locale === "SW" ? "sw-TZ" : "en-TZ", {
        day: "numeric",
        month: "short",
      }).format(dueDate)
    : null;
  if (locale === "SW") {
    return `${businessName}: Habari ${customerName}, una salio la ${formatTzs(balanceTzs)}${due ? ` linalodaiwa ${due}` : ""}. Tafadhali lipa mapema. Asante.`;
  }
  return `${businessName}: Hello ${customerName}, your outstanding balance is ${formatTzs(balanceTzs)}${due ? `, due ${due}` : ""}. Please pay at your earliest convenience. Thank you.`;
}

export async function queuePaymentConfirmation(
  db: Prisma.TransactionClient,
  input: {
    businessId: string;
    customerId: string;
    paymentId: string;
    phoneNumber: string | null;
    senderId: string | null;
    locale: Locale;
    businessName: string;
    amountTzs: number;
    balanceTzs: number;
    createdById: string;
  },
) {
  if (!input.phoneNumber) return null;
  const idempotencyKey = `payment-confirmation:${input.paymentId}`;
  return db.smsMessage.upsert({
    where: { idempotencyKey },
    create: {
      businessId: input.businessId,
      customerId: input.customerId,
      paymentId: input.paymentId,
      type: "PAYMENT_CONFIRMATION",
      phoneNumber: input.phoneNumber,
      senderId: input.senderId,
      message: paymentConfirmationText(
        input.locale,
        input.businessName,
        input.amountTzs,
        input.balanceTzs,
      ),
      idempotencyKey,
      createdById: input.createdById,
      scheduledAt: new Date(),
    },
    update: {},
  });
}

export function creditConfirmationText(
  locale: Locale,
  businessName: string,
  customerName: string,
  amountTzs: number,
  balanceTzs: number,
  reference: string,
) {
  if (locale === "SW") {
    return `${businessName}: ${customerName}, tumerekodi deni la ${formatTzs(amountTzs)} (${reference}). Salio lako sasa ni ${formatTzs(balanceTzs)}. Asante.`;
  }
  return `${businessName}: ${customerName}, we recorded a credit of ${formatTzs(amountTzs)} (${reference}). Your balance is now ${formatTzs(balanceTzs)}. Thank you.`;
}

export async function queueCreditConfirmation(
  db: Prisma.TransactionClient,
  input: {
    businessId: string;
    customerId: string;
    creditId: string;
    phoneNumber: string | null;
    senderId: string | null;
    locale: Locale;
    businessName: string;
    customerName: string;
    amountTzs: number;
    balanceTzs: number;
    reference: string;
    createdById: string;
  },
) {
  if (!input.phoneNumber) return null;
  const idempotencyKey = `credit-confirmation:${input.creditId}`;
  return db.smsMessage.upsert({
    where: { idempotencyKey },
    create: {
      businessId: input.businessId,
      customerId: input.customerId,
      creditTransactionId: input.creditId,
      type: "CREDIT_CREATED",
      phoneNumber: input.phoneNumber,
      senderId: input.senderId,
      message: creditConfirmationText(
        input.locale,
        input.businessName,
        input.customerName,
        input.amountTzs,
        input.balanceTzs,
        input.reference,
      ),
      idempotencyKey,
      createdById: input.createdById,
      scheduledAt: new Date(),
    },
    update: {},
  });
}

/**
 * The single notice sent to customers who accept exactly one reminder. It reads
 * as a last notice rather than a routine nudge, in the customer's language.
 */
export function finalNoticeText(
  locale: Locale,
  businessName: string,
  customerName: string,
  balanceTzs: number,
  dueDate?: Date | null,
) {
  const due = dueDate
    ? new Intl.DateTimeFormat(locale === "SW" ? "sw-TZ" : "en-TZ", {
        day: "numeric",
        month: "short",
      }).format(dueDate)
    : null;
  if (locale === "SW") {
    return `${businessName}: ${customerName}, salio lako la ${formatTzs(balanceTzs)}${due ? ` lililodaiwa ${due}` : ""} limechelewa. Tafadhali lipa leo. Asante.`;
  }
  return `${businessName}: ${customerName}, your balance of ${formatTzs(balanceTzs)}${due ? ` due ${due}` : ""} is now overdue. Please pay today. Thank you.`;
}
