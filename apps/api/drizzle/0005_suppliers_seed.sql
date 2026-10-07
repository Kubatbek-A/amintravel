-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit models neither
-- triggers nor rows. The suppliers table keeps its updated_at with the function of migration 0001,
-- and gets the two suppliers of v1. env_index is the N of SUPPLIER_<N>_BASE_URL and
-- SUPPLIER_<N>_API_TOKEN; a supplier whose variables are not set stays "not configured".
CREATE TRIGGER suppliers_set_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
INSERT INTO suppliers (code, name, adapter, env_index) VALUES
  ('kompas', 'Kompas', 'samo', 1),
  ('crystalbay', 'Crystal Bay', 'samo', 2);
