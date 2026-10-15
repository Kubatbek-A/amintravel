-- drizzle-kit (`db:generate --name hotel_details`) by schema.ts, then made safe to run again by hand
-- (stage 5, part 6), as every migration after 0026 (`reopenMigrationsFrom` in the tests): the same
-- column, table, checks and index, created only when missing, the foreign key inside the table.
--
-- The description of a hotel as a supplier gave it (SAMO `Hotels_DETAILS`), asked when the AI or a
-- manager needs it and kept a week; and the administrator's switch of the descriptions of each
-- supplier, off until the probe shows that the supplier gives them. The column's default is a
-- constant: the table of suppliers is not rewritten.
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "hotel_details" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_hotel_details" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"status" text NOT NULL,
	"description" text,
	"location" text,
	"transfer" text,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_hotel_details_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "supplier_hotel_details_status_check" CHECK ("supplier_hotel_details"."status" in ('found', 'none')),
	CONSTRAINT "supplier_hotel_details_texts_check" CHECK (char_length("supplier_hotel_details"."description") <= 3000 and char_length("supplier_hotel_details"."location") <= 3000 and char_length("supplier_hotel_details"."transfer") <= 3000),
	CONSTRAINT "supplier_hotel_details_photos_check" CHECK (jsonb_typeof("supplier_hotel_details"."photos") = 'array' and jsonb_array_length("supplier_hotel_details"."photos") <= 30),
	CONSTRAINT "supplier_hotel_details_none_check" CHECK ("supplier_hotel_details"."status" = 'found' or ("supplier_hotel_details"."description" is null and "supplier_hotel_details"."location" is null and "supplier_hotel_details"."transfer" is null and "supplier_hotel_details"."photos" = '[]'::jsonb))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_hotel_details_supplier_id_external_id_key" ON "supplier_hotel_details" USING btree ("supplier_id","external_id");
