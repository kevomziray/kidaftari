import { NextResponse } from "next/server";
import { HEARTBEAT_STALE_MS, readCronHeartbeat } from "@/lib/heartbeat";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Health for the external monitor: the database must answer and, in production,
 * the scheduler must have run recently. A working site with a dead worker is
 * still a broken product, so both produce a non-200 response.
 */
export async function GET() {
  try {
    await prisma.$queryRaw`select 1`;
  } catch (error) {
    console.error("Health check failed", error);
    return NextResponse.json(
      { status: "degraded", database: "down" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  const heartbeat = await readCronHeartbeat();
  const stale = !heartbeat || Date.now() - heartbeat.lastRunAt.getTime() > HEARTBEAT_STALE_MS;
  const strict = process.env.NODE_ENV === "production";
  const healthy = !strict || (!stale && heartbeat?.status === "ok");

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      database: "up",
      worker: {
        lastRunAt: heartbeat?.lastRunAt?.toISOString() ?? null,
        status: heartbeat?.status ?? null,
        stale,
      },
      time: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
