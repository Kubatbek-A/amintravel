import type { PriorityHotelReading } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { describeError } from '../conversations/data-error.js';
import { BookingPhotoHotels } from './booking-photo-hotels.js';

/**
 * How long the states of the reading of the hotels of the list are kept in memory (stage 10, part
 * 81): the survey matches every hotel of the countries read with the suppliers' catalogs — not on
 * every page of the list, its filter or its refresh.
 */
export const BOOKING_STATES_CACHE_MS = 60_000;

/** Where the service writes its lines. PinoLogger fits it. */
export interface BookingReadingStatesLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The state of the reading of Booking.com of each hotel of «Отели турфирмы» (stage 10, part 82 — the
 * owner: «а какие отели и где уже готовы?»): BookingPhotoHotels.states, the same pass as the numbers
 * of the block «Чтение фото с Booking», kept BOOKING_STATES_CACHE_MS in memory — one pass for every
 * page of the list, none per row. A failure gives no states (the list shows no marks) and is not
 * kept.
 */
@Injectable()
export class BookingReadingStates {
  #kept: { at: number; states: Promise<Map<string, PriorityHotelReading>> } | undefined;

  constructor(
    @Inject(BookingPhotoHotels) private readonly hotels: Pick<BookingPhotoHotels, 'states'>,
    @InjectPinoLogger(BookingReadingStates.name)
    private readonly logger: BookingReadingStatesLogger,
  ) {}

  /** The states by the id of the hotel; a hotel without one — none (a chain, off, not read). */
  of(): Promise<Map<string, PriorityHotelReading>> {
    const at = Date.now();
    const kept = this.#kept;
    if (kept !== undefined && at - kept.at < BOOKING_STATES_CACHE_MS) return kept.states;
    const states: Promise<Map<string, PriorityHotelReading>> = this.hotels
      .states(new Date(at))
      .then(
        (done) => done.hotels,
        (error: unknown) => {
          if (this.#kept?.states === states) this.#kept = undefined;
          this.logger.warn({ err: describeError(error) }, 'booking reading states not read');
          return new Map<string, PriorityHotelReading>();
        },
      );
    this.#kept = { at, states };
    return states;
  }
}
