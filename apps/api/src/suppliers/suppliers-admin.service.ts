import type { SupplierListResponse, SupplierView, UpdateSupplierRequest } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { CatalogJobs, type PendingSync } from '../catalog/catalog-jobs.js';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Manager, type Supplier, suppliers } from '../db/schema.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';

/** No supplier with this id. */
export class SupplierNotFoundError extends Error {
  override readonly name = 'SupplierNotFoundError';
  constructor() {
    super('Supplier not found');
  }
}

/** The supplier's address and token are not in the environment: a sync could not ask anything. */
export class SupplierNotConfiguredError extends Error {
  override readonly name = 'SupplierNotConfiguredError';
  constructor() {
    super('The supplier is not configured');
  }
}

/** The supplier as the section shows it: the row, whether it is configured, its sync in the queue. */
export function toSupplierView(
  row: Supplier,
  configured: boolean,
  pending: PendingSync | null,
): SupplierView {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    envIndex: row.envIndex,
    configured,
    enabled: row.enabled,
    // `numeric` comes back as text; two decimals at most, so a number holds it exactly.
    commissionPercent: row.commissionPercent === null ? null : Number(row.commissionPercent),
    hotelDetails: row.hotelDetails,
    catalog: {
      lastSuccessAt: row.lastSyncAt?.toISOString() ?? null,
      lastAttemptAt: row.lastSyncAttemptAt?.toISOString() ?? null,
      outcome: row.lastSyncOutcome,
      error: row.lastSyncError,
      summary: row.lastSyncCounts,
      job:
        pending === null
          ? null
          : {
              state: pending.state,
              requestedAt: pending.requestedAt.toISOString(),
              retryAt: pending.retryAt?.toISOString() ?? null,
            },
    },
  };
}

/**
 * What an administrator does in the «Поставщики» section. It reads the table directly, not through
 * SuppliersService: the section shows every column, the sync state included. A change (switching
 * on or off, the commission) runs under the administrators' access lock, like the changes of the
 * «Менеджеры» and «Настройки» sections, and is logged with the administrator's id and the new
 * values; so is a request for a sync. Neither the address nor the token of a supplier is read here:
 * whether one is configured comes from the numbers of the configured suppliers alone.
 */
@Injectable()
export class SuppliersAdmin {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectConfig() private readonly config: AppConfig,
    private readonly jobs: CatalogJobs,
    @InjectPinoLogger(SuppliersAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Every supplier in the order of its environment number, and the numbers whose variables are set
   * while no supplier refers to them (stage 2 plan, section 9: such variables were silently unused).
   */
  async list(): Promise<SupplierListResponse> {
    const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.envIndex));
    const known = new Set(rows.map((row) => row.envIndex));
    return {
      suppliers: await Promise.all(rows.map((row) => this.#view(row))),
      unusedEnvIndexes: [...this.config.suppliers.keys()]
        .filter((index) => !known.has(index))
        .sort((one, other) => one - other),
    };
  }

  /**
   * Switches the supplier on or off, sets or clears its commission, switches the descriptions of
   * its hotels on or off (stage 5, part 6).
   */
  async update(
    actor: Manager,
    supplierId: string,
    change: UpdateSupplierRequest,
  ): Promise<SupplierView> {
    const fields = {
      ...(change.enabled === undefined ? {} : { enabled: change.enabled }),
      ...(change.commissionPercent === undefined
        ? {}
        : {
            commissionPercent:
              change.commissionPercent === null ? null : String(change.commissionPercent),
          }),
      ...(change.hotelDetails === undefined ? {} : { hotelDetails: change.hotelDetails }),
    };
    let row: Supplier;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, async (tx) => {
        const [updated] = await tx
          .update(suppliers)
          .set(fields)
          .where(eq(suppliers.id, supplierId))
          .returning();
        if (updated === undefined) throw new SupplierNotFoundError();
        return updated;
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError || error instanceof SupplierNotFoundError) {
        this.logger.warn(
          { actorId: actor.id, supplierId, reason: error.name },
          'supplier change refused',
        );
      }
      throw error;
    }
    this.logger.info(
      { actorId: actor.id, supplierId, supplier: row.code, ...change },
      'supplier updated',
    );
    return this.#view(row);
  }

  /**
   * Puts a sync of the supplier's catalog in the queue (a switched-off supplier too: it keeps its
   * catalog, only searches leave it out). `queued` is false when a sync was already queued,
   * running or waiting for a retry: the view's `catalog.job` says which. A sync that ended between
   * the refusal and the look at the queue leaves the place free: the request is made once more.
   */
  async requestSync(
    actor: Manager,
    supplierId: string,
  ): Promise<{ queued: boolean; supplier: SupplierView }> {
    const [row] = await this.db
      .select()
      .from(suppliers)
      .where(eq(suppliers.id, supplierId))
      .limit(1);
    if (row === undefined) throw new SupplierNotFoundError();
    if (!this.config.suppliers.has(row.envIndex)) throw new SupplierNotConfiguredError();
    let jobId = await this.jobs.requestSync(row.id);
    if (jobId === null && (await this.jobs.pendingSync(row.id)) === null) {
      jobId = await this.jobs.requestSync(row.id);
    }
    const supplier = await this.#view(row);
    const queued = jobId !== null;
    this.logger.info(
      {
        actorId: actor.id,
        supplierId,
        supplier: row.code,
        queued,
        jobId,
        state: supplier.catalog.job?.state,
      },
      'catalog sync requested',
    );
    return { queued, supplier };
  }

  async #view(row: Supplier): Promise<SupplierView> {
    return toSupplierView(
      row,
      this.config.suppliers.has(row.envIndex),
      await this.jobs.pendingSync(row.id),
    );
  }
}
