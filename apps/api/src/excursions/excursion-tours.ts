import type { ExcursionTourDate } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { excursionTourDates, excursionTours } from '../db/schema.js';

/** An excursion tour as the AI reads it (stage 10, part 97): its dates after today, by day. */
export interface ExcursionTourData {
  id: string;
  name: string;
  country: string;
  route: string;
  departureCity: string;
  nights: number;
  includes: string | null;
  arrivalFee: string | null;
  singleFee: string | null;
  program: string | null;
  /** The receiving company: never given the model (the owner: «Партнеров не называть»). */
  partner: string | null;
  /** For the managers: never given the model. */
  note: string | null;
  dates: ExcursionTourDate[];
}

/** What the AI reads of the excursion tours (ExcursionTours; the worlds of the tests). */
export interface ExcursionToursReader {
  /** The tours switched on with a date after `after` (`YYYY-MM-DD`), with those dates only. */
  active(after: string): Promise<ExcursionTourData[]>;
}

/** No excursion tours (the tests that give none). */
export const NO_EXCURSIONS: ExcursionToursReader = { active: () => Promise.resolve([]) };

/**
 * The excursion tours for the AI (stage 10, part 97): one query — the tours switched on joined
 * with their dates after a day (`excursion_tour_dates_departs_on_idx`), by country, name and day.
 */
@Injectable()
export class ExcursionTours implements ExcursionToursReader {
  constructor(@InjectDb() private readonly db: Db) {}

  async active(after: string): Promise<ExcursionTourData[]> {
    const rows = await this.db
      .select({
        tour: excursionTours,
        departsOn: excursionTourDates.departsOn,
        price: excursionTourDates.price,
        currency: excursionTourDates.currency,
      })
      .from(excursionTours)
      .innerJoin(
        excursionTourDates,
        and(
          eq(excursionTourDates.tourId, excursionTours.id),
          gt(excursionTourDates.departsOn, after),
        ),
      )
      .where(eq(excursionTours.active, true))
      .orderBy(
        asc(excursionTours.country),
        asc(excursionTours.name),
        asc(excursionTours.id),
        asc(excursionTourDates.departsOn),
      );
    const tours = new Map<string, ExcursionTourData>();
    for (const row of rows) {
      let tour = tours.get(row.tour.id);
      if (tour === undefined) {
        tour = {
          id: row.tour.id,
          name: row.tour.name,
          country: row.tour.country,
          route: row.tour.route,
          departureCity: row.tour.departureCity,
          nights: row.tour.nights,
          includes: row.tour.includes,
          arrivalFee: row.tour.arrivalFee,
          singleFee: row.tour.singleFee,
          program: row.tour.program,
          partner: row.tour.partner,
          note: row.tour.note,
          dates: [],
        };
        tours.set(row.tour.id, tour);
      }
      tour.dates.push({
        departsOn: row.departsOn,
        price: row.price,
        currency: row.currency as ExcursionTourDate['currency'],
      });
    }
    return [...tours.values()];
  }
}
