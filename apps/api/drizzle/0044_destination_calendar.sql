-- drizzle-kit (`db:generate --name destination_calendar`) by schema.ts, then made safe to run again
-- by hand (stage 6, part 5k), as every migration after 0026.
--
-- What each direction of a supplier — a departure city and a country — sells and when: the names
-- of its tours on a block of seats and of the others, and the days of departure of each kind. The
-- worker fills it every night (`destination.sync`); the AI's tool `suggest_destinations` reads it.
CREATE TABLE IF NOT EXISTS "destination_calendar" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"departure_external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"block_tours" text[] DEFAULT '{}'::text[] NOT NULL,
	"other_tours" text[] DEFAULT '{}'::text[] NOT NULL,
	"block_dates" date[] DEFAULT '{}'::date[] NOT NULL,
	"dates" date[] DEFAULT '{}'::date[] NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "destination_calendar" DROP CONSTRAINT IF EXISTS "destination_calendar_supplier_id_suppliers_id_fk";--> statement-breakpoint
ALTER TABLE "destination_calendar" ADD CONSTRAINT "destination_calendar_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "destination_calendar_direction_key" ON "destination_calendar" USING btree ("supplier_id","departure_external_id","country_external_id");
--> statement-breakpoint
CREATE OR REPLACE TRIGGER destination_calendar_set_updated_at BEFORE UPDATE ON "destination_calendar" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
