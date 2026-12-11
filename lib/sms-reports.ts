import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * NextSMS delivery reports.
 *
 * `/api/v2/reports` behaves like an inbox: each call returns reports that have
 * not been collected yet and never returns them again. Polling it from the
 * worker keeps delivery state current without configuring a webhook, which also
 * means the app behaves the same on any host.
 */
type Report = {
  messageId?: string | number;
  status?: { groupName?: string; name?: string };
};

const DELIVERED = new Set(["DELIVERED", "READ"]);
const FAILED = new Set([
  "EXPIRED",
  "DELETED",
  "UNDELIVERABLE",
  "REJECTED",
  "SKIPPED",
  "FAILED",
  "UNKNOWN",
]);

export async function syncDeliveryReports(limit = 100) {
  const token = process.env.NEXTSMS_API_TOKEN?.trim();
  if (!token) return { checked: 0, updated: 0, skipped: "no-token" };
  const base = (process.env.NEXTSMS_BASE_URL ?? "https://messaging-service.co.tz").replace(
    /\/$/,
    "",
  );

  const response = await fetch(`${base}/api/v2/reports?size=${limit}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return { checked: 0, updated: 0, skipped: `http-${response.status}` };

  const payload = (await response.json().catch(() => ({}))) as { results?: Report[] };
  const results = Array.isArray(payload.results) ? payload.results : [];

  let updated = 0;
  for (const report of results) {
    const providerMessageId = report.messageId === undefined ? "" : String(report.messageId);
    const group = report.status?.groupName ?? "";
    const delivered = DELIVERED.has(group);
    if (!providerMessageId || (!delivered && !FAILED.has(group))) continue;

    const message = await prisma.smsMessage.findFirst({
      where: { providerMessageId },
      select: { id: true, status: true },
    });
    // Unknown ids are reports for another system; already-delivered rows are final.
    if (!message || message.status === "DELIVERED") continue;

    await prisma.smsMessage.update({
      where: { id: message.id },
      data: delivered
        ? { status: "DELIVERED", failureReason: null }
        : { status: "FAILED", failureReason: `NextSMS reported ${group}.` },
    });
    updated += 1;
  }

  return { checked: results.length, updated };
}
