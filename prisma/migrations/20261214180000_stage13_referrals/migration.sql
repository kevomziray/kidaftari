-- Stage 13: portable referral kernel.
--
-- Programme-agnostic tables so the same engine can serve another SaaS later.

CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'QUALIFIED', 'REWARDED', 'REVERSED', 'CAPPED');

CREATE TABLE "ReferralProgram" (
    "id" VARCHAR(32) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "rewardReferrerUnits" INTEGER NOT NULL DEFAULT 100,
    "rewardRefereeUnits" INTEGER NOT NULL DEFAULT 50,
    "vestingDays" INTEGER NOT NULL DEFAULT 14,
    "monthlyRewardCap" INTEGER NOT NULL DEFAULT 10,
    "minQualifyingAmountTzs" INTEGER NOT NULL DEFAULT 2500,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralProgram_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReferralCode" (
    "id" UUID NOT NULL,
    "programId" VARCHAR(32) NOT NULL,
    "participantId" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReferralCode_code_key" ON "ReferralCode"("code");
CREATE INDEX "ReferralCode_programId_participantId_idx"
    ON "ReferralCode"("programId", "participantId");

CREATE TABLE "Referral" (
    "id" UUID NOT NULL,
    "programId" VARCHAR(32) NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "referrerId" UUID NOT NULL,
    "refereeId" UUID NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "rewardReferrerUnits" INTEGER NOT NULL,
    "rewardRefereeUnits" INTEGER NOT NULL,
    "qualifiedAt" TIMESTAMP(3),
    "vestAt" TIMESTAMP(3),
    "rewardedAt" TIMESTAMP(3),
    "reversedAt" TIMESTAMP(3),
    "note" VARCHAR(255),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Referral_programId_refereeId_key" ON "Referral"("programId", "refereeId");
CREATE INDEX "Referral_referrerId_status_createdAt_idx"
    ON "Referral"("referrerId", "status", "createdAt");
CREATE INDEX "Referral_status_vestAt_idx" ON "Referral"("status", "vestAt");

ALTER TABLE "ReferralCode"
    ADD CONSTRAINT "ReferralCode_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "ReferralProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Referral"
    ADD CONSTRAINT "Referral_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "ReferralProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public."ReferralProgram" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ReferralCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Referral" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ReferralProgram" FROM PUBLIC;
REVOKE ALL ON TABLE public."ReferralCode" FROM PUBLIC;
REVOKE ALL ON TABLE public."Referral" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."ReferralProgram" FROM %I', api_role);
            EXECUTE format('REVOKE ALL ON TABLE public."ReferralCode" FROM %I', api_role);
            EXECUTE format('REVOKE ALL ON TABLE public."Referral" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
