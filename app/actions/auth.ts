"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { destroySession, revokeCurrentSession, setSessionCookie } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { assertSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkAuthRateLimit, consumeAuthLimit } from "@/lib/auth-rate-limit";
import { newSession, SESSION_MAX_PER_USER } from "@/lib/session-token";
import { requestDevice } from "@/lib/device";
import { notifyOwnerOfNewDevice } from "@/lib/security-notifications";
import { registerSchema, resolveRegistrationContact, signInSchema } from "@/lib/auth-validation";
import { track } from "@/lib/analytics";
import { attributeKredooSignup } from "@/lib/referrals/kredoo";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";
import { publicInvalidState } from "@/lib/public-validation";
import type { ActionState } from "@/lib/validation";

// Unknown accounts still perform the same password work as known accounts.
const DUMMY_HASH = bcrypt.hashSync("dummy-account-timing-check", 12);

export async function registerAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  try {
    await assertSameOrigin();
    const parsed = registerSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return publicInvalidState(parsed.error, locale);
    const contact = resolveRegistrationContact(parsed.data);
    if (!contact) {
      return {
        message: copy.messages.genericError,
        errors: { phone: [copy.messages.incorrectCredentials] },
      };
    }
    const { identifier, businessPhone } = contact;
    const { password, ...profile } = parsed.data;
    const limit = await checkAuthRateLimit("register", identifier.email ?? identifier.phone!);
    if (!limit.allowed) return { message: copy.messages.tooManyAttempts(limit.retryAfterSeconds) };
    const passwordHash = await bcrypt.hash(password, 12);
    const { token, ...sessionData } = newSession();
    const device = await requestDevice();
    let createdBusinessId = "";
    let createdUserId = "";
    await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          businessName: profile.businessName,
          businessPhone,
          remindersEnabled: false,
          sendPaymentConfirmations: false,
        },
      });
      const user = await tx.user.create({
        data: {
          businessId: business.id,
          name: profile.name,
          ...identifier,
          passwordHash,
          role: "OWNER",
          lastLoginAt: new Date(),
        },
      });
      await writeAuditLog(
        {
          businessId: business.id,
          actorId: user.id,
          action: "BUSINESS_CREATED",
          entityType: "Business",
          entityId: business.id,
          description: "Business and owner created during registration.",
        },
        tx,
      );
      await revokeCurrentSession(tx);
      await tx.userSession.create({ data: { userId: user.id, ...sessionData, ...device } });
      createdBusinessId = business.id;
      createdUserId = user.id;
    });
    await track("signup", { businessId: createdBusinessId, userId: createdUserId });
    try {
      const store = await cookies();
      const referralCode = store.get("kredoo_ref")?.value;
      if (referralCode) {
        await attributeKredooSignup(createdBusinessId, referralCode, {
          phone: identifier.phone ?? null,
          email: identifier.email ?? null,
        });
        store.delete("kredoo_ref");
      }
    } catch (error) {
      // A referral problem must never block a signup.
      console.error("Referral attribution failed", error);
    }
    await setSessionCookie(token, sessionData.expiresAt);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { message: AUTH_COPY[locale].messages.registerDuplicate };
    }
    // Never expose database errors, credentials, form data or password hashes.
    return { message: AUTH_COPY[locale].messages.registerFailed };
  }
  redirect("/onboarding");
}

export async function signInAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  let destination = "/dashboard";
  try {
    await assertSameOrigin();
    const parsed = signInSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return publicInvalidState(parsed.error, locale);
    const { identifier, password } = parsed.data;
    const limit = await checkAuthRateLimit("signin", identifier.email ?? identifier.phone!);
    if (!limit.allowed)
      return { message: copy.messages.tooManyPleaseWait(limit.retryAfterSeconds) };
    const user = await prisma.user.findFirst({
      where: {
        ...(identifier.email ? { email: identifier.email } : { phone: identifier.phone }),
        active: true,
        business: { active: true },
      },
      include: { business: { select: { onboardingCompletedAt: true } } },
    });
    if (user) {
      const accountLimit = await consumeAuthLimit(`signin:user:${user.id}`, 10, 15 * 60);
      if (!accountLimit.allowed)
        return {
          message: copy.messages.tooManyPleaseWait(accountLimit.retryAfterSeconds),
        };
    }
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid) return { message: copy.messages.incorrectCredentials };
    const { token, ...sessionData } = newSession();
    const device = await requestDevice();
    let signedInFromNewDevice = false;
    await prisma.$transaction(async (tx) => {
      await revokeCurrentSession(tx);
      const previous =
        (await tx.userSession.findMany({
          where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { lastUsedAt: "desc" },
          select: { id: true, userAgent: true, ipAddress: true },
        })) ?? [];

      signedInFromNewDevice =
        previous.length > 0 &&
        !previous.some(
          (session) =>
            (session.userAgent ?? null) === device.userAgent &&
            (session.ipAddress ?? null) === device.ipAddress,
        );

      // Keep the most recent session besides this one, so a shared login cannot
      // quietly accumulate devices.
      if (previous.length >= SESSION_MAX_PER_USER) {
        const keep = previous.slice(0, SESSION_MAX_PER_USER - 1).map((session) => session.id);
        const revoke = previous
          .filter((session) => !keep.includes(session.id))
          .map((session) => session.id);
        if (revoke.length) {
          await tx.userSession.updateMany({
            where: { id: { in: revoke }, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }

      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await tx.userSession.create({
        data: { userId: user.id, ...sessionData, ...device },
      });
    });
    await setSessionCookie(token, sessionData.expiresAt);
    if (signedInFromNewDevice && user.role === "STAFF") {
      void notifyOwnerOfNewDevice({
        businessId: user.businessId,
        userId: user.id,
        staffName: user.name,
        userAgent: device.userAgent,
      });
    }
    if (!user.business.onboardingCompletedAt) destination = "/onboarding";
  } catch (error) {
    // Distinguish a rejected origin from an infrastructure failure; both used to
    // surface as "temporarily unavailable", which hid configuration mistakes.
    console.error("Sign-in failed", error);
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("blocked") || message.toLowerCase().includes("untrusted"))
      return { message: copy.messages.formBlocked };
    return { message: copy.messages.signInUnavailable };
  }
  redirect(destination);
}

export async function signOutAction() {
  await assertSameOrigin();
  await destroySession();
  redirect("/login");
}
