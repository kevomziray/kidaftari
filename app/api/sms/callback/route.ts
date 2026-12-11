import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { safeEqual } from "@/lib/security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * NextSMS delivery callback.
 *
 * Configured once in the NextSMS dashboard (Customer Profile -> Customization ->
 * Webhooks) with a verify token that must match NEXTSMS_CALLBACK_TOKEN. NextSMS
 * posts `{ token, messageId, status }`, waits five seconds and does not retry, so
 * the handler answers immediately and treats unknown messages as handled.
 */
type CallbackBody = { token?: unknown; messageId?: unknown; status?: unknown };

const DELIVERED = new Set(["DELIVERED", "READ"]);
const IGNORED = new Set(["SENT", "PENDING", "ENROUTE (SENT)", "ACCEPTED", "PROCESSING"]);

export async function POST(request: Request) {
  const expected = process.env.NEXTSMS_CALLBACK_TOKEN;
  if (!expected) {
    return NextResponse.json(
      { error: "NEXTSMS_CALLBACK_TOKEN is not configured." },
      { status: 503 },
    );
  }

  let body: CallbackBody;
  try {
    body = (await request.json()) as CallbackBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token : "";
  if (!token || !safeEqual(token, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const messageId = body.messageId === undefined ? "" : String(body.messageId);
  const status = typeof body.status === "string" ? body.status.toUpperCase() : "";
  if (!messageId || !status) {
    return NextResponse.json({ error: "messageId and status are required." }, { status: 400 });
  }
  if (IGNORED.has(status)) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const message = await prisma.smsMessage.findFirst({
    where: { providerMessageId: messageId },
    select: { id: true },
  });
  if (!message) {
    // A message we never stored (or a duplicate callback) is not an error.
    return NextResponse.json({ ok: true, ignored: true });
  }

  const delivered = DELIVERED.has(status);
  await prisma.smsMessage.update({
    where: { id: message.id },
    data: delivered
      ? { status: "DELIVERED", failureReason: null }
      : { status: "FAILED", failureReason: `NextSMS reported ${status}.` },
  });

  return NextResponse.json({ ok: true, delivered });
}
