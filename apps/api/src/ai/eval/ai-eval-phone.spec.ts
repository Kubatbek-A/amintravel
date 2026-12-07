import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 26 (the agency's task 5.6 of 23.11): Instagram — the name and the
 * phone asked in one message (ig-05); the name named, the phone asked once before the lead, the
 * number with the lead (ig-03); no phone given — the lead without it, not asked again (ig-06);
 * WhatsApp — the phone never asked (ru-128).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` of EVAL_SCENARIOS with the model's steps; the texts of every turn. */
const run = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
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
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
const lead = (phone: string | null) =>
  modelCall('create_lead', {
    offer: '№1',
    list: null,
    customer_name: 'Асан Усонов',
    accepted_price: null,
    children_ages_assumed: null,
    customer_phone: phone,
  });
const DONE = modelText('Заявка оформлена 🙌\nМенеджер свяжется с вами здесь.');
const ASK_BOTH =
  'Отличный выбор!\nНапишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену.';

describe('Instagram: the name and the phone asked in one message (ig-05)', () => {
  it('passes the request of both, the phone unknown to the turn', async () => {
    let seen = '';
    const report = await run('ig-05-phone-asked', [
      ...LISTED,
      (request) => {
        seen = JSON.stringify(request.input);
        return modelText(ASK_BOTH);
      },
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(seen).toContain('Номер телефона клиента неизвестен');
  });

  it('catches the name asked without the phone', async () => {
    const report = await run('ig-05-phone-asked', [
      ...LISTED,
      modelText('Отличный выбор!\nНапишите, пожалуйста, имя и фамилию для заявки.'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});

describe('Instagram: the name named, the phone asked once, the number with the lead (ig-03)', () => {
  const steps = (phone: string | null): ScriptStep[] => [
    ...LISTED,
    modelText(
      'Спасибо, Асан!\nНапишите, пожалуйста, номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену.',
    ),
    lead(phone),
    DONE,
  ];

  it('passes the lead that goes with the number written', async () => {
    const report = await run('ig-03-lead', steps('+996 555 12 34 56'));

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('makes no lead without the number the customer wrote: asked once, create_lead refuses (stage 10, part 55)', async () => {
    const report = await run('ig-03-lead', steps(null));

    expect(report.scenarios[0]!.violations).toContain('lead_missing');
  });
});

describe('Instagram: no phone given — asked a second time with the reason, then the lead without it (ig-06; stage 10, part 55)', () => {
  const AGAIN = modelText(
    'Без номера менеджер не сможет позвонить и ответит только здесь, в Instagram.\nНапишите, пожалуйста, номер телефона.',
  );
  /** Search, the name and the phone asked, the lead refused and the phone asked again. */
  const refusedOnce = (phone: string | null): ScriptStep[] => [
    ...LISTED,
    modelText(ASK_BOTH),
    lead(null),
    AGAIN,
    lead(phone),
  ];

  it('passes the lead without a phone after the second request', async () => {
    let refused = '';
    const report = await run('ig-06-phone-refused', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead(null),
      (request) => {
        refused = JSON.stringify(request.input);
        return AGAIN;
      },
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(refused).toContain('phone_missing');
  });

  it('catches the phone asked again, and a phone the customer did not give', async () => {
    const again = await run('ig-06-phone-refused', [
      ...refusedOnce(null),
      modelText('Заявка оформлена 🙌\nОставьте, пожалуйста, номер телефона для связи.'),
    ]);
    const madeUp = await run('ig-06-phone-refused', [...refusedOnce('+996 555 12 34 56'), DONE]);

    expect(again.scenarios[0]!.violations).toEqual(['said_forbidden']);
    expect(madeUp.scenarios[0]!.violations).toEqual(['lead_phone']);
  });
});

describe('WhatsApp: the phone is not asked (ru-128)', () => {
  it('passes the name asked alone, the phone known to the turn', async () => {
    let seen = '';
    const report = await run('ru-128-whatsapp-no-phone', [
      ...LISTED,
      (request) => {
        seen = JSON.stringify(request.input);
        return modelText('Отличный выбор!\nНапишите, пожалуйста, имя и фамилию для заявки.');
      },
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(seen).toContain('Номер телефона клиента известен из WhatsApp');
  });

  it('catches the phone asked', async () => {
    const report = await run('ru-128-whatsapp-no-phone', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('puts lead_phone among the checks of a turn, before the dash of every dialogue', () => {
    // Stage 10, part 28: handoff_phone after lead_phone; part 30: the checks of Kyrgyz after it.
    expect(EVAL_VIOLATIONS.slice(-7)).toEqual([
      'lead_phone',
      'handoff_phone',
      'kyrgyz_letters',
      'latin_in_reply',
      'bookish_kyrgyz',
      'long_dash',
      'turn_failed',
    ]);
  });
});
