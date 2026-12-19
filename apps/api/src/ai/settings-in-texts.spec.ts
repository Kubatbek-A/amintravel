import { createHash } from 'node:crypto';
import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { FunctionTool } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { valueOr } from '../settings/setting-value.js';
import { AI_RULES, aiRules, DEFAULT_RULE_VALUES, ruleValues } from './ai-context.js';
import { definitionsWith, starsFrom, starsWords } from './ai-tools.js';
import { lostDaysForAi, type OfferFlightsOf } from './flight-days.js';
import { type ListedOffer, listTextsOf, mealWords, offerList, PRICE_LINE } from './offer-list.js';

/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>>) => ({
  get: <K extends SettingKey>(key: K) =>
    Promise.resolve(
      (Object.hasOwn(values, key) ? values[key] : settingDefinition(key).default) as never,
    ),
});

/** The words of the meal codes in the rules before stage 10, part 11, and since (the dictionary). */
const MEALS_BEFORE =
  'Питание по его коду называй словами (AI — всё включено, UAI — ультра всё включено, HB — завтрак и ужин, BB — завтраки, RO — без питания)';
const MEALS_NOW =
  'Питание по его коду называй словами (AI — всё включено, UAI — ультра всё включено, HB — полупансион (завтрак и ужин), BB — питание на базе завтрака, FB — полный пансион (завтрак, обед и ужин), RO — без питания, OB — без питания)';

const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'sea',
  index: 1,
  hotelName: 'SEA STAR',
  stars: 4,
  resortName: 'ALANIA',
  room: 'Standard Room',
  meal: 'BB',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_000,
  currency: 'USD',
  raw: { checkOut: '2026-12-27' },
  ...extra,
});

const TEXTS = listTextsOf({
  priceLine: { line: '💵 цены на сегодня' },
  mealWords: { words: 'BB: завтраки' },
  ownBedFromAge: 1,
  directionNames: { names: 'Alania = Аланья' },
});

describe('the rules and the texts by the settings (stage 10, part 11)', () => {
  it('keeps the rules of before at the defaults, but the words of the meal codes of the one dictionary', () => {
    expect(aiRules(DEFAULT_RULE_VALUES)).toBe(AI_RULES);
    expect(AI_RULES).toContain(MEALS_NOW);
    expect(
      createHash('sha256').update(AI_RULES.replace(MEALS_NOW, MEALS_BEFORE)).digest('hex'),
      // Stage 10, part 15: the dates of a window, other_lengths, cheaper_date; part 16: the occasions, the long ones;
      // part 17: the arrival elsewhere and the hotel on request; its final review: the transfer by the package;
      // part 18: a group of six and more, rooms alike; its final review: the exception to the questions, a child of 12 alone;
      // part 19: the levels of price to choose without a budget; part 22: the ages taken by assumption — by the sales;
      // part 25 (and its final review): the samples with a short hyphen, none of the photos — of the hotel and the room;
      // part 26: the phone asked by the rules of the channel, the number written — to create_lead;
      // part 30: the handoff by the rules of the handoff, the term - reply_promise;
      // part 32c: the advice names the hotel, not its number, the other dates by the sales (and the review: three «варианта», «этот отель»);
      // part 34b: no rule of cheaper_date; part 34c: the airline and the charter are new conditions;
      // part 35a: no rating of the guests, the rule of a question of the rating;
      // part 35b: «откуда дешевле» — compare_departures, a search from another city when asked;
      // part 37a: the handoff when asked, agreed, displeased or twice not helped, a note otherwise; a voice message unclear;
      // part 39: high_guest_score without a figure, no photos told unasked;
      // part 41: the price the total with the required extras, the optional ones asked, the dinner;
      // part 42: the data asked before the first search, the rooms of a big company, the photos
      // only asked, no room only unless asked, the bed of a child by child_bed;
      // part 47: hotel_places and flight_seats for availability, flight_kind, excursions
      // («есть» only to a question of the places: the review);
      // part 51: the aircraft, the length and the change of a flight (task 3); the rooms of a
      // family with a teenager asked, one room of a small family (task 4);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line; the owner, 2026-12-02: no offer of other dates in the answer with the list;
      // part 55: the list before the reply, the hotel and its number, the term once in the words of reply_promise, no photos with a list;
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice;
      // no family room among the required candidates;
      // part 67: a child without a bed told when asked, advised on request and with a lead, not unasked with a list;
      // part 71: what to pass in show of send_hotel_photos, the example told as one, none of a kind;
      // part 90: a question of reference answered by find_facts only, its source not named.
      // part 92: the places of the children in words, only what holds the party advised.
      // part 93: flight_notes, relaxed / carried_over / differs said, more_hotels and «горящие»,
      // a budget in tenge, the consent to a variant — a lead.
      // part 94: nothing from the customer's city on his dates — the list of another city by the
      // code, said by departure_note; departure_only; the next search from his city again;
      // its final review: departure_only — no other city named to him.
      // part 95: a file not read not talked of, the first message of any kind; a variant chosen —
      // a lead, no list in WhatsApp; an empty search names what there is, no manager before it.
      // part 97: the excursion tours — their tools, the price from with the fee on arrival, their
      // city, no partner, no files.
      // part 100: the files of the tours by the code, promised only when they go; the photo asked.
      // part 102: the nearest dates of the excursion tours sent at once, one question of the date;
      // the list of the nearest day of the hotels shown by the code (nearest_shown, nearest_search).
      // part 107: set_follow_up of «подумаю» and «напишу позже», no word of it to the customer.
      // part 110 (final review): the departure is not passed until the customer named it.
    ).toBe('805fdd6edee76f6e3eb1e27943d2f450dd02001a190a58f32ed9a33a8932430d');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
    const rules = aiRules(
      await ruleValues(
        settingsOf({
          'search.defaultDeparture': { city: 'Алматы' },
          'ai.listPriceLine': { line: '💵 цены на сегодня' },
          'ai.mealWords': { words: 'BB: завтраки\nALL INCLUSIVE: всё включено' },
          'ai.mandatoryHandoff': { cases: 'группа от 10 человек;\nкруиз' },
        }),
      ),
    );
    expect(rules).toContain(
      'город вылета не спрашивай и в departure не передавай, пока клиент сам его не назвал: поиск сам возьмёт Алматы (или город правила страны).',
    );
    expect(rules).toContain('Строку «цены на сегодня» система пишет в каждом списке вариантов');
    expect(rules).toContain('Питание по его коду называй словами (BB — завтраки): это не вопрос');
    expect(rules).toContain('\n- Сразу передавай менеджеру: группа от 10 человек; круиз.\n');
    expect(rules).not.toContain('Бишкек');

    const none = aiRules({ ...DEFAULT_RULE_VALUES, handoff: '' });
    expect(none).not.toContain('Сразу передавай менеджеру');
    expect(none.split('\n')).toHaveLength(AI_RULES.split('\n').length - 1);
    // A value not of the form of the setting is its default.
    expect(await ruleValues(settingsOf({ 'search.defaultDeparture': 7 }))).toEqual(
      DEFAULT_RULE_VALUES,
    );
    expect(valueOr('search.hotelVariants', 0)).toBe(12);
  });

  it('gives the tools as they are at the defaults, and with the city and the stars of the settings', () => {
    const tools = [
      {
        type: 'function',
        name: 'search_tours',
        description: 'stars — пустой список: 4–5★ (так подбирает турфирма)',
        parameters: { departure: { description: 'Город вылета; null — Бишкек' } },
        strict: true,
      },
    ] as unknown as readonly FunctionTool[];

    expect(definitionsWith(tools, 'Бишкек', 4)).toBe(tools);
    const changed = JSON.stringify(definitionsWith(tools, 'Ош "$&"', 5));
    expect(changed).toContain('null — Ош \\"$&\\"');
    expect(changed).toContain('пустой список: 5★ (так');
    expect(changed).not.toContain('Бишкек');
    expect(starsFrom(4)).toEqual([4, 5]);
    expect(starsFrom(5)).toEqual([5]);
    // Stage 10, part 12: «от 1» is any stars — the hotels of none too.
    expect(starsFrom(1)).toEqual([]);
    expect(starsFrom(2)).toEqual([2, 3, 4, 5]);
    expect([starsWords(4), starsWords(3), starsWords(5)]).toEqual(['4–5★', '3–5★', '5★']);
  });

  it('writes the list of the customer with the line of the prices, the meal words and the names of the settings', () => {
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
    const input = {
      kind: 'hotels' as const,
      offers: [offer()],
      links: new Map<string, string | null>(),
      place: 'Турция',
      departure: 'Бишкек',
      texts: TEXTS,
    };
    expect(offerList(input)?.text).toBe(
      [
        '20.12.2026-27.12.2026',
        'Турция из Бишкека',
        '🍽️ завтраки',
        '📆 8 дней / 7 ночей',
        '👫 2 взрослых',
        '💵 цены на сегодня',
        '',
        '№1 Sea Star 4* (Аланья)',
        'BB    Standard Room',
        '1 000 USD',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!.text;
    expect(instagram).toContain('№1 Sea Star 4★\n📍 Аланья');
    expect(instagram).toContain('📅 20.12, 7 ночей\n🍽 завтраки, номер Standard Room');
    expect(instagram.split('\n\n').at(-1)).toBe('💵 цены на сегодня');
    expect(mealWords('bb', TEXTS.meals)).toBe('завтраки');
    expect(mealWords('HB', TEXTS.meals)).toBe('питание HB');
  });

  it('counts the places of the children from the age of the setting (the room’s line since stage 10, part 92)', () => {
    const family = offer({
      adults: 2,
      childrenAges: [1],
      price: 1_200,
      raw: { checkOut: '2026-12-27', placement: '2+1(0-1,99)no exb' },
    });
    const input = {
      kind: 'variants' as const,
      offers: [family],
      links: new Map<string, string | null>(),
      place: 'Турция',
      departure: 'Бишкек',
    };
    // Stage 10, part 92: how the child sleeps is the room's line; an infant needs no place.
    expect(offerList(input)?.text).toContain('№1 BB    Standard Room\n');
    expect(offerList({ ...input, texts: TEXTS })?.text).toContain(
      '№1 BB    Standard Room / ребёнок с родителями, без доп. кровати\n',
    );
  });

  it('counts the days of rest lost by the times of the settings', () => {
    const leg = (date: string, departs: string, lands: string) => ({
      date,
      number: 'EV 1',
      airline: 'Eval Air',
      aircraft: null,
      departure: { town: 'A', airport: null, code: null, terminal: null, time: departs },
      arrival: { town: 'B', airport: null, code: null, terminal: null, time: lands },
      arrivalDayShift: 0,
      seats: 'yes' as const,
      baggageKg: 20,
      handBaggageKg: null,
    });
    const flights: OfferFlightsOf = {
      there: [leg('2026-12-31', '17:35', '23:55')],
      back: [leg('2027-01-07', '08:00', '13:10')],
    };
    const trip = { checkIn: '2026-12-31', checkOut: '2027-01-07' };
    expect(lostDaysForAi(flights, trip)).toContain('первый день отдыха теряется');
    expect(lostDaysForAi(flights, trip, { lateFrom: '23:59', earlyUntil: '07:00' })).toBeNull();
    expect(lostDaysForAi(flights, trip, { lateFrom: '23:59', earlyUntil: '09:00' })).toContain(
      'Вылет обратно в 08:00',
    );
  });
});
