-- Stage 10: reminder modes and credit approval.
--
-- The on/off reminder flag gains a middle state: customers who accept exactly
-- one overdue notice. Cashiers who exceed a customer's credit limit raise an
-- approval instead of being refused outright.

CREATE TYPE "ReminderMode" AS ENUM ('SMS', 'FINAL_ONLY', 'NONE');
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "Customer" ADD COLUMN "reminderMode" "ReminderMode" NOT NULL DEFAULT 'SMS';

UPDATE "Customer"
   SET "reminderMode" = CASE
        WHEN "reminderEnabled" THEN 'SMS'::"ReminderMode"
        ELSE 'NONE'::"ReminderMode"
       END;

ALTER TABLE "Customer" DROP COLUMN "reminderEnabled";

CREATE TABLE "CreditApproval" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "requestedById" UUID,
    "decidedById" UUID,
    "amountTzs" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT,
    "items" JSONB,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "creditId" UUID,
    "idempotencyKey" VARCHAR(191) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "CreditApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CreditApproval_idempotencyKey_key" ON "CreditApproval"("idempotencyKey");
CREATE INDEX "CreditApproval_businessId_status_createdAt_idx"
    ON "CreditApproval"("businessId", "status", "createdAt");
CREATE INDEX "CreditApproval_customerId_status_idx"
    ON "CreditApproval"("customerId", "status");

ALTER TABLE "CreditApproval"
    ADD CONSTRAINT "CreditApproval_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditApproval"
    ADD CONSTRAINT "CreditApproval_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditApproval"
    ADD CONSTRAINT "CreditApproval_requestedById_fkey"
    FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreditApproval"
    ADD CONSTRAINT "CreditApproval_decidedById_fkey"
    FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE public."CreditApproval" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."CreditApproval" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."CreditApproval" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
