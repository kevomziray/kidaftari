-- Stage 15: scheduler heartbeat for meaningful health checks.

CREATE TABLE "ServiceHeartbeat" (
    "id" VARCHAR(32) NOT NULL,
    "lastRunAt" TIMESTAMP(3) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'ok',
    "detail" VARCHAR(255),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceHeartbeat_pkey" PRIMARY KEY ("id")
);

ALTER TABLE public."ServiceHeartbeat" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ServiceHeartbeat" FROM PUBLIC;
DO $$
DECLARE
    api_role text;
BEGIN
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."ServiceHeartbeat" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;