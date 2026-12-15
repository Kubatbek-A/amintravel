import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData, SentExcursion } from '../excursions/excursion-tours.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import type { AiExcursionLeadRequest } from './ai-leads.js';
import { AiTools, type ToolContext } from './ai-tools.js';
import { unknownDates } from './reply-checks.js';

/*
 * The customer's dates the excursion tour does not depart on (stage 10, part 102; the owner,
 * 2026-12-15: «когда клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть
 * вылеты»; the dialogue of 13.12: «На эту дату вылета нет, ближайшие даты - 2 и 4 января … Какая
 * дата вам подходит?»): the poster of the nearest dates goes at once, the model names them when it
 * went before, one question of the date and no leave asked.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15';

/** A date `days` after today in Bishkek, `YYYY-MM-DD`. */
const inDays = (days: number): string => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
};
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: '300 USD с человека',
  singleFee: null,
  program: 'День 1. Стамбул.',
  partner: null,
  note: null,
  dates: [
    { departsOn: inDays(14), price: 599, currency: 'USD' },
    { departsOn: inDays(30), price: 529, currency: 'USD' },
  ],
};
const KOMBI: ExcursionTourData = {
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
  programFile: null,
};
/** The poster of the New Year of KOMBI went before, with its photo. */
const NEW_YEAR_SENT: SentExcursion = { urls: new Set([file('k-ny')]), texts: [] };

/** The tools over these tours; the leads kept in `leads`; what the dialogue was sent. */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  sent: SentExcursion = { urls: new Set(), texts: [] },
) {
  return new AiTools(
    { search: () => Promise.reject(new Error('searched')) },
    { options: unused },
    { number: unused, find: unused, current: () => Promise.resolve([]) },
    settings,
    {
      create: unused,
      phoneAsks: () => Promise.resolve({ known: true, asks: 0 }),
      createExcursion: (request) => {
        leads.push(request);
        return Promise.resolve({
          kind: 'created',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c02',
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
    { active: () => Promise.resolve(tours), sent: () => Promise.resolve(sent) },
  );
}
const call = (tools: AiTools, name: string, input: object, context: Partial<ToolContext> = {}) =>
  tools.call(name, JSON.stringify(input), {
    conversationId: CONVERSATION,
    channel: 'whatsapp',
    filesQueued: new Set(),
    ...context,
  });
const LEAD = {
  customer_name: 'Асель Исаева',
  customer_phone: null,
  adults: 2,
  children_ages: [],
};

describe('the customer’s dates without a departure of the tour: the nearest at once (stage 10, part 102)', () => {
  it('get_excursion_tour: the poster of the nearest dates goes at once, the model is told they are in it', async () => {
    const result = await call(toolsWith([KOMBI]), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(30),
      date_to: inDays(30),
    });

    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    expect(result.list?.parts?.[0]).toContain(`📅 ${dayText(inDays(14))}`);
    expect(result.output).toMatchObject({
      dates_asked_none: true,
      nearest_dates: [
        { date: dayText(inDays(14)), price_from: formatMoney(1099, 'USD') },
        { date: dayText(inDays(45)), price_from: formatMoney(899, 'USD') },
      ],
      poster: { title: 'Новогодняя дата', sent: 'now' },
    });
    const message = String(result.output['message']);
    expect(message).toContain('ближайшие даты - в афише');
    expect(message).toContain('Закончи одним вопросом: какая дата подходит');
    expect(message).toContain('не спрашивай, показать ли другие даты');
  });

  it('get_excursion_tour: the poster of the nearest went before — nothing goes again, the model names the dates', async () => {
    const result = await call(toolsWith([KOMBI], [], NEW_YEAR_SENT), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(30),
      date_to: inDays(30),
    });

    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({ dates_asked_none: true, poster: { sent: 'before' } });
    expect(String(result.output['message'])).toContain(
      'одной строкой назови nearest_dates с ценой от',
    );
  });

  it('get_excursion_tour: a date of the tour in the customer’s window — as before, nothing of the nearest', async () => {
    const result = await call(toolsWith([KOMBI]), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(14),
      date_to: inDays(14),
    });

    expect(result.output).not.toHaveProperty('dates_asked_none');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(String(result.output['message'])).not.toContain('nearest_dates');
    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
  });

  it('create_excursion_lead: a day the tour does not depart on — no lead, the poster of its nearest dates at once', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const result = await call(toolsWith([KOMBI], leads), 'create_excursion_lead', {
      tour: 'Бест-комби',
      date: inDays(30),
      ...LEAD,
    });

    expect(result.error).toBe('unknown_date');
    expect(result.handoff).toBeUndefined();
    expect(leads).toEqual([]);
    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    expect(result.output).toMatchObject({
      nearest_dates: [{ date: dayText(inDays(14)) }, { date: dayText(inDays(45)) }],
      poster: { title: 'Новогодняя дата', sent: 'now' },
    });
    const message = String(result.output['message']);
    expect(message).toContain('Заявки нет');
    expect(message).toContain('ближайшие даты - в афише');
  });

  it('create_excursion_lead: a tour without a poster — its nearest dates for the model to name, the dates it names known to the check of the reply', async () => {
    const input = { tour: 'Великолепный век', date: inDays(15), ...LEAD };
    const result = await call(toolsWith([VEK]), 'create_excursion_lead', input);

    expect(result.error).toBe('unknown_date');
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('poster');
    expect(result.output).toMatchObject({
      nearest_dates: [{ date: dayText(inDays(14)) }, { date: dayText(inDays(30)) }],
    });
    expect(String(result.output['message'])).toContain(
      'одной строкой назови nearest_dates с ценой от',
    );
    const known = [JSON.stringify(input), JSON.stringify(result.output)].join('\n');
    expect(
      unknownDates(
        `На ${dayText(inDays(15))} вылета нет. Ближайшие даты: ${dayText(inDays(14))} и ${dayText(inDays(30))}.`,
        known,
      ),
    ).toEqual([]);
    expect(unknownDates(`Есть ещё ${dayText(inDays(16))}.`, known)).toHaveLength(1);
  });

  it('search_excursion_tours: the posters of the nearest went before — the model names the dates; else they go', async () => {
    const asked = { country: 'Турция', date_from: inDays(30), date_to: inDays(30) };
    const before = await call(
      toolsWith([KOMBI], [], NEW_YEAR_SENT),
      'search_excursion_tours',
      asked,
    );
    const now = await call(toolsWith([KOMBI]), 'search_excursion_tours', asked);

    expect(before.output).toMatchObject({ status: 'found', dates_asked_none: true });
    expect(before.list).toBeUndefined();
    expect(String(before.output['message'])).toContain('ближайшие даты назови сам одной строкой');
    expect(now.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    const message = String(now.output['message']);
    expect(message).toContain('ближайшие даты - в афишах');
    expect(message).toContain('Закончи одним вопросом: какая дата подходит');
    expect(message).not.toContain('назови сам');
  });

  it('tells the model in the rules', () => {
    expect(AI_RULES).toContain(
      'На даты клиента у тура вылетов нет (dates_asked_none, unknown_date) - код сразу отправляет ближайшие даты',
    );
    expect(AI_RULES).toContain('«посмотреть другие даты?» не спрашивай');
  });
});
