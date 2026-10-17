-- drizzle-kit (`db:generate --name ops_indexes`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 3), as every migration after 0026: an index is made only when missing, the
-- foreign key is dropped when there and made again, the privilege is revoked again.
--
-- Before the working number, while the tables are small. A plain CREATE INDEX holds the writes to
-- its table while it builds — milliseconds at these sizes. CREATE INDEX CONCURRENTLY would not, but
-- it cannot run inside a transaction, and the migrator applies every pending migration in one
-- (migrate.ts); after the launch a new index goes CONCURRENTLY, in a migration of its own outside
-- the transaction (the map of stage 6, section 6). Each statement waits at most 10 s for a lock
-- (MIGRATE_LOCK_TIMEOUT): a deploy that cannot have it is refused, nothing changed.
--
-- The failed passes of the AI by their time: the «AI» tab of «Ошибки» (a page of 30 days by the
-- time and the id) and the alert ai_failing (15 minutes) read them without the passes that did not.
CREATE INDEX IF NOT EXISTS "ai_runs_failed_created_at_idx" ON "ai_runs" USING btree ("created_at","id") WHERE "ai_runs"."status" = 'failed';--> statement-breakpoint
-- The turns by their age: the cleanup removes those older than 180 days.
CREATE INDEX IF NOT EXISTS "ai_turns_created_at_idx" ON "ai_turns" USING btree ("created_at");--> statement-breakpoint
-- A pass outlives its turn: the turn goes after 180 days, the pass (counts, cost, codes — the cost
-- by day) stays for good with turn_id emptied.
ALTER TABLE "ai_runs" ALTER COLUMN "turn_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_turn_id_ai_turns_id_fk";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_turn_id_ai_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "public"."ai_turns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Only the owner (and a superuser) connects to the database of the platform: WAHA's role `waha`
-- (deploy.sh) keeps the databases it makes itself and has no business here (stage 3, part 7). By
-- its own name, so the databases of the tests get the same. A restored copy does not: pg_dump
-- leaves the privileges of the database out, and its journal says 0037 is applied (README).
DO $$
BEGIN
  EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database());
END
$$;
