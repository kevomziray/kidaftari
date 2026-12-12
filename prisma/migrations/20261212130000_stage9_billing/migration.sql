-- Stage 9: plans, SMS wallet and platform billing.
--
-- Additive. Existing businesses start on the free plan with a small SMS wallet.
-- Customer payments (Payment) stay separate from platform revenue (BillingPayment).

CREATE TYPE "Plan" AS ENUM ('FREE', 'STARTER', 'PRO');
CREATE TYPE "BillingPurpose" AS ENUM ('SUBSCRIPTION', 'SMS_TOPUP');
CREATE TYPE "BillingStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'CANCELLED');

ALTER TABLE "Business"
    ADD COLUMN "plan" "Plan" NOT NULL DEFAULT 'FREE',
    ADD COLUMN "planRenewsAt" TIMESTAMP(3),
    ADD COLUMN "smsCredits" INTEGER NOT NULL DEFAULT 10,
    ADD COLUMN "creditsRenewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Business"
    ADD CONSTRAINT "Business_smsCredits_non_negative" CHECK ("smsCredits" >= 0);

CREATE TABLE "BillingPayment" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "purpose" "BillingPurpose" NOT NULL,
    "plan" "Plan",
    "credits" INTEGER,
    "amountTzs" INTEGER NOT NULL,
    "status" "BillingStatus" NOT NULL DEFAULT 'PENDING',
    "provider" VARCHAR(32) NOT NULL DEFAULT 'manual',
    "providerReference" VARCHAR(191),
    "externalId" VARCHAR(191) NOT NULL,
    "payerPhone" VARCHAR(32),
    "paidAt" TIMESTAMP(3),
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingPayment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BillingPayment_amount_positive" CHECK ("amountTzs" > 0)
);

CREATE UNIQUE INDEX "BillingPayment_providerReference_key"
    ON "BillingPayment"("providerReference");
CREATE UNIQUE INDEX "BillingPayment_externalId_key" ON "BillingPayment"("externalId");
CREATE INDEX "BillingPayment_businessId_createdAt_idx"
    ON "BillingPayment"("businessId", "createdAt");
CREATE INDEX "BillingPayment_status_createdAt_idx" ON "BillingPayment"("status", "createdAt");

ALTER TABLE "BillingPayment"
    ADD CONSTRAINT "BillingPayment_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Platform revenue records are reachable only through the trusted connection.
DO $$
DECLARE
    table_name text;
    api_role text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['BillingPayment'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
        FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, api_role);
            END IF;
        END LOOP;
    END LOOP;
END $$;
