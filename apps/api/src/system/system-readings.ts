import { readFile, stat, statfs } from 'node:fs/promises';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { bishkekDayStart } from '../ai/ai-run-log.js';
import { spentSince } from '../ai/daily-spend.js';
import { LostMessages } from '../channels/whatsapp/lost-messages.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  channelWatch,
  kgsRates,
  mediaRuns,
  messages,
  settingsHistory,
  supplierErrors,
  suppliers,
  whatsappAccounts,
  whatsappSession,
} from '../db/schema.js';
import type { AccountId } from '../db/schema.js';
import { sessionOf } from '../channels/whatsapp/waha-names.js';
import { PGBOSS_SCHEMA } from '../queue/pgboss-sql.js';
import {
  AI_REPLY_QUEUE,
  DEAD_LETTER_QUEUE,
  DEAL_SWEEP_QUEUE,
  MEDIA_DESCRIBE_QUEUE,
  MEDIA_FETCH_QUEUE,
  MEDIA_TRANSCRIBE_QUEUE,
  MESSAGE_SEND_QUEUE,
  WEBHOOK_PROCESS_QUEUE,
} from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';
import { parseBackupStatus } from './backup-status.js';
import {
  type BackupReading,
  type BudgetReading,
  type ChannelReading,
  type DiskReading,
  type KgsRateReading,
  MODEL_RATE_LIMITED_WINDOW_MS,
  type OpenAiReading,
  type PublicReading,
  type QueueReading,
  type Readings,
  type SuppliersReading,
} from './system-rules.js';
import { SYSTEM_WATCH_OPTIONS, type SystemWatchOptions } from './system-watch-options.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The queues on the way of a message, a reply and a file: a job waiting there is felt at once. */
export const WATCHED_QUEUES = [
  WEBHOOK_PROCESS_QUEUE,
  AI_REPLY_QUEUE,
  MESSAGE_SEND_QUEUE,
  MEDIA_FETCH_QUEUE,
  MEDIA_TRANSCRIBE_QUEUE,
  MEDIA_DESCRIBE_QUEUE,
  DEAL_SWEEP_QUEUE,
] as const;
/** A job of WATCHED_QUEUES ready for longer than this is stuck. */
export const QUEUE_STUCK_AFTER_MS = 5 * MINUTE;
/** The failed passes of the AI's turns are counted over this window. */
export const AI_FAILING_WINDOW_MS = 15 * MINUTE;
/** A supplier's catalog not synced for this long is stale (the sync runs every night). */
export const CATALOG_STALE_MS = 48 * HOUR;
/** The lost messages are counted this often: their count reads the stored events of the chats. */
export const LOST_MESSAGES_EVERY_MS = 10 * MINUTE;
/** The panel from outside answers within this, or it is down. */
export const PUBLIC_TIMEOUT_MS = 10_000;
/** The status of the backups is a few hundred bytes; a larger file is not read. */
export const BACKUP_STATUS_MAX_BYTES = 64 * 1024;
/**
 * The codes of a failed handshake or a bad certificate (node's TLS, OpenSSL's): `public_down` says
 * `tls`. `EPROTO` whole — not a socket's EPROTONOSUPPORT or EPROTOTYPE.
 */
export const TLS_FAILURE =
  /^(?:CERT_|ERR_TLS_|ERR_SSL_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_|EPROTO$)/;

/** pg-boss's job table (migration 0003); the schema name is a constant of ours. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);
/** A time of the database as milliseconds since 1970 (a number), or null. */
const epochMs = (value: SQL) => sql`floor(extract(epoch from ${value}) * 1000)::float8`;
const dateOf = (ms: number | null): Date | null => (ms === null ? null : new Date(ms));

/** What `LostMessages` gives the watch: the count of the listed chats within the day. */
type LostCount = Pick<LostMessages, 'countListed'>;

/**
 * What `system.watch` reads once a minute (stage 6, part 2): one reading per group of rules, each
 * a count by an index over a window of time — never a whole table; the lost messages once in 10
 * minutes. A group that fails is one line of the log (its name and the error's) and is left out:
 * its alerts stay as they are. Nothing of a customer is read but counts and the codes of the
 * suppliers and queues.
 */
@Injectable()
export class SystemReadings {
  #lost: { at: number; count: number } | undefined;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(SYSTEM_WATCH_OPTIONS) private readonly options: SystemWatchOptions,
    @InjectPinoLogger(SystemReadings.name) private readonly logger: PinoLogger,
    @Optional() @Inject(LostMessages) private readonly lost?: LostCount,
  ) {}

  async read(now: Date): Promise<Readings> {
    const [
      channel,
      secondChannel,
      openai,
      budget,
      supplierState,
      queue,
      lostMessages,
      disk,
      backup,
      reached,
      rates,
    ] = await Promise.all([
      this.#group('channel', () => this.#channel(1)),
      // The second number, once added in «Каналы» (stage 10, part 54).
      this.#group('channel', () => this.#secondChannel()),
      this.#group('openai', () => this.#openai(now)),
      this.#group('budget', () => this.#budget(now)),
      this.#group('suppliers', () => this.#suppliers(now)),
      this.#group('queue', () => this.#queue(now)),
      this.#group('lost', () => this.#lostMessages(now)),
      this.#group('disk', () => this.#disk()),
      this.#group('backup', () => this.#backup()),
      this.#group('public', () => this.#public()),
      this.#group('kgsRates', () => this.#kgsRates()),
    ]);
    return {
      channel,
      ...(secondChannel === undefined || secondChannel === 'none' ? {} : { secondChannel }),
      openai,
      budget,
      suppliers: supplierState,
      queue,
      lostMessages,
      disk,
      backup,
      public: reached,
      kgsRates: rates,
    };
  }

  /** The som rates the worker recorded (stage 10, part 59); null while they are set by hand. */
  async #kgsRates(): Promise<KgsRateReading[] | null> {
    if ((await this.settings.get('business.kgsRatesFromKompas')) !== true) return null;
    const rows = await this.db.select().from(kgsRates);
    return rows.map((row) => ({
      fetchedAt: row.fetchedAt,
      refused:
        row.refusedAt === null || row.refusedRate === null || row.refusedKept === null
          ? null
          : { rate: row.refusedRate, kept: row.refusedKept, at: row.refusedAt },
    }));
  }

  /** One group: its reading, or undefined when it failed (a line of the log, no data). */
  async #group<T>(group: string, read: () => Promise<T>): Promise<T | undefined> {
    try {
      return await read();
    } catch (error) {
      this.logger.warn({ group, reason: describeError(error) }, 'system watch could not read');
      return undefined;
    }
  }

  /** The second number's watch, or `none` while it is not added. */
  async #secondChannel(): Promise<ChannelReading | null | 'none'> {
    if (!this.options.whatsapp) return 'none';
    const [added] = await this.db
      .select({ at: whatsappAccounts.addedAt })
      .from(whatsappAccounts)
      .where(eq(whatsappAccounts.id, 2));
    return added?.at == null ? 'none' : this.#channel(2);
  }

  async #channel(account: AccountId): Promise<ChannelReading | null> {
    if (!this.options.whatsapp) return null;
    const [row] = await withoutCustomerData('read the watch of the channel', () =>
      this.db
        .select({
          session: channelWatch.session,
          sessionSince: channelWatch.sessionSince,
          checkedAt: channelWatch.checkedAt,
          restriction: channelWatch.restriction,
          restrictedUntil: channelWatch.restrictedUntil,
          // The watchdog forgets the session the moment the number is unlinked (forgetBefore):
          // the stored messages of WhatsApp say a number was linked here (by the index
          // messages_channel_account_external_id_key).
          connected: sql<boolean>`exists (select 1 from ${whatsappSession} where ${whatsappSession.name} = ${sessionOf(account)})
            or exists (select 1 from ${messages} where ${messages.channel} = 'whatsapp' and ${messages.account} = ${account})`,
        })
        .from(channelWatch)
        .where(and(eq(channelWatch.channel, 'whatsapp'), eq(channelWatch.account, account))),
    );
    return row ?? null;
  }

  async #openai(now: Date): Promise<OpenAiReading> {
    const day = new Date(now.getTime() - DAY).toISOString();
    const window = new Date(now.getTime() - AI_FAILING_WINDOW_MS).toISOString();
    const recent = new Date(now.getTime() - MODEL_RATE_LIMITED_WINDOW_MS).toISOString();
    // The passes of the turns the model's limit stopped since `from` and since the last pass that
    // went through (stage 9, part 3).
    const rateLimited = (from: string) =>
      sql`(select count(*)::int from ${aiRuns} as limited
        where limited.created_at > ${from}::timestamptz and limited.status = 'interrupted'
          and limited.error = 'model_rate_limited' and limited.conversation_id is not null
          and limited.created_at > coalesce((select max(ok.created_at) from ${aiRuns} as ok
            where ok.created_at > ${day}::timestamptz and ok.cost_usd > 0
              and coalesce(ok.error, '') not in ('model_quota_exceeded', 'model_unauthorized', 'model_rate_limited')),
            '-infinity'::timestamptz))`;
    const last = (aiRunsWhere: SQL, mediaRunsWhere: SQL) =>
      sql`(select ${epochMs(sql`max(at)`)} from (
        select ${aiRuns.createdAt} as at from ${aiRuns}
          where ${aiRuns.createdAt} > ${day}::timestamptz and ${aiRunsWhere}
        union all
        select ${mediaRuns.createdAt} as at from ${mediaRuns}
          where ${mediaRuns.createdAt} > ${day}::timestamptz and ${mediaRunsWhere}
      ) as calls)`;
    const { rows } = await withoutCustomerData('read the calls of the model', () =>
      this.db.execute<{
        last_quota: number | null;
        last_key: number | null;
        last_ok: number | null;
        failed_runs: number;
        rate_limited: number;
        rate_limited_recent: number;
      }>(sql`select
        ${last(
          sql`${aiRuns.error} = 'model_quota_exceeded'`,
          sql`${mediaRuns.error} in ('stt_quota_exceeded', 'describe_quota_exceeded')`,
        )} as last_quota,
        ${last(
          sql`${aiRuns.error} = 'model_unauthorized'`,
          sql`${mediaRuns.error} in ('stt_unauthorized', 'describe_unauthorized')`,
        )} as last_key,
        ${last(
          sql`${aiRuns.costUsd} > 0
            and coalesce(${aiRuns.error}, '') not in ('model_quota_exceeded', 'model_unauthorized')`,
          sql`${mediaRuns.status} = 'done'`,
        )} as last_ok,
        (select count(*)::int from ${aiRuns}
          where ${aiRuns.createdAt} > ${window}::timestamptz and ${aiRuns.status} = 'failed'
            and ${aiRuns.conversationId} is not null
            and coalesce(${aiRuns.error}, '') not in ('model_quota_exceeded', 'model_unauthorized')
        ) as failed_runs,
        ${rateLimited(day)} as rate_limited,
        ${rateLimited(recent)} as rate_limited_recent`),
    );
    const row = rows[0];
    return {
      lastQuotaAt: dateOf(row?.last_quota ?? null),
      lastKeyAt: dateOf(row?.last_key ?? null),
      lastOkAt: dateOf(row?.last_ok ?? null),
      failedRuns: row?.failed_runs ?? 0,
      rateLimited: row?.rate_limited ?? 0,
      rateLimitedRecent: row?.rate_limited_recent ?? 0,
    };
  }

  async #budget(now: Date): Promise<BudgetReading> {
    const spentUsd = await withoutCustomerData('read the spending of the day', () =>
      spentSince(this.db, bishkekDayStart(now)),
    );
    return { spentUsd, budgetUsd: await this.settings.get('ai.dailyBudgetUsd') };
  }

  async #suppliers(now: Date): Promise<SuppliersReading> {
    const hour = new Date(now.getTime() - HOUR).toISOString();
    const stale = new Date(now.getTime() - CATALOG_STALE_MS).toISOString();
    const configured = [...this.options.suppliers];
    // Stage 10, part 108: while the nightly syncs at the suppliers are off no catalog is synced at
    // night, and none is called stale (`catalog_stale`).
    const nightly = await this.settings.get('suppliers.nightlySync');
    // Stage 10, part 110: switched (back) on, a catalog is stale 48 hours after the switch at the
    // earliest — the night comes first. The last change of the setting in its history (an
    // administrator's switch or reset, migration 0134); none — never changed, no switch to wait
    // for (greatest skips a null).
    const switchedOn = sql`(select max(${settingsHistory.createdAt}) from ${settingsHistory}
      where ${settingsHistory.key} = 'suppliers.nightlySync')`;
    const watched =
      configured.length === 0 || !nightly
        ? sql`false`
        : sql`${suppliers.enabled} and ${suppliers.envIndex} in ${configured}
            and greatest(coalesce(${suppliers.lastSyncAt}, ${suppliers.createdAt}), ${switchedOn})
              < ${stale}::timestamptz`;
    const auth = sql`${supplierErrors.code} = 'auth' and ${supplierErrors.occurredAt} > ${hour}::timestamptz`;
    const { rows } = await withoutCustomerData('read the state of the suppliers', () =>
      this.db.execute<{
        auth_errors: number;
        auth_supplier: string | null;
        stale_catalogs: number;
        stale_supplier: string | null;
      }>(sql`select
        (select count(*)::int from ${supplierErrors} where ${auth}) as auth_errors,
        (select ${suppliers.code} from ${supplierErrors}
          join ${suppliers} on ${suppliers.id} = ${supplierErrors.supplierId}
          where ${auth} order by ${supplierErrors.occurredAt} desc limit 1) as auth_supplier,
        (select count(*)::int from ${suppliers} where ${watched}) as stale_catalogs,
        (select ${suppliers.code} from ${suppliers} where ${watched}
          order by ${suppliers.code} limit 1) as stale_supplier`),
    );
    const row = rows[0];
    return {
      authErrors: row?.auth_errors ?? 0,
      authSupplier: row?.auth_supplier ?? null,
      staleCatalogs: row?.stale_catalogs ?? 0,
      staleSupplier: row?.stale_supplier ?? null,
    };
  }

  async #queue(now: Date): Promise<QueueReading> {
    const stuck = new Date(now.getTime() - QUEUE_STUCK_AFTER_MS).toISOString();
    const hour = new Date(now.getTime() - HOUR).toISOString();
    // Ready and waiting — `state < 'active' and not blocked`, the condition of pg-boss's own index
    // of the jobs to fetch (job_i11), so the count reads the waiting jobs only.
    const waiting = sql`name in ${[...WATCHED_QUEUES]} and state < 'active' and not blocked
      and start_after < ${stuck}::timestamptz`;
    const { rows } = await withoutCustomerData('read the state of the queue', () =>
      this.db.execute<{
        stuck_jobs: number;
        stuck_queue: string | null;
        dead_letters: number;
        failed_deliveries: number;
      }>(sql`select
        (select count(*)::int from ${JOB_TABLE} where ${waiting}) as stuck_jobs,
        (select name from ${JOB_TABLE} where ${waiting} order by start_after limit 1) as stuck_queue,
        (select count(*)::int from ${JOB_TABLE}
          where name = ${DEAD_LETTER_QUEUE} and state < 'active' and not blocked
            and created_on > ${hour}::timestamptz) as dead_letters,
        (select count(*)::int from ${messages}
          where ${messages.direction} = 'out' and ${messages.status} = 'failed'
            and ${messages.occurredAt} > ${hour}::timestamptz) as failed_deliveries`),
    );
    const row = rows[0];
    return {
      stuckJobs: row?.stuck_jobs ?? 0,
      stuckQueue: row?.stuck_queue ?? null,
      deadLetters: row?.dead_letters ?? 0,
      failedDeliveries: row?.failed_deliveries ?? 0,
    };
  }

  async #lostMessages(now: Date): Promise<number | null> {
    if (!this.options.whatsapp || this.lost === undefined) return null;
    if (this.#lost !== undefined && now.getTime() - this.#lost.at < LOST_MESSAGES_EVERY_MS) {
      return this.#lost.count;
    }
    const count = await this.lost.countListed(now);
    this.#lost = { at: now.getTime(), count };
    return count;
  }

  async #disk(): Promise<DiskReading | null> {
    const dir = this.options.mediaDir;
    if (dir === undefined) return null;
    const disk = await (this.options.statfs ?? statfs)(dir);
    return { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize };
  }

  async #backup(): Promise<BackupReading | null> {
    const file = this.options.backupStatusFile;
    if (file === undefined) return null;
    try {
      if ((await stat(file)).size > BACKUP_STATUS_MAX_BYTES) return 'unreadable';
      return parseBackupStatus(await readFile(file, 'utf8'));
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable';
    }
  }

  async #public(): Promise<PublicReading | null> {
    const url = this.options.publicUrl;
    if (url === undefined) return null;
    try {
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': 'amin-system-watch' },
        signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.status === 200
        ? { ok: true, code: null }
        : { ok: false, code: `http_${response.status}` };
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        return { ok: false, code: 'timeout' };
      }
      // A failed handshake or a bad certificate is not silence: look at Caddy and its certificate.
      const cause = (error as { cause?: { code?: unknown } }).cause?.code;
      const tls = typeof cause === 'string' && TLS_FAILURE.test(cause);
      return { ok: false, code: tls ? 'tls' : 'no_answer' };
    }
  }
}
