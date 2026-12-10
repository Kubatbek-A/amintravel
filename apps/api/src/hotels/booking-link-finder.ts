import { Inject, Injectable } from '@nestjs/common';
import type { ResponseOutputMessage, ResponseUsage } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { plain } from '../ai/ai-format.js';
import { MODEL_CLIENT, type ModelClient, type ModelRequest } from '../ai/model-client.js';
import { type FactsAnswer, FactsAnswerSchema } from './hotel-facts.js';
import { type WebQuote, WebAnswerSchema } from './web-answer.js';
import type { ReviewSite, SearchResultPage } from './review-page.js';

/*
 * The search of the page of a hotel at Booking.com (stage 6, part 5c; part 5h): one
 * request to OpenAI's Responses API with the built-in web search limited to the site, the answer
 * in a fixed JSON form, the results the search saw (their addresses and titles) with it. Code of
 * the worker on the key of the worker — not a tool of the model of the conversations («AI не
 * должен напрямую обращаться к внешним API»). What it answers is data: HotelLinkSearch checks it
 * (pickReviewPage) before anything is kept. Stage 10, part 52: the facts of the hotel of its page
 * found (`facts`), the same way — checkFacts keeps of them what the page says.
 */

/** The model of the search: the cheapest; the reasoning low — the task is narrow. */
export const BOOKING_SEARCH_MODEL = 'gpt-6-luna';
export const BOOKING_SEARCH_EFFORT = 'low';
/** The answer is a short JSON; the low reasoning before it fits too. */
const BOOKING_MAX_OUTPUT_TOKENS = 2_000;
/** The facts are longer: the lists of the facilities and the rooms (the probes: about 500 tokens). */
const FACTS_MAX_OUTPUT_TOKENS = 4_000;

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

/**
 * The read of the facts (stage 10, part 52; the probes of the coordinator of 01.12.2026: a search
 * by the name gives the page's text, «open this page» gives nothing).
 */
const FACTS_INSTRUCTIONS =
  'Search booking.com for the given page of this hotel: by its name with its town, and with words like "beach", "nearby", "airport", "facilities", "rooms". Read only what the search results show of that page of this very hotel (any language version of it), never another hotel\'s page, never your own knowledge. Answer JSON: beachfront — true when the page marks the hotel as beachfront, false when it gives a distance to the beach instead, null when it says neither; beach_distance, center_distance, airport_distance — the distance as the page writes it, the number with its unit ("150 metres from Patong Beach", "Phuket International Airport 22 mi", "15-minute walk"), null when not written; nearby — the places of "What\'s nearby" or "Hotel surroundings" with the distance as written (null when none), 8 at most; amenities — the main facilities as written, 15 at most; rooms — the room types as written, with the size and the view when written (else null); built — the year it was built or renovated as written, null when not written. Copy the words of the page; leave out what it does not say.';

/**
 * The answer of a customer's question about a hotel in the web (stage 10, part 90): quotes copied
 * word for word with their addresses — the code keeps only those the results show (checkQuotes).
 */
const WEB_INSTRUCTIONS =
  'Search the web for the answer to the question about this hotel. Look first at the official site of the hotel, then at the official site of the place the question is about (a park, a beach, an attraction), then at other pages about this very hotel. Answer JSON: quotes — at most 3 sentences that answer the question, each copied word for word from the text of a search result you saw (no change, no translation, no summary), with url — the address of that result; an empty list when no result answers it. Never your own knowledge, never a page of another hotel.';
/** The answer is short; the low reasoning before it fits too. */
const WEB_MAX_OUTPUT_TOKENS = 2_000;
const WEB_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'hotel_question',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      quotes: {
        type: 'array',
        items: {
          type: 'object',
          properties: { text: { type: 'string' }, url: { type: 'string' } },
          required: ['text', 'url'],
          additionalProperties: false,
        },
      },
    },
    required: ['quotes'],
    additionalProperties: false,
  },
} as const;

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

const nullableText = { type: ['string', 'null'] } as const;
/** The form of the facts (stage 10, part 52): every field, null or empty when the page says none. */
const FACTS_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'hotel_facts',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      beachfront: { type: ['boolean', 'null'] },
      beach_distance: nullableText,
      center_distance: nullableText,
      airport_distance: nullableText,
      nearby: {
        type: 'array',
        items: {
          type: 'object',
          properties: { place: { type: 'string' }, distance: nullableText },
          required: ['place', 'distance'],
          additionalProperties: false,
        },
      },
      amenities: { type: 'array', items: { type: 'string' } },
      rooms: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: { type: 'string' }, size: nullableText, view: nullableText },
          required: ['name', 'size', 'view'],
          additionalProperties: false,
        },
      },
      built: nullableText,
    },
    required: [
      'beachfront',
      'beach_distance',
      'center_distance',
      'airport_distance',
      'nearby',
      'amenities',
      'rooms',
      'built',
    ],
    additionalProperties: false,
  },
} as const;

/** What of the text of a result is kept: the rating of the guests is near its head. */
const SNIPPET_MAX = 4_000;
/** The text of a result read for the facts: all of it (the probes: 20–46 thousand characters a hotel). */
const FACTS_SNIPPET_MAX = 50_000;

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

/** The results a call of the read of the facts saw, each with its whole text (any length). */
const FactsCallSchema = z.object({
  results: z
    .array(
      z
        .object({
          url: z.string().max(2_000),
          title: z.string().nullish().catch(null),
          snippet: z.string().nullish().catch(null),
        })
        .loose(),
    )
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

/**
 * What the read of the facts gave (stage 10, part 52): the answer read (data, checkFacts decides),
 * its text as it came, the results the search saw with their texts, the tokens and the searches.
 */
export type BookingFactsOutcome = {
  usage: ResponseUsage | undefined;
  searches: number;
} & (
  | { status: 'answered'; answer: FactsAnswer; text: string; results: SearchResultPage[] }
  | { status: 'incomplete' }
);

/** What the search of an answer gave (stage 10, part 90): the quotes said (data), the results seen. */
export type WebAnswerOutcome = {
  usage: ResponseUsage | undefined;
  searches: number;
} & (
  { status: 'answered'; quotes: WebQuote[]; results: SearchResultPage[] } | { status: 'incomplete' }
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
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: BOOKING_MAX_OUTPUT_TOKENS,
      instructions: instructionsFor(site),
      input: hotelInput(hotel),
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
    const text = answerText(response.output);
    const answer = BookingAnswerSchema.safeParse(jsonOf(text));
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

  /**
   * The facts of the hotel of `page` (stage 10, part 52): one request, the search of booking.com
   * with the most of the text of each result (`search_context_size: 'high'`); in the input — the
   * page, the names and the place of the hotel, nothing of a customer. Throws ModelError as the
   * client does.
   */
  async facts(
    hotel: BookingSearchHotel,
    page: string,
    signal?: AbortSignal,
  ): Promise<BookingFactsOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: FACTS_MAX_OUTPUT_TOKENS,
      instructions: FACTS_INSTRUCTIONS,
      input: `Страница: ${plain(page, 500)}. ${hotelInput(hotel)}`,
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: [REVIEW_SITE_DOMAINS.booking] },
          search_context_size: 'high',
        },
      ],
      tool_choice: 'auto',
      include: ['web_search_call.results'],
      text: { format: FACTS_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const calls = response.output.filter((item) => item.type === 'web_search_call');
    const base = { usage: response.usage, searches: calls.length };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const text = answerText(response.output);
    const answer = FactsAnswerSchema.safeParse(jsonOf(text));
    if (text === undefined || !answer.success) return { ...base, status: 'incomplete' };
    const results: SearchResultPage[] = [];
    for (const call of calls) {
      const seen = FactsCallSchema.safeParse(call);
      if (!seen.success) continue;
      for (const result of seen.data.results ?? []) {
        results.push({
          url: result.url,
          title: result.title ?? null,
          snippet: result.snippet?.slice(0, FACTS_SNIPPET_MAX) ?? null,
        });
      }
    }
    return { ...base, status: 'answered', answer: answer.data, text, results };
  }

  /**
   * The answer of a question about the hotel in the web (stage 10, part 90): one request, the web
   * search without a limit of the site; in the input — the names and the place of the hotel and the
   * question in the bot's words, nothing of a customer. Throws ModelError as the client does.
   */
  async answer(
    hotel: BookingSearchHotel,
    question: string,
    signal?: AbortSignal,
  ): Promise<WebAnswerOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: WEB_MAX_OUTPUT_TOKENS,
      instructions: WEB_INSTRUCTIONS,
      input: `Вопрос: ${plain(question, 300)}. ${hotelInput(hotel)}`,
      tools: [{ type: 'web_search', search_context_size: 'medium' }],
      tool_choice: 'auto',
      include: ['web_search_call.results'],
      text: { format: WEB_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const calls = response.output.filter((item) => item.type === 'web_search_call');
    const base = { usage: response.usage, searches: calls.length };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const answer = WebAnswerSchema.safeParse(jsonOf(answerText(response.output)));
    if (!answer.success) return { ...base, status: 'incomplete' };
    const results: SearchResultPage[] = [];
    for (const call of calls) {
      const seen = FactsCallSchema.safeParse(call);
      if (!seen.success) continue;
      for (const result of seen.data.results ?? []) {
        results.push({
          url: result.url,
          title: result.title ?? null,
          snippet: result.snippet?.slice(0, FACTS_SNIPPET_MAX) ?? null,
        });
      }
    }
    return { ...base, status: 'answered', quotes: answer.data.quotes, results };
  }
}

/** The names and the place of the hotel as the search reads them. */
function hotelInput(hotel: BookingSearchHotel): string {
  const [name, ...others] = hotel.names;
  return [
    `Отель: ${plain(name ?? '', 200)}.`,
    others.length === 0
      ? ''
      : ` Другие названия: ${others.map((other) => plain(other, 200)).join('; ')}.`,
    ` Страна: ${plain(hotel.country, 100)}.`,
    hotel.resort === null ? '' : ` Курорт: ${plain(hotel.resort, 100)}.`,
    hotel.stars === null ? '' : ` Категория: ${hotel.stars}*.`,
  ].join('');
}

/** The text of the model's message; undefined — none. */
function answerText(output: readonly { type: string }[]): string | undefined {
  const message = output.find((item): item is ResponseOutputMessage => item.type === 'message');
  return message?.content.find((part) => part.type === 'output_text')?.text;
}

/** The JSON of a text; undefined — not JSON. */
function jsonOf(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
