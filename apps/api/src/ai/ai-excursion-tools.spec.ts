import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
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

/** The tools over these tours; the leads of excursion tours kept in `leads`. */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  phone: { known: boolean; asks: number } = { known: true, asks: 0 },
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

/** The agency's excursion tours in the tools (stage 10, part 97). */
describe('the tools of the excursion tours', () => {
  it('lists the tours of the country to the customer and gives the model their dates and fees, no partner', async () => {
    const result = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'турция',
      date_from: null,
      date_to: null,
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
    expect(String(asked.output['message'])).toContain(
      'отдых в отеле на море или экскурсионный тур по городам',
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
    expect(names.slice(-4)).toEqual([
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    expect(CONSENT_TOOLS).toContain('create_excursion_lead');
    expect(NOT_REPEATED.has('create_excursion_lead')).toBe(true);
  });
});
