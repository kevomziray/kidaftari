-- Stage 6: product catalogue and itemised credit.
--
-- Additive only. Existing credits keep their free-text description; new credits
-- may carry line items. Line items snapshot the item name and price at the time
-- of sale so a later catalogue edit can never rewrite history.

-- -----------------------------------------------------------------------------
-- Product catalogue
-- -----------------------------------------------------------------------------
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "unit" VARCHAR(20),
    "unitPrice" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Product_unitPrice_positive" CHECK ("unitPrice" > 0)
);

CREATE UNIQUE INDEX "Product_businessId_name_key" ON "Product"("businessId", "name");
CREATE INDEX "Product_businessId_isActive_idx" ON "Product"("businessId", "isActive");

ALTER TABLE "Product"
    ADD CONSTRAINT "Product_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Credit line items
-- -----------------------------------------------------------------------------
CREATE TABLE "CreditLineItem" (
    "id" UUID NOT NULL,
    "businessId" UUID NOT NULL,
    "creditId" UUID NOT NULL,
    "productId" UUID,
    "nameSnapshot" VARCHAR(120) NOT NULL,
    "unitPriceTzs" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "lineTotalTzs" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditLineItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CreditLineItem_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "CreditLineItem_unitPrice_positive" CHECK ("unitPriceTzs" > 0),
    CONSTRAINT "CreditLineItem_total_matches"
        CHECK ("lineTotalTzs" = "unitPriceTzs" * "quantity")
);

CREATE UNIQUE INDEX "CreditLineItem_businessId_id_key" ON "CreditLineItem"("businessId", "id");
CREATE INDEX "CreditLineItem_businessId_creditId_idx" ON "CreditLineItem"("businessId", "creditId");
CREATE INDEX "CreditLineItem_productId_idx" ON "CreditLineItem"("productId");

ALTER TABLE "CreditLineItem"
    ADD CONSTRAINT "CreditLineItem_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditLineItem"
    ADD CONSTRAINT "CreditLineItem_creditId_fkey"
    FOREIGN KEY ("creditId") REFERENCES "CreditTransaction"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CreditLineItem"
    ADD CONSTRAINT "CreditLineItem_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Append-only guardrail
-- -----------------------------------------------------------------------------
-- A credit line is part of an immutable financial record. Once written it can
-- only disappear by reversing the parent credit, never by editing or deleting
-- the line itself.
CREATE FUNCTION "kidaftari_preserve_credit_line"()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Credit lines are immutable. Reverse the credit instead.';
END;
$$ LANGUAGE plpgsql SET search_path = pg_catalog, public;

CREATE TRIGGER "CreditLineItem_preserve_history"
BEFORE UPDATE OR DELETE ON "CreditLineItem"
FOR EACH ROW EXECUTE FUNCTION "kidaftari_preserve_credit_line"();

-- -----------------------------------------------------------------------------
-- Access control
-- -----------------------------------------------------------------------------
-- All access goes through the trusted Prisma server and its tenant checks.
-- No Data API policies: browser roles must not access these tables.
DO $$
DECLARE
    table_name text;
    api_role text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['Product', 'CreditLineItem'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', table_name);
        FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, api_role);
            END IF;
        END LOOP;
    END LOOP;
    REVOKE ALL ON FUNCTION public.kidaftari_preserve_credit_line() FROM PUBLIC;
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON FUNCTION public.kidaftari_preserve_credit_line() FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
