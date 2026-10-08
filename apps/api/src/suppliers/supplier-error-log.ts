import { LOGGED_SUPPLIER_ERROR_CODES, type LoggedSupplierErrorCode } from '@amin/contracts';
import { Inject, Injectable, type OnApplicationShutdown, Optional } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { SupplierErrorCode } from './supplier-error.js';
import { type SupplierErrorRecord, SupplierErrorStore } from './supplier-error-store.js';

/** A failed request as a supplier's client reports it: the facts of its SupplierError. */
export interface SupplierFailure {
  /** The supplier's method. */
  action: string;
  code: SupplierErrorCode;
  samoCode: number | undefined;
  httpStatus: number | undefined;
  /** Already without the token (`sanitizeDetail`). */
  detail: string | undefined;
  durationMs: number;
  occurredAt: Date;
}

/** What a client calls on every failed request; it returns at once and never throws. */
export type SupplierFailureListener = (failure: SupplierFailure) => void;

/**
 * The SupplierErrors whose fate the log has had a say in: told to it by the transport, or left out
 * on purpose (a request that never left the process). `SuppliersService` records a failure the
 * adapter raises itself only when it is not here, so nothing is recorded twice.
 */
const handled = new WeakSet<object>();

export function markHandled(error: object): void {
  handled.add(error);
}

export function wasHandled(error: object): boolean {
  return handled.has(error);
}

/**
 * Control characters out of a text that goes into JSON for the database: `\u0000` is refused by
 * `jsonb` and would fail the whole batch. So would a lone surrogate (an emoji cut in half by the
 * length cap), which `toWellFormed` turns into U+FFFD.
 */
function printable(text: string): string {
  return [...text]
    .map((character) => (character < ' ' || character === '\u007f' ? ' ' : character))
    .join('')
    .toWellFormed();
}

export interface SupplierErrorLogLimits {
  /** How long a failure waits for others before the batch is written. */
  flushMs: number;
  /** Rows per statement; a full batch is written at once. */
  batch: number;
  /** Failures kept while the database is slow or down; the ones beyond are not recorded. */
  maxPending: number;
  /** At most one warning about unrecorded failures this often. */
  warnEveryMs: number;
  /** How long the shutdown waits for the last batch. */
  shutdownMs: number;
}

/**
 * Starting values: a failure reaches the list within a second; a supplier that fails every request
 * (IP not allowed yet) at a few requests per second fills a batch at most every minute. A database
 * that does not answer holds at most two thousand rows, about a megabyte.
 */
export const SUPPLIER_ERROR_LOG_LIMITS: Readonly<SupplierErrorLogLimits> = Object.freeze({
  flushMs: 1_000,
  batch: 200,
  maxPending: 2_000,
  warnEveryMs: 60_000,
  shutdownMs: 5_000,
});

/** Overrides SUPPLIER_ERROR_LOG_LIMITS (tests). */
export const SUPPLIER_ERROR_LOG_OPTIONS = Symbol('SUPPLIER_ERROR_LOG_OPTIONS');

/** Where the log warns; PinoLogger fits it. */
export interface SupplierErrorLogLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

const LOGGED = new Set<string>(LOGGED_SUPPLIER_ERROR_CODES);

const isLogged = (code: SupplierErrorCode): code is LoggedSupplierErrorCode => LOGGED.has(code);

/** Whether a number fits the `integer` column. */
function fitsInt32(value: number | undefined): value is number {
  return value !== undefined && Number.isInteger(value) && value >= -(2 ** 31) && value < 2 ** 31;
}

/**
 * Records every failed request to a supplier in `supplier_errors`, for the «Ошибки» section,
 * without ever slowing or failing the request: `record` only puts the failure in memory and
 * returns; the rows are written in batches, one statement at a time, at most a second later (or at
 * once when a batch is full). `no_results` is not a failure and is not recorded.
 *
 * When the database is slow or down, failures wait up to `maxPending`; a batch the database refuses
 * is dropped, not retried (the next one is tried a second later), and what was not recorded is
 * counted and reported in one warning a minute at most — the requests themselves go on as before,
 * and their own log line (`supplier request failed`) still has every failure. The last batch is
 * written when the process stops (`onApplicationShutdown`: the HTTP server has drained, and the
 * database pool, a global module's, closes after this non-global one). A failure after that — in
 * the worker, a job finishing its last requests while the queue stops, up to 15 s — is not
 * recorded but counted in the warning; its log line remains.
 */
@Injectable()
export class SupplierErrorLog implements OnApplicationShutdown {
  readonly #limits: SupplierErrorLogLimits;
  #pending: SupplierErrorRecord[] = [];
  #timer: NodeJS.Timeout | undefined;
  #flushing: Promise<void> | undefined;
  #closed = false;
  /** Failures not recorded since the last warning. */
  #lost = 0;
  #lastWarningAt = Number.NEGATIVE_INFINITY;
  /** When the database last refused a batch; a full batch waits `flushMs` after it. */
  #failedAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly store: SupplierErrorStore,
    @InjectPinoLogger(SupplierErrorLog.name) private readonly logger: SupplierErrorLogLogger,
    @Optional() @Inject(SUPPLIER_ERROR_LOG_OPTIONS) limits?: Partial<SupplierErrorLogLimits>,
  ) {
    this.#limits = { ...SUPPLIER_ERROR_LOG_LIMITS, ...limits };
  }

  /** A failure of the supplier `supplierId`; returns at once, never throws. */
  record(supplierId: string, failure: SupplierFailure): void {
    if (!isLogged(failure.code)) return;
    if (this.#closed) {
      // In the worker a job may finish its last requests while the queue stops, after the log
      // closed: counted and told, not written.
      this.#lost += 1;
      this.#warn(undefined);
      return;
    }
    if (this.#pending.length >= this.#limits.maxPending) {
      this.#lost += 1;
      this.#warn(undefined);
      return;
    }
    this.#pending.push({
      supplierId,
      action: printable(failure.action),
      code: failure.code,
      // The column is an int32: a code outside it is stored as null, not allowed to fail the batch.
      samoCode: fitsInt32(failure.samoCode) ? failure.samoCode : null,
      httpStatus: failure.httpStatus ?? null,
      detail: failure.detail === undefined ? null : printable(failure.detail),
      durationMs: Math.max(0, Math.round(failure.durationMs)),
      occurredAt: failure.occurredAt,
    });
    const backingOff = performance.now() - this.#failedAt < this.#limits.flushMs;
    if (this.#pending.length >= this.#limits.batch && !backingOff) {
      this.#cancelTimer();
      this.#start();
    } else {
      this.#schedule();
    }
  }

  /** Writes what is pending now; resolves when it is written or dropped. Never rejects. */
  flush(): Promise<void> {
    this.#flushing ??= this.#drain().finally(() => {
      this.#flushing = undefined;
      if (this.#pending.length > 0) this.#schedule();
    });
    return this.#flushing;
  }

  async onApplicationShutdown(): Promise<void> {
    this.#closed = true;
    this.#cancelTimer();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, this.#limits.shutdownMs);
    });
    // The last rows wait for the database a few seconds at most: shutdown must not hang on it.
    await Promise.race([this.flush(), late]);
    clearTimeout(timer);
    // Left over when the time ran out or the database refused a batch: nothing writes them now.
    this.#lost += this.#pending.splice(0).length;
    // Whatever was lost since the last warning is told once more, whatever the interval.
    if (this.#lost > 0) {
      this.#lastWarningAt = Number.NEGATIVE_INFINITY;
      this.#warn(undefined);
    }
  }

  /** Fire and forget: whatever goes wrong inside the flush is not an unhandled rejection. */
  #start(): void {
    this.flush().catch(() => undefined);
  }

  async #drain(): Promise<void> {
    while (this.#pending.length > 0) {
      const batch = this.#pending.splice(0, this.#limits.batch);
      try {
        await this.store.insert(batch);
        this.#failedAt = Number.NEGATIVE_INFINITY;
      } catch (error) {
        this.#failedAt = performance.now();
        this.#lost += batch.length;
        this.#warn(error);
        // The database is likely down: the rest waits for the next try a `flushMs` later.
        return;
      }
    }
  }

  #schedule(): void {
    if (this.#timer !== undefined || this.#flushing !== undefined || this.#closed) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#start();
    }, this.#limits.flushMs);
    // A pending batch alone does not keep the process alive; shutdown writes it.
    this.#timer.unref();
  }

  #cancelTimer(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #warn(error: unknown): void {
    const now = performance.now();
    if (now - this.#lastWarningAt < this.#limits.warnEveryMs) return;
    this.#lastWarningAt = now;
    const lost = this.#lost;
    this.#lost = 0;
    try {
      this.logger.warn(
        { lost, ...(error === undefined ? {} : { err: error }) },
        'supplier failures not recorded',
      );
    } catch {
      // A logger that throws must not fail a request or a flush.
    }
  }
}
