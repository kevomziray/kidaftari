import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Liveness and database readiness for the host's health check. */
export async function GET() {
  try {
    await prisma.$queryRaw`select 1`;
    return NextResponse.json(
      { status: "ok", database: "up", time: new Date().toISOString() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    console.error("Health check failed", error);
    return NextResponse.json({ status: "degraded", database: "down" }, { status: 503 });
  }
}
