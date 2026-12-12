import { z } from "zod";

const environmentSchema = z.object({
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid PostgreSQL connection URL."),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must contain at least 32 characters."),
  CRON_SECRET: z.string().min(32, "CRON_SECRET must contain at least 32 characters.").optional(),
  APP_ORIGIN: z
    .string()
    .min(1)
    .default("http://localhost:3000")
    .transform((value) => value.split(",").map((origin) => origin.trim().replace(/\/$/, "")))
    .refine((origins) => origins.every((origin) => z.string().url().safeParse(origin).success), {
      message: "APP_ORIGIN must contain one or more valid comma-separated URLs.",
    }),
  SMS_PROVIDER: z.enum(["console", "webhook", "nextsms"]).default("console"),
  SMS_SENDER_ID: z.string().max(32).optional(),
  SMS_WEBHOOK_URL: z.string().url().optional().or(z.literal("")),
  SMS_WEBHOOK_TOKEN: z.string().optional(),
  NEXTSMS_API_TOKEN: z.string().min(1).optional(),
  NEXTSMS_SENDER_ID: z.string().max(32).optional(),
  NEXTSMS_BASE_URL: z.string().url().optional(),
  NEXTSMS_CALLBACK_TOKEN: z.string().min(16).optional(),
  AZAMPAY_CLIENT_ID: z.string().optional(),
  AZAMPAY_CLIENT_SECRET: z.string().optional(),
  AZAMPAY_APP_NAME: z.string().optional(),
  AZAMPAY_ENV: z.enum(["sandbox", "production"]).optional(),
  AZAMPAY_PROVIDER: z.string().optional(),
  AZAMPAY_CALLBACK_SECRET: z.string().min(16).optional(),
});

/**
 * Validate server-only configuration at a deliberate application boundary.
 * Do not import this from client components or expose its values with NEXT_PUBLIC_.
 */
export function getServerEnv() {
  return environmentSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    APP_ORIGIN: process.env.APP_ORIGIN,
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    SMS_SENDER_ID: process.env.SMS_SENDER_ID,
    SMS_WEBHOOK_URL: process.env.SMS_WEBHOOK_URL,
    SMS_WEBHOOK_TOKEN: process.env.SMS_WEBHOOK_TOKEN,
    NEXTSMS_API_TOKEN: process.env.NEXTSMS_API_TOKEN,
    NEXTSMS_SENDER_ID: process.env.NEXTSMS_SENDER_ID,
    NEXTSMS_BASE_URL: process.env.NEXTSMS_BASE_URL,
    NEXTSMS_CALLBACK_TOKEN: process.env.NEXTSMS_CALLBACK_TOKEN,
    AZAMPAY_CLIENT_ID: process.env.AZAMPAY_CLIENT_ID,
    AZAMPAY_CLIENT_SECRET: process.env.AZAMPAY_CLIENT_SECRET,
    AZAMPAY_APP_NAME: process.env.AZAMPAY_APP_NAME,
    AZAMPAY_ENV: process.env.AZAMPAY_ENV,
    AZAMPAY_PROVIDER: process.env.AZAMPAY_PROVIDER,
    AZAMPAY_CALLBACK_SECRET: process.env.AZAMPAY_CALLBACK_SECRET,
  });
}
