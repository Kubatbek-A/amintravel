import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ContactPolicy } from '../../conversations/contact-policy.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type AccountId,
  ACCOUNT_IDS,
  channelEvents,
  FIRST_ACCOUNT,
  messages,
} from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { RECONCILE_SOURCE_PREFIX } from './whatsapp-reconcile.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The most events one refresh of a conversation reads again (the oldest first). */
export const LOST_EVENTS_MAX = 200;
/**
 * An event not processed yet is left to its own job while it is younger than this: its job runs
 * within seconds and retries for about a minute. An older one waits for nothing (its job is gone).
 */
export const LOST_SETTLE_MS = 15 * 60_000;
/** The check of lost messages counts the events of this last stretch of time. */
export const LOST_COUNT_WINDOW_MS = 24 * 60 * 60_000;

/**
 * The chats of a customer as the stored events name them (the SQL function `waha_event_chat`,
 * migration 0021): `<number>@c.us` for each listed number, `<lid>@lid` for each LID, once each.
 */
export function chatsOf(numbers: readonly string[], lids: readonly string[]): string[] {
  return [...new Set([...numbers.map((n) => `${n}@c.us`), ...lids.map((l) => `${l}@lid`)])];
}

/** The chat of a stored message event, as the index `channel_events_message_chat_idx` has it. */
const chatOfEvent = sql`waha_event_chat(${channelEvents.payload})`;
/** WhatsApp's id of the message a stored event brings, as `messages.external_id` keeps it. */
const messageIdOfEvent = sql`waha_event_message_id(${channelEvents.payload})`;
/** A stored WhatsApp message event of one of `chats` of a number of the agency (by the index). */
const ofChats = (chats: readonly string[], account: AccountId) =>
  sql`${channelEvents.channel} = 'whatsapp' and ${channelEvents.account} = ${account}
    and ${channelEvents.event} = 'message.any' and ${chatOfEvent} in ${chats}`;
/**
 * The event is the head of an album (isAlbumHead, stage 4 part 7): it brings no message by
 * design, so it is never lost. The same sign isAlbumHead reads, from the stored `_data` of GOWS.
 */
const albumHead = sql`(coalesce(${channelEvents.payload} #>> '{payload,hasMedia}', 'false') <> 'true'
    and coalesce(${channelEvents.payload} #>> '{payload,body}', '') = ''
    and (coalesce(${channelEvents.payload} #>> '{payload,_data,Info,MediaType}', '') = 'collection'
      or coalesce(jsonb_typeof(${channelEvents.payload} #> '{payload,_data,Message,albumMessage}'), 'null') <> 'null'))`;
/**
 * The message the event brings is not stored (by `messages_channel_account_external_id_key`): of
 * the number the event came to (stage 10, part 54).
 */
const noMessage = sql`${messageIdOfEvent} is not null and not ${albumHead} and not exists (
    select 1 from ${messages}
    where ${messages.channel} = 'whatsapp' and ${messages.account} = ${channelEvents.account}
      and ${messages.externalId} = ${messageIdOfEvent}
  )`;

/**
 * The stored WhatsApp message events whose message is not in the conversations (stage 3, part
 * 4c): the webhook or the reconcile stored the event, it was processed, and no message came of it
 * (a fault of the code, like the own chat of part 7 on 2026-10-12, or a LID not known yet). Found
 * by the chat (`waha_event_chat`, an index of migration 0021) and the message's id against
 * `messages` — one statement, no row read twice, never the whole table. Nothing of an event leaves
 * here but our ids and counts.
 */
@Injectable()
export class LostMessages {
  readonly #policy: ContactPolicy;

  constructor(
    @InjectDb() private readonly db: Db,
    settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  /**
   * Our ids of the events of `chats` whose message is not stored, one per message (the webhook's
   * event before the reconcile's), the oldest first, LOST_EVENTS_MAX at most. An event not
   * processed yet is taken once it is older than LOST_SETTLE_MS.
   */
  async events(
    chats: readonly string[],
    now = new Date(),
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<string[]> {
    if (chats.length === 0) return [];
    const settled = new Date(now.getTime() - LOST_SETTLE_MS);
    const { rows } = await withoutCustomerData('find the lost messages', () =>
      this.db.execute<{ id: string }>(sql`
        select id from (
          select distinct on (${messageIdOfEvent}) ${channelEvents.id} as id,
            ${channelEvents.receivedAt} as received_at
          from ${channelEvents}
          where ${ofChats(chats, account)}
            and (${channelEvents.processedAt} is not null or ${channelEvents.receivedAt} < ${settled})
            and ${noMessage}
          order by ${messageIdOfEvent},
            ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
            ${channelEvents.receivedAt}
        ) as lost
        order by received_at, id
        limit ${LOST_EVENTS_MAX}`),
    );
    return rows.map((row) => row.id);
  }

  /**
   * Our id of the event that brought the message `externalId` of `chats` — the webhook's before
   * the reconcile's (its payload is the whole message) — or undefined when none is stored.
   */
  async eventOf(
    chats: readonly string[],
    externalId: string,
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<string | undefined> {
    if (chats.length === 0) return undefined;
    const { rows } = await withoutCustomerData('find the event of a message', () =>
      this.db.execute<{ id: string }>(sql`
        select ${channelEvents.id} as id from ${channelEvents}
        where ${ofChats(chats, account)} and ${messageIdOfEvent} = ${externalId}
        order by ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
          ${channelEvents.receivedAt}
        limit 1`),
    );
    return rows[0]?.id;
  }

  /**
   * How many messages of `chats` (null: of every chat) written since `connectedAt` were lost within
   * the last LOST_COUNT_WINDOW_MS: their event was processed and the message is not stored. Only
   * `message.any` counts — receipts, edits, deletions and reactions never bring a message — and only
   * a message written after the connection (history is never added, by design).
   */
  async count(
    chats: readonly string[] | null,
    connectedAt: Date,
    now = new Date(),
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<number> {
    if (chats !== null && chats.length === 0) return 0;
    const since = new Date(now.getTime() - LOST_COUNT_WINDOW_MS);
    const seconds = Math.floor(connectedAt.getTime() / 1000);
    const { rows } = await withoutCustomerData('count the lost messages', () =>
      this.db.execute<{ count: number }>(sql`
        select count(distinct ${messageIdOfEvent})::int as count from ${channelEvents}
        where ${
          chats === null
            ? sql`${channelEvents.channel} = 'whatsapp' and ${channelEvents.account} = ${account}
                and ${channelEvents.event} = 'message.any'`
            : ofChats(chats, account)
        }
          and ${channelEvents.receivedAt} > ${since}
          and ${channelEvents.processedAt} is not null
          and ${channelEvents.payload} -> 'payload' -> 'timestamp' >= to_jsonb(${seconds}::bigint)
          and ${noMessage}`),
    );
    return rows[0]?.count ?? 0;
  }

  /**
   * The count of lost messages of every number on the allow-list as stored now (by the number and
   * by the LID WAHA gave it); 0 before the first connection or for an empty list. While «Отвечать
   * всем» is on (stage 6, part 5), of every chat: the stored events of messages are those of the
   * chats the platform admits (an exception's are never kept). Of both numbers of the agency
   * together (stage 10, part 54), each since its own connection.
   */
  async countListed(now = new Date()): Promise<number> {
    let total = 0;
    for (const account of ACCOUNT_IDS) total += await this.#countListed(account, now);
    return total;
  }

  async #countListed(account: AccountId, now: Date): Promise<number> {
    const rule = await this.#policy.rule('whatsapp');
    const connectedAt = await this.contacts.connectedAt(account);
    if (connectedAt === undefined) return 0;
    if (rule.kind === 'all') return this.count(null, connectedAt, now, account);
    const numbers = rule.numbers;
    if (numbers.length === 0) return 0;
    const lids = (await this.contacts.all(account))
      .filter((row) => numbers.includes(row.number) && row.lid !== null)
      .map((row) => row.lid!);
    return this.count(chatsOf(numbers, lids), connectedAt, now, account);
  }
}
