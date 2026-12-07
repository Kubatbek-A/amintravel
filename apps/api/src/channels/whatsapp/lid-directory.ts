import { Inject, Injectable } from '@nestjs/common';
import type { AccountId } from '../../db/schema.js';
import { lidKey, WhatsAppContacts } from './whatsapp-contacts.js';

/** How long the web role reuses the LIDs it read: a LID resolved by the worker counts after it. */
export const LID_CACHE_MS = 30_000;

/** Where the LIDs come from: WhatsAppContacts, or a test's stand-in. */
export interface LidSource {
  /** Keyed by lidKey: the number of the agency and the LID. */
  lids(): Promise<Map<string, string>>;
}

/**
 * The LIDs of the listed numbers as the webhook reads them (stage 3 plan, section 3: «LID каждого
 * разрешённого номера узнаётся заранее»): read from `whatsapp_contacts` at most once per
 * LID_CACHE_MS for all events together, never per event — a dropped event costs no query. Until
 * the first read succeeds the webhook waits for it; a read that fails leaves the LIDs read before
 * (none, before the first): a LID nobody resolved is never admitted. The number a LID gives is
 * still checked against the allow-list, so a number taken off it is dropped at once whatever this
 * cache holds.
 */
@Injectable()
export class LidDirectory {
  #lids: ReadonlyMap<string, string> = new Map();
  #loadedAt: number | undefined;
  #readAt: number | undefined;
  #reading: Promise<void> | undefined;

  constructor(@Inject(WhatsAppContacts) private readonly source: LidSource) {}

  /** The listed number a LID was resolved for by a number's session, as far as this process knows. */
  async numberOf(lid: string, account: AccountId = 1): Promise<string | undefined> {
    const now = performance.now();
    if (this.#readAt === undefined || now - this.#readAt >= LID_CACHE_MS) {
      this.#reading ??= this.#read().finally(() => {
        this.#reading = undefined;
      });
      if (this.#loadedAt === undefined) await this.#reading;
    }
    return this.#lids.get(lidKey(account, lid));
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      this.#lids = await this.source.lids();
      this.#loadedAt = startedAt;
    } catch {
      // The LIDs read before stay; the next call after a period asks again.
    }
    this.#readAt = startedAt;
  }
}
