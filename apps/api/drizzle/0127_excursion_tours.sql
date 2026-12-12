-- By hand from what drizzle-kit generated (stage 10, part 97 — the owner, 2026-12-12: «давай сделаем
-- отдельный раздел»): the agency's excursion tours and their dates (`excursion_tours`,
-- `excursion_tour_dates`, `IF NOT EXISTS`; the trigger of `updated_at` of migration 0001), and the
-- lead of an excursion tour: the source `excursion`, no offer (`leads_manual_check` takes it as a
-- manager's), its tour and date (`leads_excursion_check`), one per conversation, tour and date
-- (`leads_excursion_key`). No tour is written here: the managers paste them in the section. The
-- release before never reads the tables and never writes the new source. A short wait for a lock.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_tours" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"route" text NOT NULL,
	"departure_city" text NOT NULL,
	"nights" smallint NOT NULL,
	"includes" text,
	"arrival_fee" text,
	"single_fee" text,
	"program" text,
	"partner" text,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "excursion_tours_nights_check" CHECK ("excursion_tours"."nights" between 1 and 60),
	CONSTRAINT "excursion_tours_texts_check" CHECK (char_length("excursion_tours"."name") between 1 and 200 and char_length("excursion_tours"."country") between 1 and 60 and char_length("excursion_tours"."route") between 1 and 100 and char_length("excursion_tours"."departure_city") between 1 and 60 and char_length("excursion_tours"."includes") <= 4000 and char_length("excursion_tours"."arrival_fee") <= 500 and char_length("excursion_tours"."single_fee") <= 500 and char_length("excursion_tours"."program") <= 60000 and char_length("excursion_tours"."partner") <= 200 and char_length("excursion_tours"."note") <= 2000)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_tour_dates" (
	"tour_id" uuid NOT NULL,
	"departs_on" date NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	CONSTRAINT "excursion_tour_dates_tour_id_departs_on_pk" PRIMARY KEY("tour_id","departs_on"),
	CONSTRAINT "excursion_tour_dates_price_check" CHECK ("excursion_tour_dates"."price" > 0),
	CONSTRAINT "excursion_tour_dates_currency_check" CHECK ("excursion_tour_dates"."currency" in ('KGS', 'USD', 'EUR'))
);--> statement-breakpoint
ALTER TABLE "excursion_tour_dates" DROP CONSTRAINT IF EXISTS "excursion_tour_dates_tour_id_excursion_tours_id_fk";--> statement-breakpoint
ALTER TABLE "excursion_tour_dates" ADD CONSTRAINT "excursion_tour_dates_tour_id_excursion_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."excursion_tours"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "excursion_tours_country_name_key" ON "excursion_tours" USING btree (lower("country"),lower("name"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "excursion_tour_dates_departs_on_idx" ON "excursion_tour_dates" USING btree ("departs_on");--> statement-breakpoint
CREATE OR REPLACE TRIGGER excursion_tours_set_updated_at BEFORE UPDATE ON "excursion_tours" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_source_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_source_check" CHECK ("leads"."source" in ('ai', 'manager', 'excursion'));--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_manual_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_manual_check" CHECK (("leads"."offer_id" is not null or "leads"."source" in ('manager', 'excursion')) and char_length("leads"."hotel_name") between 1 and 200 and char_length("leads"."resort_name") between 1 and 100 and char_length("leads"."tour") between 1 and 500 and "leads"."nights" between 1 and 60 and "leads"."amount" >= 0 and "leads"."adults" between 1 and 20 and cardinality("leads"."children_ages") <= 10 and 0 <= all("leads"."children_ages") and 17 >= all("leads"."children_ages"));--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_excursion_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_excursion_check" CHECK ("leads"."source" <> 'excursion' or ("leads"."offer_id" is null and "leads"."hotel_name" is not null and "leads"."check_in" is not null));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leads_excursion_key" ON "leads" USING btree ("conversation_id","hotel_name","check_in") WHERE "leads"."source" = 'excursion';
