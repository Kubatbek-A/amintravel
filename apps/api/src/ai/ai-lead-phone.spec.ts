import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import type { AiLeadRequest } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
const OFFER = { id: 'offer-1', searchCountry: 'Турция', resortName: 'Кемер' } as ShownOffer;

/** The tools over one shown offer; the requests of a lead they make, kept. */
const toolsKeeping = (asked: AiLeadRequest[], phoneAsks?: { known: boolean; asks: number }) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: () => Promise.resolve(OFFER), current: unused },
    settings,
    {
      create: (request: AiLeadRequest) => {
        asked.push(request);
        return Promise.resolve({
          kind: 'created' as const,
          leadId: 'lead',
          status: 'new' as const,
          recheck: 'same' as const,
          price: 1_000,
          currency: 'USD',
          priceKgs: null,
        });
      },
      ...(phoneAsks === undefined ? {} : { phoneAsks: () => Promise.resolve(phoneAsks) }),
    },
    { active: () => Promise.resolve(new Map()) },
  );
const lead = (phone: string | null) =>
  JSON.stringify({
    offer: '№1',
    list: null,
    customer_name: 'Асан Усонов',
    accepted_price: null,
    children_ages_assumed: null,
    customer_phone: phone,
  });

/**
 * The phone the customer wrote in the dialogue (stage 10, part 26; the agency's task 5.6 of 23.11:
 * no customer of Instagram has a known phone): the model passes it to `create_lead`, the code keeps
 * it in the form the platform stores numbers in, or refuses what is no number.
 */
describe('the phone the customer wrote, with the lead (stage 10, part 26)', () => {
  it('goes with the request of the lead in the stored form; none — null', async () => {
    const asked: AiLeadRequest[] = [];
    const tools = toolsKeeping(asked);

    await tools.call('create_lead', lead('+996 (555) 12-34-56'), context);
    await tools.call('create_lead', lead('996555123456'), context);
    await tools.call('create_lead', lead(null), context);
    await tools.call('create_lead', lead('  '), context);
    // Stage 10, part 55: a number without the code of the country, as long and begun as a Kyrgyz.
    await tools.call('create_lead', lead('0555 123 456'), context);
    await tools.call('create_lead', lead('700-12-34-56'), context);

    expect(asked.map((one) => one.phone)).toEqual([
      '996555123456',
      '996555123456',
      null,
      null,
      '996555123456',
      '996700123456',
    ]);
  });

  it('makes the lead without what is no number, and tells the model so (phone_ignored)', async () => {
    const asked: AiLeadRequest[] = [];

    for (const typed of ['0000 123 456', 'не дам', '12345']) {
      const result = await toolsKeeping(asked).call('create_lead', lead(typed), context);

      expect([typed, result.error]).toEqual([typed, undefined]);
      expect(result.output).toMatchObject({ status: 'created' });
      expect(result.output['phone_ignored']).toContain('не переспрашивай');
      expect(JSON.stringify(result.output)).not.toContain(typed);
    }
    expect(asked.map((one) => one.phone)).toEqual([null, null, null]);

    const valid = await toolsKeeping([]).call('create_lead', lead('+996 555 123 456'), context);
    expect(valid.output['phone_ignored']).toBeUndefined();
  });

  it('is the last field of create_lead; neither the tool nor the rules say the system knows the phone', () => {
    const tools = toolsKeeping([]);
    const createLead = tools.definitions.find((one) => one.name === 'create_lead')!;
    const parameters = createLead.parameters as {
      properties: Record<string, { description?: string }>;
    };

    expect(Object.keys(parameters.properties).at(-1)).toBe('customer_phone');
    expect(parameters.properties['customer_phone']!.description).toContain('с кодом страны');
    expect(createLead.description).not.toContain('Телефон не нужен');
    expect(createLead.description).toContain('customer_phone');
    expect(AI_RULES).not.toContain('Телефон не спрашивай');
    expect(AI_RULES).toContain(
      'неизвестен - проси, только если так велят правила канала; номер, который клиент написал сам, передай в create_lead (customer_phone)',
    );
  });
});

/**
 * Instagram (stage 10, part 55; the owner, 2026-12-07: «телефон в инстаграм спрашивать всегда»; a
 * refusal — asked a second time with the reason, then the lead with «Телефон не дал»): create_lead
 * without a number makes no lead until the phone was asked twice.
 */
describe('the phone of a lead of Instagram, asked always (stage 10, part 55)', () => {
  const instagram = { ...context, channel: 'instagram' as const };

  it('makes no lead without a number never asked, and tells the model to ask it', async () => {
    const asked: AiLeadRequest[] = [];

    const result = await toolsKeeping(asked, { known: false, asks: 0 }).call(
      'create_lead',
      lead(null),
      instagram,
    );

    expect(result.error).toBe('phone_missing');
    expect(String(result.output['message'])).toContain('Попроси номер телефона');
    // Stage 10, part 95: the reason — the manager checks and makes the booking, not a list sent.
    expect(String(result.output['message'])).toContain(
      'менеджер свяжется, проверит наличие и цену и оформит бронь',
    );
    expect(asked).toEqual([]);
  });

  it('asks a second time with the reason after one refusal, a number not a number counted as none', async () => {
    const asked: AiLeadRequest[] = [];

    for (const typed of [null, 'не дам']) {
      const result = await toolsKeeping(asked, { known: false, asks: 1 }).call(
        'create_lead',
        lead(typed),
        instagram,
      );
      expect(result.error).toBe('phone_missing');
      expect(String(result.output['message'])).toContain('Попроси его второй раз');
      expect(String(result.output['message'])).toContain('ответит только здесь, в Instagram');
    }
    expect(asked).toEqual([]);
  });

  it('makes the lead without a number asked twice, «Телефон не дал» for the manager', async () => {
    const asked: AiLeadRequest[] = [];

    const result = await toolsKeeping(asked, { known: false, asks: 2 }).call(
      'create_lead',
      lead(null),
      instagram,
    );

    expect(result.output).toMatchObject({ status: 'created' });
    expect(asked.map((one) => [one.phone, one.phoneRefused])).toEqual([[null, true]]);
  });

  it('makes the lead with the number given, or known, at once; WhatsApp as before', async () => {
    const asked: AiLeadRequest[] = [];

    await toolsKeeping(asked, { known: false, asks: 0 }).call(
      'create_lead',
      lead('+996 555 123 456'),
      instagram,
    );
    await toolsKeeping(asked, { known: true, asks: 0 }).call('create_lead', lead(null), instagram);
    await toolsKeeping(asked, { known: false, asks: 0 }).call('create_lead', lead(null), {
      ...context,
      channel: 'whatsapp',
    });

    expect(asked.map((one) => [one.phone, one.phoneRefused])).toEqual([
      ['996555123456', undefined],
      [null, undefined],
      [null, undefined],
    ]);
  });
});
