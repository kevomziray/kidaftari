import "server-only";

import { prisma } from "@/lib/prisma";

const CRON_ID = "cron";
/** The external scheduler runs every five minutes; twenty minutes means it stopped. */
export const HEARTBEAT_STALE_MS = 20 * 60 * 1000;

export async function recordCronRun(status: "ok" | "error", detail?: string) {
  try {
    await prisma.serviceHeartbeat.upsert({
      where: { id: CRON_ID },
      create: {
        id: CRON_ID,
        lastRunAt: new Date(),
        status,
        detail: detail?.slice(0, 255) ?? null,
      },
      update: {
        lastRunAt: new Date(),
        status,
        detail: detail?.slice(0, 255) ?? null,
      },
    });
  } catch (error) {
    console.error("Could not record cron heartbeat", error);
  }
}

export async function readCronHeartbeat() {
  try {
    return await prisma.serviceHeartbeat.findUnique({
      where: { id: CRON_ID },
      select: { lastRunAt: true, status: true, detail: true },
    });
  } catch {
    return null;
  }
}
