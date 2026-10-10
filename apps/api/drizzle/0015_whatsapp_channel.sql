CREATE TABLE "whatsapp_contacts" (
	"number" text PRIMARY KEY NOT NULL,
	"lid" text,
	"preexisting" boolean,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_contacts_number_check" CHECK ("whatsapp_contacts"."number" ~ '^[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_contacts_lid_check" CHECK ("whatsapp_contacts"."lid" ~ '^[0-9]{1,20}$')
);
--> statement-breakpoint
CREATE TABLE "whatsapp_session" (
	"name" text PRIMARY KEY NOT NULL,
	"connected_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "typing_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "sending_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "reaction" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "reacted_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_contacts_lid_key" ON "whatsapp_contacts" USING btree ("lid");