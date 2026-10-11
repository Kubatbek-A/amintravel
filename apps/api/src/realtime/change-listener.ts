import { type RealtimeEvent, RealtimeEventSchema } from '@amin/contracts';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { CHANGES_CHANNEL } from '../db/change-notifications.js';
import { CONNECTION_TIMEOUT_MS, KEEP_ALIVE_INITIAL_DELAY_MS } from '../db/client.js';

/** The first wait before connecting again after a failure; it doubles up to the longest. */
const RETRY_FIRST_MS = 1_000;
const RETRY_LONGEST_MS = 30_000;

/** What receives the changes: the WebSocket server. */
export type ChangeSink = (event: RealtimeEvent) => void;

/**
 * Listens to the changes the database announces (`LISTEN amin_changes`, migration 0018) on a
 * connection of its own, outside the pool: a listening session holds its connection for good.
 * Each announcement is checked (RealtimeEventSchema) and passed to the sinks. A connection lost —
 * the database restarted, the network failed — is opened again, sooner first, then every 30 s at
 * most; changes made meanwhile were not heard, so after every (re)connection the sinks get
 * `resync`: the panels read everything again. The web process starts and serves without it.
 */
@Injectable()
export class ChangeListener implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #sinks = new Set<ChangeSink>();
  #client: pg.Client | undefined;
  #retry: NodeJS.Timeout | undefined;
  #failures = 0;
  #stopped = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @InjectPinoLogger(ChangeListener.name) private readonly logger: PinoLogger,
  ) {}

  /** Adds a sink; the function returned removes it. */
  subscribe(sink: ChangeSink): () => void {
    this.#sinks.add(sink);
    return () => {
      this.#sinks.delete(sink);
    };
  }

  onApplicationBootstrap(): void {
    // Not awaited: the web process serves while the database is away.
    void this.#connect();
  }

  async onApplicationShutdown(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#retry);
    const client = this.#client;
    this.#client = undefined;
    await client?.end().catch(() => undefined);
  }

  async #connect(): Promise<void> {
    if (this.#stopped) return;
    const client = new pg.Client({
      connectionString: this.config.DATABASE_URL,
      application_name: 'amin-web-listen',
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
    });
    client.on('error', (error) => this.#lost(client, error));
    client.on('end', () => this.#lost(client));
    client.on('notification', (notification) => {
      if (notification.channel === CHANGES_CHANNEL) this.#deliver(notification.payload);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANGES_CHANNEL}`);
    } catch (error) {
      client.removeAllListeners();
      client.on('error', () => undefined);
      await client.end().catch(() => undefined);
      this.logger.warn({ err: error }, 'change listener could not connect; it tries again');
      this.#again();
      return;
    }
    if (this.#stopped) {
      client.removeAllListeners();
      await client.end().catch(() => undefined);
      return;
    }
    this.#client = client;
    this.#failures = 0;
    this.logger.debug('change listener connected');
    // Whatever changed while nobody listened was not heard: the panels read it all again.
    this.#emit({ type: 'resync' });
  }

  /** The connection in use failed or ended (not one being opened, not on shutdown). */
  #lost(client: pg.Client, error?: Error): void {
    if (this.#client !== client || this.#stopped) return;
    this.#client = undefined;
    client.removeAllListeners();
    client.on('error', () => undefined);
    void client.end().catch(() => undefined);
    this.logger.warn({ err: error }, 'change listener lost its connection; it connects again');
    this.#again();
  }

  #again(): void {
    if (this.#stopped) return;
    const wait = Math.min(RETRY_LONGEST_MS, RETRY_FIRST_MS * 2 ** this.#failures);
    this.#failures += 1;
    this.#retry = setTimeout(() => void this.#connect(), wait);
    // A process that is otherwise done does not stay up for the next attempt.
    this.#retry.unref();
  }

  #deliver(payload: string | undefined): void {
    let parsed: ReturnType<typeof RealtimeEventSchema.safeParse> | undefined;
    try {
      parsed = RealtimeEventSchema.safeParse(JSON.parse(payload ?? ''));
    } catch {
      parsed = undefined;
    }
    if (parsed?.success !== true) {
      // Nothing of the payload is logged: it is not ours to trust.
      this.logger.warn('change announcement of an unknown form ignored');
      return;
    }
    this.#emit(parsed.data);
  }

  #emit(event: RealtimeEvent): void {
    for (const sink of this.#sinks) {
      try {
        sink(event);
      } catch (error) {
        this.logger.warn({ err: error }, 'a change could not be passed on');
      }
    }
  }
}
