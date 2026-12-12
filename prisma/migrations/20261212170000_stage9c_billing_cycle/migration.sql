-- Stage 9c: monthly and annual billing.
--
-- Annual charges are ten months for twelve. The cycle is stored per payment so
-- renewals and admin reports can tell them apart.

CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');

ALTER TABLE "BillingPayment"
    ADD COLUMN "cycle" "BillingCycle" NOT NULL DEFAULT 'MONTHLY';
