import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { createDb, createPool, type Db } from './client.js';

export const DATABASE_POOL = Symbol('DATABASE_POOL');
export const DATABASE = Symbol('DATABASE');

/** `constructor(@InjectDb() private readonly db: Db) {}` */
export const InjectDb = (): PropertyDecorator & ParameterDecorator => Inject(DATABASE);

/**
 * Releases the pool in `onApplicationShutdown`, after the HTTP server has drained: requests in
 * flight keep their connections until they are answered.
 */
@Injectable()
export class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(DatabaseLifecycle.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    // A second shutdown signal or a repeated close must not fail on a pool that is already ending.
    if (this.pool.ending) return;
    await this.pool.end();
    this.logger.info('database pool closed');
  }
}

/**
 * One connection pool and one typed Drizzle instance per process, shared by every module.
 * The pool connects lazily: a process starts even while the database is down, and reports it
 * through the readiness check and the first failing query.
 */
@Global()
@Module({})
export class DatabaseModule {
  static forRoot(applicationName: string): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: DATABASE_POOL,
          inject: [APP_CONFIG, PinoLogger],
          useFactory: (config: AppConfig, logger: PinoLogger) => {
            logger.setContext(DatabaseModule.name);
            logger.debug({ max: config.DATABASE_POOL_MAX }, 'database pool created');
            // The root logger, on purpose: an idle connection fails outside any request, while a
            // request-bound logger would tag the line with whatever request opened the connection.
            const idle = PinoLogger.root.child({ context: DatabaseModule.name });
            return createPool(config, applicationName, (error) => {
              idle.warn({ err: error }, 'idle database connection failed');
            });
          },
        },
        {
          provide: DATABASE,
          inject: [DATABASE_POOL],
          useFactory: (pool: pg.Pool): Db => createDb(pool),
        },
        DatabaseLifecycle,
      ],
      exports: [DATABASE_POOL, DATABASE],
    };
  }
}
