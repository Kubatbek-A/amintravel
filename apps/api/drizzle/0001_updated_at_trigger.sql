-- Custom migration (`drizzle-kit generate --custom`): drizzle-kit cannot model triggers, so this
-- file is written by hand and is not part of the schema snapshot. One function, one trigger per
-- table that has an updated_at column.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- now() is the start of the current transaction, the same clock as the column default.
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER managers_set_updated_at
BEFORE UPDATE ON managers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
