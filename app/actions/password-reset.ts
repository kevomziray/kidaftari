"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit";
import { passwordSchema } from "@/lib/auth-validation";
import { assertSameOrigin } from "@/lib/csrf";
import { requestPasswordReset, resetPassword } from "@/lib/password-reset";
import { invalidState, type ActionState } from "@/lib/validation";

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
  try {
    await assertSameOrigin();
    const parsed = requestSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return invalidState(parsed.error);

    const limit = await checkAuthRateLimit("reset", parsed.data.identifier);
    if (!limit.allowed) {
      return { message: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }

    const result = await requestPasswordReset(parsed.data.identifier);
    if (!result.sent) {
      return {
        message:
          "That account has no phone number, so we cannot text a code. Ask an administrator to reset it for you.",
      };
    }
    return {
      success: true,
      message: `If an account matches, a six-digit code is on its way by SMS. It expires in 10 minutes.`,
    };
  } catch (error) {
    console.error("Password reset request failed", error);
    return { message: "We could not send a code. Try again in a moment." };
  }
}

export async function completeResetAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let done = false;
  try {
    await assertSameOrigin();
    const parsed = completeSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) return invalidState(parsed.error);

    const limit = await checkAuthRateLimit("reset", parsed.data.identifier);
    if (!limit.allowed) {
      return { message: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }

    const result = await resetPassword(
      parsed.data.identifier,
      parsed.data.code,
      parsed.data.password,
    );
    if (!result.ok) {
      if (result.reason === "locked") {
        return { message: "Too many wrong codes. Request a new one." };
      }
      if (result.reason === "expired") {
        return { message: "That code has expired. Request a new one." };
      }
      return { message: "That code is not correct." };
    }
    done = true;
  } catch (error) {
    console.error("Password reset failed", error);
    return { message: "We could not reset the password. Try again in a moment." };
  }
  if (done) redirect("/login?reset=1");
  return {};
}
