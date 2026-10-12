-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- functions or indexes over them (stage 3, part 4c). The «Обновить» of the «Диалоги» section finds
-- the stored `message.any` events of one chat that have no message — by the chat the event names,
-- through an index, never by reading the whole table — and the check of lost messages counts them.
--
-- waha_event_chat: the person's chat a stored WAHA message event names, as WahaEventReader reads it
-- (chatIdOf, chatOf in src/channels/whatsapp/waha-ids.ts): `from` of the customer's message, `to`
-- of ours, or — where the engine leaves that side empty (GOWS) — the chat its serialized id names
-- (`true_<chat>_<id>`); then a person's chat in one form: `<digits>@c.us` for a number (either
-- server, without a device), `<digits>@lid` for a LID. NULL for anything that is not a person's
-- chat (a group, the statuses, a channel, a form not known).
CREATE FUNCTION waha_event_chat(event jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN person[2] = 'lid' THEN person[1] || '@lid' ELSE person[1] || '@c.us' END
  FROM regexp_match(
    coalesce(
      nullif(
        CASE
          WHEN event #>> '{payload,fromMe}' = 'true' THEN event #>> '{payload,to}'
          ELSE event #>> '{payload,from}'
        END,
        ''
      ),
      substring(
        event #>> '{payload,id}'
        FROM '^(?:true|false)_([^_[:space:]]+@[^_[:space:]]+)_[0-9A-Za-z]{1,128}(?:_[^_[:space:]]+@[^_[:space:]]+)?$'
      )
    ),
    '^([0-9]{1,20})(?::[0-9]{1,5})?@(c\.us|s\.whatsapp\.net|lid)$'
  ) AS person
$$;
--> statement-breakpoint
-- waha_event_message_id: WhatsApp's own id of the message a stored WAHA message event brings, in
-- the one form `messages.external_id` keeps (canonicalMessageId): a bare id as it is, a serialized
-- one without its `true_/false_<chat>_` prefix. NULL for a form not known.
CREATE FUNCTION waha_event_message_id(event jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN id ~ '^[0-9A-Za-z]{1,128}$' THEN id
    ELSE substring(
      id
      FROM '^(?:true|false)_[^_[:space:]]+@[^_[:space:]]+_([0-9A-Za-z]{1,128})(?:_[^_[:space:]]+@[^_[:space:]]+)?$'
    )
  END
  FROM (SELECT event #>> '{payload,id}' AS id) AS message
$$;
--> statement-breakpoint
-- The message events of WhatsApp by their chat, then by when they came. Partial: only `message.any`
-- of WhatsApp — the receipts, edits, deletions and reactions never bring a message. Built at once
-- (not CONCURRENTLY: the migrator runs in a transaction); the table holds 30 days of events (a few
-- thousand rows on the test number), so writes wait for it for a moment only.
CREATE INDEX "channel_events_message_chat_idx" ON "channel_events" USING btree (waha_event_chat("payload"), "received_at") WHERE "channel" = 'whatsapp' AND "event" = 'message.any';
