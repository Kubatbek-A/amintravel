import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { excursionLeadFields } from './ai-leads.js';

const TOUR: ExcursionTourData = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты, отели 4*/5*, завтраки, гид-историк',
  arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
  singleFee: '250 $',
  program: 'День 1. Стамбул.',
  partner: 'Принимающая компания',
  note: 'Бронь через партнёра за 10 дней',
  dates: [{ departsOn: '2027-01-02', price: 599, currency: 'USD' }],
};

/** The lead of an excursion tour (stage 10, part 97): what the manager reads in it. */
describe('the fields of a lead of an excursion tour', () => {
  it('names the tour, its route, date, nights, party, the price from and the fee; the partner in the note', () => {
    const fields = excursionLeadFields({
      tour: TOUR,
      date: TOUR.dates[0]!,
      adults: 2,
      childrenAges: [7],
      phoneRefused: true,
    });

    expect(fields).toEqual({
      hotelName: 'Экскурсионный тур «Великолепный век»',
      resortName: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      checkIn: '2027-01-02',
      nights: 7,
      adults: 2,
      childrenAges: [7],
      priceAtSearch: 599,
      currency: 'USD',
      tour: 'Экскурсионный тур. Цена от 599 USD на человека при двухместном размещении; обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты)',
      note: [
        'Экскурсионный тур «Великолепный век» (Турция): Стамбул - Троя - Айдын - Памуккале - Анталия.',
        'Вылет из Бишкека 02.01.2027, 7 ночей; 2 взрослых, 1 ребёнок (7 лет).',
        'Цена от 599 USD на человека при двухместном размещении: точную сумму и места подтвердить у принимающей компании.',
        'Обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты).',
        'Доплата за одноместное размещение: 250 $.',
        'Принимающая компания: Принимающая компания.',
        'Примечание: Бронь через партнёра за 10 дней',
        'Телефон не дал.',
      ].join('\n'),
    });
  });

  it('has no line of a fee the tour has none of, nor of a partner not named', () => {
    const fields = excursionLeadFields({
      tour: { ...TOUR, arrivalFee: null, singleFee: null, partner: null, note: null },
      date: { departsOn: '2027-01-03', price: 899, currency: 'USD' },
      adults: 1,
      childrenAges: [],
    });

    expect(fields.tour).toBe(
      'Экскурсионный тур. Цена от 899 USD на человека при двухместном размещении',
    );
    expect(fields.note).not.toMatch(/доплата|Принимающая|Примечание|Телефон/u);
  });
});
