import type { ReadinessResponse } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { DATABASE_POOL } from '../db/database.module.js';

/** A probe must answer fast: a database that takes longer than this is reported as unavailable. */
export const READINESS_QUERY_TIMEOUT_MS = 2_000;

// pg honours `query_timeout` on a single query (client.js) but its types list it only per client.
const PROBE: pg.QueryConfig & { query_timeout: number } = {
  text: 'SELECT 1',
  query_timeout: READINESS_QUERY_TIMEOUT_MS,
};

/**
 * Answers the readiness probe. The state is remembered so that an outage produces one log line
 * when it begins and one when it ends, not one per probe.
 */
@Injectable()
export class ReadinessService {
  private databaseAvailable: boolean | undefined;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ReadinessService.name) private readonly logger: PinoLogger,
  ) {}

  async check(): Promise<ReadinessResponse> {
    const database = await this.checkDatabase();
    return { status: database, database };
  }

  private async checkDatabase(): Promise<ReadinessResponse['database']> {
    try {
      await this.pool.query(PROBE);
      if (this.databaseAvailable === false) this.logger.info('database available again');
      this.databaseAvailable = true;
      return 'ok';
    } catch (error) {
      if (this.databaseAvailable !== false) {
        this.logger.warn({ err: error }, 'database unavailable');
      }
      this.databaseAvailable = false;
      return 'unavailable';
    }
  }
}
