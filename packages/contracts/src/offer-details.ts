import * as z from 'zod';
import { OfferSummarySchema } from './search.js';

/*
 * The card of a tour (stage 4, part 7, the owner's remark 5): everything stored of an offer — the
 * short fields of the results, and what else the supplier said of it when it was found
 * (`offers.raw`). Nothing is asked of the supplier for it; what the supplier did not say is null.
 * The description and the photos of the hotel are not stored yet (a later part).
 */

/** Response of `GET /api/offers/:id`. */
export const OfferDetailsSchema = OfferSummarySchema.extend({
  /** The supplier's name (`Kompas`). */
  supplierName: z.string(),
  /** When the search found it, the price as it was then. ISO 8601 with time zone. */
  foundAt: z.iso.datetime({ offset: true }),
  /** The day the tour ends: the flight back. */
  checkOut: z.iso.date().nullable(),
  /** Nights in the hotel, when the supplier says: they may differ from `nights` (a night flight). */
  hotelNights: z.int().nullable(),
  /** The tour as the supplier names it; at Kompas it names the airline (`GDS: Flydubai`). */
  tour: z.string().nullable(),
  /** The type of the program (`Стандарт`). */
  programType: z.string().nullable(),
  /** The placement in the room (`2ADL`: two adults). */
  placement: z.string().nullable(),
  /** The special offer (СПО) the price comes from, and the last day it is sold. */
  specialOffer: z.string().nullable(),
  specialOfferUntil: z.iso.date().nullable(),
  /** The price is one of early booking. */
  earlyBooking: z.boolean(),
  /** The flights, when the supplier writes them. */
  flight: z.string().nullable(),
  /** The features of the hotel («Family», «2-я береговая линия»). */
  hotelAttributes: z.array(z.string()),
  /** The supplier's notes: of the room, the meal, the special offer, the tour. */
  roomNote: z.string().nullable(),
  mealNote: z.string().nullable(),
  specialOfferNote: z.string().nullable(),
  note: z.string().nullable(),
  /** The terms of cancellation, when the supplier gives them. */
  cancelBefore: z.iso.date().nullable(),
  cancelPenalty: z.number().nullable(),
  cancelPenaltyCurrency: z.string().nullable(),
  /** The operator's partner at the destination. */
  receivingParty: z.string().nullable(),
  /** The pages of the hotel and of the tour at the supplier: `https://` only. */
  hotelUrl: z.url().nullable(),
  tourUrl: z.url().nullable(),
  /** The supplier said it can be booked; null when it did not say. */
  bookable: z.boolean().nullable(),
});
export type OfferDetails = z.infer<typeof OfferDetailsSchema>;

/** The offers the AI showed a conversation one list holds: the latest by number. */
export const SHOWN_OFFERS_MAX = 50;

/** An offer the AI showed a conversation, under the number the customer knows it by (`T3`). */
export const ShownOfferSchema = z.object({
  label: z.string(),
  offer: OfferSummarySchema,
});
export type ShownOffer = z.infer<typeof ShownOfferSchema>;

/** Response of `GET /api/conversations/:id/offers`: by number, at most SHOWN_OFFERS_MAX. */
export const ShownOffersResponseSchema = z.object({
  offers: z.array(ShownOfferSchema),
});
export type ShownOffersResponse = z.infer<typeof ShownOffersResponseSchema>;
