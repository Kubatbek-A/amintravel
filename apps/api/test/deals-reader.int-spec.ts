import { randomUUID } from 'node:crypto';
import {
  DEAL_ALL_STAGES,
  DEAL_SORTS,
  DEAL_STAGES,
  DealCountsQuerySchema,
  DEALS_PAGE_SIZE,
  type DealSort,
  DealsQuerySchema,
  type DealStage,
} from '@amin/contracts';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customers,
  customerTags,
  dealEvents,
  deals,
  managers,
  type NewDeal,
} from '../src/db/schema.js';
import { DealsReader } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
/** Older than anything a test sets on purpose. */
const LONG_AGO = ago(400 * DAY);

const LOST: Partial<NewDeal> = {
  stage: 'lost',
  lostReason: 'other',
  lostFromStage: 'lead',
  closedAt: LONG_AGO,
};

interface Seed {
  customer?: Partial<typeof customers.$inferInsert>;
  conversation?: Partial<typeof conversations.$inferInsert>;
  /** `assignedManagerId` — the holder of the customer (stage 10, part 57). */
  deal?: Partial<NewDeal> & { assignedManagerId?: string | null };
}

/**
 * The list and the counters of the deals (stage 8, part 3), in a database of their own: the numbers
 * must not include the deals of other test files.
 */
describe('the reading of the deals', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let reader: DealsReader;
  let me: string;
  let other: string;

  const newManager = async (name: string) => {
    const [row] = await db
      .insert(managers)
      .values({
        username: `reader-${randomUUID().slice(0, 13)}`,
        name,
        passwordHash: 'x',
        role: 'manager',
      })
      .returning({ id: managers.id });
    return row!.id;
  };

  const newDeal = async (seed: Seed = {}) => {
    const { assignedManagerId, ...dealValues } = seed.deal ?? {};
    const [customer] = await db
      .insert(customers)
      .values({ name: null, managerId: assignedManagerId ?? null, ...seed.customer })
      .returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: LONG_AGO,
        lastCustomerMessageAt: LONG_AGO,
        ...seed.conversation,
      })
      .returning({ id: conversations.id });
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: customer!.id,
        conversationId: conversation!.id,
        stage: 'new_contact',
        stageChangedAt: LONG_AGO,
        touchedAt: LONG_AGO,
        factsSince: LONG_AGO,
        createdAt: LONG_AGO,
        ...dealValues,
      })
      .returning({ id: deals.id });
    return { id: deal!.id, customerId: customer!.id, conversationId: conversation!.id };
  };

  const list = (raw: Record<string, unknown> = {}) => reader.list(DealsQuerySchema.parse(raw), me);
  const ids = async (raw: Record<string, unknown> = {}) =>
    (await list(raw)).deals.map((deal) => deal.id);

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    reader = new DealsReader(db);
    me = await newManager('me');
    other = await newManager('other');
  }, 60_000);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  describe('which deals it shows', () => {
    it('shows the open deals by the last move, newest first, whatever moved them', async () => {
      const byMessage = await newDeal({ conversation: { lastMessageAt: ago(3 * HOUR) } });
      const byStage = await newDeal({ deal: { stageChangedAt: ago(HOUR) } });
      const byManager = await newDeal({ deal: { touchedAt: ago(2 * HOUR) } });
      await newDeal({ deal: LOST });

      const { deals: rows, nextBefore } = await list();

      expect(rows.map((row) => row.id)).toEqual([byStage.id, byManager.id, byMessage.id]);
      expect(rows[0]!.movedAt).toBe(ago(HOUR).toISOString());
      expect(rows[1]!.movedAt).toBe(ago(2 * HOUR).toISOString());
      expect(rows[2]!.movedAt).toBe(ago(3 * HOUR).toISOString());
      expect(nextBefore).toBeNull();
    });

    it('separates the closed deals from the open ones', async () => {
      const open = await newDeal();
      const lost = await newDeal({ deal: LOST });
      const returned = await newDeal({ deal: { stage: 'returned', closedAt: LONG_AGO } });

      expect(await ids({ view: 'open' })).toEqual([open.id]);
      expect((await ids({ view: 'closed' })).sort()).toEqual([lost.id, returned.id].sort());
      expect((await ids({ view: 'all' })).sort()).toEqual([open.id, lost.id, returned.id].sort());
    });

    it('filters by stages', async () => {
      const lead = await newDeal({ deal: { stage: 'lead' } });
      const booked = await newDeal({ deal: { stage: 'booked' } });
      await newDeal({ deal: { stage: 'discovery' } });

      expect((await ids({ stages: ['lead', 'booked'] })).sort()).toEqual(
        [lead.id, booked.id].sort(),
      );
      expect(await ids({ stages: ['lost'] })).toEqual([]);
    });

    it('filters by who holds the deal', async () => {
      const mine = await newDeal({ deal: { assignedManagerId: me } });
      const theirs = await newDeal({ deal: { assignedManagerId: other } });
      const nobodys = await newDeal();

      expect(await ids({ assignee: 'me' })).toEqual([mine.id]);
      expect(await ids({ assignee: 'none' })).toEqual([nobodys.id]);
      expect(await ids({ assignee: other })).toEqual([theirs.id]);
      expect((await ids({ assignee: 'mine_or_none' })).sort()).toEqual(
        [mine.id, nobodys.id].sort(),
      );
      expect(await ids()).toHaveLength(3);
    });

    it('filters by the channel of the conversation of the deal', async () => {
      const instagram = await newDeal({ conversation: { channel: 'instagram' } });
      await newDeal();

      expect(await ids({ channel: 'instagram' })).toEqual([instagram.id]);
    });

    it('finds a part of the place, in any case, with % and _ as they are', async () => {
      const kemer = await newDeal({ deal: { destination: 'Кемер' } });
      const percent = await newDeal({ deal: { destination: 'Скидка 50%' } });
      const underscore = await newDeal({ deal: { destination: 'A_B' } });
      await newDeal({ deal: { destination: 'AxB' } });
      await newDeal();

      expect(await ids({ destination: 'кем' })).toEqual([kemer.id]);
      expect(await ids({ destination: '%' })).toEqual([percent.id]);
      expect(await ids({ destination: 'A_B' })).toEqual([underscore.id]);
    });

    it('keeps the deals whose window of dates meets the month', async () => {
      const window = async (tripFrom: string | null, tripTo: string | null) =>
        (await newDeal({ deal: { tripFrom, tripTo } })).id;
      const inside = await window('2027-03-10', '2027-03-17');
      const atStart = await window('2027-02-25', '2027-03-01');
      const atEnd = await window('2027-03-31', '2027-04-05');
      const across = await window('2027-02-01', '2027-05-01');
      const onlyFrom = await window('2027-03-15', null);
      const onlyTo = await window(null, '2027-03-15');
      await window('2027-02-01', '2027-02-28');
      await window('2027-04-01', '2027-04-10');
      await window(null, null);

      expect((await ids({ tripMonth: '2027-03' })).sort()).toEqual(
        [inside, atStart, atEnd, across, onlyFrom, onlyTo].sort(),
      );
    });

    it('counts silence from the last message of the customer', async () => {
      const silent = await newDeal({
        conversation: {
          lastCustomerMessageAt: ago(3 * DAY + MINUTE),
          lastMessageAt: ago(MINUTE),
        },
      });
      const neverWrote = await newDeal({
        conversation: { lastCustomerMessageAt: null, createdAt: ago(10 * DAY) },
      });
      await newDeal({ conversation: { lastCustomerMessageAt: ago(DAY) } });

      expect((await ids({ minSilentDays: 3 })).sort()).toEqual([silent.id, neverWrote.id].sort());
      expect(await ids({ minSilentDays: 8 })).toEqual([neverWrote.id]);
    });

    it('counts idleness from the last move', async () => {
      const idle = await newDeal({ deal: { stageChangedAt: ago(4 * DAY) } });
      await newDeal({ deal: { stageChangedAt: ago(4 * DAY), touchedAt: ago(HOUR) } });
      await newDeal({
        deal: { stageChangedAt: ago(4 * DAY) },
        conversation: { lastMessageAt: ago(HOUR) },
      });

      expect(await ids({ minIdleDays: 3 })).toContain(idle.id);
      expect(await ids({ minIdleDays: 3 })).toHaveLength(1);
    });

    it('filters by a tag and by the source of the customer', async () => {
      const tagged = await newDeal({ customer: { source: 'ad' } });
      const referred = await newDeal({ customer: { source: 'referral' } });
      await db.insert(customerTags).values([
        { customerId: tagged.customerId, tag: 'vip' },
        { customerId: referred.customerId, tag: 'vip-2' },
      ]);

      expect(await ids({ tag: 'vip' })).toEqual([tagged.id]);
      expect(await ids({ source: 'referral' })).toEqual([referred.id]);
    });

    it('takes all the filters at once', async () => {
      const wanted = await newDeal({
        deal: { stage: 'lead', assignedManagerId: me, destination: 'Кемер' },
        conversation: { channel: 'instagram' },
      });
      await newDeal({
        deal: { stage: 'lead', assignedManagerId: other, destination: 'Кемер' },
        conversation: { channel: 'instagram' },
      });
      await newDeal({
        deal: { stage: 'lead', assignedManagerId: me, destination: 'Кемер' },
      });

      expect(
        await ids({
          stages: ['lead'],
          assignee: 'me',
          destination: 'кем',
          channel: 'instagram',
        }),
      ).toEqual([wanted.id]);
    });
  });

  describe('the search', () => {
    it('finds a part of any name of the customer, in any case', async () => {
      const name = await newDeal({ customer: { name: 'Айгуль Асанова' } });
      const manual = await newDeal({ customer: { manualName: 'Айгуль из рекламы' } });
      const contact = await newDeal({ customer: { contactName: 'АЙГУЛЬ К.' } });
      const whatsapp = await newDeal({ customer: { whatsappName: 'Aigul_ok' } });
      await newDeal({ customer: { name: 'Бакыт' } });

      expect((await ids({ q: 'айгуль' })).sort()).toEqual([name.id, manual.id, contact.id].sort());
      expect(await ids({ q: 'AIGUL' })).toEqual([whatsapp.id]);
    });

    it('takes only digits for the number, not for a name', async () => {
      const byNumber = await newDeal({ customer: { phone: '996555123456' } });
      await newDeal({ customer: { name: 'Тур 555123' } });

      expect(await ids({ q: '555123' })).toEqual([byNumber.id]);
    });

    it('reads a number as it is written', async () => {
      const byNumber = await newDeal({ customer: { phone: '996555123456' } });
      await newDeal({ customer: { phone: '996700000000' } });

      expect(await ids({ q: '+996 (555) 12-34' })).toEqual([byNumber.id]);
    });

    it('takes %, _ and the backslash as they are', async () => {
      const percent = await newDeal({ customer: { name: 'Скидка 50%' } });
      const underscore = await newDeal({ customer: { name: 'a_b' } });
      const backslash = await newDeal({ customer: { name: 'a\\b' } });
      await newDeal({ customer: { name: 'axb' } });

      expect(await ids({ q: '%' })).toEqual([percent.id]);
      expect(await ids({ q: '_' })).toEqual([underscore.id]);
      expect(await ids({ q: '\\' })).toEqual([backslash.id]);
      expect(await ids({ q: '50%' })).toEqual([percent.id]);
    });

    it('does not find an erased customer, whose deal still counts', async () => {
      const erased = await newDeal({ customer: { erasedAt: ago(DAY) } });

      expect(await ids({ q: 'Айгуль' })).toEqual([]);
      const [row] = (await list()).deals;
      expect(row).toMatchObject({
        id: erased.id,
        customer: { name: null, phone: null, avatarUrl: null },
      });
      expect(row!.customer.erasedAt).toBe(ago(DAY).toISOString());
    });
  });

  describe('a row of the list', () => {
    it('holds what the table shows, and the customer as a conversation has it', async () => {
      const checkedAt = ago(HOUR);
      const created = await newDeal({
        customer: {
          name: 'Айгуль',
          manualName: 'Айгуль К.',
          phone: '996555123456',
          contactName: 'Контакт',
          whatsappName: 'Имя',
          avatarKey: 'avatars/a',
          profileCheckedAt: checkedAt,
        },
        conversation: { channel: 'instagram', lastCustomerMessageAt: ago(DAY) },
        deal: {
          stage: 'booked',
          stageSource: 'manager',
          destination: 'Кемер',
          tripFrom: '2027-03-10',
          tripTo: '2027-03-17',
          amount: 1250.5,
          currency: 'USD',
          paymentDueOn: '2027-02-01',
          assignedManagerId: me,
        },
      });

      const [row] = (await list()).deals;

      expect(row).toMatchObject({
        id: created.id,
        conversationId: created.conversationId,
        channel: 'instagram',
        stage: 'booked',
        stageSource: 'manager',
        destination: 'Кемер',
        tripFrom: '2027-03-10',
        tripTo: '2027-03-17',
        amount: 1250.5,
        currency: 'USD',
        paymentDueOn: '2027-02-01',
        lostReason: null,
        closedAt: null,
        assignedManager: { id: me, name: 'me' },
        lastCustomerMessageAt: ago(DAY).toISOString(),
        lastAction: null,
        customer: {
          id: created.customerId,
          name: 'Айгуль',
          manualName: 'Айгуль К.',
          phone: '996555123456',
          contactName: 'Контакт',
          whatsappName: 'Имя',
          avatarUrl: `/api/customers/${created.customerId}/avatar?v=${checkedAt.getTime()}`,
          erasedAt: null,
        },
      });
    });

    it('names the latest action of the deal, the manager when there is one', async () => {
      const byManager = await newDeal({ deal: { stageChangedAt: ago(HOUR) } });
      const byJob = await newDeal();
      await db.insert(dealEvents).values([
        { dealId: byManager.id, at: ago(2 * HOUR), kind: 'created', actor: 'auto' },
        { dealId: byManager.id, at: ago(HOUR), kind: 'stage', actor: 'manager', managerId: me },
        { dealId: byJob.id, at: ago(3 * HOUR), kind: 'stage', actor: 'auto' },
      ]);

      const rows = (await list()).deals;

      expect(rows.find((row) => row.id === byManager.id)!.lastAction).toEqual({
        kind: 'stage',
        actor: 'manager',
        manager: { id: me, name: 'me' },
        at: ago(HOUR).toISOString(),
      });
      expect(rows.find((row) => row.id === byJob.id)!.lastAction).toEqual({
        kind: 'stage',
        actor: 'auto',
        manager: null,
        at: ago(3 * HOUR).toISOString(),
      });
    });
  });

  describe('the orders and the pages', () => {
    interface Seeded {
      id: string;
      moved: number;
      silent: number;
      stage: number;
      tripFrom: string | null;
      amount: number | null;
      created: number;
    }
    /** Each order's way: 1 — ascending, -1 — descending; the id follows it. */
    const DIRECTION: Record<DealSort, 1 | -1> = {
      moved: -1,
      silent: 1,
      stage: 1,
      tripFrom: 1,
      amount: -1,
      created: -1,
    };
    const compareValues = (a: number | string, b: number | string) => (a < b ? -1 : a > b ? 1 : 0);

    /** The rows of an order as the test expects them: empties last, ties by id. */
    const expected = (rows: readonly Seeded[], sort: DealSort): string[] =>
      [...rows]
        .sort((a, b) => {
          const left = a[sort];
          const right = b[sort];
          if (left === null && right !== null) return 1;
          if (left !== null && right === null) return -1;
          const value = left === null || right === null ? 0 : compareValues(left, right);
          return (value !== 0 ? value : compareValues(a.id, b.id)) * DIRECTION[sort];
        })
        .map((row) => row.id);

    /** All the pages of an order, following the cursors. */
    const walk = async (raw: Record<string, unknown>) => {
      const seen: string[] = [];
      let before: string | undefined;
      let pages = 0;
      do {
        const page = await list({ ...raw, ...(before === undefined ? {} : { before }) });
        expect(page.deals.length).toBeLessThanOrEqual(DEALS_PAGE_SIZE);
        seen.push(...page.deals.map((deal) => deal.id));
        pages += 1;
        before = page.nextBefore ?? undefined;
      } while (before !== undefined && pages < 20);
      return { seen, pages };
    };

    it.each(DEAL_SORTS)(
      'gives every deal once in the order %s, over ties and empty values',
      async (sort) => {
        const seeded: Seeded[] = [];
        for (let i = 0; i < 120; i += 1) {
          const stage: DealStage = i % 11 === 0 ? 'lost' : DEAL_STAGES[i % 8]!;
          const moved = LONG_AGO.getTime() + (i % 10) * MINUTE;
          const silent = LONG_AGO.getTime() + (i % 9) * MINUTE;
          const created = LONG_AGO.getTime() + (i % 7) * MINUTE;
          const tripFrom = i % 6 === 0 ? null : `2027-0${(i % 5) + 1}-15`;
          const amount = i % 5 === 0 ? null : ((i % 4) + 1) * 100.5;
          const { id } = await newDeal({
            deal: {
              stage,
              stageChangedAt: new Date(moved),
              touchedAt: LONG_AGO,
              createdAt: new Date(created),
              tripFrom,
              amount,
              currency: amount === null ? null : 'USD',
              ...(stage === 'lost' ? LOST : {}),
            },
            conversation: { lastCustomerMessageAt: new Date(silent) },
          });
          seeded.push({
            id,
            moved,
            silent,
            stage: DEAL_ALL_STAGES.indexOf(stage),
            tripFrom,
            amount,
            created,
          });
        }

        const { seen, pages } = await walk({ view: 'all', sort });

        expect(pages).toBe(3);
        expect(new Set(seen).size).toBe(120);
        expect(seen).toEqual(expected(seeded, sort));
      },
      60_000,
    );

    it('breaks a page between two moves of one millisecond without a hole or a repeat', async () => {
      for (let i = 0; i < DEALS_PAGE_SIZE - 1; i += 1) {
        await newDeal({ deal: { stageChangedAt: ago(HOUR - i * 1000) } });
      }
      // Their other times are older, so the stage alone is the last move.
      const older = new Date('2019-01-01T00:00:00Z');
      const oldSeed = { deal: { touchedAt: older }, conversation: { lastMessageAt: older } };
      const a = await newDeal(oldSeed);
      const b = await newDeal(oldSeed);
      const at = (id: string, time: string) =>
        db.execute(
          sql`update deals set stage_changed_at = ${time}::timestamptz where id = ${id}::uuid`,
        );
      await at(a.id, '2020-01-01T00:00:00.000900Z');
      await at(b.id, '2020-01-01T00:00:00.000100Z');

      const first = await list();
      const second = await list({ before: first.nextBefore });

      expect(first.deals.map((deal) => deal.id).at(-1)).toBe(a.id);
      expect(second.deals.map((deal) => deal.id)).toEqual([b.id]);
      expect(second.nextBefore).toBeNull();
    });
  });

  describe('the counters', () => {
    it('counts every stage, zero when none, and what the list shows', async () => {
      await newDeal({ deal: { stage: 'lead', assignedManagerId: me } });
      await newDeal({ deal: { stage: 'lead' } });
      await newDeal({ deal: { stage: 'booked', assignedManagerId: me } });
      await newDeal({ deal: LOST });

      const all = await reader.counts(DealCountsQuerySchema.parse({ view: 'all' }), me);
      const open = await reader.counts(DealCountsQuerySchema.parse({}), me);
      const mine = await reader.counts(DealCountsQuerySchema.parse({ assignee: 'me' }), me);

      expect(all.total).toBe(4);
      expect(open.total).toBe(3);
      expect(open.counts.lost).toBe(0);
      expect(mine.counts).toMatchObject({ lead: 1, booked: 1, discovery: 0 });
      for (const stage of DEAL_ALL_STAGES) {
        expect(await ids({ view: 'all', stages: [stage] })).toHaveLength(all.counts[stage]);
      }
    });

    it('is not narrowed by the stage of the list', async () => {
      await newDeal({ deal: { stage: 'lead' } });
      await newDeal({ deal: { stage: 'booked' } });

      const counts = await reader.counts(DealCountsQuerySchema.parse({ stages: ['lead'] }), me);

      expect(counts.counts).toMatchObject({ lead: 1, booked: 1 });
      expect(counts.total).toBe(2);
    });

    it('counts what the list shows, for each view and each holder', async () => {
      await newDeal({ deal: { stage: 'lead', assignedManagerId: me } });
      await newDeal({ deal: { stage: 'booked', assignedManagerId: other } });
      await newDeal({ deal: { stage: 'discovery' } });
      await newDeal({ deal: { ...LOST, assignedManagerId: me } });

      for (const view of ['open', 'closed', 'all'] as const) {
        for (const assignee of [undefined, 'me', 'none', 'mine_or_none', other]) {
          const raw = { view, ...(assignee === undefined ? {} : { assignee }) };
          const counts = await reader.counts(DealCountsQuerySchema.parse(raw), me);
          expect(await ids(raw), JSON.stringify(raw)).toHaveLength(counts.total);
          for (const stage of DEAL_ALL_STAGES) {
            expect(
              await ids({ ...raw, stages: [stage] }),
              `${JSON.stringify(raw)} ${stage}`,
            ).toHaveLength(counts.counts[stage]);
          }
        }
      }
    });

    it('takes the same filters as the list, the search too', async () => {
      await newDeal({ customer: { name: 'Айгуль' }, deal: { stage: 'lead' } });
      await newDeal({ customer: { name: 'Бакыт' }, deal: { stage: 'lead' } });
      await newDeal({ customer: { phone: '996555123456' }, deal: { stage: 'booked' } });
      await newDeal({ conversation: { channel: 'instagram' }, deal: { stage: 'lead' } });

      const named = await reader.counts(DealCountsQuerySchema.parse({ q: 'айгуль' }), me);
      const channel = await reader.counts(
        DealCountsQuerySchema.parse({ channel: 'instagram' }),
        me,
      );
      const number = await reader.counts(DealCountsQuerySchema.parse({ q: '996555' }), me);

      expect(named.total).toBe(1);
      expect(channel.total).toBe(1);
      expect(number.counts.booked).toBe(1);
    });
  });
});
