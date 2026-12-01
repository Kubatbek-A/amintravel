-- drizzle-kit (`db:generate --name customers_manual`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 46, slice 1; task 3 of 2026-12-01: a customer a manager adds). Additions
-- only: the Instagram username of a customer (`customers.instagram`), the mark of an identity a
-- manager wrote rather than one the channel gave (`customer_identities.manual`, false for every row
-- there is), two more sources (`call`, `office`: the check is replaced by a wider one, no row
-- changes). The release before this one works over the new schema.
ALTER TABLE "customer_identities" ADD COLUMN IF NOT EXISTS "manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "instagram" text;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_instagram_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_instagram_check" CHECK ("customers"."instagram" ~ '^[a-z0-9._]{1,30}$');--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_source_check";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_source_check" CHECK ("customers"."source" in ('ad', 'referral', 'instagram', 'whatsapp', 'repeat', 'other', 'call', 'office'));
