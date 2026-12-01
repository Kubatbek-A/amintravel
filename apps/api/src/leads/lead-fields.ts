import { sql } from 'drizzle-orm';
import { leads, offers } from '../db/schema.js';

/*
 * What a lead says (stage 10, part 46): what a manager wrote in it, else what its offer says. A lead
 * by hand has no offer (`offers` is left-joined), so each is empty when the manager wrote nothing.
 * The queries of the leads, of the card of a deal and of `deal.sweep` read the same values.
 */

/** The hotel; empty when not known. */
export const LEAD_HOTEL = sql<string>`coalesce(${leads.hotelName}, ${offers.hotelName}, '')`;
/** The place; empty when not known. */
export const LEAD_RESORT = sql<string>`coalesce(${leads.resortName}, ${offers.resortName}, '')`;
/** The date of arrival as `YYYY-MM-DD`; null when not known. */
export const LEAD_CHECK_IN = sql<
  string | null
>`(coalesce(${leads.checkIn}, ${offers.checkIn}))::text`;
/** The nights; null when not known. */
export const LEAD_NIGHTS = sql<number | null>`(coalesce(${leads.nights}, ${offers.nights}))::int`;
/**
 * The price of the lead: the sum a manager wrote, else the price of the recheck, else of the
 * search; null for a lead by hand without a sum (its `price_at_search` is a placeholder).
 */
export const LEAD_PRICE = sql<
  number | null
>`(coalesce(${leads.amount}, ${leads.priceAtRecheck}, case when ${leads.offerId} is not null then ${leads.priceAtSearch} end))::float8`;
