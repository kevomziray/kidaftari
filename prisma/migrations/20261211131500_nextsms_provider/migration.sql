-- Stage 6: NextSMS provider support.
--
-- The application records which provider delivered a message, so the value is
-- added to the enum that SmsMessage.provider uses. Applied by itself because
-- PostgreSQL cannot use a new enum value in the same transaction that adds it.
ALTER TYPE "SmsProvider" ADD VALUE IF NOT EXISTS 'NEXTSMS';
