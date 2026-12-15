-- Stage 17: customer transaction receipts.
--
-- Nullable so the effective default follows the plan: credit receipts on for
-- paid plans, email receipts on for Pro and Enterprise.

ALTER TABLE "Business"
    ADD COLUMN "sendCreditConfirmations" BOOLEAN,
    ADD COLUMN "sendEmailReceipts" BOOLEAN;