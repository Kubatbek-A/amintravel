import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { QueueService } from '../queue/queue.module.js';
import { BOOKING_PHOTOS_KEY, bookingPhotosQueue } from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';
import { BookingLinkHotels } from './booking-link-hotels.js';
import { BookingPhotoNights } from './booking-photo-nights.js';

/**
 * How long after the start of the worker the first reading waits: in a release the browser starts
 * after the worker (deploy.sh), its image pulled first when it is new.
 */
export const BOOKING_START_DELAY_SECONDS = 10 * 60;

/** What the first pass came to: put in the queue, one waits or runs already, not needed. */
export type BookingStartOutcome = 'queued' | 'already' | 'skipped';
/** What the searches of the links of the list at the start came to (stage 10, part 76). */
export type BookingLinksStartOutcome = 'queued' | 'skipped';

/**
 * The first reading of the pages of Booking.com (stage 10, part 72 — the owner, 2026-12-08: «не
 * ночью а когда закончишь эти задачи»): at the start of the worker, while the reading is on and no
 * night has opened a page yet, the job `booking.photos` is put in the queue to run
 * BOOKING_START_DELAY_SECONDS later. Never twice: the queue takes one at a time (`exclusive`, the
 * key of the night, the schedule's too), and once a night opened a page none is put again — the
 * nights of the schedule go on as before. Not in the tests (one database, no browser) and not in the
 * worker of the check of a release (it takes no jobs).
 *
 * Stage 10, part 76 (the owner, 2026-12-08: «Да, подними до 400. Сделай все сразу»): at every
 * start, while the reading is on, the pages at Booking.com of the hotels of the list waiting for one
 * are searched (BookingLinkHotels.run: none with `hotels.bookingLinks` off, a hotel searched before
 * never again, a job of a hotel waiting not twice), and the reading follows an hour later. A
 * failure of either is a line of the log: the worker starts all the same.
 */
@Injectable()
export class BookingPhotoStart implements OnApplicationBootstrap {
  constructor(
    private readonly queue: QueueService,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'current'>,
    @Inject(BookingPhotoNights) private readonly nights: Pick<BookingPhotoNights, 'hadBrowser'>,
    @Inject(BookingLinkHotels) private readonly links: Pick<BookingLinkHotels, 'run'>,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'NODE_ENV' | 'AMIN_RELEASE_CHECK'>,
    @InjectPinoLogger(BookingPhotoStart.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.NODE_ENV === 'test' || this.config.AMIN_RELEASE_CHECK) return;
    try {
      await this.firstPass();
    } catch (error) {
      this.logger.warn({ err: error }, 'booking first reading not queued; the night will read');
    }
    try {
      await this.linksPass();
    } catch (error) {
      this.logger.warn(
        { err: error },
        'booking link searches of the list not queued at the start; the night will',
      );
    }
  }

  /** The searches of the pages of the hotels of the list waiting for one, while the reading is on. */
  async linksPass(): Promise<BookingLinksStartOutcome> {
    if (!(await this.settings.current('hotels.bookingPhotos'))) return 'skipped';
    const run = await this.links.run();
    if (run.status === 'off' || run.queued === 0) return 'skipped';
    this.logger.info(
      {
        queued: run.queued,
        waiting: run.waiting,
        linked: run.linked,
        searched: run.searched,
        unmatched: run.unmatched,
        reading: run.reading,
      },
      'booking link searches of the list queued at the start',
    );
    return 'queued';
  }

  /** Puts the first reading in the queue when it is due. */
  async firstPass(): Promise<BookingStartOutcome> {
    if (!(await this.settings.current('hotels.bookingPhotos'))) return 'skipped';
    if (await this.nights.hadBrowser()) return 'skipped';
    const id = await this.queue.enqueue(
      bookingPhotosQueue,
      {},
      { singletonKey: BOOKING_PHOTOS_KEY, startAfter: BOOKING_START_DELAY_SECONDS },
    );
    if (id === null) return 'already';
    this.logger.info(
      { jobId: id, inSeconds: BOOKING_START_DELAY_SECONDS },
      'booking first reading queued',
    );
    return 'queued';
  }
}
