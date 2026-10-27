import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { HotelPageJob } from '../queue/queues.js';
import { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';

/**
 * The jobs of the hotels across the suppliers in the worker (stage 6, part 5c). `hotel.page` —
 * the page of one hotel at Kompas, read now (HotelDetails, mode `read`), asked by the web role
 * when the card of a tour has no description; its outcome (a status) is the job's output.
 */
@Injectable()
export class HotelJobs {
  constructor(
    private readonly details: HotelDetails,
    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,
  ) {}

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
