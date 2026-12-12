import { type ExcursionTourDate, excursionFilePath } from '@amin/contracts';
import { Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, notInArray } from 'drizzle-orm';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  attachments,
  excursionFiles,
  excursionPosters,
  excursionTourDates,
  excursionTours,
  messages,
} from '../db/schema.js';

/** A file of a tour as the AI sends it (stage 10, part 99): at the address the channels fetch. */
export interface ExcursionFileData {
  id: string;
  url: string;
  mimeType: string;
}

/**
 * A poster of a tour as the AI reads it (stage 10, part 99): the text the customer gets as it is,
 * what the AI knows of it, the period of its dates, its photos.
 */
export interface ExcursionPosterData {
  id: string;
  title: string;
  text: string;
  facts: string | null;
  startsOn: string;
  endsOn: string;
  photos: ExcursionFileData[];
}

/**
 * What the AI of a dialogue sent of the excursion tours before (stage 10, part 99): the addresses
 * of its files, and its texts (a poster without a photo is known by its text).
 */
export interface SentExcursion {
  urls: ReadonlySet<string>;
  texts: readonly string[];
}

/** The most messages of the AI of a dialogue read for what was sent. */
const SENT_MESSAGES_READ = 300;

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
  /** «Важно знать» (stage 10, part 99); none — none. */
  facts?: string | null;
  /** The posters by their periods (stage 10, part 99); none — none. */
  posters?: ExcursionPosterData[];
  /** The PDF of the program (stage 10, part 99); none — none. */
  programFile?: ExcursionFileData | null;
}

/** What the AI reads of the excursion tours (ExcursionTours; the worlds of the tests). */
export interface ExcursionToursReader {
  /** The tours switched on with a date after `after` (`YYYY-MM-DD`), with those dates only. */
  active(after: string): Promise<ExcursionTourData[]>;
  /** What the AI sent the dialogue before (stage 10, part 99); none — nothing is known. */
  sent?(conversationId: string): Promise<SentExcursion>;
}

/** No excursion tours (the tests that give none). */
export const NO_EXCURSIONS: ExcursionToursReader = { active: () => Promise.resolve([]) };

/**
 * The excursion tours for the AI (stage 10, part 97): one query — the tours switched on joined
 * with their dates after a day (`excursion_tour_dates_departs_on_idx`), by country, name and day.
 * Stage 10, part 99: their posters and files too, the files at `https://<DOMAIN>/api/excursion-files/…`
 * — none without the domain (the channels could fetch nothing); and what a dialogue was sent.
 */
@Injectable()
export class ExcursionTours implements ExcursionToursReader {
  constructor(
    @InjectDb() private readonly db: Db,
    @Optional() @InjectConfig() private readonly config?: Pick<AppConfig, 'DOMAIN'>,
  ) {}

  /**
   * What the AI sent the conversation (stage 10, part 99): the addresses of the files of its
   * messages and their texts, the latest SENT_MESSAGES_READ, not failed nor cancelled.
   */
  async sent(conversationId: string): Promise<SentExcursion> {
    const rows = await this.db
      .select({ text: messages.text, url: attachments.sourceUrl })
      .from(messages)
      .leftJoin(
        attachments,
        and(eq(attachments.messageId, messages.id), eq(attachments.status, 'linked')),
      )
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'out'),
          eq(messages.author, 'ai'),
          notInArray(messages.status, ['failed', 'cancelled']),
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(SENT_MESSAGES_READ);
    return {
      urls: new Set(rows.flatMap((row) => (row.url === null ? [] : [row.url]))),
      texts: rows.flatMap((row) => (row.text === null ? [] : [row.text])).reverse(),
    };
  }

  /** The posters and the files of `tours`, set on them (stage 10, part 99). */
  async #withFiles(tours: ExcursionTourData[]): Promise<ExcursionTourData[]> {
    if (tours.length === 0) return tours;
    const ids = tours.map((tour) => tour.id);
    const [posters, files] = await Promise.all([
      this.db
        .select()
        .from(excursionPosters)
        .where(inArray(excursionPosters.tourId, ids))
        .orderBy(asc(excursionPosters.startsOn), asc(excursionPosters.id)),
      this.db
        .select()
        .from(excursionFiles)
        .where(inArray(excursionFiles.tourId, ids))
        .orderBy(asc(excursionFiles.createdAt), asc(excursionFiles.id)),
    ]);
    const domain = this.config?.DOMAIN;
    const served = domain !== undefined && domain !== 'localhost';
    const fileOf = (row: (typeof files)[number]): ExcursionFileData => ({
      id: row.id,
      url: `https://${domain}${excursionFilePath(row.id)}`,
      mimeType: row.mimeType,
    });
    for (const tour of tours) {
      tour.posters = posters
        .filter((row) => row.tourId === tour.id)
        .map((row) => ({
          id: row.id,
          title: row.title,
          text: row.text,
          facts: row.facts,
          startsOn: row.startsOn,
          endsOn: row.endsOn,
          photos: served ? files.filter((file) => file.posterId === row.id).map(fileOf) : [],
        }));
      const program = files.find((file) => file.tourId === tour.id && file.kind === 'program');
      tour.programFile = served && program !== undefined ? fileOf(program) : null;
    }
    return tours;
  }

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
          facts: row.tour.facts,
        };
        tours.set(row.tour.id, tour);
      }
      tour.dates.push({
        departsOn: row.departsOn,
        price: row.price,
        currency: row.currency as ExcursionTourDate['currency'],
      });
    }
    return this.#withFiles([...tours.values()]);
  }
}
