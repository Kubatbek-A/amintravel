import {
  ApiErrorSchema,
  EXCURSION_CURRENCIES as API_EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  ExcursionTourSchema,
  ExcursionToursResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { EXCURSION_CURRENCIES, excursionTourDates } from '../src/db/schema.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const UNKNOWN = '01923d4e-0000-7000-8000-000000000000';

/**
 * `/api/excursion-tours` (stage 10, part 97): the managers keep the agency's excursion tours — a
 * tour, its schedule pasted (replaced or added), a date deleted, the list with the nearest date and
 * the lowest price after today, switching off and deleting; the AI reads the tours switched on with
 * their dates after a day (ExcursionTours). Names unique to the run: the database is shared.
 */
describe('the excursion tours of the «AI» section', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  const country = `Турция-${randomUUID().slice(0, 8)}`;
  const tour = (name: string) => ({
    name,
    country,
    route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
    departureCity: 'Бишкек',
    nights: 7,
    arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
    partner: 'Принимающая компания',
    program: 'День 1. Прилёт в Стамбул.\r\n\r\n\r\nДень 2. Троя.  ',
    // Stage 10, part 99: «Важно знать».
    facts: 'Группа обычно 30-35 человек.  ',
  });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const created = async (name: string) => {
    const res = await call('POST', '/excursion-tours', { body: tour(name) });
    expect(res.statusCode).toBe(201);
    return ExcursionTourSchema.parse(res.json());
  };

  it('knows the currencies as the API', () => {
    expect(EXCURSION_CURRENCIES).toEqual(API_EXCURSION_CURRENCIES);
  });

  it('is kept by a manager: a tour, its texts cleaned; signed out — refused', async () => {
    const made = await created('Великолепный век');

    expect(made).toMatchObject({
      name: 'Великолепный век',
      country,
      nights: 7,
      program: 'День 1. Прилёт в Стамбул.\n\nДень 2. Троя.',
      partner: 'Принимающая компания',
      includes: null,
      active: true,
      dates: [],
    });
    expect((await call('GET', '/excursion-tours', { as: null })).statusCode).toBe(401);
    expect(
      (await call('POST', '/excursion-tours', { as: null, body: tour('Другой') })).statusCode,
    ).toBe(401);
    const again = await call('POST', '/excursion-tours', { body: tour('великолепный ВЕК') });
    expect(again.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(again.json()).code).toBe('EXCURSION_TOUR_EXISTS');
  });

  it('keeps «Важно знать» when a save comes without it (a panel of the release before); clears it on null', async () => {
    const made = await created('Старая вкладка');
    expect(made.facts).toBe('Группа обычно 30-35 человек.');
    const withoutFacts: Record<string, unknown> = { ...tour('Старая вкладка') };
    delete withoutFacts['facts'];
    const kept = await call('PUT', `/excursion-tours/${made.id}`, { body: withoutFacts });
    expect(kept.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(kept.json()).facts).toBe('Группа обычно 30-35 человек.');
    const cleared = await call('PUT', `/excursion-tours/${made.id}`, {
      body: { ...withoutFacts, facts: null },
    });
    expect(ExcursionTourSchema.parse(cleared.json()).facts).toBeNull();
    // A tour created without it has none.
    const bare = await call('POST', '/excursion-tours', {
      body: { ...withoutFacts, name: 'Без фактов' },
    });
    expect(bare.statusCode).toBe(201);
    expect(ExcursionTourSchema.parse(bare.json()).facts).toBeNull();
  });

  it('takes a schedule pasted: replaced, then added — a day again gets its new price', async () => {
    const made = await created('Стамбул - Каппадокия');
    const set = async (mode: 'replace' | 'add', dates: [string, number][]) => {
      const res = await call('PUT', `/excursion-tours/${made.id}/dates`, {
        body: {
          mode,
          dates: dates.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' })),
        },
      });
      expect(res.statusCode).toBe(200);
      return ExcursionTourSchema.parse(res.json());
    };

    await set('replace', [
      ['2020-01-05', 400],
      ['2099-01-02', 599],
      ['2099-01-19', 529],
    ]);
    const added = await set('add', [
      ['2099-01-19', 549],
      ['2099-02-02', 529],
    ]);

    expect(added.dates.map((one) => [one.departsOn, one.price])).toEqual([
      ['2020-01-05', 400],
      ['2099-01-02', 599],
      ['2099-01-19', 549],
      ['2099-02-02', 529],
    ]);
    const list = ExcursionToursResponseSchema.parse((await call('GET', '/excursion-tours')).json());
    expect(list.tours.find((one) => one.id === made.id)).toMatchObject({
      next: { departsOn: '2099-01-02', price: 599, currency: 'USD' },
      from: { departsOn: '2099-02-02', price: 529 },
      upcoming: 3,
      past: 1,
    });
    const replaced = await set('replace', [['2099-03-12', 599]]);
    expect(replaced.dates.map((one) => one.departsOn)).toEqual(['2099-03-12']);
  });

  it('deletes a date, refuses too many dates, an unknown tour, a day twice', async () => {
    const made = await created('Бест-комби');
    const day = (at: number) => new Date(Date.UTC(2099, 0, 1 + at)).toISOString().slice(0, 10);
    const many = Array.from({ length: EXCURSION_DATES_MAX }, (_, at) => ({
      departsOn: day(at),
      price: 899,
      currency: 'USD',
    }));
    expect(
      (
        await call('PUT', `/excursion-tours/${made.id}/dates`, {
          body: { mode: 'replace', dates: many },
        })
      ).statusCode,
    ).toBe(200);
    const over = await call('PUT', `/excursion-tours/${made.id}/dates`, {
      body: {
        mode: 'add',
        dates: [{ departsOn: day(EXCURSION_DATES_MAX), price: 899, currency: 'USD' }],
      },
    });
    expect(over.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(over.json()).code).toBe('EXCURSION_TOUR_TOO_MANY_DATES');

    const less = await call('DELETE', `/excursion-tours/${made.id}/dates/${day(0)}`);
    expect(less.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(less.json()).dates).toHaveLength(EXCURSION_DATES_MAX - 1);
    const unknown = await call('PUT', `/excursion-tours/${UNKNOWN}/dates`, {
      body: { mode: 'add', dates: [{ departsOn: day(1), price: 1, currency: 'USD' }] },
    });
    expect(unknown.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(unknown.json()).code).toBe('EXCURSION_TOUR_NOT_FOUND');
    const twice = await call('PUT', `/excursion-tours/${made.id}/dates`, {
      body: {
        mode: 'add',
        dates: [
          { departsOn: day(1), price: 1, currency: 'USD' },
          { departsOn: day(1), price: 2, currency: 'USD' },
        ],
      },
    });
    expect(twice.statusCode).toBe(400);
  });

  it('gives the AI the tours switched on with their dates after a day; deleting takes the dates', async () => {
    const on = await created('Тур включён');
    const off = await created('Тур выключен');
    for (const made of [on, off]) {
      await call('PUT', `/excursion-tours/${made.id}/dates`, {
        body: {
          mode: 'replace',
          dates: [
            { departsOn: '2098-12-26', price: 499, currency: 'USD' },
            { departsOn: '2099-01-02', price: 599, currency: 'USD' },
          ],
        },
      });
    }
    const edited = await call('PUT', `/excursion-tours/${off.id}`, {
      body: { ...tour('Тур выключен'), active: false },
    });
    expect(ExcursionTourSchema.parse(edited.json()).active).toBe(false);

    // The worker's reader (AiTurnModule): over the database of the web application here.
    const read = (await new ExcursionTours(db).active('2098-12-26')).filter(
      (one) => one.country === country && one.name.startsWith('Тур '),
    );
    expect(read.map((one) => [one.name, one.dates.map((date) => date.departsOn)])).toEqual([
      ['Тур включён', ['2099-01-02']],
    ]);
    expect(read[0]).toMatchObject({ partner: 'Принимающая компания', departureCity: 'Бишкек' });

    expect((await call('DELETE', `/excursion-tours/${on.id}`)).statusCode).toBe(204);
    expect((await call('GET', `/excursion-tours/${on.id}`)).statusCode).toBe(404);
    const left = await db.select().from(excursionTourDates);
    expect(left.some((row) => row.tourId === on.id)).toBe(false);
    expect((await call('DELETE', `/excursion-tours/${on.id}`)).statusCode).toBe(404);
  });
});
