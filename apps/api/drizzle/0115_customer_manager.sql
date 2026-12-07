-- drizzle-kit (`db:generate --name customer_manager`) by schema.ts, then made safe to run again by
-- hand (stage 10, part 57; the task of 07.12.2026, «Задача 10» — the owner: one holder of a
-- customer, everywhere the same). The holder is the customer's (`customers.manager_id`); the three
-- columns `assigned_manager_id` of conversations, leads and deals are no longer read or written and
-- stay as they are (history; a later migration drops them). The history of a customer records a
-- change of the holder (`manager`).
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "manager_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" DROP CONSTRAINT IF EXISTS "customers_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customers_manager_id_idx" ON "customers" USING btree ("manager_id");--> statement-breakpoint
ALTER TABLE "customer_changes" DROP CONSTRAINT IF EXISTS "customer_changes_field_check";--> statement-breakpoint
ALTER TABLE "customer_changes" ADD CONSTRAINT "customer_changes_field_check" CHECK ("customer_changes"."field" in ('created', 'name', 'phones', 'instagram', 'email', 'birthday', 'city', 'source', 'sourceNote', 'tags', 'note', 'archived', 'aiOff', 'manager'));--> statement-breakpoint
-- The holders of today (task 10, item 11): the holder of the customer's open deal; none — of their
-- newest lead that has one (a lead not cancelled first); none — of their conversation with the
-- latest message that has one. Only an active manager: a switched-off one holds nothing (the queue
-- «Сегодня» has treated their cases as nobody's since stage 8). An erased customer gets nobody. A
-- customer who has a holder already is left alone, so a second run changes nothing; each holder
-- given is an entry of the history of the customer, by the system.
WITH chosen AS (
	SELECT c.id, coalesce(
		(SELECT d.assigned_manager_id FROM deals d JOIN managers m ON m.id = d.assigned_manager_id AND m.active
			WHERE d.customer_id = c.id AND d.stage NOT IN ('returned', 'lost')
			ORDER BY d.created_at DESC, d.id DESC LIMIT 1),
		(SELECT l.assigned_manager_id FROM leads l JOIN managers m ON m.id = l.assigned_manager_id AND m.active
			WHERE l.customer_id = c.id
			ORDER BY (l.status <> 'cancelled') DESC, l.created_at DESC, l.id DESC LIMIT 1),
		(SELECT v.assigned_manager_id FROM conversations v JOIN managers m ON m.id = v.assigned_manager_id AND m.active
			WHERE v.customer_id = c.id
			ORDER BY v.last_message_at DESC NULLS LAST, v.id DESC LIMIT 1)
	) AS manager_id
	FROM customers c
	WHERE c.manager_id IS NULL AND c.erased_at IS NULL
), given AS (
	UPDATE customers SET manager_id = chosen.manager_id
	FROM chosen
	WHERE customers.id = chosen.id AND chosen.manager_id IS NOT NULL
	RETURNING customers.id, customers.manager_id
)
INSERT INTO customer_changes (customer_id, manager_id, field, before, after)
SELECT given.id, NULL, 'manager', NULL, managers.name
FROM given JOIN managers ON managers.id = given.manager_id;
