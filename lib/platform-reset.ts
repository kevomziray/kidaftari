import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { getServerEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getSmsProvider } from "@/lib/sms";
import { writePlatformAudit } from "@/lib/platform-auth";

const TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function hashCode(code: string) {
  return createHmac("sha256", getServerEnv().AUTH_SECRET).update(code).digest("hex");
}

function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function findAdminByEmail(email: string) {
  return prisma.platformAdmin.findFirst({
    where: { email: email.trim().toLowerCase(), active: true },
    select: { id: true, email: true, phone: true },
  });
}

async function storeCode(adminId: string) {
  const code = newCode();
  await prisma.$transaction(async (tx) => {
    await tx.platformResetCode.updateMany({
      where: { adminId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.platformResetCode.create({
      data: {
        adminId,
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });
  });
  return code;
}

/**
 * Requests a recovery code. With a recovery phone the code is texted; without
 * one the caller is told to generate it on the server, since there is no email
 * provider to reach a platform admin.
 */
export async function requestAdminReset(email: string) {
  const admin = await findAdminByEmail(email);
  if (!admin) return { requested: true, channel: "none" as const };
  if (!admin.phone) return { requested: false, channel: "server" as const };

  const code = await storeCode(admin.id);
  await getSmsProvider().send({
    to: admin.phone,
    body: `KREDOO admin: your password reset code is ${code}. It expires in 15 minutes.`,
    senderId: process.env.SMS_SENDER_ID ?? null,
    clientReference: `admin-reset-${admin.id}`,
  });
  return { requested: true, channel: "sms" as const };
}

/** Used by the server script to mint a code that the operator can read. */
export async function issueAdminResetCode(email: string) {
  const admin = await findAdminByEmail(email);
  if (!admin) return null;
  const code = await storeCode(admin.id);
  return { code, expiresInMinutes: TTL_MS / 60_000 };
}

export async function resetAdminPassword(email: string, code: string, password: string) {
  const admin = await findAdminByEmail(email);
  if (!admin) return { ok: false as const, reason: "invalid" as const };

  const token = await prisma.platformResetCode.findFirst({
    where: { adminId: admin.id, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!token) return { ok: false as const, reason: "expired" as const };
  if (token.attempts >= MAX_ATTEMPTS) return { ok: false as const, reason: "locked" as const };

  const expected = Buffer.from(token.codeHash, "utf8");
  const actual = Buffer.from(hashCode(code), "utf8");
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);

  if (!matches) {
    await prisma.platformResetCode.update({
      where: { id: token.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false as const, reason: "invalid" as const };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction(async (tx) => {
    await tx.platformAdmin.update({ where: { id: admin.id }, data: { passwordHash } });
    await tx.platformSession.updateMany({
      where: { adminId: admin.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.platformResetCode.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    });
  });

  await writePlatformAudit({
    adminId: admin.id,
    action: "ADMIN_PASSWORD_RESET",
    entityType: "PlatformAdmin",
    entityId: admin.id,
    description: "Platform admin password reset with a recovery code.",
  });

  return { ok: true as const };
}
