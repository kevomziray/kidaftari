import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const ADMIN_SESSION_COOKIE = "kredoo_admin";
/** Short-lived because this identity can change the catalogue for every shop. */
export const ADMIN_SESSION_SECONDS = 60 * 60 * 8;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function newAdminSession() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ADMIN_SESSION_SECONDS * 1000),
  };
}

export async function setAdminSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function getAdminSession() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.platformSession.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      admin: { active: true },
    },
    select: { id: true, adminId: true, admin: { select: { email: true, name: true } } },
  });
  if (!session) return null;
  return session;
}

export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  return session;
}

export async function revokeAdminSession() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (token) {
    await prisma.platformSession.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  (await cookies()).delete(ADMIN_SESSION_COOKIE);
}

export async function writePlatformAudit(input: {
  adminId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  description?: string;
  metadata?: Record<string, unknown>;
}) {
  await prisma.platformAudit.create({
    data: {
      adminId: input.adminId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      description: input.description ?? null,
      metadata: input.metadata ? (input.metadata as object) : undefined,
    },
  });
}
