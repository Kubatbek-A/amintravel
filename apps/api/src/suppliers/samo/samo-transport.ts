import type { ReadableStreamReadResult } from 'node:stream/web';
import { SETTINGS } from '@amin/contracts';
import { fetch, type Response } from 'undici';
import type * as z from 'zod';
import type { SupplierCredentials } from '../../config/config.js';
import { ConcurrencyLimit } from '../concurrency-limit.js';
import { countConnection, countHedge, countStall, withoutTally } from '../request-tally.js';
import {
  revealsSecret,
  sanitizeDetail,
  SupplierError,
  type SupplierErrorCode,
} from '../supplier-error.js';
import { markHandled, type SupplierFailureListener } from '../supplier-error-log.js';
import {
  httpStatusKind,
  isSamoAuthText,
  networkErrorCode,
  networkErrorKind,
  readSamoError,
  samoAuthDetail,
  samoReportKind,
} from './samo-errors.js';
import { type ConnectionLease, SupplierConnections } from './samo-connections.js';

/** The limits of one call to a supplier. */
export interface SamoTransportLimits {
  /**
   * Time for the call, waiting for a free slot included. A call that had to wait and then ran out
   * of time fails with `timeout` marked `busy`: the supplier did not get the whole time.
   */
  timeoutMs: number;
  /** Requests to this supplier at a time, per process. */
  maxConcurrency: number;
  /** Longest answer read, in bytes; a longer one is cut off and fails. */
  maxResponseBytes: number;
  /**
   * A read whose answer has not begun this long is sent once more beside it (stage 10, part 40:
   * SamoTransport.#send); 0 — never.
   */
  hedgeMs: number;
  /**
   * A read whose headers came and whose body then sends nothing this long is cut and sent again
   * (stage 10, part 44: SamoTransport.#request); 0 — never.
   */
  stallMs: number;
  /** How many times a read whose body stopped is sent again, within `timeoutMs`. */
  stallRetries: number;
  /**
   * New connections of a supplier whose answers stop are warmed before a search needs them
   * (stage 10, part 44: SamoTransport.#scheduleWarm).
   */
  warmup: boolean;
}

/**
 * Methods never sent twice: they write at the supplier (SAMO's booking). Every other method the
 * code calls reads (`SearchTour_*`, `Hotels_*`, `Permissions_*`).
 */
const NEVER_REPEATED = /^Booking_/;

/** Bytes in a mebibyte, the unit of the answer-size setting. */
export const MEBIBYTE = 1024 * 1024;

/**
 * Starting values (stage 2 plan, sections 7–8): the defaults of the «Поиск» settings, taken from
 * the settings registry and put in the units of the transport. In the application SuppliersService
 * replaces them with the settings in force: a reference answer or a page of prices comes well
 * within the timeout; the default number of requests at a time is the conservative share of a
 * supplier whose limits are not published; a whole directory's hotels (`SearchTour_HOTELS`, no
 * paging) can run to megabytes, so the cap is generous and only stops a runaway answer.
 */
export const SAMO_TRANSPORT_DEFAULTS: Readonly<SamoTransportLimits> = Object.freeze({
  timeoutMs: SETTINGS['search.supplierTimeoutSeconds'].default * 1_000,
  maxConcurrency: SETTINGS['search.supplierConcurrency'].default,
  maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * MEBIBYTE,
  hedgeMs: SETTINGS['search.supplierHedgeSeconds'].default * 1_000,
  stallMs: SETTINGS['search.supplierStallSeconds'].default * 1_000,
  stallRetries: SETTINGS['search.supplierStallRetries'].default,
  warmup: SETTINGS['search.supplierWarmup'].default,
});

/** Where the transport writes its one line per request. PinoLogger fits it. */
export interface SupplierLogger {
  debug(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

export interface SamoTransportOptions {
  /** The supplier's code (`kompas`): it names the supplier in log lines. */
  supplierCode: string;
  credentials: SupplierCredentials;
  logger: SupplierLogger;
  /**
   * The limits, asked for at the start of every call, so a changed setting applies to the next
   * call without a new transport; SAMO_TRANSPORT_DEFAULTS when omitted. A caller whose signal
   * aborts stops waiting for them at once. A lower number of requests
   * at a time stops none that run, only what would start.
   */
  limits?: () => SamoTransportLimits | Promise<SamoTransportLimits>;
  /**
   * Told of every failed call that reached the supplier (not of a call its caller cancelled, nor of
   * one that failed before it was sent, nor of a `busy` timeout, spent in our own queue for a free
   * slot), after the log line and before the call rejects: the supplier error log
   * (SupplierErrorLog). It must return at once; whatever it throws is ignored, so it can never
   * change how the call ends.
   */
  onFailure?: SupplierFailureListener;
  /** The warm-up; tests make its window short. */
  warmup?: {
    /** How long after the last request the connections are warmed; WARM_ACTIVE_MS when omitted. */
    activeMs?: number;
    /** Quiet after the last request before warming; WARM_QUIET_MS when omitted. */
    quietMs?: number;
  };
}

/** Method parameters; values are sent as given, so dates and flags arrive already encoded. */
export type SamoParams = Readonly<Record<string, string | number>>;

export interface SamoCallOptions {
  /** Cancels the call; a cancelled call rejects with this signal's reason. */
  signal?: AbortSignal;
  /**
   * The least time for this call: a method known to answer slowly (a whole directory of hotels,
   * no paging) gets this much, or the transport's time when that is longer. The wait for a free
   * slot still counts.
   */
  minTimeoutMs?: number;
  /**
   * The HTTP method (stage 10, part 41: SAMO takes `Booking_Init` by POST, its parameters in the
   * address as any other's); none — GET.
   */
  method?: 'GET' | 'POST';
  /**
   * The parameters as a JSON body instead of the address (stage 10, part 60: SAMO takes
   * `Booking_SetFreight` by POST with a JSON body); its method is POST.
   */
  jsonBody?: boolean;
}

/**
 * A request of a call: its address (with the token: never logged), its method and its JSON body
 * (the parameters, when they go there).
 */
interface SamoRequest {
  url: string;
  method: 'GET' | 'POST';
  body?: string;
}

/** How a read whose body stops is cut and sent again; undefined — it is not. */
interface StallRule {
  /** Silence of the body, from its headers or its last bytes, that cuts it. */
  ms: number;
  /** Times it is sent again. */
  retries: number;
}

/** What the attempts of one call did, for its log line. */
interface CallStats {
  /** Attempts cut because their body stopped. */
  stalls: number;
  /** Sent once more because a kept connection closed under it. */
  reconnected: boolean;
  /** The connection of the last attempt: a new one or one kept from an earlier request. */
  connection?: 'new' | 'reused';
}

/** How the attempts of a call go on after a failure. */
interface AttemptRules {
  stall: StallRule | undefined;
  /** A read: it may be sent again over another connection. */
  repeatable: boolean;
  /** Its whole large answer makes it the request warm-ups repeat. */
  sample: boolean;
  stats: CallStats;
}

/** What one attempt got to. */
interface AttemptTrace {
  /** Its connection had answered an earlier request. */
  reused: boolean;
  /** Its connection's socket was open when it was given (kept, or opened by undici itself). */
  open: boolean;
  /** The headers of its answer came. */
  headers: boolean;
}

/**
 * The size of an answer after which a connection counts as warm (stage 10, part 44): the answers of
 * Crystal Bay stopped within the first 16–34 KB of a connection; one that has carried more, whole,
 * did not stop again.
 */
export const WARM_MIN_BYTES = 48 * 1024;

/**
 * Connections are warmed while the supplier was asked this recently (stage 10, part 44): a quiet
 * supplier is not sent warm-ups all night; the first search after a quiet hour has the repeat of a
 * stopped answer instead.
 */
export const WARM_ACTIVE_MS = 15 * 60_000;

/** Tries of one warm-up: a connection whose answer stops is closed and another one opened. */
const WARM_ATTEMPTS = 3;

/** Time of one try of a warm-up. */
const WARM_TIMEOUT_MS = 20_000;

/**
 * Quiet after the last request before a warm-up starts (stage 10, part 44): the requests of one
 * search follow each other sooner, so a warm-up never runs beside them; a request that comes
 * during a warm-up stops it (the connection it warmed was cold: nothing is lost).
 */
export const WARM_QUIET_MS = 2_000;

/** The request a warm-up repeats: the last read whose answer came whole and large. */
interface WarmSample {
  req: SamoRequest;
  action: string;
}

/**
 * Parameters a method parameter cannot be: the ones the transport sets itself, and `callback` and
 * `error`, which would turn the answer into JSONP (reference, section 1).
 */
const RESERVED_PARAMS = new Set([
  'samo_action',
  'version',
  'oauth_token',
  'type',
  'action',
  'callback',
  'error',
]);

/**
 * The shape of a method parameter name (`TOWNFROMINC`, `CHECKIN_BEG`). PHP turns `.` and spaces
 * in a name into `_`, so `oauth.token` would arrive as `oauth_token`: any other name is refused.
 */
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * One supplier's SAMO Online API: builds the request, enforces the time limit, the answer size and
 * the number of requests at a time, checks the value under the method's name against the caller's
 * schema, and turns every failure into a SupplierError. One log line per call tells how it ended.
 *
 * The request URL holds the token, so it is never logged and never put into an error; errors of
 * `fetch` are reduced to their code. Each supplier has its own connections (SupplierConnections,
 * stage 10, part 44), kept open between requests; `close` closes them.
 */
export class SamoTransport {
  readonly supplierCode: string;
  readonly #credentials: SupplierCredentials;
  readonly #logger: SupplierLogger;
  readonly #limits: () => SamoTransportLimits | Promise<SamoTransportLimits>;
  readonly #limit = new ConcurrencyLimit(SAMO_TRANSPORT_DEFAULTS.maxConcurrency);
  readonly #onFailure: SupplierFailureListener | undefined;
  #connections: SupplierConnections | undefined;
  #closed = false;
  // The warm-up (stage 10, part 44): whether an answer of this supplier ever stopped, what to warm
  // with, the limits of the last call, when it started, and the warm-up under way.
  readonly #warmActiveMs: number;
  readonly #warmQuietMs: number;
  #warmTimer: NodeJS.Timeout | undefined;
  #warmRunStop: AbortController | undefined;
  #warmSent = 0;
  #fragile = false;
  #sample: WarmSample | undefined;
  #lastLimits: SamoTransportLimits = SAMO_TRANSPORT_DEFAULTS;
  #lastCallAt = Number.NEGATIVE_INFINITY;
  #warmRun: Promise<void> | undefined;
  #warmGaveUp = false;
  readonly #warmStop = new AbortController();

  constructor(options: SamoTransportOptions) {
    this.supplierCode = options.supplierCode;
    this.#credentials = options.credentials;
    this.#logger = options.logger;
    this.#limits = options.limits ?? (() => SAMO_TRANSPORT_DEFAULTS);
    this.#onFailure = options.onFailure;
    this.#warmActiveMs = options.warmup?.activeMs ?? WARM_ACTIVE_MS;
    this.#warmQuietMs = options.warmup?.quietMs ?? WARM_QUIET_MS;
  }

  /**
   * Calls `action` and returns the value under its name as `schema` reads it. A value the schema
   * rejects is `unknown`, with the path of the first problem and without the value itself.
   */
  async call<S extends z.ZodType>(
    action: string,
    schema: S,
    params: SamoParams = {},
    options: SamoCallOptions = {},
  ): Promise<z.output<S>> {
    const started = performance.now();
    let timeoutMs: number | undefined;
    let deadline: AbortSignal | undefined;
    // Whether the call found every slot taken, and when it got one (undefined: never sent).
    let queuedAt: number | undefined;
    let sentAt: number | undefined;
    const stats: CallStats = { stalls: 0, reconnected: false };
    const fields = () => ({
      supplier: this.supplierCode,
      action,
      // Names only: values can be personal (tourists' ages) and are never logged.
      params: Object.keys(params),
      durationMs: Math.round(performance.now() - started),
      // Attempts cut because their answer stopped after its headers (stage 10, part 44).
      ...(stats.stalls === 0 ? {} : { stalls: stats.stalls }),
      // Sent once more because the kept connection closed under it (stage 10, part 44).
      ...(stats.reconnected ? { reconnected: true } : {}),
      // The connection of its last attempt: a new one, or one kept from an earlier request.
      ...(stats.connection === undefined ? {} : { connection: stats.connection }),
    });
    try {
      const limits = await untilAborted(Promise.resolve(this.#limits()), options.signal);
      timeoutMs = Math.max(options.minTimeoutMs ?? 0, limits.timeoutMs);
      // Started before the wait for a slot: waiting counts against the time limit.
      deadline = AbortSignal.timeout(timeoutMs);
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
      // Built (and its parameter names checked) before the wait: a bad name fails at once.
      const url = this.#url(action, params, options.jsonBody !== true);
      this.#limit.setMax(limits.maxConcurrency);
      this.#pool().setTarget(limits.maxConcurrency);
      this.#lastLimits = limits;
      this.#lastCallAt = performance.now();
      this.#warmGaveUp = false;
      this.#warmSent = 0;
      // A request now: no warm-up beside it (stage 10, part 44).
      clearTimeout(this.#warmTimer);
      this.#warmRunStop?.abort();
      // Nobody waits while a slot is free: the call waits exactly when every slot is taken now.
      if (this.#limit.active >= this.#limit.max) queuedAt = performance.now();
      // A read only, and not one known to be slow (stage 10, part 40).
      const hedgeMs =
        options.minTimeoutMs === undefined && !NEVER_REPEATED.test(action) ? limits.hedgeMs : 0;
      // Every read, the slow ones too (stage 10, part 44): a body that stops is not a slow one.
      const stall: StallRule | undefined =
        limits.stallMs > 0 && !NEVER_REPEATED.test(action)
          ? { ms: limits.stallMs, retries: limits.stallRetries }
          : undefined;
      const req: SamoRequest =
        options.jsonBody === true
          ? { url, method: 'POST', body: JSON.stringify(params) }
          : { url, method: options.method ?? 'GET' };
      const got = await this.#send(
        req,
        action,
        signal,
        limits.maxResponseBytes,
        hedgeMs,
        {
          stall,
          stats,
          repeatable: !NEVER_REPEATED.test(action),
          // A read of usual time, by GET: what a warm-up may repeat.
          sample:
            req.method === 'GET' &&
            options.minTimeoutMs === undefined &&
            !NEVER_REPEATED.test(action),
        },
        () => {
          sentAt ??= performance.now();
        },
      );
      const parsed = schema.safeParse(got.value);
      if (!parsed.success) throw this.#unexpected(action, parsed.error);
      this.#logger.debug(
        {
          ...fields(),
          outcome: 'ok',
          // Sent once more (stage 10, part 40), and the answer taken that of the repeat.
          ...(got.repeated ? { repeated: true } : {}),
          ...(got.hedged ? { hedged: true } : {}),
        },
        'supplier request',
      );
      return parsed.data;
    } catch (error) {
      if (options.signal?.aborted) {
        this.#logger.debug({ ...fields(), outcome: 'cancelled' }, 'supplier request cancelled');
        throw options.signal.reason;
      }
      const timedOutAfterMs = deadline?.aborted ? timeoutMs : undefined;
      const failure =
        timedOutAfterMs !== undefined && queuedAt !== undefined
          ? this.#busy(
              action,
              timedOutAfterMs,
              sentAt === undefined ? undefined : sentAt - queuedAt,
            )
          : this.#toSupplierError(action, error, timedOutAfterMs);
      // A busy timeout is our own queue, not the supplier's failure: logged as such, so an error
      // journal can leave it out of the supplier's record.
      this.#logger.warn(
        {
          ...fields(),
          outcome: failure.busy ? 'busy' : 'failed',
          code: failure.code,
          busy: failure.busy,
          samoCode: failure.samoCode,
          httpStatus: failure.httpStatus,
          detail: failure.detail,
        },
        failure.busy
          ? 'supplier request not answered in time: our own requests held its slots'
          : 'supplier request failed',
      );
      // The error log hears of what the supplier did: not of a call never sent, nor of a busy one.
      if (sentAt !== undefined && !failure.busy) {
        this.#report(failure, Math.round(performance.now() - started));
      }
      // Either way the log has had its say: SuppliersService must not record it again.
      markHandled(failure);
      throw failure;
    } finally {
      // The quiet after the last request is when connections are warmed.
      this.#scheduleWarm();
    }
  }

  /**
   * Whether `text` — a link or a text of an answer that is going to be kept or shown — holds our
   * token in any form a supplier could echo it in, or an `oauth_token` parameter: such a text is
   * never kept (stage 5, part 6: the photos of a hotel are links to the supplier).
   */
  revealsCredentials(text: string): boolean {
    return revealsSecret(text, [this.#credentials.token.reveal()]);
  }

  /** Tells the listener of failures, if there is one; nothing it does reaches the caller. */
  #report(failure: SupplierError, durationMs: number): void {
    if (this.#onFailure === undefined) return;
    try {
      this.#onFailure({
        action: failure.action,
        code: failure.code,
        samoCode: failure.samoCode,
        httpStatus: failure.httpStatus,
        detail: failure.detail,
        durationMs,
        occurredAt: new Date(),
      });
    } catch {
      // The record of a failure must never become a failure of its own.
    }
  }

  /**
   * The request in a slot of the limit. With `hedgeMs` (stage 10, part 40 — Crystal Bay, the live
   * requests of 2026-12-01: about one request of prices in three gets no answer at all, not even its
   * headers, while the same request sent again at once answers in 0.25–1.3 s; light requests and
   * the connection are fine): a request whose answer has not begun within `hedgeMs` is sent once
   * more beside it, in a slot of its own (it waits for one like any request), the first left
   * running; the first answer that comes is taken and the other request cancelled. One failing —
   * the other is waited for; both failing — the first one's failure. `onSent` — the first is sent.
   */
  #send(
    req: SamoRequest,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    hedgeMs: number,
    rules: AttemptRules,
    onSent: () => void,
  ): Promise<{ value: unknown; repeated: boolean; hedged: boolean }> {
    if (hedgeMs <= 0) {
      return this.#limit
        .run(() => {
          onSent();
          return this.#request(req, action, signal, maxResponseBytes, rules);
        }, signal)
        .then((value) => ({ value, repeated: false, hedged: false }));
    }
    return new Promise((resolve, reject) => {
      const own = { first: new AbortController(), repeat: new AbortController() };
      let settled = false;
      let repeated = false;
      let running = 1;
      let timer: NodeJS.Timeout | undefined;
      // The failures are the transport's own (SupplierError) or a signal's reason.
      const failures: { first?: Error; repeat?: Error } = {};
      const attempt = (which: 'first' | 'repeat'): void => {
        const attemptSignal = AbortSignal.any([signal, own[which].signal]);
        this.#limit
          .run(() => {
            if (which === 'first') {
              onSent();
              timer = setTimeout(repeat, hedgeMs);
            }
            return this.#request(req, action, attemptSignal, maxResponseBytes, rules, () => {
              // The answer of the first has begun: no repeat for a body that is only slow (a body
              // that stops is sent again by #request itself).
              if (which === 'first') clearTimeout(timer);
            });
          }, attemptSignal)
          .then(
            (value) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              own[which === 'first' ? 'repeat' : 'first'].abort();
              if (which === 'repeat') countHedge(true);
              resolve({ value, repeated, hedged: which === 'repeat' });
            },
            (error: unknown) => {
              if (settled) return;
              failures[which] = error as Error;
              running -= 1;
              if (which === 'first') clearTimeout(timer);
              if (running > 0) return;
              settled = true;
              reject(failures.first ?? failures.repeat ?? new Error('no answer'));
            },
          );
      };
      const repeat = (): void => {
        if (settled || signal.aborted) return;
        repeated = true;
        running += 1;
        countHedge(false);
        attempt('repeat');
      };
      attempt('first');
    });
  }

  /**
   * The request, sent again while its answer stops after its headers (stage 10, part 44 — Crystal
   * Bay, the live requests of 2026-12-01: on a new connection about every other large answer stops
   * after its first 16 KB, the connection stays open and nothing more comes; the same request again
   * answers within 0.6 s): a body silent `stall.ms` from its headers or its last bytes is cut (its
   * connection closes with it) and the request sent again, up to `stall.retries` times, as long as
   * `signal` lets it; every attempt stopped — `timeout`. A read that fails without an answer on a
   * kept connection (the supplier closed it as it was sent) is sent once more, on another. Every
   * other failure ends the call.
   */
  async #request(
    req: SamoRequest,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    rules: AttemptRules,
    onHeaders?: () => void,
  ): Promise<unknown> {
    const { stall, stats } = rules;
    for (let stalled = 0; ;) {
      const cut = new AbortController();
      const trace: AttemptTrace = { reused: false, open: false, headers: false };
      try {
        return await this.#attempt(
          req,
          action,
          stall === undefined ? signal : AbortSignal.any([signal, cut.signal]),
          maxResponseBytes,
          stall === undefined ? undefined : { ms: stall.ms, cut: () => cut.abort() },
          trace,
          {
            onHeaders,
            onWhole: rules.sample ? (bytes) => this.#keepSample(req, action, bytes) : undefined,
          },
        );
      } catch (error) {
        // The caller, the time limit or the other of a hedge abort `signal`: that ends the call.
        if (signal.aborted) throw error;
        // Only the watchdog aborts `cut`.
        if (stall !== undefined && cut.signal.aborted) {
          stalled += 1;
          stats.stalls += 1;
          countStall();
          // This supplier's answers stop: its new connections are warmed from now on.
          this.#fragile = true;
          if (stalled > stall.retries) {
            throw this.#fail(action, {
              code: 'timeout',
              detail: `the answer stopped for ${stall.ms} ms after its headers, ${stalled} times`,
            });
          }
          continue;
        }
        const closedUnder = trace.open && !trace.headers && isFetchFailure(error);
        if (!closedUnder || !rules.repeatable || stats.reconnected) throw error;
        stats.reconnected = true;
      } finally {
        stats.connection = trace.reused ? 'reused' : 'new';
        countConnection(trace.reused);
      }
    }
  }

  /**
   * One attempt, on a connection of the pool (or `on.lease`, which stays given); `watch` — the body
   * is cut (`watch.cut`) once silent `watch.ms`; `trace` — whether the connection was a kept one and
   * the headers came; `on.onWhole` — the size of an answer read whole.
   */
  async #attempt(
    req: SamoRequest,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    watch: { ms: number; cut: () => void } | undefined,
    trace: AttemptTrace,
    on: {
      onHeaders?: (() => void) | undefined;
      onWhole?: ((bytes: number) => void) | undefined;
      lease?: ConnectionLease;
    } = {},
  ): Promise<unknown> {
    const lease = on.lease ?? this.#pool().lease();
    trace.reused = lease.reused;
    trace.open = lease.open;
    // Whether the answer was read to its end: otherwise its connection is being closed.
    let ended = false;
    try {
      const response = await fetch(req.url, {
        method: req.method,
        headers:
          req.body === undefined
            ? { accept: 'application/json' }
            : { accept: 'application/json', 'content-type': 'application/json' },
        ...(req.body === undefined ? {} : { body: req.body }),
        // A redirect would carry the token to wherever it points: it is a failure instead.
        redirect: 'manual',
        signal,
        dispatcher: lease.dispatcher,
      });
      trace.headers = true;
      on.onHeaders?.();
      // From the headers on, every piece of the body puts the cut off again.
      const silence = watch === undefined ? undefined : setTimeout(watch.cut, watch.ms);
      let bytes = 0;
      try {
        const value = await this.#answer(action, response, maxResponseBytes, (piece, end) => {
          bytes += piece;
          silence?.refresh();
          // Read to its end: a SAMO error read whole leaves the connection as it is too.
          if (end) ended = true;
        });
        // A whole large answer came over it: the start of the connection is past.
        if (bytes >= WARM_MIN_BYTES) lease.markWarm();
        on.onWhole?.(bytes);
        return value;
      } finally {
        clearTimeout(silence);
      }
    } finally {
      if (!ended) lease.markClosed();
      if (on.lease === undefined) lease.release();
    }
  }

  /** A read answered whole: a large answer is what warm-ups repeat from now on. */
  #keepSample(req: SamoRequest, action: string, bytes: number): void {
    if (bytes < WARM_MIN_BYTES) return;
    this.#sample = { req, action };
    this.#scheduleWarm();
  }

  /**
   * Whether new connections are warmed now (stage 10, part 44): an answer of this supplier stopped,
   * there is a large answer to repeat, the setting is on, the supplier was asked within
   * `#warmActiveMs`, and the last warm-up did not give up since the last request.
   */
  #canWarm(): boolean {
    return (
      !this.#closed &&
      this.#fragile &&
      this.#sample !== undefined &&
      this.#lastLimits.warmup &&
      !this.#warmGaveUp &&
      this.#warmSent < 2 * this.#lastLimits.maxConcurrency &&
      performance.now() - this.#lastCallAt <= this.#warmActiveMs
    );
  }

  /**
   * Warms, one after another, the free connections whose socket is closed (a cut answer closed
   * it, or the supplier did) — after the request that let them go, outside its tally, never in
   * its way: a request coming meanwhile takes another connection or a new one. One warm-up at a
   * time; told again while it runs — nothing.
   */
  #scheduleWarm(): void {
    if (performance.now() - this.#lastCallAt > this.#warmActiveMs) this.#sample = undefined;
    if (this.#warmRun !== undefined || !this.#canWarm()) return;
    clearTimeout(this.#warmTimer);
    this.#warmTimer = withoutTally(() =>
      setTimeout(() => {
        this.#warmTimer = undefined;
        // A request runs: its end schedules the warm-up again.
        if (this.#warmRun !== undefined || !this.#canWarm() || this.#limit.active > 0) return;
        const stop = new AbortController();
        this.#warmRunStop = stop;
        this.#warmRun = this.#warmAll(stop.signal)
          .catch(() => undefined)
          .finally(() => {
            this.#warmRun = undefined;
            if (this.#warmRunStop === stop) this.#warmRunStop = undefined;
          });
      }, this.#warmQuietMs),
    );
    this.#warmTimer.unref();
  }

  async #warmAll(stop: AbortSignal): Promise<void> {
    while (this.#canWarm() && !stop.aborted && this.#limit.active === 0) {
      const lease = this.#connections?.leaseCold();
      if (lease === undefined) return;
      try {
        if (!(await this.#warmOne(lease, stop))) {
          if (!stop.aborted) this.#warmGaveUp = true;
          return;
        }
      } finally {
        lease.release();
      }
    }
  }

  /**
   * One connection warmed: the sample sent over it, its answer read whole (a large one) — warm;
   * the answer stopped — the connection is closed with it and the next try opens another, up to
   * WARM_ATTEMPTS; any other failure, or an answer no longer large — the sample is no good (its
   * dates passed), forgotten. False — not warmed.
   */
  async #warmOne(lease: ConnectionLease, stop: AbortSignal): Promise<boolean> {
    for (let attempt = 1; attempt <= WARM_ATTEMPTS; attempt += 1) {
      const sample = this.#sample;
      if (sample === undefined || this.#closed) return false;
      this.#warmSent += 1;
      const started = performance.now();
      const cut = new AbortController();
      const stallMs =
        this.#lastLimits.stallMs > 0 ? this.#lastLimits.stallMs : SAMO_TRANSPORT_DEFAULTS.stallMs;
      let bytes = 0;
      const log = (outcome: string, extra: Record<string, unknown> = {}) =>
        this.#logger.debug(
          {
            supplier: this.supplierCode,
            action: sample.action,
            outcome,
            attempt,
            bytes,
            durationMs: Math.round(performance.now() - started),
            ...extra,
          },
          'supplier warm-up',
        );
      try {
        await this.#attempt(
          sample.req,
          sample.action,
          AbortSignal.any([
            this.#warmStop.signal,
            stop,
            cut.signal,
            AbortSignal.timeout(WARM_TIMEOUT_MS),
          ]),
          this.#lastLimits.maxResponseBytes,
          { ms: stallMs, cut: () => cut.abort() },
          { reused: false, open: false, headers: false },
          {
            lease,
            onWhole: (whole) => {
              bytes = whole;
            },
          },
        );
        if (bytes >= WARM_MIN_BYTES) {
          log('ok');
          return true;
        }
        this.#sample = undefined;
        log('small');
        return false;
      } catch (error) {
        if (this.#closed) return false;
        if (stop.aborted) {
          log('stopped');
          return false;
        }
        if (cut.signal.aborted) {
          log('stalled');
          continue;
        }
        if (error instanceof SupplierError) this.#sample = undefined;
        log('failed', { code: error instanceof SupplierError ? error.code : 'unavailable' });
        return false;
      }
    }
    this.#logger.warn(
      { supplier: this.supplierCode, attempts: WARM_ATTEMPTS },
      'supplier warm-up gave up: every answer stopped',
    );
    return false;
  }

  /** The connections of this supplier, made at the first request. */
  #pool(): SupplierConnections {
    this.#connections ??= new SupplierConnections(new URL(this.#credentials.baseUrl).origin, {
      onIdleClosed: () => this.#scheduleWarm(),
    });
    if (this.#closed) void this.#connections.close();
    return this.#connections;
  }

  /**
   * Closes the connections to the supplier (the application stops): what runs fails, nothing more
   * is sent.
   */
  async close(): Promise<void> {
    this.#closed = true;
    this.#warmStop.abort();
    clearTimeout(this.#warmTimer);
    await this.#warmRun;
    await this.#connections?.close();
  }

  /** The value of an answer whose headers came; `onBytes` — a piece of its body came, or its end. */
  async #answer(
    action: string,
    response: Response,
    maxResponseBytes: number,
    onBytes: (bytes: number, end: boolean) => void,
  ): Promise<unknown> {
    const status = response.status;
    if (status >= 300 && status < 400) {
      await response.body?.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: 'the supplier redirects the request; check its base URL',
      });
    }
    const text = await this.#readText(action, response, maxResponseBytes, onBytes);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // A plain-text access error is still an access error. The body itself never becomes the
      // detail (it can echo the token in any encoding): only the documented text it contains.
      const auth = isSamoAuthText(text);
      throw this.#fail(action, {
        code: auth ? 'auth' : notJsonKind(status),
        httpStatus: status,
        detail: auth ? samoAuthDetail(text) : 'the answer is not JSON',
      });
    }
    const report = readSamoError(action, body);
    if (report) {
      const code = samoReportKind(report, status);
      throw this.#fail(action, {
        code,
        samoCode: report.samoCode,
        httpStatus: status,
        // An access refusal keeps only its documented text, as from a plain-text body: the
        // supplier's own words could repeat the token.
        detail: code === 'auth' ? samoAuthDetail(report.message) : report.message,
      });
    }
    if (status < 200 || status >= 300) {
      throw this.#fail(action, { code: httpStatusKind(status), httpStatus: status });
    }
    if (typeof body !== 'object' || body === null || !Object.hasOwn(body, action)) {
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: status,
        detail: `the answer has no ${action}`,
      });
    }
    return (body as Record<string, unknown>)[action];
  }

  /** The address of a call; `inAddress` false — the parameters are checked, not put in it. */
  #url(action: string, params: SamoParams, inAddress = true): string {
    const query = new URLSearchParams({
      samo_action: 'api',
      version: '1.0',
      oauth_token: this.#credentials.token.reveal(),
      type: 'json',
      action,
    });
    for (const [name, value] of Object.entries(params)) {
      if (RESERVED_PARAMS.has(name) || !PARAM_NAME.test(name)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} cannot be a method parameter`,
        });
      }
      if (inAddress) query.append(name, String(value));
    }
    return `${this.#credentials.baseUrl}/export/default.php?${query.toString()}`;
  }

  /**
   * The body as UTF-8 text, refusing (and abandoning) one longer than the cap. Decoded as it
   * arrives, so the bytes are not held next to the text; bytes that are not UTF-8 fail rather than
   * turn into `�` in the catalog.
   */
  async #readText(
    action: string,
    response: Response,
    maxBytes: number,
    onBytes: (bytes: number, end: boolean) => void,
  ): Promise<string> {
    const tooLarge = () =>
      this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: `the answer is larger than ${maxBytes} bytes`,
      });
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel();
      throw tooLarge();
    }
    if (!response.body) {
      onBytes(0, true);
      return '';
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const parts: string[] = [];
    let received = 0;
    try {
      for (;;) {
        // Node types the body of a global Response loosely; its chunks are bytes.
        const { done, value } = (await reader.read()) as ReadableStreamReadResult<Uint8Array>;
        if (done) {
          onBytes(0, true);
          break;
        }
        onBytes(value.byteLength, false);
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel();
          throw tooLarge();
        }
        parts.push(decoder.decode(value, { stream: true }));
      }
      parts.push(decoder.decode());
    } catch (error) {
      // TextDecoder reports bytes that are not UTF-8 with a TypeError of this code.
      if ((error as { code?: unknown }).code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw error;
      await reader.cancel();
      throw this.#fail(action, {
        code: 'unknown',
        httpStatus: response.status,
        detail: 'the answer is not UTF-8',
      });
    }
    return parts.join('');
  }

  #fail(
    action: string,
    failure: { code: SupplierErrorCode; samoCode?: number; httpStatus?: number; detail?: string },
  ): SupplierError {
    return new SupplierError({
      ...failure,
      action,
      detail:
        failure.detail === undefined
          ? undefined
          : sanitizeDetail(failure.detail, [
              this.#credentials.token.reveal(),
              ...baseUrlSecrets(this.#credentials.baseUrl),
            ]),
    });
  }

  /** The first problem the schema found, by its path; the values of the answer stay out. */
  #unexpected(action: string, error: z.ZodError): SupplierError {
    const [first] = error.issues;
    const more = error.issues.length > 1 ? ` (and ${error.issues.length - 1} more)` : '';
    return this.#fail(action, {
      code: 'unknown',
      detail: `unexpected answer at ${action}${pathText(first?.path ?? [])}: ${first?.message ?? 'invalid'}${more}`,
    });
  }

  /**
   * The time limit ran out for a call that had to wait for a slot: still waiting (`waitedMs`
   * undefined), or sent after `waitedMs` of waiting, with less than the whole time left.
   */
  #busy(action: string, timeoutMs: number, waitedMs: number | undefined): SupplierError {
    return new SupplierError({
      code: 'timeout',
      action,
      busy: true,
      detail:
        waitedMs === undefined
          ? `no free slot within ${timeoutMs} ms`
          : `no complete answer within ${timeoutMs} ms, ${Math.round(waitedMs)} ms of it waiting for a free slot`,
    });
  }

  /** `timedOutAfterMs`: the call's time limit, when it ran out. */
  #toSupplierError(
    action: string,
    error: unknown,
    timedOutAfterMs: number | undefined,
  ): SupplierError {
    if (error instanceof SupplierError) return error;
    if (timedOutAfterMs !== undefined) {
      return this.#fail(action, {
        code: 'timeout',
        detail: `no complete answer within ${timedOutAfterMs} ms`,
      });
    }
    if (!isFetchFailure(error)) {
      // A bug on our side (a schema that throws, say) must not pass for a supplier outage, even
      // when it carries a Node error code (ERR_INVALID_ARG_TYPE). The error itself stays out:
      // what it holds is not known.
      return this.#fail(action, { code: 'unknown', detail: 'internal error' });
    }
    // Only now is a code in the cause chain the network's: ECONNREFUSED, UND_ERR_SOCKET, …
    const code = networkErrorCode(error);
    return this.#fail(action, {
      code: networkErrorKind(code),
      detail: code === undefined ? 'network failure' : `network failure ${code}`,
    });
  }
}

/**
 * `promise`, or a rejection with the signal's reason as soon as `signal` aborts: a caller who gives
 * up does not wait for the limits (a settings read), nor for a request it shares with others.
 */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return promise;
  if (signal.aborted) return Promise.reject(signal.reason as Error);
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
    void promise.finally(() => signal.removeEventListener('abort', onAbort)).then(resolve, reject);
  });
}

/** A body that is not JSON: a proxy's error page (5xx) or something we cannot read at all. */
function notJsonKind(status: number): SupplierErrorCode {
  return status >= 200 && status < 300 ? 'unknown' : httpStatusKind(status);
}

/**
 * How `fetch` reports a failed connection or a body cut off, when no code comes with it. Node's
 * fetch (undici) gives these TypeErrors no code or class of their own: the message is the only
 * signal.
 */
function isFetchFailure(error: unknown): boolean {
  return (
    error instanceof TypeError &&
    (error.message === 'fetch failed' || error.message === 'terminated')
  );
}

/**
 * `[1].id` for the path `[1, 'id']`. A key that does not look like a field name (a key of a
 * dictionary in the answer, such as a hotel id or a name) is data, and shows as `.<key>`.
 */
function pathText(path: readonly PropertyKey[]): string {
  return path
    .map((key) => {
      if (typeof key === 'number') return `[${key}]`;
      return typeof key === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(key)
        ? `.${key}`
        : '.<key>';
    })
    .join('');
}

/** The supplier's address as a supplier message may repeat it: whole, as host:port, as host. */
function baseUrlSecrets(baseUrl: string): string[] {
  const found = [baseUrl];
  try {
    const url = new URL(baseUrl);
    found.push(url.host, url.hostname);
  } catch {
    // Not a URL: the whole text is still redacted.
  }
  return [...new Set(found)].sort((a, b) => b.length - a.length);
}
