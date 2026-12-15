import {
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  type TodayItem,
  type TodayKind,
  type TodayQuery,
  type TodayResponse,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { customers, managers } from '../db/schema.js';
import {
  ALSO_KINDS,
  TODAY_RANK,
  TODAY_SENIORITY,
  TODAY_SOURCE_LIMIT,
  TODAY_SOURCES,
  type TodayRow,
  type TodaySource,
} from './today-sources/today-source.js';

export type Ranked = TodayRow & { readonly rank: number };

/**
 * `first` with what `other`, a case of the same deal or customer, adds (stage 10, part 103): its
 * kind and its own junior ones among ALSO_KINDS, and the due date of a payment.
 */
export function withJunior(first: Ranked, other: Ranked): Ranked {
  const also = new Set(first.also ?? []);
  for (const kind of [other.kind, ...(other.also ?? [])]) {
    if (kind !== first.kind && ALSO_KINDS.includes(kind)) also.add(kind);
  }
  return {
    ...first,
    also: TODAY_SENIORITY.filter((kind) => also.has(kind)),
    paymentDueOn: first.paymentDueOn ?? other.paymentDueOn,
  };
}

/**
 * One case for a deal (or for a conversation without one): the senior one (TODAY_SENIORITY), at the
 * best priority of the deal (stage 10, part 103: a payment over a stuck deal keeps its place).
 */
function oneForEachDeal(rows: readonly Ranked[]): Ranked[] {
  const senior = [...rows].sort(
    (a, b) =>
      TODAY_SENIORITY.indexOf(a.kind) - TODAY_SENIORITY.indexOf(b.kind) ||
      a.since.getTime() - b.since.getTime(),
  );
  const kept = new Map<string, Ranked>();
  for (const row of senior) {
    const key = row.dealId ?? row.conversationId ?? row.customerId;
    const first = kept.get(key);
    if (first === undefined) {
      kept.set(key, row);
      continue;
    }
    // Within one priority a case keeps the longest wait of its deal.
    const since =
      TODAY_RANK[first.kind] === row.rank && row.since < first.since ? row.since : first.since;
    kept.set(key, { ...withJunior(first, row), since, rank: Math.min(first.rank, row.rank) });
  }
  return [...kept.values()];
}

const inQueueOrder = (a: Ranked, b: Ranked) =>
  a.rank - b.rank ||
  a.since.getTime() - b.since.getTime() ||
  ((a.conversationId ?? a.dealId ?? '') < (b.conversationId ?? b.dealId ?? '') ? -1 : 1);

function zeroCounts(): Record<TodayKind, number> {
  return Object.fromEntries(TODAY_KINDS.map((kind) => [kind, 0])) as Record<TodayKind, number>;
}

/**
 * The queue «Сегодня» (stage 8, part 7; the spec of the CRM, section 6): the sources, one case for
 * a deal, the priorities, the first 200 and the counts of all of them.
 */
@Injectable()
export class TodayReader {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(TODAY_SOURCES) private readonly sources: readonly TodaySource[],
  ) {}

  /**
   * Every case of the queue, in its order, without the names: what the CRM page (stage 10, part 62)
   * takes the rows of its tab «Нужно действие» and the case of each customer from.
   */
  async queue(scope: TodayQuery['scope'], managerId: string): Promise<Ranked[]> {
    const audience = { scope, managerId };
    const batches = await withoutCustomerData('read the queue of today', () =>
      Promise.all(
        this.sources.map(async (source) =>
          (await source.items(audience, TODAY_SOURCE_LIMIT)).map((row) => ({
            ...row,
            rank: source.rank,
          })),
        ),
      ),
    );
    return oneForEachDeal(batches.flat()).sort(inQueueOrder);
  }

  async today(query: TodayQuery, managerId: string): Promise<TodayResponse> {
    const cases = await this.queue(query.scope, managerId);
    const counts = zeroCounts();
    for (const row of cases) counts[row.kind] += 1;
    return {
      items: await this.#views(cases.slice(0, Math.min(query.limit, TODAY_ITEMS_MAX))),
      counts,
      total: cases.length,
    };
  }

  /** The names, only for the rows on screen. */
  async #views(rows: readonly Ranked[]): Promise<TodayItem[]> {
    if (rows.length === 0) return [];
    const customerIds = [...new Set(rows.map((row) => row.customerId))];
    const managerIds = [...new Set(rows.flatMap((row) => row.assignedManagerId ?? []))];
    const [named, holders] = await withoutCustomerData('read the names of the queue', () =>
      Promise.all([
        this.db
          .select({
            id: customers.id,
            name: customers.name,
            manualName: customers.manualName,
            phone: customers.phone,
            contactName: customers.contactName,
            whatsappName: customers.whatsappName,
            avatarKey: customers.avatarKey,
            profileCheckedAt: customers.profileCheckedAt,
          })
          .from(customers)
          .where(inArray(customers.id, customerIds)),
        managerIds.length === 0
          ? Promise.resolve([])
          : this.db
              .select({ id: managers.id, name: managers.name })
              .from(managers)
              .where(inArray(managers.id, managerIds)),
      ]),
    );
    const customerOf = new Map(named.map((row) => [row.id, row]));
    const managerOf = new Map(holders.map((row) => [row.id, row]));
    return rows.flatMap((row) => {
      const customer = customerOf.get(row.customerId);
      // Removed between the two queries (a customer merged away): not a case any more.
      if (customer === undefined) return [];
      const holder =
        row.assignedManagerId === null ? undefined : managerOf.get(row.assignedManagerId);
      return [
        {
          kind: row.kind,
          since: row.since.toISOString(),
          dealId: row.dealId,
          conversationId: row.conversationId,
          customer: {
            id: customer.id,
            name: customer.name,
            manualName: customer.manualName,
            phone: customer.phone,
            contactName: customer.contactName,
            whatsappName: customer.whatsappName,
            avatarUrl: avatarUrlOf(customer.id, customer.avatarKey, customer.profileCheckedAt),
            erasedAt: null,
          },
          channel: row.channel,
          numberName: row.numberName ?? null,
          stage: row.stage,
          assignedManager: holder === undefined ? null : { id: holder.id, name: holder.name },
          attention: row.attention,
          cause: row.cause,
          question: row.question,
          paymentDueOn: row.paymentDueOn,
          reminder:
            row.reminderOn === null || row.reminderText === null
              ? null
              : { on: row.reminderOn, text: row.reminderText },
        },
      ];
    });
  }
}
