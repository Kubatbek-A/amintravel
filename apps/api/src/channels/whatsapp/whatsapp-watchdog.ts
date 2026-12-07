import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, like, max, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { workTimeBetween } from '../../ai/work-hours.js';
import { ContactPolicy, ruleHasChats } from '../../conversations/contact-policy.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type AccountId,
  type ChannelRestriction,
  type ChannelSessionState,
  type ChannelWatchRow,
  channelEvents,
  FIRST_ACCOUNT,
  messages,
  type RestartReason,
} from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { CHANNEL_JOB_KEY, channelReconcileQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch, RESTART_ROW_MS, isRestricted } from '../channel-watch.js';
import { CHANNEL_NOT_TAKEN, UNKNOWN_OUTCOME } from '../message-sender.js';
import { WAHA_NO_ANSWER, WAHA_NOT_TAKEN } from './waha-gateway.js';
import { sessionClient, type WahaClient } from './waha-client.js';
import { accountField } from './waha-names.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppAccounts } from './whatsapp-accounts.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const WATCHDOG_TIMEOUT_MS = 15_000;
/** The watchdog restarts a session at most this often: a restart takes WhatsApp a while. */
export const RESTART_INTERVAL_MS = 10 * 60_000;
/** A session still starting after this is taken as one that does not work. */
export const STARTING_TOO_LONG_MS = 3 * 60_000;
/** Failures of the channel older than this do not count towards a restart. */
export const SEND_FAILURES_WINDOW_MS = 60 * 60_000;
/** Restarts in a row without the session working again, after which only a person restarts it. */
export const RESTARTS_MAX = 3;

/** The states of a session that waits for a person to pair the number again. */
const UNPAIRED: readonly ChannelSessionState[] = [
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
];

/** The later of two ends; an unknown end (null) yields to a known one. */
function laterOf(a: Date | null, b: Date | null): Date | null {
  if (a === null || b === null) return a ?? b;
  return a.getTime() >= b.getTime() ? a : b;
}

/** A restriction of WhatsApp and its end, as WAHA reports them; null — none. */
interface Limits {
  restriction: ChannelRestriction | null;
  until: Date | null;
}

/**
 * `channel.watchdog` (spec, section 8 «Сторож канала»; stage 3, part 5), once a minute: what the
 * WhatsApp session is doing, and what to do about it. Nothing of an account or a chat is asked:
 * the session's state, WhatsApp's limits on new contacts (`/timelock`, `/capping`), and from the
 * database the times of the latest event and of the failures of sending.
 *
 * - The session's state, a restriction and a restart are recorded (`channel_watch`): the alerts of
 *   the admin panel are read from there, message.send holds messages by it.
 * - A session waiting for a QR code again had its number unlinked (from the phone too): what the
 *   platform knew of it is forgotten (WhatsAppContacts.forgetBefore).
 * - A restart (`restart` of WAHA), at most every RESTART_INTERVAL_MS and never while WhatsApp
 *   restricts the number (errors 463, 475 — a restart or a new QR code does not lift them and may
 *   make them worse): a linked session STOPPED or FAILED, or STARTING for STARTING_TOO_LONG_MS;
 *   `watchdog.sendFailuresBeforeRestart` failures of the channel in a row since the last message it
 *   took; no event of a listed chat for `watchdog.silenceMinutes` (0 — never; while «Отвечать
 *   всем» is on, only the time within `business.workHours` counts — stage 6, part 5). Never a session
 *   that waits to be paired: that needs a person and the phone. After RESTARTS_MAX restarts in a
 *   row that did not bring the session back, it only alerts, until the session works again.
 * - While the session works: the messages held for it are given back (those to new contacts only
 *   once no restriction is in force), and the reconcile is asked for when the session has just come
 *   back, or every `watchdog.reconcileMinutes`.
 *
 * WAHA that does not answer is a state (`unavailable`), not a failure of the job. The log names
 * states, reasons and counts only.
 *
 * Each number of the agency is watched on its own (stage 10, part 54): the first always, the second
 * once the administrator pressed «Подключить» for it (WhatsAppAccounts.watched) — its own row of
 * `channel_watch`, its own restarts, held messages, failures and silence. A failure of one number's
 * run does not stop the other's.
 */
@Injectable()
export class WhatsAppWatchdog {
  readonly #policy: ContactPolicy;

  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppWatchdog.name) private readonly logger: PinoLogger,
    /** The numbers watched; none (the tests of stage 3) — the first alone. */
    @Optional() private readonly accounts?: WhatsAppAccounts,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  async run(now = new Date()): Promise<void> {
    // Nothing to watch while WAHA is not configured: no session, no alert.
    if (this.client === null) return;
    const signal = AbortSignal.timeout(WATCHDOG_TIMEOUT_MS);
    let failed: Error | undefined;
    for (const account of (await this.accounts?.watched()) ?? [FIRST_ACCOUNT]) {
      try {
        await this.#runOne(sessionClient(this.client, account), account, now, signal);
      } catch (error) {
        // The other number is still watched; the job fails after, so the error is seen.
        failed ??= error instanceof Error ? error : new Error(String(error));
      }
    }
    if (failed !== undefined) throw failed;
  }

  async #runOne(
    client: WahaClient,
    account: AccountId,
    now: Date,
    signal: AbortSignal,
  ): Promise<void> {
    const before = await this.watch.read('whatsapp', account);
    let session: ChannelSessionState;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    let limits: Limits = {
      restriction: before?.restriction ?? null,
      until: before?.restrictedUntil ?? null,
    };
    if (session === 'WORKING') {
      const read = await this.#limits(client, signal);
      // "None" from WAHA does not lift a restriction before its recorded end (a send's 463/475),
      // and a reading never shortens an end still ahead (record() holds the same against a send
      // that landed meanwhile).
      const ahead = limits.until !== null && limits.until.getTime() > now.getTime();
      if (read !== undefined && (read.restriction !== null || !ahead)) {
        limits =
          ahead && read.restriction !== null
            ? { restriction: read.restriction, until: laterOf(read.until, limits.until) }
            : read;
      }
    }
    if (limits.until !== null && limits.until.getTime() <= now.getTime()) {
      limits = { restriction: null, until: null };
    }
    if (UNPAIRED.includes(session) && (await this.contacts.connectedAt(account)) !== undefined) {
      await this.contacts.forgetBefore(now, account);
      this.logger.warn(
        { ...accountField(account), session },
        'whatsapp number unlinked: what was known of it is forgotten',
      );
    }
    let restart =
      limits.restriction === null
        ? await this.#restartReason(account, session, before, now)
        : undefined;
    if (restart !== undefined) {
      try {
        await client.sessionAction('restart', signal);
        this.logger.warn(
          { ...accountField(account), session, reason: restart },
          'whatsapp session restarted',
        );
      } catch {
        this.logger.warn(
          { ...accountField(account), session, reason: restart },
          'whatsapp session not restarted: WAHA refused',
        );
        restart = undefined;
      }
    }
    const written = await this.watch.record(
      'whatsapp',
      {
        session,
        restriction: limits.restriction,
        restrictedUntil: limits.until,
        ...(restart ? { restart } : {}),
        ...(session === 'WORKING' &&
        restart === undefined &&
        (await this.#recovered(account, before))
          ? { recovered: true }
          : {}),
      },
      now,
      account,
    );
    if (before?.session !== session) {
      this.logger.info(
        { ...accountField(account), from: before?.session ?? null, to: session },
        'whatsapp session changed',
      );
    }
    if (before?.restriction !== limits.restriction) {
      this.logger.warn(
        {
          ...accountField(account),
          restriction: limits.restriction,
          until: limits.until?.toISOString() ?? null,
        },
        'whatsapp restriction changed',
      );
    }
    if (session !== 'WORKING') return;
    const released = await this.watch.releaseHeld(
      'whatsapp',
      isRestricted(written, now),
      await this.settings.get('whatsapp.maxReplyAgeMinutes'),
      account,
    );
    if (released > 0)
      this.logger.info({ ...accountField(account), released }, 'held messages given back');
    if (await this.#reconcileDue(before, now)) {
      await this.queue.enqueue(channelReconcileQueue, {}, { singletonKey: CHANNEL_JOB_KEY });
    }
  }

  /** WhatsApp's limits as WAHA reports them; undefined when WAHA could not say. */
  async #limits(client: WahaClient, signal: AbortSignal): Promise<Limits | undefined> {
    try {
      const timelock = await client.timelock(signal);
      if (timelock.active) return { restriction: 'timelock', until: timelock.until };
      const capping = await client.capping(signal);
      if (capping.active) return { restriction: 'capping', until: capping.until };
      return { restriction: null, until: null };
    } catch {
      return undefined;
    }
  }

  async #restartReason(
    account: AccountId,
    session: ChannelSessionState,
    before: ChannelWatchRow | undefined,
    now: Date,
  ): Promise<RestartReason | undefined> {
    const restartedAt = before?.restartedAt ?? null;
    // At the ceiling only a fall of the session long after the last restart of a row begun for
    // send failures or silence is restarted: that row is over, and the fall begins a row of its own.
    const atCeiling = (before?.restartsInRow ?? 0) >= RESTARTS_MAX;
    if (
      atCeiling &&
      !(
        (before?.restartReason === 'send_failures' || before?.restartReason === 'silence') &&
        restartedAt !== null &&
        now.getTime() - restartedAt.getTime() >= RESTART_ROW_MS
      )
    ) {
      return undefined;
    }
    if (restartedAt !== null && now.getTime() - restartedAt.getTime() < RESTART_INTERVAL_MS) {
      return undefined;
    }
    const connectedAt = await this.contacts.connectedAt(account);
    // A session that never worked with a number (a QR code not scanned in time) is the
    // administrator's to start again from «Каналы».
    if (connectedAt === undefined) return undefined;
    if (session === 'STOPPED' || session === 'FAILED') return 'session';
    if (
      session === 'STARTING' &&
      before?.session === 'STARTING' &&
      now.getTime() - before.sessionSince.getTime() >= STARTING_TOO_LONG_MS
    ) {
      return 'session';
    }
    if (session !== 'WORKING' || atCeiling) return undefined;
    const since = new Date(
      Math.max(now.getTime() - SEND_FAILURES_WINDOW_MS, restartedAt?.getTime() ?? 0),
    );
    const threshold = await this.settings.get('watchdog.sendFailuresBeforeRestart');
    if ((await this.#sendFailures(account, since)) >= threshold) return 'send_failures';
    const silence = await this.settings.get('watchdog.silenceMinutes');
    if (silence > 0) {
      const last = Math.max(
        (await this.#lastEventAt(account))?.getTime() ?? 0,
        connectedAt.getTime(),
        restartedAt?.getTime() ?? 0,
      );
      const rule = await this.#policy.rule('whatsapp');
      // «Отвечать всем» (the agency's working number, stage 6, part 5): only the hours of work
      // count — at night and on a day off the customers are quiet, and a restart for it does harm.
      const quiet =
        rule.kind === 'all'
          ? workTimeBetween(await this.settings.get('business.workHours'), new Date(last), now)
          : now.getTime() - last;
      if (ruleHasChats(rule) && quiet > silence * 60_000) return 'silence';
    }
    return undefined;
  }

  /**
   * Failures of the channel since `since` and since the last message it took: what the channel
   * did not take, or did not answer. A lasting refusal of one chat (4xx) or a contact taken off the
   * allow-list is no failure of the channel.
   */
  async #sendFailures(account: AccountId, since: Date): Promise<number> {
    const outgoing = and(
      eq(messages.direction, 'out'),
      eq(messages.channel, 'whatsapp'),
      eq(messages.account, account),
    );
    const [taken] = await this.db
      .select({ at: max(messages.occurredAt) })
      .from(messages)
      .where(and(outgoing, inArray(messages.status, ['sent', 'delivered', 'read'])));
    const from = taken?.at != null && taken.at.getTime() > since.getTime() ? taken.at : since;
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(messages)
      .where(
        and(
          outgoing,
          eq(messages.status, 'failed'),
          // Only what a restart may mend: WAHA did not answer or take it, or the attempt's outcome
          // is unknown. Not a lasting refusal of one chat (4xx), a contact off the allow-list, or a
          // message WhatsApp did not deliver (ack −1).
          or(
            isNull(messages.error),
            inArray(messages.error, [WAHA_NO_ANSWER, UNKNOWN_OUTCOME, CHANNEL_NOT_TAKEN]),
            like(messages.error, `${WAHA_NOT_TAKEN}%`),
          ),
          gt(messages.occurredAt, from),
        ),
      );
    return row?.count ?? 0;
  }

  /**
   * A session restarted for send failures or silence has done what the restart was for since:
   * the channel took a message (send failures), or an event of a listed chat came (silence).
   */
  async #recovered(account: AccountId, before: ChannelWatchRow | undefined): Promise<boolean> {
    const at = before?.restartedAt;
    if (before === undefined || at == null) return false;
    if (before.restartReason === 'send_failures') {
      const [row] = await this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            eq(messages.direction, 'out'),
            eq(messages.channel, 'whatsapp'),
            eq(messages.account, account),
            inArray(messages.status, ['sent', 'delivered', 'read']),
            gt(messages.occurredAt, at),
          ),
        );
      return (row?.count ?? 0) > 0;
    }
    if (before.restartReason === 'silence') {
      const last = await this.#lastEventAt(account);
      return last !== undefined && last.getTime() > at.getTime();
    }
    return false;
  }

  /** When the latest event of a listed chat came in. */
  async #lastEventAt(account: AccountId): Promise<Date | undefined> {
    const [row] = await this.db
      .select({ at: max(channelEvents.receivedAt) })
      .from(channelEvents)
      .where(and(eq(channelEvents.channel, 'whatsapp'), eq(channelEvents.account, account)));
    return row?.at ?? undefined;
  }

  /** The reconcile is due: the session has just come back, or the period since the last one passed. */
  async #reconcileDue(before: ChannelWatchRow | undefined, now: Date): Promise<boolean> {
    if (before === undefined || before.session !== 'WORKING') return true;
    if (before.reconciledAt === null) return true;
    const minutes = await this.settings.get('watchdog.reconcileMinutes');
    return now.getTime() - before.reconciledAt.getTime() >= minutes * 60_000;
  }
}
