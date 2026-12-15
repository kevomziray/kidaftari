import "server-only";

import { decryptSecret } from "@/lib/crypto";
import { formatTzs } from "@/lib/formatters";
import { prisma } from "@/lib/prisma";

export type EmailProviderId = "console" | "resend" | "postmark";

export type EmailSettings = {
  provider: EmailProviderId;
  apiKey: string | null;
  fromAddress: string;
  fromName: string;
  source: "database" | "environment" | "none";
};

export const EMAIL_PROVIDER_LABELS: Record<EmailProviderId, string> = {
  console: "Console only (development)",
  resend: "Resend",
  postmark: "Postmark",
};

export async function getEmailSettings(): Promise<EmailSettings> {
  const row = await prisma.emailSetting.findUnique({ where: { id: "singleton" } });
  if (row) {
    return {
      provider: row.provider === "resend" || row.provider === "postmark" ? row.provider : "console",
      apiKey: decryptSecret(row.apiKeyEncrypted),
      fromAddress: row.fromAddress ?? "reminders@kredoo.avast.co.tz",
      fromName: row.fromName ?? "KREDOO",
      source: "database",
    };
  }
  if (process.env.RESEND_API_KEY) {
    return {
      provider: "resend",
      apiKey: process.env.RESEND_API_KEY,
      fromAddress: process.env.EMAIL_FROM ?? "reminders@kredoo.avast.co.tz",
      fromName: process.env.EMAIL_FROM_NAME ?? "KREDOO",
      source: "environment",
    };
  }
  if (process.env.POSTMARK_SERVER_TOKEN) {
    return {
      provider: "postmark",
      apiKey: process.env.POSTMARK_SERVER_TOKEN,
      fromAddress: process.env.EMAIL_FROM ?? "reminders@mail.avast.co.tz",
      fromName: process.env.EMAIL_FROM_NAME ?? "KREDOO",
      source: "environment",
    };
  }
  return {
    provider: "console",
    apiKey: null,
    fromAddress: "reminders@kredoo.avast.co.tz",
    fromName: "KREDOO",
    source: "none",
  };
}

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export async function sendEmail(message: EmailMessage) {
  const settings = await getEmailSettings();

  if (settings.provider === "console" || !settings.apiKey) {
    console.info("[KREDOO EMAIL — not delivered externally]", {
      to: message.to,
      subject: message.subject,
    });
    return { providerId: null, provider: "console" as const };
  }

  const from = `${settings.fromName} <${settings.fromAddress}>`;
  const response =
    settings.provider === "postmark"
      ? await fetch("https://api.postmarkapp.com/email", {
          method: "POST",
          headers: {
            "x-postmark-server-token": settings.apiKey,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            From: from,
            To: message.to,
            Subject: message.subject,
            TextBody: message.text,
            ...(message.html ? { HtmlBody: message.html } : {}),
            MessageStream: "outbound",
          }),
          signal: AbortSignal.timeout(20_000),
        })
      : await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${settings.apiKey}`,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
            ...(message.html ? { html: message.html } : {}),
          }),
          signal: AbortSignal.timeout(20_000),
        });

  const raw = await response.text();
  if (!response.ok) {
    throw new Error(
      `Email provider rejected the message (HTTP ${response.status}): ${raw.slice(0, 160)}`,
    );
  }
  let id: string | null = null;
  try {
    const parsed = JSON.parse(raw) as { id?: string; MessageID?: string };
    id = parsed.id ?? parsed.MessageID ?? null;
  } catch {
    // Accepted without a JSON body; the message was still sent.
  }
  return { providerId: id, provider: settings.provider };
}

const MONTHS_SW = [
  "Jan",
  "Feb",
  "Mac",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function dateText(locale: "SW" | "EN", date: Date | null) {
  if (!date) return null;
  const d = new Date(date);
  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const year = d.getUTCFullYear();
  return locale === "SW"
    ? `${day} ${MONTHS_SW[month]} ${year}`
    : `${day} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month]} ${year}`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Receipt for a credit or a payment, sent immediately (no head-up needed). */
export function buildReceiptEmail(input: {
  kind: "CREDIT_RECEIPT" | "PAYMENT_RECEIPT";
  locale: "SW" | "EN";
  businessName: string;
  businessPhone?: string | null;
  businessEmail?: string | null;
  customerName: string;
  amountTzs: number;
  balanceTzs: number;
  reference: string;
  occurredAt?: Date | null;
}) {
  const amount = formatTzs(input.amountTzs);
  const balance = formatTzs(input.balanceTzs);
  const date = dateText(input.locale, input.occurredAt ?? new Date());
  const isCredit = input.kind === "CREDIT_RECEIPT";
  const contact = [input.businessPhone, input.businessEmail].filter(Boolean).join(" · ");

  const subject =
    input.locale === "SW"
      ? `${isCredit ? "Risiti ya deni" : "Risiti ya malipo"} — ${amount} — ${input.businessName}`
      : `${isCredit ? "Credit receipt" : "Payment receipt"} — ${amount} — ${input.businessName}`;

  const linesSw = isCredit
    ? [
        `Tumerekodi deni la ${amount} kwa ${input.customerName}.`,
        `Kumbukumbu: ${input.reference} · Tarehe: ${date}`,
        `Salio lako sasa: ${balance}`,
      ]
    : [
        `Tumepokea malipo ya ${amount} kutoka ${input.customerName}.`,
        `Kumbukumbu: ${input.reference} · Tarehe: ${date}`,
        `Salio lako sasa: ${balance}`,
      ];
  const linesEn = isCredit
    ? [
        `We recorded a credit of ${amount} for ${input.customerName}.`,
        `Reference: ${input.reference} · Date: ${date}`,
        `Your balance is now: ${balance}`,
      ]
    : [
        `We received your payment of ${amount}.`,
        `Reference: ${input.reference} · Date: ${date}`,
        `Your balance is now: ${balance}`,
      ];
  const lines = input.locale === "SW" ? linesSw : linesEn;

  const text = `${input.customerName},

${lines.join("\n")}

${input.businessName}${
    contact
      ? `
${contact}`
      : ""
  }`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#17212b;line-height:1.55;max-width:560px">
  <p>${escapeHtml(input.customerName)},</p>
  ${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
  <p style="color:#64748b">${escapeHtml(input.businessName)}${contact ? `<br>${escapeHtml(contact)}` : ""}</p>
</div>`;

  return { subject, text, html };
}

/** Professional reminder, written for accounts departments. */
export function buildReminderEmail(input: {
  locale: "SW" | "EN";
  businessName: string;
  businessPhone?: string | null;
  businessEmail?: string | null;
  customerName: string;
  balanceTzs: number;
  dueDate: Date | null;
  overdue?: boolean;
}) {
  const amount = formatTzs(input.balanceTzs);
  const due = dateText(input.locale, input.dueDate);
  const contact = [input.businessPhone, input.businessEmail].filter(Boolean).join(" · ");

  const subject =
    input.locale === "SW"
      ? `${input.overdue ? "Kikumbusho cha malipo yaliyochelewa" : "Kikumbusho cha malipo"} — ${amount}`
      : `${input.overdue ? "Overdue payment reminder" : "Payment reminder"} — ${amount} outstanding`;

  const text =
    input.locale === "SW"
      ? `Habari ${input.customerName},

Tunakumbusha kuwa salio lako kwa ${input.businessName} ni ${amount}${due ? `, lililodaiwa ${due}` : ""}.

${input.overdue ? "Salio hili limechelewa." : "Tafadhali lipa kabla ya tarehe ya mwisho."}

Ikiwa umekwisha lipa, tafadhali puuza ujumbe huu.
Kwa maswali, wasiliana nasi: ${contact || input.businessName}

Asante,
${input.businessName}`
      : `Hello ${input.customerName},

This is a reminder that your outstanding balance with ${input.businessName} is ${amount}${due ? `, due ${due}` : ""}.

${input.overdue ? "This balance is now overdue." : "Please settle it by the due date."}

If you have already paid, please disregard this message.
For any questions, contact us: ${contact || input.businessName}

Regards,
${input.businessName}`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#17212b;line-height:1.55;max-width:560px">
  <p>${escapeHtml(input.customerName)},</p>
  <p>${input.locale === "SW" ? "Tunakumbusha kuwa salio lako kwa" : "This is a reminder that your outstanding balance with"} <strong>${escapeHtml(input.businessName)}</strong> ${input.locale === "SW" ? "ni" : "is"} <strong>${escapeHtml(amount)}</strong>${due ? ` — ${escapeHtml(due)}` : ""}.</p>
  <p>${input.overdue ? (input.locale === "SW" ? "Salio hili limechelewa." : "This balance is now overdue.") : input.locale === "SW" ? "Tafadhali lipa kabla ya tarehe ya mwisho." : "Please settle it by the due date."}</p>
  <p style="color:#64748b">${input.locale === "SW" ? "Ikiwa umekwisha lipa, tafadhali puuza ujumbe huu." : "If you have already paid, please disregard this message."}${contact ? ` ${escapeHtml(contact)}` : ""}</p>
  <p style="color:#64748b">${escapeHtml(input.businessName)}</p>
</div>`;

  return { subject, text, html };
}
