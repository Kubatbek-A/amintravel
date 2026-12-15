import { aiModel, hotelNameWords, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, inArray } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import { AiRunLog, bishkekDayStart } from '../ai/ai-run-log.js';
import { formerHotelNames, hotelNameForAi } from '../ai/ai-format.js';
import { spentSince } from '../ai/daily-spend.js';
import { ModelError } from '../ai/model-client.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  hotelFacts,
  type HotelFactsSeen,
  hotelLinks,
  supplierCountries,
  supplierHotels,
  supplierResorts,
} from '../db/schema.js';
import { hotelJobKey, type HotelLinkJob } from '../queue/queues.js';
import { starsOf } from '../search/search-results.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  BOOKING_SEARCH_EFFORT,
  BOOKING_SEARCH_MODEL,
  type BookingFactsOutcome,
  BookingLinkFinder,
  type BookingSearchHotel,
  type BookingSearchOutcome,
  type WebAnswerOutcome,
} from './booking-link-finder.js';
import { bookingOn } from './booking-requests.js';
import { countryCodeOf } from './booking-url.js';
import { bookingPageOf, checkFacts, factsFresh, NO_FACTS } from './hotel-facts.js';
import { checkQuotes, type WebQuote } from './web-answer.js';
import {
  pageRating,
  pickReviewPage,
  type ReviewHotel,
  type ReviewRating,
  type ReviewSite,
} from './review-page.js';

/** The search as nobody has it: what the tools get where there is no service (tests). */
export const NO_LINK_SEARCH: Pick<HotelLinkSearch, 'run'> = {
  run: () => Promise.resolve({ outcome: 'off' }),
};

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelLinkSearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** How a read of the facts is asked (stage 10, part 52). */
export interface FactsReadOptions {
  /**
   * Ahead of a question — the hotels of a list sent: only while the passes of the day are fewer
   * than half the daily limit (the other half is the customers' questions').
   */
  ahead?: boolean;
}

/**
 * The passes the daily limit of the searches counts (`hotels.bookingDailyLimit`); stage 10, part
 * 90: the answers of the customers' questions in the web too.
 */
const LIMITED_SOURCES = ['hotel_link', 'hotel_facts', 'hotel_question'] as const;
/**
 * Why no pass of the search of a link (or of the facts) may start now (HotelLinkSearch; stage 10,
 * part 82 — the block of the reading says it too): the passes of the searches and the reads today
 * (`hotels.bookingDailyLimit`: passes of `ai_runs` with `source` 'hotel_link' or 'hotel_facts' since
 * the start of the day in Bishkek, failed ones included) are as many as the daily limit allows
 * (`ahead` — half of it), or the AI's money of the day is spent (`list` — a search for a hotel of the
 * list: half of the AI's limit, the other half is the bot's answers'); undefined — it may.
 */
export async function linkSearchLimited(
  db: Db,
  settings: Pick<SettingsService, 'get'>,
  options: { ahead?: boolean; list?: boolean } = {},
  now: Date = new Date(),
): Promise<'limit' | 'budget' | undefined> {
  const dayStart = bishkekDayStart(now);
  const [today] = await db
    .select({ searches: count() })
    .from(aiRuns)
    .where(and(inArray(aiRuns.source, [...LIMITED_SOURCES]), gte(aiRuns.createdAt, dayStart)));
  const limit = await settings.get('hotels.bookingDailyLimit');
  if ((today?.searches ?? 0) >= (options.ahead === true ? Math.floor(limit / 2) : limit)) {
    return 'limit';
  }
  const budget = await settings.get('ai.dailyBudgetUsd');
  if ((await spentSince(db, dayStart)) >= (options.list === true ? budget / 2 : budget)) {
    return 'budget';
  }
  return undefined;
}

/** What a row of `hotel_links` gives the search of a hotel. */
type HotelRow = {
  name: string | null;
  country: string | null;
  resort: string | null;
  stars: number | null;
};

/**
 * The job `hotel.link` (stage 6, part 5c; part 5h): the search of the page of one hotel with the
 * reviews of its guests at Booking.com (part 5i: Booking.com only) — once a hotel: a row of `hotel_links`
 * left `pending`, within the daily limit of searches (`hotels.bookingDailyLimit`: passes of
 * `ai_runs` with `source` 'hotel_link' or 'hotel_facts' today, failed ones included) and the daily
 * limit of the AI (`ai.dailyBudgetUsd`). The pass is a row of `ai_runs`: the tokens at the prices
 * of the model, plus WEB_SEARCH_CALL_USD per web search, of both sites. The page is chosen by the
 * code from the results the search saw (pickReviewPage): `found` goes to the customers at once
 * (`booking_url` keeps the page of either site), `rejected` and `none` end the search for good (a
 * manager may set a link); a pass cut short, a failure of the model, a limit leave the row
 * `pending` — it is asked for again when the hotel is shown again. Stage 10, part 52: the facts of
 * the hotel of its page (readFacts) — the page searched first when it is still to be, a pass of
 * `source` 'hotel_facts', in the same daily limit.
 */
@Injectable()
export class HotelLinkSearch {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly finder: BookingLinkFinder,
    private readonly runs: AiRunLog,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelLinkSearch.name) private readonly logger: HotelLinkSearchLogger,
  ) {}

  /**
   * `hotels.bookingLinks`, under «Запросы к Booking.com» (stage 10, part 108): the searches of the
   * pages and the reads of their facts, both at Booking.com. The question in the web (askWeb) is
   * not a request to Booking.com: `hotels.bookingLinks` alone, as before.
   */
  #linksOn(): Promise<boolean> {
    return bookingOn((key) => this.settings.get(key), 'hotels.bookingLinks');
  }

  /** The passes running in this process, by `hotelJobKey`: a hotel is searched once at a time. */
  readonly #running = new Map<string, Promise<{ outcome: string }>>();
  /** The reads of the facts running in this process, by `hotelJobKey` (stage 10, part 52). */
  readonly #reading = new Map<string, Promise<{ outcome: string }>>();

  run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    const key = hotelJobKey(job);
    const running = this.#running.get(key);
    if (running !== undefined) return running;
    const pass = this.#run(job, signal).finally(() => this.#running.delete(key));
    this.#running.set(key, pass);
    return pass;
  }

  /**
   * The facts of the hotel at Booking.com (stage 10, part 52), read now: its page searched first
   * when it is still to be (run); facts of that page read within 90 days (14 — of a read that found
   * none) are not read again; the daily limits as run's — ahead of a question half the limit of the
   * searches. What the search said is checked (checkFacts) and kept in `hotel_facts`, rejected and
   * empty too; a failure keeps nothing. One read of a hotel at a time.
   */
  readFacts(
    job: HotelLinkJob,
    options: FactsReadOptions = {},
    signal?: AbortSignal,
  ): Promise<{ outcome: string }> {
    const key = hotelJobKey(job);
    const running = this.#reading.get(key);
    if (running !== undefined) return running;
    const pass = this.#readFacts(job, options.ahead === true, signal).finally(() =>
      this.#reading.delete(key),
    );
    this.#reading.set(key, pass);
    return pass;
  }

  async #run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    const done = (outcome: string, fields: Record<string, unknown> = {}) => {
      this.logger.info(
        { supplierId: job.supplierId, hotel: job.externalId, outcome, ...fields },
        'hotel link search',
      );
      return { outcome };
    };
    // Stage 10, part 108: and «Запросы к Booking.com».
    if (!(await this.#linksOn())) return done('off');
    const [row] = await this.db
      .select({
        status: hotelLinks.bookingStatus,
        name: hotelLinks.name,
        country: hotelLinks.country,
        resort: hotelLinks.resort,
        stars: hotelLinks.stars,
      })
      .from(hotelLinks)
      .where(
        and(eq(hotelLinks.supplierId, job.supplierId), eq(hotelLinks.externalId, job.externalId)),
      )
      .limit(1);
    if (row === undefined) return done('no_row');
    if (row.status !== 'pending') return done('done_before');
    const limited = await this.#limited(false, job.list === true);
    if (limited !== undefined) return done(limited);

    const searched = await this.#hotelOf(job, row);
    const checkedAt = new Date();
    if (searched === 'no_name') return done('no_name');
    // Booking.com only (the owner, 2026-11-02: «trip.com не нужен. только букинг»); a country
    // without its code cannot be checked there.
    if (searched === 'country_unknown') {
      await this.#settle(job, 'rejected', null, checkedAt);
      return done('rejected:country_unknown');
    }
    const { hotel, check } = searched;
    const sites: ReviewSite[] = ['booking'];

    const model = aiModel(BOOKING_SEARCH_MODEL)!;
    const started = performance.now();
    const runId = await this.runs.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: model.id,
      effort: BOOKING_SEARCH_EFFORT,
      promptVersions: {},
      source: 'hotel_link',
    });
    let searches = 0;
    let cutShort = false;
    const refused: string[] = [];
    for (const site of sites) {
      let answer: BookingSearchOutcome;
      try {
        answer = await this.finder.find(hotel, site, signal);
      } catch (error) {
        const code = error instanceof ModelError ? `model_${error.code}` : 'internal';
        await this.runs.fail(runId, 'failed', code, performance.now() - started);
        if (!(error instanceof ModelError)) throw error;
        return done(`failed:${code}`, { searches });
      }
      await this.runs.addResponse(runId, model, answer.usage);
      if (answer.searches > 0)
        await this.runs.addCost(runId, answer.searches * WEB_SEARCH_CALL_USD);
      searches += answer.searches;
      if (answer.status === 'incomplete') {
        cutShort = true;
        continue;
      }
      const pick = pickReviewPage({
        site,
        results: answer.results,
        picked: answer.picked,
        hotel: check,
      });
      if (pick.ok) {
        await this.runs.replied(runId, performance.now() - started);
        await this.runs.finish(this.db, runId, 'replied', null);
        const rating = pageRating(site, pick.url, answer.results);
        await this.#settle(job, 'found', pick.url, checkedAt, rating);
        return done(`found:${site}`, { searches, rated: rating !== undefined });
      }
      if (pick.reason !== 'no_page') refused.push(`${site}_${pick.reason}`);
    }
    if (cutShort) {
      await this.runs.fail(runId, 'failed', 'incomplete', performance.now() - started);
      return done('failed:incomplete', { searches });
    }
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    if (refused.length === 0) {
      await this.#settle(job, 'none', null, checkedAt);
      return done('none', { searches });
    }
    await this.#settle(job, 'rejected', null, checkedAt);
    return done(`rejected:${refused.join(',')}`, { searches });
  }

  async #readFacts(
    job: HotelLinkJob,
    ahead: boolean,
    signal?: AbortSignal,
  ): Promise<{ outcome: string }> {
    const done = (outcome: string, fields: Record<string, unknown> = {}) => {
      this.logger.info(
        { supplierId: job.supplierId, hotel: job.externalId, outcome, ahead, ...fields },
        'hotel facts read',
      );
      return { outcome };
    };
    if (!(await this.#linksOn())) return done('off');
    // The page first (stage 6, part 5h): a hotel still to be searched is searched now.
    await this.run(job, signal);
    const [row] = await this.db
      .select({
        id: hotelLinks.id,
        status: hotelLinks.bookingStatus,
        url: hotelLinks.bookingUrl,
        name: hotelLinks.name,
        country: hotelLinks.country,
        resort: hotelLinks.resort,
        stars: hotelLinks.stars,
      })
      .from(hotelLinks)
      .where(
        and(eq(hotelLinks.supplierId, job.supplierId), eq(hotelLinks.externalId, job.externalId)),
      )
      .limit(1);
    if (row === undefined) return done('no_row');
    const page = row.url;
    if (page === null || (row.status !== 'found' && row.status !== 'manual')) {
      return done('no_page');
    }
    const [kept] = await this.db
      .select({ status: hotelFacts.status, readAt: hotelFacts.readAt, page: hotelFacts.pageUrl })
      .from(hotelFacts)
      .where(and(eq(hotelFacts.hotelLinkId, row.id), eq(hotelFacts.source, 'booking')))
      .limit(1);
    if (kept !== undefined && kept.page === page && factsFresh(kept, new Date())) {
      return done('fresh');
    }
    const limited = await this.#limited(ahead, job.list === true);
    if (limited !== undefined) return done(limited);
    const searched = await this.#hotelOf(job, row);
    if (typeof searched === 'string') return done(`no_hotel:${searched}`);

    const model = aiModel(BOOKING_SEARCH_MODEL)!;
    const started = performance.now();
    const runId = await this.runs.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: model.id,
      effort: BOOKING_SEARCH_EFFORT,
      promptVersions: {},
      source: 'hotel_facts',
    });
    let answer: BookingFactsOutcome;
    try {
      answer = await this.finder.facts(searched.hotel, page, signal);
    } catch (error) {
      const code = error instanceof ModelError ? `model_${error.code}` : 'internal';
      await this.runs.fail(runId, 'failed', code, performance.now() - started);
      if (!(error instanceof ModelError)) throw error;
      return done(`failed:${code}`);
    }
    await this.runs.addResponse(runId, model, answer.usage);
    if (answer.searches > 0) await this.runs.addCost(runId, answer.searches * WEB_SEARCH_CALL_USD);
    if (answer.status === 'incomplete') {
      await this.runs.fail(runId, 'failed', 'incomplete', performance.now() - started);
      return done('failed:incomplete', { searches: answer.searches });
    }
    const check = checkFacts({
      answer: answer.answer,
      results: answer.results,
      pageUrl: page,
      hotel: searched.check,
      manual: row.status === 'manual',
    });
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    // What the search saw: the results (40 at most), the pieces of the page by the facts taken.
    const seen: HotelFactsSeen = {
      results: answer.results.slice(0, 40).map((result) => ({
        url: result.url.slice(0, 500),
        title: result.title === null ? null : result.title.slice(0, 200),
        own: bookingPageOf(result.url) === page,
      })),
      evidence: check.status === 'rejected' ? [] : check.evidence,
    };
    const values = {
      status: check.status,
      pageUrl: page,
      facts: check.status === 'found' ? check.facts : NO_FACTS,
      answer: answer.text.slice(0, 20_000),
      seen,
      readAt: new Date(),
    };
    await this.db
      .insert(hotelFacts)
      .values({ hotelLinkId: row.id, source: 'booking', ...values })
      .onConflictDoUpdate({ target: [hotelFacts.hotelLinkId, hotelFacts.source], set: values });
    if (check.status === 'rejected') {
      return done(`rejected:${check.reason}`, { searches: answer.searches });
    }
    return done(check.status, {
      searches: answer.searches,
      beach: check.facts.beachfront || check.facts.beach !== null,
      nearby: check.facts.nearby.length,
      amenities: check.facts.amenities.length,
      rooms: check.facts.rooms.length,
    });
  }

  /**
   * The answer of a customer's question about the hotel of `job` in the web (stage 10, part 90 —
   * the owner, 2026-12-10: «если там нет то в букинге, то в интернете. но без галлюцинаций»): one
   * pass of its own (`hotel_question`), within the daily limit of the searches and the whole daily
   * limit of the AI, as a search for a hotel shown to a customer; switched off with
   * `hotels.bookingLinks`. The quotes the results show word for word under their address only
   * (checkQuotes). The question is not logged: the customer's words.
   */
  async askWeb(
    job: HotelLinkJob,
    question: string,
    signal?: AbortSignal,
  ): Promise<{ outcome: string; quotes: WebQuote[] }> {
    const done = (
      outcome: string,
      quotes: WebQuote[] = [],
      fields: Record<string, unknown> = {},
    ) => {
      this.logger.info(
        {
          supplierId: job.supplierId,
          hotel: job.externalId,
          outcome,
          quotes: quotes.length,
          ...fields,
        },
        'hotel question searched',
      );
      return { outcome, quotes };
    };
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
    const [row] = await this.db
      .select({
        name: hotelLinks.name,
        country: hotelLinks.country,
        resort: hotelLinks.resort,
        stars: hotelLinks.stars,
      })
      .from(hotelLinks)
      .where(
        and(eq(hotelLinks.supplierId, job.supplierId), eq(hotelLinks.externalId, job.externalId)),
      )
      .limit(1);
    if (row === undefined) return done('no_row');
    const limited = await this.#limited(false);
    if (limited !== undefined) return done(limited);
    const searched = await this.#hotelOf(job, row);
    if (typeof searched === 'string') return done(`no_hotel:${searched}`);

    const model = aiModel(BOOKING_SEARCH_MODEL)!;
    const started = performance.now();
    const runId = await this.runs.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: model.id,
      effort: BOOKING_SEARCH_EFFORT,
      promptVersions: {},
      source: 'hotel_question',
    });
    let answer: WebAnswerOutcome;
    try {
      answer = await this.finder.answer(searched.hotel, question, signal);
    } catch (error) {
      const code = error instanceof ModelError ? `model_${error.code}` : 'internal';
      await this.runs.fail(runId, 'failed', code, performance.now() - started);
      if (!(error instanceof ModelError)) throw error;
      return done(`failed:${code}`);
    }
    await this.runs.addResponse(runId, model, answer.usage);
    if (answer.searches > 0) await this.runs.addCost(runId, answer.searches * WEB_SEARCH_CALL_USD);
    if (answer.status === 'incomplete') {
      await this.runs.fail(runId, 'failed', 'incomplete', performance.now() - started);
      return done('failed:incomplete', [], { searches: answer.searches });
    }
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    const quotes = checkQuotes(
      answer.quotes,
      answer.results,
      hotelNameWords(row.name ?? '').filter((word) => word.length > 3),
    );
    return done(quotes.length > 0 ? 'found' : 'none', quotes, {
      searches: answer.searches,
      said: answer.quotes.length,
    });
  }

  /**
   * Why no pass may start now: the passes of the searches and the reads today are as many as the
   * daily limit allows (`ahead` — half of it), or the AI's money of the day is spent; undefined —
   * it may. `list` — a search for a hotel of the list (stage 10, part 76): the money of the day only
   * up to half of the AI's limit, the other half is the bot's answers'.
   */
  async #limited(ahead: boolean, list = false): Promise<'limit' | 'budget' | undefined> {
    return linkSearchLimited(this.db, this.settings, { ahead, list });
  }

  /**
   * The hotel as the search goes by it — the catalog's names and place, the offer's words of it
   * otherwise — and as a page is checked against; why there is none.
   */
  async #hotelOf(
    job: HotelLinkJob,
    row: HotelRow,
  ): Promise<{ hotel: BookingSearchHotel; check: ReviewHotel } | 'no_name' | 'country_unknown'> {
    const [catalog] = await this.db
      .select({
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        country: supplierCountries.name,
        resort: supplierResorts.name,
      })
      .from(supplierHotels)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierHotels.supplierId),
          eq(supplierCountries.externalId, supplierHotels.countryExternalId),
        ),
      )
      .leftJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .where(
        and(
          eq(supplierHotels.supplierId, job.supplierId),
          eq(supplierHotels.externalId, job.externalId),
        ),
      )
      .limit(1);
    const name = catalog?.name ?? row.name;
    const country = catalog?.country ?? row.country;
    if (name === null || name === undefined) return 'no_name';
    const latinName = catalog?.latinName ?? null;
    const hotel: BookingSearchHotel = {
      names: [
        ...new Set(
          [hotelNameForAi(name), latinName, ...formerHotelNames(name)].filter(
            (other): other is string => other !== null && other.trim() !== '',
          ),
        ),
      ],
      country: country ?? '',
      resort: catalog?.resort ?? row.resort ?? null,
      stars: catalog === undefined ? row.stars : starsOf(catalog.stars ?? undefined),
    };
    const countryCode = countryCodeOf(hotel.country);
    if (countryCode === undefined) return 'country_unknown';
    return {
      hotel,
      check: { names: [...new Set([name, ...hotel.names])], country: hotel.country, countryCode },
    };
  }

  async #settle(
    job: HotelLinkJob,
    status: 'found' | 'rejected' | 'none',
    url: string | null,
    at: Date,
    rating?: ReviewRating,
  ): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({
        bookingStatus: status,
        bookingUrl: url,
        bookingCheckedAt: at,
        bookingSetBy: null,
        reviewScore: rating === undefined ? null : Math.round(rating.score * 10),
        reviewCount: rating?.reviews ?? null,
      })
      .where(
        and(
          eq(hotelLinks.supplierId, job.supplierId),
          eq(hotelLinks.externalId, job.externalId),
          eq(hotelLinks.bookingStatus, 'pending'),
        ),
      );
  }
}
