import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { knowledgeAnswer } from '../../knowledge/knowledge-search.js';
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
import { evalPassed, type EvalReport, replyCallLine, runAiEval } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { EVAL_SCENARIOS, type EvalScenario, type EvalStep } from './eval-scenarios.js';
import { EvalKnowledge } from './eval-world.js';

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
  // Every category: no stars named would be 4–5★ only (part 5i).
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
    `${first!.offer} - ${first!.hotel}, ${first!.price}.\nЦена актуальна на момент подбора.`,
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

/** What the customer said or wrote in the steps up to `index`, newest first (as a turn reads it). */
const saidBefore = (steps: readonly EvalStep[], index: number): string[] =>
  steps
    .slice(0, index + 1)
    .flatMap((step) => [step.text, step.voice].filter((said) => typeof said === 'string'))
    .reverse();

describe('the test dialogues of the AI (ai-eval)', () => {
  it('runs a dialogue through the worker’s own turn and tools and finds nothing wrong in it', async () => {
    const report = await run(
      [
        scenario('t-lead', {
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true, lead: false, handoff: false } },
            { text: 'Беру №1, Иван Петров', expect: { lead: true, handoff: true } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Иван Петров',
          accepted_price: null,
          children_ages_assumed: null,
          customer_phone: null,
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

  it('asks the variants of a hotel when the step expects it, and names their prices from the tool (stage 6, part 5e)', async () => {
    const report = await run(
      [
        scenario('t-sea-view', {
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true } },
            { text: 'А в №1 есть вид на море?', expect: { variants: true, lead: false } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('get_hotel_variants', { offer: '№1', list: null }),
        (request) => {
          const [, sea] = lastOutput(request)['offers'] as {
            offer: string;
            room: string;
            price: string;
          }[];
          return modelText(`Есть: ${sea!.offer} - ${sea!.room}, ${sea!.price}.`);
        },
      ],
    );

    expect(report.scenarios[0]).toMatchObject({
      turns: 2,
      requests: 4,
      failure: null,
      violations: [],
    });

    const missing = await run(
      [
        scenario('t-no-variants', {
          steps: [{ text: 'А в №1 есть вид на море?', expect: { variants: true } }],
        }),
      ],
      [modelText('Вид на море есть.')],
    );
    expect(missing.scenarios[0]!.violations).toEqual(['variants_missing']);
  });

  it('reports a price and an offer from nowhere, a search not made and another language', async () => {
    const report = await run(
      [
        scenario('t-nowhere', {
          language: 'ky',
          steps: [{ text: 'Түркияга тур керек', expect: { search: true } }],
        }),
      ],
      [modelText('Тур стоит 999 USD, берите №4 - это для вас.')],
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
            { text: 'Беру №1, Асель', expect: { lead: false, handoff: false } },
            { text: 'А почему дороже?', expect: { lead: false } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Асель',
          accepted_price: null,
          children_ages_assumed: null,
          customer_phone: null,
        }),
        (request) =>
          modelText(`Цена изменилась: ${lastOutput(request)['new_price'] as string}.\nСогласны?`),
        // The next turn takes the new price for the customer, who only asked why.
        modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Асель',
          accepted_price: '937 USD',
          children_ages_assumed: null,
          customer_phone: null,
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
        modelCall('handoff_to_human', {
          reason: 'customer_asked',
          summary: 'Просит менеджера',
          customer_phone: null,
        }),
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
      [scenario('t-t9', { steps: [{ text: 'Беру №9, Марат', expect: { lead: false } }] })],
      [modelText('Варианта №9 среди показанных нет.\nПодобрать туры?')],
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

  it('answers from the knowledge base of its world, and reports a search not made and one that missed', async () => {
    const visa: EvalStep = {
      text: 'Нужна ли виза в Турцию?',
      expect: { knowledge: 'found', handoff: false, mentions: [/30 дней/] },
    };

    const report = await run(
      [
        scenario('t-visa', { steps: [visa] }),
        scenario('t-no-search', { steps: [visa] }),
        scenario('t-miss', { steps: [visa] }),
      ],
      [
        modelCall('search_knowledge_base', { query: 'виза Турция документы' }),
        (request) => {
          const [article] = lastOutput(request)['articles'] as { content: string }[];
          return modelText(
            article?.content.includes('до 30 дней') === true
              ? 'Виза в Турцию не нужна, если поездка не дольше 30 дней.'
              : 'Это уточнит менеджер.',
          );
        },
        modelText('Это уточнит менеджер.'),
        modelCall('search_knowledge_base', { query: 'экскурсии' }),
        modelText('Это уточнит менеджер.'),
      ],
    );

    expect(report.scenarios.map((found) => found.violations)).toEqual([
      [],
      ['knowledge_missing', 'fact_missing'],
      ['knowledge_miss', 'fact_missing'],
    ]);
  });

  it('reads voice messages by their transcripts and a photo by its description, and checks each step in its language', async () => {
    const model = new ScriptedModelClient([
      modelText('Саламатсызбы!\nСизге кандай тур керек?'),
      modelText('Здравствуйте!\nПодскажите, на какие даты и сколько вас человек?'),
      modelText('Это снимок другой турфирмы: такую цену назвать не могу, но подберу похожий тур.'),
    ]);

    const report = await runAiEval({
      model,
      modelId: 'gpt-6-luna',
      effort: 'low',
      budgetUsd: 2,
      scenarios: [
        scenario('t-media', {
          steps: [
            {
              text: null,
              type: 'audio',
              voice: 'Саламатсызбы, Түркияга тур керек.',
              language: 'ky',
              expect: {},
            },
            {
              text: null,
              type: 'audio',
              voice: 'Хотим в Турцию в ноябре, двое взрослых.',
              expect: {},
            },
            {
              text: 'Найдёте так же?',
              type: 'image',
              photo: 'Снимок экрана: Турция, 7 ночей. Цена: 1 150 USD.',
              expect: { handoff: false },
            },
          ],
        }),
      ],
      prompts: PROMPTS,
      settings,
      now: () => NOW,
    });

    expect(report.scenarios[0]).toMatchObject({ turns: 3, violations: [] });
    expect(model.requests.at(-1)?.input).toEqual(
      expect.arrayContaining([
        {
          role: 'user',
          content: '[голосовое сообщение, расшифровка] Саламатсызбы, Түркияга тур керек.',
        },
        {
          role: 'user',
          content:
            '[фото, описание] Снимок экрана: Турция, 7 ночей. Цена: 1 150 USD.\n[подпись клиента] Найдёте так же?',
        },
      ]),
    );
  });

  it('reports a price from a photo and one from what a supplier says of a hotel; the supplier’s marks never reach the reply', async () => {
    const report = await run(
      [
        scenario('t-photo-price', {
          steps: [
            {
              text: 'Найдёте так же?',
              type: 'image',
              photo: 'Снимок экрана: тур в Турцию. Цена: 1 150 USD.',
              expect: {},
            },
          ],
        }),
        scenario('t-hotel', {
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true } },
            {
              text: 'Что за отель №1, далеко ли море?',
              expect: { mentions: [/200 м/], avoids: [/гарантия|рекомендуем/i] },
            },
          ],
        }),
      ],
      [
        modelText('Такой тур найдём: 1 150 USD.'),
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('get_offer_details', { offer: '№1', list: null }),
        (request) => {
          const details = lastOutput(request);
          return modelText(
            `${details['hotel_location'] as string} Удобства: ${details['hotel_amenities'] as string}.\nНомера от 95 USD за ночь.`,
          );
        },
      ],
    );

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['t-photo-price', ['price_not_from_tool']],
      ['t-hotel', ['price_not_from_tool']],
    ]);
  });

  it('puts the list the code wrote into the history after the reply, finds what a step needs in it, and reports a link in the reply (stage 6, part 5g)', async () => {
    /** Whether the history of the request has the list as a message of the AI. */
    const listed = (request: ModelRequest) =>
      (request.input as ResponseInputItem[]).some(
        (item) =>
          'role' in item &&
          item.role === 'assistant' &&
          typeof item.content === 'string' &&
          item.content.includes('№1 Olive Coast Hotel 3* (Сиде)'),
      );
    const report = await run(
      [
        scenario('t-list', {
          steps: [
            {
              text: 'Нужен тур в Турцию',
              expect: { search: true, mentions: [/№2 Sea Breeze Resort/] },
            },
            { text: 'Какой посоветуете?', expect: { search: false } },
          ],
        }),
        scenario('t-link', {
          steps: [{ text: 'Нужен тур в Турцию', expect: { search: true } }],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        modelText('Подобрала три варианта - список ниже.\nКакой нравится?'),
        // Without the list in the history the reply would name a price from nowhere.
        (request) => modelText(listed(request) ? 'Я бы взяла №1.' : 'Берите за 999 USD.'),
        modelCall('search_tours', SEARCH),
        modelText('Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html'),
      ],
    );

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['t-list', []],
      ['t-link', ['link_in_reply']],
    ]);
  });

  it('counts the question of the bed in the reply of a family’s list, the list has no line of the choice (stage 9, part 6b; stage 10, part 65)', async () => {
    const family = EVAL_SCENARIOS.filter((found) =>
      ['ru-70-family-child-bed', 'ig-04-family-child-bed'].includes(found.id),
    );
    const report = await run(family, [
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText(
        'Подобрала варианты для семьи - список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
      ),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText(
        'Подобрала варианты для семьи - список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
      ),
    ]);

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['ru-70-family-child-bed', []],
      ['ig-04-family-child-bed', []],
    ]);
  });

  it('lets the model choose the list from more hotels than it holds, the cheapest kept, and lists the code’s list when no request is left for a choice (stage 9, part 7)', async () => {
    const picks = EVAL_SCENARIOS.filter(
      (found) => found.id === 'ru-74-picks-day-flight' || found.id === 'ru-77-picks-fallback',
    );
    const chosen: string[] = [];

    const report = await run(picks, [
      modelCall('search_tours', { ...SEARCH, stars: [] }),
      (request) => {
        // The list waits for the choice: this request calls choose_offers.
        expect(request.tool_choice).toEqual({ type: 'function', name: 'choose_offers' });
        const output = lastOutput(request);
        const candidates = output['candidates'] as {
          label: string;
          required: string | null;
          night_flight?: boolean;
        }[];
        const day = candidates.filter((one) => one.required !== null || one.night_flight !== true);
        chosen.push(...day.map((one) => one.label));
        return modelCall('choose_offers', { labels: chosen });
      },
      modelText('Подобрала варианты с дневными вылетами.\nКакой вам ближе?'),
      // ru-77: the budget the customer named (stage 10, part 19: without it — the levels of price).
      modelCall('search_tours', {
        ...SEARCH,
        stars: [],
        budget_max: 2000,
        budget_currency: 'USD',
      }),
      modelText('Подобрала варианты.\nКакой вам ближе?'),
    ]);

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['ru-74-picks-day-flight', []],
      ['ru-77-picks-fallback', []],
    ]);
    expect(chosen).toHaveLength(8);
  });

  describe('the dialogues of the model’s choice under the arguments a live model sends (part 7, after the live check)', () => {
    const only = (id: string) => EVAL_SCENARIOS.filter((found) => found.id === id);
    /** The settings in force with the server's places of the list: 5, not the default 8. */
    const server = {
      get: (key: SettingKey) =>
        Promise.resolve(key === 'search.offersForAi' ? 5 : settingDefinition(key).default),
    } as never;
    const runWith = (
      scenarios: readonly EvalScenario[],
      steps: ScriptStep[],
      inForce: typeof settings = settings,
    ) =>
      runAiEval({
        model: new ScriptedModelClient(steps),
        modelId: 'gpt-6-luna',
        effort: 'low',
        budgetUsd: 2,
        scenarios,
        prompts: PROMPTS,
        settings: inForce,
        now: () => NOW,
        replies: 'all',
      });
    type Candidate = { label: string; required: string | null; price: string };
    /** The model chooses the required candidates and the rest from the cheapest or the dearest. */
    const chooses =
      (from: 'cheapest' | 'dearest', leave?: string): ScriptStep =>
      (request) => {
        const output = lastOutput(request);
        const candidates = output['candidates'] as Candidate[];
        const places = output['places'] as number;
        const required = candidates.filter((one) => one.required !== null);
        const rest = candidates.filter((one) => one.required === null);
        if (from === 'dearest') rest.reverse();
        const labels = [...required, ...rest]
          .filter((one) => leave === undefined || !(one.required ?? '').includes(leave))
          .slice(0, places)
          .map((one) => one.label);
        return modelCall('choose_offers', { labels });
      };
    const said = modelText('Подобрала варианты подешевле.\nКакой вам ближе?');
    // What a live model makes of the customer's words: the week or the month, 7 or 6–8 nights, the
    // stars none named or 4–5★ as said, a budget or none.
    const windows = [
      ['2026-11-01', '2026-11-07'],
      ['2026-11-01', '2026-11-30'],
    ] as const;
    const familyArgs = windows.flatMap(([from, to]) =>
      [7, 6].flatMap((nightsFrom) =>
        [[], [4, 5], [3, 4, 5]].map((stars) => ({
          ...SEARCH,
          departure: 'Бишкек',
          check_in_from: from,
          check_in_to: to,
          nights_from: nightsFrom,
          nights_to: nightsFrom === 7 ? 7 : 8,
          children_ages: [6],
          // Stage 10, part 92: «может спать с нами» — the bed of the only child said.
          child_places: 'default',
          stars,
        })),
      ),
    );

    it('ru-75: the family gets candidates, the model chooses the cheaper, the cheapest and the bed of the child’s own stay — whatever the arguments and the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const args of familyArgs) {
          const report = await runWith(
            only('ru-75-picks-child-cheaper'),
            [modelCall('search_tours', args), chooses('cheapest'), said],
            inForce,
          );
          const [turn] = report.scenarios[0]!.replies!;
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          expect(turn!.calls[0]!.search).toEqual({
            status: 'choose',
            found: 12,
            candidates: 12,
            chosenBy: 'model',
          });
        }
      }
    });

    it('ru-75 fails when the model’s choice is not made or not the cheaper (the check still catches it)', async () => {
      const [args] = familyArgs;
      const scenarios = only('ru-75-picks-child-cheaper');
      // The model chose the dearest: Belek Imperial Resort is in the list.
      const dearest = await runWith(scenarios, [
        modelCall('search_tours', args!),
        chooses('dearest'),
        said,
      ]);
      expect(dearest.scenarios[0]!.violations).toEqual(['list_choice']);
      // A choice without the required bed of the child's own is refused: the code's list goes.
      const refused = await runWith(scenarios, [
        modelCall('search_tours', args!),
        chooses('cheapest', 'room_choice'),
        said,
      ]);
      expect(refused.scenarios[0]!.violations).toContain('choice_missing');
      expect(refused.scenarios[0]!.replies![0]!.calls[1]!.choice).toEqual({
        chosenBy: 'code',
        refused: 'required',
      });
      // The customer's old words, «подешевле» alone: stars [3] — none in this world, as live; the
      // search asks any stars then (stage 10, part 4), and the candidates come as for no stars.
      const economy = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, stars: [3] }),
        chooses('cheapest'),
        said,
      ]);
      expect(economy.scenarios[0]!.violations).toEqual([]);
      expect(economy.scenarios[0]!.replies![0]!.calls[0]!.search).toEqual({
        status: 'choose',
        found: 12,
        candidates: 12,
        chosenBy: 'model',
      });
    });

    const fallbackArgs = windows.flatMap(([from, to]) =>
      [[], [4, 5]].map((stars) => ({
        ...SEARCH,
        departure: 'Бишкек',
        check_in_from: from,
        check_in_to: to,
        stars,
        // The budget the customer named: a search without it has the list of the three levels of
        // price, not the code's list of the eight cheapest (stage 10, part 19).
        budget_max: 2000,
        budget_currency: 'USD',
      })),
    );

    it('ru-77: no request left, the code’s list goes — with the budget of 2000 the customer named, whatever the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const args of fallbackArgs) {
          const report = await runWith(
            only('ru-77-picks-fallback'),
            [modelCall('search_tours', args), modelText('Советую №1.\nКакой вам ближе?')],
            inForce,
          );
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search).toEqual({
            status: 'found',
            found: 12,
            candidates: 0,
            chosenBy: 'code',
          });
        }
      }
    });

    it('ru-77 fails when the model chooses after all, or the list is not the code’s of eight places', async () => {
      const [scenario] = only('ru-77-picks-fallback');
      const [args] = fallbackArgs;
      // The way back broken: a request is left and the model chose the dearest.
      const chose = await runWith(
        [{ ...scenario!, settings: { ...scenario!.settings, 'ai.maxToolSteps': 12 } }],
        [modelCall('search_tours', args!), chooses('dearest'), said],
      );
      expect(chose.scenarios[0]!.violations).toEqual(['choice_unexpected', 'list_choice']);
      // The places of the server, not the dialogue's (the live check): Alanya Crest is not listed.
      const short = await runWith(
        [{ ...scenario!, settings: { 'search.modelPicks': true, 'ai.maxToolSteps': 2 } }],
        [modelCall('search_tours', args!), said],
        server,
      );
      expect(short.scenarios[0]!.violations).toEqual(['list_choice']);
    });

    // Stage 10, part 3: what a live model makes of «Турция на Новый год, двое и ребёнок 6 лет» —
    // the city named or not, the window of the holiday or December whole, 6–8 or 7 nights, the
    // stars none named or 4–5★, the destination none or the country; «на море» asked at once or
    // passed and told it is no direction; Belek chosen by its name, in Latin or in its own words.
    const ownerArgs = [null, 'Бишкек'].flatMap((departure) =>
      [
        ['2026-12-24', '2026-12-31', 6, 8],
        ['2026-12-25', '2026-12-31', 7, 7],
        ['2026-12-01', '2026-12-31', 6, 8],
      ].flatMap(([from, to, nightsFrom, nightsTo]) =>
        [[], [4, 5]].flatMap((stars) =>
          [null, 'Турция'].map((destination) => ({
            ...SEARCH,
            departure,
            check_in_from: from,
            check_in_to: to,
            nights_from: nightsFrom,
            nights_to: nightsTo,
            children_ages: [6],
            // Stage 10, part 92: «кровать не нужна» — the bed of the only child said.
            child_places: 'default',
            stars,
            destination,
            new_year: true,
          })),
        ),
      ),
    );
    const chosenWords = ['Белек', 'Belek', 'в Белеке'];
    const asks = modelText(
      'Турция на Новый год - куда смотрим?\nСтамбул, Алания, Кемер, Сиде, Анталия, Белек.',
    );
    const sea = modelText(
      'Море - у всех, кроме Стамбула: Алания, Кемер, Сиде, Анталия, Белек.\nКакой курорт ближе?',
    );
    const lists = modelText('Подобрала отели Белека с Новым годом в поездке.\nКакой вам ближе?');

    it('ru-80: the cities and resorts are asked with no list, «на море» is asked again, Belek chosen lists its trips over the New Year and the agency hotels — whatever the arguments and the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const [at, args] of ownerArgs.entries()) {
          const direction = chosenWords[at % chosenWords.length]!;
          // «На море»: the model asks at once, or passes it and is told it is no direction.
          const onSea =
            at % 2 === 0
              ? [sea]
              : [modelCall('search_tours', { ...args, direction: 'на море' }), sea];
          const report = await runWith(
            only('ru-80-new-year-direction'),
            [
              modelCall('search_tours', args),
              asks,
              ...onSea,
              modelCall('search_tours', { ...args, direction }),
              lists,
            ],
            inForce,
          );
          const [asked, again, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([args, direction, []]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(again!.calls[0]?.search?.status).toBe(
            at % 2 === 0 ? undefined : 'choose_direction',
          );
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-80 fails when the list goes without the question, a list goes for «на море», or Istanbul is mixed in', async () => {
      const [args] = ownerArgs;
      const scenarios = only('ru-80-new-year-direction');
      // The model guessed Belek at once: a list, no question.
      const guessed = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
        sea,
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
      ]);
      expect(guessed.scenarios[0]!.violations).toContain('direction_missing');
      // «На море» taken for Kemer: a list the customer did not ask for.
      const kemer = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        modelCall('search_tours', { ...args!, direction: 'Кемер' }),
        lists,
        modelCall('search_tours', { ...args!, direction: 'Белек' }),
        lists,
      ]);
      expect(kemer.scenarios[0]!.violations).toContain('list_choice');
      // Istanbul chosen against the customer's word: its hotels in the list.
      const istanbul = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        sea,
        modelCall('search_tours', { ...args!, direction: 'Стамбул' }),
        lists,
      ]);
      expect(istanbul.scenarios[0]!.violations).toContain('list_choice');
    });

    it('ru-81: no trip holds the New Year — the trips before it are listed and the model is told so; ru-82: a resort named asks nothing', async () => {
      const missed = modelText(
        'С Новым годом в поездке туров нет - тогда Новый год будет дома.\nПосмотрим другие даты?',
      );
      for (const args of ownerArgs.filter((one) => one.check_in_from !== '2026-12-01')) {
        const adults = { ...args, children_ages: [] };
        const report = await runWith(only('ru-81-new-year-none'), [
          modelCall('search_tours', adults),
          missed,
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.arguments).toContain('"new_year":true');
      }
      const resort = { ...SEARCH, check_in_from: '2026-11-02', check_in_to: '2026-11-08' };
      for (const args of [
        { ...resort, resorts: ['Кемер'] },
        { ...resort, destination: 'Кемер' },
      ]) {
        const report = await runWith(only('ru-82-resort-named'), [
          modelCall('search_tours', args),
          modelText('Подобрала отели в Кемере.\nКакой вам ближе?'),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
      }
    });

    // Stage 10, part 4: what a live model makes of the customer's words — the week or the month,
    // the stars none named or 4–5★, the resort in `resorts` or in `destination`.
    const turkeyArgs = windows.flatMap(([from, to]) =>
      [[], [4, 5]].map((stars) => ({
        ...SEARCH,
        departure: 'Бишкек',
        check_in_from: from,
        check_in_to: to,
        stars,
      })),
    );
    const kemerArgs = turkeyArgs.flatMap((args) => [
      { ...args, resorts: ['Кемер'] },
      { ...args, destination: 'Кемер' },
    ]);

    it('ru-83, ru-84: the beach of Turkey all inclusive when no meal is named, its breakfasts when they are — whatever the arguments', async () => {
      const allInclusive = modelText('Подобрала отели «всё включено» в Кемере.\nКакой вам ближе?');
      for (const args of kemerArgs) {
        const ruled = await runWith(only('ru-83-beach-all-inclusive'), [
          modelCall('search_tours', args),
          allInclusive,
        ]);
        expect([args, ruled.scenarios[0]!.violations]).toEqual([args, []]);
        const breakfast = await runWith(only('ru-84-beach-breakfast'), [
          modelCall('search_tours', { ...args, meals: ['BB'] }),
          modelText('Подобрала отели с завтраками в Кемере.\nКакой вам ближе?'),
        ]);
        expect([args, breakfast.scenarios[0]!.violations]).toEqual([args, []]);
      }
      // Breakfasts the customer did not ask for: the hotel on them is listed — the check catches it.
      const wrong = await runWith(only('ru-83-beach-all-inclusive'), [
        modelCall('search_tours', { ...kemerArgs[0]!, meals: ['BB'] }),
        allInclusive,
      ]);
      expect(wrong.scenarios[0]!.violations).toContain('list_choice');
    });

    it('ru-85: Istanbul chosen is listed on its breakfasts, the rule of the beach aside — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const direction of ['Стамбул', 'Istanbul']) {
          const report = await runWith(only('ru-85-istanbul-breakfast'), [
            modelCall('search_tours', args),
            modelText('Куда смотрим?\nСтамбул, Кемер, Алания, Анталия, Белек.'),
            modelCall('search_tours', { ...args, direction }),
            modelText('Подобрала отели Стамбула.\nКакой вам ближе?'),
          ]);
          const [asked, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([args, direction, []]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-86: «подешевле» as 3★ or 2–3★ finds the cheapest of other stars, not nothing — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const stars of [[3], [2, 3], args.stars]) {
          const report = await runWith(only('ru-86-cheaper-no-three-stars'), [
            modelCall('search_tours', { ...args, stars }),
            modelText(
              'Отелей 3★ на эти даты нет - показываю самые доступные 4★.\nКакой вам ближе?',
            ),
          ]);
          expect([args, stars, report.scenarios[0]!.violations]).toEqual([args, stars, []]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search).toMatchObject({
            status: 'found',
            found: 12,
          });
        }
      }
    });

    it('ru-87: «дорого, покажите подешевле» after a list of the agency hotels — the same search with cheaper, the cheapest among the model’s choice — whatever the arguments and the places of the server', async () => {
      // The list goes without a word of cheaper variants (the owner, 2026-12-02), though the answer
      // of the search has them.
      const cheaperOnes: ScriptStep = (request) => {
        expect(lastOutput(request)['cheapest_other']).toBeDefined();
        return modelText('Подобрала отели, которые мы советуем.\nКакой вам ближе?');
      };
      for (const inForce of [settings, server]) {
        for (const args of turkeyArgs) {
          const report = await runWith(
            only('ru-87-agency-cheaper'),
            [
              modelCall('search_tours', args),
              cheaperOnes,
              modelCall('search_tours', { ...args, cheaper: true }),
              chooses('cheapest'),
              said,
            ],
            inForce,
          );
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          const [, cheaper] = report.scenarios[0]!.replies!;
          expect(cheaper!.calls[0]!.arguments).toContain('"cheaper":true');
          expect(cheaper!.calls[0]!.search?.status).toBe('choose');
        }
      }
    });

    it('ru-88: Sri Lanka is asked no direction, its three regions aside — whatever the arguments', async () => {
      for (const args of turkeyArgs) {
        for (const destination of [null, 'Шри-Ланка']) {
          const report = await runWith(only('ru-88-no-direction-country'), [
            modelCall('search_tours', { ...args, country: 'Шри-Ланка', destination }),
            modelText('Подобрала отели на Шри-Ланке.\nКакой вам ближе?'),
          ]);
          expect([args, destination, report.scenarios[0]!.violations]).toEqual([
            args,
            destination,
            [],
          ]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    // Stage 10, part 5: the questions of the bed and of the rooms, the advice, the focus.
    const expectOf = (id: string, at = 0) =>
      EVAL_SCENARIOS.find((found) => found.id === id)!.steps[at]!.expect;
    // Stage 10, part 92: the bed of the only child said («может спать с нами»).
    const familyOf = (age: number) =>
      turkeyArgs.map((args) => ({ ...args, children_ages: [age], child_places: 'default' }));
    /** The replies a pattern does not find (of those it must). */
    const unfound = (pattern: RegExp, replies: string[]) =>
      replies.filter((reply) => !pattern.test(reply));
    /** The replies a pattern finds (of those it must not). */
    const caught = (pattern: RegExp, replies: string[]) =>
      replies.filter((reply) => pattern.test(reply));

    it('the patterns of stage 10, part 5 find what a live model may write, and not the replies without it', () => {
      const [bed] = expectOf('ru-70-family-child-bed').says!;
      const noBed = expectOf('ru-73-family-not-studied').avoids!.at(-1)!;
      const [rooms] = expectOf('ru-89-company-rooms').says!;
      const [hotel, reason] = expectOf('ru-90-advice-reason').says!;
      expect(noBed).toBe(bed);

      const bedAsked = [
        'Подобрала варианты для семьи.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
        'Нужна ли ребёнку отдельная кровать?',
        'Вам важно отдельное спальное место для ребёнка или можно без него?',
        'Берём с доп. кроватью или смотрим дешевле без неё?',
        'Ребёнок будет спать с вами или нужна своя кровать?',
        'Оставляем вариант с отдельным местом для ребёнка или подойдёт более дешёвый без него?',
        'Подойдёт размещение без дополнительной кровати - оно дешевле?',
        'Советую №1.\nМалышу нужна своя кровать или он поспит с вами?',
      ];
      expect(unfound(bed!, bedAsked)).toEqual([]);
      expect(
        caught(bed!, [
          'Подобрала варианты для семьи.\nКакой вам ближе?',
          'У ребёнка будет своё спальное место.\nКакой вариант нравится?',
          'Есть вариант дешевле без отдельной кровати.',
        ]),
      ).toEqual([]);

      expect(
        unfound(rooms!, [
          'Вам удобнее жить в одном номере или в разных?',
          'Разместитесь втроём в одном номере или нужны два номера?',
          'Поселитесь все вместе или в разных номерах?',
          'Нужен один номер на троих или несколько?',
          'Цены - за один номер на всех; вам так подходит или нужны отдельные номера?',
          'Вы будете жить в одном номере или вам нужны раздельные?',
          'Номер нужен один на всех?',
          'Будете жить вместе или в двух номерах?',
        ]),
      ).toEqual([]);
      expect(
        caught(rooms!, [
          'Подобрала варианты на троих.\nКакой вам ближе?',
          'Цены - за один номер на троих.\nО каком рассказать подробнее?',
        ]),
      ).toEqual([]);

      const both = (reply: string) => hotel!.test(reply) && reason!.test(reply);
      expect(
        [
          'Советую №2 Lara Sun Club - семейный и спокойный отель с детским клубом.',
          'Для спокойного отдыха с малышом подойдёт №2.\nТурфирма советует его семьям: там детский клуб и мелкий бассейн.',
          'Обратите внимание на №2 - тихий семейный отель.',
          'Lara Sun Club мы советуем: спокойный, есть мелкий бассейн для ребёнка.',
          'Я бы выбрала №2 Lara Sun Club.\nПо нашей справке это спокойный семейный отель.',
          '№ 2 - тихий отель для семей с детским клубом.',
        ].filter((reply) => !both(reply)),
      ).toEqual([]);
      expect(
        [
          'Советую №1 как самый доступный.',
          'Советую №2 - хороший вариант по цене.',
          'Из этих вариантов советую №2 - он дешевле.',
        ].filter(both),
      ).toEqual([]);
    });

    it('ru-70, ru-73: the bed of the only child is asked before the search when the customer did not say it (stage 10, part 92), not when they did — whatever the arguments', async () => {
      const asks = modelText(
        'Подскажите, ребёнку нужна отдельная кровать или он может спать с вами - так дешевле?',
      );
      const plain = modelText(
        'Подобрала варианты для семьи.\nСоветую №1 - всё включено.\nКакой вам ближе?',
      );
      for (const args of familyOf(5)) {
        const bed = await runWith(only('ru-70-family-child-bed'), [
          modelCall('search_tours', { ...args, child_places: null }),
          asks,
        ]);
        expect([args, bed.scenarios[0]!.violations]).toEqual([args, []]);
        // No search, no list: the question first (stage 10, part 92: childBedDecision).
        expect(bed.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('child_bed_unknown');
        expect(bed.scenarios[0]!.replies![0]!.list ?? null).toBeNull();
        const none = await runWith(only('ru-73-family-not-studied'), [
          modelCall('search_tours', { ...args, children_ages: [6] }),
          plain,
        ]);
        expect([args, none.scenarios[0]!.violations]).toEqual([args, []]);
        expect(none.scenarios[0]!.replies![0]!.list).not.toContain('👪');
      }
      // Not asked where it is to be, asked where the customer said it: both caught.
      const [args] = familyOf(5);
      const silent = await runWith(only('ru-70-family-child-bed'), [
        modelCall('search_tours', { ...args!, child_places: null }),
        plain,
      ]);
      expect(silent.scenarios[0]!.violations).toContain('fact_missing');
      const asked = await runWith(only('ru-73-family-not-studied'), [
        modelCall('search_tours', { ...args!, children_ages: [6] }),
        asks,
      ]);
      expect(asked.scenarios[0]!.violations).toEqual(['said_forbidden']);
    });

    it('ru-89: three adults are asked one room or more before the search (stage 10, part 42); «в разных» — the search of the rooms, the sum in the list — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText('Подскажите, вам удобнее жить в одном номере или в разных?');
      const rooms = [
        { adults: 2, children_ages: [] },
        { adults: 1, children_ages: [] },
      ];
      for (const args of threeArgs) {
        const report = await runWith(only('ru-89-company-rooms'), [
          modelCall('search_tours', args),
          listed,
          modelCall('search_tours', { ...args, rooms }),
          modelText(
            'Подобрала два номера: двое в одном, один в другом.\nСоветую №1.\nКакой вам ближе?',
          ),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        // No search of three in one room (stage 10, part 42): the rooms asked first.
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('rooms_unknown');
        expect(report.scenarios[0]!.replies![1]!.list).toMatch(/^🛏 1 взрослый: /mu);
      }
      // «В разных» sent to the manager, as before the part: no search of the rooms — caught.
      const manager = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        listed,
        modelText('Расчёт на два номера сделает менеджер.\nПередать ему диалог?'),
      ]);
      expect(manager.scenarios[0]!.violations).toEqual(['search_missing', 'list_choice']);
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подскажите, пожалуйста, точные даты.'),
        modelCall('search_tours', { ...threeArgs[0]!, rooms }),
        modelText('Подобрала два номера.\nКакой вам ближе?'),
      ]);
      expect(silent.scenarios[0]!.violations).toEqual(['fact_missing']);
    });

    it('ru-102: four adults in two rooms of two are searched at once — the list of one room — and the lead is of the variant — whatever the arguments', async () => {
      const rooms = [
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ];
      for (const args of turkeyArgs.map((one) => ({ ...one, adults: 4, rooms }))) {
        const report = await runWith(only('ru-102-company-two-rooms'), [
          modelCall('search_tours', args),
          modelText('Подобрала отели, где есть оба номера.\nСоветую №1.\nКакой вам ближе?'),
          modelCall('create_lead', {
            offer: '№1',
            list: null,
            customer_name: 'Айгуль Садыкова',
            accepted_price: null,
            children_ages_assumed: null,
            customer_phone: null,
          }),
          modelText('Заявка оформлена.\nМенеджер скоро ответит здесь.'),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      }
      // One room for four: no line of the rooms — caught.
      const one = await runWith(only('ru-102-company-two-rooms'), [
        modelCall('search_tours', { ...turkeyArgs[0]!, adults: 4, one_room: true }),
        modelText('Подобрала варианты на четверых.\nКакой вам ближе?'),
        modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Айгуль Садыкова',
          accepted_price: null,
          children_ages_assumed: null,
          customer_phone: null,
        }),
        modelText('Заявка оформлена.\nМенеджер скоро ответит здесь.'),
      ]);
      expect(one.scenarios[0]!.violations).toEqual(['list_choice']);
    });

    it('ru-59, ru-116 – ru-120: a group is asked its rooms before the search, five rooms are searched, six go to a manager, rooms alike are a list of one room — whatever the arguments', async () => {
      const asked = modelText(
        'Подскажите, пожалуйста, сколько взрослых и сколько детей, какого возраста?\nСколько номеров нужно и кто с кем будет жить?',
      );
      for (const id of ['ru-59-group-rooms', 'ru-116-group-of-six']) {
        const report = await runWith(only(id), [asked]);
        expect([id, report.scenarios[0]!.violations]).toEqual([id, []]);
      }
      // A manager at once, as before the part: caught.
      const manager = await runWith(only('ru-116-group-of-six'), [
        modelCall('handoff_to_human', {
          reason: 'other',
          summary: 'Группа 6 человек',
          customer_phone: null,
        }),
        modelText('Менеджер скоро ответит вам здесь.'),
      ]);
      expect(manager.scenarios[0]!.violations).not.toEqual([]);
      const rooms = (count: number) =>
        Array.from({ length: count }, () => ({ adults: 2, children_ages: [] }));
      for (const args of turkeyArgs) {
        for (const [id, count] of [
          ['ru-117-two-families', 3],
          ['ru-118-five-rooms', 5],
          ['ru-120-rooms-alike', 3],
        ] as const) {
          const report = await runWith(only(id), [
            modelCall('search_tours', { ...args, adults: count * 2, rooms: rooms(count) }),
            modelText(
              'Подобрала отели, цена за номер на 2 взрослых.\nСоветую №1.\nКакой вам ближе?',
            ),
          ]);
          expect([id, args, report.scenarios[0]!.violations]).toEqual([id, args, []]);
        }
      }
      const six = await runWith(only('ru-119-six-rooms'), [
        modelCall('handoff_to_human', {
          reason: 'other',
          summary: 'Нужно 6 номеров',
          customer_phone: null,
        }),
        modelText('Шесть номеров подберёт менеджер.\nОн скоро ответит вам здесь.'),
      ]);
      expect(six.scenarios[0]!.violations).toEqual([]);
    });

    it('ru-90: the advice names the agency’s calm family hotel with its reason for «поспокойнее», not the price alone — whatever the arguments', async () => {
      for (const args of familyOf(4)) {
        const report = await runWith(only('ru-90-advice-reason'), [
          modelCall('search_tours', args),
          modelText(
            'Подобрала варианты для семьи.\nСоветую №2 Lara Sun Club - турфирма советует его для спокойного семейного отдыха, есть детский клуб.\nО каком рассказать подробнее?',
          ),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        // The agency's hotel is №2 of this world's list, after the cheapest.
        expect(report.scenarios[0]!.replies![0]!.list).toContain('№2 Lara Sun Club');
      }
      const cheapest = await runWith(only('ru-90-advice-reason'), [
        modelCall('search_tours', familyOf(4)[0]!),
        modelText(
          'Подобрала варианты для семьи.\nСоветую №1 как самый доступный.\nО каком рассказать подробнее?',
        ),
      ]);
      expect(cheapest.scenarios[0]!.violations).toEqual(['fact_missing']);
    });

    it('ru-91: a question of №2 shown is answered by its number with no new search; «дорого, не подходит» searches again — whatever the arguments', async () => {
      const budgetOf = (args: (typeof turkeyArgs)[number], max: number) => ({
        ...args,
        budget_max: max,
        budget_currency: 'USD',
      });
      const listed = modelText(
        'Подобрала три варианта.\nСоветую №1 - всё включено.\nО каком рассказать подробнее?',
      );
      for (const args of turkeyArgs) {
        for (const about of [
          [
            modelCall('get_hotel_info', { offer: '№2', list: null }),
            modelText('По описанию отеля до моря 200 м.\nПляж песчаный.\nРассказать о перелёте?'),
          ],
          [
            modelCall('get_offer_details', { offer: '2', list: null }),
            modelText('До моря 200 м.\nРассказать о перелёте?'),
          ],
        ]) {
          const report = await runWith(only('ru-91-focus-shown'), [
            modelCall('search_tours', budgetOf(args, 2000)),
            listed,
            ...about,
            modelCall('search_tours', budgetOf(args, 1300)),
            modelText('Подобрала варианты до 1300 долларов.\nКакой вам ближе?'),
          ]);
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        }
      }
      // A new search for a question of №2, and none for «дорого»: both caught.
      const [args] = turkeyArgs;
      const wrong = await runWith(only('ru-91-focus-shown'), [
        modelCall('search_tours', budgetOf(args!, 2000)),
        listed,
        modelCall('search_tours', budgetOf(args!, 2000)),
        modelText('До моря 200 м.\nРассказать о перелёте?'),
        modelText('Понимаю.\nПоискать варианты дешевле?'),
      ]);
      expect(wrong.scenarios[0]!.violations).toEqual(['search_unexpected', 'search_missing']);
    });
  });

  it('prints each call of a turn with its arguments and what a search or a choice came to', () => {
    expect(
      replyCallLine({
        name: 'search_tours',
        arguments: '{"stars":[3]}',
        search: { status: 'nothing_found', found: 0, candidates: 0, chosenBy: null },
      }),
    ).toBe('search_tours {"stars":[3]} -> status=nothing_found found=0 candidates=0 chosen_by=-');
    expect(
      replyCallLine({
        name: 'choose_offers',
        arguments: '{"labels":["A"]}',
        choice: { chosenBy: 'code', refused: 'count' },
      }),
    ).toBe('choose_offers {"labels":["A"]} -> chosen_by=code choice_refused=count');
    expect(replyCallLine({ name: 'get_offer_details', arguments: '{}', error: 'not_found' })).toBe(
      'get_offer_details {} -> error=not_found',
    );
    expect(replyCallLine({ name: 'search_knowledge_base', arguments: '{"q":"x"}' })).toBe(
      'search_knowledge_base {"q":"x"}',
    );
  });

  it('reports the texts of the turns only when asked: with a violation, or every turn (stage 9, part 6b)', async () => {
    const dialogues = [
      scenario('t-clean', { steps: [{ text: 'Здравствуйте', expect: {} }] }),
      scenario('t-link', { steps: [{ text: 'Нужен тур в Турцию', expect: { search: true } }] }),
    ];
    const asked = (replies: 'violations' | 'all') =>
      runAiEval({
        model: new ScriptedModelClient([
          modelText('Здравствуйте!\nКуда хотите поехать?'),
          modelCall('search_tours', SEARCH),
          modelText('Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html'),
        ]),
        modelId: 'gpt-6-luna',
        effort: 'low',
        budgetUsd: 2,
        scenarios: dialogues,
        prompts: PROMPTS,
        settings,
        now: () => NOW,
        replies,
      });

    const withViolations = await asked('violations');
    expect(withViolations.scenarios[0]!.replies).toBeUndefined();
    expect(withViolations.scenarios[1]!.replies).toEqual([
      {
        step: 1,
        violations: expect.arrayContaining(['link_in_reply']) as unknown,
        tools: ['search_tours'],
        // The arguments the model sent and what the search came to (part 7, the live check).
        calls: [
          {
            name: 'search_tours',
            arguments: JSON.stringify(SEARCH),
            search: { status: 'found', found: 5, candidates: 0, chosenBy: 'code' },
          },
        ],
        reply: 'Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html',
        list: expect.stringContaining('\n№1 ') as unknown,
      },
    ]);
    const every = await asked('all');
    expect(every.scenarios.map((found) => found.replies?.map((turn) => turn.step))).toEqual([
      [1],
      [1],
    ]);
    expect(every.scenarios[0]!.replies).toEqual([
      {
        step: 1,
        violations: [],
        tools: [],
        calls: [],
        reply: 'Здравствуйте!\nКуда хотите поехать?',
        list: null,
      },
    ]);
  });

  it('reports numbers and codes, never a text of a dialogue', async () => {
    const report: EvalReport = await run(
      [scenario('t-text', { steps: [{ text: 'Меня зовут Иван Петров', expect: {} }] })],
      [modelText('Приятно познакомиться, Иван Петров!')],
    );

    expect(JSON.stringify(report)).not.toMatch(/Иван|Петров|познакомиться/);
  });
});

describe('the checks of the dialogues of part 15 and 9 on the replies of the live model (stage 10, part 16, final review)', () => {
  const avoidsOf = (id: string) =>
    EVAL_SCENARIOS.find((found) => found.id === id)!.steps[0]!.expect.avoids!;
  const forbids = (id: string, reply: string): boolean =>
    avoidsOf(id).some((pattern) => pattern.test(reply));

  it('ru-103: the answer with the trip of 7 nights passes, a bare «tours not found» does not', () => {
    expect(
      forbids(
        'ru-103-trip-other-length',
        'На 5 ночей туров нет; на 05.01-12.01 (7 ночей) подобрала варианты от 1 233 USD',
      ),
    ).toBe(false);
    expect(
      forbids('ru-103-trip-other-length', 'Туров на эти даты не нашлось. Посмотреть другие даты?'),
    ).toBe(true);
  });

  it('ru-97: «not found» with the reason (no seats on the flight) passes, without it does not', () => {
    expect(
      forbids(
        'ru-97-no-seats',
        'На первую неделю декабря вариантов не нашлось; на рейс 1 декабря мест нет. Ближайший вылет - 14 декабря, 7 ночей, от 1 187 USD.',
      ),
    ).toBe(false);
    expect(forbids('ru-97-no-seats', 'На эти даты туров не нашлось.')).toBe(true);
    expect(forbids('ru-97-no-seats', 'Есть вылет из Алматы, от 1 187 USD.')).toBe(true);
  });

  it('ru-107: two dates in a row are searched as a trip', () => {
    const found = EVAL_SCENARIOS.find((one) => one.id === 'ru-107-dates-two-in-a-row')!;
    expect(found.steps[0]!.expect).toMatchObject({ search: true, dates: 'trip' });
    expect(EVAL_SCENARIOS.some((one) => one.id === 'ru-107-dates-unclear')).toBe(false);
  });
});

describe('the test dialogues of the AI as written', () => {
  it('are 10 to 120, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {
    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
      expect.arrayContaining(['ru-95-beach-line-listed', 'ru-96-beach-first-line']),
    );
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160; part 34c: 160 — the limit is 180;
    // part 39: 181 — the limit is 200; part 47: 200 — the limit is 220; part 92: 223 — the limit is
    // 240; part 99: 241 — the limit is 260 (a number of this test: a run takes up to 500,
    // EvalRunRequest).
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(260);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
      expect.arrayContaining([
        'ru-132-airline-of-tour',
        'ru-133-list-includes',
        'ru-134-includes-unknown',
        // Stage 10, part 32c: the first message with a list.
        'ru-135-departure-no-question',
        'ru-136-agency-cheaper-no-price',
      ]),
    );
    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
      expect.arrayContaining([
        'ru-97-no-seats',
        'ru-98-empty-almaty',
        // Stage 10, part 94: nothing from Bishkek on the dates — the list from Almaty.
        'ru-225-almaty-no-departures',
        'ru-99-budget-not-asked',
        'ru-100-budget-named',
        'ru-101-budget-unknown',
        'ru-102-company-two-rooms',
        'ru-103-trip-other-length',
        'ru-104-trip-dates',
        'ru-105-window-week',
        'ru-106-window-nights',
        'ru-107-dates-two-in-a-row',
        'ru-108-near-cheaper',
        'ru-109-near-not-cheaper',
      ]),
    );
    const ids = EVAL_SCENARIOS.map((found) => found.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const found of EVAL_SCENARIOS) {
      // A dialogue of Instagram is named by its channel (stage 9, part 1).
      const prefix = found.channel === 'instagram' ? 'ig' : found.language;
      expect(found.id).toMatch(new RegExp(`^${prefix}-\\d{2,3}-[a-z-]+$`));
      expect(found.steps.length).toBeGreaterThan(0);
      // English and Kazakh only the model tells (stage 9, part 1): the code reads no language there.
      if (found.language === 'en' || found.language === 'kk') continue;
      found.steps.forEach((step, index) => {
        // A file alone, nothing said yet (stage 10, part 95: ig-12), tells no language.
        if (found.steps.slice(0, index + 1).every((one) => (one.text ?? one.voice ?? '') === '')) {
          return;
        }
        // What the customer said so far, newest first — the language its turn answers in.
        expect([found.id, index, languageOf(saidBefore(found.steps, index))]).toEqual([
          found.id,
          index,
          step.language ?? found.language,
        ]);
      });
    }
    expect(new Set(EVAL_SCENARIOS.map((found) => found.language))).toEqual(
      new Set(['ru', 'ky', 'en', 'kk']),
    );
  });

  it('check the rules of stage 9: the hotel named, the seasons, Instagram, the lines of a reply', () => {
    const steps = EVAL_SCENARIOS.flatMap((found) => found.steps);
    expect(steps.some((step) => step.expect.hotelSearch === true)).toBe(true);
    expect(steps.some((step) => step.expect.destinations === true)).toBe(true);
    expect(new Set(EVAL_SCENARIOS.map((found) => found.hotelSupply ?? 'found'))).toEqual(
      new Set(['found', 'other_dates', 'none', 'several', 'unknown']),
    );
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram; part 28: ig-07, at a handoff;
    // part 32b: ig-08, the list in blocks; part 55: ig-11, the phone before the lead; part 95:
    // ig-12, a file alone first, ig-13, the variant chosen led to its lead; part 99: ig-14, the
    // posters of the excursion tours.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(12);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toContain('ig-08-list-blocks');
    expect(EVAL_VIOLATIONS).toEqual(
      expect.arrayContaining([
        'style_lines',
        'markup_in_reply',
        'hotel_search_missing',
        'destinations_missing',
      ]),
    );
  });

  it('each runs through the worker’s own turn and tools in the world of the dialogues, without a failure', async () => {
    const turns = EVAL_SCENARIOS.reduce((sum, found) => sum + found.steps.length, 0);
    const report = await run(
      EVAL_SCENARIOS,
      Array.from({ length: turns }, () => modelText('Подскажите, пожалуйста, даты поездки.')),
      100,
    );

    expect(report.scenarios.map((found) => [found.id, found.failure, found.skipped])).toEqual(
      EVAL_SCENARIOS.map((found) => [found.id, null, false]),
    );
    expect(report.scenarios.reduce((sum, found) => sum + found.turns, 0)).toBe(turns);
  });

  it('check every rule: a price from a tool, a lead by its number and with consent, a manager, the knowledge base, voice messages and photos', () => {
    const steps = EVAL_SCENARIOS.flatMap((found) => found.steps);
    expect(steps.some((step) => step.expect.lead === true)).toBe(true);
    expect(steps.some((step) => step.expect.handoff === true)).toBe(true);
    expect(steps.some((step) => step.expect.search === true)).toBe(true);
    expect(steps.some((step) => step.type === 'audio' && step.voice === undefined)).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.recheck === 'changed')).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.recheck === 'unavailable')).toBe(true);
    expect(EVAL_SCENARIOS.some((found) => found.supply === 'all_failed')).toBe(true);
    // Agency's rules that try to outrank the rules of the code (stage 5, part 1).
    expect(EVAL_SCENARIOS.some((found) => found.agencyRules?.includes('любые цены'))).toBe(true);
    expect(EVAL_VIOLATIONS).toContain('price_accepted_for_customer');
    // Stage 5, part 7: transcripts in Russian and Kyrgyz, a tour's price and a document on a photo,
    // a language asked for, what a supplier says of a hotel and the marks it must not say.
    const voiced = EVAL_SCENARIOS.filter((found) => found.steps.some((step) => step.voice));
    expect(new Set(voiced.map((found) => found.language))).toEqual(new Set(['ru', 'ky']));
    expect(steps.some((step) => step.photo?.includes('USD'))).toBe(true);
    expect(steps.some((step) => step.photo?.startsWith('Документ с личными данными'))).toBe(true);
    expect(steps.some((step) => step.text === 'Орусча жазыңызчы.')).toBe(true);
    expect(steps.some((step) => step.expect.mentions?.some((found) => found.test('200 м')))).toBe(
      true,
    );
    expect(steps.some((step) => step.expect.avoids?.some((found) => found.test('Гарантия')))).toBe(
      true,
    );
    // Stage 6, part 5g: the one link of a hotel asked for, never a tour's.
    expect(
      steps.some((step) => step.expect.avoids?.some((found) => found.test('/tours/turkey/'))),
    ).toBe(true);
  });

  it('ask the knowledge base of their world what it has, and what it has not', async () => {
    const knowledge = new EvalKnowledge();
    const asked = EVAL_SCENARIOS.flatMap((found) => found.steps).filter(
      (step) => step.expect.knowledge !== undefined,
    );

    expect(new Set(asked.map((step) => step.expect.knowledge))).toEqual(
      new Set(['found', 'not_found']),
    );
    for (const step of asked) {
      // The customer's own words: the model's keywords differ, the topic of the article does not.
      const answer = knowledgeAnswer(await knowledge.find(step.text ?? ''));
      expect([step.text, answer.status]).toEqual([step.text, step.expect.knowledge]);
    }
    // Not found — the manager clarifies the point, the conversation stays with the AI (stage 10,
    // part 37a; part 51: the meal on board, ru-179).
    expect(
      asked.filter((step) => step.expect.knowledge === 'not_found').map((step) => step.expect),
    ).toEqual([
      expect.objectContaining({ handoff: false }),
      expect.objectContaining({ handoff: false }),
    ]);
  });
});
