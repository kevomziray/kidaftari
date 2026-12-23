"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit";
import { passwordSchema } from "@/lib/auth-validation";
import { assertSameOrigin } from "@/lib/csrf";
import { requestPasswordReset, resetPassword } from "@/lib/password-reset";
import { AUTH_COPY } from "@/lib/public-copy";
import { getPublicLocale } from "@/lib/public-locale";
import { publicInvalidState } from "@/lib/public-validation";
import type { ActionState } from "@/lib/validation";

const requestSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your phone number or email.").max(320),
});

const completeSchema = z.object({
  identifier: z.string().trim().min(3, "Enter your phone number or email.").max(320),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the six-digit code."),
  password: passwordSchema,
});

export async function requestResetAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  try {
    await assertSameOrigin();
    const parsed = requestSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return publicInvalidState(parsed.error, locale);

    const limit = await checkAuthRateLimit("reset", parsed.data.identifier);
    if (!limit.allowed) {
      return { message: copy.messages.tooManyAttempts(limit.retryAfterSeconds) };
    }

    const result = await requestPasswordReset(parsed.data.identifier);
    if (!result.sent) {
      return { message: copy.messages.resetNoPhone };
    }
    return {
      success: true,
      message: copy.messages.resetCodeSent,
    };
  } catch (error) {
    console.error("Password reset request failed", error);
    return { message: copy.messages.resetCouldNotSend };
  }
}

export async function completeResetAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const locale = await getPublicLocale();
  const copy = AUTH_COPY[locale];
  let done = false;
  try {
    await assertSameOrigin();
    const parsed = completeSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return publicInvalidState(parsed.error, locale);

    const limit = await checkAuthRateLimit("reset", parsed.data.identifier);
    if (!limit.allowed) {
      return { message: copy.messages.tooManyAttempts(limit.retryAfterSeconds) };
    }

    const result = await resetPassword(
      parsed.data.identifier,
      parsed.data.code,
      parsed.data.password,
    );
    if (!result.ok) {
      if (result.reason === "locked") {
        return { message: copy.messages.resetCodeLocked };
      }
      if (result.reason === "expired") {
        return { message: copy.messages.resetCodeExpired };
      }
      return { message: copy.messages.resetCodeIncorrect };
    }
    done = true;
  } catch (error) {
    console.error("Password reset failed", error);
    return { message: copy.messages.resetFailed };
  }
  if (done) redirect("/login?reset=1");
  return {};
}
