import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { SettingsService } from '../../settings/settings.service.js';
import { LostMessages } from './lost-messages.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';
import { WhatsAppProfiles } from './whatsapp-profiles.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const CONTACTS_SYNC_TIMEOUT_MS = 15_000;
/** What the WAHA calls of one listed number may take: a slow number does not eat the others' time. */
export const CONTACTS_SYNC_NUMBER_TIMEOUT_MS = 8_000;

/**
 * `whatsapp.contacts` (stage 3, part 3): learns from WAHA what the listed numbers need, and only
 * for them — the owner's own contacts and chats are never listed or read (stage 3 plan, section 2:
 * `preexisting` for the allowed numbers only). For each number of the allow-list as stored now:
 *
 * - its LID (`GET /api/{session}/lids/pn/{number}@c.us`), so the webhook admits its chat by LID;
 * - whether the chat has a message from before the session's first moment (one message asked
 *   for, none read): `preexisting` — a conversation it starts is a manager's. Asked once per
 *   number; the mark stays. The first run to find the session working records that moment if the
 *   webhook of the session's WORKING did not.
 *
 * Numbers taken off the list are forgotten first, whatever WAHA says, and again at the end with
 * the list as stored then: a number taken off during the run is not left behind until the next one
 * (stage 3, part 5). Nothing is asked while WAHA is not configured, does not answer (the watchdog
 * reports WAHA itself) or the session does not work: the next run, or the session's working again,
 * tries. The log names counts only. One failing WAHA call fails that number only.
 *
 * Then, while the session works, the WhatsApp profiles of the listed numbers that are due
 * (WhatsAppProfiles: names and picture, once a day at most; stage 3, live fixes) — a courtesy
 * whose failures never fail the run.
 *
 * First of all, from the database alone: how many messages of the listed chats were lost within the
 * last day (LostMessages: an event processed, no message of it — stage 3, part 4c). More than none
 * is one line of the log with the count (the «Каналы» section shows it too); never a failure of the
 * run.
 */
@Injectable()
export class WhatsAppContactsSync {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    @InjectPinoLogger(WhatsAppContactsSync.name) private readonly logger: PinoLogger,
    @Optional() private readonly profiles?: WhatsAppProfiles,
    @Optional() private readonly lost?: LostMessages,
  ) {}

  async run(): Promise<void> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    let removed = await this.contacts.keepOnly(numbers);
    await this.#reportLost();
    if (this.client === null) {
      this.logger.info({ removed }, 'whatsapp contacts not resolved: WAHA is not configured');
      return;
    }
    const signal = AbortSignal.timeout(CONTACTS_SYNC_TIMEOUT_MS);
    let session: Awaited<ReturnType<WahaClient['session']>>;
    try {
      session = await this.client.session(signal);
    } catch {
      this.logger.info({ removed }, 'whatsapp contacts not resolved: WAHA did not answer');
      return;
    }
    if (session?.status !== 'WORKING') {
      this.logger.info(
        { removed, session: session?.status ?? 'none' },
        'whatsapp contacts not resolved: the session does not work',
      );
      return;
    }
    // A second writer of the moment of connection: if the webhook of the session's WORKING was
    // lost, messages wait for it (WahaEventReader) and the first run to find the session working
    // records it. The first moment recorded stays.
    if ((await this.contacts.connectedAt()) === undefined) {
      await this.contacts.markConnected(new Date());
    }
    const connectedAt = await this.contacts.connectedAt();
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row]));
    let lids = 0;
    let failed = 0;
    for (const number of numbers) {
      try {
        const own = AbortSignal.timeout(CONTACTS_SYNC_NUMBER_TIMEOUT_MS);
        const lid = await this.client.lidOf(number, own);
        let preexisting = known.get(number)?.preexisting ?? null;
        if (preexisting === null && connectedAt !== undefined) {
          // GOWS may keep a 1:1 chat under the LID: both names of the chat are asked. A chat WAHA
          // does not know has no history (the client answers false for a 404).
          preexisting = await this.client.hasMessageBefore(`${number}@c.us`, connectedAt, own);
          if (!preexisting && lid !== null) {
            preexisting = await this.client.hasMessageBefore(`${lid}@lid`, connectedAt, own);
          }
        }
        await this.contacts.save({ number, lid, preexisting });
        if (lid !== null) lids += 1;
      } catch {
        // The number is never logged, nor the error (it may carry the address asked): the next
        // number goes on, and the run fails at the end so the job is tried again.
        failed += 1;
      }
    }
    // The list as stored now: a number taken off while WAHA was asked goes now, and its profile is
    // not asked about.
    const current = await this.settings.current('whatsapp.allowedNumbers');
    removed += await this.contacts.keepOnly(current);
    await this.profiles?.refresh(current);
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, lids, removed, failed },
        'whatsapp contacts partly resolved',
      );
      throw new Error(`whatsapp contacts: ${failed} of ${numbers.length} numbers failed`);
    }
    this.logger.info({ numbers: numbers.length, lids, removed }, 'whatsapp contacts resolved');
  }

  /** One line with the count of the messages lost within the last day, when there are any. */
  async #reportLost(): Promise<void> {
    let lost: number;
    try {
      lost = (await this.lost?.countListed()) ?? 0;
    } catch {
      // The count is a courtesy: the run goes on (the database error says nothing of a number).
      return;
    }
    if (lost > 0) this.logger.warn({ lost }, 'whatsapp messages not stored');
  }
}
