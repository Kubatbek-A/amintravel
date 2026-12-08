import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import {
  checkInDates,
  checkInDays,
  checkInSeatsOf,
  SamoAdapter,
} from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/*
 * The seats of each day of departure (stage 10, part 75 — the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»): the digits of
 * `valid` of SAMO's `SearchTour_CHECKIN` (the reference: 0 no offers; 1 offers, the seats on the
 * direct flight not known; 2 seats on the direct charter for the party; 3 few; 5 seats on
 * scheduled flights; 7 none left, overbooking allowed; 4 and 6 not explained), asked for the party.
 */

const TOKEN = 'fake-samo-token-check-in-seats';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

describe('the seats of a day of SearchTour_CHECKIN', () => {
  it.each([
    ['0', null],
    ['1', 'unknown'],
    ['2', 'seats'],
    ['3', 'few'],
    ['4', 'unknown'],
    ['5', 'seats'],
    ['6', 'unknown'],
    ['7', 'none'],
    ['8', 'unknown'],
    ['9', 'unknown'],
  ] as const)('reads %s as %s', (digit, seats) => {
    expect(checkInSeatsOf(digit)).toBe(seats);
  });

  it('reads the days from `start` with their seats, a day without tours left out; the dates as before', () => {
    const answer = { start: '20261230', valid: '1023057' };

    expect(checkInDays(answer)).toEqual([
      { date: '2026-12-30', seats: 'unknown' },
      { date: '2027-01-01', seats: 'seats' },
      { date: '2027-01-02', seats: 'few' },
      { date: '2027-01-04', seats: 'seats' },
      { date: '2027-01-05', seats: 'none' },
    ]);
    expect(checkInDates(answer)).toEqual([
      '2026-12-30',
      '2027-01-01',
      '2027-01-02',
      '2027-01-04',
      '2027-01-05',
    ]);
  });
});

describe('SamoAdapter: the seats of the days of departure for a party', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks with the adults and the children of the party, and reads the seats of each day', async () => {
    fake.reply('SearchTour_CHECKIN', {
      json: { SearchTour_CHECKIN: { start: '20270110', valid: '02371' } },
    });

    expect(await adapter.listCheckInSeats('912', '6', { adults: 2, children: 1 })).toEqual([
      { date: '2027-01-11', seats: 'seats' },
      { date: '2027-01-12', seats: 'few' },
      { date: '2027-01-13', seats: 'none' },
      { date: '2027-01-14', seats: 'unknown' },
    ]);
    expect(fake.requests.map((request) => request.params)).toEqual([
      expect.objectContaining({
        action: 'SearchTour_CHECKIN',
        TOWNFROMINC: '912',
        STATEINC: '6',
        ADULT: '2',
        CHILD: '1',
      }),
    ]);
  });

  it('answers no day when SAMO finds none', async () => {
    fake.reply('SearchTour_CHECKIN', { samoError: 2, message: 'no data' });

    expect(await adapter.listCheckInSeats('912', '6', { adults: 1, children: 0 })).toEqual([]);
  });

  it('asks the days of the night calendar of the bot as before: no party', async () => {
    fake.reply('SearchTour_CHECKIN', {
      json: { SearchTour_CHECKIN: { start: '20270110', valid: '0107' } },
    });

    expect(await adapter.listCheckIns('912', '6', ['301'])).toEqual(['2027-01-11', '2027-01-13']);
    const [request] = fake.requests;
    expect(request!.params).toMatchObject({ TOWNFROMINC: '912', STATEINC: '6', TOURS: '301' });
    expect(request!.params).not.toHaveProperty('ADULT');
    expect(request!.params).not.toHaveProperty('CHILD');
  });
});
