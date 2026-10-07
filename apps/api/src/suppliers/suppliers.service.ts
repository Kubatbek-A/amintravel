import { Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig, SupplierCredentials } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Supplier, type SupplierAdapter, suppliers } from '../db/schema.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import { SamoTransport } from './samo/samo-transport.js';
import type { TravelSupplier } from './travel-supplier.js';

/** Log context of the supplier clients' lines (one per request). */
export const SUPPLIER_CLIENT_LOG_CONTEXT = 'SupplierClient';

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

/**
 * The suppliers of the database paired with their credentials from the environment. Rows are read
 * on every call (an administrator can switch a supplier off at any time); an adapter is made once
 * per supplier and process and kept, so its limit on requests at a time holds for the whole
 * process. The address and the token go nowhere but into the adapter.
 */
@Injectable()
export class SuppliersService {
  readonly #adapters = new Map<string, TravelSupplier>();

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(SUPPLIER_CLIENT_LOG_CONTEXT) private readonly clientLogger: PinoLogger,
  ) {}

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
   * The adapter of a configured supplier; undefined when its variables are not set. Whether the
   * supplier is switched on is the caller's decision (`enabled`): a search leaves a switched-off
   * supplier out, an administrator may still check it.
   */
  adapterFor(supplier: SupplierState): TravelSupplier | undefined {
    const cached = this.#adapters.get(supplier.id);
    if (cached) return cached;
    const credentials = this.config.suppliers.get(supplier.envIndex);
    if (!credentials) return undefined;
    const adapter = this.#createAdapter(supplier, credentials);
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
          }),
        );
    }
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
