import { describe, expect, it } from 'vitest';
import { INSTAGRAM_LIST_MAX_PARTS, INSTAGRAM_LIST_PART_MAX_BYTES } from './offer-list.js';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  datesShown,
  excursionDetailsForAi,
  EXCURSION_LIST_HEAD,
  excursionCountries,
  excursionForAi,
  excursionLines,
  excursionList,
  excursionListShown,
  excursionProgramForAi,
  findExcursionTour,
  restKindKnown,
  withoutPartner,
} from './excursion-tours-for-ai.js';

const dates = (rows: [string, number][]) =>
  rows.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' as const }));

describe('«Важно знать» and the posters as the model reads them (stage 10, part 99)', () => {
  it('gives the facts and each poster with its period, its facts and its dates, the partner cut', () => {
    const tour: ExcursionTourData = {
      id: 't',
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '300 USD',
      singleFee: '200 USD',
      program: null,
      partner: 'Наследие Турции',
      note: 'Только менеджеру',
      facts: 'Группа обычно 30-35 человек. Принимает «Наследие Турции».',
      dates: dates([
        ['2026-12-26', 499],
        ['2027-02-13', 529],
      ]),
      posters: [
        {
          id: 'p',
          title: 'Январь–март',
          text: 'Афиша',
          facts: 'Авиакомпания AJet',
          startsOn: '2027-01-01',
          endsOn: '2027-03-31',
          photos: [],
        },
      ],
      programFile: null,
    };
    const details = excursionDetailsForAi(tour);
    expect(details.facts).toBe('Группа обычно 30-35 человек. Принимает.');
    expect(details.posters).toEqual([
      {
        // The long and the middle dash as the short hyphen (the owner, part 25).
        title: 'Январь-март',
        period: '01.01.2027 - 31.03.2027',
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2027', price_from: '529 USD' }],
        // Stage 10, part 100: no photo of it — none promised.
        has_photo: false,
      },
    ]);
    expect(JSON.stringify(details)).not.toMatch(/Наследи|Только менеджеру|Афиша/u);
    // A tour without them reads as before: no new fields.
    expect(excursionDetailsForAi({ ...tour, facts: null, posters: [] })).not.toHaveProperty(
      'facts',
    );
    expect(excursionDetailsForAi({ ...tour, facts: null, posters: [] })).not.toHaveProperty(
      'posters',
    );
  });
});

const INCLUDES =
  'Авиаперелёты (обратно с пересадкой)\nПроживание в отелях 4*/5*\nПитание: завтраки, в последнем отеле всё включено\nТрансфер из аэропорта и обратно\nГид-историк\nМедицинская страховка';
const FEE = '250–300 $ с взрослого (ужины и входные билеты)';

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: INCLUDES,
  arrivalFee: FEE,
  singleFee: null,
  program:
    'НАСЛЕДИЕ ТУРЦИИ\nДень 1. Прилёт в Стамбул, встреча с гидом компании «Наследие Турции».\nДень 2. Троя.',
  partner: 'Наследие Турции',
  note: 'Бронь через партнёра',
  dates: dates([
    ['2026-12-26', 499],
    ['2027-01-02', 599],
    ['2027-01-04', 599],
    ['2027-01-30', 529],
    ['2027-02-13', 529],
    ['2027-03-05', 599],
    ['2027-03-27', 529],
  ]),
};
const KOMBI: ExcursionTourData = {
  ...VEK,
  id: 'kombi',
  name: 'Бест-комби',
  route: 'Стамбул 2 ночи + Анталия 5 ночей',
  includes: 'Авиаперелёты, отели, завтраки и ужины в Стамбуле, всё включено в Анталии',
  arrivalFee: null,
  singleFee: '250 $',
  program: null,
  dates: dates([
    ['2026-12-27', 1099],
    ['2027-01-03', 899],
  ]),
};
const KAPPADOKIA: ExcursionTourData = {
  ...VEK,
  id: 'kap',
  name: 'Стамбул - Каппадокия',
  route: 'Стамбул - Анкара - Каппадокия - Памуккале - Анталия',
  dates: dates([['2026-12-25', 599]]),
};

/** The excursion tours as the model and the customer get them (stage 10, part 97). */
describe('the excursion tours for the AI', () => {
  it('names the dates in the customer’s window; none there — the nearest to it; none asked — the nearest', () => {
    expect(datesShown(VEK.dates, { from: '2027-01-01', to: '2027-01-10' })).toEqual({
      dates: dates([
        ['2027-01-02', 599],
        ['2027-01-04', 599],
      ]),
      inWindow: true,
    });
    expect(datesShown(VEK.dates, { from: '2027-02-20', to: '2027-02-25' })).toEqual({
      dates: dates([
        ['2027-01-30', 529],
        ['2027-02-13', 529],
        ['2027-03-05', 599],
      ]),
      inWindow: false,
    });
    expect(datesShown(VEK.dates, null).dates.map((one) => one.departsOn)).toEqual([
      '2026-12-26',
      '2027-01-02',
      '2027-01-04',
      '2027-01-30',
      '2027-02-13',
      '2027-03-05',
    ]);
  });

  it('writes the list in one template: the price from a person, the dates, what is included, the required fee', () => {
    const made = excursionList(
      'Турция',
      [
        { tour: VEK, ...datesShown(VEK.dates, { from: '2027-01-01', to: '2027-01-10' }) },
        { tour: KOMBI, ...datesShown(KOMBI.dates, { from: '2027-01-01', to: '2027-01-10' }) },
      ],
      'whatsapp',
    );

    expect(made.listed).toBe(2);
    expect(made.list).toMatchObject({ kind: 'excursions', key: 'excursions:турция', count: 2 });
    expect(made.list.text).toBe(
      [
        '🗺️ Экскурсионные туры: Турция',
        '💰 Цены от, на человека при двухместном размещении. Точную сумму и наличие мест подтвердит менеджер',
        '',
        '🚌 Великолепный век',
        '📍 Стамбул - Троя - Айдын - Памуккале - Анталия',
        '✈️ Вылет из Бишкека, 7 ночей',
        '📅 02.01.2027 - от 599 USD',
        '📅 04.01.2027 - от 599 USD',
        '✅ Включено: Авиаперелёты (обратно с пересадкой); Проживание в отелях 4*/5*; Питание: завтраки, в последнем отеле всё включено; Трансфер из аэропорта и обратно; Гид-историк; Медицинская страховка',
        '❗ Обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты)',
        '',
        '🚌 Бест-комби',
        '📍 Стамбул 2 ночи + Анталия 5 ночей',
        '✈️ Вылет из Бишкека, 7 ночей',
        '📅 03.01.2027 - от 899 USD',
        '✅ Включено: Авиаперелёты, отели, завтраки и ужины в Стамбуле, всё включено в Анталии',
        '🛏️ Доплата за одноместное размещение: 250 $',
      ].join('\n'),
    );
    expect(made.list.text).not.toMatch(/[—–]|Наследие/u);
    expect(excursionListShown(made.list.text)).toBe(true);
    expect(excursionListShown('Подобрала варианты на Хайнань')).toBe(false);
  });

  it('cuts the list of Instagram into parts of its size, a tour a part, three parts at most', () => {
    const shown = [VEK, KOMBI, KAPPADOKIA, { ...VEK, id: 'four', name: 'Четвёртый' }].map(
      (tour) => ({ tour, ...datesShown(tour.dates, null) }),
    );

    const made = excursionList('Турция', shown, 'instagram');

    expect(made.listed).toBe(INSTAGRAM_LIST_MAX_PARTS);
    expect(made.list.parts).toHaveLength(INSTAGRAM_LIST_MAX_PARTS);
    for (const part of made.list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
    }
    expect(made.list.parts![0]).toMatch(/^🗺️ Экскурсионные туры: Турция\n/u);
    expect(made.list.parts![0]).toContain('❗ Обязательная доплата по прилёте: 250-300 $');
    expect(made.list.text).toBe(made.list.parts!.join('\n\n'));
    expect(made.list.count).toBe(3);
  });

  it('gives the model the tour without its partner and the managers’ note, the fee as it is', () => {
    const ai = excursionForAi({ tour: VEK, ...datesShown(VEK.dates, null) }, null);

    expect(ai).toEqual({
      tour: 'Великолепный век',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departure_city: 'Бишкек',
      nights: 7,
      dates: [
        { date: '26.12.2026', price_from: '499 USD' },
        { date: '02.01.2027', price_from: '599 USD' },
        { date: '04.01.2027', price_from: '599 USD' },
        { date: '30.01.2027', price_from: '529 USD' },
        { date: '13.02.2027', price_from: '529 USD' },
        { date: '05.03.2027', price_from: '599 USD' },
      ],
      more_dates: 1,
      includes: INCLUDES,
      arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
      single_fee: null,
    });
    expect(JSON.stringify(ai)).not.toMatch(/Наследие|партн/u);
    expect(
      excursionForAi(
        { tour: KOMBI, ...datesShown(KOMBI.dates, { from: '2027-02-01', to: '2027-02-05' }) },
        { from: '2027-02-01', to: '2027-02-05' },
      ),
    ).toMatchObject({ near_dates_asked: true, arrival_fee: null, single_fee: '250 $' });
  });

  it('takes the partner out of the program, in any case, with its quotes', () => {
    expect(excursionProgramForAi(VEK)).toBe(
      'День 1. Прилёт в Стамбул, встреча с гидом компании.\nДень 2. Троя.',
    );
    expect(withoutPartner('Тур от «Наследие Турции» и НАСЛЕДИЕ  ТУРЦИИ.', 'Наследие Турции')).toBe(
      'Тур от и.',
    );
    expect(withoutPartner('Тур', null)).toBe('Тур');
    expect(excursionProgramForAi({ ...VEK, program: null })).toBeNull();
  });

  it('finds a tour by its name in other words: case, quotes, dashes', () => {
    const all = [VEK, KOMBI, KAPPADOKIA];
    expect(findExcursionTour(all, 'великолепный век')?.id).toBe('vek');
    expect(findExcursionTour(all, '«Бест комби»')?.id).toBe('kombi');
    expect(findExcursionTour(all, 'Стамбул – Каппадокия')?.id).toBe('kap');
    expect(findExcursionTour(all, 'Каппадокия')?.id).toBe('kap');
    expect(
      findExcursionTour([...all, { ...VEK, id: 'two', name: 'Стамбул и Анталия' }], 'Стамбул'),
    ).toBeUndefined();
    expect(findExcursionTour(all, 'Египет')).toBeUndefined();
  });

  it('groups the countries and their tours for the turn’s line', () => {
    expect(excursionCountries([VEK, KOMBI, { ...KAPPADOKIA, country: 'турция' }])).toEqual([
      { country: 'Турция', tours: ['Великолепный век', 'Бест-комби', 'Стамбул - Каппадокия'] },
    ]);
  });

  it('reads the kind of the rest said by the customer, or the question asked, as known', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const said = (text: string) => restKindKnown([{ author: 'customer', text }], countries);
    expect(said('Хотим в Турцию 10 января, двое взрослых')).toBe(false);
    expect(said('Хотели бы в Турцию в Кемер')).toBe(false);
    expect(said('Хотим в Турцию на море, в отель всё включено')).toBe(true);
    expect(said('Интересует экскурсионный тур по Турции')).toBe(true);
    expect(said('Можно по городам поездить?')).toBe(true);
    expect(said('Расскажите про Великолепный век')).toBe(true);
    expect(said('Нам на пляж')).toBe(true);
    expect(
      restKindKnown(
        [
          { author: 'customer', text: 'Хотим в Турцию' },
          {
            author: 'ai',
            text: 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?',
          },
        ],
        countries,
      ),
    ).toBe(true);
  });

  it('reads a question of the kind without the word «экскурсия» as asked (the final review)', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const askedBy = (text: string) =>
      restKindKnown(
        [
          { author: 'customer', text: 'Хотим в Турцию' },
          { author: 'ai', text },
          { author: 'customer', text: 'первое' },
        ],
        countries,
      );
    expect(askedBy('Вам интереснее отдых в отеле на море или тур по городам?')).toBe(true);
    expect(askedBy('Пляжный отдых или групповой тур с гидом по городам?')).toBe(true);
    expect(askedBy('Деңиз эс алуу же шаарлар боюнча саякат?')).toBe(true);
    expect(askedBy('Какой у вас бюджет?')).toBe(false);
  });

  it('takes the partner out in its forms and with its hyphen, never out of the middle of a word (the final review)', () => {
    expect(
      withoutPartner('Гид «Наследия Турции» встретит; отдых в Турции', 'Наследие Турции'),
    ).toBe('Гид встретит; отдых в Турции');
    expect(withoutPartner('Best Service (Best-Service)', 'Best Service')).toBe('()');
    expect(withoutPartner('ТурПлюсы', 'ТурПлюс')).toBe('');
    expect(withoutPartner('Отель ТурПлюсовский', 'ТурПлюс')).toBe('Отель ТурПлюсовский');
    expect(withoutPartner('Тур от ТурПлюс', 'ТурПлюс')).toBe('Тур от');
    expect(withoutPartner('Отдых в Турции', 'Наследие Турции')).toBe('Отдых в Турции');
  });

  it('lists the tours of a country without the partner’s name, and finds a tour by the name so given (the final review)', () => {
    const named = {
      ...VEK,
      name: 'Наследие Турции - Великолепный век',
      partner: 'Наследие Турции',
    };
    const listed = excursionCountries([named])[0]!.tours[0]!;
    expect(listed).toBe('Великолепный век');
    expect(listed).not.toContain('Наследие');
    expect(findExcursionTour([named, KOMBI], listed)?.id).toBe('vek');
    expect(findExcursionTour([named, KOMBI], 'Наследие Турции - Великолепный век')?.id).toBe('vek');
  });

  it('tells the countries with tours in the turn, and asks the kind first while it is not known', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const open = excursionLines(countries, true).join('\n');
    expect(open).toContain('Турция - «Великолепный век», «Бест-комби»');
    // Stage 10, part 102: the question of Turkey.
    expect(open).toContain(
      'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?',
    );
    expect(open).toContain('rest_kind_unknown');
    const known = excursionLines(countries, false).join('\n');
    expect(known).toContain('search_excursion_tours');
    expect(known).not.toContain('rest_kind_unknown');
    expect(excursionLines([], true)).toEqual([]);
    expect(open).not.toMatch(/[—–]/u);
    expect(EXCURSION_LIST_HEAD).toBe('🗺️ Экскурсионные туры:');
  });
});
