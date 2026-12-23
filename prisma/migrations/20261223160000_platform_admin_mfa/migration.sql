-- AlterTable
ALTER TABLE "admin_users" ADD COLUMN     "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mfaSecretEncrypted" TEXT;

-- CreateTable
CREATE TABLE "admin_login_challenges" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" TIMESTAMP(3),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_login_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_recovery_codes" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "codeHash" VARCHAR(255) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_login_challenges_tokenHash_key" ON "admin_login_challenges"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_login_challenges_adminId_idx" ON "admin_login_challenges"("adminId");

-- CreateIndex
CREATE INDEX "admin_login_challenges_expiresAt_idx" ON "admin_login_challenges"("expiresAt");

-- CreateIndex
CREATE INDEX "admin_recovery_codes_adminId_idx" ON "admin_recovery_codes"("adminId");

-- AddForeignKey
ALTER TABLE "admin_login_challenges" ADD CONSTRAINT "admin_login_challenges_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_recovery_codes" ADD CONSTRAINT "admin_recovery_codes_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- New admin-only tables are unreachable through Supabase anon/authenticated roles.
ALTER TABLE public."admin_login_challenges" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."admin_recovery_codes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_login_challenges" FROM PUBLIC;
REVOKE ALL ON TABLE public."admin_recovery_codes" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
    admin_table text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            FOREACH admin_table IN ARRAY ARRAY['admin_login_challenges', 'admin_recovery_codes'] LOOP
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', admin_table, api_role);
            END LOOP;
        END IF;
    END LOOP;
END $$;