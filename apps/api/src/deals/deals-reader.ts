import { numberNameOfConversation } from '../channels/whatsapp/whatsapp-accounts.js';
import {
  DEAL_ALL_STAGES,
  type DealAssigneesResponse,
  type DealCounts,
  type DealCountsQuery,
  type DealSort,
  type DealStage,
  DEALS_PAGE_SIZE,
  type DealSummary,
  type DealsQuery,
  type DealsResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { contains, searchOf } from '../customers/customer-search.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  managers,
} from '../db/schema.js';
import { microsOf } from '../db/time-cursor.js';

/** The condition of a closed deal, as the partial index `deals_closed_idx` has it. */
export const DEAL_IS_CLOSED = sql`${deals.stage} in ('returned', 'lost')`;

/**
 * The last move of a deal (the spec of the CRM, section 6): of its stage, of a manager, or a message
 * of its conversation. A computed time, without a denormalized column (section 12).
 */
const MOVED_AT =
  sql`greatest(${deals.stageChangedAt}, ${deals.touchedAt}, ${conversations.lastMessageAt})`.mapWith(
    deals.stageChangedAt,
  );
/** Since when the customer is silent: a conversation without their message, from its start. */
// A deal without a conversation (stage 10, part 46) is silent since it was opened.
const SILENT_SINCE = sql`coalesce(${conversations.lastCustomerMessageAt}, ${conversations.createdAt}, ${deals.createdAt})`;
/** The place of the stage on the way of a deal; `lost` is last. */
export const STAGE_RANK = sql`array_position(array[${sql.raw(
  DEAL_ALL_STAGES.map((stage) => `'${stage}'`).join(', '),
)}]::text[], ${deals.stage})`;

/** One order of the list: how to sort by it, and how to write and read its value in a cursor. */
interface SortOf {
  readonly value: SQL;
  readonly direction: 'asc' | 'desc';
  /** Empty values are last, so a page after them is read by id alone. */
  readonly nullable: boolean;
  readonly cursorText: SQL<string | null>;
  readonly fromCursor: (text: string) => SQL;
}

const atMicros = (text: string): SQL =>
  sql`('epoch'::timestamptz + ${text}::bigint * interval '1 microsecond')`;

const byTime = (value: SQL, direction: 'asc' | 'desc'): SortOf => ({
  value,
  direction,
  nullable: false,
  cursorText: microsOf(value),
  fromCursor: atMicros,
});

const SORTS: Record<DealSort, SortOf> = {
  moved: byTime(MOVED_AT, 'desc'),
  silent: byTime(SILENT_SINCE, 'asc'),
  created: byTime(sql`${deals.createdAt}`, 'desc'),
  stage: {
    value: STAGE_RANK,
    direction: 'asc',
    nullable: false,
    cursorText: sql<string | null>`${STAGE_RANK}::text`,
    fromCursor: (text) => sql`${text}::int`,
  },
  tripFrom: {
    value: sql`${deals.tripFrom}`,
    direction: 'asc',
    nullable: true,
    // A day from 1970: a forged cursor cannot be a date PostgreSQL refuses.
    cursorText: sql<string | null>`(${deals.tripFrom} - date '1970-01-01')::text`,
    fromCursor: (text) => sql`(date '1970-01-01' + ${text}::int)`,
  },
  amount: {
    value: sql`${deals.amount}`,
    direction: 'desc',
    nullable: true,
    cursorText: sql<string | null>`${deals.amount}::text`,
    fromCursor: (text) => sql`${text}::numeric`,
  },
};

function orderOf(sort: SortOf): SQL[] {
  const direction = sql.raw(sort.direction);
  return [sql`${sort.value} ${direction} nulls last`, sql`${deals.id} ${direction}`];
}

/** The rows after a cursor `<sort>_<value>_<id>` that passed `DealsCursorSchema`. */
function afterCursor(sort: SortOf, before: string): SQL {
  const value = before.slice(before.indexOf('_') + 1, before.lastIndexOf('_'));
  const id = sql`${before.slice(before.lastIndexOf('_') + 1)}::uuid`;
  const beyond = sql.raw(sort.direction === 'desc' ? '<' : '>');
  if (value === 'null') return sql`(${isNull(sort.value)} and ${deals.id} ${beyond} ${id})`;
  const further = sql`(${sort.value}, ${deals.id}) ${beyond} (${sort.fromCursor(value)}, ${id})`;
  return sort.nullable ? sql`(${further} or ${isNull(sort.value)})` : further;
}

export function assigneeOf(assignee: string, managerId: string): SQL {
  if (assignee === 'none') return isNull(customers.managerId);
  if (assignee === 'mine_or_none') {
    return sql`(${eq(customers.managerId, managerId)} or ${isNull(customers.managerId)})`;
  }
  return eq(customers.managerId, assignee === 'me' ? managerId : assignee);
}

/** The filter of a month: the window of dates meets it, one given date being a window of a day. */
export function tripMonthOf(month: string): SQL {
  const start = `${month}-01`;
  return sql`coalesce(${deals.tripFrom}, ${deals.tripTo}) < (${start}::date + interval '1 month') and coalesce(${deals.tripTo}, ${deals.tripFrom}) >= ${start}::date`;
}

export const daysAgo = (days: number): SQL => sql`now() - make_interval(days => ${days})`;

type Conditions = DealCountsQuery & Pick<DealsQuery, 'stages'>;

/** One set of conditions for the list and the counters: their numbers cannot differ. */
function whereOf(filter: Conditions, managerId: string): SQL | undefined {
  const views = { open: DEAL_IS_OPEN, closed: DEAL_IS_CLOSED, all: undefined };
  return and(
    views[filter.view],
    // «Не клиент» (stage 10, part 106): their deals are in no list.
    isNull(customers.notCustomer),
    filter.stages === undefined ? undefined : inArray(deals.stage, filter.stages),
    filter.assignee === undefined ? undefined : assigneeOf(filter.assignee, managerId),
    filter.channel === undefined ? undefined : eq(conversations.channel, filter.channel),
    filter.destination === undefined
      ? undefined
      : sql`${deals.destination} ilike ${contains(filter.destination)}`,
    filter.tripMonth === undefined ? undefined : tripMonthOf(filter.tripMonth),
    filter.minSilentDays === undefined
      ? undefined
      : sql`${SILENT_SINCE} <= ${daysAgo(filter.minSilentDays)}`,
    filter.minIdleDays === undefined
      ? undefined
      : sql`${MOVED_AT} <= ${daysAgo(filter.minIdleDays)}`,
    filter.tag === undefined
      ? undefined
      : sql`exists (select 1 from ${customerTags} where ${customerTags.customerId} = ${deals.customerId} and ${customerTags.tag} = ${filter.tag})`,
    filter.source === undefined ? undefined : eq(customers.source, filter.source),
    filter.q === undefined ? undefined : searchOf(filter.q),
  );
}

/** The columns of a deal the table shows, with its customer, conversation and manager. */
const SUMMARY = {
  id: deals.id,
  customerId: customers.id,
  customerName: customers.name,
  manualName: customers.manualName,
  customerPhone: customers.phone,
  contactName: customers.contactName,
  whatsappName: customers.whatsappName,
  avatarKey: customers.avatarKey,
  profileCheckedAt: customers.profileCheckedAt,
  erasedAt: customers.erasedAt,
  conversationId: deals.conversationId,
  channel: conversations.channel,
  numberName: numberNameOfConversation,
  stage: deals.stage,
  stageSource: deals.stageSource,
  stageChangedAt: deals.stageChangedAt,
  destination: deals.destination,
  tripFrom: deals.tripFrom,
  tripTo: deals.tripTo,
  amount: deals.amount,
  currency: deals.currency,
  paymentDueOn: deals.paymentDueOn,
  adults: deals.adults,
  childrenAges: deals.childrenAges,
  reminderOn: deals.reminderOn,
  reminderText: deals.reminderText,
  lostReason: deals.lostReason,
  assignedId: managers.id,
  assignedName: managers.name,
  movedAt: MOVED_AT,
  lastCustomerMessageAt: conversations.lastCustomerMessageAt,
  closedAt: deals.closedAt,
  createdAt: deals.createdAt,
};

function summariesOf(db: Db, where: SQL | undefined, sort: SortOf, limit: number) {
  return db
    .select({ ...SUMMARY, cursorValue: sort.cursorText })
    .from(deals)
    .leftJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, eq(customers.id, deals.customerId))
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .where(where)
    .orderBy(...orderOf(sort))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

/** A page of the list, one row more than a page: whether another page exists, without counting. */
export function dealsPageQuery(db: Db, query: DealsQuery, managerId: string) {
  const sort = SORTS[query.sort];
  return summariesOf(
    db,
    and(
      whereOf(query, managerId),
      query.before === undefined ? undefined : afterCursor(sort, query.before),
    ),
    sort,
    DEALS_PAGE_SIZE + 1,
  );
}

/** How many deals of each stage are under the filters. */
export function dealCountsQuery(db: Db, query: DealCountsQuery, managerId: string) {
  return db
    .select({ stage: deals.stage, count: sql<number>`count(*)::int` })
    .from(deals)
    .leftJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, eq(customers.id, deals.customerId))
    .where(whereOf(query, managerId))
    .groupBy(deals.stage);
}

const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/**
 * What the «Сделки» section reads (stage 8, part 3; the spec of the CRM, section 7): the list under
 * the filters, page by page by a cursor of the value and the id without OFFSET, the counters by
 * stage under the same filters, and one row for the card. Every signed-in manager reads every deal.
 * Errors carry no customer's data (withoutCustomerData).
 */
@Injectable()
export class DealsReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /**
   * Who a deal can be given to (stage 8, part 6): the active accounts, id and name only, for the
   * panel of either role. `GET /managers` stays an administrator's, with the addresses and roles.
   */
  async assignees(): Promise<DealAssigneesResponse> {
    const rows = await this.db
      .select({ id: managers.id, name: managers.name })
      .from(managers)
      .where(eq(managers.active, true))
      .orderBy(asc(managers.name), asc(managers.id));
    return { managers: rows };
  }

  async list(query: DealsQuery, managerId: string): Promise<DealsResponse> {
    const rows = await withoutCustomerData('read the deals', () =>
      dealsPageQuery(this.db, query, managerId),
    );
    const page = rows.slice(0, DEALS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      deals: await this.#views(page),
      nextBefore:
        rows.length > DEALS_PAGE_SIZE && last !== undefined
          ? `${query.sort}_${last.cursorValue ?? 'null'}_${last.id}`
          : null,
    };
  }

  /** The counters of the stages: every stage, zero when none. */
  async counts(query: DealCountsQuery, managerId: string): Promise<DealCounts> {
    const rows = await withoutCustomerData('count the deals', () =>
      dealCountsQuery(this.db, query, managerId),
    );
    const counts = Object.fromEntries(DEAL_ALL_STAGES.map((stage) => [stage, 0])) as Record<
      DealStage,
      number
    >;
    let total = 0;
    for (const row of rows) {
      counts[row.stage] = row.count;
      total += row.count;
    }
    return { counts, total };
  }

  /** One deal as the list shows it; undefined when there is none. */
  async one(id: string): Promise<DealSummary | undefined> {
    const rows = await withoutCustomerData('read a deal', () =>
      summariesOf(this.db, eq(deals.id, id), SORTS.created, 1),
    );
    const [view] = await this.#views(rows);
    return view;
  }

  /** These deals as the list shows them (the CRM page, stage 10, part 62); the order is not kept. */
  async byIds(ids: readonly string[]): Promise<DealSummary[]> {
    if (ids.length === 0) return [];
    const rows = await withoutCustomerData('read the deals', () =>
      summariesOf(this.db, inArray(deals.id, [...ids]), SORTS.created, ids.length),
    );
    return this.#views(rows);
  }

  /** The rows as the table shows them, with the latest action of each: only for these rows. */
  async #views(rows: readonly SummaryRow[]): Promise<DealSummary[]> {
    if (rows.length === 0) return [];
    const actions = await withoutCustomerData('read the deals', () =>
      this.db
        .selectDistinctOn([dealEvents.dealId], {
          dealId: dealEvents.dealId,
          kind: dealEvents.kind,
          actor: dealEvents.actor,
          at: dealEvents.at,
          managerId: managers.id,
          managerName: managers.name,
        })
        .from(dealEvents)
        .leftJoin(managers, eq(managers.id, dealEvents.managerId))
        .where(
          inArray(
            dealEvents.dealId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(dealEvents.dealId, desc(dealEvents.at), desc(dealEvents.id)),
    );
    const latest = new Map(actions.map((action) => [action.dealId, action]));
    return rows.map((row) => {
      const action = latest.get(row.id);
      return {
        id: row.id,
        customer: {
          id: row.customerId,
          name: row.customerName,
          manualName: row.manualName,
          phone: row.customerPhone,
          contactName: row.contactName,
          whatsappName: row.whatsappName,
          avatarUrl: avatarUrlOf(row.customerId, row.avatarKey, row.profileCheckedAt),
          erasedAt: isoOrNull(row.erasedAt),
        },
        conversationId: row.conversationId,
        channel: row.channel,
        numberName: row.numberName,
        stage: row.stage,
        stageSource: row.stageSource,
        stageChangedAt: row.stageChangedAt.toISOString(),
        destination: row.destination,
        tripFrom: row.tripFrom,
        tripTo: row.tripTo,
        amount: row.amount,
        currency: row.currency,
        paymentDueOn: row.paymentDueOn,
        adults: row.adults,
        childrenAges: row.childrenAges,
        reminder:
          row.reminderOn === null || row.reminderText === null
            ? null
            : { on: row.reminderOn, text: row.reminderText },
        lostReason: row.lostReason,
        assignedManager:
          row.assignedId === null || row.assignedName === null
            ? null
            : { id: row.assignedId, name: row.assignedName },
        movedAt: row.movedAt.toISOString(),
        lastCustomerMessageAt: isoOrNull(row.lastCustomerMessageAt),
        closedAt: isoOrNull(row.closedAt),
        createdAt: row.createdAt.toISOString(),
        lastAction:
          action === undefined
            ? null
            : {
                kind: action.kind,
                actor: action.actor,
                manager:
                  action.managerId === null || action.managerName === null
                    ? null
                    : { id: action.managerId, name: action.managerName },
                at: action.at.toISOString(),
              },
      };
    });
  }
}
