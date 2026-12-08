import { HOTEL_PHOTO_READING_NIGHTS, type HotelPhotoReading } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { priorityHotelReads } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';
import { BookingPhotoNights } from './booking-photo-nights.js';
import { hotelPhotoFolder } from './booking-photos-ingest.js';

/**
 * What `GET /api/hotel-photos/reading` answers (stage 10, part 70; task 12, item 28): whether the
 * reading of the pages of Booking.com is on, the hotels read and due, the folder, the last nights
 * with their numbers. Read only; nothing of a customer.
 */
@Injectable()
export class BookingPhotoReading {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(BookingPhotoHotels) private readonly hotels: Pick<BookingPhotoHotels, 'waiting'>,
    @Inject(BookingPhotoNights) private readonly nights: Pick<BookingPhotoNights, 'recent'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get' | 'current'>,
  ) {}

  async report(now: Date = new Date()): Promise<HotelPhotoReading> {
    const [enabled, waiting, folder, nights, [read]] = await Promise.all([
      this.settings.current('hotels.bookingPhotos'),
      this.hotels.waiting(now),
      hotelPhotoFolder(this.db, this.settings),
      this.nights.recent(HOTEL_PHOTO_READING_NIGHTS),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(priorityHotelReads)
        .where(isNotNull(priorityHotelReads.readAt)),
    ]);
    return {
      enabled,
      job: null,
      hotels: { read: read?.count ?? 0, waiting },
      folder: { usedBytes: folder.usedBytes, limitBytes: folder.limitBytes },
      nights: nights.map((night) => ({
        startedAt: night.startedAt.toISOString(),
        finishedAt: night.finishedAt.toISOString(),
        verdict: night.verdict,
        stopped: night.stopped,
        switchedOff: night.switchedOff,
        queued: night.queued,
        opened: night.opened,
        ok: night.ok,
        failed: night.failed,
        unknown: night.unknown,
        checks: night.checks,
        rooms: night.rooms,
        roomPhotos: night.roomPhotos,
        kinds: night.kinds,
        fetched: night.fetched,
        asked: night.asked,
        usedBytes: night.usedBytes,
      })),
    };
  }
}
