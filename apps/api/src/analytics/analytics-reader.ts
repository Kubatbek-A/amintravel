import {
  ANALYTICS_FUNNEL,
  ANALYTICS_ITEMS_MAX,
  ANALYTICS_WAIT_HOURS,
  type AnalyticsFunnelStage,
  type AnalyticsItem,
  type AnalyticsItemsQuery,
  type AnalyticsItemsResponse,
  type AnalyticsOverview,
  type AnalyticsQuery,
  type AnalyticsReply,
  DEAL_LOST_REASONS,
  type DealLostReason,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type Ranked, TodayReader } from '../deals/today-reader.js';
import { SEARCH_RETENTION_DAYS } from '../search/search-retention.js';
import {
  botHandoffs,
  botLeads,
  DEALS_SINCE_SQL,
  type Days,
  demandCountsSql,
  destinationsSql,
  emptySql,
  funnelSql,
  leadsOf,
  lost,
  lostSql,
  monthsSql,
  newCustomers,
  openOf,
  paidSumsSql,
  peopleSql,
  rankOf,
  reached,
  requests,
  searchesOf,
  summarySql,
  teamSql,
} from './analytics-sql.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** The numbers of «Итог периода» of one period (summarySql). */
interface Summary {
  customers: number;
  customersWhatsapp: number;
  customersInstagram: number;
  deals: number;
  leads: number;
  booked: number;
  paid: number;
}

interface TeamRow {
  kind: 'ai' | 'manager' | 'person' | 'handoffs';
  manager_id: string | null;
  count: number;
  median: number | null;
}

interface PersonRow {
  id: string;
  name: string;
  active: boolean;
  open: number;
  paid: number;
  cohort: number;
  cohortPaid: number;
}

interface ItemRow {
  customer_id: string;
  deal_id: string | null;
  at_ms: number;
  amount: number | null;
  currency: string | null;
  name: string | null;
  manual_name: string | null;
  phone: string | null;
  contact_name: string | null;
  whatsapp_name: string | null;
  avatar_key: string | null;
  checked_ms: number | null;
  total: number;
}

const reply = (row: TeamRow | undefined): AnalyticsReply => ({
  count: row?.count ?? 0,
  medianSeconds: row?.median ?? null,
});

/** The kinds of the queue «Нужно действие» where a customer waits for an answer (stage 10, part 103). */
const WAITING_KINDS: ReadonlySet<Ranked['kind']> = new Set(['customer_waiting', 'handed_over']);

/**
 * «Аналитика» (stage 10, part 105): the numbers of a period and the customers behind each. All the
 * queries of a page read one snapshot (`repeatable read`); JIT is off for them — a query of the
 * messages of a month crosses its threshold and pays more for the compilation than it saves — and
 * their sorts get 64 MB (`work_mem`) instead of spilling to disk. Who waits for an answer now is the
 * queue «Нужно действие» itself (TodayReader, scope `all`).
 */
@Injectable()
export class AnalyticsReader {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly today: TodayReader,
  ) {}

  async overview(query: AnalyticsQuery, adminId: string): Promise<AnalyticsOverview> {
    const current: Days = { from: query.from, to: query.to };
    const previous: Days = { from: query.compareFrom, to: query.compareTo };
    const [read, waiting] = await Promise.all([
      this.#read('read the analytics', async (rows) => {
        const [now] = await rows<Summary>(summarySql(current));
        const [before] = await rows<Summary>(summarySql(previous));
        const sumsNow = await rows<{ currency: string | null; amount: number; count: number }>(
          paidSumsSql(current),
        );
        const sumsBefore = await rows<{ currency: string | null; amount: number }>(
          paidSumsSql(previous),
        );
        const [funnel] = await rows<{ counts: number[] }>(funnelSql(current, ANALYTICS_FUNNEL));
        const lostRows = await rows<{ reason: DealLostReason; count: number }>(lostSql(current));
        const team = await rows<TeamRow>(teamSql(current));
        const [bots] = await rows<{ count: number }>(
          sql`select count(*)::int as count from (${botLeads(current)}) x`,
        );
        const people = await rows<PersonRow>(peopleSql(current));
        const destinations = await rows<{ name: string; count: number }>(destinationsSql(current));
        const months = await rows<{ month: string; count: number }>(monthsSql(current));
        const [counts] = await rows<{
          noDestination: number;
          noMonth: number;
          excursion: number;
          hotel: number;
        }>(demandCountsSql(current));
        const empty = await rows<{ country: string; searched: number; empty: number }>(
          emptySql(current),
        );
        const [since] = await rows<{ since_ms: number | null }>(
          sql`select floor(extract(epoch from x.since) * 1000)::float8 as since_ms from (${DEALS_SINCE_SQL}) x`,
        );
        return {
          now: now!,
          before: before!,
          sumsNow,
          sumsBefore,
          funnel: funnel!.counts,
          lostRows,
          team,
          botLeads: bots!.count,
          people,
          destinations,
          months,
          counts: counts!,
          empty,
          sinceMs: since?.since_ms ?? null,
        };
      }),
      this.#waiting(adminId),
    ]);
    const pair = (key: keyof Summary) => ({ current: read.now[key], previous: read.before[key] });
    const money = (rows: readonly { currency: string | null; amount: number }[]) =>
      rows.flatMap((row) =>
        row.currency === null ? [] : [{ currency: row.currency, amount: row.amount }],
      );
    const of = (kind: TeamRow['kind']) => read.team.find((row) => row.kind === kind);
    const replies = new Map(
      read.team.flatMap((row) =>
        row.kind === 'person' && row.manager_id !== null ? [[row.manager_id, row] as const] : [],
      ),
    );
    const lostOf = new Map(read.lostRows.map((row) => [row.reason, row.count]));
    return {
      range: { ...query },
      dealsSince: read.sinceMs === null ? null : new Date(read.sinceMs).toISOString(),
      searchesSince: new Date(Date.now() - SEARCH_RETENTION_DAYS * DAY_MS).toISOString(),
      summary: {
        customers: pair('customers'),
        customersWhatsapp: pair('customersWhatsapp'),
        customersInstagram: pair('customersInstagram'),
        deals: pair('deals'),
        leads: pair('leads'),
        booked: pair('booked'),
        paid: pair('paid'),
        paidSums: { current: money(read.sumsNow), previous: money(read.sumsBefore) },
        paidWithoutSum: read.sumsNow.find((row) => row.currency === null)?.count ?? 0,
      },
      funnel: {
        steps: ANALYTICS_FUNNEL.map((stage, index) => ({
          stage,
          count: read.funnel[index] ?? 0,
        })),
        lost: DEAL_LOST_REASONS.flatMap((reason) => {
          const count = lostOf.get(reason) ?? 0;
          return count === 0 ? [] : [{ reason, count }];
        }),
      },
      team: {
        bot: reply(of('ai')),
        managers: reply(of('manager')),
        botLeads: read.botLeads,
        botHandoffs: of('handoffs')?.count ?? 0,
        people: read.people.flatMap((person) => {
          const row = {
            ...person,
            reply: reply(replies.get(person.id)),
            waiting: waiting.get(person.id) ?? 0,
          };
          const busy = row.open + row.paid + row.cohort + row.reply.count + row.waiting > 0;
          return person.active || busy ? [row] : [];
        }),
        unheldWaiting: waiting.get(null) ?? 0,
      },
      demand: {
        destinations: read.destinations,
        noDestination: read.counts.noDestination,
        months: read.months,
        noMonth: read.counts.noMonth,
        excursion: read.counts.excursion,
        hotel: read.counts.hotel,
        empty: read.empty,
      },
    };
  }

  /** The customers behind a number, newest first (who waits — the longest wait first). */
  async items(query: AnalyticsItemsQuery, adminId: string): Promise<AnalyticsItemsResponse> {
    const days: Days = { from: query.from, to: query.to };
    if (query.metric === 'waiting') return this.#waitingItems(query.value ?? 'none', adminId);
    const rows = rowsOf(query, days);
    const found = await this.#read('read the list of the analytics', (read) =>
      read<ItemRow>(sql`select x.customer_id, x.deal_id,
          floor(extract(epoch from x.at) * 1000)::float8 as at_ms,
          x.amount::float8 as amount, x.currency,
          c.name, c.manual_name, c.phone, c.contact_name, c.whatsapp_name, c.avatar_key,
          floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as checked_ms,
          count(*) over ()::int as total
        from (${rows}) x
        join customers c on c.id = x.customer_id
        order by x.at desc, x.customer_id
        limit ${ANALYTICS_ITEMS_MAX}`),
    );
    return {
      items: found.map((row) => itemOf(row)),
      total: found[0]?.total ?? 0,
    };
  }

  /** Rows of one snapshot, without JIT; any error comes out without the data. */
  #read<T>(
    operation: string,
    work: (rows: <R>(query: SQL) => Promise<R[]>) => Promise<T>,
  ): Promise<T> {
    return withoutCustomerData(operation, () =>
      withTransaction(this.pool, async (tx: Tx) => {
        await tx.execute(sql`set transaction isolation level repeatable read, read only`);
        await tx.execute(sql`set local jit = off`);
        // The answers of a quarter sort a few hundred thousand messages: in memory, not on disk.
        await tx.execute(sql`set local work_mem = '64MB'`);
        return work(async <R>(query: SQL) => (await tx.execute(query)).rows as R[]);
      }),
    );
  }

  /** The cases of a customer waiting longer than ANALYTICS_WAIT_HOURS now, of everybody. */
  async #waitingCases(adminId: string): Promise<Ranked[]> {
    const before = Date.now() - ANALYTICS_WAIT_HOURS * HOUR_MS;
    const cases = await this.today.queue('all', adminId);
    return cases.filter((row) => WAITING_KINDS.has(row.kind) && row.since.getTime() <= before);
  }

  /** How many customers wait by holder; `null` — nobody's. */
  async #waiting(adminId: string): Promise<Map<string | null, number>> {
    const counts = new Map<string | null, number>();
    for (const row of await this.#waitingCases(adminId)) {
      counts.set(row.assignedManagerId, (counts.get(row.assignedManagerId) ?? 0) + 1);
    }
    return counts;
  }

  async #waitingItems(holder: string, adminId: string): Promise<AnalyticsItemsResponse> {
    const cases = (await this.#waitingCases(adminId))
      .filter((row) => row.assignedManagerId === (holder === 'none' ? null : holder))
      .sort((a, b) => a.since.getTime() - b.since.getTime());
    const shown = cases.slice(0, ANALYTICS_ITEMS_MAX);
    if (shown.length === 0) return { items: [], total: 0 };
    const ids = [...new Set(shown.map((row) => row.customerId))];
    const named = await this.#read('read the names of the analytics', (read) =>
      read<ItemRow>(sql`select c.id as customer_id, c.name, c.manual_name, c.phone, c.contact_name,
          c.whatsapp_name, c.avatar_key,
          floor(extract(epoch from c.profile_checked_at) * 1000)::float8 as checked_ms
        from customers c
        where c.id in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`),
    );
    const byId = new Map(named.map((row) => [row.customer_id, row]));
    const items = shown.flatMap((row) => {
      const customer = byId.get(row.customerId);
      // Gone between the two reads (merged away): not a case any more.
      if (customer === undefined) return [];
      return [
        itemOf({
          ...customer,
          deal_id: row.dealId,
          at_ms: row.since.getTime(),
          amount: null,
          currency: null,
        }),
      ];
    });
    return { items, total: cases.length };
  }
}

/** The rows of a metric (the list behind its number). */
function rowsOf(query: AnalyticsItemsQuery, days: Days): SQL {
  const value = query.value ?? '';
  switch (query.metric) {
    case 'customers':
      return newCustomers(days);
    case 'customers_whatsapp':
      return newCustomers(days, 'whatsapp');
    case 'customers_instagram':
      return newCustomers(days, 'instagram');
    case 'deals':
      return requests(days);
    case 'leads':
      return leadsOf(days);
    case 'booked':
      return reached(days, 'booked');
    case 'paid':
      return reached(days, 'paid');
    case 'stage':
      return sql`select * from (${requests(days)}) r where r.reached >= ${sql.raw(String(rankOf(value as AnalyticsFunnelStage)))}`;
    case 'lost':
      return sql`select * from (${lost(days)}) r where r.reason = ${value}`;
    case 'bot_leads':
      return botLeads(days);
    case 'bot_handoffs':
      return botHandoffs(days);
    case 'manager_open':
      return openOf(value);
    case 'manager_paid':
      return sql`select * from (${reached(days, 'paid')}) r where r.holder = ${value}::uuid`;
    case 'destination':
      return sql`select * from (${requests(days)}) r where r.destination = ${value}`;
    case 'month':
      return sql`select * from (${requests(days)}) r where to_char(r.trip_from, 'YYYY-MM') = ${value}`;
    case 'excursion':
      return leadsOf(days, ['excursion']);
    case 'hotel':
      return leadsOf(days, ['ai', 'manager']);
    case 'empty':
      return sql`select * from (${searchesOf(days)}) r where r.country = ${value} and r.best = 0`;
    case 'waiting':
      throw new Error('the waiting customers come from the queue');
  }
}

function itemOf(
  row: Omit<ItemRow, 'total' | 'deal_id' | 'at_ms' | 'amount' | 'currency'> & {
    deal_id: string | null;
    at_ms: number;
    amount: number | null;
    currency: string | null;
  },
): AnalyticsItem {
  return {
    customer: {
      id: row.customer_id,
      name: row.name,
      manualName: row.manual_name,
      phone: row.phone,
      contactName: row.contact_name,
      whatsappName: row.whatsapp_name,
      avatarUrl: avatarUrlOf(
        row.customer_id,
        row.avatar_key,
        row.checked_ms === null ? null : new Date(row.checked_ms),
      ),
      erasedAt: null,
    },
    dealId: row.deal_id,
    at: new Date(row.at_ms).toISOString(),
    amount: row.amount,
    currency: row.currency,
  };
}
