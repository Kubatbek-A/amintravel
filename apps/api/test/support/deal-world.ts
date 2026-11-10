import type { DealStage, LeadStatus } from '@amin/contracts';
import { ApiErrorSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, eq } from 'drizzle-orm';
import pg from 'pg';
import { vi } from 'vitest';
import type { Db } from '../../src/db/client.js';
import { DATABASE } from '../../src/db/database.module.js';
import { runMigrations } from '../../src/db/migrate.js';
import {
  dealEvents,
  deals,
  leadEvents,
  leads,
  type NewDeal,
  suppliers,
} from '../../src/db/schema.js';
import { signIn, type SignedInManager } from './auth.js';
import { createTestApp } from './create-test-app.js';
import { createDatabase, dropDatabase } from './db-admin.js';
import { LeadFixtures } from './lead-fixtures.js';

const MINUTE = 60_000;
/** Before anything a test does: a change moves the clock of a deal past it. */
export const HOUR_AGO = new Date(Date.now() - 60 * MINUTE);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * A database and an application of their own for the tests of the changes of a deal: a lock a test
 * holds and the job `deal.sweep` must see no rows of other files.
 */
export class DealWorld {
  private constructor(
    private readonly adminUrl: string,
    private readonly databaseName: string,
    readonly app: NestFastifyApplication,
    readonly db: Db,
    readonly pool: pg.Pool,
    readonly manager: SignedInManager,
    readonly admin: SignedInManager,
    readonly fixtures: LeadFixtures,
    private readonly supplierId: string,
  ) {}

  static async create(adminUrl: string): Promise<DealWorld> {
    const database = await createDatabase(adminUrl, 'amin_migrate');
    await runMigrations(database.url);
    const app = await createTestApp({ databaseUrl: database.url });
    const db = app.get<Db>(DATABASE);
    const pool = new pg.Pool({ connectionString: database.url, max: 8 });
    const manager = await signIn(app, { role: 'manager' });
    const admin = await signIn(app, { role: 'admin' });
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    return new DealWorld(
      adminUrl,
      database.name,
      app,
      db,
      pool,
      manager,
      admin,
      new LeadFixtures(db, 'deal-world-'),
      supplier!.id,
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
    await this.app.close();
    await dropDatabase(this.adminUrl, this.databaseName);
  }

  call(method: Method, url: string, options: { as?: SignedInManager | null; body?: object } = {}) {
    return this.app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? this.manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  }

  codeOf(response: { json: () => unknown }): string {
    return ApiErrorSchema.parse(response.json()).code;
  }

  /** A deal at `stage` with its leads, oldest first (the last one is the newest). */
  async deal(
    stage: DealStage,
    statuses: readonly LeadStatus[] = [],
    values: Partial<NewDeal> = {},
  ) {
    const conversation = await this.fixtures.conversation({
      phone: '996555123456',
      name: 'Айгуль',
    });
    const closed =
      stage === 'lost'
        ? { closedAt: HOUR_AGO, lostReason: 'silent' as const, lostFromStage: 'lead' as const }
        : stage === 'returned'
          ? { closedAt: HOUR_AGO }
          : {};
    const [deal] = await this.db
      .insert(deals)
      .values({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage,
        factsSince: HOUR_AGO,
        stageChangedAt: HOUR_AGO,
        touchedAt: HOUR_AGO,
        ...closed,
        ...values,
      })
      .returning({ id: deals.id });
    const offerIds =
      statuses.length === 0 ? [] : await this.fixtures.offers(this.supplierId, statuses.length);
    const leadIds: string[] = [];
    for (const [index, status] of statuses.entries()) {
      const price = 1_000 + index * 100;
      leadIds.push(
        await this.fixtures.lead(conversation, offerIds[index]!, {
          status,
          dealId: deal!.id,
          priceAtSearch: price,
          priceAtRecheck: price,
          createdAt: new Date(HOUR_AGO.getTime() + index * MINUTE),
        }),
      );
    }
    return { id: deal!.id, conversation, customerId: conversation.customerId, leadIds };
  }

  async row(id: string) {
    const [row] = await this.db.select().from(deals).where(eq(deals.id, id));
    return row!;
  }

  async lead(id: string) {
    const [row] = await this.db.select().from(leads).where(eq(leads.id, id));
    return row!;
  }

  events(dealId: string) {
    return this.db
      .select()
      .from(dealEvents)
      .where(eq(dealEvents.dealId, dealId))
      .orderBy(asc(dealEvents.id));
  }

  leadEvents(leadId: string) {
    return this.db
      .select()
      .from(leadEvents)
      .where(eq(leadEvents.leadId, leadId))
      .orderBy(asc(leadEvents.id));
  }

  /** Resolves once exactly one query of this database waits for a lock. */
  oneQueryWaits(): Promise<void> {
    return vi.waitFor(
      async () => {
        const { rows } = await this.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n !== 1) throw new Error(`${rows[0]!.n} queries wait`);
      },
      { timeout: 5_000, interval: 20 },
    );
  }
}
