-- drizzle-kit (`db:generate --name regular_customers`) by schema.ts, then made safe to run again
-- (stage 10, part 20; the agency's task 5): «AI не отвечает этому клиенту» of a customer — off for
-- every row; a manager sets it in the card, `whatsapp.regularNumbers` at the customer's message.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "ai_off" boolean DEFAULT false NOT NULL;
