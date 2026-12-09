import * as z from 'zod';

/*
 * The agency's hotels (stage 10, part 1; the owner's lists of 2026-11-17): the hotels and the
 * chains the managers advise first in Turkey, the Emirates, Thailand and Vietnam. The AI's list of
 * a search gives them up to `search.priorityPlaces` places (pickOffers), puts those advised last at
 * its end, leaves out a hotel for adults only when a child of the party is younger, and the model
 * reads the agency's note of each as data, never as instructions. The «AI» section edits the list
 * (administrators only). The kinds, the segments and the limits are the API's table's own (a test
 * checks they agree).
 */

/** A hotel, or a chain: every hotel of the country whose name begins with the chain's words. */
export const PRIORITY_HOTEL_KINDS = ['hotel', 'chain'] as const;
export type PriorityHotelKind = (typeof PRIORITY_HOTEL_KINDS)[number];
/** The segment the owner's list names: budget, middle and above, premium, luxury. */
export const PRIORITY_HOTEL_SEGMENTS = ['budget', 'middle', 'premium', 'lux'] as const;
export type PriorityHotelSegment = (typeof PRIORITY_HOTEL_SEGMENTS)[number];
/** Which of the agency's hotels: advised first, in the list, advised last. */
export const PRIORITY_HOTEL_MARKS = ['first', 'listed', 'last'] as const;
export type PriorityHotelMark = (typeof PRIORITY_HOTEL_MARKS)[number];

/** The longest country, resort, name (and other name) and note, in characters. */
export const PRIORITY_HOTEL_COUNTRY_MAX = 60;
export const PRIORITY_HOTEL_RESORT_MAX = 100;
export const PRIORITY_HOTEL_NAME_MAX = 150;
export const PRIORITY_HOTEL_NOTE_MAX = 200;
/** Other names of a hotel at most («ex. …»). */
export const PRIORITY_HOTEL_ALIASES_MAX = 5;
/** The age a hotel for adults only takes guests from: 1 to 21. */
export const PRIORITY_HOTEL_AGE_MIN = 1;
export const PRIORITY_HOTEL_AGE_MAX = 21;
/**
 * The line of the beach of a hotel (stage 10, part 7; the agency's correction 3 — «в первую очередь
 * отели ближе к пляжу»): 1 — the first, 2 — the second, 3 — the third and farther. The suppliers
 * give no distance to the beach: the agency's list is where it is. A hotel's only, never a chain's.
 */
export const PRIORITY_HOTEL_BEACH_LINES = [1, 2, 3] as const;
/** Rows on a page of the list. */
export const PRIORITY_HOTELS_PAGE_SIZE = 100;

const Iso = z.iso.datetime({ offset: true });
const notOnlySpaces = (text: string) => text.trim() !== '';
const Line = (max: number) =>
  z.string().max(max).refine(notOnlySpaces, { message: 'Not only spaces' });

/**
 * Where the reading of the photos of Booking.com is with a hotel of the list (stage 10, part 82 —
 * the owner: «а какие отели и где уже готовы?»), for the hotels (not chains) switched on of the
 * countries read, as the block «Чтение фото с Booking» counts them: `read` — its page read, the
 * next reading later; `waiting` — its page known, due to be read (never read, or due again);
 * `failed` — the last reading of its page did not succeed, the next one later; `searching` — its
 * page at Booking.com still to be searched; `not_found` — searched, no page; `unmatched` — no
 * hotel of the suppliers' catalogs matches it (nothing to search by).
 */
export const PRIORITY_HOTEL_READING_STATES = [
  'read',
  'waiting',
  'failed',
  'searching',
  'not_found',
  'unmatched',
] as const;
export type PriorityHotelReadingState = (typeof PRIORITY_HOTEL_READING_STATES)[number];

/**
 * The reading of Booking.com of a hotel of the list (stage 10, part 82): its state, its photos not
 * hidden and its types of rooms kept, when its page was last read well and last tried (null —
 * never).
 */
export const PriorityHotelReadingSchema = z.object({
  state: z.enum(PRIORITY_HOTEL_READING_STATES),
  photos: z.int().min(0),
  rooms: z.int().min(0),
  readAt: Iso.nullable(),
  attemptedAt: Iso.nullable(),
});
export type PriorityHotelReading = z.infer<typeof PriorityHotelReadingSchema>;

/** A row of the list, with how many hotels of the suppliers' catalogs it matches. */
export const PriorityHotelSchema = z.object({
  id: z.uuid(),
  country: z.string(),
  /** The resort or the area, for the list only: the search does not match by it. */
  resort: z.string().nullable(),
  name: z.string(),
  kind: z.enum(PRIORITY_HOTEL_KINDS),
  /** Other names of the hotel («ex. …»): matched as its name is. */
  aliases: z.array(z.string()),
  segment: z.enum(PRIORITY_HOTEL_SEGMENTS).nullable(),
  /** Advised first (⭐, ✔️ of the owner's lists). */
  first: z.boolean(),
  /** Advised last: old, or the last resort. Never with `first`. */
  last: z.boolean(),
  /** Adults only, from this age; null — anyone. */
  adultsOnlyFrom: z.int().nullable(),
  /** The line of the beach (PRIORITY_HOTEL_BEACH_LINES); null — not known. */
  beachLine: z.int().nullable(),
  /** For the managers and the model: what the agency says of it. */
  note: z.string().nullable(),
  /** Whether the search and the AI read it. */
  active: z.boolean(),
  /** Hotels of the suppliers' catalogs of its country that match it: 0 — none found. */
  found: z.int().min(0),
  /**
   * The reading of Booking.com of the hotel (stage 10, part 82); null — none (a chain, switched
   * off, a country not read); absent — a server of before.
   */
  reading: PriorityHotelReadingSchema.nullable().optional(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type PriorityHotel = z.infer<typeof PriorityHotelSchema>;

/**
 * Body of `POST /api/priority-hotels` and `PUT /api/priority-hotels/:id`: the row as it should be.
 * The API cleans the texts (one line each; an empty resort or note is none, empty other names go).
 */
export const PriorityHotelInputSchema = z
  .strictObject({
    country: Line(PRIORITY_HOTEL_COUNTRY_MAX),
    resort: z.string().max(PRIORITY_HOTEL_RESORT_MAX).nullable().default(null),
    name: Line(PRIORITY_HOTEL_NAME_MAX),
    kind: z.enum(PRIORITY_HOTEL_KINDS).default('hotel'),
    aliases: z
      .array(z.string().max(PRIORITY_HOTEL_NAME_MAX))
      .max(PRIORITY_HOTEL_ALIASES_MAX)
      .default([]),
    segment: z.enum(PRIORITY_HOTEL_SEGMENTS).nullable().default(null),
    first: z.boolean().default(false),
    last: z.boolean().default(false),
    adultsOnlyFrom: z
      .int()
      .min(PRIORITY_HOTEL_AGE_MIN)
      .max(PRIORITY_HOTEL_AGE_MAX)
      .nullable()
      .default(null),
    beachLine: z
      .int()
      .min(PRIORITY_HOTEL_BEACH_LINES[0])
      .max(PRIORITY_HOTEL_BEACH_LINES.at(-1)!)
      .nullable()
      .default(null),
    note: z.string().max(PRIORITY_HOTEL_NOTE_MAX).nullable().default(null),
    active: z.boolean().default(true),
  })
  .refine((hotel) => !(hotel.first && hotel.last), {
    message: 'Advised first and last at once',
    path: ['last'],
  })
  .refine((hotel) => hotel.kind === 'hotel' || hotel.beachLine === null, {
    message: 'A chain has no line of the beach',
    path: ['beachLine'],
  });
export type PriorityHotelInput = z.infer<typeof PriorityHotelInputSchema>;

/**
 * Query of `GET /api/priority-hotels`: words of a name, another name or a note; a country; a mark;
 * switched on or off; the state of the reading of Booking.com (stage 10, part 82); the rows from
 * `offset`, by country, resort and name.
 */
export const PriorityHotelListQuerySchema = z.object({
  q: z.string().max(PRIORITY_HOTEL_NAME_MAX).optional(),
  country: z.string().max(PRIORITY_HOTEL_COUNTRY_MAX).optional(),
  mark: z.enum(PRIORITY_HOTEL_MARKS).optional(),
  active: z.stringbool().optional(),
  /** Only the hotels of this state of the reading of Booking.com (stage 10, part 82). */
  reading: z.enum(PRIORITY_HOTEL_READING_STATES).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
});
export type PriorityHotelListQuery = z.infer<typeof PriorityHotelListQuerySchema>;

/** Response of `GET /api/priority-hotels`. */
export const PriorityHotelListResponseSchema = z.object({
  hotels: z.array(PriorityHotelSchema),
  /** Rows of the filter in all. */
  total: z.int().min(0),
  /** Pass as `offset` for the next page; null when there is none. */
  nextOffset: z.int().nullable(),
  /** Every country of the list, for the filter. */
  countries: z.array(z.string()),
});
export type PriorityHotelListResponse = z.infer<typeof PriorityHotelListResponseSchema>;

/** `code` values of ApiError the routes answer with. The admin panel translates by code. */
export const PriorityHotelErrorCode = {
  /** 404: no row with this id. */
  notFound: 'PRIORITY_HOTEL_NOT_FOUND',
  /** 409: the country has a row of this name already. */
  exists: 'PRIORITY_HOTEL_EXISTS',
} as const;
