import { Inject, Injectable } from '@nestjs/common';
import type { ResponseOutputMessage, ResponseUsage } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { plain } from '../ai/ai-format.js';
import { MODEL_CLIENT, type ModelClient, type ModelRequest } from '../ai/model-client.js';
import type { ReviewSite, SearchResultPage } from './review-page.js';

/*
 * The search of the page of a hotel at Booking.com (stage 6, part 5c; part 5h): one
 * request to OpenAI's Responses API with the built-in web search limited to the site, the answer
 * in a fixed JSON form, the results the search saw (their addresses and titles) with it. Code of
 * the worker on the key of the worker — not a tool of the model of the conversations («AI не
 * должен напрямую обращаться к внешним API»). What it answers is data: HotelLinkSearch checks it
 * (pickReviewPage) before anything is kept.
 */

/** The model of the search: the cheapest; the reasoning low — the task is narrow. */
export const BOOKING_SEARCH_MODEL = 'gpt-6-luna';
export const BOOKING_SEARCH_EFFORT = 'low';
/** The answer is a short JSON; the low reasoning before it fits too. */
const BOOKING_MAX_OUTPUT_TOKENS = 2_000;

/**
 * The sites of the reviews (stage 6, part 5h). Trip.com is not searched since part 5i (the owner:
 * «trip.com не нужен. только букинг»): its parsing stays for the reviews of what was kept.
 */
export const REVIEW_SITE_DOMAINS: Readonly<Record<ReviewSite, string>> = {
  booking: 'booking.com',
  trip: 'trip.com',
};

const instructionsFor = (site: ReviewSite): string =>
  `Find the page of this hotel on ${REVIEW_SITE_DOMAINS[site]}. Search several ways: the name as given, the name without the town, the town with the key words of the name, a former name; a hotel in China may be listed under its pinyin or another English name. Answer JSON: url — the page of this very hotel (the same name, town and country) on ${REVIEW_SITE_DOMAINS[site]} that you saw in the search results; null when you are not sure. Never a list of hotels, never an address you did not see.`;

const BOOKING_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'review_link',
  strict: true,
  schema: {
    type: 'object',
    properties: { url: { type: ['string', 'null'] } },
    required: ['url'],
    additionalProperties: false,
  },
} as const;

/** What of the text of a result is kept: the rating of the guests is near its head. */
const SNIPPET_MAX = 4_000;

const BookingAnswerSchema = z.object({ url: z.string().max(1_000).nullable() });

/** What a web search call says it saw, read leniently: `results` (address, title, text), `action.sources`. */
const SearchCallSchema = z.object({
  results: z
    .array(
      z
        .object({
          url: z.string().max(2_000),
          title: z.string().max(500).nullish(),
          snippet: z.string().max(50_000).nullish(),
        })
        .loose(),
    )
    .nullish()
    .catch(undefined),
  action: z
    .object({ sources: z.array(z.object({ url: z.string().max(2_000) }).loose()).nullish() })
    .loose()
    .nullish()
    .catch(undefined),
});

/** The hotel to look for: its names and place as the catalog has them (no customer's data). */
export interface BookingSearchHotel {
  /** The catalog's name first, then its Latin and former ones. */
  names: readonly string[];
  country: string;
  resort: string | null;
  stars: number | null;
}

/** What the search gave: the model's pick (data), the pages the search saw, the tokens and the searches. */
export type BookingSearchOutcome = {
  usage: ResponseUsage | undefined;
  /** `web_search_call` items of the response: each one is billed. */
  searches: number;
} & (
  | { status: 'answered'; picked: string | null; results: SearchResultPage[] }
  | { status: 'incomplete' }
);

@Injectable()
export class BookingLinkFinder {
  constructor(@Inject(MODEL_CLIENT) private readonly model: ModelClient) {}

  /** Asks once at `site`; throws ModelError as the client does. */
  async find(
    hotel: BookingSearchHotel,
    site: ReviewSite,
    signal?: AbortSignal,
  ): Promise<BookingSearchOutcome> {
    const [name, ...others] = hotel.names;
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: BOOKING_MAX_OUTPUT_TOKENS,
      instructions: instructionsFor(site),
      input: [
        `Отель: ${plain(name ?? '', 200)}.`,
        others.length === 0
          ? ''
          : ` Другие названия: ${others.map((other) => plain(other, 200)).join('; ')}.`,
        ` Страна: ${plain(hotel.country, 100)}.`,
        hotel.resort === null ? '' : ` Курорт: ${plain(hotel.resort, 100)}.`,
        hotel.stars === null ? '' : ` Категория: ${hotel.stars}*.`,
      ].join(''),
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: [REVIEW_SITE_DOMAINS[site]] },
          search_context_size: 'medium',
        },
      ],
      tool_choice: 'auto',
      include: ['web_search_call.results', 'web_search_call.action.sources'],
      text: { format: BOOKING_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const calls = response.output.filter((item) => item.type === 'web_search_call');
    const base = { usage: response.usage, searches: calls.length };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const message = response.output.find(
      (item): item is ResponseOutputMessage => item.type === 'message',
    );
    const text = message?.content.find((part) => part.type === 'output_text')?.text;
    if (text === undefined) return { ...base, status: 'incomplete' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ...base, status: 'incomplete' };
    }
    const answer = BookingAnswerSchema.safeParse(parsed);
    if (!answer.success) return { ...base, status: 'incomplete' };
    const results: SearchResultPage[] = [];
    for (const call of calls) {
      const seen = SearchCallSchema.safeParse(call);
      if (!seen.success) continue;
      for (const result of seen.data.results ?? []) {
        results.push({
          url: result.url,
          title: result.title ?? null,
          snippet: result.snippet?.slice(0, SNIPPET_MAX) ?? null,
        });
      }
      for (const source of seen.data.action?.sources ?? []) {
        results.push({ url: source.url, title: null });
      }
    }
    return { ...base, status: 'answered', picked: answer.data.url, results };
  }
}
