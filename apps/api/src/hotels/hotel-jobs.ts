import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { BookingLinkHotels } from '../priority-hotels/booking-link-hotels.js';
import type { HotelLinkJob, HotelPageJob } from '../queue/queues.js';
import { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';
import { SettingsService } from '../settings/settings.service.js';
import { HotelLinkSearch } from './hotel-link-search.js';
import { HotelLinks, NIGHT_PAGES_LIMIT } from './hotel-links.js';
import { HotelSync, type HotelSyncResult } from './hotel-sync.js';

/**
 * The jobs of the hotels across the suppliers in the worker (stage 6, part 5c). `hotel.page` —
 * the page of one hotel at Kompas, read now (HotelDetails, mode `read`), asked by the web role
 * when the card of a tour has no description; its outcome (a status) is the job's output.
 * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its
 * outcome is the job's output too. `hotel.sync` — once a day: the pages from the site map and
 * the matching of the hotels (HotelSync), then the searches of links of the night (part 5h; stage
 * 10, part 49: `hotels.bookingNightly` of the hotels shown in 30 days), those of the hotels of
 * «Отели турфирмы» waiting for their page, shown or not, while the reading of their photos is on
 * (part 76: BookingLinkHotels, `hotels.bookingDailyLimit` of them), and the readings of the pages at
 * Kompas of the hotels shown and not read (part 61); its counts are the output.
 */
@Injectable()
export class HotelJobs {
  constructor(
    private readonly details: HotelDetails,
    private readonly links: HotelLinkSearch,
    private readonly hotelSync: HotelSync,
    private readonly hotelLinks: HotelLinks,
    @Inject(BookingLinkHotels)
    private readonly listLinks: Pick<BookingLinkHotels, 'queueSearches'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * The sync of the night, then the night's searches of links: `hotels.bookingNightly` of them.
   * Stage 10, part 108: while `suppliers.nightlySync` is off nothing is asked of Kompas — neither
   * its site map nor the pages of the hotels shown —; the matching (our own tables) and the
   * searches at Booking.com go on.
   */
  async sync(signal?: AbortSignal): Promise<HotelSyncResult> {
    const nightly = await this.settings.get('suppliers.nightlySync');
    if (!nightly) this.logger.info({}, 'hotel.sync of Kompas skipped: nightly syncs are off');
    const result = await this.hotelSync.run(signal, nightly);
    await this.hotelLinks.queueBackfill(await this.settings.get('hotels.bookingNightly'));
    // The hotels of the agency's list without a page at Booking.com (stage 10, part 76): a search
    // stopped by the daily limit is put again every night until it is done.
    if (await this.settings.get('hotels.bookingPhotos')) {
      try {
        await this.listLinks.queueSearches(await this.settings.get('hotels.bookingDailyLimit'));
      } catch (error) {
        this.logger.warn({ err: error }, 'booking link searches of the list not queued');
      }
    }
    // The pages at Kompas of the hotels shown in 30 days, not read yet (stage 10, part 61): while
    // the nightly syncs are on (part 108).
    if (nightly) await this.hotelLinks.queuePageBackfill(NIGHT_PAGES_LIMIT);
    return result;
  }

  searchLink(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    return this.links.run(job, signal);
  }

  async readPage(job: HotelPageJob): Promise<{ status: string }> {
    const info = await this.details.forOffer(
      { supplierId: job.supplierId, hotelExternalId: job.externalId },
      HOTEL_DETAILS_JOB_WAIT_MS,
      'read',
    );
    this.logger.info(
      { supplierId: job.supplierId, hotel: job.externalId, status: info.status },
      'hotel page job done',
    );
    return { status: info.status };
  }
}
