"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit";
import { prisma } from "@/lib/prisma";
import { newAdminSession, revokeAdminSession, setAdminSessionCookie } from "@/lib/platform-auth";
import { adminSignInSchema, type ActionState } from "@/lib/validation";

// Same timing defence as tenant sign-in: unknown accounts still pay for a hash.
const DUMMY_HASH = bcrypt.hashSync("admin-account-timing-check", 12);

export async function adminSignInAction(_: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await assertSameOrigin();
    const parsed = adminSignInSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return { message: "Enter your email and password." };

    const email = parsed.data.email.trim().toLowerCase();
    const limit = await checkAuthRateLimit("admin-signin", email);
    if (!limit.allowed) {
      return { message: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }

    const admin = await prisma.platformAdmin.findFirst({
      where: { email, active: true },
    });
    const valid = await bcrypt.compare(parsed.data.password, admin?.passwordHash ?? DUMMY_HASH);
    if (!admin || !valid) return { message: "Email or password is incorrect." };

    const { token, tokenHash, expiresAt } = newAdminSession();
    await prisma.platformSession.create({ data: { adminId: admin.id, tokenHash, expiresAt } });
    await prisma.platformAdmin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });
    await setAdminSessionCookie(token, expiresAt);
  } catch (error) {
    console.error("Admin sign-in failed", error);
    return { message: "Sign-in is temporarily unavailable. Refresh the page and try again." };
  }
  redirect("/admin");
}

export async function adminSignOutAction() {
  await assertSameOrigin();
  await revokeAdminSession();
  redirect("/admin/login");
}
