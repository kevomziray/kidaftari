-- Stage 9d: funnel analytics.
--
-- Minimal event log for measuring signup -> limit -> upgrade. No customer data.

CREATE TABLE "AnalyticsEvent" (
    "id" UUID NOT NULL,
    "businessId" UUID,
    "userId" UUID,
    "event" VARCHAR(60) NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AnalyticsEvent_event_createdAt_idx" ON "AnalyticsEvent"("event", "createdAt");
CREATE INDEX "AnalyticsEvent_businessId_createdAt_idx"
    ON "AnalyticsEvent"("businessId", "createdAt");

DO $$
DECLARE
    api_role text;
BEGIN
    ALTER TABLE public."AnalyticsEvent" ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public."AnalyticsEvent" FROM PUBLIC;
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
            EXECUTE format('REVOKE ALL ON TABLE public."AnalyticsEvent" FROM %I', api_role);
        END IF;
    END LOOP;
END $$;
