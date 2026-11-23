import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { type AiLeadRequest, assumedAgesNote } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER = { id: 'offer-1', searchCountry: 'Турция', resortName: 'Кемер' } as ShownOffer;

/** The tools over one shown offer; the requests of a lead they make, kept. */
const toolsKeeping = (asked: AiLeadRequest[]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: () => Promise.resolve(OFFER), current: unused },
    settings,
    {
      create: (request: AiLeadRequest) => {
        asked.push(request);
        return Promise.resolve({ kind: 'unavailable' as const });
      },
    },
    { active: unused },
  );
const lead = (assumed: number[] | null) =>
  JSON.stringify({
    offer: '№1',
    list: null,
    customer_name: 'Айгуль Садыкова',
    accepted_price: null,
    children_ages_assumed: assumed,
    customer_phone: null,
  });

/**
 * The children's ages the AI took itself (stage 10, part 22; the agency's task 7 of 23.11: «до 12
 * лет» — 11 each by the rule of the sales): the model passes them to `create_lead`, the lead's
 * note tells the manager.
 */
describe('the children’s ages the AI took itself (stage 10, part 22)', () => {
  it('go with the request of the lead', async () => {
    const asked: AiLeadRequest[] = [];
    const tools = toolsKeeping(asked);

    await tools.call('create_lead', lead([11, 11, 11, 11]), context);
    await tools.call('create_lead', lead(null), context);

    expect(asked.map((one) => one.assumedChildrenAges)).toEqual([[11, 11, 11, 11], null]);
  });

  it('are a field the model always gives (strict mode): a lead without it is refused', async () => {
    const asked: AiLeadRequest[] = [];

    const result = await toolsKeeping(asked).call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
      }),
      context,
    );

    expect(result.error).toBe('bad_request: children_ages_assumed');
    expect(asked).toEqual([]);
  });

  it('are the field of create_lead before the phone, and search_tours points to the rule of the sales', () => {
    const tools = toolsKeeping([]);
    const parameters = (name: string) =>
      tools.definitions.find((one) => one.name === name)!.parameters as {
        properties: Record<string, { description?: string }>;
      };

    // The phone the customer wrote is the last since stage 10, part 26.
    expect(Object.keys(parameters('create_lead').properties).slice(-2)).toEqual([
      'children_ages_assumed',
      'customer_phone',
    ]);
    expect(parameters('search_tours').properties['children_ages']!.description).toBe(
      'Возраст каждого ребёнка, полных лет; пустой список — без детей; неточный возраст — бери допущение по правилу продаж',
    );
  });

  it('are told to the manager in one line', () => {
    expect(assumedAgesNote([11, 11, 11, 11])).toBe(
      'Возраст детей не уточнён, посчитано как 11 лет.',
    );
    expect(assumedAgesNote([11, 5])).toBe('Возраст детей не уточнён, посчитано как 11 и 5 лет.');
    expect(assumedAgesNote([1])).toBe('Возраст детей не уточнён, посчитано как 1 год.');
  });
});
