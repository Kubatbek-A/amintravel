-- drizzle-kit (`db:generate --name knowledge_base`) by schema.ts, then made safe to run again by
-- hand (stage 5, part 2): every migration after 0026 is run once more by the tests that reopen it
-- (`reopenMigrationsFrom`). The same tables, checks and indexes as drizzle-kit wrote them, created
-- only when missing, with the foreign keys inside the tables; and what drizzle-kit does not model:
-- the extension of the trigram search and the trigger of `updated_at` (migration 0001).
--
-- The knowledge base of the AI: the articles (a copy of the current version of each, with the
-- columns of its search, which the knowledge store writes with the text) and every version of
-- each. `pg_trgm` comes with the common image of PostgreSQL (contrib) and is a trusted extension.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "knowledge_articles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"language" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"version" integer NOT NULL,
	"search" "tsvector" NOT NULL,
	"keywords" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_articles_language_check" CHECK ("knowledge_articles"."language" in ('ru', 'ky')),
	CONSTRAINT "knowledge_articles_title_check" CHECK (char_length("knowledge_articles"."title") between 1 and 200),
	CONSTRAINT "knowledge_articles_content_check" CHECK (char_length("knowledge_articles"."content") between 1 and 10000),
	CONSTRAINT "knowledge_articles_tags_check" CHECK (cardinality("knowledge_articles"."tags") <= 20),
	CONSTRAINT "knowledge_articles_version_check" CHECK ("knowledge_articles"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "knowledge_article_versions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"article_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"language" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"restored_from" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_article_versions_article_id_knowledge_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."knowledge_articles"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "knowledge_article_versions_created_by_managers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "knowledge_article_versions_language_check" CHECK ("knowledge_article_versions"."language" in ('ru', 'ky')),
	CONSTRAINT "knowledge_article_versions_title_check" CHECK (char_length("knowledge_article_versions"."title") between 1 and 200),
	CONSTRAINT "knowledge_article_versions_content_check" CHECK (char_length("knowledge_article_versions"."content") between 1 and 10000),
	CONSTRAINT "knowledge_article_versions_tags_check" CHECK (cardinality("knowledge_article_versions"."tags") <= 20),
	CONSTRAINT "knowledge_article_versions_version_check" CHECK ("knowledge_article_versions"."version" >= 1 and ("knowledge_article_versions"."restored_from" is null or "knowledge_article_versions"."restored_from" between 1 and "knowledge_article_versions"."version" - 1))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "knowledge_articles_search_idx" ON "knowledge_articles" USING gin ("search");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "knowledge_articles_keywords_idx" ON "knowledge_articles" USING gin ("keywords" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_article_versions_article_id_version_key" ON "knowledge_article_versions" USING btree ("article_id","version");--> statement-breakpoint
CREATE OR REPLACE TRIGGER knowledge_articles_set_updated_at
BEFORE UPDATE ON knowledge_articles
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
