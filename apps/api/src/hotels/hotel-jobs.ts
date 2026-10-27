import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { HotelLinkJob, HotelPageJob } from '../queue/queues.js';
import { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';
import { HotelLinkSearch } from './hotel-link-search.js';
import { HotelSync, type HotelSyncResult } from './hotel-sync.js';

/**
 * The jobs of the hotels across the suppliers in the worker (stage 6, part 5c). `hotel.page` —
 * the page of one hotel at Kompas, read now (HotelDetails, mode `read`), asked by the web role
 * when the card of a tour has no description; its outcome (a status) is the job's output.
 * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its
 * outcome is the job's output too. `hotel.sync` — once a day: the pages from the site map and
 * the matching of the hotels (HotelSync); its counts are the output.
 */
@Injectable()
export class HotelJobs {
  constructor(
    private readonly details: HotelDetails,
    private readonly links: HotelLinkSearch,
    private readonly hotelSync: HotelSync,
    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,
  ) {}

  sync(signal?: AbortSignal): Promise<HotelSyncResult> {
    return this.hotelSync.run(signal);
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
