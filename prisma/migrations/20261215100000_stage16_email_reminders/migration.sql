-- Stage 16: email reminders for Pro and Enterprise.

ALTER TABLE "Business"
    ADD COLUMN "emailRemindersEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Customer"
    ADD COLUMN "emailReminderEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "EmailSetting" (
    "id" VARCHAR(32) NOT NULL DEFAULT 'singleton',
    "provider" VARCHAR(16) NOT NULL DEFAULT 'console',
    "apiKeyEncrypted" TEXT,
    "fromAddress" VARCHAR(320),
    "fromName" VARCHAR(120),
    "updatedById" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailReminder" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "creditId" UUID NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "toEmail" VARCHAR(320) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body" TEXT NOT NULL,
    "amountTzs" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3),
    "sendAt" TIMESTAMP(3) NOT NULL,
    "notifyOwnerAt" TIMESTAMP(3),
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    "error" VARCHAR(255),
    "providerId" VARCHAR(160),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailReminder_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailReminder_status_sendAt_idx" ON "EmailReminder"("status", "sendAt");
CREATE INDEX "EmailReminder_businessId_status_idx" ON "EmailReminder"("businessId", "status");

ALTER TABLE public."EmailSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."EmailReminder" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."EmailSetting" FROM PUBLIC;
REVOKE ALL ON TABLE public."EmailReminder" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."EmailSetting" FROM %I', api_role);
            EXECUTE format('REVOKE ALL ON TABLE public."EmailReminder" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
