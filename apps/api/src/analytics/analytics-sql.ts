import {
  ANALYTICS_TOP,
  type AnalyticsFunnelStage,
  DEAL_LOST_REASONS,
  DEAL_STAGES,
  type LeadSource,
} from '@amin/contracts';
import { type SQL, sql } from 'drizzle-orm';
import { AI_FAILED_NOTE, AI_HANDED_PREFIX } from '../conversations/system-notes.js';

/*
 * The queries of «Аналитика» (stage 10, part 105): each number is a count over rows of one kind —
 * `customer_id`, `deal_id`, `at`, `amount`, `currency` — and the list behind the number is the same
 * rows (AnalyticsReader.items). Aggregates in SQL; no row of a customer leaves the database for a
 * count. Everywhere: an erased customer counts for nothing (a merged one is gone with its row), nor
 * does a contact marked «Не клиент» (stage 10, part 106) — for all time, not since the mark — nor a
 * deal the system closed (`merged`, `customer_erased`, `not_customer`).
 */

/** Days of Bishkek, both included. */
export interface Days {
  readonly from: string;
  readonly to: string;
}

/** The start of the first day and of the day after the last one, in Bishkek. */
const startOf = (days: Days) => sql`(${days.from}::date)::timestamp at time zone 'Asia/Bishkek'`;
const endOf = (days: Days) => sql`(${days.to}::date + 1)::timestamp at time zone 'Asia/Bishkek'`;

/** A time within the days. */
export const inDays = (time: SQL, days: Days): SQL =>
  sql`${time} >= ${startOf(days)} and ${time} < ${endOf(days)}`;

/** The customer of `c` is not erased, and is a customer (not «Не клиент», stage 10, part 106). */
const LIVE = sql`c.erased_at is null and c.not_customer is null`;
/**
 * The deal `d` was not closed by the system: a merge of two customers, an erasure, the mark «Не
 * клиент» (stage 10, part 106: the contact taken back, the deal the mark closed was no request).
 */
const REAL_DEAL = sql`d.lost_reason is distinct from 'merged' and d.lost_reason is distinct from 'customer_erased' and d.lost_reason is distinct from 'not_customer'`;

/** The place of a stage on the way of a deal, from 1 (`new_contact`); null for `lost`. */
const STAGES = sql.raw(`array[${DEAL_STAGES.map((stage) => `'${stage}'`).join(', ')}]::text[]`);
const rank = (stage: SQL) => sql`array_position(${STAGES}, ${stage})`;
export const rankOf = (stage: AnalyticsFunnelStage): number => DEAL_STAGES.indexOf(stage) + 1;

/**
 * The furthest stage the deal `d` ever reached: now, before it was lost, in its history (`h`, the
 * furthest of its events: one hash of the events, not a read of them for each deal — a year of
 * deals takes a tenth of the time).
 */
const REACHED = sql`greatest(${rank(sql`d.stage`)}, ${rank(sql`d.lost_from_stage`)}, h.top)`;
const HISTORY = sql`left join (select e.deal_id, max(${rank(sql`e.to_stage`)}) as top from deal_events e group by e.deal_id) h on h.deal_id = d.id`;

/** The channel of the customer's first conversation: where they first wrote. */
const FIRST_CHANNEL = sql`(select v.channel from conversations v where v.customer_id = c.id order by v.created_at, v.id limit 1)`;

/**
 * «Новые клиенты»: the customers added in the period — the first message, a manager by hand; of a
 * channel — whose first conversation is of it. A contact that had a chat with the firm in WhatsApp
 * before the connection (`preexisting`) is an old one, not new.
 */
export function newCustomers(days: Days, channel?: 'whatsapp' | 'instagram'): SQL {
  const ofChannel = channel === undefined ? sql`` : sql` and ${FIRST_CHANNEL} = ${channel}`;
  return sql`select c.id as customer_id, null::uuid as deal_id, c.created_at as at, null::numeric as amount, null::text as currency
    from customers c
    where ${LIVE} and ${inDays(sql`c.created_at`, days)}${ofChannel}
      and not exists (select 1 from conversations p where p.customer_id = c.id and p.preexisting)`;
}

/**
 * «Обращения»: the deals begun in the period, with the furthest stage each reached by now
 * (`reached`), its holder, place and first day of the trip.
 */
export function requests(days: Days): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.created_at as at, d.amount, d.currency,
      ${REACHED} as reached, c.manager_id as holder, d.destination, d.trip_from
    from deals d
    join customers c on c.id = d.customer_id
    ${HISTORY}
    where ${LIVE} and ${REAL_DEAL} and ${inDays(sql`d.created_at`, days)}`;
}

/**
 * «Брони», «Оплаты»: the deals that reached the stage (or one after it) for the first time in the
 * period — by the history of the deal; a deal moved back and forth counts once, at its first time.
 */
export function reached(days: Days, stage: 'booked' | 'paid'): SQL {
  return sql`select d.customer_id, d.id as deal_id, r.at, d.amount, d.currency, c.manager_id as holder
    from (
      select e.deal_id, min(e.at) as at from deal_events e
      where ${rank(sql`e.to_stage`)} >= ${sql.raw(String(rankOf(stage)))} and e.at < ${endOf(days)}
      group by e.deal_id
    ) r
    join deals d on d.id = r.deal_id
    join customers c on c.id = d.customer_id
    where ${LIVE} and ${REAL_DEAL} and r.at >= ${startOf(days)}`;
}

/** «Заявки»: the leads made in the period — by the bot, by a manager, of an excursion tour. */
export function leadsOf(days: Days, sources?: readonly LeadSource[]): SQL {
  const ofSource =
    sources === undefined
      ? sql``
      : sql` and l.source in (${sql.join(
          sources.map((source) => sql`${source}`),
          sql`, `,
        )})`;
  return sql`select l.customer_id, l.deal_id, l.created_at as at, null::numeric as amount, null::text as currency, l.source
    from leads l
    join customers c on c.id = l.customer_id
    where ${LIVE} and ${inDays(sql`l.created_at`, days)}${ofSource}`;
}

/** «Бот довёл до заявки»: the customers with a lead of the bot in the period, at the first one. */
export function botLeads(days: Days): SQL {
  return sql`select distinct on (x.customer_id) x.customer_id, x.deal_id, x.at, x.amount, x.currency
    from (${leadsOf(days, ['ai', 'excursion'])}) x
    order by x.customer_id, x.at`;
}

/** A note of the bot handing the conversation over by itself, not for a lead. */
const HANDOFF = sql`(starts_with(m.text, ${AI_HANDED_PREFIX}) or m.text = ${AI_FAILED_NOTE})`;

/** «Бот передал менеджеру»: the customers the bot handed over in the period, at the first time. */
export function botHandoffs(days: Days): SQL {
  return sql`select distinct on (v.customer_id) v.customer_id, null::uuid as deal_id, m.occurred_at as at, null::numeric as amount, null::text as currency
    from messages m
    join conversations v on v.id = m.conversation_id
    join customers c on c.id = v.customer_id
    where ${LIVE} and m.author = 'system' and ${inDays(sql`m.occurred_at`, days)} and ${HANDOFF}
    order by v.customer_id, m.occurred_at`;
}

/** The deals lost in the period with a reason a manager gave (`reason`). */
export function lost(days: Days): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.closed_at as at, d.amount, d.currency, d.lost_reason as reason
    from deals d
    join customers c on c.id = d.customer_id
    where ${LIVE} and d.stage = 'lost' and ${inDays(sql`d.closed_at`, days)}
      and d.lost_reason in (${sql.join(
        DEAL_LOST_REASONS.map((reason) => sql`${reason}`),
        sql`, `,
      )})`;
}

/** The open deals of the customers of a holder, now. */
export function openOf(holder: string): SQL {
  return sql`select d.customer_id, d.id as deal_id, d.created_at as at, d.amount, d.currency
    from deals d
    join customers c on c.id = d.customer_id
    where ${LIVE} and c.manager_id = ${holder} and d.stage not in ('returned', 'lost')`;
}

/**
 * The searches of the bot in the period by conversation and country: the best number of offers any
 * of them found (`best`; 0 — nothing). The searches of the panel and of the test chat have no
 * conversation; a search the cache gave back is the first conversation's (searches.conversation_id).
 * A partial search (a supplier failed) is not counted: it found nothing by the supplier's fault.
 */
export function searchesOf(days: Days): SQL {
  return sql`select v.customer_id, null::uuid as deal_id, min(s.created_at) as at, null::numeric as amount, null::text as currency,
      s.query->>'country' as country, max(s.result_count) as best
    from searches s
    join conversations v on v.id = s.conversation_id
    join customers c on c.id = v.customer_id
    where ${LIVE} and not s.partial and ${inDays(sql`s.created_at`, days)}
    group by s.conversation_id, v.customer_id, s.query->>'country'`;
}

const count = (rows: SQL) => sql`(select count(*)::int from (${rows}) x)`;

/** The numbers of «Итог периода» of one period. */
export function summarySql(days: Days): SQL {
  return sql`select ${count(newCustomers(days))} as customers,
      ${count(newCustomers(days, 'whatsapp'))} as "customersWhatsapp",
      ${count(newCustomers(days, 'instagram'))} as "customersInstagram",
      ${count(requests(days))} as deals,
      ${count(leadsOf(days))} as leads,
      ${count(reached(days, 'booked'))} as booked,
      ${count(reached(days, 'paid'))} as paid`;
}

/** The sums of the payments of the period by currency; `currency` null — the payments without one. */
export function paidSumsSql(days: Days): SQL {
  return sql`select x.currency, coalesce(sum(x.amount), 0)::float8 as amount, count(*)::int as count
    from (${reached(days, 'paid')}) x
    group by x.currency
    order by x.currency collate "C" nulls last`;
}

/** The steps of the funnel: the requests of the period that reached each stage by now. */
export function funnelSql(days: Days, stages: readonly AnalyticsFunnelStage[]): SQL {
  return sql`select array[${sql.join(
    stages.map(
      (stage) => sql`count(*) filter (where x.reached >= ${sql.raw(String(rankOf(stage)))})::int`,
    ),
    sql`, `,
  )}] as counts from (${requests(days)}) x`;
}

export function lostSql(days: Days): SQL {
  return sql`select x.reason, count(*)::int as count from (${lost(days)}) x group by x.reason`;
}

/**
 * The managers with their numbers: the open deals of their customers now, the payments of the
 * period, the requests of the period and how many of them are paid. By the holder of the customer
 * now (`customers.manager_id`).
 */
export function peopleSql(days: Days): SQL {
  return sql`with paid as materialized (${reached(days, 'paid')}),
      cohort as materialized (${requests(days)})
    select g.id, g.name, g.active,
      (select count(*)::int from deals d join customers c on c.id = d.customer_id
        where ${LIVE} and c.manager_id = g.id and d.stage not in ('returned', 'lost')) as open,
      (select count(*)::int from paid x where x.holder = g.id) as paid,
      (select count(*)::int from cohort x where x.holder = g.id) as cohort,
      (select count(*)::int from cohort x where x.holder = g.id and x.reached >= ${sql.raw(String(rankOf('paid')))}) as "cohortPaid"
    from managers g
    order by g.name collate "C", g.id`;
}

/** The days around the period a wait or its answer may lie in. */
const WAIT_MARGIN = sql`interval '7 days'`;

/**
 * The answers to the customers and the hand-overs of the bot, by one read of the messages of the
 * period. A wait begins with the customer's first message after the last answer that went (sent,
 * delivered, read: one that failed, was cancelled or still waits is none; a note of the system is
 * none) and ends with the next answer that went: of the bot (`ai`), of a manager (`manager`), of
 * one manager by name (`person`; an answer from the phone has no name). Medians of the waits begun
 * in the period, in seconds. `handoffs` — the customers the bot handed over in the period.
 */
export function teamSql(days: Days): SQL {
  return sql`with m as materialized (
      select m.id, m.conversation_id as c, m.occurred_at as at, m.author, m.manager_id
      from messages m
      where m.occurred_at >= ${startOf(days)} - ${WAIT_MARGIN} and m.occurred_at < ${endOf(days)} + ${WAIT_MARGIN}
        and (m.author = 'customer'
          or (m.author in ('ai', 'manager') and m.status in ('sent', 'delivered', 'read'))
          or (m.author = 'system' and ${HANDOFF}))
        and m.conversation_id in (select v.id from conversations v join customers c on c.id = v.customer_id where ${LIVE})
    ), numbered as (
      select m.*, count(*) filter (where m.author <> 'customer') over (partition by m.c order by m.at, m.id) as n
      from m where m.author <> 'system'
    ), grouped as (
      select numbered.*, min(numbered.at) filter (where numbered.author = 'customer') over (partition by numbered.c, numbered.n) as began
      from numbered
    ), answered as (
      select grouped.*, lag(grouped.began) over (partition by grouped.c order by grouped.at, grouped.id) as asked
      from grouped
    ), waits as (
      select a.author, a.manager_id, extract(epoch from a.at - a.asked)::float8 as seconds
      from answered a
      where a.author <> 'customer' and ${inDays(sql`a.asked`, days)}
    )
    select 'ai' as kind, null::uuid as manager_id, count(*)::int as count,
        percentile_cont(0.5) within group (order by seconds) as median
      from waits where author = 'ai'
    union all
    select 'manager', null, count(*)::int, percentile_cont(0.5) within group (order by seconds)
      from waits where author = 'manager'
    union all
    select 'person', manager_id, count(*)::int, percentile_cont(0.5) within group (order by seconds)
      from waits where author = 'manager' and manager_id is not null group by manager_id
    union all
    select 'handoffs', null, count(distinct v.customer_id)::int, null
      from m join conversations v on v.id = m.c
      where m.author = 'system' and ${inDays(sql`m.at`, days)}`;
}

/** The places of the requests of the period, the most asked first; and how many have none. */
export function destinationsSql(days: Days): SQL {
  return sql`select x.destination as name, count(*)::int as count
    from (${requests(days)}) x
    where x.destination is not null
    group by x.destination
    order by count(*) desc, x.destination collate "C"
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** The months of the trips of the requests of the period, the most asked first. */
export function monthsSql(days: Days): SQL {
  return sql`select to_char(x.trip_from, 'YYYY-MM') as month, count(*)::int as count
    from (${requests(days)}) x
    where x.trip_from is not null
    group by 1
    order by count(*) desc, 1
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** The requests without a place, without a date; the leads of the excursion tours and the rest. */
export function demandCountsSql(days: Days): SQL {
  return sql`select
      (select count(*)::int from (${requests(days)}) x where x.destination is null) as "noDestination",
      (select count(*)::int from (${requests(days)}) x where x.trip_from is null) as "noMonth",
      (select count(*)::int from (${leadsOf(days, ['excursion'])}) x) as excursion,
      (select count(*)::int from (${leadsOf(days, ['ai', 'manager'])}) x) as hotel`;
}

/** The countries the bot found nothing for, by conversations: the most such first. */
export function emptySql(days: Days): SQL {
  return sql`select x.country, count(*)::int as searched, count(*) filter (where x.best = 0)::int as empty
    from (${searchesOf(days)}) x
    where x.country is not null
    group by x.country
    having count(*) filter (where x.best = 0) > 0
    order by 3 desc, 2 desc, x.country collate "C"
    limit ${sql.raw(String(ANALYTICS_TOP))}`;
}

/** When the CRM began to write the stages itself: the first event not carried over by 0046. */
export const DEALS_SINCE_SQL = sql`select min(e.at) as since from deal_events e where e.fact is distinct from 'migration'`;
