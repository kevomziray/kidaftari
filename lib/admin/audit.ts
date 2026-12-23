import "server-only";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

export type AdminAuditActor = {
  id: string;
  email: string;
  role: string;
} | null;

export type AdminAuditInput = {
  actor: AdminAuditActor;
  /** Used for failed sign-in events where no authenticated actor exists yet. */
  actorEmail?: string;
  actorRole?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  reason?: string;
  reference?: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
  userAgent?: string;
};

const SECRET_KEY = /password|passwd|secret|token|cookie|authorization|api[_-]?key|credential/i;

/**
 * Redacts sensitive keys from audit snapshots before they reach the database.
 * Callers must still pass only the minimum fields needed for an audit trail.
 */
export function redactForAudit(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((entry) => redactForAudit(entry, depth + 1));
  }
  if (typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SECRET_KEY.test(key) ? "[redacted]" : redactForAudit(entry, depth + 1);
    }
    return output;
  }
  return String(value);
}

export async function adminRequestMeta(): Promise<{ ipAddress?: string; userAgent?: string }> {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    const userAgent = requestHeaders.get("user-agent")?.slice(0, 512) || undefined;
    return {
      ipAddress: forwarded ? forwarded.slice(0, 64) : undefined,
      userAgent,
    };
  } catch {
    return {};
  }
}

/**
 * Appends one admin audit event. There are deliberately no update/delete
 * helpers for this table; corrections are new compensating events.
 */
export async function writeAdminAudit(input: AdminAuditInput): Promise<void> {
  await prisma.adminAuditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorEmail: input.actor?.email ?? input.actorEmail?.slice(0, 320) ?? null,
      actorRole: input.actor?.role ?? input.actorRole?.slice(0, 40) ?? null,
      action: input.action.slice(0, 80),
      targetType: input.targetType?.slice(0, 40) ?? null,
      targetId: input.targetId?.slice(0, 120) ?? null,
      reason: input.reason?.slice(0, 2000) ?? null,
      reference: input.reference?.slice(0, 120) ?? null,
      ipAddress: input.ipAddress?.slice(0, 64) ?? null,
      userAgent: input.userAgent?.slice(0, 512) ?? null,
      before: input.before === undefined ? undefined : (redactForAudit(input.before) as object),
      after: input.after === undefined ? undefined : (redactForAudit(input.after) as object),
    },
  });
}
