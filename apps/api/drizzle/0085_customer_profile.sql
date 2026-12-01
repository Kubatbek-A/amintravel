-- drizzle-kit (`db:generate --name customer_profile`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 46, slice 2; task 3, item 4): the rest of the profile of a customer a manager
-- writes — the numbers after the first, the e-mail, the birthday, the city (the owner of 2026-12-01:
-- no passport, no copy of a document) — the archive instead of a deletion (`archived_at`), and the
-- history of a customer (`customer_changes`: who, when, before, after). Additions only; every
-- customer there is gets no extra number, nothing archived, an empty history.
CREATE TABLE IF NOT EXISTS "customer_changes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"manager_id" uuid,
	"field" text NOT NULL,
	"before" text,
	"after" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_changes_field_check" CHECK ("customer_changes"."field" in ('created', 'name', 'phones', 'instagram', 'email', 'birthday', 'city', 'source', 'sourceNote', 'tags', 'note', 'archived', 'aiOff'))
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "extra_phones" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "email" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "birthday" date;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "city" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_changes" DROP CONSTRAINT IF EXISTS "customer_changes_customer_id_customers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_changes" ADD CONSTRAINT "customer_changes_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_changes" DROP CONSTRAINT IF EXISTS "customer_changes_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_changes" ADD CONSTRAINT "customer_changes_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_changes_customer_id_idx" ON "customer_changes" USING btree ("customer_id","at");--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_extra_phones_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_extra_phones_check" CHECK (cardinality("customers"."extra_phones") = 0 or array_to_string("customers"."extra_phones", ',') ~ '^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$');--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_email_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_email_check" CHECK (char_length("customers"."email") between 3 and 200 and "customers"."email" ~ '^[^@[:space:]]+@[^@[:space:]]+$');--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_city_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_city_check" CHECK (char_length("customers"."city") between 1 and 100);