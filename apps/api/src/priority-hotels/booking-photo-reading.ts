import {
  HOTEL_PHOTO_READING_NIGHTS,
  type HotelPhotoLinksRun,
  type HotelPhotoReading,
  type HotelPhotoReadingRun,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { priorityHotelReads } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { BOOKING_PHOTOS_KEY, bookingPhotosQueue } from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';
import { BookingLinkHotels } from './booking-link-hotels.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';
import { BookingPhotoNights } from './booking-photo-nights.js';
import { hotelPhotoFolder } from './booking-photos-ingest.js';

/**
 * What `GET /api/hotel-photos/reading` answers (stage 10, part 70; task 12, item 28): whether the
 * reading of the pages of Booking.com is on, its job now (part 72: waiting or running), the hotels
 * read and due, the folder, the last nights with their numbers. Nothing of a customer. And «Прочитать
 * сейчас» (part 72): the job `booking.photos` put in the queue at once — one at a time, as the
 * night's. Part 76: the pages at Booking.com of the hotels of the list in numbers, and «Найти ссылки
 * Booking» (BookingLinkHotels.run). Part 78: the hotels due and the numbers of the list are of one
 * pass (BookingPhotoHotels.overview), and agree.
 */
@Injectable()
export class BookingPhotoReading {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(BookingPhotoHotels) private readonly hotels: Pick<BookingPhotoHotels, 'overview'>,
    @Inject(BookingPhotoNights) private readonly nights: Pick<BookingPhotoNights, 'recent'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get' | 'current'>,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue' | 'findPending'>,
    @Inject(BookingLinkHotels) private readonly links: Pick<BookingLinkHotels, 'run'>,
  ) {}

  /** «Найти ссылки Booking»: the searches of the pages of the hotels of the list, then the reading. */
  findLinks(): Promise<HotelPhotoLinksRun> {
    return this.links.run();
  }

  /** Puts a reading in the queue now: none while one waits or runs, none with the reading off. */
  async run(): Promise<HotelPhotoReadingRun> {
    if (!(await this.settings.current('hotels.bookingPhotos'))) return { status: 'off' };
    const id = await this.queue.enqueue(
      bookingPhotosQueue,
      {},
      { singletonKey: BOOKING_PHOTOS_KEY },
    );
    return { status: id === null ? 'already' : 'queued' };
  }

  async report(now: Date = new Date()): Promise<HotelPhotoReading> {
    // Part 78: the hotels due and the hotels of the list by their pages, of one pass of the data.
    const [enabled, job, { waiting, links }, folder, nights, [read]] = await Promise.all([
      this.settings.current('hotels.bookingPhotos'),
      this.queue.findPending(bookingPhotosQueue, BOOKING_PHOTOS_KEY),
      this.hotels.overview(now),
      hotelPhotoFolder(this.db, this.settings),
      this.nights.recent(HOTEL_PHOTO_READING_NIGHTS),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(priorityHotelReads)
        .where(isNotNull(priorityHotelReads.readAt)),
    ]);
    return {
      enabled,
      job: job === undefined ? null : job.state === 'active' ? 'running' : 'queued',
      hotels: { read: read?.count ?? 0, waiting },
      links,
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
