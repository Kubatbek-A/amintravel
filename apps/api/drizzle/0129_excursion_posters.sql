-- By hand from what drizzle-kit generated (stage 10, part 99 - the owner: «Клиенту нужно
-- отправлять такие шаблоны. Также нужно отправлять фото нужного тура … и также отправить документ
-- pdf»; «Это все доп инфа тоже. Чтобы бот знал все это»): «Важно знать» of an excursion tour
-- (`excursion_tours.facts`), the posters of a tour with the periods of their dates
-- (`excursion_posters`), the photos of a poster and the PDF of the program (`excursion_files`, the
-- files in the storage of MEDIA_DIR). The release before reads none of it. A short wait for a lock.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "excursion_tours" ADD COLUMN IF NOT EXISTS "facts" text;--> statement-breakpoint
ALTER TABLE "excursion_tours" DROP CONSTRAINT IF EXISTS "excursion_tours_texts_check";--> statement-breakpoint
ALTER TABLE "excursion_tours" ADD CONSTRAINT "excursion_tours_texts_check" CHECK (char_length("excursion_tours"."name") between 1 and 200 and char_length("excursion_tours"."country") between 1 and 60 and char_length("excursion_tours"."route") between 1 and 100 and char_length("excursion_tours"."departure_city") between 1 and 60 and char_length("excursion_tours"."includes") <= 4000 and char_length("excursion_tours"."arrival_fee") <= 500 and char_length("excursion_tours"."single_fee") <= 500 and char_length("excursion_tours"."program") <= 60000 and char_length("excursion_tours"."partner") <= 200 and char_length("excursion_tours"."note") <= 2000 and char_length("excursion_tours"."facts") <= 4000);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_posters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tour_id" uuid NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"facts" text,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "excursion_posters_period_check" CHECK ("excursion_posters"."starts_on" <= "excursion_posters"."ends_on"),
	CONSTRAINT "excursion_posters_texts_check" CHECK (char_length("excursion_posters"."title") between 1 and 100 and char_length("excursion_posters"."text") between 1 and 3000 and char_length("excursion_posters"."facts") <= 1000)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tour_id" uuid NOT NULL,
	"poster_id" uuid,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "excursion_files_kind_check" CHECK (("excursion_files"."kind" = 'photo' and "excursion_files"."poster_id" is not null and "excursion_files"."mime_type" in ('image/jpeg', 'image/png', 'image/webp')) or ("excursion_files"."kind" = 'program' and "excursion_files"."poster_id" is null and "excursion_files"."mime_type" = 'application/pdf')),
	CONSTRAINT "excursion_files_texts_check" CHECK (char_length("excursion_files"."file_name") between 1 and 120 and "excursion_files"."size" > 0)
);--> statement-breakpoint
ALTER TABLE "excursion_posters" DROP CONSTRAINT IF EXISTS "excursion_posters_tour_id_excursion_tours_id_fk";--> statement-breakpoint
ALTER TABLE "excursion_posters" ADD CONSTRAINT "excursion_posters_tour_id_excursion_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."excursion_tours"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "excursion_files" DROP CONSTRAINT IF EXISTS "excursion_files_tour_id_excursion_tours_id_fk";--> statement-breakpoint
ALTER TABLE "excursion_files" ADD CONSTRAINT "excursion_files_tour_id_excursion_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."excursion_tours"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "excursion_files" DROP CONSTRAINT IF EXISTS "excursion_files_poster_id_excursion_posters_id_fk";--> statement-breakpoint
ALTER TABLE "excursion_files" ADD CONSTRAINT "excursion_files_poster_id_excursion_posters_id_fk" FOREIGN KEY ("poster_id") REFERENCES "public"."excursion_posters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "excursion_posters_tour_id_idx" ON "excursion_posters" USING btree ("tour_id","starts_on");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "excursion_files_storage_key_key" ON "excursion_files" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "excursion_files_program_key" ON "excursion_files" USING btree ("tour_id") WHERE "excursion_files"."kind" = 'program';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "excursion_files_tour_id_idx" ON "excursion_files" USING btree ("tour_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "excursion_files_poster_id_idx" ON "excursion_files" USING btree ("poster_id");--> statement-breakpoint
CREATE OR REPLACE TRIGGER excursion_posters_set_updated_at BEFORE UPDATE ON "excursion_posters" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
