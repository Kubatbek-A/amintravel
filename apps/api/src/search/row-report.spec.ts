import {
  SEARCH_ROW_SAMPLES_MAX,
  type SearchSupplierStatus,
  SupplierRowReportSchema,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';
import { answerStatus, bothRows, RowTally, rowsResponseOf, withRows } from './row-report.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas not in «Поиск туров»): every row counted once, kept or dropped by why.
 */

/** A row of the owner's photo of Kompas: Sharjah, 13.01.2027, 5 nights. */
const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '501',
  hotelName: 'Al Maha Regency Hotel Suites*',
  resortExternalId: '121',
  resortName: 'Sharjah',
  category: '2*',
  room: 'Studio suite',
  meal: 'ROOM ONLY',
  checkIn: '2027-01-13',
  nights: 5,
  price: 1148,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: { tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)' },
  rowFacts: { stopSale: '""', stopSpog: '""', hotelAvailability: '"YYYY"' },
};

const UNREAD: SupplierUnreadRow = {
  field: 'townKey',
  text: {
    hotel: 'Copthorne Hotel Sharjah*',
    category: '4*',
    room: 'SUPERIOR ROOM',
    meal: 'BB',
    checkIn: '20270113',
    nights: '5',
    price: '1179',
    currency: 'USD',
  },
  facts: { stopSale: '""' },
};

const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
};

describe("the rows of a supplier's answers to a search (stage 10, part 83)", () => {
  it('counts the rows, those kept and those dropped by why: every row once', () => {
    const tally = new RowTally();
    tally.read(
      { offers: [OFFER, OFFER, OFFER, OFFER], unread: [UNREAD], pages: { current: 1, total: 6 } },
      true,
    );
    tally.read({ offers: [OFFER], dynamic: true }, false);
    tally.kept();
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_spog',
        rowFacts: { stopSale: '""', stopSpog: '"1"' },
      },
      'stop_spog',
    );
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_flag',
        rowFacts: { stopSale: '"Y"', stopSpog: '""' },
      },
      'stop_flag',
    );
    tally.dropped({ ...OFFER, hotelAvailability: 'no' }, 'hotel_no_rooms');
    tally.dropped(OFFER, 'meal');

    const report = tally.report();
    expect(report).toMatchObject({
      rows: 6,
      kept: 1,
      reasons: { unreadable: 1, stop_spog: 1, stop_flag: 1, hotel_no_rooms: 1, meal: 1 },
      unreadable: { townKey: 1 },
      oddFlags: { 'stopSale="Y" stopSpog=""': 1 },
      dynamic: true,
      pages: { read: 1, total: 6 },
    });
    const dropped = Object.values(report.reasons).reduce((sum, count) => sum + count, 0);
    expect(report.kept + dropped).toBe(report.rows);
    expect(SupplierRowReportSchema.parse(report)).toEqual(report);
  });

  it('keeps each row dropped with what the supplier said of it', () => {
    const tally = new RowTally();
    tally.read({ offers: [OFFER], unread: [UNREAD] }, true);
    tally.dropped(
      {
        ...OFFER,
        stopSale: true,
        stopBy: 'stop_spog',
        rowFacts: { stopSale: '""', stopSpog: '"1"' },
      },
      'stop_spog',
    );

    expect(tally.report().samples).toEqual([
      {
        reason: 'unreadable',
        field: 'townKey',
        hotel: 'Copthorne Hotel Sharjah*',
        category: '4*',
        resort: '',
        room: 'SUPERIOR ROOM',
        meal: 'BB',
        checkIn: '20270113',
        nights: 5,
        price: 1179,
        currency: 'USD',
        tour: null,
        raw: { stopSale: '""' },
      },
      {
        reason: 'stop_spog',
        field: null,
        hotel: 'Al Maha Regency Hotel Suites*',
        category: '2*',
        resort: 'Sharjah',
        room: 'Studio suite',
        meal: 'ROOM ONLY',
        checkIn: '2027-01-13',
        nights: 5,
        price: 1148,
        currency: 'USD',
        tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)',
        raw: { stopSale: '""', stopSpog: '"1"' },
      },
    ]);
  });

  it('keeps no more rows than its limit, and counts them all', () => {
    const small = new RowTally(2);
    small.read({ offers: [OFFER, OFFER, OFFER] }, true);
    for (let at = 0; at < 3; at += 1) small.dropped(OFFER, 'stars');
    expect(small.report()).toMatchObject({ rows: 3, reasons: { stars: 3 } });
    expect(small.report().samples).toHaveLength(2);

    const tally = new RowTally();
    for (let at = 0; at < SEARCH_ROW_SAMPLES_MAX + 50; at += 1) tally.dropped(OFFER, 'budget');
    expect(tally.report().samples).toHaveLength(SEARCH_ROW_SAMPLES_MAX);
    expect(tally.report().reasons).toEqual({ budget: SEARCH_ROW_SAMPLES_MAX + 50 });
  });

  it('keeps no text the database refuses: a control character, half an emoji', () => {
    const tally = new RowTally();
    tally.read(
      {
        offers: [],
        unread: [
          {
            field: 'hotel',
            text: { hotel: 'A\u0000B', tour: `${'x'.repeat(199)}😀` },
            facts: { externalInfo: `"${'y'.repeat(198)}😀` },
          },
        ],
      },
      true,
    );
    const [sample] = tally.report().samples;
    expect(sample!.hotel).toBe('A B');
    // no lone surrogate
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;
    expect(lone.test(sample!.tour!)).toBe(false);
    expect(lone.test(sample!.raw['externalInfo']!)).toBe(false);
  });

  it('counts the pages of the windows only, a failed window none', () => {
    const tally = new RowTally();
    tally.read({ offers: [], error: 'timeout' }, true);
    tally.read({ offers: [], pages: { current: 2, total: 3 } }, true);
    tally.read({ offers: [] }, true);
    tally.read({ offers: [], pages: { current: 1, total: 9 } }, false);

    expect(tally.report()).toMatchObject({ rows: 0, pages: { read: 3, total: 4 }, dynamic: false });
  });

  it('joins the rows left out and the dynamic tours of two pages of a window', () => {
    expect(bothRows({ unread: [UNREAD] }, { dynamic: true })).toEqual({
      unread: [UNREAD],
      dynamic: true,
    });
    expect(bothRows({}, {})).toEqual({});
  });

  it("keeps the rows with the statuses of the page's search and leaves them out of its answers", () => {
    const crystal = { ...STATUS, supplier: 'crystalbay', name: 'Crystal Bay' };
    const tally = new RowTally();
    tally.read({ offers: [OFFER] }, true);
    tally.kept();

    const stored = withRows([STATUS, crystal], new Map([['kompas', tally]]));

    expect(stored[0]).toEqual({ ...STATUS, rows: tally.report() });
    expect(stored[1]).not.toHaveProperty('rows');
    expect(stored.map(answerStatus)).toEqual([STATUS, crystal]);
    expect(rowsResponseOf('s1', stored)).toEqual({
      searchId: 's1',
      suppliers: [
        { supplier: 'kompas', name: 'Kompas', report: tally.report() },
        { supplier: 'crystalbay', name: 'Crystal Bay', report: null },
      ],
    });
    // Rows of another form (another release) are none.
    const odd = { ...STATUS, rows: { rows: -1 } } as unknown as SearchSupplierStatus;
    expect(rowsResponseOf('s1', [odd]).suppliers[0]!.report).toBeNull();
  });
});
