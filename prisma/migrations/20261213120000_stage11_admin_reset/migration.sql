-- Stage 11: platform admin password recovery.

ALTER TABLE "PlatformAdmin" ADD COLUMN "phone" VARCHAR(32);

CREATE TABLE "PlatformResetCode" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "codeHash" VARCHAR(255) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformResetCode_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformResetCode_adminId_expiresAt_idx"
    ON "PlatformResetCode"("adminId", "expiresAt");

ALTER TABLE "PlatformResetCode"
    ADD CONSTRAINT "PlatformResetCode_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE public."PlatformResetCode" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."PlatformResetCode" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."PlatformResetCode" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
