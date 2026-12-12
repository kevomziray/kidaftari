-- Stage 9b: four-tier ladder.
--
-- Enterprise joins the plan enum; new businesses start with the five one-time
-- trial SMS credits rather than a monthly allowance.

ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'ENTERPRISE';

ALTER TABLE "Business" ALTER COLUMN "smsCredits" SET DEFAULT 5;
