import { aiModel, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import { AiRunLog, bishkekDayStart } from '../ai/ai-run-log.js';
import { formerHotelNames, hotelNameForAi } from '../ai/ai-format.js';
import { spentSince } from '../ai/daily-spend.js';
import { ModelError } from '../ai/model-client.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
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
  BookingLinkFinder,
  type BookingSearchHotel,
  type BookingSearchOutcome,
} from './booking-link-finder.js';
import { countryCodeOf } from './booking-url.js';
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

/**
 * The job `hotel.link` (stage 6, part 5c; part 5h): the search of the page of one hotel with the
 * reviews of its guests at Booking.com (part 5i: Booking.com only) — once a hotel: a row of `hotel_links`
 * left `pending`, within the daily limit of searches (`hotels.bookingDailyLimit`: passes of
 * `ai_runs` with `source` 'hotel_link' today, failed ones included) and the daily limit of the AI
 * (`ai.dailyBudgetUsd`). The pass is a row of `ai_runs`: the tokens at the prices of the model,
 * plus WEB_SEARCH_CALL_USD per web search, of both sites. The page is chosen by the code from the
 * results the search saw (pickReviewPage): `found` goes to the customers at once (`booking_url`
 * keeps the page of either site), `rejected` and `none` end the search for good (a manager may set
 * a link); a pass cut short, a failure of the model, a limit leave the row `pending` — it is asked
 * for again when the hotel is shown again.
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

  /** The passes running in this process, by `hotelJobKey`: a hotel is searched once at a time. */
  readonly #running = new Map<string, Promise<{ outcome: string }>>();

  run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    const key = hotelJobKey(job);
    const running = this.#running.get(key);
    if (running !== undefined) return running;
    const pass = this.#run(job, signal).finally(() => this.#running.delete(key));
    this.#running.set(key, pass);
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
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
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
    const dayStart = bishkekDayStart(new Date());
    const [today] = await this.db
      .select({ searches: count() })
      .from(aiRuns)
      .where(and(eq(aiRuns.source, 'hotel_link'), gte(aiRuns.createdAt, dayStart)));
    if ((today?.searches ?? 0) >= (await this.settings.get('hotels.bookingDailyLimit')))
      return done('limit');
    if ((await spentSince(this.db, dayStart)) >= (await this.settings.get('ai.dailyBudgetUsd')))
      return done('budget');

    // The hotel as the catalog has it; the offer's words of it otherwise.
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
    if (name === null || name === undefined) return done('no_name');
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
    const checkedAt = new Date();
    const countryCode = countryCodeOf(hotel.country);
    // Booking.com only (the owner, 2026-11-02: «trip.com не нужен. только букинг»); a country
    // without its code cannot be checked there.
    if (countryCode === undefined) {
      await this.#settle(job, 'rejected', null, checkedAt);
      return done('rejected:country_unknown');
    }
    const sites: ReviewSite[] = ['booking'];
    const check: ReviewHotel = {
      names: [...new Set([name, ...hotel.names])],
      country: hotel.country,
      countryCode,
    };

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
