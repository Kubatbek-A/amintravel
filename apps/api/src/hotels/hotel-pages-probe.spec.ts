import { describe, expect, it } from 'vitest';
import type { HotelInfo, HotelRef } from '../search/hotel-details.js';
import {
  type ListHotel,
  pagesProbeReport,
  parsePagesProbeArgs,
  probeHotelPages,
} from './hotel-pages-probe.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError } from './kompas-pages.js';

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const NOW = new Date('2026-11-24T06:00:00Z');
const ref = (id: string): HotelRef => ({ supplierId: KOMPAS, hotelExternalId: id });
const hotel = (id: string, name: string, readAt: Date | null = null): ListHotel => ({
  hotel: ref(id),
  name,
  readAt,
});
const FOUND: HotelInfo = {
  status: 'found',
  description: 'У моря.',
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [],
  fetchedAt: NOW,
  source: 'page',
  rooms: [],
  notes: null,
};

/** The pages of Kompas as a test sets them: a page or none, and what reading it gives. */
function fakePages(
  known: Record<string, { url?: string; read?: HotelInfo | Error; rejected?: string }>,
) {
  const reads: string[] = [];
  const pages = {
    pageUrl: (hotel: HotelRef) => Promise.resolve(known[hotel.hotelExternalId]?.url ?? null),
    read: (hotel: HotelRef) => {
      reads.push(hotel.hotelExternalId);
      const outcome = known[hotel.hotelExternalId]?.read;
      return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome ?? FOUND);
    },
    rejectedPage: (hotel: HotelRef) => {
      const name = known[hotel.hotelExternalId]?.rejected;
      return Promise.resolve(
        name === undefined ? null : { url: 'https://kompastour.com/x/', name, at: NOW },
      );
    },
  };
  return { pages, reads };
}

describe('the probe of the pages of the agency’s hotels at Kompas (stage 10, part 23)', () => {
  it('reads the arguments: a limit of pages, again', () => {
    expect(parsePagesProbeArgs([])).toEqual({ ok: true, args: { limit: null, again: false } });
    expect(parsePagesProbeArgs(['--limit', '40', '--again'])).toEqual({
      ok: true,
      args: { limit: 40, again: true },
    });
    expect(parsePagesProbeArgs(['--limit'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--limit', '0'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--limit', 'all'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--hotel', 'x'])).toMatchObject({ ok: false });
  });

  it('counts the pages read, read before, empty, missing, refused by the name and failed', async () => {
    const { pages, reads } = fakePages({
      '1': { url: 'https://kompastour.com/1/' },
      '2': { url: 'https://kompastour.com/2/', read: { status: 'none' } },
      '4': { rejected: 'Sanya Harman Resort' },
      '5': { url: 'https://kompastour.com/5/', read: new KompasPageError('mismatch', 200) },
      '6': { url: 'https://kompastour.com/6/', read: new KompasPageError('timeout') },
      '7': { url: 'https://kompastour.com/7/', read: new Error('boom') },
      '8': { url: 'https://kompastour.com/8/' },
    });
    const fresh = new Date(NOW.getTime() - HOTEL_PAGE_TTL_MS + 60_000);
    const old = new Date(NOW.getTime() - HOTEL_PAGE_TTL_MS - 60_000);

    const outcome = await probeHotelPages(
      [
        hotel('1', 'Sunny Bay Resort', old),
        hotel('2', 'Gone Hotel'),
        hotel('3', 'Без страницы'),
        hotel('4', 'Harman Hotel Sanya'),
        hotel('5', 'Другой отель'),
        hotel('6', 'Slow Hotel'),
        hotel('7', 'Broken Hotel'),
        hotel('8', 'Fresh Hotel', fresh),
      ],
      pages,
      { limit: null, again: false },
      NOW,
    );

    expect(outcome).toEqual({
      hotels: 8,
      read: 1,
      readBefore: 1,
      empty: 1,
      withoutPage: 1,
      rejected: [
        { hotel: 'Harman Hotel Sanya', page: 'Sanya Harman Resort' },
        { hotel: 'Другой отель', page: null },
      ],
      failed: { timeout: 1, internal: 1 },
      left: 0,
    });
    expect(reads).toEqual(['1', '2', '5', '6', '7']);
  });

  it('reads no more pages than the limit, and the fresh ones too when asked again', async () => {
    const { pages, reads } = fakePages({
      '1': { url: 'https://kompastour.com/1/' },
      '2': { url: 'https://kompastour.com/2/' },
      '3': { url: 'https://kompastour.com/3/' },
    });

    const outcome = await probeHotelPages(
      [hotel('1', 'One', NOW), hotel('2', 'Two'), hotel('3', 'Three')],
      pages,
      { limit: 2, again: true },
      NOW,
    );

    expect(outcome).toMatchObject({ read: 2, readBefore: 0, left: 1 });
    expect(reads).toEqual(['1', '2']);
  });

  it('prints the outcome: the counts and both names of each refused page', () => {
    expect(
      pagesProbeReport({
        hotels: 8,
        rowsWithoutHotel: 3,
        read: 1,
        readBefore: 1,
        empty: 1,
        withoutPage: 1,
        rejected: [
          { hotel: 'Harman Hotel Sanya', page: 'Sanya Harman Resort' },
          { hotel: 'Другой отель', page: null },
        ],
        failed: { timeout: 1, internal: 1 },
        left: 0,
      }),
    ).toBe(
      [
        'hotels of the list at Kompas: 8 (rows of the list without a hotel at Kompas: 3)',
        'read now: 1',
        'read within 30 days, not read again: 1',
        'the page gone or empty: 1',
        'without a page: 1',
        'refused by the name: 2',
        '  Harman Hotel Sanya — the page: Sanya Harman Resort',
        '  Другой отель — the page: ?',
        'not read, the site failed: 2 (internal 1, timeout 1)',
        'not read, over --limit: 0',
        '',
      ].join('\n'),
    );
  });
});
