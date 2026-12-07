import type { SupplierLinkResponse } from '@amin/contracts';
import * as z from 'zod';
import type { StoredOffer } from './search-store.js';

/*
 * «Перейти к поставщику» of the window of a tour (stage 10, part 58 — the owner, 2026-12-07: «надо
 * открыть страницу поиска с уже нашими данными всеми, не страницу отеля»): the page of the search of
 * the agency's account of the supplier (SAMO `search_tour`) with the variant filled in, by the very
 * names of the parameters the API of the search takes (the owner's requests of the page, the task
 * of 2026-12-07, point 20) and `DOLOAD=1` — the search starts by itself (SAMO's own example of such
 * a link: docs/discovery/samo-wiki/pages/thebest/prices.txt:80). The ids are those kept with every
 * offer of SAMO (`offers.request`, SamoOfferRequest of samo-prices.ts) and its resort; a negative id
 * of a hotel (a group of hotels at Kompas, not understood yet) is not given. The room and the meal
 * are not given: the page names them by ids of its own, unchecked — the manager picks them there
 * («выберите на странице: <номер>, <питание>»). No login nor password goes in it: the manager is
 * signed in to the account in their own browser. Pure functions.
 */

const Id = z.string().regex(/^\d+$/u);

/** The ids of SAMO an offer keeps (samo-prices.ts, `SamoOfferRequest`), read leniently. */
const LinkRequestSchema = z.object({
  departureId: Id,
  countryId: Id,
  hotelId: z.string().regex(/^-?\d+$/u),
  currencyId: Id.optional().catch(undefined),
  tourKey: Id.optional().catch(undefined),
});

/** `2027-01-05` → `20270105`, the dates of the search of SAMO. */
const samoDate = (iso: string): string => iso.replaceAll('-', '');

/** What of an offer the link reads. */
export type LinkOffer = Pick<
  StoredOffer,
  | 'request'
  | 'resortExternalId'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'room'
  | 'meal'
>;

/**
 * The address of the page of the supplier's search `page` with the variant filled in; undefined —
 * the offer keeps no ids of SAMO. The values are digits and commas only: written as they are, the
 * way the page itself sends them (`AGES=4,6`).
 */
export function supplierSearchUrl(page: string, offer: LinkOffer): string | undefined {
  const read = LinkRequestSchema.safeParse(offer.request);
  if (!read.success) return undefined;
  const ids = read.data;
  const date = samoDate(offer.checkIn);
  const children = offer.childrenAges;
  const hotel = Number(ids.hotelId) > 0 ? ids.hotelId : undefined;
  const resort = /^\d+$/u.test(offer.resortExternalId) ? offer.resortExternalId : undefined;
  const params: [string, string][] = [
    ['TOWNFROMINC', ids.departureId],
    ['STATEINC', ids.countryId],
    ['TOURINC', ids.tourKey ?? '0'],
    ['CHECKIN_BEG', date],
    ['CHECKIN_END', date],
    ['NIGHTS_FROM', String(offer.nights)],
    ['NIGHTS_TILL', String(offer.nights)],
    ['ADULT', String(offer.adults)],
    ['CHILD', String(children.length)],
    ...(children.length === 0 ? [] : ([['AGES', children.join(',')]] as [string, string][])),
    ...(ids.currencyId === undefined ? [] : ([['CURRENCY', ids.currencyId]] as [string, string][])),
    ['TOWNS_ANY', resort === undefined ? '1' : '0'],
    ['TOWNS', resort ?? ''],
    ['STARS_ANY', '1'],
    ['HOTELS_ANY', hotel === undefined ? '1' : '0'],
    ['HOTELS', hotel ?? ''],
    ['MEALS_ANY', '1'],
    ['ROOMS_ANY', '1'],
    ['FREIGHT', '1'],
    ['FILTER', '1'],
    ['PRICEPAGE', '1'],
    ['DOLOAD', '1'],
  ];
  const base = page.replace(/[?&]+$/u, '');
  const glue = base.includes('?') ? '&' : '?';
  return `${base}${glue}${params.map(([name, value]) => `${name}=${value}`).join('&')}`;
}

/**
 * The answer of `GET /api/offers/:id/supplier-link`: the address by the page of the offer's supplier
 * (`pages`, by its code), else why there is none; the room and the meal to pick on the page.
 */
export function supplierLinkOf(
  offer: LinkOffer & Pick<StoredOffer, 'supplierCode'>,
  pages: readonly { code: string; url: string }[],
): SupplierLinkResponse {
  const choose = { room: offer.room, meal: offer.meal };
  const page = pages.find((one) => one.code === offer.supplierCode.toLowerCase());
  if (page === undefined) return { url: null, missing: 'supplier', choose };
  const url = supplierSearchUrl(page.url, offer);
  return url === undefined ? { url: null, missing: 'ids', choose } : { url, missing: null, choose };
}
