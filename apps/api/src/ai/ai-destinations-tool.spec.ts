import { describe, expect, it } from 'vitest';
import {
  type DestinationOption,
  countriesByDeparture,
  departuresShown,
} from '../destinations/destination-calendar.js';
import { NO_HOTEL_LINKS } from '../hotels/hotel-links.js';
import { NO_LINK_SEARCH } from '../hotels/hotel-link-search.js';
import { NO_HOTEL_DETAILS } from '../search/hotel-details.js';
import { NO_HOTEL_VARIANTS } from '../search/hotel-variants.js';
import { AI_RULES } from './ai-context.js';
import { AiTools, DESTINATIONS_KNOWLEDGE_QUERY } from './ai-tools.js';
import { SETTINGS } from '@amin/contracts';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '01a19a82-0000-7000-8000-000000000001', language: 'ru' as const };

const EGYPT: DestinationOption = {
  country: 'Египет',
  departures: [
    {
      departure: 'Бишкек',
      blockDates: ['2026-12-04', '2026-12-11'],
      otherDays: 0,
      otherDates: [],
      blockTours: ['EG: Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
      otherTours: [],
    },
  ],
};
const TURKEY: DestinationOption = {
  country: 'Турция',
  departures: [
    {
      departure: 'Бишкек',
      blockDates: [],
      otherDays: 31,
      otherDates: Array.from(
        { length: 31 },
        (_, day) => `2026-12-${String(day + 1).padStart(2, '0')}`,
      ),
      blockTours: [],
      otherTours: [
        'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
        'TR: Dynamic Стамбул из Бишкека (GDS)',
      ],
    },
  ],
};

/** No direction stopped: the tests of the calendar itself. */
const NO_STOPS = { countries: '', reason: '' };

/** The agency's notes of the seasons of a test (stage 9, part 1). */
const SEASONS = 'Ноябрь–апрель: ОАЭ, Таиланд. Хайнань — из Алматы.';

function toolsWith(options: DestinationOption[], stopped: unknown = NO_STOPS) {
  const asked: unknown[] = [];
  const knowledge: unknown[] = [];
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    {
      get: (key: string) =>
        Promise.resolve(
          key === 'ai.seasonNotes'
            ? { notes: SEASONS }
            : key === 'search.fallbackDepartures'
              ? SETTINGS['search.fallbackDepartures'].default
              : stopped,
        ),
    } as never,
    { create: unused },
    { active: unused },
    {
      find: (query, options) => {
        knowledge.push({ query, options });
        return Promise.resolve({
          method: 'text',
          articles: [
            {
              id: '01923d4e-0000-7000-8000-000000000001',
              title: 'Визы: куда без визы',
              content: 'Египет — нужна виза.',
              language: 'ru',
              updated: '2026-11-04',
            },
          ],
        });
      },
    },
    NO_HOTEL_DETAILS,
    NO_HOTEL_LINKS,
    NO_HOTEL_VARIANTS,
    NO_LINK_SEARCH,
    {
      forWindow: (window) => {
        asked.push(window);
        return Promise.resolve(options);
      },
    },
  );
  return { tools, asked, knowledge };
}

const call = (tools: AiTools, input: Record<string, unknown>) =>
  tools.call('suggest_destinations', JSON.stringify(input), CONTEXT);

describe('the tool suggest_destinations (stage 6, part 5k)', () => {
  it('gives the countries of the window as the calendar orders them, the block packages named, with the agency’s notes', async () => {
    const { tools, asked, knowledge } = toolsWith([EGYPT, TURKEY]);

    const result = await call(tools, {
      departure: null,
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });

    expect(asked).toEqual([{ from: '2026-12-01', to: '2026-12-31', departure: 'Бишкек' }]);
    expect(knowledge).toEqual([
      { query: DESTINATIONS_KNOWLEDGE_QUERY, options: { language: 'ru' } },
    ]);
    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'found',
      departure: 'Бишкек',
      window: { from: '2026-12-01', to: '2026-12-31' },
      destinations: [
        {
          country: 'Египет',
          departures: [
            {
              departure: 'Бишкек',
              block_packages: ['Шарм-Эль-Шейх из Бишкека (BLOCK: Red Sea Airlines)'],
              block_dates: ['2026-12-04', '2026-12-11'],
              block_days: 2,
              airlines: ['Red Sea Airlines'],
              other_flight_days: 0,
              other_tours: [],
            },
          ],
        },
        {
          country: 'Турция',
          departures: [
            {
              block_packages: [],
              block_days: 0,
              other_flight_days: 31,
              other_tours: [
                'Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
                'Стамбул из Бишкека (GDS)',
              ],
            },
          ],
        },
      ],
      agency_notes: { status: 'found', articles: [{ title: 'Визы: куда без визы' }] },
    });
  });

  it('says the calendar is empty, the notes still there, and refuses a window of more than three months', async () => {
    const { tools } = toolsWith([]);

    const empty = await call(tools, {
      departure: 'Алматы',
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });
    expect(empty.output).toMatchObject({
      status: 'calendar_unavailable',
      departure: 'Алматы',
      agency_notes: { status: 'found' },
    });

    const wide = await call(tools, {
      departure: null,
      check_in_from: '2026-12-01',
      check_in_to: '2027-04-01',
    });
    expect(wide.error).toBe('bad_request: check_in_to');
    const backwards = await call(tools, {
      departure: null,
      check_in_from: '2026-12-10',
      check_in_to: '2026-12-01',
    });
    expect(backwards.error).toBe('bad_request: check_in_to');
  });

  it('is what the rules send a customer without a destination to, before any country is named', () => {
    const { tools } = toolsWith([]);
    const definition = JSON.stringify(
      tools.definitions.find((one) => one.name === 'suggest_destinations'),
    );

    expect(definition).toContain('Страну, которой нет в destinations, не предлагай');
    expect(definition).toContain('в первую очередь с block_packages из города клиента');
    expect(AI_RULES).toContain(
      '- Направление (страну, курорт, месяц поездки) советуй только по ответу suggest_destinations этого диалога',
    );
    expect(
      JSON.stringify(tools.definitions.find((one) => one.name === 'get_search_options')),
    ).toContain('совет, куда поехать, даёт suggest_destinations');
  });
});

describe('the agency’s seasons and the months of a direction (stage 9, part 1)', () => {
  const VIETNAM: DestinationOption = {
    country: 'Вьетнам',
    departures: [
      {
        departure: 'Бишкек',
        blockDates: ['2026-12-20', '2026-12-27', '2027-01-03'],
        otherDates: ['2026-12-16', '2027-01-10', '2027-01-17'],
        otherDays: 3,
        blockTours: ['VN: Phu Quoc (BLOCK: SCAT)'],
        otherTours: ['VN: Dynamic GDS'],
      },
    ],
  };
  const INPUT = { departure: null, check_in_from: '2026-12-15', check_in_to: '2027-01-20' };

  it('gives the agency’s notes of the seasons and the days of departure of each month', async () => {
    const { tools } = toolsWith([VIETNAM]);

    const result = await call(tools, INPUT);

    expect(result.output).toMatchObject({
      status: 'found',
      season_notes: SEASONS,
      destinations: [
        {
          country: 'Вьетнам',
          departures: [
            {
              months: [
                { month: '2026-12', block_days: 2, other_days: 1 },
                { month: '2027-01', block_days: 1, other_days: 2 },
              ],
            },
          ],
        },
      ],
    });
  });

  it('gives the notes when the calendar has nothing too, and tells the model to advise by them first', async () => {
    const { tools } = toolsWith([]);

    const result = await call(tools, INPUT);

    expect(result.output).toMatchObject({ status: 'calendar_unavailable', season_notes: SEASONS });
    const definition = JSON.stringify(
      tools.definitions.find((one) => one.name === 'suggest_destinations'),
    );
    expect(definition).toContain('season_notes — справка турфирмы о сезонах и рейсах');
    // The drawbacks of a direction not in the list of the directions (stage 10, part 25): when to
    // name them — the notes and the sales' prompt.
    expect(definition).not.toContain('называй клиенту сразу');
    expect(definition).toContain('когда называть клиенту неудобства из неё');
    expect(definition).toContain('когда говорить о неудобствах — в правилах продаж');
    expect(definition).toContain('months — сколько дней с вылетами в каждом месяце');
    expect(AI_RULES).toContain('Сезоны и рейсы — по season_notes его ответа.');
    expect(AI_RULES).toContain('назови одну-две лучшие даты по cheapest_dates');
  });
});

describe('the directions not sold now (stage 6, part 5l)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };

  it('leaves Egypt out as the setting says', async () => {
    const { tools } = toolsWith([EGYPT, TURKEY], SETTINGS['ai.stoppedDestinations'].default);

    const result = await call(tools, INPUT);

    const destinations = result.output['destinations'] as { country: string }[];
    expect(destinations.map((one) => one.country)).toEqual(['Турция']);
  });

  it('answers calendar_unavailable when every direction is stopped', async () => {
    const { tools } = toolsWith([EGYPT], SETTINGS['ai.stoppedDestinations'].default);

    const result = await call(tools, INPUT);

    expect(result.output).toMatchObject({ status: 'calendar_unavailable' });
  });
});

describe('the directions from both cities of departure (stage 10, part 6)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };
  const city = (departure: string, block: boolean, tour: string) => ({
    departure,
    blockDates: block ? ['2026-12-05'] : [],
    otherDays: block ? 0 : 1,
    otherDates: block ? [] : ['2026-12-31'],
    blockTours: block ? [tour] : [],
    otherTours: block ? [] : [tour],
  });
  /** Sold on a block from both: from Bishkek only. */
  const EMIRATES: DestinationOption = {
    country: 'ОАЭ',
    departures: [
      city('Бишкек', true, 'AE: Дубай из Бишкека (BLOCK: Flydubai)'),
      city('Алматы', true, 'AE: Дубай из Алматы (BLOCK: Air Astana)'),
    ],
  };
  /** Scheduled flights from Bishkek, a block from Almaty: both. */
  const CHINA: DestinationOption = {
    country: 'Китай',
    departures: [
      city('Бишкек', false, 'HN: Санья из Бишкека (GDS: China Southern)'),
      city('Алматы', true, 'HN: Санья из Алматы (BLOCK: Air Astana)'),
    ],
  };
  /** From Almaty only: Almaty. */
  const MALAYSIA: DestinationOption = {
    country: 'Малайзия',
    departures: [city('Алматы', false, 'MY: Куала-Лумпур из Алматы (GDS)')],
  };
  const citiesOf = (output: Record<string, unknown>) =>
    (output['destinations'] as { country: string; departures: { departure: string }[] }[]).map(
      (one) => [one.country, one.departures.map((departure) => departure.departure)],
    );

  it('tells a country from the other city only where the customer’s has no departure or no block there', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, INPUT);

    expect(citiesOf(result.output)).toEqual([
      ['ОАЭ', ['Бишкек']],
      ['Китай', ['Бишкек', 'Алматы']],
      ['Малайзия', ['Алматы']],
    ]);
  });

  it('keeps every city for a city of the customer the calendar does not read', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, { ...INPUT, departure: 'Ош' });

    expect(citiesOf(result.output)).toEqual([
      ['ОАЭ', ['Бишкек', 'Алматы']],
      ['Китай', ['Бишкек', 'Алматы']],
      ['Малайзия', ['Алматы']],
    ]);
  });

  it('leaves out a city not in the setting', () => {
    expect(
      departuresShown([EMIRATES, CHINA, MALAYSIA], 'Бишкек', []).map((one) => [
        one.country,
        one.departures.map((departure) => departure.departure),
      ]),
    ).toEqual([
      ['ОАЭ', ['Бишкек']],
      ['Китай', ['Бишкек']],
    ]);
  });

  it('tells the model to name the directions by the city of departure', () => {
    const { tools } = toolsWith([]);
    const definition = JSON.stringify(
      tools.definitions.find((one) => one.name === 'suggest_destinations'),
    );

    expect(definition).toContain('одной-двумя строками на каждый город by_departure');
    expect(definition).toContain('ни один не пропускай');
    expect(definition).toContain('в первую очередь с block_packages');
  });
});

describe('the countries by the city of departure (stage 10, part 6b)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };
  const from = (departure: string, block: boolean) => ({
    departure,
    blockDates: block ? ['2026-12-05'] : [],
    otherDays: block ? 0 : 1,
    otherDates: block ? [] : ['2026-12-31'],
    blockTours: block ? [`Тур из ${departure} (BLOCK)`] : [],
    otherTours: block ? [] : [`Тур из ${departure} (GDS)`],
  });
  const EMIRATES: DestinationOption = { country: 'ОАЭ', departures: [from('Бишкек', true)] };
  const CHINA: DestinationOption = {
    country: 'Китай',
    departures: [from('Бишкек', false), from('Алматы', true)],
  };
  const MALAYSIA: DestinationOption = { country: 'Малайзия', departures: [from('Алматы', false)] };

  it('gives the countries of each city, the customer’s first, before the destinations', async () => {
    const { tools } = toolsWith([EMIRATES, CHINA, MALAYSIA]);

    const result = await call(tools, INPUT);

    expect(result.output['by_departure']).toEqual([
      { departure: 'Бишкек', countries: ['ОАЭ', 'Китай'] },
      { departure: 'Алматы', countries: ['Китай', 'Малайзия'] },
    ]);
    const keys = Object.keys(result.output);
    expect(keys.indexOf('by_departure')).toBeLessThan(keys.indexOf('destinations'));
  });

  it('puts the customer’s city first whatever the order of the calendar', () => {
    expect(countriesByDeparture([MALAYSIA, CHINA], 'бишкек')).toEqual([
      { departure: 'Бишкек', countries: ['Китай'] },
      { departure: 'Алматы', countries: ['Малайзия', 'Китай'] },
    ]);
  });

  it('adds nothing for one city', async () => {
    const { tools } = toolsWith([EMIRATES]);

    const result = await call(tools, INPUT);

    expect(result.output).not.toHaveProperty('by_departure');
  });
});
