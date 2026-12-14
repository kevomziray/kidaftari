-- Stage 14: renewal cycle and immediate newcomer referral bonus.

ALTER TABLE "Business"
    ADD COLUMN "renewalReminder7At" TIMESTAMP(3),
    ADD COLUMN "renewalReminder1At" TIMESTAMP(3),
    ADD COLUMN "planDowngradedAt" TIMESTAMP(3);

ALTER TABLE "ReferralProgram"
    ADD COLUMN "refereeGrantOnJoin" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Referral"
    ADD COLUMN "refereeGrantedAt" TIMESTAMP(3);
