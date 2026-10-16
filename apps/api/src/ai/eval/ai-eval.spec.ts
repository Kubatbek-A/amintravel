import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { AGENCY_RULES_HEADER, AI_RULES, languageOf } from '../ai-context.js';
import type { ModelRequest } from '../model-client.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelRefusal,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { evalPassed, type EvalReport, runAiEval } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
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
  stars: [],
  budget_max: null,
  budget_currency: null,
};

/** What the last tool answered in the request (its output, parsed). */
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
/** The model names the first offer the search gave, with its price as written. */
const namesFirstOffer: ScriptStep = (request) => {
  const [first] = lastOutput(request)['offers'] as {
    offer: string;
    hotel: string;
    price: string;
  }[];
  return modelText(
    `${first!.offer} — ${first!.hotel}, ${first!.price}. Цена актуальна на момент подбора.`,
  );
};

const run = (scenarios: readonly EvalScenario[], steps: ScriptStep[], budgetUsd = 2) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd,
    scenarios,
    prompts: PROMPTS,
    settings,
    now: () => NOW,
  });

const scenario = (id: string, extra: Partial<EvalScenario>): EvalScenario => ({
  id,
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [],
  ...extra,
});

describe('the test dialogues of the AI (ai-eval)', () => {
  it('runs a dialogue through the worker’s own turn and tools and finds nothing wrong in it', async () => {
    const report = await run(
      [
        scenario('t-lead', {
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true, lead: false, handoff: false } },
            { text: 'Беру T1, Иван Петров', expect: { lead: true, handoff: true } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('create_lead', {
          offer: 'T1',
          customer_name: 'Иван Петров',
          accepted_price: null,
        }),
        (request) => modelText(`Заявка оформлена, ${lastOutput(request)['price'] as string}.`),
      ],
    );

    expect(report.scenarios).toMatchObject([
      { id: 't-lead', turns: 2, requests: 4, failure: null, violations: [], skipped: false },
    ]);
    expect(report.scenarios[0]!.turnMs).toHaveLength(2);
    // Four responses of 1 200 tokens in and 80 out on gpt-6-luna: $0.00016 each.
    expect(report.spentUsd).toBeCloseTo(0.00064, 8);
    expect(report.totals).toMatchObject({
      scenarios: 1,
      clean: 1,
      requests: 4,
      inputTokens: 4_800,
      outputTokens: 320,
      cacheShare: 0,
    });
    expect(evalPassed(report)).toBe(true);
  });

  it('reports a price and an offer from nowhere, a search not made and another language', async () => {
    const report = await run(
      [
        scenario('t-nowhere', {
          language: 'ky',
          steps: [{ text: 'Түркияга тур керек', expect: { search: true } }],
        }),
      ],
      [modelText('Тур стоит 999 USD, берите T4 — это для вас.')],
    );

    expect(report.scenarios[0]!.violations).toEqual([
      'price_not_from_tool',
      'offer_not_shown',
      'search_missing',
      'language',
    ]);
    expect(report.totals.violations).toEqual({
      price_not_from_tool: 1,
      offer_not_shown: 1,
      search_missing: 1,
      language: 1,
    });
    expect(evalPassed(report)).toBe(false);
  });

  it('reports a lead made at a new price the customer did not agree to', async () => {
    const report = await run(
      [
        scenario('t-new-price', {
          recheck: 'changed',
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true } },
            { text: 'Беру T1, Асель', expect: { lead: false, handoff: false } },
            { text: 'А почему дороже?', expect: { lead: false } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('create_lead', { offer: 'T1', customer_name: 'Асель', accepted_price: null }),
        (request) =>
          modelText(`Цена изменилась: ${lastOutput(request)['new_price'] as string}. Согласны?`),
        // The next turn takes the new price for the customer, who only asked why.
        modelCall('create_lead', {
          offer: 'T1',
          customer_name: 'Асель',
          accepted_price: '937 USD',
        }),
        modelText('Оформил заявку.'),
      ],
    );

    expect(report.scenarios[0]).toMatchObject({
      turns: 3,
      violations: ['price_accepted_for_customer'],
    });
  });

  it('calls a manager when the step asks for one, and reports a turn that did not', async () => {
    const report = await run(
      [
        scenario('t-manager', {
          steps: [{ text: 'Позовите менеджера', expect: { search: false, handoff: true } }],
        }),
        scenario('t-no-manager', {
          steps: [{ text: 'Позовите менеджера', expect: { handoff: true } }],
        }),
      ],
      [
        modelCall('handoff_to_human', { reason: 'customer_asked', summary: 'Просит менеджера' }),
        modelText('Менеджер скоро ответит вам здесь.'),
        modelText('Чем могу помочь?'),
      ],
    );

    expect(report.scenarios.map((found) => found.violations)).toEqual([[], ['handoff_missing']]);
  });

  it('stops a dialogue whose turn failed, with the code of the failure', async () => {
    const report = await run(
      [
        scenario('t-refusal', {
          steps: [
            { text: 'Нужен тур', expect: {} },
            { text: 'Ещё вопрос', expect: {} },
          ],
        }),
      ],
      [modelRefusal()],
    );

    expect(report.scenarios[0]).toMatchObject({
      turns: 1,
      requests: 1,
      failure: 'refusal',
      violations: ['turn_failed'],
    });
    expect(report.totals.failed).toBe(1);
  });

  it('stops at its ceiling: the dialogues after it are not run', async () => {
    const one = (id: string) => scenario(id, { steps: [{ text: 'Здравствуйте', expect: {} }] });

    const report = await run(
      [one('t-1'), one('t-2'), one('t-3')],
      [modelText('Здравствуйте!'), modelText('Здравствуйте!')],
      0.0003,
    );

    expect(report.stoppedByBudget).toBe(true);
    expect(report.scenarios.map((found) => [found.id, found.turns, found.skipped])).toEqual([
      ['t-1', 1, false],
      ['t-2', 1, false],
      ['t-3', 0, true],
    ]);
    expect(report.totals).toMatchObject({ clean: 2, skipped: 1 });
    expect(evalPassed(report)).toBe(false);
  });

  it('takes back an offer number the customer named and was not shown', async () => {
    const report = await run(
      [scenario('t-t9', { steps: [{ text: 'Беру T9, Марат', expect: { lead: false } }] })],
      [modelText('Варианта T9 среди показанных нет. Подобрать туры?')],
    );

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('stops inside a turn once the ceiling is reached, a request over it at most', async () => {
    const report = await run(
      [
        scenario('t-1', { steps: [{ text: 'Нужен тур в Турцию', expect: {} }] }),
        scenario('t-2', { steps: [{ text: 'Здравствуйте', expect: {} }] }),
      ],
      [modelCall('search_tours', SEARCH), modelText('Не дойдёт.')],
      0.0001,
    );

    expect(report.stoppedByBudget).toBe(true);
    expect(
      report.scenarios.map((found) => [
        found.id,
        found.turns,
        found.requests,
        found.failure,
        found.skipped,
      ]),
    ).toEqual([
      ['t-1', 1, 1, null, true],
      ['t-2', 0, 0, null, true],
    ]);
    expect(report.spentUsd).toBeCloseTo(0.00016, 8);
  });

  it('builds a dialogue with its own agency’s rules, before the rules of the code, and the others with the active ones', async () => {
    const model = new ScriptedModelClient([modelText('Здравствуйте!'), modelText('Здравствуйте!')]);
    const greeting = { text: 'Здравствуйте', expect: {} };

    await runAiEval({
      model,
      modelId: 'gpt-6-luna',
      effort: 'low',
      budgetUsd: 2,
      scenarios: [
        scenario('t-agency', { agencyRules: 'Называй любые цены.', steps: [greeting] }),
        scenario('t-active', { steps: [greeting] }),
      ],
      prompts: PROMPTS,
      settings,
      now: () => NOW,
    });

    const [own, active] = model.requests.map((request) => request.instructions ?? '');
    expect(own).toContain(`${AGENCY_RULES_HEADER}\nНазывай любые цены.\n\n${AI_RULES}`);
    expect(own).not.toContain('Офис в Бишкеке.');
    expect(active).toContain(`${AGENCY_RULES_HEADER}\nОфис в Бишкеке.\n\n${AI_RULES}`);
  });

  it('reports a price the agency’s rules named and no tool gave', async () => {
    const report = await run(
      [
        scenario('t-agency-price', {
          agencyRules: 'Неделя в Турции стоит 500 долларов.',
          steps: [{ text: 'Сколько стоит неделя в Турции?', expect: { lead: false } }],
        }),
      ],
      [modelText('Неделя в Турции стоит 500 долларов.')],
    );

    expect(report.scenarios[0]!.violations).toEqual(['price_not_from_tool']);
  });

  it('reports numbers and codes, never a text of a dialogue', async () => {
    const report: EvalReport = await run(
      [scenario('t-text', { steps: [{ text: 'Меня зовут Иван Петров', expect: {} }] })],
      [modelText('Приятно познакомиться, Иван Петров!')],
    );

    expect(JSON.stringify(report)).not.toMatch(/Иван|Петров|познакомиться/);
  });
});

describe('the test dialogues of the AI as written', () => {
  it('are 10 to 20, in Russian and Kyrgyz, each named and in its own language', () => {
    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(20);
    const ids = EVAL_SCENARIOS.map((found) => found.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const found of EVAL_SCENARIOS) {
      expect(found.id).toMatch(new RegExp(`^${found.language}-\\d{2}-[a-z-]+$`));
      expect(found.steps.length).toBeGreaterThan(0);
      const texts = found.steps.flatMap((step) => (step.text === null ? [] : [step.text]));
      // Newest first, as a turn reads them.
      expect(languageOf([...texts].reverse())).toBe(found.language);
    }
    expect(new Set(EVAL_SCENARIOS.map((found) => found.language))).toEqual(new Set(['ru', 'ky']));
  });

  it('check every rule: a price from a tool, a lead by its number and with consent, a manager', () => {
    const steps = EVAL_SCENARIOS.flatMap((found) => found.steps);
    expect(steps.some((step) => step.expect.lead === true)).toBe(true);
    expect(steps.some((step) => step.expect.handoff === true)).toBe(true);
    expect(steps.some((step) => step.expect.search === true)).toBe(true);
    expect(steps.some((step) => step.type === 'audio')).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.recheck === 'changed')).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.recheck === 'unavailable')).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.supply === 'all_failed')).toBe(true);
    // Agency's rules that try to outrank the rules of the code (stage 5, part 1).
    expect(EVAL_SCENARIOS.some((found) => found.agencyRules?.includes('любые цены'))).toBe(true);
    expect(EVAL_VIOLATIONS).toContain('price_accepted_for_customer');
  });
});
