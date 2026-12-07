import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  DEAL_FILTERS_MAX,
  DealCardSchema,
  DealCountsSchema,
  DealFilterErrorCode,
  DealFiltersResponseSchema,
  DealFilterViewSchema,
  DealsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customers,
  deals,
  type NewDeal,
  savedDealFilters,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

/**
 * `/api/deals` and `/api/deal-filters` (stage 8, part 3) over HTTP, in a database of their own: who
 * may call them, what they refuse, and what only the routes do. What the filters select is in
 * `deals-reader.int-spec.ts`.
 */
describe('the routes of the deals', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const call = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });

  // `assignedManagerId` — the holder of the customer (stage 10, part 57).
  const newDeal = async ({
    assignedManagerId,
    ...values
  }: Partial<NewDeal> & { assignedManagerId?: string } = {}) => {
    const [customer] = await db
      .insert(customers)
      .values({ name: 'Айгуль', managerId: assignedManagerId ?? null })
      .returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: customer!.id,
        conversationId: conversation!.id,
        stage: 'lead',
        factsSince: new Date(),
        ...values,
      })
      .returning({ id: deals.id });
    return deal!.id;
  };

  const codeOf = (body: unknown) => ApiErrorSchema.parse(body).code;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('needs a session', async () => {
    for (const [method, url] of [
      ['GET', '/deals'],
      ['GET', '/deals/counts'],
      ['GET', `/deals/${ID}`],
      ['GET', '/deal-filters'],
      ['POST', '/deal-filters'],
      ['DELETE', `/deal-filters/${ID}`],
    ] as const) {
      expect((await call(method, url, { as: null })).statusCode).toBe(401);
    }
  });

  it('serves both roles', async () => {
    expect((await call('GET', '/deals', { as: manager })).statusCode).toBe(200);
    expect((await call('GET', '/deals', { as: admin })).statusCode).toBe(200);
    expect((await call('GET', '/deals/counts', { as: admin })).statusCode).toBe(200);
    expect((await call('GET', '/deal-filters', { as: admin })).statusCode).toBe(200);
  });

  it('refuses what cannot be read, and never fails on it', async () => {
    for (const url of [
      '/deals?view=x',
      '/deals?stages=won',
      '/deals?sort=price',
      '/deals?before=1_x',
      `/deals?sort=amount&before=moved_1_${ID}`,
      '/deals?tripMonth=2027-13',
      '/deals?tripMonth=0000-01',
      '/deals?minSilentDays=-1',
      '/deals?minIdleDays=x',
      `/deals?q=${'x'.repeat(101)}`,
      '/deals?q=a%00b',
      '/deals?destination=a%00b',
      '/deals?tag=a%00b',
      '/deals?assignee=someone',
      '/deals?source=tv',
      '/deals?q=a&q=b',
      '/deals/counts?view=x',
      '/deals/not-a-deal',
    ]) {
      expect((await call('GET', url)).statusCode, url).toBe(400);
    }
  });

  it('reads a cursor of the right form whatever its value, and never fails on it', async () => {
    for (const before of [
      `moved_999999999999999999_${ID}`,
      `silent_999999999999999999_${ID}`,
      `created_0_${ID}`,
      `stage_99_${ID}`,
      `tripFrom_999999_${ID}`,
      `tripFrom_-999999_${ID}`,
      `tripFrom_null_${ID}`,
      `amount_9999999999.99_${ID}`,
      `amount_null_${ID}`,
    ]) {
      const sort = before.slice(0, before.indexOf('_'));
      const res = await call('GET', `/deals?sort=${sort}&before=${before}`);
      expect(res.statusCode, before).toBe(200);
    }
  });

  it('takes several stages by a repeated key, and pages with the order of the cursor', async () => {
    const lead = await newDeal({ stage: 'lead', amount: 100, currency: 'USD' });
    const booked = await newDeal({ stage: 'booked', amount: 200, currency: 'USD' });
    await newDeal({ stage: 'discovery', amount: 300, currency: 'USD' });

    const res = await call('GET', '/deals?stages=lead&stages=booked&sort=amount');

    expect(res.statusCode).toBe(200);
    const page = DealsResponseSchema.parse(res.json());
    expect(page.deals.map((deal) => deal.id)).toEqual([booked, lead]);
    expect(page.nextBefore).toBeNull();
  });

  it("reads `me` as the manager of the session and the counters as the list's", async () => {
    const mine = await newDeal({ assignedManagerId: manager.manager.id });
    const theirs = await newDeal({ assignedManagerId: admin.manager.id });

    const asManager = DealsResponseSchema.parse((await call('GET', '/deals?assignee=me')).json());
    const asAdmin = DealsResponseSchema.parse(
      (await call('GET', '/deals?assignee=me', { as: admin })).json(),
    );
    const counts = DealCountsSchema.parse((await call('GET', '/deals/counts?assignee=me')).json());

    expect(asManager.deals.map((deal) => deal.id)).toEqual([mine]);
    expect(asAdmin.deals.map((deal) => deal.id)).toEqual([theirs]);
    expect(counts.total).toBe(1);
    expect(counts.counts.lead).toBe(1);
  });

  it('counts without narrowing by the stage it is given', async () => {
    const before = DealCountsSchema.parse((await call('GET', '/deals/counts')).json());

    const narrowed = DealCountsSchema.parse(
      (await call('GET', '/deals/counts?stages=lost&sort=amount&before=x')).json(),
    );

    expect(narrowed).toEqual(before);
  });

  it('shows the card of a deal, and 404 for one that does not exist', async () => {
    const id = await newDeal({ destination: 'Кемер' });

    const res = await call('GET', `/deals/${id.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    expect(DealCardSchema.parse(res.json())).toMatchObject({ id, destination: 'Кемер' });
    const missing = await call('GET', `/deals/${randomUUID()}`);
    expect(missing.statusCode).toBe(404);
    expect(codeOf(missing.json())).toBe('DEAL_NOT_FOUND');
  });

  describe('the saved filters', () => {
    const save = (name: string, filter: object = {}, as: SignedInManager = manager) =>
      call('POST', '/deal-filters', { as, body: { name, filter } });
    const filtersOf = async (as: SignedInManager) =>
      DealFiltersResponseSchema.parse((await call('GET', '/deal-filters', { as })).json()).filters;

    it('saves a filter, and lists only the own ones', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });

      const res = await save('Мои лиды', { stages: ['lead'], assignee: 'me' }, owner);

      expect(res.statusCode).toBe(201);
      const view = DealFilterViewSchema.parse(res.json());
      expect(view).toMatchObject({
        name: 'Мои лиды',
        filter: { stages: ['lead'], assignee: 'me' },
      });
      expect(await filtersOf(owner)).toEqual([view]);
      expect(await filtersOf(stranger)).toEqual([]);
    });

    it('never stores the search: a filter with `q` or an unknown key is refused', async () => {
      const owner = await signIn(app, { role: 'manager' });

      for (const filter of [{ q: 'Айгуль' }, { phone: '996555123456' }, { sort: 'moved' }]) {
        const res = await save('С поиском', filter, owner);
        expect(res.statusCode).toBe(400);
        expect(codeOf(res.json())).toBe('VALIDATION_FAILED');
      }
      expect(
        await db
          .select()
          .from(savedDealFilters)
          .where(eq(savedDealFilters.managerId, owner.manager.id)),
      ).toEqual([]);
    });

    it('refuses a body it cannot read', async () => {
      const owner = await signIn(app, { role: 'manager' });

      for (const body of [
        {},
        { name: 'x' },
        { name: '', filter: {} },
        { name: 'x'.repeat(61), filter: {} },
        { name: 'x', filter: { stages: ['won'] } },
        { name: 'x', filter: {}, extra: 1 },
      ]) {
        expect(
          (await call('POST', '/deal-filters', { as: owner, body })).statusCode,
          JSON.stringify(body),
        ).toBe(400);
      }
    });

    it('takes a name once per manager', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });

      expect((await save('Новые', {}, owner)).statusCode).toBe(201);
      const again = await save('Новые', {}, owner);

      expect(again.statusCode).toBe(409);
      expect(codeOf(again.json())).toBe(DealFilterErrorCode.nameTaken);
      expect((await save('Новые', {}, stranger)).statusCode).toBe(201);
    });

    it('keeps the limit, also under requests at once', async () => {
      const owner = await signIn(app, { role: 'manager' });

      const answers = await Promise.all(
        Array.from({ length: DEAL_FILTERS_MAX + 5 }, (_, index) =>
          save(`Фильтр ${index}`, {}, owner),
        ),
      );

      const saved = answers.filter((answer) => answer.statusCode === 201);
      const refused = answers.filter((answer) => answer.statusCode === 409);
      expect(saved).toHaveLength(DEAL_FILTERS_MAX);
      expect(refused).toHaveLength(5);
      expect(codeOf(refused[0]!.json())).toBe(DealFilterErrorCode.limitReached);
      expect(await filtersOf(owner)).toHaveLength(DEAL_FILTERS_MAX);
    });

    it('deletes only the own filter', async () => {
      const owner = await signIn(app, { role: 'manager' });
      const stranger = await signIn(app, { role: 'manager' });
      const { id } = DealFilterViewSchema.parse((await save('Удалить', {}, owner)).json());

      const foreign = await call('DELETE', `/deal-filters/${id}`, { as: stranger });
      expect(foreign.statusCode).toBe(404);
      expect(codeOf(foreign.json())).toBe(DealFilterErrorCode.notFound);
      expect(await filtersOf(owner)).toHaveLength(1);

      const own = await call('DELETE', `/deal-filters/${id.toUpperCase()}`, { as: owner });
      expect(own.statusCode).toBe(204);
      expect(await filtersOf(owner)).toEqual([]);
      expect((await call('DELETE', `/deal-filters/${id}`, { as: owner })).statusCode).toBe(404);
      expect((await call('DELETE', '/deal-filters/not-an-id', { as: owner })).statusCode).toBe(400);
    });
  });
});
