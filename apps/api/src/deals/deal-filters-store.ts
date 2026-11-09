import { DEAL_FILTERS_MAX, type DealFilterCreate, type DealFilterView } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, savedDealFilters } from '../db/schema.js';

/** A row of a filter as the API gives it. Only `SavedDealFilterSchema` writes the column. */
function viewOf(row: typeof savedDealFilters.$inferSelect): DealFilterView {
  return {
    id: row.id,
    name: row.name,
    filter: row.filter,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The saved filters of a manager (stage 8, part 3): each manager sees and deletes only their own.
 * The search is never among them (`SavedDealFilterSchema`).
 */
@Injectable()
export class DealFiltersStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** The manager's filters, in the order they were saved. */
  async list(managerId: string): Promise<DealFilterView[]> {
    const rows = await withoutCustomerData('read the saved filters', () =>
      this.db
        .select()
        .from(savedDealFilters)
        .where(eq(savedDealFilters.managerId, managerId))
        .orderBy(asc(savedDealFilters.createdAt), asc(savedDealFilters.id)),
    );
    return rows.map(viewOf);
  }

  /**
   * Saves a filter. The manager's row is locked first: requests at once count one after another,
   * and the limit holds (`FOR NO KEY UPDATE` does not hold up references to the manager).
   */
  async create(
    managerId: string,
    { name, filter }: DealFilterCreate,
  ): Promise<DealFilterView | 'taken' | 'limit'> {
    return withoutCustomerData('save a filter', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .select({ id: managers.id })
          .from(managers)
          .where(eq(managers.id, managerId))
          .for('no key update');
        const [counted] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(savedDealFilters)
          .where(eq(savedDealFilters.managerId, managerId));
        if ((counted?.count ?? 0) >= DEAL_FILTERS_MAX) return 'limit';
        const [row] = await tx
          .insert(savedDealFilters)
          .values({ managerId, name, filter })
          .onConflictDoNothing({ target: [savedDealFilters.managerId, savedDealFilters.name] })
          .returning();
        return row === undefined ? 'taken' : viewOf(row);
      }),
    );
  }

  /** Deletes the manager's filter; false when they have no such filter. */
  async remove(managerId: string, id: string): Promise<boolean> {
    const rows = await withoutCustomerData('delete a saved filter', () =>
      this.db
        .delete(savedDealFilters)
        .where(and(eq(savedDealFilters.id, id), eq(savedDealFilters.managerId, managerId)))
        .returning({ id: savedDealFilters.id }),
    );
    return rows.length > 0;
  }
}
