import { z } from "zod";
import { normalizeTanzanianPhone } from "@/lib/security";

export const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .transform((value, ctx) => {
    try {
      return normalizeTanzanianPhone(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Enter a Tanzanian mobile number, e.g. 0712 345 678.",
      });
      return z.NEVER;
    }
  });

export const identifierSchema = z
  .string()
  .trim()
  .min(1, "Enter your phone or email.")
  .max(320)
  .transform((value, ctx) => {
    if (value.includes("@")) {
      const email = z.email().safeParse(value.toLowerCase());
      if (email.success) return { email: email.data, phone: null };
    } else {
      const phone = phoneSchema.safeParse(value);
      if (phone.success) return { email: null, phone: phone.data };
    }
    ctx.addIssue({ code: "custom", message: "Enter a valid email or Tanzanian mobile number." });
    return z.NEVER;
  });

// bcrypt processes at most 72 UTF-8 bytes; never silently truncate a password.
// Minimum length is deliberately low (6) so shop owners can pick a familiar
// short password; bcrypt cost 12 and the shared sign-in throttle carry the
// brute-force defence. Any characters are allowed, including symbols.
export const passwordSchema = z
  .string()
  .min(6, "Use at least 6 characters.")
  .max(72)
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Use at most 72 bytes (fewer for emoji or accented characters).",
  );

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Your full name is required.").max(160),
    /** Legacy identifier field: still accepted for existing clients and email sign-up. */
    identifier: identifierSchema.optional(),
    /** Single primary mobile number used for new registrations. */
    phone: phoneSchema.optional(),
    password: passwordSchema,
    businessName: z.string().trim().min(1, "Business name is required.").max(160),
    /** Optional secondary business phone; defaults to the primary number. */
    businessPhone: phoneSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.identifier && !value.phone) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter your phone number." });
    }
  });

/**
 * Works out the account identifier and business phone from either the new
 * phone-first payload or the legacy identifier payload.
 */
export function resolveRegistrationContact(input: {
  identifier?: { email: string | null; phone: string | null };
  phone?: string;
  businessPhone?: string;
}) {
  const identifier = input.identifier ?? (input.phone ? { email: null, phone: input.phone } : null);
  if (!identifier || (!identifier.email && !identifier.phone)) return null;
  return { identifier, businessPhone: input.businessPhone ?? identifier.phone ?? null };
}

export const signInSchema = z.object({
  identifier: identifierSchema,
  password: z
    .string()
    .min(1, "Password is required.")
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long."),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(1, "Full name is required.").max(160),
  identifier: identifierSchema,
  password: passwordSchema,
  role: z.literal("STAFF"),
});

export const onboardingSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("1"),
    businessName: z.string().trim().min(1, "Business name is required.").max(160),
  }),
  z.object({ step: z.literal("2"), businessPhone: phoneSchema }),
  z.object({
    step: z.literal("3"),
    address: z.string().trim().min(1, "Business location is required.").max(1000),
  }),
  z.object({ step: z.literal("4"), language: z.enum(["EN", "SW"]) }),
  z.object({ step: z.literal("5"), remindersEnabled: z.enum(["true", "false"]) }),
]);
