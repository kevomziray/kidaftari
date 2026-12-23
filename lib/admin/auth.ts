import "server-only";

import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasAdminPermission, isAdminRole, type AdminPermission } from "@/lib/admin/roles";
import { writeAdminAudit } from "@/lib/admin/audit";

export const ADMIN_CONSOLE_COOKIE = "kredoo_platform_admin";
export const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;

/** Same-cost dummy hash so unknown admin emails do the same work as known ones. */
const DUMMY_HASH = bcrypt.hashSync("admin-console-timing-placeholder", 12);

export type AdminActor = {
  id: string;
  email: string;
  name: string;
  role: string;
  sessionId: string;
  timezone: string;
};

export function hashAdminToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newAdminSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashAdminToken(token),
    expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS),
  };
}

function identifierHash(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

export async function getAdminActor(): Promise<AdminActor | null> {
  let token: string | undefined;
  try {
    token = (await cookies()).get(ADMIN_CONSOLE_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    const session = await prisma.adminSession.findUnique({
      where: { tokenHash: hashAdminToken(token) },
      include: {
        admin: { select: { id: true, email: true, name: true, role: true, active: true } },
      },
    });
    const now = new Date();
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      !session.admin.active ||
      !isAdminRole(session.admin.role)
    ) {
      return null;
    }
    // Admin-owned session activity only; never touches tenant records.
    await prisma.adminSession
      .update({ where: { id: session.id }, data: { lastSeenAt: now } })
      .catch(() => undefined);
    return {
      id: session.admin.id,
      email: session.admin.email,
      name: session.admin.name,
      role: session.admin.role,
      sessionId: session.id,
      timezone: "Africa/Dar_es_Salaam",
    };
  } catch {
    // A missing admin schema (migration not applied) must fail closed, not 500.
    console.error("Admin session lookup failed");
    return null;
  }
}

export async function requireAdminPage(permission?: AdminPermission) {
  const actor = await getAdminActor();
  if (!actor) redirect("/platform-admin/login");
  if (permission && !hasAdminPermission(actor.role, permission)) {
    await recordAdminAccessDenied(actor, permission);
    return { actor, allowed: false as const };
  }
  return { actor, allowed: true as const };
}

export async function recordAdminAccessDenied(actor: AdminActor, permission: string) {
  const meta = await requestMeta();
  await writeAdminAudit({
    actor,
    action: "ADMIN_ACCESS_DENIED",
    targetType: "permission",
    targetId: permission.slice(0, 120),
    reason: "Role lacks required permission",
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  }).catch(() => undefined);
}
async function requestMeta(): Promise<{ ipAddress?: string; userAgent?: string }> {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    return {
      ipAddress: forwarded ? forwarded.slice(0, 64) : undefined,
      userAgent: requestHeaders.get("user-agent")?.slice(0, 512) || undefined,
    };
  } catch {
    return {};
  }
}

export async function isAdminLoginRateLimited(email: string): Promise<boolean> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const failures = await prisma.adminLoginAttempt.count({
    where: { keyHash: identifierHash(email), createdAt: { gte: since } },
  });
  return failures >= MAX_LOGIN_FAILURES;
}

export async function recordAdminLoginFailure(email: string): Promise<void> {
  await prisma.adminLoginAttempt.create({ data: { keyHash: identifierHash(email) } });
  await prisma.adminLoginAttempt
    .deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } })
    .catch(() => undefined);
}

export async function clearAdminLoginFailures(email: string): Promise<void> {
  await prisma.adminLoginAttempt
    .deleteMany({ where: { keyHash: identifierHash(email) } })
    .catch(() => undefined);
}

export async function verifyAdminCredentials(email: string, password: string) {
  const admin = await prisma.adminUser.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !admin.active || !valid) return null;
  return admin;
}

export async function setAdminSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(ADMIN_CONSOLE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function createAdminSession(
  adminId: string,
  meta: { ipAddress?: string; userAgent?: string },
) {
  const { token, tokenHash, expiresAt } = newAdminSessionToken();
  await prisma.adminSession.create({
    data: {
      adminId,
      tokenHash,
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
  await setAdminSessionCookie(token, expiresAt);
  return { expiresAt };
}

export async function verifyAdminStepUp(actor: AdminActor, password: string): Promise<boolean> {
  if (!password) return false;
  const admin = await prisma.adminUser.findUnique({
    where: { id: actor.id },
    select: { passwordHash: true, active: true },
  });
  if (!admin?.active) return false;
  return bcrypt.compare(password, admin.passwordHash);
}

export async function revokeCurrentAdminSession(actor: AdminActor) {
  await prisma.adminSession.updateMany({
    where: { id: actor.sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  try {
    (await cookies()).delete(ADMIN_CONSOLE_COOKIE);
  } catch {
    // Cookie deletion is best-effort when the session row is already revoked.
  }
}

export async function revokeOtherAdminSessions(actor: AdminActor) {
  const result = await prisma.adminSession.updateMany({
    where: { adminId: actor.id, id: { not: actor.sessionId }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function revokeAdminSessionsFor(adminId: string) {
  const result = await prisma.adminSession.updateMany({
    where: { adminId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export function isAdminSessionCookiePresent(requestCookies: {
  get: (name: string) => { value: string } | undefined;
}) {
  return Boolean(requestCookies.get(ADMIN_CONSOLE_COOKIE)?.value);
}
