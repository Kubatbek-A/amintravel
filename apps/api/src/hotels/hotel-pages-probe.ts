import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  hotelMatches,
  priorityHotels,
  supplierCountries,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../db/schema.js';
import { countryNames } from '../priority-hotels/priority-hotels.js';
import { PriorityMatcher } from '../priority-hotels/priority-match.js';
import type { HotelRef } from '../search/hotel-details.js';
import { looseName } from '../search/search-catalog.js';
import { HOTEL_PAGES_SUPPLIER, hotelRefKey } from './hotel-matches.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError, type KompasPages } from './kompas-pages.js';

/*
 * The pages of the agency's hotels at Kompas, read by hand once (stage 10, part 23; the agency's
 * task 1 of 23.11, point 4): of the hotels of the list (`priority_hotels`, the hotels, not the
 * chains) found at Kompas, how many pages are read, how many hotels have none, how many pages are
 * refused by the name. The command `hotel-pages-probe` prints it; nothing of a customer is read.
 */

/** A hotel of the list at Kompas: the hotel that stands for it (a copy's representative). */
export interface ListHotel {
  hotel: HotelRef;
  /** Its name in the catalog of Kompas. */
  name: string;
  /** When a description was read from its page; null — never. */
  readAt: Date | null;
}

export interface PagesProbeArgs {
  /** Pages read now at most; null — every one. */
  limit: number | null;
  /** Read a page read within HOTEL_PAGE_TTL_MS again too. */
  again: boolean;
}

export interface PagesProbeOutcome {
  hotels: number;
  /** Rows of the list (hotels) no active hotel of Kompas is. */
  rowsWithoutHotel: number;
  /** Read now: the page described the hotel. */
  read: number;
  /** Read within HOTEL_PAGE_TTL_MS: not read again. */
  readBefore: number;
  /** The page is gone (a redirect, 404) or says nothing. */
  empty: number;
  withoutPage: number;
  /** Refused by the name, now or before: the hotel's name, the page's (null — not known). */
  rejected: { hotel: string; page: string | null }[];
  /** Not read for a failure, by its code (KompasPageError; `internal` — anything else). */
  failed: Record<string, number>;
  /** Not read: over the limit. */
  left: number;
}

const USAGE = 'usage: node dist/hotel-pages-probe.js [--limit <pages>] [--again]';
/** Ids in one query at most. */
const IDS_PER_QUERY = 500;

/** `--limit <pages>` (1 to 99 999) and `--again`; anything else is refused. */
export function parsePagesProbeArgs(
  argv: readonly string[],
): { ok: true; args: PagesProbeArgs } | { ok: false; message: string } {
  const args: PagesProbeArgs = { limit: null, again: false };
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    if (arg === '--again') {
      args.again = true;
    } else if (arg === '--limit') {
      const value = argv[at + 1];
      at += 1;
      if (value === undefined || !/^[1-9]\d{0,4}$/.test(value)) {
        return { ok: false, message: `--limit takes a number of pages from 1\n${USAGE}` };
      }
      args.limit = Number(value);
    } else {
      return { ok: false, message: `unknown argument: ${String(arg)}\n${USAGE}` };
    }
  }
  return { ok: true, args };
}

/**
 * The hotels of the agency's list at Kompas: the switched-on rows of kind «hotel», matched within
 * their country (PriorityMatcher, as the search matches them) with the active hotels of Kompas by
 * the name or the Latin name; a copy under its representative (as HotelDetails reads the page),
 * each once; with when its page was read. And how many rows no hotel of Kompas is.
 */
export async function listHotelsAtKompas(
  db: Db,
): Promise<{ hotels: ListHotel[]; rowsWithoutHotel: number }> {
  const rows = await db
    .select({
      id: priorityHotels.id,
      country: priorityHotels.country,
      name: priorityHotels.name,
      kind: priorityHotels.kind,
      aliases: priorityHotels.aliases,
    })
    .from(priorityHotels)
    .where(and(eq(priorityHotels.active, true), eq(priorityHotels.kind, 'hotel')))
    .orderBy(asc(priorityHotels.country), asc(priorityHotels.name), asc(priorityHotels.id));
  const [kompas] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(eq(suppliers.code, HOTEL_PAGES_SUPPLIER))
    .limit(1);
  if (kompas === undefined) return { hotels: [], rowsWithoutHotel: rows.length };
  const catalog = await db
    .select({
      supplierId: supplierCountries.supplierId,
      externalId: supplierCountries.externalId,
      name: supplierCountries.name,
      latinName: supplierCountries.latinName,
    })
    .from(supplierCountries)
    .where(sql`${supplierCountries.active}`);
  const byCountry = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byCountry.get(row.country);
    if (list === undefined) byCountry.set(row.country, [row]);
    else list.push(row);
  }

  const found: { hotel: HotelRef; name: string }[] = [];
  const matched = new Set<string>();
  for (const [country, countryRows] of byCountry) {
    const names = countryNames(country, catalog);
    const countryIds = catalog
      .filter(
        (entry) =>
          entry.supplierId === kompas.id &&
          [entry.name, entry.latinName].some((name) => name !== null && names.has(looseName(name))),
      )
      .map((entry) => entry.externalId);
    if (countryIds.length === 0) continue;
    const hotels = await db
      .select({
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
      })
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, kompas.id),
          inArray(supplierHotels.countryExternalId, countryIds),
          sql`${supplierHotels.active}`,
        ),
      )
      .orderBy(asc(supplierHotels.name), asc(supplierHotels.externalId));
    const matcher = new PriorityMatcher(countryRows);
    for (const hotel of hotels) {
      const row =
        matcher.match(hotel.name) ??
        (hotel.latinName === null ? undefined : matcher.match(hotel.latinName));
      if (row === undefined) continue;
      matched.add(row.id);
      found.push({
        hotel: { supplierId: kompas.id, hotelExternalId: hotel.externalId },
        name: hotel.name,
      });
    }
  }

  // A copy of a hotel at Kompas stands under its representative (HotelMatches).
  const representatives = new Map<string, HotelRef>();
  const ids = found.map((entry) => entry.hotel.hotelExternalId);
  for (let start = 0; start < ids.length; start += IDS_PER_QUERY) {
    const pairs = await db
      .select({
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(
        and(
          eq(hotelMatches.supplierId, kompas.id),
          inArray(hotelMatches.externalId, ids.slice(start, start + IDS_PER_QUERY)),
        ),
      );
    for (const pair of pairs) {
      representatives.set(pair.externalId, {
        supplierId: pair.twinSupplierId,
        hotelExternalId: pair.twinExternalId,
      });
    }
  }
  const standing = new Map<string, { hotel: HotelRef; name: string }>();
  for (const entry of found) {
    const hotel = representatives.get(entry.hotel.hotelExternalId) ?? entry.hotel;
    if (!standing.has(hotelRefKey(hotel)))
      standing.set(hotelRefKey(hotel), { hotel, name: entry.name });
  }

  const readAt = new Map<string, Date>();
  const standingIds = [...standing.values()].map((entry) => entry.hotel.hotelExternalId);
  for (let start = 0; start < standingIds.length; start += IDS_PER_QUERY) {
    const details = await db
      .select({
        supplierId: supplierHotelDetails.supplierId,
        externalId: supplierHotelDetails.externalId,
        fetchedAt: supplierHotelDetails.fetchedAt,
      })
      .from(supplierHotelDetails)
      .where(
        and(
          eq(supplierHotelDetails.source, 'page'),
          inArray(supplierHotelDetails.externalId, standingIds.slice(start, start + IDS_PER_QUERY)),
        ),
      );
    for (const row of details) readAt.set(`${row.supplierId}:${row.externalId}`, row.fetchedAt);
  }
  return {
    hotels: [...standing.values()].map(({ hotel, name }) => ({
      hotel,
      name,
      readAt: readAt.get(hotelRefKey(hotel)) ?? null,
    })),
    rowsWithoutHotel: rows.length - matched.size,
  };
}

/**
 * Reads the page of each hotel as the worker reads it (KompasPages: one request at a time, apart,
 * what it says kept): a page read within HOTEL_PAGE_TTL_MS is not read again unless `again`; a
 * hotel without a page — refused before, or none; at most `limit` pages read.
 */
export async function probeHotelPages(
  hotels: readonly ListHotel[],
  pages: Pick<KompasPages, 'pageUrl' | 'read' | 'rejectedPage'>,
  args: PagesProbeArgs,
  now: Date = new Date(),
): Promise<Omit<PagesProbeOutcome, 'rowsWithoutHotel'>> {
  const outcome: Omit<PagesProbeOutcome, 'rowsWithoutHotel'> = {
    hotels: hotels.length,
    read: 0,
    readBefore: 0,
    empty: 0,
    withoutPage: 0,
    rejected: [],
    failed: {},
    left: 0,
  };
  let asked = 0;
  for (const entry of hotels) {
    const fresh =
      entry.readAt !== null && entry.readAt.getTime() > now.getTime() - HOTEL_PAGE_TTL_MS;
    if (fresh && !args.again) {
      outcome.readBefore += 1;
      continue;
    }
    const url = await pages.pageUrl(entry.hotel);
    if (url === null) {
      const refused = await pages.rejectedPage(entry.hotel);
      if (refused === null) outcome.withoutPage += 1;
      else outcome.rejected.push({ hotel: entry.name, page: refused.name });
      continue;
    }
    if (args.limit !== null && asked >= args.limit) {
      outcome.left += 1;
      continue;
    }
    asked += 1;
    try {
      const info = await pages.read(entry.hotel, url);
      if (info.status === 'found') outcome.read += 1;
      else outcome.empty += 1;
    } catch (error) {
      if (error instanceof KompasPageError && error.code === 'mismatch') {
        const refused = await pages.rejectedPage(entry.hotel);
        outcome.rejected.push({ hotel: entry.name, page: refused?.name ?? null });
      } else {
        const code = error instanceof KompasPageError ? error.code : 'internal';
        outcome.failed[code] = (outcome.failed[code] ?? 0) + 1;
      }
    }
  }
  return outcome;
}

/** The outcome as the command prints it: a line a count, a line each refused page. */
export function pagesProbeReport(outcome: PagesProbeOutcome): string {
  const failures = Object.entries(outcome.failed).sort(([one], [other]) =>
    one < other ? -1 : one > other ? 1 : 0,
  );
  const failed = failures.reduce((sum, [, count]) => sum + count, 0);
  const codes = failures.map(([code, count]) => `${code} ${count}`).join(', ');
  return [
    `hotels of the list at Kompas: ${outcome.hotels} (rows of the list without a hotel at Kompas: ${outcome.rowsWithoutHotel})`,
    `read now: ${outcome.read}`,
    `read within 30 days, not read again: ${outcome.readBefore}`,
    `the page gone or empty: ${outcome.empty}`,
    `without a page: ${outcome.withoutPage}`,
    `refused by the name: ${outcome.rejected.length}`,
    ...outcome.rejected.map((one) => `  ${one.hotel} — the page: ${one.page ?? '?'}`),
    `not read, the site failed: ${failed}${codes === '' ? '' : ` (${codes})`}`,
    `not read, over --limit: ${outcome.left}`,
    '',
  ].join('\n');
}
