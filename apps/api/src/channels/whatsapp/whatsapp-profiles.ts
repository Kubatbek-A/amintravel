import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNull, lt, max, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type AccountId,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
} from '../../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../../files/file-storage.js';
import { sessionClient, type WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';

/** How often WhatsApp is asked about one profile: once a day at most (the owner's decision). */
export const PROFILE_REFRESH_MS = 24 * 60 * 60_000;
/** The least time between two forced asks about one profile («Обновить» may be pressed every 30 s). */
export const PROFILE_FORCE_MIN_MS = 10 * 60_000;
/** The most profiles one run asks about: the run stays within the worker's 20 s to stop. */
export const PROFILES_PER_RUN = 3;
/** What the calls about one profile may take. */
export const PROFILE_TIMEOUT_MS = 8_000;

/** «Отвечать всем»: the profiles kept fresh are those of the customers who wrote within this many days. */
export const PROFILE_RECENT_DAYS = 7;
/** The most numbers of recent customers one run looks through (those who wrote last first). */
export const PROFILE_RECENT_MAX = 500;

/** A profile whose refresh failed is asked about again after this, not on every run. */
export const PROFILE_RETRY_MS = 60 * 60_000;
/** The largest profile picture kept (WhatsApp's are 640×640 JPEGs, tens of kilobytes). */
export const AVATAR_MAX_BYTES = 1024 * 1024;

/** Where the profile picture of a customer is kept: the key names the customer's id, nothing else. */
export const avatarKeyOf = (customerId: string) => `whatsapp/avatars/${customerId}`;

/**
 * The WhatsApp profiles of the customers (stage 3, live fixes; the owner's decision of 2026-10-12:
 * kept, for the numbers of the allow-list only): the name the owner's phone has for the contact,
 * the name the contact gave themselves, and the profile picture — copied to our storage, so the
 * panel never loads anything from WhatsApp. Asked only about the numbers of the allow-list as
 * `whatsapp.contacts` reads it, and only about a number that has a customer (it wrote); at most
 * once a day each (PROFILE_REFRESH_MS), PROFILES_PER_RUN a run. A number taken off the list is
 * never asked about again: what was kept of it stays as it was.
 *
 * A name WhatsApp no longer gives keeps the last one known; a picture it no longer gives (removed,
 * or hidden by the contact's privacy) is removed here too. Only a courtesy: a failure is counted
 * and logged without the number, and the profile is asked about again after PROFILE_RETRY_MS (a
 * profile that keeps failing holds up no other). The name of the address book comes from WAHA's
 * contacts store (on since the owner's decision of 2026-10-12): by the number, else by the LID WAHA
 * gave the listed number.
 *
 * `force` (stage 3, part 4c: «Обновить» of the «Диалоги» section, which allows itself once in 30 s
 * per conversation and once in 2 minutes for all) asks about each of the given numbers now, due or
 * not, but not one asked about within PROFILE_FORCE_MIN_MS; the rest is the same.
 */
@Injectable()
export class WhatsAppProfiles {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    @InjectPinoLogger(WhatsAppProfiles.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Refreshes the profiles of the listed `numbers` that are due — with `force`, every one of them,
   * due or not (but not within PROFILE_FORCE_MIN_MS of the last ask); never throws.
   */
  async refresh(
    numbers: readonly string[],
    now = new Date(),
    force = false,
  ): Promise<{ checked: number; failed: number }> {
    if (this.client === null || numbers.length === 0) return { checked: 0, failed: 0 };
    let checked = 0;
    let failed = 0;
    try {
      // The number of the agency of the customer's latest conversation of WhatsApp (stage 10,
      // part 54): its session is asked; the first when it has none yet.
      const account = sql<AccountId>`coalesce((select c.account from ${conversations} c
        where c.customer_id = ${customers.id} and c.channel = 'whatsapp'
        order by c.last_message_at desc nulls last limit 1), 1)::smallint`;
      const due = await withoutCustomerData('read the WhatsApp profiles', () =>
        this.db
          .select({
            customerId: customers.id,
            number: customerIdentities.externalId,
            lid: whatsappContacts.lid,
            avatarKey: customers.avatarKey,
            account: sql`${account}`.mapWith(Number),
          })
          .from(customerIdentities)
          .innerJoin(customers, eq(customers.id, customerIdentities.customerId))
          .leftJoin(
            whatsappContacts,
            and(
              eq(whatsappContacts.number, customerIdentities.externalId),
              sql`${whatsappContacts.account} = ${account}`,
            ),
          )
          .where(
            and(
              eq(customerIdentities.channel, 'whatsapp'),
              eq(customerIdentities.kind, 'phone'),
              inArray(customerIdentities.externalId, [...numbers]),
              or(
                isNull(customers.profileCheckedAt),
                lt(
                  customers.profileCheckedAt,
                  new Date(now.getTime() - (force ? PROFILE_FORCE_MIN_MS : PROFILE_REFRESH_MS)),
                ),
              ),
            ),
          )
          .orderBy(sql`${customers.profileCheckedAt} nulls first`, customers.id)
          .limit(force ? numbers.length : PROFILES_PER_RUN),
      );
      for (const profile of due) {
        try {
          await this.#refreshOne(
            sessionClient(this.client, profile.account === 2 ? 2 : 1),
            profile,
            now,
          );
          checked += 1;
        } catch {
          // The number is never logged, nor the error (it may carry the address asked).
          failed += 1;
          await this.#retryLater(profile.customerId, now).catch(() => undefined);
        }
      }
    } catch {
      failed += 1;
    }
    if (checked + failed > 0) {
      this.logger[failed > 0 ? 'warn' : 'info']({ checked, failed }, 'whatsapp profiles refreshed');
    }
    return { checked, failed };
  }

  /**
   * While «Отвечать всем» is on (stage 6, part 5; the numbers of the allow-list are not read then):
   * refreshes, as `refresh` does, the due profiles of the customers who wrote within
   * PROFILE_RECENT_DAYS — by their numbers (PROFILE_RECENT_MAX, those who wrote last first), never
   * an exception's (`excluded`); a customer known by its LID alone has no profile asked about.
   * Never throws.
   */
  async refreshRecent(
    excluded: readonly string[],
    now = new Date(),
  ): Promise<{ checked: number; failed: number }> {
    let numbers: string[];
    try {
      const rows = await withoutCustomerData('read the recent customers', () =>
        this.db
          .select({ number: customerIdentities.externalId })
          .from(conversations)
          .innerJoin(
            customerIdentities,
            and(
              eq(customerIdentities.customerId, conversations.customerId),
              eq(customerIdentities.channel, 'whatsapp'),
              eq(customerIdentities.kind, 'phone'),
            ),
          )
          .where(
            and(
              eq(conversations.channel, 'whatsapp'),
              gte(
                conversations.lastCustomerMessageAt,
                new Date(now.getTime() - PROFILE_RECENT_DAYS * 24 * 60 * 60_000),
              ),
            ),
          )
          .groupBy(customerIdentities.externalId)
          .orderBy(desc(max(conversations.lastCustomerMessageAt)))
          .limit(PROFILE_RECENT_MAX),
      );
      numbers = rows.map((row) => row.number).filter((number) => !excluded.includes(number));
    } catch {
      this.logger.warn({ checked: 0, failed: 1 }, 'whatsapp profiles refreshed');
      return { checked: 0, failed: 1 };
    }
    return this.refresh(numbers, now);
  }

  async #refreshOne(
    client: WahaClient,
    profile: { customerId: string; number: string; lid: string | null; avatarKey: string | null },
    now: Date,
  ): Promise<void> {
    const signal = AbortSignal.timeout(PROFILE_TIMEOUT_MS);
    const chatId = `${profile.number}@c.us`;
    let contact = await client.contact(chatId, signal);
    // GOWS may keep a contact of the address book under its LID: asked only for the LID WAHA gave
    // this listed number (whatsapp_contacts), and only when the number gives no name.
    if ((contact?.name ?? null) === null && profile.lid !== null) {
      const byLid = await client.contact(`${profile.lid}@lid`, signal);
      contact = {
        name: byLid?.name ?? null,
        pushName: contact?.pushName ?? byLid?.pushName ?? null,
      };
    }
    // The picture and the names are independent: a failed picture (the CDN, a stale address that
    // WAHA kept in its cache) leaves the picture kept and is asked about again in an hour.
    let avatarKey: string | null = null;
    let pictureFailed = false;
    try {
      const url = await client.profilePictureUrl(chatId, signal);
      if (url !== null && this.storage !== null) {
        const picture = await client.picture(url, signal);
        if (picture === null) {
          pictureFailed = true;
          avatarKey = profile.avatarKey;
        } else {
          const key = avatarKeyOf(profile.customerId);
          try {
            await this.storage.put(key, picture.stream, { maxBytes: AVATAR_MAX_BYTES, signal });
            avatarKey = key;
          } catch (error) {
            if (!(error instanceof FileTooLargeError)) throw error;
          }
        }
      }
    } catch {
      pictureFailed = true;
      avatarKey = profile.avatarKey;
    }
    if (avatarKey === null && profile.avatarKey !== null) {
      await this.storage?.remove(profile.avatarKey);
    }
    const kept = await withoutCustomerData('store a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({
          contactName: sql`coalesce(${contact?.name ?? null}, ${customers.contactName})`,
          whatsappName: sql`coalesce(${contact?.pushName ?? null}, ${customers.whatsappName})`,
          avatarKey,
          profileCheckedAt: pictureFailed
            ? new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS)
            : now,
        })
        .where(and(eq(customers.id, profile.customerId), isNull(customers.erasedAt)))
        .returning({ id: customers.id }),
    );
    // An administrator erased the customer while WhatsApp was asked (stage 6, part 4): nothing of
    // the profile is kept, the picture just written goes too.
    if (kept.length === 0 && avatarKey !== null) await this.storage?.remove(avatarKey);
  }

  /** A failed profile is asked about again in PROFILE_RETRY_MS: nothing else of it changes. */
  async #retryLater(customerId: string, now: Date): Promise<void> {
    await withoutCustomerData('defer a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({ profileCheckedAt: new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS) })
        .where(eq(customers.id, customerId)),
    );
  }
}
