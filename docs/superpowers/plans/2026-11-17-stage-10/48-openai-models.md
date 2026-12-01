# Этап 10, часть 48 — свежие модели OpenAI (gpt-6.2-sol, gpt-6.1-terra, gpt-6.2-astra), цена длинного запроса, модель и усилие `ai-eval` из настроек

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Список моделей и подсказка — простая часть, но п. 5 меняет учёт денег (цена длинного запроса): одна итоговая проверка (opus). Миграции нет. Полный `pnpm check` и `pnpm build` — один раз в конце части (последняя задача).

**Источник.** `.claude/tasks/task-3.md`, «Задача 1» (владелец 2026-12-01: «надо добавить свежие новые модели, особенно 6.2-sol»), пп. 1–7, 9, 10. Пп. 8 (сравнение прогоном проверочных диалогов) и 11 (проверка на сервере), смена настроек сервера — координатор, не эта часть. От координатора: ключу сервера (`GET /v1/models`, 2026-12-01) доступны `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-luna`; `ai-eval` без `--model`/`--effort` должен брать модель и усилие из настроек сервера.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-48` от `main` (`d311f97c`; новые и заменяемые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что прочитано у OpenAI (2026-12-01, автор части сам)

Цены — доллары за миллион токенов, обычный тариф (Standard), запись в кэш — 30 минут (её и считает код).

| Модель | Вход | Из кэша | Запись в кэш | Выход | Длинный запрос (> 272 тыс. входа): вход / из кэша / запись / выход | Усилия | Окно / выход |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `gpt-6-luna` | 0,10 | 0,01 | 0,125 | 0,50 | 0,20 / 0,02 / 0,25 / 0,75 | `none`–`max`, по умолчанию `medium` | 1 050 000 / 128 000 |
| `gpt-6.1-terra` | 1,00 | 0,05 | 1,25 | 5,00 | 2,00 / 0,10 / 2,50 / 7,50 | `none`–`max`, по умолчанию `medium` | 1 050 000 / 128 000 |
| `gpt-6.1-sol` | 2,00 | 0,10 | 2,50 | 10,00 | 4,00 / 0,20 / 5,00 / 15,00 | `low`–`max`, по умолчанию `medium` | 1 050 000 / 128 000 |
| `gpt-6.2-sol` | 2,00 | 0,10 | 2,50 | 10,00 | 4,00 / 0,20 / 5,00 / 15,00 | `low`–`max`; умолчание на странице не названо | 1 050 000 / 128 000 (вход до 922 000) |
| `gpt-6.2-astra` | 8,00 | 0,40 | 10,00 | 40,00 | 16,00 / 0,80 / 20,00 / 60,00 | `low`–`max`; умолчание на странице не названо | 1 050 000 / 128 000 (вход до 922 000) |

- `developers.openai.com/api/docs/pricing` — обе таблицы (короткий запрос ≤ 272K и длинный > 272K) для всех пяти моделей; совпадают с таблицей задачи. Длинный запрос там — отдельные цены, без правила словами: они и есть «вход и кэш ×2, выход ×1,5», запись в кэш — тоже ×2.
- Страницы моделей `/api/docs/models/gpt-6-luna`, `/gpt-6.1-terra`, `/gpt-6.1-sol` — «Prompts with more than 272K input tokens are priced at 2x input and cache rates and 1.5x output for the full request», `reasoning.effort` со списком и `medium (default)`. `/gpt-6.2-sol`, `/gpt-6.2-astra` — то же правило другими словами («input and cache rates double and output costs 1.5 times the short-context rate for the full request»), «The API rejects requests that set reasoning effort to `none`», датированных версий нет (только id).
- `/api/docs/models` — у `gpt-6.2-sol` и `gpt-6.2-astra` усилия `low medium high xhigh max`, у `gpt-6.1-terra` и `gpt-6-luna` — с `none`. `gpt-6.1-luna`, `gpt-6.2-luna`, `gpt-6.2-terra` нет.
- `/api/docs/guides/reasoning` — умолчания `gpt-6.2-sol` и `gpt-6.2-astra` не названы («GPT-6.1 Sol, GPT-6 Sol, and GPT-6 Luna also default to `medium`»). Справочник Responses API (`/api/reference/resources/responses/methods/create`, `reasoning.effort`) — единственное умолчание схемы `"medium"`: оно и взято (п. 6), с пометкой в комментарии, что это не со страницы модели.
- `/api/docs/deprecations` автором не читалась (снятие моделей в эту часть не входит).

## Что выяснено (код `main` `d311f97c`)

1. `AI_MODELS` (`packages/contracts/src/ai-models.ts`) — две модели; `doubled` удваивает для длинного запроса все цены, выход тоже: выход длинного запроса считался дороже, чем берёт OpenAI (Luna 1,00 вместо 0,75, Sol 20 вместо 15). Стоимость пишется в `ai_runs.cost_usd` один раз, при запуске (`ai-run-log.ts`, `aiCostUsd`); `ai-usage.ts` читает записанные суммы и не пересчитывает — исправление меняет только новые запуски, записанное не трогается (п. 5).
2. `ai.model` — `choiceSetting('ai', AI_MODEL_IDS, DEFAULT_AI_MODEL)`: новые модели сами становятся выбором настройки и `--model` команды `ai-eval` (`eval-args.ts` сверяет с `AI_MODEL_IDS`). Раздел «AI» показывает `GET /api/models` (`models.controller.ts`, весь `AI_MODELS`) — кода раздела менять не нужно.
3. **`ai-eval` уже берёт модель и усилие из настроек**, когда `--model`/`--effort` не даны (`ai-eval.ts`: `parsed.args.model ?? settings.get('ai.model')`, так же `ai.effort`; прогон из админки, `eval-run-runner.ts`, — тоже из настроек). Своих значений у команды нет: «`gpt-6-luna` и `high`» без флагов — это и есть настройки сервера (`ai.model = gpt-6-luna`, `ai.effort = high`, задача, «Как сейчас»). Неточность одна: модель настройки, которой нет в коде, заменялась на `gpt-6-luna`, а в отчёт шёл прежний id. Решение — ниже, п. 4.
4. Описание фото (`DESCRIBE_MODEL`) и поиск ссылки Booking (`BOOKING_SEARCH_MODEL`) — `gpt-6-luna`, остаются (п. 9, кода не трогаю).
5. `gpt-4o-mini-transcribe` встречается только в `apps/api/test/system-readings.int-spec.ts:155` — как значение строки `media_runs` в тесте (сбой расшифровки для показа на странице системы), не как вызов. Распознавание кода — `SPEECH_MODELS` (`gpt-transcribe`), `whisper-1` — только в `media.spec.ts` как модель, которой нет. Не трогаю.

## Решения автора

1. **Пять моделей**, по цене от дешёвой: `gpt-6-luna` (по умолчанию, первой), `gpt-6.1-terra`, `gpt-6.1-sol` (остаётся: на неё записаны запуски `ai_runs`), `gpt-6.2-sol`, `gpt-6.2-astra`. Цены, окно, выход и усилия — со страниц (таблица выше), дата проверки 2026-12-01 в комментарии. `defaultEffort` `gpt-6.2-sol` и `gpt-6.2-astra` — `medium` по справочнику Responses API (не со страницы модели — так и написано). Модель по умолчанию — `gpt-6-luna`, не меняется.
2. **Цена длинного запроса** — `longContext`: вход, чтение и запись кэша ×2, выход ×1,5; тест сверяет цены каждой модели с таблицей длинного запроса `/pricing` числами, а не правилом.
3. **Подсказка `ai.model`** — по строке на модель: для чего и во сколько раз дороже Luna (Terra ×10, обе Sol ×20, Astra ×80 — «только для разового сравнения, боту не включать»). Чтобы строки были строками, подсказка настройки в таблице и в окне изменения показывается с `white-space: pre-line` (других подсказок с переводом строки нет — ничего больше не меняется). Вступление таблицы «Модели» — одной фразой о цене длинного запроса.
4. **`ai-eval`**: выбор модели и усилия — функция `evalModelAndEffort` (`eval-args.ts`) с тестом: без флагов — `ai.model` и `ai.effort` настроек, флаг — сильнее настройки, усилие — то, что модель примет (`effortFor`), id в отчёте — модели, которая на деле спрашивается. Первая строка stderr — `model=… (settings|asked) effort=… (settings|asked)`, чтобы по выводу было видно, на чём шёл прогон. Сценарии и проверки eval не трогаются (часть 47).

## Global Constraints

1. После каждой задачи — `tsc --noEmit` затронутых пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ; перед vitest — `ps -Ao command | grep "node .*vitest" | grep -v grep` пусто). Полный `pnpm check` и `pnpm build` — один раз в последней задаче.
2. Сервер, живая модель и настройки сервера не используются.
3. Файлы части 47 (инструменты бота, список клиенту, `system.sales`, сценарии eval) не трогаются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/48-openai-models.md`, рабочая папка — корень ветки.

---

### Task 1: Пять моделей и цена длинного запроса (`packages/contracts/src/ai-models.ts`)

**Files:** заменить `packages/contracts/src/ai-models.ts`, `packages/contracts/src/ai-models.spec.ts`; правки `packages/contracts/src/settings.spec.ts`, `apps/api/test/models-api.int-spec.ts`.

- [ ] **Step 1: Тесты**

Замените содержимое `packages/contracts/src/ai-models.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  AI_MODELS,
  type AiModel,
  aiCostUsd,
  aiModel,
  AiModelListResponseSchema,
  DEFAULT_AI_MODEL,
  effortFor,
} from './ai-models.js';

const model = (id: string): AiModel => {
  const found = aiModel(id);
  if (found === undefined) throw new Error(`no model ${id}`);
  return found;
};
const luna = model('gpt-6-luna');
const sol = model('gpt-6.1-sol');
const sol62 = model('gpt-6.2-sol');

describe('the models of the AI', () => {
  it('has the default model first, then the others from the cheapest (stage 10, part 48)', () => {
    expect(AI_MODEL_IDS).toEqual([
      'gpt-6-luna',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6.2-sol',
      'gpt-6.2-astra',
    ]);
    expect(DEFAULT_AI_MODEL).toBe('gpt-6-luna');
    expect(aiModel('claude-haiku-4-5')).toBeUndefined();
    expect(aiModel('gpt-6.2-luna')).toBeUndefined();
  });

  it('pins the prices of OpenAI per million tokens, short and long, as /pricing lists them', () => {
    // From developers.openai.com/api/docs/pricing (2026-12-01), the Standard tier, the cache
    // written for 30 minutes; a request of more than 272 000 tokens of input — the table of long
    // context. Changing one is a decision.
    expect(
      Object.fromEntries(AI_MODELS.map((each) => [each.id, [each.prices, each.longContextPrices]])),
    ).toEqual({
      'gpt-6-luna': [
        { input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
        { input: 0.2, cachedInput: 0.02, cacheWrite: 0.25, output: 0.75 },
      ],
      'gpt-6.1-terra': [
        { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 },
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 7.5 },
      ],
      'gpt-6.1-sol': [
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
        { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      ],
      'gpt-6.2-sol': [
        { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
        { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      ],
      'gpt-6.2-astra': [
        { input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40 },
        { input: 16, cachedInput: 0.8, cacheWrite: 20, output: 60 },
      ],
    });
  });

  it('prices a long request at twice the input and the cache and 1.5 times the output', () => {
    // The rule of the page of every model (2026-12-01): «2x input and cache rates and 1.5x output
    // for the full request».
    for (const each of AI_MODELS) {
      expect(each.longContextTokens).toBe(272_000);
      expect(each.longContextPrices).toEqual({
        input: each.prices.input * 2,
        cachedInput: each.prices.cachedInput * 2,
        cacheWrite: each.prices.cacheWrite * 2,
        output: each.prices.output * 1.5,
      });
    }
  });

  it('knows the window, the output and the efforts of reasoning each model takes', () => {
    expect(
      Object.fromEntries(AI_MODELS.map((each) => [each.id, [each.efforts, each.defaultEffort]])),
    ).toEqual({
      'gpt-6-luna': [AI_EFFORTS, 'medium'],
      'gpt-6.1-terra': [AI_EFFORTS, 'medium'],
      'gpt-6.1-sol': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
      'gpt-6.2-sol': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
      'gpt-6.2-astra': [['low', 'medium', 'high', 'xhigh', 'max'], 'medium'],
    });
    for (const each of AI_MODELS) {
      expect(each.efforts).toContain(each.defaultEffort);
      expect(each.contextWindow).toBe(1_050_000);
      expect(each.maxOutputTokens).toBe(128_000);
    }
  });

  it('asks a model for the effort set, or the nearest larger one it takes', () => {
    expect(effortFor(luna, 'none')).toBe('none');
    expect(effortFor(luna, 'low')).toBe('low');
    expect(effortFor(model('gpt-6.1-terra'), 'none')).toBe('none');
    // The models without `none`: the API refuses it, `low` is asked instead.
    for (const id of ['gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra']) {
      expect(effortFor(model(id), 'none')).toBe('low');
      expect(effortFor(model(id), 'high')).toBe('high');
      expect(effortFor(model(id), 'max')).toBe('max');
    }
  });

  it('counts what a response cost: the cache read and written at their prices', () => {
    // A turn without a search (stage 4 plan, section 8): 4 500 tokens read from the cache, 1 500
    // written to it, 600 out.
    const usage = {
      inputTokens: 6000,
      cacheReadTokens: 4500,
      cacheWriteTokens: 1500,
      outputTokens: 600,
    };

    expect(aiCostUsd(luna, usage)).toBe(0.0005325);
    expect(aiCostUsd(sol, usage)).toBe(0.0102);
    expect(aiCostUsd(sol62, usage)).toBe(0.0102);
    expect(aiCostUsd(model('gpt-6.1-terra'), usage)).toBe(0.0051);
    expect(aiCostUsd(model('gpt-6.2-astra'), usage)).toBe(0.0408);
    expect(
      aiCostUsd(luna, {
        inputTokens: 1000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      }),
    ).toBe(0.0001);
  });

  it('charges the long-context price for all of a request past the threshold', () => {
    const usage = {
      inputTokens: 300_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 1000,
    };

    // 300 000 × 0.20 + 1 000 × 0.75 (not 1.00: the output is 1.5 times, stage 10, part 48).
    expect(aiCostUsd(luna, usage)).toBe(0.06075);
    expect(aiCostUsd(luna, { ...usage, inputTokens: 272_000 })).toBe(0.0277);
    // 300 000 × 4 + 1 000 × 15.
    expect(aiCostUsd(sol62, usage)).toBe(1.215);
    // The cache of a long request at its long prices: 50 000 plain × 4, 300 000 read × 0.20,
    // 50 000 written × 5, 2 000 out × 15.
    expect(
      aiCostUsd(sol62, {
        inputTokens: 400_000,
        cacheReadTokens: 300_000,
        cacheWriteTokens: 50_000,
        outputTokens: 2000,
      }),
    ).toBe(0.54);
  });

  it('keeps eight decimals of a dollar', () => {
    expect(
      aiCostUsd(luna, { inputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 0, outputTokens: 0 }),
    ).toBe(0.00000001);
  });

  it('describes every model in the form the «AI» section reads', () => {
    expect(
      AiModelListResponseSchema.parse({ models: AI_MODELS, defaultModel: DEFAULT_AI_MODEL }).models,
    ).toHaveLength(5);
  });
});
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'ai.model': { kind: 'choice', options: ['gpt-6-luna', 'gpt-6.1-sol'] },
```

Стало:

```ts
      'ai.model': {
        kind: 'choice',
        options: ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra'],
      },
```

#### Правка `apps/api/test/models-api.int-spec.ts`

Было:

```ts
    expect(body.models[1]!.efforts).not.toContain('none');
```

Стало:

```ts
    // gpt-6.1-terra takes `none`; the Sols and Astra do not (stage 10, part 48).
    expect(body.models.map((model) => model.efforts.includes('none'))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(body.models.find((model) => model.id === 'gpt-6.2-sol')).toMatchObject({
      prices: { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 },
      longContextPrices: { input: 4, cachedInput: 0.2, cacheWrite: 5, output: 15 },
      defaultEffort: 'medium',
    });
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/ai-models.spec.ts packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL|✗|×" | head -20
```

Expected: падают `ai-models.spec.ts` (список, цены, длинный запрос, усилия, стоимость, длина схемы) и `settings.spec.ts` (выбор `ai.model`).

- [ ] **Step 3: Код**

Замените содержимое `packages/contracts/src/ai-models.ts`:

```ts
import * as z from 'zod';

/*
 * The models the AI may use (stage 4: OpenAI, the owner's decision of 2026-10-12), with their
 * prices and what a request to each may ask. The list is code, not a setting: a new model is a
 * release, after its prices and its features are read from OpenAI's own pages
 * (developers.openai.com/api/docs/pricing, /api/docs/models and /api/docs/models/<id>; the five
 * models below checked 2026-12-01, stage 10, part 48). The setting `ai.model` picks one of these;
 * `GET /api/models` shows them in the «AI» section.
 */

/** The values of `reasoning.effort` of the Responses API, from the least to the most. */
export const AI_EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type AiEffort = (typeof AI_EFFORTS)[number];

/** US dollars per million tokens. */
export interface AiModelPrices {
  /** Input that is neither read from the cache nor written to it. */
  readonly input: number;
  /** Input read from the cache of the prompt. */
  readonly cachedInput: number;
  /** Input written to the cache of the prompt (kept 30 minutes). */
  readonly cacheWrite: number;
  /** Output, the reasoning's included. */
  readonly output: number;
}

export interface AiModel {
  /** The model's id in a request. */
  readonly id: string;
  /** Its name in the admin panel. */
  readonly name: string;
  /** What a request of up to `longContextTokens` of input costs. */
  readonly prices: AiModelPrices;
  /** A request with more input than this costs `longContextPrices`, all of it. */
  readonly longContextTokens: number;
  readonly longContextPrices: AiModelPrices;
  /** The values of `reasoning.effort` it takes, and the one it uses when none is given. */
  readonly efforts: readonly AiEffort[];
  readonly defaultEffort: AiEffort;
  /** Tokens of input and output together one request may have. */
  readonly contextWindow: number;
  /** The most output one request may give, the reasoning's included. */
  readonly maxOutputTokens: number;
}

/**
 * What OpenAI charges for a request of more input than the threshold, for all of it: the input and
 * the cache, read and written, twice; the output one and a half times. The rule of the page of
 * every model below and the table of long context of /pricing (checked 2026-12-01). Until stage
 * 10, part 48 the output was doubled too; the costs `ai_runs` keep were counted when each run was
 * made and stay as they were.
 */
const longContext = (prices: AiModelPrices): AiModelPrices => ({
  input: prices.input * 2,
  cachedInput: prices.cachedInput * 2,
  cacheWrite: prices.cacheWrite * 2,
  output: prices.output * 1.5,
});

/** Every value of `reasoning.effort`; the models of the Sol and Astra lines have no `none`. */
const ALL_EFFORTS = AI_EFFORTS;
const NO_NONE = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

const LUNA_PRICES: AiModelPrices = {
  input: 0.1,
  cachedInput: 0.01,
  // 1.25 times the input, the rule of the guide to prompt caching for GPT-5.6 and later; on the
  // model's page and in /pricing since (checked 2026-12-01).
  cacheWrite: 0.125,
  output: 0.5,
};
const TERRA_PRICES: AiModelPrices = { input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5 };
/** gpt-6.1-sol and gpt-6.2-sol cost the same. */
const SOL_PRICES: AiModelPrices = { input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10 };
const ASTRA_PRICES: AiModelPrices = { input: 8, cachedInput: 0.4, cacheWrite: 10, output: 40 };

/**
 * Every model the AI may use, the default first, then from the cheapest (stage 10, part 48; the
 * prices, the window and the efforts from OpenAI's pages, checked 2026-12-01):
 * - `gpt-6-luna` — the cheapest, for frequent narrow tasks: the default (the owner's decision);
 * - `gpt-6.1-terra` — the middle step, 10 times Luna;
 * - `gpt-6.1-sol` — 20 times Luna; kept, the runs of `ai_runs` name it;
 * - `gpt-6.2-sol` — the newer Sol at the same price;
 * - `gpt-6.2-astra` — the strongest, 80 times Luna: to compare once on the test conversations, not
 *   for the bot.
 * Which one the bot runs on is the owner's decision after a comparison on the test conversations.
 */
export const AI_MODELS = [
  {
    id: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    prices: LUNA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(LUNA_PRICES),
    efforts: ALL_EFFORTS,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.1-terra',
    name: 'GPT-6.1 Terra',
    prices: TERRA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(TERRA_PRICES),
    efforts: ALL_EFFORTS,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.1-sol',
    name: 'GPT-6.1 Sol',
    prices: SOL_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(SOL_PRICES),
    // No `none`: this model always reasons.
    efforts: NO_NONE,
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.2-sol',
    name: 'GPT-6.2 Sol',
    prices: SOL_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(SOL_PRICES),
    // The API refuses `none` (the model's page).
    efforts: NO_NONE,
    // Not on the model's page nor in the guide to reasoning: the default of `reasoning.effort` in
    // the reference of the Responses API, `"medium"` (checked 2026-12-01).
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
  {
    id: 'gpt-6.2-astra',
    name: 'GPT-6.2 Astra',
    prices: ASTRA_PRICES,
    longContextTokens: 272_000,
    longContextPrices: longContext(ASTRA_PRICES),
    // The API refuses `none` (the model's page).
    efforts: NO_NONE,
    // As gpt-6.2-sol's: the reference of the Responses API, not the model's page.
    defaultEffort: 'medium',
    contextWindow: 1_050_000,
    maxOutputTokens: 128_000,
  },
] as const satisfies readonly AiModel[];

export type AiModelId = (typeof AI_MODELS)[number]['id'];
/** The ids of AI_MODELS, in its order: the choices of the setting `ai.model`. */
export const AI_MODEL_IDS = AI_MODELS.map((model) => model.id) as [AiModelId, ...AiModelId[]];
export const DEFAULT_AI_MODEL: AiModelId = 'gpt-6-luna';

/** The model of an id; undefined for one the code does not have. */
export function aiModel(id: string): AiModel | undefined {
  return AI_MODELS.find((model) => model.id === id);
}

/**
 * The effort a request to `model` asks for when the setting says `effort`: the same, when the model
 * takes it; otherwise the nearest larger one it takes (the Sols and Astra have no `none`: `low`);
 * its own default when it takes none of them.
 */
export function effortFor(model: AiModel, effort: AiEffort): AiEffort {
  const from = AI_EFFORTS.indexOf(effort);
  return (
    AI_EFFORTS.slice(from).find((candidate) => model.efforts.includes(candidate)) ??
    model.defaultEffort
  );
}

/** The tokens of one response, as its `usage` counts them. */
export interface AiUsage {
  /** All the input: what was read from the cache and written to it included. */
  inputTokens: number;
  /** Of the input, read from the cache (`input_tokens_details.cached_tokens`). */
  cacheReadTokens: number;
  /** Of the input, written to the cache (`input_tokens_details.cache_write_tokens`). */
  cacheWriteTokens: number;
  /** All the output, the reasoning included. */
  outputTokens: number;
}

/** Dollars are kept to this many decimals (`ai_runs.cost_usd`). */
export const AI_COST_FRACTION_DIGITS = 8;

/**
 * What one response cost, in US dollars, rounded to AI_COST_FRACTION_DIGITS decimals. Counted per
 * response, not per run: the long-context price applies to a request of more input than the
 * model's threshold, and to all of that request.
 */
export function aiCostUsd(model: AiModel, usage: AiUsage): number {
  const prices =
    usage.inputTokens > model.longContextTokens ? model.longContextPrices : model.prices;
  const plainInput = Math.max(
    0,
    usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens,
  );
  const cost =
    (plainInput * prices.input +
      usage.cacheReadTokens * prices.cachedInput +
      usage.cacheWriteTokens * prices.cacheWrite +
      usage.outputTokens * prices.output) /
    1_000_000;
  const scale = 10 ** AI_COST_FRACTION_DIGITS;
  return Math.round(cost * scale) / scale;
}

const AiModelPricesSchema = z.object({
  input: z.number(),
  cachedInput: z.number(),
  cacheWrite: z.number(),
  output: z.number(),
});

/** A model as the «AI» section shows it. */
export const AiModelViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  prices: AiModelPricesSchema,
  longContextTokens: z.int(),
  longContextPrices: AiModelPricesSchema,
  efforts: z.array(z.enum(AI_EFFORTS)),
  defaultEffort: z.enum(AI_EFFORTS),
  contextWindow: z.int(),
  maxOutputTokens: z.int(),
});
export type AiModelView = z.infer<typeof AiModelViewSchema>;

/** Response of `GET /api/models`: every model of AI_MODELS, in its order, and the default one. */
export const AiModelListResponseSchema = z.object({
  models: z.array(AiModelViewSchema),
  defaultModel: z.string(),
});
export type AiModelListResponse = z.infer<typeof AiModelListResponseSchema>;
```

Применение: `node $T/apply-step.mjs $P 1 3 .`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run packages/contracts/src/ai-models.spec.ts packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
pnpm exec vitest run apps/api/test/models-api.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
pnpm exec eslint packages/contracts/src/ai-models.ts packages/contracts/src/ai-models.spec.ts packages/contracts/src/settings.spec.ts apps/api/test/models-api.int-spec.ts && echo eslint-ok
pnpm exec prettier --check packages/contracts/src/ai-models.ts packages/contracts/src/ai-models.spec.ts packages/contracts/src/settings.spec.ts apps/api/test/models-api.int-spec.ts
git add packages/contracts/src/ai-models.ts packages/contracts/src/ai-models.spec.ts packages/contracts/src/settings.spec.ts apps/api/test/models-api.int-spec.ts
git commit -m "feat(ai): gpt-6.1-terra, gpt-6.2-sol and gpt-6.2-astra in the models of the code; a long request costs twice the input and the cache and 1.5 times the output

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; «All matched files use Prettier code style!».

---

### Task 2: `ai-eval` — модель и усилие настроек без `--model`/`--effort`

**Files:** правки `apps/api/src/ai/eval/eval-args.ts`, `apps/api/src/ai/eval/eval-args.spec.ts`, `apps/api/src/ai-eval.ts`.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/eval/eval-args.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
import { EVAL_DEFAULT_BUDGET_USD } from './ai-eval.js';
import { parseEvalArgs } from './eval-args.js';
```

Стало:

```ts
import {
  AI_MODEL_IDS,
  type AiEffort,
  type AiModelId,
  type SettingKey,
  type SettingValue,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SettingsService } from '../../settings/settings.service.js';
import { EVAL_DEFAULT_BUDGET_USD } from './ai-eval.js';
import { evalModelAndEffort, parseEvalArgs } from './eval-args.js';

/** Settings of `ai.model` and `ai.effort` only, as the server keeps them. */
const settingsOf = (model: AiModelId, effort: AiEffort): Pick<SettingsService, 'get'> => ({
  get: <K extends SettingKey>(key: K): Promise<SettingValue<K>> =>
    Promise.resolve((key === 'ai.model' ? model : effort) as SettingValue<K>),
});
```

#### Правка `apps/api/src/ai/eval/eval-args.spec.ts`

Было:

```ts
  it('asks for the texts of the turns with a violation, or of every turn (stage 9, part 6b)', () => {
```

Стало:

```ts
  it('takes every model of the code, the new ones too (stage 10, part 48)', () => {
    for (const model of AI_MODEL_IDS) {
      expect(parseEvalArgs(['--model', model])).toMatchObject({ ok: true, args: { model } });
    }
    expect(AI_MODEL_IDS).toContain('gpt-6.2-sol');
  });

  it('runs on the settings’ model and effort when none is asked (stage 10, part 48)', async () => {
    const server = settingsOf('gpt-6.2-sol', 'high');

    expect(await evalModelAndEffort({ model: undefined, effort: undefined }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'high',
    });
    // A flag is above the setting, each on its own.
    expect(await evalModelAndEffort({ model: 'gpt-6.1-terra', effort: undefined }, server)).toEqual(
      { modelId: 'gpt-6.1-terra', effort: 'high' },
    );
    expect(await evalModelAndEffort({ model: undefined, effort: 'medium' }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'medium',
    });
    // The effort a request asks: a Sol has no `none`, Luna has.
    expect(await evalModelAndEffort({ model: undefined, effort: 'none' }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'low',
    });
    expect(
      await evalModelAndEffort(
        { model: undefined, effort: undefined },
        settingsOf('gpt-6-luna', 'none'),
      ),
    ).toEqual({ modelId: 'gpt-6-luna', effort: 'none' });
  });

  it('names the model it asks: one the code no longer has is the default (stage 10, part 48)', async () => {
    const gone = settingsOf('gpt-5-gone' as AiModelId, 'low');

    expect(await evalModelAndEffort({ model: undefined, effort: undefined }, gone)).toEqual({
      modelId: 'gpt-6-luna',
      effort: 'low',
    });
  });

  it('asks for the texts of the turns with a violation, or of every turn (stage 9, part 6b)', () => {
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/eval-args.spec.ts 2>&1 | grep -E "Tests |FAIL|×|Error" | head -10
```

Expected: падают два новых теста `evalModelAndEffort` (`evalModelAndEffort is not a function`); тест всех моделей проходит уже после задачи 1.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-args.ts`

Было:

```ts
import { AI_EFFORTS, AI_MODEL_IDS, type AiEffort, type AiModelId } from '@amin/contracts';
import { EVAL_DEFAULT_BUDGET_USD, EVAL_MAX_BUDGET_USD } from './ai-eval.js';
```

Стало:

```ts
import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  type AiEffort,
  aiModel,
  type AiModelId,
  DEFAULT_AI_MODEL,
  effortFor,
} from '@amin/contracts';
import type { SettingsService } from '../../settings/settings.service.js';
import { EVAL_DEFAULT_BUDGET_USD, EVAL_MAX_BUDGET_USD } from './ai-eval.js';
```

#### Правка `apps/api/src/ai/eval/eval-args.ts`

Было:

```ts
/** Reads the arguments of `ai-eval`: each flag with its value; `--scenario` may come again. */
```

Стало:

```ts
/**
 * The model and the effort of a run (stage 10, part 48): those of `--model` and `--effort`, each
 * on its own; without them the settings in force, `ai.model` and `ai.effort` — the bot's own, the
 * command has no model of its own. The effort is the one a request to the model asks (effortFor:
 * `none` to a model without it — `low`); a model of the settings the code no longer has — the
 * default one, and its id is the one named.
 */
export async function evalModelAndEffort(
  args: Pick<EvalArgs, 'model' | 'effort'>,
  settings: Pick<SettingsService, 'get'>,
): Promise<{ modelId: AiModelId; effort: AiEffort }> {
  const asked = args.model ?? (await settings.get('ai.model'));
  const model = aiModel(asked) ?? aiModel(DEFAULT_AI_MODEL)!;
  const effort = effortFor(model, args.effort ?? (await settings.get('ai.effort')));
  return { modelId: model.id as AiModelId, effort };
}

/** Reads the arguments of `ai-eval`: each flag with its value; `--scenario` may come again. */
```

#### Правка `apps/api/src/ai-eval.ts`

Было:

```ts
import { aiModel, DEFAULT_AI_MODEL, effortFor } from '@amin/contracts';
import { evalPassed, replyCallLine, runAiEval } from './ai/eval/ai-eval.js';
import { parseEvalArgs } from './ai/eval/eval-args.js';
```

Стало:

```ts
import { evalPassed, replyCallLine, runAiEval } from './ai/eval/ai-eval.js';
import { evalModelAndEffort, parseEvalArgs } from './ai/eval/eval-args.js';
```

#### Правка `apps/api/src/ai-eval.ts`

Было:

```ts
// [--replies [all]]`
// in the worker's container, the only one with OPENAI_API_KEY. It reads the active prompts and the
```

Стало:

```ts
// [--replies [all]]`
// (without --model or --effort — the settings' `ai.model` and `ai.effort`, the bot's own; the
// first line of stderr names both and where each came from: stage 10, part 48)
// in the worker's container, the only one with OPENAI_API_KEY. It reads the active prompts and the
```

#### Правка `apps/api/src/ai-eval.ts`

Было:

```ts
const modelId = parsed.args.model ?? (await settings.get('ai.model'));
const model = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
const effort = effortFor(model, parsed.args.effort ?? (await settings.get('ai.effort')));
const chosen = parsed.args.scenarios;
```

Стало:

```ts
const { modelId, effort } = await evalModelAndEffort(parsed.args, settings);
const from = (asked: unknown): string => (asked === undefined ? 'settings' : 'asked');
process.stderr.write(
  `model=${modelId} (${from(parsed.args.model)}) effort=${effort} (${from(parsed.args.effort)})\n`,
);
const chosen = parsed.args.scenarios;
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval/eval-args.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
pnpm exec eslint apps/api/src/ai/eval/eval-args.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai-eval.ts && echo eslint-ok
pnpm exec prettier --check apps/api/src/ai/eval/eval-args.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai-eval.ts
git add apps/api/src/ai/eval/eval-args.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai-eval.ts
git commit -m "feat(ai-eval): the model and the effort of the settings without --model and --effort, named on the first line; the model asked is the model named

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier чисто.

---

### Task 3: Админка — подсказка `ai.model` по строке на модель, пять моделей на странице «AI»; карта этапа; полный `pnpm check` и `pnpm build`

**Files:** правки `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/settings/settings-list.tsx`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/admin/src/pages/settings-ai.spec.tsx`, `apps/admin/src/pages/ai-page.spec.tsx`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`.

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/pages/settings-ai.spec.tsx`

Было:

```ts
    ).toEqual(['GPT-6 Luna (gpt-6-luna)', 'GPT-6.1 Sol (gpt-6.1-sol)']);
```

Стало:

```ts
    ).toEqual([
      'GPT-6 Luna (gpt-6-luna)',
      'GPT-6.1 Terra (gpt-6.1-terra)',
      'GPT-6.1 Sol (gpt-6.1-sol)',
      'GPT-6.2 Sol (gpt-6.2-sol)',
      'GPT-6.2 Astra (gpt-6.2-astra)',
    ]);
    // The hint names every model on a line of its own, how much dearer than Luna (part 48).
    const hint = within(model).getByText(/^Модель OpenAI для каждого запроса бота/);
    expect(hint).toHaveStyle({ whiteSpace: 'pre-line' });
    expect(hint.textContent.split('\n')).toEqual([
      expect.stringContaining('Модель OpenAI'),
      expect.stringMatching(/^gpt-6-luna — /),
      expect.stringMatching(/^gpt-6\.1-terra — .*в 10 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.1-sol — .*в 20 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.2-sol — .*в 20 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.2-astra — .*в 80 раз дороже Luna.*боту не включать/),
    ]);
```

#### Правка `apps/admin/src/pages/ai-page.spec.tsx`

Было:

```ts
    expect(within(luna).getByText('$0,125')).toBeInTheDocument();
```

Стало:

```ts
    expect(within(luna).getByText('$0,125')).toBeInTheDocument();
    // Five models of the code (stage 10, part 48): a header and a row each, prices and efforts.
    expect(within(models).getAllByRole('row')).toHaveLength(6);
    const terra = within(models).getByRole('row', { name: /GPT-6\.1 Terra/ });
    expect(within(terra).getByText('$1,25')).toBeInTheDocument();
    expect(within(terra).getByText('none, low, medium, high, xhigh, max')).toBeInTheDocument();
    const sol = within(models).getByRole('row', { name: /GPT-6\.2 Sol/ });
    expect(within(sol).getByText('$2,5')).toBeInTheDocument();
    expect(within(sol).getByText('low, medium, high, xhigh, max')).toBeInTheDocument();
    expect(within(sol).queryByText('Используется')).not.toBeInTheDocument();
    const astra = within(models).getByRole('row', { name: /GPT-6\.2 Astra/ });
    expect(within(astra).getByText('$8')).toBeInTheDocument();
    expect(within(astra).getByText('$40')).toBeInTheDocument();
    expect(screen.getByText(/Запрос длиннее 272 тыс\. токенов входа/)).toBeInTheDocument();
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/ai-page.spec.tsx 2>&1 | grep -E "Tests |FAIL|×" | head -10
```

Expected: падают `settings-ai.spec.tsx › picks the model…` (нет подсказки по строкам) и `ai-page.spec.tsx › shows the models…` (нет фразы о длинном запросе); список выбора и пять строк таблицы — уже после задачи 1.

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Модель OpenAI для каждого запроса. gpt-6-luna — основная и самая дешёвая; gpt-6.1-sol примерно в 20 раз дороже и нужна только для сравнения на тестовых диалогах.',
```

Стало:

```ts
          hint: 'Модель OpenAI для каждого запроса бота; цены — в таблице «Модели» ниже.\ngpt-6-luna — основная и самая дешёвая, для бота.\ngpt-6.1-terra — средняя ступень, в 10 раз дороже Luna.\ngpt-6.1-sol — в 20 раз дороже Luna, для сравнения на тестовых диалогах.\ngpt-6.2-sol — новая Sol по той же цене, в 20 раз дороже Luna.\ngpt-6.2-astra — самая сильная, в 80 раз дороже Luna: только для разового сравнения на тестовых диалогах, боту не включать.',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      'Модели, которые разрешены кодом, и их цены в долларах за 1 млн токенов. Новая модель добавляется обновлением. Модель и уровень рассуждения выбираются в настройках ниже.',
```

Стало:

```ts
      'Модели, которые разрешены кодом, и их цены в долларах за 1 млн токенов. Новая модель добавляется обновлением. Модель и уровень рассуждения выбираются в настройках выше. Запрос длиннее 272 тыс. токенов входа стоит дороже целиком: вход и кеш — вдвое, выход — в 1,5 раза.',
```

#### Правка `apps/admin/src/settings/settings-list.tsx`

Было:

```tsx
                  <Text size="xs" c="dimmed">
                    {settingHint(setting.key, t)}
                  </Text>
```

Стало:

```tsx
                  <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
                    {settingHint(setting.key, t)}
                  </Text>
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```tsx
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
```

Стало:

```tsx
          <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
            {settingHint(setting.key, t)}
          </Text>
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/ai-page.spec.tsx apps/admin/src/settings/setting-text.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Карта этапа, полный `pnpm check` и `pnpm build`, коммит**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
`stage-10-part-46` |

## Итоги частей
```

Стало:

```md
`stage-10-part-46` |
| 48 | `48-openai-models.md` | `.claude/tasks/task-3.md`, задача 1 (свежие модели OpenAI, 01.12.2026), пп. 1–7, 9, 10. `AI_MODELS`: `gpt-6-luna` (по умолчанию), `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6.2-sol`, `gpt-6.2-astra` — цены, окно и усилия со страниц OpenAI (2026-12-01); `defaultEffort` `gpt-6.2-sol`/`gpt-6.2-astra` — `medium` по справочнику Responses API. Длинный запрос (> 272 тыс. входа): вход и кэш ×2, выход ×1,5 (было ×2); суммы `ai_runs` не пересчитываются. Подсказка `ai.model` — по строке на модель с кратностью к Luna. `ai-eval` без `--model`/`--effort` — модель и усилие настроек (`evalModelAndEffort`), первая строка stderr их называет. Сравнение моделей (п. 8) и проверка сервера (п. 11) — координатор | `stage-10-part-48` |

## Итоги частей
```

Применение: `node $T/apply-edits.mjs $P 3 . 5`.

```bash
pnpm exec eslint apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-ai.ts apps/admin/src/settings/settings-list.tsx apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/ai-page.spec.tsx && echo eslint-ok
pnpm exec prettier --write docs/superpowers/plans/2026-11-17-stage-10/README.md docs/superpowers/plans/2026-11-17-stage-10/48-openai-models.md >/dev/null
pnpm exec prettier --check apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-ai.ts apps/admin/src/settings/settings-list.tsx apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/pages/ai-page.spec.tsx
pnpm check 2>&1 | tail -30
pnpm build 2>&1 | tail -5
git add apps/admin docs/superpowers/plans/2026-11-17-stage-10/README.md docs/superpowers/plans/2026-11-17-stage-10/48-openai-models.md
git commit -m "feat(admin): the hint of the model names the five models a line each, how much dearer than Luna; the price of a long request on the «AI» page; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; `pnpm check` — все тесты, кроме известного нестабильного `samo-prices.spec › a large answer` (если он упадёт); `pnpm build` — без ошибок.

---

## Выводы применения

План применён один раз к ветке `stage-10-part-48` от `main` `d311f97c`, коммит на задачу (задача 3 — вместе с картой этапа и этим планом). Правки, найденные при применении, внесены в текст плана и в код одинаково: prettier — `Object.fromEntries(…)` теста цен в одну строку; eslint — лишнее `!` у `hint.textContent` (`no-unnecessary-type-assertion`); ожидание шага 2 задачи 2 — падают два теста, не три.

- Задача 1. Тесты падают: `ai-models.spec.ts` — весь файл (`Error: no model gpt-6.2-sol` при загрузке), `settings.spec.ts` — 1 из 143 (выбор `ai.model`). После кода: `ai-models` 9, `ai-models` + `settings` 152, `models-api.int-spec` 3; типы contracts, api, admin — чисто.
- Задача 2. Падают 2 из 15 (`evalModelAndEffort is not a function`). После кода — 15; типы api — чисто.
- Задача 3. Падают 2 из 14 (`settings-ai.spec` — нет подсказки `/^Модель OpenAI для каждого запроса бота/`, `ai-page.spec` — нет фразы о длинном запросе). После кода: `settings-ai`, `ai-page`, `setting-text` — 113; типы admin — чисто.
- Итог: `pnpm check` — Test Files 624 passed, 1 failed (625); Tests 6362 passed, 1 failed (6363) — падает только известный нестабильный `samo-prices.spec › a large answer` (323 мс при пределе 250; отдельно — 68 из 68); типы, eslint и prettier — чисто. `pnpm build` — без ошибок (`check-no-eval: 50 chunks load without new Function()`).
