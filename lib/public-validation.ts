import type { ZodError } from "zod";
import { AUTH_COPY, localizeFieldErrors, type PublicLocale } from "@/lib/public-copy";
import type { ActionState } from "@/lib/validation";

/** Zod failure turned into the public form state, in the visitor's language. */
export function publicInvalidState(error: ZodError, locale: PublicLocale): ActionState {
  return {
    message: AUTH_COPY[locale].messages.genericError,
    errors: localizeFieldErrors(locale, error.flatten().fieldErrors),
  };
}
