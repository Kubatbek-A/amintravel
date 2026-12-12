import {
  EXCURSION_DATES_MAX,
  type ExcursionDatesInput,
  type ExcursionTour,
  type ExcursionTourDate,
  type ExcursionTourInput,
  type ExcursionToursResponse,
  type ExcursionTourSummary,
} from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import {
  excursionFiles,
  excursionPosters,
  excursionTourDates,
  excursionTours,
  type ExcursionTourRow,
  type Manager,
} from '../db/schema.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { cleanContent, cleanLine } from '../knowledge/knowledge-text.js';
import { dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { fileKeysOf, postersOf } from './excursion-tour-files.js';

/** The country has a tour of this name already: nothing is written. */
export class ExcursionTourExistsError extends Error {
  override readonly name = 'ExcursionTourExistsError';
}

/** A line empty once cleaned: nothing is written. */
export class ExcursionTourContentError extends Error {
  override readonly name = 'ExcursionTourContentError';
}

/** The tour would keep more than EXCURSION_DATES_MAX dates: nothing is written. */
export class ExcursionTourDatesError extends Error {
  override readonly name = 'ExcursionTourDatesError';
}

const UNIQUE_NAME = 'excursion_tours_country_name_key';

/** A text of lines as written: cleaned (knowledge's own cleaning), empty — none. */
function textOf(text: string | null): string | null {
  if (text === null) return null;
  const clean = cleanContent(text);
  return clean === '' ? null : clean;
}

/** The columns of a tour as written: the lines one line each, the texts cleaned. */
function cleaned(input: ExcursionTourInput) {
  const lines = {
    name: cleanLine(input.name),
    country: cleanLine(input.country),
    route: cleanLine(input.route),
    departureCity: cleanLine(input.departureCity),
  };
  if (Object.values(lines).some((line) => line === '')) throw new ExcursionTourContentError();
  return {
    ...lines,
    nights: input.nights,
    includes: textOf(input.includes),
    arrivalFee: textOf(input.arrivalFee),
    singleFee: textOf(input.singleFee),
    program: textOf(input.program),
    partner: input.partner === null ? null : cleanLine(input.partner) || null,
    note: textOf(input.note),
    ...(input.facts === undefined ? {} : { facts: textOf(input.facts) }),
    active: input.active,
  };
}

/** The dates after `today` no poster's period holds (stage 10, part 99). */
export function uncoveredDates(
  dates: readonly ExcursionTourDate[],
  posters: readonly Pick<ExcursionTour['posters'][number], 'startsOn' | 'endsOn'>[],
  today: string,
): string[] {
  return dates
    .filter((one) => one.departsOn > today)
    .filter(
      (one) =>
        !posters.some(
          (poster) => poster.startsOn <= one.departsOn && one.departsOn <= poster.endsOn,
        ),
    )
    .map((one) => one.departsOn);
}

/** A date as the API gives it. */
const dateOf = (row: {
  departsOn: string;
  price: number;
  currency: string;
}): ExcursionTourDate => ({
  departsOn: row.departsOn,
  price: row.price,
  currency: row.currency as ExcursionTourDate['currency'],
});

/** The tour of a row, its dates by day, its posters and its program (stage 10, part 99). */
function tourOf(
  row: ExcursionTourRow,
  dates: ExcursionTourDate[],
  today: string,
  files: Pick<ExcursionTour, 'posters' | 'programFile'> = { posters: [], programFile: null },
): ExcursionTour {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    route: row.route,
    departureCity: row.departureCity,
    nights: row.nights,
    includes: row.includes,
    arrivalFee: row.arrivalFee,
    singleFee: row.singleFee,
    program: row.program,
    partner: row.partner,
    note: row.note,
    facts: row.facts,
    active: row.active,
    dates,
    posters: files.posters,
    programFile: files.programFile,
    uncovered: uncoveredDates(dates, files.posters, today),
    today,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** What of its files a tour of the list lacks (stage 10, part 100: why the bot sends none). */
export interface TourMedia {
  /** The posters whose period is not over yet without a photo. */
  postersWithoutPhoto: number;
  /** The tour has the PDF of its program. */
  program: boolean;
}

/**
 * A tour of the list: its nearest date after today, its lowest price after today, the counts; what
 * of its files it lacks (stage 10, part 100).
 */
export function summaryOf(
  row: Pick<
    ExcursionTourRow,
    'id' | 'name' | 'country' | 'route' | 'departureCity' | 'nights' | 'active'
  >,
  dates: readonly ExcursionTourDate[],
  today: string,
  media: TourMedia,
): ExcursionTourSummary {
  const upcoming = dates
    .filter((one) => one.departsOn > today)
    .sort((a, b) => a.departsOn.localeCompare(b.departsOn));
  const from = upcoming.reduce<ExcursionTourDate | null>(
    (low, one) => (low === null || one.price < low.price ? one : low),
    null,
  );
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    route: row.route,
    departureCity: row.departureCity,
    nights: row.nights,
    active: row.active,
    next: upcoming[0] ?? null,
    from,
    upcoming: upcoming.length,
    past: dates.length - upcoming.length,
    postersWithoutPhoto: media.postersWithoutPhoto,
    program: media.program,
  };
}

/**
 * The section «Экскурсионные туры» (stage 10, part 97): the managers and the administrators keep the
 * tours and paste their schedules. Every tour in the list (a handful: no pages), by country and
 * name; a tour with its dates; a write in one short transaction (the dates under the lock of the
 * tour's row). Logged by the ids and the counts, never the texts (as the agency's hotels). Today
 * is Bishkek's: a date is past from the day of its departure.
 */
@Injectable()
export class ExcursionToursStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ExcursionToursStore.name) private readonly logger: PinoLogger,
    // Stage 10, part 99: the files of the posters and of the program go with the tour.
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  async list(now = new Date()): Promise<ExcursionToursResponse> {
    const today = dateIn(SEARCH_TIME_ZONE, now);
    const [rows, dates, posters, files] = await Promise.all([
      this.db
        .select()
        .from(excursionTours)
        .orderBy(asc(excursionTours.country), asc(excursionTours.name), asc(excursionTours.id)),
      this.db.select().from(excursionTourDates).orderBy(asc(excursionTourDates.departsOn)),
      // Stage 10, part 100: the posters and the files, for what a tour lacks.
      this.db
        .select({
          id: excursionPosters.id,
          tourId: excursionPosters.tourId,
          endsOn: excursionPosters.endsOn,
        })
        .from(excursionPosters),
      this.db
        .select({
          tourId: excursionFiles.tourId,
          posterId: excursionFiles.posterId,
          kind: excursionFiles.kind,
        })
        .from(excursionFiles),
    ]);
    const byTour = new Map<string, ExcursionTourDate[]>();
    for (const row of dates) {
      const own = byTour.get(row.tourId) ?? [];
      own.push(dateOf(row));
      byTour.set(row.tourId, own);
    }
    const withPhoto = new Set(
      files.flatMap((one) => (one.posterId === null ? [] : [one.posterId])),
    );
    const withProgram = new Set(
      files.filter((one) => one.kind === 'program').map((one) => one.tourId),
    );
    const mediaOf = (tourId: string): TourMedia => ({
      postersWithoutPhoto: posters.filter(
        (one) => one.tourId === tourId && one.endsOn >= today && !withPhoto.has(one.id),
      ).length,
      program: withProgram.has(tourId),
    });
    return {
      tours: rows.map((row) => summaryOf(row, byTour.get(row.id) ?? [], today, mediaOf(row.id))),
      today,
    };
  }

  /** A tour with its dates; undefined when there is none. */
  async get(
    id: string,
    now = new Date(),
    executor: Db | Tx = this.db,
  ): Promise<ExcursionTour | undefined> {
    const [row] = await executor.select().from(excursionTours).where(eq(excursionTours.id, id));
    if (row === undefined) return undefined;
    const [dates, files] = await Promise.all([
      executor
        .select()
        .from(excursionTourDates)
        .where(eq(excursionTourDates.tourId, id))
        .orderBy(asc(excursionTourDates.departsOn)),
      postersOf(executor, id),
    ]);
    return tourOf(row, dates.map(dateOf), dateIn(SEARCH_TIME_ZONE, now), files);
  }

  async create(actor: Manager, input: ExcursionTourInput): Promise<ExcursionTour> {
    const values = cleaned(input);
    const [row] = await this.#unique(() =>
      this.db.insert(excursionTours).values(values).returning(),
    );
    this.logger.info({ actorId: actor.id, tourId: row!.id }, 'excursion tour created');
    return tourOf(row!, [], dateIn(SEARCH_TIME_ZONE, new Date()));
  }

  /** The tour as `input` says, its dates kept; undefined when there is no such tour. */
  async update(
    actor: Manager,
    id: string,
    input: ExcursionTourInput,
  ): Promise<ExcursionTour | undefined> {
    const values = cleaned(input);
    const [row] = await this.#unique(() =>
      this.db.update(excursionTours).set(values).where(eq(excursionTours.id, id)).returning(),
    );
    if (row === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId: id, active: row.active },
      'excursion tour edited',
    );
    return this.get(id);
  }

  /**
   * Deletes the tour, its dates, posters and files (stage 10, part 99: the files queued in the
   * same transaction, removed after it); false when there was none.
   */
  async remove(actor: Manager, id: string): Promise<boolean> {
    const keys = await withTransaction(this.pool, async (tx) => {
      const own = await fileKeysOf(tx, { tourId: id });
      const gone = await tx
        .delete(excursionTours)
        .where(eq(excursionTours.id, id))
        .returning({ id: excursionTours.id });
      if (gone.length === 0) return undefined;
      await queueFileRemovals(tx, own);
      return own;
    });
    if (keys === undefined) return false;
    if (keys.length > 0) {
      await removeQueuedFiles(this.db, this.storage, { keys }).catch(() => undefined);
    }
    this.logger.info(
      { actorId: actor.id, tourId: id, files: keys.length },
      'excursion tour deleted',
    );
    return true;
  }

  /**
   * The dates of a schedule pasted (ExcursionDatesInput): `replace` — they are the tour's dates now;
   * `add` — added, a day the tour has getting the new price. Undefined when there is no such tour;
   * ExcursionTourDatesError when it would keep more than EXCURSION_DATES_MAX dates.
   */
  async setDates(
    actor: Manager,
    id: string,
    input: ExcursionDatesInput,
  ): Promise<ExcursionTour | undefined> {
    const tour = await withTransaction(this.pool, async (tx) => {
      const [locked] = await tx
        .select({ id: excursionTours.id })
        .from(excursionTours)
        .where(eq(excursionTours.id, id))
        .for('update');
      if (locked === undefined) return undefined;
      if (input.mode === 'replace') {
        await tx.delete(excursionTourDates).where(eq(excursionTourDates.tourId, id));
      }
      if (input.dates.length > 0) {
        await tx
          .insert(excursionTourDates)
          .values(input.dates.map((one) => ({ tourId: id, ...one })))
          .onConflictDoUpdate({
            target: [excursionTourDates.tourId, excursionTourDates.departsOn],
            set: {
              price: sql`excluded.price`,
              currency: sql`excluded.currency`,
            },
          });
      }
      const [kept] = await tx
        .select({ value: count() })
        .from(excursionTourDates)
        .where(eq(excursionTourDates.tourId, id));
      if ((kept?.value ?? 0) > EXCURSION_DATES_MAX) throw new ExcursionTourDatesError();
      // The tour changed: its `updated_at` says when (the trigger of migration 0001).
      await tx
        .update(excursionTours)
        .set({ updatedAt: sql`now()` })
        .where(eq(excursionTours.id, id));
      return this.get(id, new Date(), tx);
    });
    if (tour === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId: id, mode: input.mode, dates: input.dates.length },
      'excursion tour dates set',
    );
    return tour;
  }

  /** Deletes a date of a tour; undefined when there is no such tour (no such date — as it is). */
  async removeDate(actor: Manager, id: string, day: string): Promise<ExcursionTour | undefined> {
    const gone = await this.db
      .delete(excursionTourDates)
      .where(and(eq(excursionTourDates.tourId, id), eq(excursionTourDates.departsOn, day)))
      .returning({ tourId: excursionTourDates.tourId });
    if (gone.length > 0) {
      this.logger.info({ actorId: actor.id, tourId: id }, 'excursion tour date deleted');
    }
    return this.get(id);
  }

  async #unique<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error, UNIQUE_NAME)) throw new ExcursionTourExistsError();
      throw error;
    }
  }
}
