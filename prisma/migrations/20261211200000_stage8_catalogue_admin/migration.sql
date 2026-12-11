-- Stage 8: platform catalogue and super admin.
--
-- Additive. Shop products may now exist without a price (imported from the
-- catalogue, priced later), and may reference the catalogue entry they came
-- from. Admins live outside the tenant model entirely.

-- -----------------------------------------------------------------------------
-- Catalogue (platform-owned, never priced)
-- -----------------------------------------------------------------------------
CREATE TABLE "CatalogItem" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "nameSw" VARCHAR(120),
    "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "unit" VARCHAR(20) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CatalogItem_unit_allowed"
        CHECK ("unit" IN ('pcs', 'kg', 'g', 'litre', 'ml', 'bag', 'box'))
);

CREATE UNIQUE INDEX "CatalogItem_name_key" ON "CatalogItem"("name");
CREATE INDEX "CatalogItem_category_isActive_idx" ON "CatalogItem"("category", "isActive");

-- -----------------------------------------------------------------------------
-- Platform administrators (separate from tenant users on purpose)
-- -----------------------------------------------------------------------------
CREATE TABLE "PlatformAdmin" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformAdmin_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformAdmin_email_key" ON "PlatformAdmin"("email");

CREATE TABLE "PlatformSession" (
    "id" UUID NOT NULL,
    "adminId" UUID NOT NULL,
    "tokenHash" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformSession_tokenHash_key" ON "PlatformSession"("tokenHash");
CREATE INDEX "PlatformSession_adminId_expiresAt_idx" ON "PlatformSession"("adminId", "expiresAt");
CREATE INDEX "PlatformSession_expiresAt_idx" ON "PlatformSession"("expiresAt");

ALTER TABLE "PlatformSession"
    ADD CONSTRAINT "PlatformSession_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlatformAudit" (
    "id" UUID NOT NULL,
    "adminId" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(100) NOT NULL,
    "entityId" VARCHAR(191),
    "description" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlatformAudit_createdAt_idx" ON "PlatformAudit"("createdAt");
CREATE INDEX "PlatformAudit_entityType_entityId_idx" ON "PlatformAudit"("entityType", "entityId");

ALTER TABLE "PlatformAudit"
    ADD CONSTRAINT "PlatformAudit_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "PlatformAdmin"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Products: optional price, optional catalogue link
-- -----------------------------------------------------------------------------
ALTER TABLE "Product" ALTER COLUMN "unitPrice" DROP NOT NULL;
ALTER TABLE "Product" DROP CONSTRAINT "Product_unitPrice_positive";
ALTER TABLE "Product"
    ADD CONSTRAINT "Product_unitPrice_positive"
    CHECK ("unitPrice" IS NULL OR "unitPrice" > 0);

ALTER TABLE "Product" ADD COLUMN "catalogItemId" UUID;

CREATE INDEX "Product_catalogItemId_idx" ON "Product"("catalogItemId");

ALTER TABLE "Product"
    ADD CONSTRAINT "Product_catalogItemId_fkey"
    FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Access control
-- -----------------------------------------------------------------------------
-- Platform tables are reachable only through the trusted Prisma connection.
DO $$
DECLARE
    table_name text;
    api_role text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['CatalogItem', 'PlatformAdmin', 'PlatformSession', 'PlatformAudit'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
        FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, api_role);
            END IF;
        END LOOP;
    END LOOP;
END $$;
