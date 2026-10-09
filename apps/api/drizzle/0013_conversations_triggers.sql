-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- triggers. The conversation tables that have an updated_at keep it with the function of migration
-- 0001, like every other table; a write that changes nothing does not move it.
CREATE TRIGGER customers_set_updated_at
BEFORE UPDATE ON customers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER conversations_set_updated_at
BEFORE UPDATE ON conversations
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER messages_set_updated_at
BEFORE UPDATE ON messages
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER attachments_set_updated_at
BEFORE UPDATE ON attachments
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
