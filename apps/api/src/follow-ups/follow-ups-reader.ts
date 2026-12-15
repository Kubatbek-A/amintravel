import {
  type CustomerFollowUps,
  type DealStage,
  FOLLOW_UP_CARD_DONE_MAX,
  FOLLOW_UP_CARD_EVENTS_MAX,
  FOLLOW_UP_TIME_ZONE,
  type FollowUpActor,
  type FollowUpAuthor,
  type FollowUpCounts,
  type FollowUpCountsQuery,
  type FollowUpEvent,
  type FollowUpEventKind,
  type FollowUpOutcome,
  type FollowUpReason,
  type FollowUpRow,
  type FollowUpsQuery,
  type FollowUpsResponse,
  followUpToday,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { contains } from '../customers/customer-search.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import type { Channel } from '../db/schema.js';
import { inAudience } from '../deals/today-sources/today-source.js';
import { type Actor, mayChange, mayDelete } from './follow-up-rights.js';

/*
 * What the calendar, the card of a customer and the menu read of the follow-ups (stage 10, part
 * 107): one query of the page of rows — the follow-up, its customer, the open deal (else the deal
 * of the follow-up, else the newest), the conversation to write in — and, for the page only, the
 * names, what the customer was offered and their latest message. Nothing is written.
 */

/** A time as the API gives it (ISO 8601 in UTC), whatever the settings of the connection. */
const iso = (time: SQL) =>
  sql`to_char(${time} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/** The customer is in the CRM: not erased, not in the archive, not «Не клиент» (part 106). */
export const LIVE_CUSTOMER = sql`c.erased_at is null and c.archived_at is null and c.not_customer is null`;
/**
 * An open follow-up whose deal, if any, is open: one whose deal closed ended with it — FollowUpSweep
 * writes so within a minute, the reads do not wait for it.
 */
export const OPEN_FOLLOW_UP = sql`f.done_at is null and (f.deal_id is null or exists (select 1 from deals x where x.id = f.deal_id and x.stage not in ('returned', 'lost')))`;
/** Who writes: the manager chosen, else the customer's holder. */
export const HOLDER = sql<string | null>`coalesce(f.assignee_id, c.manager_id)`;
/** Today in Bishkek, in SQL. */
export const TODAY_SQL = sql`(now() at time zone ${FOLLOW_UP_TIME_ZONE})::date`;

/** A row of the page as the query gives it. */
interface RowOfDb extends Record<string, unknown> {
  id: string;
  dueOn: string;
  dueTime: string | null;
  reason: FollowUpReason;
  approx: boolean;
  note: string | null;
  author: FollowUpAuthor;
  setAt: string;
  createdAt: string;
  doneAt: string | null;
  outcome: FollowUpOutcome | null;
  createdById: string | null;
  createdByName: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  holderId: string | null;
  holderName: string | null;
  holderActive: boolean | null;
  doneById: string | null;
  doneByName: string | null;
  customerId: string;
  name: string | null;
  manualName: string | null;
  phone: string | null;
  contactName: string | null;
  whatsappName: string | null;
  avatarKey: string | null;
  profileCheckedMs: number | null;
  erasedAt: string | null;
  dealId: string | null;
  stage: DealStage | null;
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
  amount: number | null;
  currency: string | null;
  dealClosedAt: string | null;
  conversationId: string | null;
  channel: Channel | null;
  lastCustomerMessageAt: string | null;
  leadHotel: string | null;
  leadCheckIn: string | null;
  leadNights: number | null;
  leadPrice: number | null;
  leadCurrency: string | null;
  shownHotel: string | null;
  shownCheckIn: string | null;
  shownNights: number | null;
  shownPrice: number | null;
  shownCurrency: string | null;
}

/** The order of the rows: the open ones by their day and time, the done ones newest first. */
export type RowsOrder = 'due' | 'done';

const INNER_ORDER: Record<RowsOrder, SQL> = {
  due: sql`f.due_on, f.due_time nulls last, f.since_at, f.id`,
  done: sql`f.done_at desc, f.id desc`,
};
const OUTER_ORDER: Record<RowsOrder, SQL> = {
  due: sql`page.sort_due, page.sort_time nulls last, page.sort_since, page.id`,
  done: sql`page.sort_done desc, page.id desc`,
};

/**
 * The rows under `where` (over `f` — the follow-up, `c` — the customer, `d` — the deal, `v` — the
 * conversation), in `order`, at most `limit`; what is shown of them is read for these alone.
 */
export function followUpRowsSql(where: SQL, order: RowsOrder, limit: number): SQL {
  return sql`select page.*,
      hm.name as "holderName", hm.active as "holderActive", am.name as "assigneeName",
      cm.name as "createdByName", dm.name as "doneByName",
      ${iso(sql`(select max(w.last_customer_message_at) from conversations w where w.customer_id = page."customerId")`)} as "lastCustomerMessageAt",
      ld.hotel as "leadHotel", ld.check_in as "leadCheckIn", ld.nights as "leadNights",
      ld.price as "leadPrice", ld.currency as "leadCurrency",
      sh.hotel as "shownHotel", sh.check_in as "shownCheckIn", sh.nights as "shownNights",
      sh.price as "shownPrice", sh.currency as "shownCurrency"
    from (
      select f.id, f.due_on::text as "dueOn", f.due_time as "dueTime", f.reason, f.approx, f.note,
        f.author, ${iso(sql`f.since_at`)} as "setAt", ${iso(sql`f.created_at`)} as "createdAt",
        ${iso(sql`f.done_at`)} as "doneAt", f.outcome, f.created_by as "createdById",
        f.assignee_id as "assigneeId", f.done_by as "doneById", ${HOLDER} as "holderId",
        c.id as "customerId", c.name, c.manual_name as "manualName", c.phone,
        c.contact_name as "contactName", c.whatsapp_name as "whatsappName",
        c.avatar_key as "avatarKey",
        floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as "profileCheckedMs",
        ${iso(sql`c.erased_at`)} as "erasedAt",
        d.id as "dealId", d.stage, d.destination, d.trip_from::text as "tripFrom",
        d.trip_to::text as "tripTo", d.amount::float8 as amount, d.currency,
        ${iso(sql`d.closed_at`)} as "dealClosedAt",
        v.id as "conversationId", v.channel,
        f.due_on as sort_due, f.due_time as sort_time, f.since_at as sort_since,
        f.done_at as sort_done
      from follow_ups f
      join customers c on c.id = f.customer_id
      left join lateral (
        select d.id, d.stage, d.destination, d.trip_from, d.trip_to, d.amount, d.currency,
          d.closed_at, d.conversation_id
        from deals d where d.customer_id = f.customer_id
        order by (d.stage not in ('returned', 'lost')) desc, (d.id = f.deal_id) desc nulls last,
          d.created_at desc, d.id desc
        limit 1
      ) d on true
      left join conversations v on v.id = coalesce(d.conversation_id, (
        select w.id from conversations w where w.customer_id = f.customer_id
        order by w.last_message_at desc nulls last, w.id desc limit 1))
      where ${where}
      order by ${INNER_ORDER[order]}
      limit ${limit}
    ) page
    left join managers hm on hm.id = page."holderId"
    left join managers am on am.id = page."assigneeId"
    left join managers cm on cm.id = page."createdById"
    left join managers dm on dm.id = page."doneById"
    left join lateral (
      select coalesce(l.hotel_name, o.hotel_name, '') as hotel,
        (coalesce(l.check_in, o.check_in))::text as check_in,
        (coalesce(l.nights, o.nights))::int as nights,
        (coalesce(l.amount, l.price_at_recheck, case when l.offer_id is not null then l.price_at_search end))::float8 as price,
        l.currency
      from leads l left join offers o on o.id = l.offer_id
      where l.customer_id = page."customerId"
      order by l.created_at desc, l.id desc
      limit 1
    ) ld on true
    left join lateral (
      select o.hotel_name as hotel, o.check_in::text as check_in, o.nights::int as nights,
        o.price::float8 as price, o.currency
      from conversation_offers s
      join conversations w on w.id = s.conversation_id
      join offers o on o.id = s.offer_id
      where w.customer_id = page."customerId"
      order by s.shown_at desc, s.id desc
      limit 1
    ) sh on true
    order by ${OUTER_ORDER[order]}`;
}

/** A row as the API gives it, with what `actor` may do to it. */
export function rowOf(row: RowOfDb, actor: Actor): FollowUpRow {
  const ref = (id: string | null, name: string | null) =>
    id === null || name === null ? null : { id, name };
  const offer =
    row.leadHotel !== null
      ? {
          source: 'lead' as const,
          hotel: row.leadHotel,
          checkIn: row.leadCheckIn,
          nights: row.leadNights,
          price: row.leadPrice,
          currency: row.leadCurrency,
        }
      : row.shownHotel !== null
        ? {
            source: 'offer' as const,
            hotel: row.shownHotel,
            checkIn: row.shownCheckIn,
            nights: row.shownNights,
            price: row.shownPrice,
            currency: row.shownCurrency,
          }
        : null;
  return {
    id: row.id,
    dueOn: row.dueOn,
    dueTime: row.dueTime,
    reason: row.reason,
    approx: row.approx,
    note: row.note,
    author: row.author,
    setAt: row.setAt,
    createdAt: row.createdAt,
    holder: ref(row.holderId, row.holderName),
    assignee: ref(row.assigneeId, row.assigneeName),
    createdBy: ref(row.createdById, row.createdByName),
    doneAt: row.doneAt,
    outcome: row.outcome,
    doneBy: ref(row.doneById, row.doneByName),
    customer: {
      id: row.customerId,
      name: row.name,
      manualName: row.manualName,
      phone: row.phone,
      contactName: row.contactName,
      whatsappName: row.whatsappName,
      avatarUrl: avatarUrlOf(
        row.customerId,
        row.avatarKey,
        row.profileCheckedMs === null ? null : new Date(row.profileCheckedMs),
      ),
      erasedAt: row.erasedAt,
    },
    conversationId: row.conversationId,
    channel: row.channel,
    deal:
      row.dealId === null || row.stage === null
        ? null
        : {
            id: row.dealId,
            stage: row.stage,
            destination: row.destination,
            tripFrom: row.tripFrom,
            tripTo: row.tripTo,
            amount: row.amount,
            currency: row.currency,
            closedAt: row.dealClosedAt,
          },
    offer,
    lastCustomerMessageAt: row.lastCustomerMessageAt,
    canChange: mayChange(actor, row),
    canDelete: mayDelete(actor, { ...row, createdBy: row.createdById }),
  };
}

/** The conditions of the filters of the calendar, over the query of followUpRowsSql. */
function filtersOf(query: FollowUpsQuery, actor: Actor, today: string): SQL[] {
  const day = sql`(f.done_at at time zone ${FOLLOW_UP_TIME_ZONE})::date`;
  const conditions: (SQL | undefined)[] = [
    LIVE_CUSTOMER,
    query.status === 'open' ? OPEN_FOLLOW_UP : sql`f.done_at is not null`,
    query.from === undefined
      ? undefined
      : query.status === 'open'
        ? sql`f.due_on >= ${query.from}::date`
        : sql`${day} >= ${query.from}::date`,
    query.to === undefined
      ? undefined
      : query.status === 'open'
        ? sql`f.due_on <= ${query.to}::date`
        : sql`${day} <= ${query.to}::date`,
    query.overdue === undefined || query.status !== 'open'
      ? undefined
      : sql`f.due_on < ${today}::date`,
    inAudience({ scope: query.scope, managerId: actor.id }, HOLDER),
    query.manager === undefined
      ? undefined
      : query.manager === 'none'
        ? sql`${HOLDER} is null`
        : sql`${HOLDER} = ${query.manager}::uuid`,
    query.reason === undefined ? undefined : sql`f.reason = ${query.reason}`,
    query.channel === undefined ? undefined : sql`v.channel = ${query.channel}`,
    query.stage === undefined ? undefined : sql`d.stage = ${query.stage}`,
    query.destination === undefined
      ? undefined
      : sql`d.destination ilike ${contains(query.destination)}`,
  ];
  return conditions.filter((condition) => condition !== undefined);
}

const and = (conditions: readonly SQL[]): SQL => sql.join([...conditions], sql` and `);

@Injectable()
export class FollowUpsReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The calendar: the rows under the filters, at most `limit`, and whether there are more. */
  async list(query: FollowUpsQuery, actor: Actor): Promise<FollowUpsResponse> {
    const today = followUpToday();
    const rows = await this.#rows(
      and(filtersOf(query, actor, today)),
      query.status === 'open' ? 'due' : 'done',
      query.limit + 1,
    );
    return {
      rows: rows.slice(0, query.limit).map((row) => rowOf(row, actor)),
      more: rows.length > query.limit,
      today,
    };
  }

  /**
   * The count of the menu (stage 10, part 107: «сегодня + просрочено»): the open follow-ups of today
   * and before, of the scope.
   */
  async counts(query: FollowUpCountsQuery, actor: Actor): Promise<FollowUpCounts> {
    const today = followUpToday();
    const audience = inAudience({ scope: query.scope, managerId: actor.id }, HOLDER);
    const result = await withoutCustomerData('count the follow-ups', () =>
      this.db.execute<{ today: number; overdue: number }>(sql`
        select count(*) filter (where f.due_on = ${today}::date)::int as today,
          count(*) filter (where f.due_on < ${today}::date)::int as overdue
        from follow_ups f
        join customers c on c.id = f.customer_id
        where f.due_on <= ${today}::date and ${OPEN_FOLLOW_UP} and ${LIVE_CUSTOMER}
          ${audience === undefined ? sql`` : sql`and ${audience}`}`),
    );
    const [row] = result.rows;
    return { today: Number(row?.today ?? 0), overdue: Number(row?.overdue ?? 0) };
  }

  /** One follow-up, whatever its state and customer; undefined — none. */
  async one(id: string, actor: Actor): Promise<FollowUpRow | undefined> {
    const [row] = await this.#rows(sql`f.id = ${id}::uuid`, 'due', 1);
    return row === undefined ? undefined : rowOf(row, actor);
  }

  /** The block of the card of a customer: the open ones, the latest done ones, the history. */
  async ofCustomer(customerId: string, actor: Actor): Promise<CustomerFollowUps> {
    const ofCustomer = sql`f.customer_id = ${customerId}::uuid`;
    const [open, done, history] = await Promise.all([
      this.#rows(and([ofCustomer, OPEN_FOLLOW_UP]), 'due', FOLLOW_UP_CARD_EVENTS_MAX),
      this.#rows(and([ofCustomer, sql`f.done_at is not null`]), 'done', FOLLOW_UP_CARD_DONE_MAX),
      this.#history(customerId),
    ]);
    return {
      open: open.map((row) => rowOf(row, actor)),
      done: done.map((row) => rowOf(row, actor)),
      history,
      today: followUpToday(),
    };
  }

  async #rows(where: SQL, order: RowsOrder, limit: number): Promise<RowOfDb[]> {
    const result = await withoutCustomerData('read the follow-ups', () =>
      this.db.execute<RowOfDb>(followUpRowsSql(where, order, limit)),
    );
    return result.rows;
  }

  async #history(customerId: string): Promise<FollowUpEvent[]> {
    const result = await withoutCustomerData('read the history of the follow-ups', () =>
      this.db.execute<{
        id: string;
        followUpId: string | null;
        at: string;
        kind: FollowUpEventKind;
        actor: FollowUpActor;
        managerId: string | null;
        managerName: string | null;
        reason: FollowUpReason | null;
        dueOn: string | null;
        fromDueOn: string | null;
        outcome: FollowUpOutcome | null;
      }>(sql`
        select e.id, e.follow_up_id as "followUpId", ${iso(sql`e.at`)} as at, e.kind, e.actor,
          e.manager_id as "managerId", m.name as "managerName", e.reason,
          e.due_on::text as "dueOn", e.from_due_on::text as "fromDueOn", e.outcome
        from follow_up_events e
        left join managers m on m.id = e.manager_id
        where e.customer_id = ${customerId}::uuid
        order by e.at desc, e.id desc
        limit ${FOLLOW_UP_CARD_EVENTS_MAX}`),
    );
    return result.rows.map(({ managerId, managerName, ...event }) => ({
      ...event,
      manager:
        managerId === null || managerName === null ? null : { id: managerId, name: managerName },
    }));
  }
}
