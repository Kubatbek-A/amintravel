import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { HotelLinkJob, HotelPageJob } from '../queue/queues.js';
import { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';
import { SettingsService } from '../settings/settings.service.js';
import { HotelLinkSearch } from './hotel-link-search.js';
import { HotelLinks } from './hotel-links.js';
import { HotelSync, type HotelSyncResult } from './hotel-sync.js';

/** The share of the daily limit of the link searches the night takes; the rest is the day's. */
const BACKFILL_SHARE = 0.5;

/**
 * The jobs of the hotels across the suppliers in the worker (stage 6, part 5c). `hotel.page` —
 * the page of one hotel at Kompas, read now (HotelDetails, mode `read`), asked by the web role
 * when the card of a tour has no description; its outcome (a status) is the job's output.
 * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its
 * outcome is the job's output too. `hotel.sync` — once a day: the pages from the site map and
 * the matching of the hotels (HotelSync), then the searches of links of the night (part 5h); its
 * counts are the output.
 */
@Injectable()
export class HotelJobs {
  constructor(
    private readonly details: HotelDetails,
    private readonly links: HotelLinkSearch,
    private readonly hotelSync: HotelSync,
    private readonly hotelLinks: HotelLinks,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,
  ) {}

  /** The sync of the night, then the night's searches of links: half the daily limit (part 5h). */
  async sync(signal?: AbortSignal): Promise<HotelSyncResult> {
    const result = await this.hotelSync.run(signal);
    const limit = await this.settings.get('hotels.bookingDailyLimit');
    await this.hotelLinks.queueBackfill(Math.floor(limit * BACKFILL_SHARE));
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
