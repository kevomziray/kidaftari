warn The configuration property `package.json#prisma` is deprecated and will be removed in Prisma 7. Please migrate to a Prisma config file (e.g., `prisma.config.ts`).
For more information, see: https://pris.ly/prisma-config
System.Management.Automation.RemoteException
-- CreateTable
CREATE TABLE "admin_users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "role" VARCHAR(40) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Africa/Dar_es_Salaam',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMP(3),

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "actorEmail" VARCHAR(320),
    "actorRole" VARCHAR(40),
    "action" VARCHAR(80) NOT NULL,
    "targetType" VARCHAR(40),
    "targetId" VARCHAR(120),
    "reason" TEXT,
    "reference" VARCHAR(120),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(512),
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_notes" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_support_requests" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "reference" VARCHAR(120),
    "scope" VARCHAR(200) NOT NULL,
    "requestedExpiresAt" TIMESTAMP(3),
    "status" VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_support_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_saved_views" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "query" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_saved_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_login_attempts" (
    "id" UUID NOT NULL,
    "keyHash" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_email_key" ON "admin_users"("email");

-- CreateIndex
CREATE INDEX "admin_users_role_idx" ON "admin_users"("role");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_tokenHash_key" ON "admin_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "admin_sessions_adminId_expiresAt_idx" ON "admin_sessions"("adminId", "expiresAt");

-- CreateIndex
CREATE INDEX "admin_sessions_expiresAt_idx" ON "admin_sessions"("expiresAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_actorId_createdAt_idx" ON "admin_audit_logs"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_audit_logs_targetType_targetId_idx" ON "admin_audit_logs"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "admin_audit_logs_action_createdAt_idx" ON "admin_audit_logs"("action", "createdAt");

-- CreateIndex
CREATE INDEX "admin_notes_businessId_createdAt_idx" ON "admin_notes"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_support_requests_businessId_createdAt_idx" ON "admin_support_requests"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "admin_support_requests_status_createdAt_idx" ON "admin_support_requests"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "admin_saved_views_adminId_name_key" ON "admin_saved_views"("adminId", "name");

-- CreateIndex
CREATE INDEX "admin_login_attempts_keyHash_createdAt_idx" ON "admin_login_attempts"("keyHash", "createdAt");

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_support_requests" ADD CONSTRAINT "admin_support_requests_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_support_requests" ADD CONSTRAINT "admin_support_requests_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_saved_views" ADD CONSTRAINT "admin_saved_views_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "admin_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Isolated admin tables are unreachable through Supabase anon/authenticated roles.
ALTER TABLE public."admin_users" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_users" FROM PUBLIC;
ALTER TABLE public."admin_sessions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_sessions" FROM PUBLIC;
ALTER TABLE public."admin_audit_logs" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_audit_logs" FROM PUBLIC;
ALTER TABLE public."admin_notes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_notes" FROM PUBLIC;
ALTER TABLE public."admin_support_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_support_requests" FROM PUBLIC;
ALTER TABLE public."admin_saved_views" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_saved_views" FROM PUBLIC;
ALTER TABLE public."admin_login_attempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."admin_login_attempts" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
    admin_table text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            FOREACH admin_table IN ARRAY ARRAY[
              'admin_users','admin_sessions','admin_audit_logs','admin_notes',
              'admin_support_requests','admin_saved_views','admin_login_attempts'
            ] LOOP
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', admin_table, api_role);
            END LOOP;
        END IF;
    END LOOP;
END $$;

-- The admin audit log is append-only: UPDATE, DELETE and TRUNCATE are rejected
-- at the database layer. Corrections use a new compensating audit event.
CREATE OR REPLACE FUNCTION public."admin_audit_logs_block_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'admin_audit_logs is append-only; record a compensating event instead';
END;
$$;

CREATE TRIGGER "admin_audit_logs_no_update_delete"
BEFORE UPDATE OR DELETE ON public."admin_audit_logs"
FOR EACH ROW EXECUTE FUNCTION public."admin_audit_logs_block_mutation"();

CREATE TRIGGER "admin_audit_logs_no_truncate"
BEFORE TRUNCATE ON public."admin_audit_logs"
FOR EACH STATEMENT EXECUTE FUNCTION public."admin_audit_logs_block_mutation"();