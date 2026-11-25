import type { CatalogSyncJobState } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { type PendingJob, QueueService } from '../queue/queue.module.js';
import { type CatalogSyncJob, catalogSyncQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';

/**
 * The requests of a sync of the catalog at a time at most (stage 10, part 31): the default of
 * `search.supplierConcurrency` before it rose to 8 for the search — the night's sync unchanged.
 */
export const CATALOG_SYNC_AT_A_TIME = 2;

/** A sync of a supplier that is in the queue (the «Поставщики» section shows it). */
export interface PendingSync {
  /** `queued` — waiting for the worker, `running`, `waiting_retry` — an attempt failed. */
  state: CatalogSyncJobState;
  /** When the sync was asked for. */
  requestedAt: Date;
  /** With `waiting_retry`: when the next attempt starts; null otherwise. */
  retryAt: Date | null;
}

const SYNC_STATE_OF_JOB = {
  created: 'queued',
  active: 'running',
  retry: 'waiting_retry',
} as const satisfies Record<PendingJob['state'], CatalogSyncJobState>;

/** What the daily job did with each supplier, by code. */
export interface CatalogSyncAllResult {
  /** A sync job was put in the queue. */
  queued: string[];
  /** A sync of the supplier was already queued, waiting for a retry or running. */
  alreadyQueued: string[];
  /** Switched off by an administrator, or its address and token are not in the environment. */
  skipped: string[];
}

/**
 * The catalog sync as queue work: asking for a sync (the daily job here, the button of the
 * «Поставщики» section), telling whether one is in the queue, and running one (the
 * `catalog.sync` handler of the worker).
 */
@Injectable()
export class CatalogJobs {
  constructor(
    private readonly queue: QueueService,
    private readonly suppliers: SuppliersService,
    private readonly sync: CatalogSync,
    private readonly settings: SettingsService,
    @InjectPinoLogger(CatalogJobs.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Puts a sync of the supplier in the queue. Returns the job's id, or null when a sync of this
   * supplier is already queued, waiting for a retry or running: that one will do.
   */
  requestSync(supplierId: string): Promise<string | null> {
    return this.queue.enqueue(catalogSyncQueue, { supplierId }, { singletonKey: supplierId });
  }

  /** The sync of the supplier that is queued, running or waiting for a retry; null when none is. */
  async pendingSync(supplierId: string): Promise<PendingSync | null> {
    const job = await this.queue.findPending(catalogSyncQueue, supplierId);
    if (job === undefined) return null;
    return {
      state: SYNC_STATE_OF_JOB[job.state],
      requestedAt: job.createdOn,
      retryAt: job.state === 'retry' ? job.startAfter : null,
    };
  }

  /** The daily job: a sync for every supplier that is switched on and configured. */
  async requestAll(): Promise<CatalogSyncAllResult> {
    const result: CatalogSyncAllResult = { queued: [], alreadyQueued: [], skipped: [] };
    for (const supplier of await this.suppliers.list()) {
      if (!supplier.enabled || !supplier.configured) {
        result.skipped.push(supplier.code);
        continue;
      }
      const id = await this.requestSync(supplier.id);
      (id === null ? result.alreadyQueued : result.queued).push(supplier.code);
    }
    this.logger.info(result, 'catalog syncs requested');
    return result;
  }

  /**
   * The `catalog.sync` handler. A supplier switched off by an administrator is synced too when
   * someone asks for it (it keeps its catalog; only searches leave it out); one that is gone or
   * not configured is skipped. A failure the next attempt may not meet (supplier down, timeout,
   * our database restarting) fails the attempt, and pg-boss retries it; a lasting one (refused
   * token, a request or an answer we get wrong, a constraint, data or schema error of our
   * database, a TypeError of our code) goes to the dead-letter queue at once (TerminalJobError):
   * retrying would only spend the supplier's requests, and an administrator has to act. Either
   * way the failure is recorded on the supplier first. The sync keeps as many requests under way
   * as the supplier's transport allows (`search.supplierConcurrency`, read when the sync starts).
   */
  async runSync(job: Job<CatalogSyncJob>): Promise<void> {
    const supplier = await this.suppliers.findById(job.data.supplierId);
    if (!supplier) {
      this.logger.warn(
        { supplierId: job.data.supplierId },
        'catalog sync skipped: no such supplier',
      );
      return;
    }
    const adapter = this.suppliers.adapterFor(supplier);
    if (!adapter) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: supplier not configured',
      );
      return;
    }
    if (!adapter.capabilities.has('reference') || !adapter.capabilities.has('hotels')) {
      this.logger.warn(
        { supplier: supplier.code },
        'catalog sync skipped: the adapter has no reference or hotels',
      );
      return;
    }
    // Stage 10, part 31: the search takes more at a time now; the night's sync keeps its two.
    const requestsAtATime = Math.min(
      await this.settings.get('search.supplierConcurrency'),
      CATALOG_SYNC_AT_A_TIME,
    );
    try {
      await this.sync.sync(supplier, adapter, job.signal, requestsAtATime);
    } catch (error) {
      if (job.signal.aborted || isRetryableSyncFailure(error) || !(error instanceof Error)) {
        throw error;
      }
      throw new TerminalJobError(error);
    }
  }
}
