import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/security";
import { runReminderAndSmsWorker } from "@/lib/sms-worker";
import { vestKredooReferrals } from "@/lib/referrals/kredoo";
import { runRenewalCycle } from "@/lib/renewals";
import { recordCronRun } from "@/lib/heartbeat";
import { runEmailWorker } from "@/lib/email-worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Scheduler entry point. Materialises due reminders into the SMS queue and
 * delivers queued messages in small batches, so a crash or a slow provider
 * cannot hold a request open indefinitely.
 *
 * Callers authenticate with `Authorization: Bearer $CRON_SECRET`. The secret is
 * compared in constant time; a missing secret disables the endpoint entirely
 * rather than leaving it open.
 */
function bearerToken(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!header.startsWith(prefix)) return null;
  return header.slice(prefix.length).trim();
}

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured; the scheduler endpoint is disabled." },
      { status: 503 },
    );
  }

  const token = bearerToken(request);
  if (!token || !safeEqual(token, secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const result = await runReminderAndSmsWorker();
    await recordCronRun("ok");
    try {
      await vestKredooReferrals();
    } catch (error) {
      console.error("Referral vesting failed", error);
    }
    try {
      await runRenewalCycle();
    } catch (error) {
      console.error("Renewal cycle failed", error);
    }
    try {
      await runEmailWorker();
    } catch (error) {
      console.error("Email worker failed", error);
    }
    return NextResponse.json({ ok: true, ...result }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    // Log the cause for the operator, but never return provider or database detail.
    console.error("Reminder/SMS worker run failed", error);
    await recordCronRun("error", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Worker run failed." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
