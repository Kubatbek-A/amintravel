import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig, SupplierCredentials } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Supplier, type SupplierAdapter, suppliers } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import { MEBIBYTE, SamoTransport, type SamoTransportLimits } from './samo/samo-transport.js';
import { markHandled, SupplierErrorLog, wasHandled } from './supplier-error-log.js';
import { SupplierError } from './supplier-error.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

/**
 * The limits of a supplier's requests from the «Поиск» settings, as the transport takes them; each
 * request asks for them anew (SettingsService keeps them for 30 s), so a change applies without a
 * restart. One set for every supplier: they differ only once part 7 measures them.
 */
export async function supplierLimits(
  settings: Pick<SettingsService, 'get'>,
): Promise<SamoTransportLimits> {
  const [
    timeoutSeconds,
    concurrency,
    maxMebibytes,
    hedgeSeconds,
    stallSeconds,
    stallRetries,
    warmup,
  ] = await Promise.all([
    settings.get('search.supplierTimeoutSeconds'),
    settings.get('search.supplierConcurrency'),
    settings.get('search.supplierMaxResponseMebibytes'),
    settings.get('search.supplierHedgeSeconds'),
    settings.get('search.supplierStallSeconds'),
    settings.get('search.supplierStallRetries'),
    settings.get('search.supplierWarmup'),
  ]);
  return {
    timeoutMs: timeoutSeconds * 1_000,
    maxConcurrency: concurrency,
    maxResponseBytes: maxMebibytes * MEBIBYTE,
    hedgeMs: hedgeSeconds * 1_000,
    stallMs: stallSeconds * 1_000,
    stallRetries,
    warmup,
  };
}

/** A supplier as the rest of the application sees it. */
export interface SupplierState {
  id: string;
  code: string;
  name: string;
  adapter: SupplierAdapter;
  /** `N` of its `SUPPLIER_<N>_*` variables. */
  envIndex: number;
  /** Switched on by an administrator (the `enabled` column). */
  enabled: boolean;
  /** Its address and token are in the environment, so requests can be made. */
  configured: boolean;
}

/** A supplier that can be searched now, with its adapter. */
export interface SearchableSupplier {
  supplier: SupplierState;
  adapter: TravelSupplier;
}

/**
 * The suppliers of the database paired with their credentials from the environment. Rows are read
 * on every call (an administrator can switch a supplier off at any time); an adapter is made once
 * per supplier and process and kept, so its limit on requests at a time holds for the whole
 * process, and it takes its limits from the settings on every request (supplierLimits). Every
 * failed request goes to the supplier error log (SupplierErrorLog, the «Ошибки» section). The
 * address and the token go nowhere but into the adapter.
 */
@Injectable()
export class SuppliersService implements OnApplicationShutdown {
  readonly #adapters = new Map<string, TravelSupplier>();

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(SUPPLIER_CLIENT_LOG_CONTEXT) private readonly clientLogger: PinoLogger,
    private readonly settings: SettingsService,
    private readonly errorLog: SupplierErrorLog,
  ) {}

  /**
   * The connections the adapters keep open to their suppliers are closed when the application
   * stops (stage 10, part 44: SamoTransport's own connections, open between searches).
   */
  async onApplicationShutdown(): Promise<void> {
    const adapters = [...this.#adapters.values()];
    this.#adapters.clear();
    await Promise.all(
      adapters.map((adapter) =>
        adapter.close === undefined ? Promise.resolve() : adapter.close().catch(() => undefined),
      ),
    );
  }

  /** Every supplier, in the order of their environment numbers. A handful of rows: not paged. */
  async list(): Promise<SupplierState[]> {
    const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.envIndex));
    return rows.map((row) => this.#state(row));
  }

  async findById(id: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    return row && this.#state(row);
  }

  async findByCode(code: string): Promise<SupplierState | undefined> {
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.code, code)).limit(1);
    return row && this.#state(row);
  }

  /**
   * The suppliers a search asks, in their order: switched on, configured, with an adapter that
   * searches. The search and the lists of its form (`GET /api/search/options`) both take them from
   * here, so the form never offers what the search would not ask.
   */
  async searchable(): Promise<SearchableSupplier[]> {
    const searchable: SearchableSupplier[] = [];
    for (const supplier of await this.list()) {
      if (!supplier.enabled) continue;
      const adapter = this.adapterFor(supplier);
      if (adapter?.capabilities.has('search')) searchable.push({ supplier, adapter });
    }
    return searchable;
  }

  /**
   * The adapter of a configured supplier; undefined when its variables are not set. Whether the
   * supplier is switched on is the caller's decision (`enabled`): a search leaves a switched-off
   * supplier out, an administrator may still check it.
   */
  adapterFor(supplier: SupplierState): TravelSupplier | undefined {
    const cached = this.#adapters.get(supplier.id);
    if (cached) return cached;
    const credentials = this.config.suppliers.get(supplier.envIndex);
    if (!credentials) return undefined;
    const adapter = this.#logged(supplier, this.#createAdapter(supplier, credentials));
    this.#adapters.set(supplier.id, adapter);
    return adapter;
  }

  #createAdapter(supplier: SupplierState, credentials: SupplierCredentials): TravelSupplier {
    switch (supplier.adapter) {
      case 'samo':
        return new SamoAdapter(
          new SamoTransport({
            supplierCode: supplier.code,
            credentials,
            logger: this.clientLogger,
            limits: () => supplierLimits(this.settings),
            onFailure: (failure) => {
              this.errorLog.record(supplier.id, failure);
            },
          }),
        );
    }
  }

  /**
   * The adapter as the application calls it: a failure the adapter raises itself after the
   * transport's call succeeded — an answer whose rows it cannot read (`unknown`) — goes to the error
   * log too. The transport's own failures are there already (`wasHandled`); `bad_request` the
   * adapter raises refuses our own input before any request and is not the supplier's failure.
   */
  #logged(supplier: SupplierState, adapter: TravelSupplier): TravelSupplier {
    const errorLog = this.errorLog;
    return new Proxy(adapter, {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (typeof value !== 'function') return value;
        const method = value as (...args: unknown[]) => unknown;
        return (...args: unknown[]): unknown => {
          const started = performance.now();
          const result = method.apply(target, args);
          if (!(result instanceof Promise)) return result;
          return result.catch((error: unknown) => {
            if (error instanceof SupplierError && error.code === 'unknown' && !wasHandled(error)) {
              markHandled(error);
              errorLog.record(supplier.id, {
                action: error.action,
                code: error.code,
                samoCode: error.samoCode,
                httpStatus: error.httpStatus,
                detail: error.detail,
                durationMs: performance.now() - started,
                occurredAt: new Date(),
              });
            }
            throw error;
          });
        };
      },
    });
  }

  #state(row: Supplier): SupplierState {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      adapter: row.adapter,
      envIndex: row.envIndex,
      enabled: row.enabled,
      configured: this.config.suppliers.has(row.envIndex),
    };
  }
}
