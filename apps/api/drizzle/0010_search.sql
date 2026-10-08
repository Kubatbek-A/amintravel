CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"search_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_offer_id" text NOT NULL,
	"request" jsonb NOT NULL,
	"hotel_external_id" text NOT NULL,
	"hotel_name" text NOT NULL,
	"resort_external_id" text NOT NULL,
	"resort_name" text NOT NULL,
	"stars" smallint,
	"category" text,
	"room" text NOT NULL,
	"meal" text NOT NULL,
	"check_in" date NOT NULL,
	"nights" smallint NOT NULL,
	"adults" smallint NOT NULL,
	"children_ages" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" text NOT NULL,
	"price_kgs" numeric(16, 2),
	"fx_rate" numeric(12, 4),
	"hotel_availability" text NOT NULL,
	"flight_there" text NOT NULL,
	"flight_back" text NOT NULL,
	"instant_confirmation" boolean,
	"raw" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_rank_check" CHECK ("offers"."rank" >= 1),
	CONSTRAINT "offers_stars_check" CHECK ("offers"."stars" between 1 and 5),
	CONSTRAINT "offers_price_check" CHECK ("offers"."price" >= 0),
	CONSTRAINT "offers_kgs_check" CHECK (("offers"."price_kgs" is null) = ("offers"."fx_rate" is null)),
	CONSTRAINT "offers_hotel_availability_check" CHECK ("offers"."hotel_availability" in ('yes', 'few', 'request', 'no', 'unknown')),
	CONSTRAINT "offers_flight_there_check" CHECK ("offers"."flight_there" in ('yes', 'few', 'request', 'no', 'unknown')),
	CONSTRAINT "offers_flight_back_check" CHECK ("offers"."flight_back" in ('yes', 'few', 'request', 'no', 'unknown'))
);
--> statement-breakpoint
CREATE TABLE "searches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid,
	"query" jsonb NOT NULL,
	"query_hash" text NOT NULL,
	"partial" boolean NOT NULL,
	"result_count" integer NOT NULL,
	"supplier_results" jsonb NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "searches_result_count_check" CHECK ("searches"."result_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_search_id_searches_id_fk" FOREIGN KEY ("search_id") REFERENCES "public"."searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "searches" ADD CONSTRAINT "searches_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offers_search_id_rank_key" ON "offers" USING btree ("search_id","rank");--> statement-breakpoint
CREATE INDEX "searches_query_hash_created_at_idx" ON "searches" USING btree ("query_hash","created_at");--> statement-breakpoint
CREATE INDEX "searches_created_at_idx" ON "searches" USING btree ("created_at");