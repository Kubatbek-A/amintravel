import { SETTINGS } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  bookingPhotoNights,
  type BookingPhotoNightRow,
  settings,
  settingsHistory,
} from '../db/schema.js';
import { MANAGER_ACCESS_LOCK_SQL } from '../managers/manager-accounts.service.js';

/** A night as the store writes it. */
export type BookingNightRecord = Omit<BookingPhotoNightRow, 'id' | 'createdAt'>;

/** A night as the count of the nights in a row reads it. */
export type BookingNightMark = Pick<BookingPhotoNightRow, 'verdict' | 'switchedOff'>;

/** The nights kept: a year. */
const NIGHTS_KEPT_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWITCH_KEY = 'hotels.bookingPhotos';

/**
 * The bad nights in a row before this one, the newest first (task 12, item 9): a night with nothing
 * to read and a night without a browser count neither way; a good night ends the count; so does a
 * night that switched the reading off — after an administrator switched it on again the count starts
 * anew.
 */
export function badNightsInRow(nights: readonly BookingNightMark[]): number {
  let bad = 0;
  for (const night of nights) {
    if (night.switchedOff) break;
    if (night.verdict === 'good') break;
    if (night.verdict === 'bad') bad += 1;
  }
  return bad;
}

/** The nights in a row the browser did not answer, the newest first; a night with nothing to read counts neither way. */
export function browserDownInRow(nights: readonly Pick<BookingNightMark, 'verdict'>[]): number {
  let down = 0;
  for (const night of nights) {
    if (night.verdict === 'idle') continue;
    if (night.verdict !== 'no_browser') break;
    down += 1;
  }
  return down;
}

/**
 * The nights of the photos of Booking.com (`booking_photo_nights`, stage 10, part 70): written by the
 * night, read by the night (the nights in a row) and by `GET /api/hotel-photos/reading`. The reading
 * switched off by the night: `hotels.bookingPhotos` off as an administrator would set it — under the
 * lock of the administrators' changes, with a line of the history of the settings without a manager.
 */
@Injectable()
export class BookingPhotoNights {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The newest nights first. */
  recent(limit: number): Promise<BookingPhotoNightRow[]> {
    return this.db
      .select()
      .from(bookingPhotoNights)
      .orderBy(desc(bookingPhotoNights.startedAt), desc(bookingPhotoNights.id))
      .limit(limit);
  }

  /**
   * Whether some night opened a page (the verdict `good` or `bad`; not `idle`, nothing was due, nor
   * `no_browser`): the first reading has run (stage 10, part 72).
   */
  async hadBrowser(): Promise<boolean> {
    const [night] = await this.db
      .select({ id: bookingPhotoNights.id })
      .from(bookingPhotoNights)
      .where(inArray(bookingPhotoNights.verdict, ['good', 'bad']))
      .limit(1);
    return night !== undefined;
  }

  /** Writes a night; the nights older than a year go. */
  async record(night: BookingNightRecord): Promise<void> {
    await this.db.insert(bookingPhotoNights).values(night);
    await this.db
      .delete(bookingPhotoNights)
      .where(
        lt(
          bookingPhotoNights.startedAt,
          new Date(night.startedAt.getTime() - NIGHTS_KEPT_DAYS * DAY_MS),
        ),
      );
  }

  /**
   * Switches the reading off (`hotels.bookingPhotos`), unless it is off already; whether it was on.
   */
  async switchOff(): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
      const [stored] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, SWITCH_KEY));
      const parsed = SETTINGS[SWITCH_KEY].schema.safeParse(stored?.value);
      const on = parsed.success ? parsed.data : SETTINGS[SWITCH_KEY].default;
      if (!on) return false;
      await tx
        .insert(settings)
        .values({ key: SWITCH_KEY, value: false, updatedBy: null })
        .onConflictDoUpdate({ target: settings.key, set: { value: false, updatedBy: null } });
      await tx.insert(settingsHistory).values({
        key: SWITCH_KEY,
        oldValue: stored?.value ?? null,
        newValue: false,
        managerId: null,
      });
      return true;
    });
  }
}
