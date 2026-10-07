CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"adapter" text NOT NULL,
	"env_index" smallint NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"commission_percent" numeric(5, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_code_key" UNIQUE("code"),
	CONSTRAINT "suppliers_env_index_key" UNIQUE("env_index"),
	CONSTRAINT "suppliers_adapter_check" CHECK ("suppliers"."adapter" in ('samo')),
	CONSTRAINT "suppliers_env_index_check" CHECK ("suppliers"."env_index" between 1 and 9),
	CONSTRAINT "suppliers_commission_percent_check" CHECK ("suppliers"."commission_percent" between 0 and 100)
);
