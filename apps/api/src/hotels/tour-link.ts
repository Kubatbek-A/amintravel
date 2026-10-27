/*
 * The link to a tour at kompastour.com (stage 6, part 5c; the owner's addition of 2026-10-28):
 * the page of the hotel's tours with the search filled in, in the form the site uses
 * (`/kg/rus/tours/<country>/<hotel>/?tours_from_id=…`, checked live on 2026-10-28: the page
 * answers 200 with and without `currency` and `tour_id`). The ids are SAMO's, kept with every
 * offer of Kompas (`offers.request`: `departureId` = TOWNFROMINC, `countryId` = STATEINC,
 * `hotelId` = the hotel's key, `currencyId` = CURRENCY; `external_offer_id` = the price's id);
 * the slugs come from the page of the hotel (`hotel_links.page_url`). Pure functions.
 */

const SLUG = '[a-z0-9_-]+';
const PAGE_PATH = new RegExp(`^/kg/rus/country/(${SLUG})/(${SLUG})/(${SLUG})/?$`);

/** The parts of the path of the page of a hotel at Kompas; undefined for another link. */
export function kompasPageSlugs(
  pageUrl: string,
): { countrySlug: string; resortSlug: string; hotelSlug: string } | undefined {
  if (!URL.canParse(pageUrl)) return undefined;
  const match = PAGE_PATH.exec(new URL(pageUrl).pathname);
  return match === null
    ? undefined
    : { countrySlug: match[1]!, resortSlug: match[2]!, hotelSlug: match[3]! };
}

export interface TourLinkInput {
  site: string;
  countrySlug: string;
  hotelSlug: string;
  /** SAMO TOWNFROMINC of Kompas. */
  departureId: string;
  /** SAMO STATEINC of Kompas. */
  countryId: string;
  /** The hotel's key at Kompas. */
  hotelId: string;
  /** SAMO CURRENCY of the search; absent for a hotel of the other supplier. */
  currencyId?: string;
  /** The price's id (`0x…`); absent for a hotel of the other supplier. */
  tourId?: string;
  /** ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  adults: number;
  childrenAges: readonly number[];
  /** The city as the search named it (`town_from_name`). */
  departureName: string;
}

/** `2026-12-01` → `01.12.2026`, the form of the site. */
const siteDate = (iso: string): string => iso.split('-').reverse().join('.');

/** The link to the tours of the hotel at Kompas with the search filled in. */
export function kompasTourUrl(input: TourLinkInput): string {
  const children = input.childrenAges.length;
  const params = new URLSearchParams();
  params.set('tours_from_id', input.departureId);
  params.set('tours_to_id', input.countryId);
  params.set('night_from', String(input.nights));
  params.set('night_to', String(input.nights));
  params.set('person_str', `${input.adults} взр.${children === 0 ? '' : `+${children} реб.`}`);
  params.set('ages', input.childrenAges.join(','));
  params.set('tours_date_from', siteDate(input.checkIn));
  params.set('tours_date_to', siteDate(input.checkIn));
  params.set('stars', '');
  params.set('agent_id', '0');
  params.set('hotel[0]', input.hotelId);
  if (input.currencyId !== undefined) params.set('currency', input.currencyId);
  params.set('price_from', '');
  params.set('price_to', '');
  if (input.tourId !== undefined) params.set('tour_id', input.tourId);
  params.set('town_from_name', input.departureName);
  return `${input.site}/kg/rus/tours/${input.countrySlug}/${input.hotelSlug}/?${params.toString()}`;
}
