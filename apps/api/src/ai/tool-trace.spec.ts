import { describe, expect, it } from 'vitest';
import { TOOL_TRACE_RETENTION_DAYS, TRACE_PARAMS, traceParams, traceResult } from './tool-trace.js';

/*
 * The trace of the calls of the tools without a customer's data (stage 10, part 49; the owner,
 * 2026-12-01: 30 days, without the name, the phone and the text of the messages).
 */
describe('the trace of a call of a tool', () => {
  it('keeps the parameters of the search: cities, country, places, dates, nights, party, rooms, stars, meals, budget, flight', () => {
    expect(
      traceParams({
        departure: 'Бишкек',
        country: 'Турция',
        resorts: ['Кемер', 'Сиде'],
        direction: null,
        check_in_from: '2026-12-25',
        check_in_to: '2026-12-31',
        nights_from: 7,
        nights_to: 7,
        adults: 2,
        children_ages: [4, 9],
        rooms: [{ adults: 2, children_ages: [4], name: 'Айгуль' }, 'не номер'],
        stars: [4, 5],
        meals: ['AI'],
        budget_max: 2000,
        budget_currency: 'USD',
        charter_only: true,
        airline: 'Air Astana',
        hotel: 'Rixos Premium Belek',
        must_include: { from: '2026-12-31', to: '2027-01-02', note: 'Айгуль' },
        occasion: 'юбилей Айгуль',
      }),
    ).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      resorts: ['Кемер', 'Сиде'],
      direction: null,
      check_in_from: '2026-12-25',
      check_in_to: '2026-12-31',
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [4, 9],
      rooms: [{ adults: 2, children_ages: [4] }, 'не номер'],
      stars: [4, 5],
      meals: ['AI'],
      budget_max: 2000,
      budget_currency: 'USD',
      charter_only: true,
      airline: 'Air Astana',
      hotel: 'Rixos Premium Belek',
      // The days of an occasion: its dates only; the words of the customer for it are not kept.
      must_include: { from: '2026-12-31', to: '2027-01-02' },
    });
  });

  it('keeps nothing of a name, a phone, a note, a summary or a question of the customer', () => {
    expect(
      traceParams({
        offer: '№2',
        list: null,
        customer_name: 'Айгуль Маматова',
        customer_phone: '+996700123456',
        accepted_price: '1 200 USD',
        children_ages_assumed: [11],
      }),
    ).toEqual({ offer: '№2', list: null });
    expect(
      traceParams({ reason: 'customer_asked', summary: 'Хочет скидку, тел. 0700123456' }),
    ).toEqual({ reason: 'customer_asked' });
    expect(traceParams({ note: 'Спросить про визу для Айгуль' })).toEqual({});
    expect(traceParams({ query: 'можно ли в рассрочку' })).toEqual({});
    for (const field of ['customer_name', 'customer_phone', 'note', 'summary', 'query', 'room']) {
      expect(TRACE_PARAMS).not.toContain(field);
    }
  });

  it('cuts a long text and a long list, and drops an object that is not a room', () => {
    const traced = traceParams({
      hotel: 'Х'.repeat(200),
      resorts: Array.from({ length: 40 }, (_, at) => `Курорт ${at}`),
      country: { name: 'Турция' },
      departure: Number.NaN,
    });
    expect(traced['hotel']).toBe('Х'.repeat(60));
    expect(traced['resorts']).toHaveLength(20);
    expect(traced).not.toHaveProperty('country');
    expect(traced['departure']).toBeNull();
  });

  it('keeps the status, the codes, the numbers, the switches and the length of every list of an answer, no text', () => {
    expect(
      traceResult({
        status: 'found',
        total: 120,
        partial: true,
        customer_gets_list: true,
        offers: [{ hotel: 'Rixos' }, { hotel: 'Titanic' }],
        dates: [],
        message: 'Список уйдёт клиенту сразу после твоего ответа.',
        instructions: 'Скажи клиенту, Айгуль, что менеджер свяжется',
        departure_used: 'Алматы',
        flight_kinds: 'charter',
        cheapest_other: { price: '900 USD' },
      }),
    ).toEqual({
      status: 'found',
      total: 120,
      partial: true,
      customer_gets_list: true,
      departure_used: 'Алматы',
      flight_kinds: 'charter',
      lists: { offers: 2, dates: 0 },
    });
    expect(traceResult({ error: 'supplier_unavailable', message: 'Поставщик не ответил' })).toEqual(
      {
        error: 'supplier_unavailable',
      },
    );
    expect(traceResult(null)).toEqual({});
  });

  it('is kept 30 days (the owner, 2026-12-01)', () => {
    expect(TOOL_TRACE_RETENTION_DAYS).toBe(30);
  });
});
