import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { probeSupplier } from '../src/suppliers/supplier-probe.js';
import {
  FakeSamoServer,
  KOMPAS_FIXTURES_DIR,
  SAMO_FIXTURES_DIR,
} from './support/fake-samo-server.js';

// Letters and digits only, like a real token: a valid field name, so a key that echoes it is caught
// by the secret check, not by the shape of field names.
const TOKEN = 'fakeSamoTokenProbe0123456789abcdef';
const ARGS = { checkIn: { from: '2026-10-15', to: '2026-10-21' }, nights: 7 };

describe('probeSupplier', () => {
  let fake: FakeSamoServer;
  const credentials = (token = TOKEN) => ({ baseUrl: fake.baseUrl, token: new Secret(token) });

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN, { fixturesDir: KOMPAS_FIXTURES_DIR });
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('runs every read method once and reports what came and what the adapter made of it', async () => {
    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report).toMatchObject({
      supplier: 'supplier1',
      ok: true,
      // Bishkek, found by its name; the country as asked.
      departureId: '912',
      countryId: '23',
      search: { checkIn: ARGS.checkIn, nights: 7, adults: 2 },
    });
    expect(report.steps.map(({ step, outcome }) => [step, outcome])).toEqual([
      ['departures', 'ok'],
      ['countries', 'ok'],
      ['resorts', 'ok'],
      ['meals', 'ok'],
      ['hotels', 'ok'],
      ['search', 'ok'],
      ['search page 2', 'ok'],
      ['recheck', 'ok'],
    ]);
    expect(report.steps.find((one) => one.step === 'hotels')).toMatchObject({
      count: 4,
      skipped: 0,
      problems: [],
    });
    expect(report.steps.find((one) => one.step === 'search')).toMatchObject({
      count: 3,
      sellable: 3,
      pages: { current: 1, total: 6 },
    });
    expect(report.steps.find((one) => one.step === 'recheck')).toMatchObject({ status: 'same' });
    expect(report.requests.map(({ action, outcome, rows }) => [action, outcome, rows])).toEqual([
      ['SearchTour_TOWNFROMS', 'ok', 4],
      ['SearchTour_STATES', 'ok', 3],
      ['SearchTour_TOWNS', 'ok', 4],
      ['SearchTour_MEALS', 'ok', 6],
      ['SearchTour_HOTELS', 'ok', 4],
      ['SearchTour_CURRENCIES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
      ['SearchTour_PRICES', 'ok', 3],
    ]);
    expect(fake.requests).toHaveLength(9);
  });

  it('tells the form of an answer: field names and the types of their values, never the values', async () => {
    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    const [towns] = report.requests;
    expect(towns!.fields).toEqual({
      default: 'number',
      id: 'number',
      name: 'string',
      nameAlt: 'string',
      packet_type: 'number',
      selected: 'number',
      stateFromKey: 'number',
      stateFromName: 'string',
      stateFromNameAlt: 'string',
    });
    const prices = report.requests.find((one) => one.action === 'SearchTour_PRICES')!;
    expect(prices).toMatchObject({
      pages: { current: 1, total: 6 },
      top: {
        freights: 'object',
        pager: 'object',
        part: 'string',
        searchKey: 'empty',
        surcharge: 'empty',
      },
    });
    expect(prices.fields).toMatchObject({
      id: 'string',
      price: 'string',
      hotelKey: 'number',
      bron: 'boolean',
      stopSale: 'empty',
      externalCancelDate: 'null',
      attributes: 'array',
    });
    const text = JSON.stringify(report);
    expect(text).not.toContain('Бишкек');
    expect(text).not.toContain('Red Castle');
    expect(text).not.toContain('1524.2');
  });

  it('never tells the token or the address, whatever the supplier sends back', async () => {
    fake.reply('SearchTour_TOWNS', {
      status: 500,
      json: {
        SearchTour_TOWNS: {
          error: 77,
          message: `failed for ${TOKEN} at ${fake.baseUrl} (host 127.0.0.1)`,
        },
      },
    });
    // The token as a key of a row, in any case, and inside a key beside the prices.
    fake.reply('SearchTour_MEALS', {
      json: {
        SearchTour_MEALS: [
          { id: 1, name: TOKEN, [TOKEN]: fake.baseUrl, [`x_${TOKEN.toUpperCase()}`]: 1 },
        ],
      },
    });
    fake.reply('SearchTour_PRICES', {
      json: {
        SearchTour_PRICES: { prices: [], [`t_${TOKEN}`]: '', pager: { current: 1, total: 1 } },
      },
    });

    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report.steps.find((one) => one.step === 'resorts')).toMatchObject({
      outcome: 'unknown',
      error: { name: 'SupplierError', samoCode: 77, httpStatus: 500 },
    });
    expect(report.ok).toBe(false);
    const meals = report.requests.find((one) => one.action === 'SearchTour_MEALS')!;
    expect(meals).toMatchObject({ fields: { id: 'number', name: 'string' }, otherFields: 2 });
    const prices = report.requests.find((one) => one.action === 'SearchTour_PRICES')!;
    expect(prices).toMatchObject({ top: { pager: 'object' }, otherFields: 1 });
    const text = JSON.stringify(report);
    expect(text.toLowerCase()).not.toContain(TOKEN.toLowerCase());
    expect(text).not.toContain(fake.baseUrl);
    expect(text).not.toContain(new URL(fake.baseUrl).host);
    expect(text).not.toContain('127.0.0.1');
    expect(text).toContain('[redacted]');
  });

  it('stops at the departure cities when the supplier refuses the token', async () => {
    const report = await probeSupplier('supplier1', credentials('fake-wrong-token'), ARGS);

    expect(report.ok).toBe(false);
    expect(report.steps[0]).toMatchObject({
      step: 'departures',
      outcome: 'auth',
      error: { httpStatus: 403, detail: 'apiKey provided, but invalid' },
    });
    expect(report.steps.slice(1).every((one) => one.outcome === 'skipped')).toBe(true);
    expect(report.requests).toHaveLength(1);
    expect(report).not.toHaveProperty('departureId');
  });

  it('reads what the first offers of the search are made of with --contents, telling only counts (stage 9, part 5)', async () => {
    const live = (action: string, currency = '') =>
      JSON.parse(
        readFileSync(
          path.join(
            SAMO_FIXTURES_DIR,
            'details',
            `kompas.block-almaty-phuket.${action}${currency}.json`,
          ),
          'utf8',
        ),
      ) as unknown;
    fake.reply('SearchTour_PACKET', { json: live('SearchTour_PACKET') });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: live('FreightMonitor_FREIGHTSBYPACKET'),
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: live('SearchTour_ADDITIONAL_SERVICES', '.usd'),
    });

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 2,
    });

    expect(report.ok).toBe(true);
    const counts = {
      items: 8,
      there: 1,
      back: 1,
      thereOptions: null,
      backOptions: null,
      extras: 6,
      failed: 0,
    };
    expect(report.steps.filter((one) => one.step === 'offer contents')).toEqual([
      expect.objectContaining({ outcome: 'ok', count: 1, contents: counts }),
      expect.objectContaining({ outcome: 'ok', count: 1, contents: counts }),
    ]);
    const extras = fake.requests.filter((one) => one.action === 'SearchTour_ADDITIONAL_SERVICES');
    expect(extras.map((one) => one.params['CURRENCY'])).toEqual(['2', '2']);
    expect(report.requests.find((one) => one.action === 'SearchTour_PACKET')).toMatchObject({
      outcome: 'ok',
      rows: 8,
      fields: { type: 'string', name: 'string', dateBeg: 'string', stopsale: 'empty' },
    });
    expect(
      report.requests.find((one) => one.action === 'FreightMonitor_FREIGHTSBYPACKET')!.top,
    ).toEqual({ routes: 'array' });
    const text = JSON.stringify(report);
    for (const value of ['Sunday', 'VSV', 'Пхукет', 'Алматы', 'VIP', 'kompastour']) {
      expect(text).not.toContain(value);
    }
  });

  it('tells a package not said as null, and skips the contents when the search found nothing', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', { samoError: 50000 });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const said = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });
    fake.reply('SearchTour_PRICES', { json: { SearchTour_PRICES: { prices: [] } } });
    const nothing = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(said.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      outcome: 'ok',
      count: 1,
      // `""` of the extras — none said, 0 (stage 10, part 41).
      contents: { items: null, there: null, back: null, extras: 0, failed: 1 },
    });
    expect(
      said.requests.find((one) => one.action === 'FreightMonitor_FREIGHTSBYPACKET'),
    ).toMatchObject({ outcome: 'unknown', error: { samoCode: 50000 } });
    expect(nothing.steps.at(-1)).toEqual({ step: 'offer contents', ms: 0, outcome: 'skipped' });
  });

  it('counts the flights of a day to choose from apart, telling no flight (stage 9, part 5b)', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: JSON.parse(
        readFileSync(
          path.join(
            SAMO_FIXTURES_DIR,
            'details',
            'kompas.almaty-sharm.3.FreightMonitor_FREIGHTSBYPACKET.json',
          ),
          'utf8',
        ),
      ) as unknown,
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(report.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      outcome: 'ok',
      contents: { there: null, back: null, thereOptions: 2, backOptions: 2, failed: 0 },
    });
    expect(JSON.stringify(report)).not.toMatch(/SM882|VSV|Air Cairo|Sunday/u);
  });

  it('tells a contents the supplier refused as failed, not as nothing said (stage 9, part 5)', async () => {
    for (const action of [
      'SearchTour_PACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
    ]) {
      fake.reply(action, { status: 500, json: { error: 'down' } });
    }

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(report.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      contents: { items: null, there: null, back: null, extras: null, failed: 3 },
    });
  });

  it('reads the details of the first hotels of the search with --details, telling only lengths and counts', async () => {
    fake.reply('Hotels_DETAILS', (params) =>
      params['HOTELINC'] === '33820'
        ? {
            json: {
              Hotels_DETAILS: {
                id: 33820,
                name: 'RED CASTLE HOTEL',
                description: '<p>Отель Red Castle у моря.</p>',
                photos: [{ url: 'https://img.example/1.jpg' }, { url: 'http://img.example/2.jpg' }],
              },
            },
          }
        : { json: { Hotels_DETAILS: { error: 2, message: 'no data' } } },
    );

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      details: 2,
    });

    expect(report.ok).toBe(true);
    expect(report.steps.filter((one) => one.step === 'hotel details')).toEqual([
      expect.objectContaining({
        outcome: 'ok',
        count: 1,
        hotel: {
          sameId: true,
          sameName: true,
          description: 24,
          location: 0,
          transfer: 0,
          address: 0,
          amenities: 0,
          photos: 1,
          skippedPhotos: 1,
        },
      }),
      expect.objectContaining({ outcome: 'ok', count: 0 }),
    ]);
    expect(
      fake.requests
        .filter((one) => one.action === 'Hotels_DETAILS')
        .map((one) => one.params['HOTELINC']),
    ).toEqual(['33820', '43496']);
    const request = report.requests.find((one) => one.action === 'Hotels_DETAILS')!;
    expect(request.top).toMatchObject({
      id: 'number',
      name: 'string',
      description: 'string',
      photos: 'array',
    });
    const text = JSON.stringify(report);
    expect(text).not.toContain('Red Castle');
    expect(text).not.toContain('RED CASTLE');
    expect(text).not.toContain('img.example');
  });

  it('tells the address and the features of a hotel by numbers, and an empty answer as nothing (stage 5, part 6b)', async () => {
    fake.reply('Hotels_DETAILS', (params) =>
      params['HOTELINC'] === '33820'
        ? {
            json: {
              Hotels_DETAILS: {
                id: 33820,
                name: 'RED CASTLE HOTEL',
                address: 'Al Majaz, Sharjah',
                description: '',
                location: '',
                transfer: '',
                attributes: [
                  { group: 'Вид', name: 'Гарантия', type: 5, value: '1' },
                  { group: 'Пляж', name: 'Песчаный пляж', type: 5, value: '1' },
                ],
                rooms: [],
                photos: [],
              },
            },
          }
        : { json: { Hotels_DETAILS: '' } },
    );

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      details: 2,
    });

    expect(report.ok).toBe(true);
    expect(report.steps.filter((one) => one.step === 'hotel details')).toEqual([
      expect.objectContaining({
        outcome: 'ok',
        count: 1,
        hotel: {
          sameId: true,
          sameName: true,
          description: 0,
          location: 0,
          transfer: 0,
          address: 17,
          amenities: 2,
          photos: 0,
          skippedPhotos: 0,
        },
      }),
      expect.objectContaining({ outcome: 'ok', count: 0 }),
    ]);
    const text = JSON.stringify(report);
    expect(text).not.toContain('Al Majaz');
    expect(text).not.toContain('Песчаный');
    expect(text).not.toContain('Гарантия');
  });

  it('tells a refusal of Hotels_DETAILS as a failed step, and skips it when the search found nothing', async () => {
    fake.reply('Hotels_DETAILS', { status: 403, json: { error: 'apiKey provided, but invalid' } });

    const refused = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      details: 1,
    });
    fake.reply('SearchTour_PRICES', {
      json: { SearchTour_PRICES: { error: 2, message: 'no prices' } },
    });
    const nothing = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      details: 1,
    });

    expect(refused.ok).toBe(false);
    expect(refused.steps.at(-1)).toMatchObject({
      step: 'hotel details',
      outcome: 'auth',
      error: { httpStatus: 403 },
    });
    expect(nothing.ok).toBe(true);
    expect(nothing.steps.at(-1)).toEqual({ step: 'hotel details', ms: 0, outcome: 'skipped' });
  });

  it('takes nothing found as no failure', async () => {
    fake.reply('SearchTour_PRICES', {
      json: { SearchTour_PRICES: { error: 2, message: 'no prices' } },
    });

    const report = await probeSupplier('supplier1', credentials(), { ...ARGS, countryId: '23' });

    expect(report.ok).toBe(true);
    expect(
      report.steps.slice(-3).map(({ step, outcome, count }) => [step, outcome, count]),
    ).toEqual([
      ['search', 'ok', 0],
      ['search page 2', 'skipped', undefined],
      ['recheck', 'skipped', undefined],
    ]);
  });
});
