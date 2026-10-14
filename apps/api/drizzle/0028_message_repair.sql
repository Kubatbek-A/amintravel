-- Custom migration (`drizzle-kit generate --custom`), written by hand (stage 4, part 7): the
-- messages the old reading of WhatsApp's forms stored, once. Only what the stored events of the
-- messages themselves say is changed (`channel_events` are kept 30 days); a new database has no
-- such rows, and a second run finds none.
--
-- 1. The head of an album (several photos sent at once) was an empty message before the photos:
--    removed. Its event `message.any` names an album in `_data` of GOWS (`Info.MediaType` or
--    `Message.albumMessage`); its id in the canonical form of `messages.external_id`.
WITH heads AS (
  SELECT regexp_replace(payload #>> '{payload,id}', '^(true|false)_[^_]+_', '') AS external_id
  FROM channel_events
  WHERE channel = 'whatsapp' AND event = 'message.any'
    AND (payload #>> '{payload,_data,Info,MediaType}' = 'collection'
      OR jsonb_typeof(payload #> '{payload,_data,Message,albumMessage}') = 'object')
)
DELETE FROM messages m
USING heads h
WHERE m.channel = 'whatsapp' AND m.external_id = h.external_id
  AND m.type = 'text' AND m.text IS NULL
  AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.message_id = m.id);
--> statement-breakpoint
-- 2. Any other message without text or file was a location, a contact, a poll or an event: `other`.
--    A note of the system is never one (the channel never writes it).
UPDATE messages m SET type = 'other'
WHERE m.type = 'text' AND m.text IS NULL AND m.author IN ('customer', 'manager')
  AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.message_id = m.id);
--> statement-breakpoint
-- 3. A message from the phone whose receipt came before it was stored stayed `sent`: it gets the
--    furthest receipt of our own message stored for its id (2 DEVICE — delivered, 3 READ and
--    4 PLAYED — read). Statuses only move forward: only `sent` changes.
WITH receipts AS (
  SELECT regexp_replace(payload #>> '{payload,id}', '^(true|false)_[^_]+_', '') AS external_id,
    max((payload #>> '{payload,ack}')::int) AS ack
  FROM channel_events
  WHERE channel = 'whatsapp' AND event = 'message.ack'
    AND payload #>> '{payload,fromMe}' = 'true'
    AND payload #>> '{payload,ack}' IN ('2', '3', '4')
  GROUP BY 1
)
UPDATE messages m
SET status = CASE WHEN r.ack >= 3 THEN 'read' ELSE 'delivered' END
FROM receipts r
WHERE m.channel = 'whatsapp' AND m.direction = 'out' AND m.status = 'sent'
  AND m.external_id = r.external_id;
