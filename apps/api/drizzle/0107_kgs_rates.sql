-- drizzle-kit (`db:generate --name kgs_rates`) by schema.ts, renumbered 0107 and made safe to run
-- again by hand (stage 10, part 59): the som rates the worker records, and the alert `kgs_rate`.
CREATE TABLE IF NOT EXISTS "kgs_rates" (
	"currency" text PRIMARY KEY NOT NULL,
	"rate" double precision NOT NULL,
	"derived" boolean DEFAULT false NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"refused_rate" double precision,
	"refused_kept" double precision,
	"refused_at" timestamp with time zone,
	CONSTRAINT "kgs_rates_currency_check" CHECK ("kgs_rates"."currency" in ('USD', 'EUR')),
	CONSTRAINT "kgs_rates_source_check" CHECK ("kgs_rates"."source" in ('kompas', 'manual')),
	CONSTRAINT "kgs_rates_rate_check" CHECK ("kgs_rates"."rate" > 0)
);
--> statement-breakpoint
ALTER TABLE "system_alerts" DROP CONSTRAINT IF EXISTS "system_alerts_kind_check";--> statement-breakpoint
ALTER TABLE "system_alerts" ADD CONSTRAINT "system_alerts_kind_check" CHECK ("system_alerts"."kind" in ('whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted', 'openai_quota', 'openai_key', 'ai_budget', 'ai_failing', 'model_rate_limited', 'supplier_auth', 'catalog_stale', 'kgs_rate', 'queue_stuck', 'dead_letter', 'delivery_failed', 'lost_messages', 'disk_low', 'backup_stale', 'backup_check_stale', 'public_down', 'probe'));--> statement-breakpoint
-- By hand: the rates set by hand so far are the first rows (`manual`, from now): the alert of no
-- rate of Kompas counts from here, and «Курс сома» says where the rate in force came from until
-- the worker reads Kompas's.
INSERT INTO "kgs_rates" ("currency", "rate", "source", "fetched_at")
SELECT rates."key", (rates."value")::text::double precision, 'manual', now()
FROM "settings", jsonb_each("settings"."value") AS rates
WHERE "settings"."key" = 'business.kgsRates' AND jsonb_typeof("settings"."value") = 'object'
  AND rates."key" IN ('USD', 'EUR') AND jsonb_typeof(rates."value") = 'number'
  AND (rates."value")::text::double precision > 0
ON CONFLICT ("currency") DO NOTHING;
