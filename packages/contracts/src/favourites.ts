import * as z from 'zod';
import { OfferDetailsSchema } from './offer-details.js';
import {
  PANEL_FLIGHT_KINDS,
  PanelChargesSchema,
  SearchPanelRequestSchema,
} from './search-panel.js';
import { SearchQuerySchema } from './search.js';

/*
 * «Избранное» (stage 10, part 63 — the task 8 of the owner, 2026-12-07): the searches and the tours
 * a manager saved, their own — nobody else sees them, an administrator neither. A search keeps the
 * parameters of the form (never its results: the prices age); a tour keeps a snapshot of the
 * variant, so it stays when its search is cleaned up after 30 days. Only a link to the customer is
 * kept, never their name or number.
 */

/** At most this many saved tours and searches of a manager (the task, point 9). */
export const FAVOURITE_TOURS_MAX = 200;
export const FAVOURITE_SEARCHES_MAX = 50;
/** A saved tour whose departure passed this many days ago goes by itself (the task, point 9). */
export const FAVOURITE_TOUR_KEEP_DAYS = 30;
export const FAVOURITE_NOTE_MAX = 200;
export const FAVOURITE_SEARCH_NAME_MAX = 80;

const Iso = z.iso.datetime({ offset: true });
const Id = z.uuid().transform((id) => id.toLowerCase());
const NoteSchema = z
  .string()
  .trim()
  .max(FAVOURITE_NOTE_MAX)
  .refine((text) => !text.includes('\u0000'));
const NameSchema = z
  .string()
  .trim()
  .min(1)
  .max(FAVOURITE_SEARCH_NAME_MAX)
  .refine((text) => !text.includes('\u0000'));

/**
 * The customer of a saved search or tour, read from the customer when asked (never a copy): what
 * the admin panel names them by.
 */
export const FavouriteCustomerSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  manualName: z.string().nullable(),
  contactName: z.string().nullable(),
  whatsappName: z.string().nullable(),
  phone: z.string().nullable(),
});
export type FavouriteCustomer = z.infer<typeof FavouriteCustomerSchema>;

/** What the page of the search knew of the variant when it was saved; each may be unknown. */
export const FavouriteTourContextSchema = z.object({
  /** The first photo of the hotel (`https://` only; another — not kept, the tour is saved). */
  photo: z
    .url({ protocol: /^https$/ })
    .max(1_000)
    .nullable()
    .optional()
    .catch(null),
  beachLine: z.int().min(1).max(3).nullable().optional(),
  flightKind: z.enum(PANEL_FLIGHT_KINDS).nullable().optional(),
  charges: PanelChargesSchema.nullable().optional(),
});
export type FavouriteTourContext = z.infer<typeof FavouriteTourContextSchema>;

/** Body of `POST /api/favourites/tours`: the variant of a search, saved again — the one saved. */
export const FavouriteTourCreateSchema = z.strictObject({
  offerId: Id,
  customerId: Id.nullable().optional(),
  note: NoteSchema.optional(),
  context: FavouriteTourContextSchema.optional(),
});
export type FavouriteTourCreate = z.infer<typeof FavouriteTourCreateSchema>;

/** Body of `PATCH /api/favourites/tours/:id`: the note, the customer (null — none). */
export const FavouriteTourChangeSchema = z.strictObject({
  note: NoteSchema.optional(),
  customerId: Id.nullable().optional(),
});
export type FavouriteTourChange = z.infer<typeof FavouriteTourChangeSchema>;

/** A saved tour: the card of the variant as it was saved, and what is known of it now. */
export const FavouriteTourViewSchema = z.object({
  id: z.uuid(),
  savedAt: Iso,
  note: z.string(),
  customer: FavouriteCustomerSchema.nullable(),
  /** The variant is still among the offers of its search; false — only the snapshot is left. */
  live: z.boolean(),
  offer: OfferDetailsSchema,
  /** The request of its search: the city and country of the departure, «Искать похожие». */
  query: SearchQuerySchema.nullable(),
  photo: z.string().nullable(),
  beachLine: z.int().nullable(),
  flightKind: z.enum(PANEL_FLIGHT_KINDS).nullable(),
  charges: PanelChargesSchema.nullable(),
});
export type FavouriteTourView = z.infer<typeof FavouriteTourViewSchema>;

/** Response of `GET /api/favourites/tours`: newest first. */
export const FavouriteToursResponseSchema = z.object({ tours: z.array(FavouriteTourViewSchema) });
export type FavouriteToursResponse = z.infer<typeof FavouriteToursResponseSchema>;

/** Query of the lists: the favourites of one customer (the card of the customer). */
export const FavouritesQuerySchema = z.object({ customerId: Id.optional() });
export type FavouritesQuery = z.infer<typeof FavouritesQuerySchema>;

/** Body of `POST /api/favourites/tours/client-text`: «Скопировать шаблон» of saved tours. */
export const FavouriteClientTextRequestSchema = z.strictObject({
  ids: z.array(Id).min(1).max(5),
  /** The blocks of the hotels alone, without the head (stage 10, part 69: «только отель»). */
  hotelsOnly: z.boolean().optional(),
});
export type FavouriteClientTextRequest = z.infer<typeof FavouriteClientTextRequestSchema>;

/** What a search saved keeps: the body of the search, without what belongs to one run of it. */
export const FavouriteSearchParamsSchema = SearchPanelRequestSchema.omit({
  more: true,
  progressId: true,
});
export type FavouriteSearchParams = z.infer<typeof FavouriteSearchParamsSchema>;
export type FavouriteSearchParamsInput = z.input<typeof FavouriteSearchParamsSchema>;

/** Body of `POST /api/favourites/searches`. */
export const FavouriteSearchCreateSchema = z.strictObject({
  name: NameSchema,
  params: FavouriteSearchParamsSchema,
  customerId: Id.nullable().optional(),
  note: NoteSchema.optional(),
});
export type FavouriteSearchCreate = z.infer<typeof FavouriteSearchCreateSchema>;
export type FavouriteSearchCreateInput = z.input<typeof FavouriteSearchCreateSchema>;

/** Body of `PATCH /api/favourites/searches/:id`: the name, the note, the customer. */
export const FavouriteSearchChangeSchema = z.strictObject({
  name: NameSchema.optional(),
  note: NoteSchema.optional(),
  customerId: Id.nullable().optional(),
});
export type FavouriteSearchChange = z.infer<typeof FavouriteSearchChangeSchema>;

export const FavouriteSearchViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  note: z.string(),
  params: FavouriteSearchParamsSchema,
  customer: FavouriteCustomerSchema.nullable(),
  savedAt: Iso,
});
export type FavouriteSearchView = z.infer<typeof FavouriteSearchViewSchema>;

/** Response of `GET /api/favourites/searches`: newest first. */
export const FavouriteSearchesResponseSchema = z.object({
  searches: z.array(FavouriteSearchViewSchema),
});
export type FavouriteSearchesResponse = z.infer<typeof FavouriteSearchesResponseSchema>;

/** Response of the removal of the passed ones (`DELETE …/passed`). */
export const FavouritesRemovedSchema = z.object({ removed: z.int() });
export type FavouritesRemoved = z.infer<typeof FavouritesRemovedSchema>;

/** `code` values of ApiError the routes of the favourites answer with. */
export const FavouriteErrorCode = {
  /** 404: no such saved tour or search of this manager. */
  notFound: 'FAVOURITE_NOT_FOUND',
  /** 404: the offer to save is not there (its search was cleaned up). */
  offerNotFound: 'FAVOURITE_OFFER_NOT_FOUND',
  /** 404: the customer to link is not there, or was erased. */
  customerNotFound: 'FAVOURITE_CUSTOMER_NOT_FOUND',
  /** 409: FAVOURITE_TOURS_MAX tours saved already. */
  toursLimit: 'FAVOURITE_TOURS_LIMIT_REACHED',
  /** 409: FAVOURITE_SEARCHES_MAX searches saved already. */
  searchesLimit: 'FAVOURITE_SEARCHES_LIMIT_REACHED',
} as const;
