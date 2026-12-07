import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { readFreightMessage } from '../src/suppliers/samo/samo-offer-contents.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenGdsPrice0123456789';
const CHARGES = path.join(SAMO_FIXTURES_DIR, 'charges');
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as unknown;
const message = (file: string): string =>
  (sample(file) as { Booking_CalcClaim: { external_freight_message: string } }).Booking_CalcClaim
    .external_freight_message;
const logged: Record<string, unknown>[] = [];
const logger: SupplierLogger = {
  debug: (fields) => logged.push(fields),
  warn: (fields) => logged.push(fields),
};
const ID = '0x430A00000008000000039000000011000011D0000000006ADD2D40B526';
const GUID = '04105B89-45BF-4991-9C35-7E8FA8C6A849';
/** The offers of the flights of Dubai: the first of 30 kg, the second of 20 kg (the probe). */
const OFFER_30 = '0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47';
const OFFER_20 = '7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512';

describe('SamoAdapter: the price of a tour on a scheduled flight with its flights (stage 10, part 60)', () => {
  let fake: FakeSamoServer;
  const adapterWith = (
    price: { offersMax: number; startWithinMs: number } = { offersMax: 3, startWithinMs: 9_000 },
  ) =>
    new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
      }),
      { waitMs: 3_000, pauseMs: 20 },
      price,
    );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  afterEach(() => {
    fake.reset();
    logged.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  /** A draft of a scheduled flight whose flights are `freights`; the price by the offer chosen. */
  const gdsDraft = (freights: string, calcs: Record<string, unknown>) => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.gds-belek.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_GetFreights', { json: sample(freights) });
    let chosen = '';
    fake.reply('Booking_SetFreight', (params) => {
      chosen = params['offer_guid'] ?? '';
      return { json: sample('kompas.gds-dubai.Booking_SetFreight.json') };
    });
    fake.reply('Booking_CalcClaim', () => ({ json: calcs[chosen] ?? calcs['*'] }));
  };

  it('prices each offer of the same flights and takes the cheapest fare, with its baggage; the other — from and to', async () => {
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {
      [OFFER_30]: sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json'),
      [OFFER_20]: sample('kompas.gds-dubai.Booking_CalcClaim.20kg.json'),
    });

    const said = await adapterWith().calcOffer({ externalId: ID, currencyId: '2', gdsPrice: true });

    expect(said).toMatchObject({
      status: 'priced',
      price: 1405.18,
      currency: 'USD',
      currencyId: '2',
      gds: {
        flights: {
          there: [{ number: 'FZ 1690', departure: { time: '05:55' }, baggageKg: 20 }],
          back: [{ number: 'FZ 1689', arrival: { time: '04:55' }, baggageKg: 20 }],
        },
        fare: { baggage: '20 кг', tariff: null, refund: null },
        others: { from: 1509.54, to: 1509.54 },
      },
    });
    expect(JSON.stringify(said)).not.toMatch(/commission|11\.11|Time-limit|07\.12\.2026/u);
    // One draft: the flights, then each offer chosen and priced, Booking_SetFreight by POST with
    // its JSON body — the parameters not in the address.
    expect(
      fake.requests.map((one) => [one.action, one.method, one.params['claim_guid'], one.body]),
    ).toEqual([
      ['Booking_Init', 'POST', undefined, undefined],
      ['Booking_GetClaimInfo', 'GET', GUID, undefined],
      ['Booking_GetFreights', 'GET', GUID, undefined],
      ['Booking_SetFreight', 'POST', undefined, { claim_guid: GUID, offer_guid: OFFER_30 }],
      ['Booking_CalcClaim', 'GET', GUID, undefined],
      ['Booking_SetFreight', 'POST', undefined, { claim_guid: GUID, offer_guid: OFFER_20 }],
      ['Booking_CalcClaim', 'GET', GUID, undefined],
    ]);
    expect(fake.requests[3]?.params['offer_guid']).toBeUndefined();
  });

  it('prices the one offer of Pegasus: the same flight twice is one, two flights back that do not chain are options', async () => {
    gdsDraft('kompas.gds-antalya-child.Booking_GetFreights.json', {
      '*': sample('kompas.gds-antalya-child.Booking_CalcClaim.json'),
    });

    const said = await adapterWith().calcOffer({ externalId: ID, currencyId: '3', gdsPrice: true });

    expect(said).toMatchObject({
      status: 'priced',
      price: 1806.36,
      currency: 'EUR',
      gds: {
        flights: {
          there: [{ number: 'PC 707', baggageKg: 20 }],
          back: null,
          backOptions: [
            { number: 'PC 706', departure: { time: '00:10' } },
            { number: 'PC 708', departure: { time: '22:15' }, arrivalDayShift: 1 },
          ],
        },
        fare: {
          baggage: 'Включена перевозка 20 кг багажа на пассажира',
          tariff: null,
          refund: null,
        },
        others: null,
      },
    });
    expect(fake.requests.filter((one) => one.action === 'Booking_SetFreight')).toHaveLength(1);
  });

  it('takes no price without the flight: external_freight_error, or no words of the flight — the flights alone (gds)', async () => {
    const calc = sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json') as {
      Booking_CalcClaim: Record<string, unknown>;
    };
    for (const wrong of [
      { external_freight_error: 1 },
      { external_freight_message: '' },
      { external_freight_error: undefined },
    ]) {
      fake.reset();
      gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {
        '*': { Booking_CalcClaim: { ...calc.Booking_CalcClaim, ...wrong } },
      });
      const said = await adapterWith().calcOffer({
        externalId: ID,
        currencyId: '2',
        gdsPrice: true,
      });
      expect(said).toMatchObject({ status: 'gds', flights: { there: [{ number: 'FZ 1690' }] } });
      // No second offer once the draft may hold the flight of the first.
      expect(fake.requests.filter((one) => one.action === 'Booking_SetFreight')).toHaveLength(1);
    }
  });

  it('fails with the error of Booking_SetFreight when nothing was priced, and keeps the price of an offer before it', async () => {
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {});
    fake.reply('Booking_SetFreight', { status: 503, json: { error: 'Service Unavailable' } });
    await expect(
      adapterWith().calcOffer({ externalId: ID, currencyId: '2', gdsPrice: true }),
    ).rejects.toBeInstanceOf(SupplierError);
    // The transport never sends a booking twice.
    expect(fake.requests.filter((one) => one.action === 'Booking_SetFreight')).toHaveLength(1);

    fake.reset();
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {
      [OFFER_30]: sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json'),
    });
    let sets = 0;
    fake.reply('Booking_SetFreight', () => {
      sets += 1;
      return sets === 1
        ? { json: sample('kompas.gds-dubai.Booking_SetFreight.json') }
        : { json: { Booking_SetFreight: { success: 0 } } };
    });
    // The price is of the offer set first: the responder of the price reads the chosen one.
    fake.reply('Booking_CalcClaim', {
      json: sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json'),
    });
    expect(
      await adapterWith().calcOffer({ externalId: ID, currencyId: '2', gdsPrice: true }),
    ).toMatchObject({ status: 'priced', price: 1509.54, gds: { others: null } });
    expect(fake.requests.filter((one) => one.action === 'Booking_CalcClaim')).toHaveLength(1);
  });

  it('prices offersMax offers at most, and starts none after startWithinMs once one is priced', async () => {
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {
      '*': sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json'),
    });
    await adapterWith({ offersMax: 1, startWithinMs: 9_000 }).calcOffer({
      externalId: ID,
      currencyId: '2',
      gdsPrice: true,
    });
    expect(fake.requests.filter((one) => one.action === 'Booking_SetFreight')).toHaveLength(1);

    fake.reset();
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {
      '*': sample('kompas.gds-dubai.Booking_CalcClaim.30kg.json'),
    });
    await adapterWith({ offersMax: 3, startWithinMs: 0 }).calcOffer({
      externalId: ID,
      currencyId: '2',
      gdsPrice: true,
    });
    expect(fake.requests.filter((one) => one.action === 'Booking_SetFreight')).toHaveLength(1);
  });

  it('chooses no flight without gdsPrice: the flights alone, as part 51', async () => {
    gdsDraft('kompas.gds-dubai.Booking_GetFreights.json', {});
    expect(
      await adapterWith().calcOffer({ externalId: ID, currencyId: '2', flights: true }),
    ).toMatchObject({ status: 'gds', flights: { there: [{ number: 'FZ 1690' }] } });
    expect(fake.requests.map((one) => one.action)).not.toContain('Booking_SetFreight');
  });
});

describe('the words of the fare of a scheduled flight priced (stage 10, part 60)', () => {
  it('reads the baggage, the fare and the refund, never the time limit of the airline', () => {
    expect(readFreightMessage(message('kompas.gds-dubai.Booking_CalcClaim.30kg.json'))).toEqual({
      baggage: '30 кг',
      baggageKg: 30,
      tariff: null,
      refund: null,
    });
    expect(readFreightMessage(message('kompas.gds-pattaya.Booking_CalcClaim.json'))).toEqual({
      baggage: 'Перевозка багажа за дополнительную плату',
      baggageKg: null,
      tariff: 'Basic',
      refund: null,
    });
    expect(readFreightMessage('Возврат: Возврат со штрафом 50 EUR\r\nБагаж: 23kg')).toEqual({
      baggage: '23kg',
      baggageKg: 23,
      tariff: null,
      refund: 'Возврат со штрафом 50 EUR',
    });
    expect(readFreightMessage(null)).toEqual({
      baggage: null,
      baggageKg: null,
      tariff: null,
      refund: null,
    });
    // Flights of different baggage: no one number.
    expect(
      readFreightMessage(
        '14.12.2026 FZ 1690 (BSZ 05:55 - DXB 08:55) 30kg\n20.12.2026 FZ 1689 (DXB 22:25 - BSZ 04:55 +1) 20kg',
      ),
    ).toMatchObject({ baggage: null, baggageKg: null });
  });

  it('reads no kilograms off the tail of a longer number, and never the time limit written with a hyphen (review of part 60)', () => {
    expect(readFreightMessage('Багаж: 123kg')).toMatchObject({ baggageKg: null });
    expect(readFreightMessage('Багаж: 23kg')).toMatchObject({ baggageKg: 23 });
    expect(readFreightMessage('Возврат: Тайм-лимит 07.12.2026 23:59\nТариф: Lite')).toEqual({
      baggage: null,
      baggageKg: null,
      tariff: 'Lite',
      refund: null,
    });
  });
});
