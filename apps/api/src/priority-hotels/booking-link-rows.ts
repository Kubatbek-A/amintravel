import { bookingRussianPage } from '../hotels/booking-url.js';
import type { PriorityMatcher, PriorityRow } from './priority-match.js';

/*
 * The links of the hotels of the suppliers at Booking.com as the hotels of «Отели турфирмы» read
 * them (stage 10, parts 69, 76, 78): pure functions, shared by the reading of the photos
 * (BookingPhotoHotels) and the search of the links of the list (BookingLinkHotels), which both
 * import this file and not each other's (stage 10, part 78: BookingPhotoHotels depends on
 * BookingLinkHotels).
 */

/** The link of a hotel at Booking.com as the matching reads it. */
export interface LinkRow {
  name: string | null;
  catalogName: string | null;
  latinName: string | null;
  country: string | null;
  url: string | null;
  status: string;
  checkedAt: Date | null;
  shownAt: Date | null;
}

/**
 * The surest row of `matcher` for any of the names of a link; a chain's row is no hotel's. Stage 10,
 * part 76: the search of the links of the list (BookingLinkHotels) reads the links the same way.
 */
export function rowOf<T extends Pick<PriorityRow, 'name' | 'kind' | 'aliases'>>(
  matcher: PriorityMatcher<T>,
  link: LinkRow,
): T | undefined {
  return [link.name, link.catalogName, link.latinName]
    .flatMap((name) => {
      const found = name === null ? undefined : matcher.find(name);
      return found === undefined ? [] : [found];
    })
    .sort((one, other) => one.tier - other.tier)[0]?.row;
}

/** The Russian page at Booking.com of a link found or set; undefined — none, nothing to read. */
export const pageOf = (link: Pick<LinkRow, 'status' | 'url'>): string | undefined =>
  (link.status === 'found' || link.status === 'manual') && link.url !== null
    ? bookingRussianPage(link.url)
    : undefined;

/** A page the reading of Booking.com goes by: found or set, a page of a hotel at Booking.com. */
export const isPage = (link: Pick<LinkRow, 'status' | 'url'>): boolean =>
  pageOf(link) !== undefined;

/**
 * Searched and nothing to read: never searched again by the code (a manager may set a link). Stage
 * 10, part 78: a link found or set that is no page of a hotel at Booking.com counts here — a search
 * ran, its link gives the reading nothing, and the search is not put again (its row is not
 * `pending`).
 */
export const isSearched = (link: Pick<LinkRow, 'status' | 'url'>): boolean =>
  link.status === 'rejected' ||
  link.status === 'none' ||
  ((link.status === 'found' || link.status === 'manual') && !isPage(link));

/** A manager's link before the worker's, then the one checked last. */
export function better(link: LinkRow, kept: LinkRow): boolean {
  const manual = Number(link.status === 'manual') - Number(kept.status === 'manual');
  if (manual !== 0) return manual > 0;
  return (link.checkedAt?.getTime() ?? 0) > (kept.checkedAt?.getTime() ?? 0);
}
