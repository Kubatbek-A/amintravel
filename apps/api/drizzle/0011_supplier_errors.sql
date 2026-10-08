CREATE TABLE "supplier_errors" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"action" text NOT NULL,
	"code" text NOT NULL,
	"samo_code" integer,
	"http_status" smallint,
	"detail" text,
	"duration_ms" integer NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "supplier_errors_code_check" CHECK ("supplier_errors"."code" in ('auth', 'timeout', 'bad_request', 'narrow_range', 'unavailable', 'unknown')),
	CONSTRAINT "supplier_errors_duration_ms_check" CHECK ("supplier_errors"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "supplier_errors" ADD CONSTRAINT "supplier_errors_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_errors_occurred_at_idx" ON "supplier_errors" USING btree ("occurred_at","id");--> statement-breakpoint
CREATE INDEX "supplier_errors_supplier_id_occurred_at_idx" ON "supplier_errors" USING btree ("supplier_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "supplier_errors_code_occurred_at_idx" ON "supplier_errors" USING btree ("code","occurred_at","id");