DO $$
BEGIN
  CREATE TYPE "LoginStatus" AS ENUM ('SUCCESS', 'FAILED', 'LOCKED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  CREATE TYPE "SystemEventSeverity" AS ENUM ('INFO', 'WARN', 'ERROR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "login_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "user_id" UUID,
  "email" TEXT NOT NULL,
  "status" "LoginStatus" NOT NULL,
  "failure_reason" TEXT,
  "ip_address" INET,
  "user_agent" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "login_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "login_history_tenant_id_created_at_idx"
  ON "login_history" ("tenant_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "login_history_user_id_created_at_idx"
  ON "login_history" ("user_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "system_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "severity" "SystemEventSeverity" NOT NULL,
  "source" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "system_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "system_events_tenant_id_created_at_idx"
  ON "system_events" ("tenant_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "system_events_tenant_id_severity_created_at_idx"
  ON "system_events" ("tenant_id", "severity", "created_at" DESC);
