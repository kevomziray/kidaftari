import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * NextSMS delivery state.
 *
 * `/api/v2/reports` only returns results it has not handed out before and, in
 * practice, came back empty even for messages the account shows as delivered.
 * `/api/v2/logs` is explicitly repeatable, so the worker reads recent logs and
 * reconciles any message of ours that is still waiting for an outcome.
 *
 * The account is shared with other applications, so results are matched by the
 * provider message id we stored; anything else is ignored.
 */
type LogRow = {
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

export async function syncDeliveryReports(limit = 200) {
  const token = process.env.NEXTSMS_API_TOKEN?.trim();
  if (!token) return { checked: 0, updated: 0, skipped: "no-token" };
  const base = (process.env.NEXTSMS_BASE_URL ?? "https://messaging-service.co.tz").replace(
    /\/$/,
    "",
  );
  const sentSince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const response = await fetch(`${base}/api/v2/logs?limit=${limit}&sentSince=${sentSince}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return { checked: 0, updated: 0, skipped: `http-${response.status}` };

  const payload = (await response.json().catch(() => ({}))) as { results?: LogRow[] };
  const rows = Array.isArray(payload.results) ? payload.results : [];

  // Only messages we are still waiting on need reconciling.
  const pending = await prisma.smsMessage.findMany({
    where: { provider: "NEXTSMS", status: "SENT" },
    select: { id: true, providerMessageId: true },
    take: limit,
  });
  const byProviderId = new Map(
    pending
      .filter((message) => Boolean(message.providerMessageId))
      .map((message) => [message.providerMessageId as string, message.id]),
  );

  let updated = 0;
  for (const row of rows) {
    const providerMessageId = row.messageId === undefined ? "" : String(row.messageId);
    const group = row.status?.groupName ?? "";
    const id = byProviderId.get(providerMessageId);
    if (!id) continue;

    const delivered = DELIVERED.has(group);
    if (!delivered && !FAILED.has(group)) continue;

    await prisma.smsMessage.update({
      where: { id },
      data: delivered
        ? { status: "DELIVERED", failureReason: null }
        : { status: "FAILED", failureReason: `NextSMS reported ${group}.` },
    });
    updated += 1;
  }

  return { checked: rows.length, updated };
}
