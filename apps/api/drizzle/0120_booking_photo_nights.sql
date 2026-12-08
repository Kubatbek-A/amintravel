-- drizzle-kit (`db:generate --name booking_photo_nights`; it named the file 0110, renamed by hand)
-- by schema.ts, then made safe to run again by hand (stage 10, part 70; task 12, items 9, 17, 28):
-- the nights of the photos of Booking.com — a row per run of the job, its verdict and numbers — and
-- the three alerts of the night (the reading switched off, the browser down, the folder filling).
-- Additions only: the release before never reads the new table, and its kinds of alerts are all
-- still taken. A short wait for a lock, as 0119.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "booking_photo_nights" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"verdict" text NOT NULL,
	"stopped" text,
	"switched_off" boolean DEFAULT false NOT NULL,
	"queued" integer DEFAULT 0 NOT NULL,
	"opened" integer DEFAULT 0 NOT NULL,
	"ok" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"unknown" integer DEFAULT 0 NOT NULL,
	"checks" integer DEFAULT 0 NOT NULL,
	"rooms" integer DEFAULT 0 NOT NULL,
	"room_photos" integer DEFAULT 0 NOT NULL,
	"kinds" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"fetched" integer DEFAULT 0 NOT NULL,
	"asked" integer DEFAULT 0 NOT NULL,
	"used_bytes" bigint DEFAULT 0 NOT NULL,
	"limit_bytes" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_photo_nights_verdict_check" CHECK ("booking_photo_nights"."verdict" in ('good', 'bad', 'idle', 'no_browser')),
	CONSTRAINT "booking_photo_nights_stopped_check" CHECK ("booking_photo_nights"."stopped" in ('check', 'time', 'browser')),
	CONSTRAINT "booking_photo_nights_counts_check" CHECK ("booking_photo_nights"."queued" >= 0 and "booking_photo_nights"."opened" >= 0 and "booking_photo_nights"."ok" >= 0 and "booking_photo_nights"."failed" >= 0 and "booking_photo_nights"."unknown" >= 0 and "booking_photo_nights"."checks" >= 0 and "booking_photo_nights"."rooms" >= 0 and "booking_photo_nights"."room_photos" >= 0 and "booking_photo_nights"."fetched" >= 0 and "booking_photo_nights"."asked" >= 0 and "booking_photo_nights"."used_bytes" >= 0 and "booking_photo_nights"."limit_bytes" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "booking_photo_nights_started_at_idx" ON "booking_photo_nights" USING btree ("started_at");--> statement-breakpoint
-- The three alerts the night opens and closes.
ALTER TABLE "system_alerts" DROP CONSTRAINT IF EXISTS "system_alerts_kind_check";--> statement-breakpoint
ALTER TABLE "system_alerts" ADD CONSTRAINT "system_alerts_kind_check" CHECK ("system_alerts"."kind" in ('whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted', 'openai_quota', 'openai_key', 'ai_budget', 'ai_failing', 'model_rate_limited', 'supplier_auth', 'catalog_stale', 'kgs_rate', 'queue_stuck', 'dead_letter', 'delivery_failed', 'lost_messages', 'disk_low', 'backup_stale', 'backup_check_stale', 'public_down', 'probe', 'booking_reading_off', 'booking_browser_down', 'hotel_photos_folder'));
