CREATE TABLE "supplier_countries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_departures" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_hotels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"resort_external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"stars" text,
	"star_key" text,
	"star_group_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_hotels_latitude_check" CHECK ("supplier_hotels"."latitude" between -90 and 90),
	CONSTRAINT "supplier_hotels_longitude_check" CHECK ("supplier_hotels"."longitude" between -180 and 180),
	CONSTRAINT "supplier_hotels_coordinates_check" CHECK (("supplier_hotels"."latitude" is null) = ("supplier_hotels"."longitude" is null))
);
--> statement-breakpoint
CREATE TABLE "supplier_meals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_resorts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"name" text NOT NULL,
	"latin_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_routes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"departure_external_id" text NOT NULL,
	"country_external_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_outcome" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_error" text;--> statement-breakpoint
ALTER TABLE "suppliers" ADD COLUMN "last_sync_counts" jsonb;--> statement-breakpoint
ALTER TABLE "supplier_countries" ADD CONSTRAINT "supplier_countries_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_departures" ADD CONSTRAINT "supplier_departures_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_hotels" ADD CONSTRAINT "supplier_hotels_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_meals" ADD CONSTRAINT "supplier_meals_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_resorts" ADD CONSTRAINT "supplier_resorts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_routes" ADD CONSTRAINT "supplier_routes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_countries_supplier_id_external_id_key" ON "supplier_countries" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_departures_supplier_id_external_id_key" ON "supplier_departures" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_hotels_supplier_id_external_id_key" ON "supplier_hotels" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX "supplier_hotels_supplier_id_country_idx" ON "supplier_hotels" USING btree ("supplier_id","country_external_id") WHERE "supplier_hotels"."active";--> statement-breakpoint
CREATE INDEX "supplier_hotels_supplier_id_resort_idx" ON "supplier_hotels" USING btree ("supplier_id","resort_external_id") WHERE "supplier_hotels"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_meals_supplier_id_external_id_key" ON "supplier_meals" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_resorts_supplier_id_external_id_key" ON "supplier_resorts" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX "supplier_resorts_supplier_id_country_idx" ON "supplier_resorts" USING btree ("supplier_id","country_external_id") WHERE "supplier_resorts"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_routes_supplier_id_departure_country_key" ON "supplier_routes" USING btree ("supplier_id","departure_external_id","country_external_id");--> statement-breakpoint
CREATE INDEX "supplier_routes_supplier_id_country_idx" ON "supplier_routes" USING btree ("supplier_id","country_external_id") WHERE "supplier_routes"."active";--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_last_sync_outcome_check" CHECK ("suppliers"."last_sync_outcome" in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted'));