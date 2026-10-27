import { Inject, Injectable } from '@nestjs/common';
import type { ResponseOutputMessage, ResponseUsage } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { plain } from '../ai/ai-format.js';
import { MODEL_CLIENT, type ModelClient, type ModelRequest } from '../ai/model-client.js';

/*
 * The search of the page of a hotel at Booking.com (stage 6, part 5c; the owner's decision 3):
 * one request to OpenAI's Responses API with the built-in web search limited to booking.com, the
 * answer in a fixed JSON form. Code of the worker on the key of the worker — not a tool of the
 * model of the conversations («AI не должен напрямую обращаться к внешним API»). What it answers
 * is data: HotelLinkSearch checks it (booking-url.ts) before anything is kept.
 */

/** The model of the search: the cheapest; the reasoning low — the task is narrow. */
export const BOOKING_SEARCH_MODEL = 'gpt-6-luna';
export const BOOKING_SEARCH_EFFORT = 'low';
/** The answer is a short JSON: no room for an essay. */
const BOOKING_MAX_OUTPUT_TOKENS = 400;

const BOOKING_INSTRUCTIONS = `Найди страницу отеля на сайте booking.com. Ответь JSON по схеме: url — адрес страницы отеля на booking.com вида https://www.booking.com/hotel/<страна>/<название>.html, если ты уверен, что это тот же отель (название, страна и курорт совпадают); иначе null. hotel_name — название отеля на найденной странице или null. Не выдумывай адрес: только найденный поиском.`;

const BOOKING_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'booking_link',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      url: { type: ['string', 'null'] },
      hotel_name: { type: ['string', 'null'] },
    },
    required: ['url', 'hotel_name'],
    additionalProperties: false,
  },
} as const;

const BookingAnswerSchema = z.object({
  url: z.string().max(1_000).nullable(),
  hotel_name: z.string().max(200).nullable(),
});

/** The hotel to look for: its name and place as the catalog has them (no customer's data). */
export interface BookingSearchHotel {
  name: string;
  country: string;
  resort: string | null;
  stars: number | null;
}

/** What the search gave: the model's answer (data), the tokens and the web searches it took. */
export type BookingSearchOutcome = {
  usage: ResponseUsage | undefined;
  /** `web_search_call` items of the response: each one is billed. */
  searches: number;
} & (
  { status: 'answered'; url: string | null; hotelName: string | null } | { status: 'incomplete' }
);

@Injectable()
export class BookingLinkFinder {
  constructor(@Inject(MODEL_CLIENT) private readonly model: ModelClient) {}

  /** Asks once; throws ModelError as the client does. */
  async find(hotel: BookingSearchHotel, signal?: AbortSignal): Promise<BookingSearchOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: BOOKING_MAX_OUTPUT_TOKENS,
      instructions: BOOKING_INSTRUCTIONS,
      input: [
        `Отель: ${plain(hotel.name, 200)}. Страна: ${plain(hotel.country, 100)}.`,
        hotel.resort === null ? '' : ` Курорт: ${plain(hotel.resort, 100)}.`,
        hotel.stars === null ? '' : ` Категория: ${hotel.stars}*.`,
      ].join(''),
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: ['booking.com'] },
          search_context_size: 'low',
        },
      ],
      tool_choice: 'auto',
      text: { format: BOOKING_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const searches = response.output.filter((item) => item.type === 'web_search_call').length;
    const base = { usage: response.usage, searches };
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
    return { ...base, status: 'answered', url: answer.data.url, hotelName: answer.data.hotel_name };
  }
}
