-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- triggers. The catalog tables keep their updated_at with the function of migration 0001. The
-- trigger fires only when a row really changes, and the catalog sync updates only rows whose data
-- changed, so updated_at says when the supplier last changed the row.
-- The suppliers table now carries the state of its catalog sync, written on every attempt; its
-- updated_at keeps meaning "changed by a migration or an administrator": the trigger of 0005 is
-- narrowed to the columns that are not sync state. A column added to suppliers later must be added
-- to this list unless it is sync state too.
CREATE TRIGGER supplier_departures_set_updated_at
BEFORE UPDATE ON supplier_departures
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_countries_set_updated_at
BEFORE UPDATE ON supplier_countries
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_routes_set_updated_at
BEFORE UPDATE ON supplier_routes
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_resorts_set_updated_at
BEFORE UPDATE ON supplier_resorts
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_meals_set_updated_at
BEFORE UPDATE ON supplier_meals
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER supplier_hotels_set_updated_at
BEFORE UPDATE ON supplier_hotels
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER suppliers_set_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW
WHEN (
  (OLD.code, OLD.name, OLD.adapter, OLD.env_index, OLD.enabled, OLD.commission_percent)
  IS DISTINCT FROM
  (NEW.code, NEW.name, NEW.adapter, NEW.env_index, NEW.enabled, NEW.commission_percent)
)
EXECUTE FUNCTION set_updated_at();
