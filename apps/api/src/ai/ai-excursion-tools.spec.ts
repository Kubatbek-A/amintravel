import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData, SentExcursion } from '../excursions/excursion-tours.js';
import type { AiExcursionLeadRequest } from './ai-leads.js';
import { AiTools, type ToolContext } from './ai-tools.js';
import { CONSENT_TOOLS } from './reply-checks.js';
import { NOT_REPEATED } from './ai-turn.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13';

/** A date `days` after today in Bishkek, `YYYY-MM-DD`. */
const inDays = (days: number): string => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
};
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты, отели 4*/5*, завтраки, гид-историк, страховка',
  arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
  singleFee: null,
  program: 'Наследие Турции приветствует вас.\nДень 1. Стамбул: Голубая мечеть.\nДень 3. Троя.',
  partner: 'Наследие Турции',
  note: 'Бронировать через партнёра',
  dates: [
    { departsOn: inDays(14), price: 599, currency: 'USD' },
    { departsOn: inDays(30), price: 529, currency: 'USD' },
  ],
};

/**
 * The tools over these tours; the leads of excursion tours kept in `leads`; what the dialogue was
 * sent (stage 10, part 100), none — nothing is known.
 */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  phone: { known: boolean; asks: number } = { known: true, asks: 0 },
  sent?: SentExcursion,
) {
  return new AiTools(
    { search: () => Promise.reject(new Error('searched')) },
    { options: unused },
    { number: unused, find: unused, current: () => Promise.resolve([]) },
    settings,
    {
      create: unused,
      phoneAsks: () => Promise.resolve(phone),
      createExcursion: (request) => {
        leads.push(request);
        return Promise.resolve({
          kind: leads.length === 1 ? 'created' : 'exists',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
          status: 'new',
        });
      },
    },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      active: (after) => Promise.resolve(tours.filter((tour) => tour.dates[0]!.departsOn > after)),
      ...(sent === undefined ? {} : { sent: () => Promise.resolve(sent) }),
    },
  );
}
const call = (tools: AiTools, name: string, input: object, context: Partial<ToolContext> = {}) =>
  tools.call(name, JSON.stringify(input), { conversationId: CONVERSATION, ...context });

const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: inDays(14),
  check_in_to: inDays(20),
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the posters, the PDF and «Важно знать» of the excursion tools (stage 10, part 99)', () => {
  const POSTER_TOUR = {
    id: 'poster-tour',
    name: 'Великолепный век',
    country: 'Турция',
    route: 'Стамбул - Анталия',
    departureCity: 'Бишкек',
    nights: 7,
    includes: null,
    arrivalFee: '300 USD с человека',
    singleFee: '200 USD',
    program: 'День 1. Стамбул.',
    partner: 'Наследие Турции',
    note: null,
    facts: 'Группа обычно 30-35 человек. Доплату 300 USD платят гиду наличными по прилёте.',
    dates: [
      { departsOn: '2099-12-26', price: 499, currency: 'USD' as const },
      { departsOn: '2100-02-13', price: 529, currency: 'USD' as const },
    ],
    posters: [
      {
        id: 'ny',
        title: 'Новогодняя дата',
        text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳\n\n💵Сумма _обязательной доплаты 300$_ в туре',
        facts: 'Авиакомпания Turkish Airlines',
        startsOn: '2099-12-20',
        endsOn: '2099-12-31',
        photos: [
          {
            id: 'ny-1',
            url: 'https://amin.example/api/excursion-files/ny-1',
            mimeType: 'image/jpeg',
          },
        ],
      },
      {
        id: 'winter',
        title: 'Январь–март',
        text: '*РАСПИСАНИЕ НА 2100* 🤩\n\n💵Сумма _обязательной доплаты 300$_ в туре',
        facts: 'Авиакомпания AJet',
        startsOn: '2100-01-01',
        endsOn: '2100-03-31',
        photos: [],
      },
    ],
    programFile: {
      id: 'pdf',
      url: 'https://amin.example/api/excursion-files/pdf',
      mimeType: 'application/pdf',
    },
  };

  /** The tools over POSTER_TOUR; the dialogue was sent the files of `sentUrls`. */
  const toolsWith = (sentUrls: string[] = []) =>
    new AiTools(
      { search: () => Promise.reject(new Error('searched')) },
      { options: unused },
      { number: unused, find: unused, current: () => Promise.resolve([]) },
      settings,
      { create: unused },
      { active: () => Promise.resolve(new Map()) },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        active: () => Promise.resolve([structuredClone(POSTER_TOUR)]),
        sent: () => Promise.resolve({ urls: new Set(sentUrls), texts: [] }),
      },
    );

  it('sends the poster of the dates asked with its photo and the PDF of the one tour; the model reads the poster, not its text', async () => {
    const tools = toolsWith();
    const context = {
      conversationId: 'c1',
      channel: 'whatsapp' as const,
      filesQueued: new Set<string>(),
    };
    const result = await tools.call(
      'search_excursion_tours',
      JSON.stringify({ country: 'Турция', date_from: '2099-12-20', date_to: '2099-12-31' }),
      context,
    );
    expect(result.list?.parts?.[0]).toContain('🎄 *НОВОГОДНЯЯ ДАТА* 🥳');
    expect(result.list?.parts?.[0]).toContain('📅 26.12.2099 - 499 $');
    expect(result.list?.files?.map((one) => one.file.kind)).toEqual(['image', 'document']);
    const [tour] = result.output['tours'] as Record<string, unknown>[];
    expect(tour).toMatchObject({
      tour: 'Великолепный век',
      facts: 'Группа обычно 30-35 человек. Доплату 300 USD платят гиду наличными по прилёте.',
      poster: { title: 'Новогодняя дата', facts: 'Авиакомпания Turkish Airlines', sent: 'now' },
      other_posters: [{ title: 'Январь-март', period: '01.01.2100 - 31.03.2100', dates: 1 }],
      program_pdf: 'sent_now',
    });
    expect(JSON.stringify(result.output)).not.toMatch(/НОВОГОДНЯЯ ДАТА|Наследие/u);
    // A customer without dates is told of the other posters by their period (the owner's tours: January-March).
    expect(String(result.output['message'])).toContain(
      'Клиент не назвал даты, а у тура есть other_posters - одной фразой назови их период (например «январь-март») и спроси, на какие даты он смотрит.',
    );

    // The details in the same pass: the PDF is queued already, it does not go twice.
    const details = await tools.call(
      'get_excursion_tour',
      JSON.stringify({ tour: 'Великолепный век' }),
      context,
    );
    expect(details.output['program_pdf']).toBe('sent_before');
    expect(details.files).toBeUndefined();
    expect(details.output['posters']).toEqual([
      {
        title: 'Новогодняя дата',
        period: '20.12.2099 - 31.12.2099',
        facts: 'Авиакомпания Turkish Airlines',
        dates: [{ date: '26.12.2099', price_from: '499 USD' }],
        has_photo: true,
      },
      {
        title: 'Январь-март',
        period: '01.01.2100 - 31.03.2100',
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2100', price_from: '529 USD' }],
        has_photo: false,
      },
    ]);
  });

  it('sends the PDF with the details once a dialogue, again when asked; never to Instagram', async () => {
    const first = await toolsWith().call(
      'get_excursion_tour',
      JSON.stringify({ tour: 'Великолепный век' }),
      { conversationId: 'c1', channel: 'whatsapp', filesQueued: new Set() },
    );
    expect(first.output['program_pdf']).toBe('sent_now');
    expect(first.files).toEqual([
      {
        kind: 'document',
        url: 'https://amin.example/api/excursion-files/pdf',
        mimeType: 'application/pdf',
        fileName: 'Великолепный век - программа.pdf',
        caption: 'Программа тура «Великолепный век»',
      },
    ]);
    const sent = toolsWith(['https://amin.example/api/excursion-files/pdf']);
    const before = await sent.call(
      'get_excursion_tour',
      JSON.stringify({ tour: 'Великолепный век' }),
      {
        conversationId: 'c1',
        channel: 'whatsapp',
      },
    );
    expect(before.output['program_pdf']).toBe('sent_before');
    expect(before.files).toBeUndefined();
    const again = await sent.call(
      'get_excursion_tour',
      JSON.stringify({ tour: 'Великолепный век', send_again: true }),
      { conversationId: 'c1', channel: 'whatsapp' },
    );
    expect(again.files).toHaveLength(1);
    const instagram = await toolsWith().call(
      'get_excursion_tour',
      JSON.stringify({ tour: 'Великолепный век' }),
      { conversationId: 'c1', channel: 'instagram' },
    );
    expect(instagram.output['program_pdf']).toBe('not_in_instagram');
    expect(instagram.files).toBeUndefined();
  });
});

/** The agency's excursion tours in the tools (stage 10, part 97). */
describe('the tools of the excursion tours', () => {
  it('lists the tours of the country to the customer and gives the model their dates and fees, no partner', async () => {
    const result = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'турция',
      date_from: null,
      date_to: null,
      // Stage 10, part 100: any dates — the nearest (no dates and no «любые» — the question).
      any_dates: true,
    });

    expect(result.output).toMatchObject({
      status: 'found',
      country: 'Турция',
      customer_gets_list: true,
      tours: [
        {
          tour: 'Великолепный век',
          departure_city: 'Бишкек',
          dates: [
            { date: dayText(inDays(14)), price_from: '599 USD' },
            { date: dayText(inDays(30)), price_from: '529 USD' },
          ],
          arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
        },
      ],
    });
    expect(String(result.output['message'])).toContain('клиент получит перед твоим ответом');
    expect(result.list?.kind).toBe('excursions');
    expect(result.list?.text).toContain(`📅 ${dayText(inDays(14))} - от 599 USD`);
    expect(result.list?.text).toContain('❗ Обязательная доплата по прилёте');
    expect(JSON.stringify(result)).not.toMatch(/Наследие|партн/u);
  });

  it('names the nearest dates when the customer’s fall on none; no tours of a country — none', async () => {
    const near = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Турция',
      date_from: inDays(60),
      date_to: inDays(65),
    });
    expect(near.output).toMatchObject({ status: 'found', dates_asked_none: true });
    expect(String(near.output['message'])).toContain('ближайшие');

    const none = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Египет',
      date_from: null,
      date_to: null,
    });
    expect(none.output).toMatchObject({ status: 'none', countries: ['Турция'] });
    expect(none.list).toBeUndefined();
  });

  it('gives the program of a tour without the partner; an unknown tour — the tours there are', async () => {
    const found = await call(toolsWith([VEK]), 'get_excursion_tour', { tour: 'великолепный век' });
    expect(found.output).toMatchObject({
      status: 'found',
      tour: 'Великолепный век',
      program: 'приветствует вас.\nДень 1. Стамбул: Голубая мечеть.\nДень 3. Троя.',
    });
    expect(JSON.stringify(found.output)).not.toMatch(/Наследие|Бронировать через/u);

    const unknown = await call(toolsWith([VEK]), 'get_excursion_tour', { tour: 'Египетские ночи' });
    expect(unknown.output).toMatchObject({ status: 'unknown_tour', tours: ['Великолепный век'] });
  });

  it('lists the tours without the partner’s name, and finds a tour by the name so listed (the final review)', async () => {
    const named = { ...VEK, name: 'Наследие Турции - Великолепный век' };
    const unknown = await call(toolsWith([named]), 'get_excursion_tour', {
      tour: 'Египетские ночи',
    });
    expect(unknown.output).toMatchObject({ status: 'unknown_tour', tours: ['Великолепный век'] });

    const found = await call(toolsWith([named]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(found.output).toMatchObject({ status: 'found', tour: 'Великолепный век' });

    const lead = await call(toolsWith([named]), 'create_excursion_lead', {
      tour: 'Великолепный век',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [],
    });
    expect(lead.output).toMatchObject({ status: 'created', tour: 'Великолепный век' });
    const wrong = await call(toolsWith([named]), 'create_excursion_lead', {
      tour: 'Египетские ночи',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [],
    });
    expect(JSON.stringify(wrong.output)).not.toContain('Наследие');
  });

  it('makes the lead of a tour and a date, hands the conversation over; a date not of the tour — none', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const lead = {
      tour: 'Великолепный век',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [7],
    };

    const made = await call(toolsWith([VEK], leads), 'create_excursion_lead', lead);
    const wrong = await call(toolsWith([VEK], leads), 'create_excursion_lead', {
      ...lead,
      date: inDays(15),
    });

    expect(made.output).toMatchObject({
      status: 'created',
      tour: 'Великолепный век',
      date: dayText(inDays(14)),
      price_from: '599 USD',
      arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
    });
    expect(made.handoff).toEqual({
      reason: 'lead',
      leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
    });
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      conversationId: CONVERSATION,
      customerName: 'Асель Исаева',
      adults: 2,
      childrenAges: [7],
      date: { departsOn: inDays(14), price: 599 },
      phone: null,
    });
    expect(wrong.error).toBe('unknown_date');
    expect(wrong.handoff).toBeUndefined();
  });

  it('asks the phone in Instagram first, as create_lead does', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const result = await call(
      toolsWith([VEK], leads, { known: false, asks: 0 }),
      'create_excursion_lead',
      {
        tour: 'Великолепный век',
        date: inDays(14),
        customer_name: 'Асель',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      },
      { channel: 'instagram' },
    );
    expect(result.error).toBe('phone_missing');
    expect(leads).toEqual([]);
  });

  it('asks the kind of the rest before a search of a country with tours, and searches another country as before', async () => {
    const asked = await call(toolsWith([VEK]), 'search_tours', TURKEY, {
      excursionsAsk: ['Турция'],
    });
    expect(asked.output).toMatchObject({ status: 'rest_kind_unknown', country: 'Турция' });
    // Stage 10, part 102: the question of Turkey.
    expect(String(asked.output['message'])).toContain(
      'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?',
    );
    await expect(
      call(
        toolsWith([VEK]),
        'search_tours',
        { ...TURKEY, country: 'ОАЭ' },
        {
          excursionsAsk: ['Турция'],
        },
      ),
    ).rejects.toThrow('searched');
    await expect(call(toolsWith([VEK]), 'search_tours', TURKEY)).rejects.toThrow('searched');
  });

  it('comes last, three tools; the lead answers a consent and is never answered again by the pass', () => {
    const names = toolsWith([]).definitions.map((definition) => definition.name);
    // Stage 10, part 107: set_follow_up last.
    expect(names.slice(-5, -1)).toEqual([
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    expect(CONSENT_TOOLS).toContain('create_excursion_lead');
    expect(NOT_REPEATED.has('create_excursion_lead')).toBe(true);
  });
});

/**
 * The dates first, then the posters (stage 10, part 100; the owner, 13.12.2026: «отправляет сразу
 * про Новый год не узнав дату»).
 */
describe('the dates of the customer before the posters (stage 10, part 100)', () => {
  const WITH_POSTERS: ExcursionTourData = {
    ...VEK,
    dates: [
      { departsOn: inDays(14), price: 499, currency: 'USD' },
      { departsOn: inDays(45), price: 529, currency: 'USD' },
    ],
    posters: [
      {
        id: 'near',
        title: 'Новогодняя дата',
        text: '🎄 *НОВОГОДНЯЯ ДАТА*',
        facts: null,
        startsOn: inDays(10),
        endsOn: inDays(20),
        photos: [
          {
            id: 'near-1',
            url: 'https://amin.example/api/excursion-files/near-1',
            mimeType: 'image/jpeg',
          },
        ],
      },
      {
        id: 'far',
        title: 'Январь–март',
        text: '*РАСПИСАНИЕ*',
        facts: null,
        startsOn: inDays(40),
        endsOn: inDays(60),
        photos: [],
      },
    ],
    programFile: null,
  };
  const NO_DATES = { country: 'Турция', date_from: null, date_to: null };

  it('sends nothing without the customer’s dates: the question of the dates with the periods there are', async () => {
    const result = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', NO_DATES);

    expect(result.list).toBeUndefined();
    expect(result.files).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'dates_unknown',
      country: 'Турция',
      customer_gets_list: false,
      periods: [
        `«Новогодняя дата»: ${dayText(inDays(14))}`,
        `«Январь-март»: ${dayText(inDays(45))}`,
      ],
    });
    expect(result.output['months']).toEqual(
      expect.arrayContaining([expect.stringMatching(/^\p{L}+ \d{4}$/u)]),
    );
    const message = String(result.output['message']);
    expect(message).toContain('В вопросе обязательно слова «на какие даты»');
    expect(message).toContain('any_dates: true');
    expect(JSON.stringify(result.output)).not.toMatch(/499|529|НОВОГОДНЯЯ|Наследие/u);
  });

  it('sends the posters of the dates named, of the nearest on «любые», of the nearest once the dates were asked', async () => {
    const named = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', {
      ...NO_DATES,
      date_from: inDays(40),
      date_to: inDays(60),
    });
    expect(named.output['status']).toBe('found');
    expect(named.list?.parts?.[0]).toContain('*РАСПИСАНИЕ*');

    const any = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', {
      ...NO_DATES,
      any_dates: true,
    });
    expect(any.list?.parts?.[0]).toContain('НОВОГОДНЯЯ ДАТА');

    // The question asked once already: no second one, the nearest go (no loop).
    const asked = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', NO_DATES, {
      excursionDatesAsked: true,
    });
    expect(asked.list?.parts?.[0]).toContain('НОВОГОДНЯЯ ДАТА');
  });

  it('answers of a tour named without dates with its details, no poster; the dates asked', async () => {
    const details = await call(toolsWith([WITH_POSTERS]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(details.output['status']).toBe('found');
    expect(details.list).toBeUndefined();
    expect(details.files).toBeUndefined();
    expect(String(details.output['message'])).toContain(
      'даты клиент ещё не называл - спроси, на какие даты он смотрит',
    );
  });
});

/**
 * The poster of a tour the customer named, its photo asked (stage 10, part 100; the owner's dialogue
 * of 13.12.2026: «Комби» with the dates of the dialogue got the PDF and no poster; «Отправь документ
 * и фото» got «Фото тура отправить не могу» while the photo was uploaded).
 */
describe('the poster of a tour named, its photo asked (stage 10, part 100)', () => {
  const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;
  const KOMBI_POSTERS: ExcursionTourData = {
    ...VEK,
    id: 'kombi',
    name: 'Бест-комби',
    arrivalFee: null,
    dates: [
      { departsOn: inDays(14), price: 1099, currency: 'USD' },
      { departsOn: inDays(45), price: 899, currency: 'USD' },
    ],
    posters: [
      {
        id: 'kombi-ny',
        title: 'Новогодняя дата',
        text: '🎄 *БЕСТ КОМБИ НА НОВЫЙ ГОД*',
        facts: null,
        startsOn: inDays(10),
        endsOn: inDays(20),
        photos: [{ id: 'k-ny', url: file('k-ny'), mimeType: 'image/jpeg' }],
      },
      {
        id: 'kombi-w',
        title: 'Январь–март',
        text: '*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*',
        facts: null,
        startsOn: inDays(40),
        endsOn: inDays(60),
        photos: [{ id: 'k-w', url: file('k-w'), mimeType: 'image/jpeg' }],
      },
    ],
    programFile: { id: 'k-pdf', url: file('k-pdf'), mimeType: 'application/pdf' },
  };

  it('sends the poster of the tour named for the dates of the dialogue with its photo, the PDF after the reply', async () => {
    const result = await call(
      toolsWith([KOMBI_POSTERS]),
      'get_excursion_tour',
      { tour: 'Комби', date_from: inDays(45), date_to: inDays(45) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );

    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*');
    expect(result.list?.parts?.[0]).toContain(`📅 ${dayText(inDays(45))} - 899 $`);
    expect(result.list?.files?.map((one) => one.file.url)).toEqual([file('k-w')]);
    expect(result.files?.map((one) => one.kind)).toEqual(['document']);
    expect(result.output).toMatchObject({
      poster: { title: 'Январь-март', sent: 'now', has_photo: true },
      program_pdf: 'sent_now',
    });
    expect(String(result.output['message'])).toContain('poster - афиша тура на даты клиента');
  });

  it('sends only the photo of a poster shown before as a text; the photo asked — never «cannot»', async () => {
    const shownAsText: SentExcursion = {
      urls: new Set(),
      texts: [`*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*\n\n🗓️ Даты вылета:\n📅 ${dayText(inDays(45))} - 899 $`],
    };
    const again = await call(
      toolsWith([KOMBI_POSTERS], [], undefined, shownAsText),
      'get_excursion_tour',
      { tour: 'Бест-комби', date_from: inDays(45), date_to: null },
      { channel: 'whatsapp' },
    );
    expect(again.output).toMatchObject({ poster: { sent: 'photos' } });
    expect(again.list?.parts).toEqual([]);
    expect(again.list?.files?.map((one) => one.file.kind)).toEqual(['image']);

    // The photo asked without dates: the poster of the nearest date, whole (its text never went).
    const photo = await call(
      toolsWith([KOMBI_POSTERS]),
      'get_excursion_tour',
      { tour: 'Бест-комби', photo: true },
      { channel: 'whatsapp' },
    );
    expect(photo.output).toMatchObject({ poster: { title: 'Новогодняя дата', sent: 'now' } });
    expect(photo.list?.files?.map((one) => one.file.url)).toEqual([file('k-ny')]);
    expect(String(photo.output['message'])).toContain('get_excursion_tour с photo: true');
    expect(String(photo.output['message'])).toContain('Не пиши, что отправить фото не можешь');

    // A poster without a photo: told, nothing goes.
    const bare = {
      ...KOMBI_POSTERS,
      posters: KOMBI_POSTERS.posters!.map((one) => ({ ...one, photos: [] })),
    };
    const none = await call(
      toolsWith([bare]),
      'get_excursion_tour',
      { tour: 'Бест-комби', photo: true },
      { channel: 'whatsapp' },
    );
    expect(none.output).toMatchObject({ poster: { sent: 'no_photo', has_photo: false } });
    expect(none.list).toBeUndefined();
  });

  it('sends only the photos of the posters a search shows after their texts went without them', async () => {
    const shownAsText: SentExcursion = {
      urls: new Set(),
      texts: ['🎄 *БЕСТ КОМБИ НА НОВЫЙ ГОД*\n\n🗓️ Даты вылета:'],
    };
    const result = await call(
      toolsWith([KOMBI_POSTERS], [], undefined, shownAsText),
      'search_excursion_tours',
      { country: 'Турция', date_from: inDays(14), date_to: inDays(14) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );
    const [tour] = result.output['tours'] as Record<string, unknown>[];
    expect(tour).toMatchObject({ poster: { title: 'Новогодняя дата', sent: 'photos' } });
    expect(result.list?.parts).toEqual([]);
    expect(result.list?.files?.map((one) => one.file.kind)).toEqual(['image', 'document']);
    expect(String(result.output['message'])).toContain(
      'poster.sent: photos - текст этой афиши уже был в диалоге, сейчас уходят только её фото',
    );
  });
});

/** No file promised that does not go (stage 10, part 100; the owner's dialogue of 13.12.2026). */
describe('no file promised that does not go (stage 10, part 100)', () => {
  it('tells the model of a tour without a PDF that no file goes and the manager sends it', async () => {
    const details = await call(toolsWith([VEK]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(details.output['program_pdf']).toBe('none');
    expect(details.files).toBeUndefined();
    const message = String(details.output['message']);
    expect(message).toContain('program_pdf: none - PDF программы у этого тура нет');
    expect(message).toContain(
      'подробную программу файлом пришлёт менеджер, и вызови note_for_manager',
    );
    expect(message).toContain('Фото у этого тура нет: фото не обещай');
    expect(message.endsWith('Закончи одним вопросом.')).toBe(true);
  });

  it('tells the model of the posters which PDF does not go now; of a list without posters — no files', async () => {
    const WITH_POSTER: ExcursionTourData = {
      ...VEK,
      posters: [
        {
          id: 'p',
          title: 'Январь–март',
          text: '*РАСПИСАНИЕ*',
          facts: null,
          startsOn: inDays(10),
          endsOn: inDays(40),
          photos: [],
        },
      ],
    };
    const posters = await call(
      toolsWith([WITH_POSTER, { ...VEK, id: 'other', name: 'Бест-комби' }]),
      'search_excursion_tours',
      { country: 'Турция', date_from: inDays(14), date_to: inDays(14) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );
    const [tour] = posters.output['tours'] as Record<string, unknown>[];
    expect(tour).toMatchObject({ poster: { has_photo: false }, program_pdf: 'none' });
    const message = String(posters.output['message']);
    expect(message).toContain('PDF сейчас не уходит: не пиши, что отправляешь его');
    expect(message).toContain('poster.has_photo: false - фото этой афиши нет');

    const list = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Турция',
      date_from: inDays(14),
      date_to: inDays(14),
    });
    expect(String(list.output['message'])).toContain(
      'Фото и PDF с этим списком не уходят: не пиши, что отправляешь их.',
    );
  });
});
