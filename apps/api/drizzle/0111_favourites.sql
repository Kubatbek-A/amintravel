-- drizzle-kit (`db:generate --name favourites`) by schema.ts, renumbered 0111 (the numbers of the
-- parts of stage 10 that run at once) and made safe to run again by hand, as every migration after
-- 0026.
--
-- «Избранное» (stage 10, part 63): the tours and the searches a manager saved, their own. Only
-- added: two tables, nothing else changes.
CREATE TABLE IF NOT EXISTS "favourite_searches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"customer_id" uuid,
	"name" text NOT NULL,
	"params" jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favourite_searches_name_check" CHECK (char_length("favourite_searches"."name") between 1 and 80),
	CONSTRAINT "favourite_searches_note_check" CHECK (char_length("favourite_searches"."note") <= 200)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "favourite_tours" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid NOT NULL,
	"offer_id" uuid,
	"customer_id" uuid,
	"hotel_name" text NOT NULL,
	"check_in" date NOT NULL,
	"snapshot" jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favourite_tours_note_check" CHECK (char_length("favourite_tours"."note") <= 200)
);
--> statement-breakpoint
ALTER TABLE "favourite_searches" DROP CONSTRAINT IF EXISTS "favourite_searches_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "favourite_searches" ADD CONSTRAINT "favourite_searches_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourite_searches" DROP CONSTRAINT IF EXISTS "favourite_searches_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "favourite_searches" ADD CONSTRAINT "favourite_searches_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourite_tours" DROP CONSTRAINT IF EXISTS "favourite_tours_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "favourite_tours" ADD CONSTRAINT "favourite_tours_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourite_tours" DROP CONSTRAINT IF EXISTS "favourite_tours_offer_id_offers_id_fk";--> statement-breakpoint
ALTER TABLE "favourite_tours" ADD CONSTRAINT "favourite_tours_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favourite_tours" DROP CONSTRAINT IF EXISTS "favourite_tours_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "favourite_tours" ADD CONSTRAINT "favourite_tours_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "favourite_searches_manager_id_idx" ON "favourite_searches" USING btree ("manager_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "favourite_searches_customer_id_idx" ON "favourite_searches" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "favourite_tours_manager_id_idx" ON "favourite_tours" USING btree ("manager_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "favourite_tours_manager_id_offer_id_key" ON "favourite_tours" USING btree ("manager_id","offer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "favourite_tours_offer_id_idx" ON "favourite_tours" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "favourite_tours_customer_id_idx" ON "favourite_tours" USING btree ("customer_id");
