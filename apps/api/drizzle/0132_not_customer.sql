-- drizzle-kit (`generate --name not_customer` in a copy of the folder of the migrations, as the plan
-- of the part tells why) by schema.ts, then made safe to run again by hand (stage 10, part 106 —
-- the owner: «среди диалогов есть контакты которые не клиенты … Делай отметку»). «Не клиент» of a
-- customer: its kind, a manager's words, when and who; a deal the mark closes is lost by the reason
-- of the system `not_customer`; the history of the customer records the mark (`notCustomer`). No
-- row is written: every customer there is stays a customer until a manager marks them. The code
-- before the part reads none of it.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_note" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "not_customer_by" uuid;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_by_managers_id_fk" FOREIGN KEY ("not_customer_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_check" CHECK ("customers"."not_customer" in ('partner', 'staff', 'personal', 'spam', 'other'));--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_not_customer_mark_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_not_customer_mark_check" CHECK (("customers"."not_customer" is null) = ("customers"."not_customer_at" is null) and ("customers"."not_customer_note" is null or "customers"."not_customer" is not null) and char_length("customers"."not_customer_note") between 1 and 200);--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT IF EXISTS "deals_lost_reason_check";--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_lost_reason_check" CHECK ("deals"."lost_reason" in ('expensive', 'wrong_dates', 'competitor', 'silent', 'other', 'customer_erased', 'merged', 'not_customer'));--> statement-breakpoint
ALTER TABLE "customer_changes" DROP CONSTRAINT IF EXISTS "customer_changes_field_check";--> statement-breakpoint
ALTER TABLE "customer_changes" ADD CONSTRAINT "customer_changes_field_check" CHECK ("customer_changes"."field" in ('created', 'name', 'phones', 'instagram', 'email', 'birthday', 'city', 'source', 'sourceNote', 'tags', 'note', 'archived', 'aiOff', 'manager', 'notCustomer'));
