"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit";
import { passwordSchema } from "@/lib/auth-validation";
import { assertSameOrigin } from "@/lib/csrf";
import { requestAdminReset, resetAdminPassword } from "@/lib/platform-reset";
import { invalidState, type ActionState } from "@/lib/validation";

const emailSchema = z
  .string()
  .trim()
  .email("Enter the admin email address.")
  .max(320, "That email is too long.");

export async function requestAdminResetAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await assertSameOrigin();
    const parsed = z.object({ email: emailSchema }).safeParse(Object.fromEntries(formData));
    if (!parsed.success) return invalidState(parsed.error);

    const limit = await checkAuthRateLimit("reset", parsed.data.email);
    if (!limit.allowed) {
      return { message: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }

    const result = await requestAdminReset(parsed.data.email);
    if (!result.requested) {
      return {
        message: `No recovery phone is set for this admin. On the server run: pnpm admin:reset-code --email ${parsed.data.email} — then enter the code here.`,
      };
    }
    return {
      success: true,
      message:
        "If that admin exists, a six-digit code is on its way by SMS. It expires in 15 minutes.",
    };
  } catch (error) {
    console.error("Admin reset request failed", error);
    return { message: "We could not start the reset. Try again in a moment." };
  }
}

export async function completeAdminResetAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await assertSameOrigin();
    const parsed = z
      .object({
        email: emailSchema,
        code: z
          .string()
          .trim()
          .regex(/^\d{6}$/, "Enter the six-digit code."),
        password: passwordSchema,
      })
      .safeParse(Object.fromEntries(formData));
    if (!parsed.success) return invalidState(parsed.error);

    const limit = await checkAuthRateLimit("reset", parsed.data.email);
    if (!limit.allowed) {
      return { message: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
    }

    const result = await resetAdminPassword(
      parsed.data.email,
      parsed.data.code,
      parsed.data.password,
    );
    if (!result.ok) {
      if (result.reason === "locked") {
        return { message: "Too many wrong codes. Run the server command again for a new code." };
      }
      if (result.reason === "expired") {
        return { message: "That code has expired. Request a new one." };
      }
      return { message: "That email or code is not correct." };
    }
  } catch (error) {
    console.error("Admin reset failed", error);
    return { message: "We could not reset the password. Try again in a moment." };
  }
  redirect("/admin/login?reset=1");
}
