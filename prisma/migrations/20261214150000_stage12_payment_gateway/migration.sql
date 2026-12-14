-- Stage 12: configurable payment gateway.
--
-- The active gateway and its credentials move out of environment variables and
-- into one settings row that platform admins can edit. Secrets are encrypted.

CREATE TABLE "PaymentGatewaySetting" (
    "id" VARCHAR(32) NOT NULL DEFAULT 'singleton',
    "provider" VARCHAR(32) NOT NULL DEFAULT 'manual',
    "baseUrl" VARCHAR(255),
    "apiTokenEncrypted" TEXT,
    "signingSecretEncrypted" TEXT,
    "updatedById" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentGatewaySetting_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "BillingPayment" ADD COLUMN "providerEventId" VARCHAR(191);
CREATE UNIQUE INDEX "BillingPayment_providerEventId_key"
    ON "BillingPayment"("providerEventId");

ALTER TABLE public."PaymentGatewaySetting" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."PaymentGatewaySetting" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."PaymentGatewaySetting" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
