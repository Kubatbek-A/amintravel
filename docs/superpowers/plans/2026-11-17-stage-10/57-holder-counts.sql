-- Часть 57 (задача 10): числа переноса ответственного ДО выкладки — только чтение, без имён и телефонов.
-- Запуск на сервере: psql "$DATABASE_URL" -f 57-holder-counts.sql
-- Правило миграции 0115: ответственный клиента = менеджер открытой сделки; нет — последней заявки
-- (неотменённые первыми); нет — диалога с последним сообщением. Только включённая учётная запись;
-- клиенту с удалёнными данными — никто.
BEGIN READ ONLY;

WITH places AS (
	SELECT c.id AS customer_id, c.erased_at,
		(SELECT d.assigned_manager_id FROM deals d JOIN managers m ON m.id = d.assigned_manager_id AND m.active
			WHERE d.customer_id = c.id AND d.stage NOT IN ('returned', 'lost')
			ORDER BY d.created_at DESC, d.id DESC LIMIT 1) AS by_deal,
		(SELECT l.assigned_manager_id FROM leads l JOIN managers m ON m.id = l.assigned_manager_id AND m.active
			WHERE l.customer_id = c.id
			ORDER BY (l.status <> 'cancelled') DESC, l.created_at DESC, l.id DESC LIMIT 1) AS by_lead,
		(SELECT v.assigned_manager_id FROM conversations v JOIN managers m ON m.id = v.assigned_manager_id AND m.active
			WHERE v.customer_id = c.id
			ORDER BY v.last_message_at DESC NULLS LAST, v.id DESC LIMIT 1) AS by_chat,
		-- Every manager named anywhere for the customer (open deal, any lead, any conversation), switched-off too.
		(SELECT count(DISTINCT x.m) FROM (
			SELECT d.assigned_manager_id AS m FROM deals d WHERE d.customer_id = c.id AND d.stage NOT IN ('returned', 'lost')
			UNION ALL SELECT l.assigned_manager_id FROM leads l WHERE l.customer_id = c.id
			UNION ALL SELECT v.assigned_manager_id FROM conversations v WHERE v.customer_id = c.id
		) x WHERE x.m IS NOT NULL) AS distinct_managers,
		-- A switched-off manager named somewhere.
		EXISTS (SELECT 1 FROM managers m WHERE NOT m.active AND m.id IN (
			SELECT d.assigned_manager_id FROM deals d WHERE d.customer_id = c.id
			UNION SELECT l.assigned_manager_id FROM leads l WHERE l.customer_id = c.id
			UNION SELECT v.assigned_manager_id FROM conversations v WHERE v.customer_id = c.id)) AS names_switched_off
	FROM customers c
)
SELECT
	count(*) AS customers_all,
	count(*) FILTER (WHERE erased_at IS NULL) AS customers_not_erased,
	count(*) FILTER (WHERE erased_at IS NULL AND coalesce(by_deal, by_lead, by_chat) IS NOT NULL) AS will_get_holder,
	count(*) FILTER (WHERE erased_at IS NULL AND by_deal IS NOT NULL) AS from_open_deal,
	count(*) FILTER (WHERE erased_at IS NULL AND by_deal IS NULL AND by_lead IS NOT NULL) AS from_lead,
	count(*) FILTER (WHERE erased_at IS NULL AND by_deal IS NULL AND by_lead IS NULL AND by_chat IS NOT NULL) AS from_conversation,
	count(*) FILTER (WHERE erased_at IS NULL AND coalesce(by_deal, by_lead, by_chat) IS NULL) AS stay_without_holder,
	count(*) FILTER (WHERE distinct_managers > 1) AS different_managers_in_places,
	count(*) FILTER (WHERE names_switched_off) AS name_a_switched_off_manager
FROM places;

-- Clients with different managers in different places: one line each, by a number of the row only.
WITH places AS (
	SELECT c.id,
		(SELECT count(DISTINCT x.m) FROM (
			SELECT d.assigned_manager_id AS m FROM deals d WHERE d.customer_id = c.id AND d.stage NOT IN ('returned', 'lost')
			UNION ALL SELECT l.assigned_manager_id FROM leads l WHERE l.customer_id = c.id
			UNION ALL SELECT v.assigned_manager_id FROM conversations v WHERE v.customer_id = c.id
		) x WHERE x.m IS NOT NULL) AS distinct_managers
	FROM customers c
)
SELECT row_number() OVER (ORDER BY id) AS n, distinct_managers
FROM places WHERE distinct_managers > 1;

ROLLBACK;
