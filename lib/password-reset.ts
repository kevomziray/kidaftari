import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { getServerEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { normalizeTanzanianPhone } from "@/lib/security";
import { getSmsProvider } from "@/lib/sms";

const TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function hashCode(code: string) {
  return createHmac("sha256", getServerEnv().AUTH_SECRET).update(code).digest("hex");
}

function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Finds the account behind a phone number or email, without leaking whether it exists. */
export async function findUserByIdentifier(identifier: string) {
  const value = identifier.trim();
  if (!value) return null;

  if (value.includes("@")) {
    return prisma.user.findFirst({
      where: { email: value.toLowerCase(), active: true },
      select: { id: true, name: true, phone: true, email: true },
    });
  }

  try {
    const phone = normalizeTanzanianPhone(value);
    return prisma.user.findFirst({
      where: { phone, active: true },
      select: { id: true, name: true, phone: true, email: true },
    });
  } catch {
    return null;
  }
}

/**
 * Issues a six-digit code by SMS. Only phone accounts can self-serve; email-only
 * accounts need an administrator because no email provider is configured.
 */
export async function requestPasswordReset(identifier: string) {
  const user = await findUserByIdentifier(identifier);
  if (!user) return { sent: true, channel: "none" as const };
  if (!user.phone) return { sent: false, channel: "email-only" as const };

  const code = newCode();
  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashCode(code),
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });
  });

  await getSmsProvider().send({
    to: user.phone,
    body: `KREDOO: your password reset code is ${code}. It expires in 10 minutes. If you did not ask for this, ignore it.`,
    senderId: process.env.SMS_SENDER_ID ?? null,
    clientReference: `reset-${user.id}`,
  });

  return { sent: true, channel: "sms" as const };
}

export async function resetPassword(identifier: string, code: string, password: string) {
  const user = await findUserByIdentifier(identifier);
  if (!user) return { ok: false as const, reason: "invalid" as const };

  const token = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!token) return { ok: false as const, reason: "expired" as const };
  if (token.attempts >= MAX_ATTEMPTS) return { ok: false as const, reason: "locked" as const };

  const expected = Buffer.from(token.tokenHash, "utf8");
  const actual = Buffer.from(hashCode(code), "utf8");
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);

  if (!matches) {
    await prisma.passwordResetToken.update({
      where: { id: token.id },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false as const, reason: "invalid" as const };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    // Every existing session is revoked: recovering an account signs the others out.
    await tx.userSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.passwordResetToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    });
  });

  return { ok: true as const };
}
