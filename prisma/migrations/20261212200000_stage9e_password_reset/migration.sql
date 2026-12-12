-- Stage 9e: password recovery.
--
-- Reuses the PasswordResetToken table that existed but was never wired up,
-- adding an attempt counter and relaxing the unique index so two users can hold
-- the same six-digit code at once.

ALTER TABLE "PasswordResetToken"
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

DROP INDEX "PasswordResetToken_tokenHash_key";
CREATE INDEX "PasswordResetToken_tokenHash_idx" ON "PasswordResetToken"("tokenHash");
