# Этап 10, часть 10. Проверка AI из админки — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть с миграцией и доступом — после автора одна итоговая проверка, opus, и одно исправление). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `88ec3be`. Рабочая ветка `stage-10-part-10` (рабочее дерево `.worktrees/s10p10`). Миграция `0057_eval_runs`.

**Goal:** задача владельца (`.claude/tasks/task.md`, «Обязательное условие: проверка из админки», подчасть «5a»): проверять поведение бота кнопкой из админки, без команды в контейнере. Страница «AI → Проверка» запускает набор `ai-eval` задачей worker, показывает прогресс, итог «чисто N из M», нарушения по кодам, стоимость и историю прогонов; кнопка «Проверить черновик» в окне правки промпта прогоняет набор на несохранённом тексте.

**Architecture:** таблица `ai_eval_runs` (миграция 0057) — по строке на прогон: кто, когда, состояние, выбранные сценарии, потолок, черновик промпта, модель и effort, прогресс и итог по сценариям (коды, числа, у шагов с нарушением — короткие тексты выдуманного диалога, до 600 знаков). Веб (`EvalRuns`, `EvalRunsController`, `/api/eval-runs`, только администратор) пишет строку и задачу `ai.eval-run` одной транзакцией под общей блокировкой: идущий прогон — отказ 409; при создании остаются 50 последних. Worker (`EvalRunRunner`) берёт строку (`queued` → `running`) и зовёт ту же `runAiEval`, что и команда `ai-eval` (мир `EvalWorld`, свой журнал проходов `EvalRunLog` — ничего не пишется в таблицы платформы, поставщики не спрашиваются, ничего не отправляется), пишет прогресс после каждого сценария и итог. Черновик — подмена текста одного ключа в действующих промптах (`withDraft`), версия не создаётся.

**Tech Stack:** NestJS, drizzle, pg-boss, zod (`packages/contracts`), React 19 + Mantine + TanStack Query, Vitest. Новых зависимостей нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs`, `step-script.mjs`), коммит на задачу; выводы ниже — из этого прогона.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Расход прогона | Как у команды: журнал проходов `EvalRunLog` в памяти, `ai_runs` не пишется — в дневной бюджет `ai.dailyBudgetUsd` и на страницу «Расход» прогон не попадает; потолок прогона подменяет `ai.dailyBudgetUsd` только внутри прогона (`runAiEval`) | Задание: «сохрани нынешнее поведение команды» |
| Потолок | По умолчанию 2 USD, от 0,01 до 10 (`EVAL_RUN_MAX_BUDGET_USD`); у команды предел остаётся 20 | Задание |
| Один прогон | Блокировка `pg_advisory_xact_lock(hashtext('amin.eval-run'))`, отказ при строке `queued`/`running` моложе 2 часов (`EVAL_RUN_WAIT_MS`) — 409 `EVAL_RUN_BUSY` | Как тестовый чат; строка, брошенная убитым worker, через 2 часа читается как `failed`/`timeout` и не держит |
| Очередь | `ai.eval-run`: без повторов, 2 часа на задачу, выполненная удаляется через сутки | Полный прогон дольше 5 минут по умолчанию |
| Остановка worker | `job.signal` передаётся в `runAiEval` (новое поле `signal`): перед каждым шагом `throwIfAborted`, строка — `failed`/`cancelled` | Выкладка не оставляет прогон `running` |
| Тексты | Только у шагов с нарушением: фраза клиента и ответ бота, до 600 знаков (`EVAL_RUN_TEXT_MAX`); список вариантов и аргументы инструментов не хранятся | Задание: «таблица не растёт»; диалоги выдуманы — данных клиентов нет |
| Хранение | 50 последних (`EVAL_RUNS_KEPT`): при создании нового удаляются все, кроме 49 новейших | Задание |
| Описание сценария | id, язык, канал, число шагов, первая фраза клиента (до 160 знаков) | Описаний у сценариев нет |
| Коды нарушений | Список `EVAL_VIOLATION_CODES` в контрактах, тест сверяет его с `EVAL_VIOLATIONS` проверок; русские названия — `ai.eval.codes` (тип `Record` — пропуск кода не соберётся) | Админка не видит код API |
| Черновик | Сделан: `prompt: {key, content}` при запуске, строка хранит текст черновика, в ответах API — только ключ (`draftKey`) | Укладывается простым способом: `ActivePrompts` — словарь |
| Меню | Пункт «Проверка» (`/ai/eval`) после «Тестовый чат» | Задание |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, все тесты админки одним прогоном, `pnpm build`.
2. Живая модель и сервер не используются; клиенты, поставщики, WhatsApp и Instagram не затрагиваются.

---
### Task 1: Контракты прогона

**Files:**
- Create: `packages/contracts/src/ai-eval-runs.ts`, `packages/contracts/src/ai-eval-runs.spec.ts`
- Modify: `packages/contracts/src/index.ts`

- [ ] **Step 1: Контракты и тест**

Создайте `packages/contracts/src/ai-eval-runs.ts`:

```ts
import * as z from 'zod';
import { PROMPT_CONTENT_MAX, PROMPT_KEYS } from './prompts.js';

/*
 * The check of the AI from the admin panel (stage 10, part 10): the test dialogues of `ai-eval`
 * run as a job of the worker, their outcome kept in `ai_eval_runs`. Administrators only.
 */

/** The way of a run: waits, runs, is over (`done`), failed, or stopped at its ceiling. */
export const EVAL_RUN_STATUSES = ['queued', 'running', 'done', 'failed', 'stopped'] as const;
export type EvalRunStatus = (typeof EVAL_RUN_STATUSES)[number];

/** The ceiling of a run's spending unless one is given, in dollars (the command's default). */
export const EVAL_RUN_DEFAULT_BUDGET_USD = 2;
/** The lowest ceiling a run from the panel may be given, in dollars. */
export const EVAL_RUN_MIN_BUDGET_USD = 0.0001;
/** The highest ceiling a run from the panel may be given, in dollars. */
export const EVAL_RUN_MAX_BUDGET_USD = 10;
/** The runs kept: the older ones go when a new one is made. */
export const EVAL_RUNS_KEPT = 50;
/** The panel asks for a run under way this often. */
export const EVAL_RUN_POLL_MS = 3_000;
/**
 * A run left `queued` or `running` longer — a worker stopped under it — reads as `failed` with
 * `timeout` and holds no new run back; its job expires then too (`ai.eval-run`).
 */
export const EVAL_RUN_WAIT_MS = 2 * 60 * 60_000;
/** The longest text of a customer's message or of a reply a run keeps of a step with a violation. */
export const EVAL_RUN_TEXT_MAX = 600;
/** The longest first message of a dialogue in the list of the dialogues. */
export const EVAL_SCENARIO_FIRST_MAX = 160;
/** The longest id of a dialogue. */
export const EVAL_SCENARIO_ID_MAX = 80;

/** The codes of the checks of a turn (EVAL_VIOLATIONS of the API; a test checks the two agree). */
export const EVAL_VIOLATION_CODES = [
  'price_not_from_tool',
  'offer_not_shown',
  'search_missing',
  'search_unexpected',
  'lead_missing',
  'lead_unexpected',
  'price_accepted_for_customer',
  'lead_unknown_offer',
  'handoff_missing',
  'handoff_unexpected',
  'variants_missing',
  'variants_unexpected',
  'list_missing',
  'list_numbers',
  'list_links',
  'link_in_reply',
  'knowledge_missing',
  'knowledge_miss',
  'fact_missing',
  'said_forbidden',
  'language',
  'reply_too_long',
  'hotel_info_missing',
  'room_photos_missing',
  'style_lines',
  'markup_in_reply',
  'hotel_search_missing',
  'destinations_missing',
  'new_year_missed',
  'departure_not_told',
  'choice_missing',
  'choice_unexpected',
  'list_choice',
  'label_in_reply',
  'direction_missing',
  'direction_unexpected',
  'departure_missing',
  'budget_missing',
  'budget_unexpected',
  'turn_failed',
] as const;
export type EvalViolationCode = (typeof EVAL_VIOLATION_CODES)[number];

/** The draft of a prompt a run goes with in place of its active text; no version is made. */
export const EvalRunPromptSchema = z.strictObject({
  key: z.enum(PROMPT_KEYS),
  content: z
    .string()
    .max(PROMPT_CONTENT_MAX)
    .refine((text) => text.trim() !== '', 'The draft is empty'),
});
export type EvalRunPrompt = z.infer<typeof EvalRunPromptSchema>;

/** Body of `POST /api/eval-runs`: the dialogues (none — the whole set), the ceiling, a draft. */
export const EvalRunStartSchema = z.strictObject({
  scenarios: z
    .array(z.string().min(1).max(EVAL_SCENARIO_ID_MAX))
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'A dialogue is named twice')
    .default([]),
  budgetUsd: z
    .number()
    .min(EVAL_RUN_MIN_BUDGET_USD)
    .max(EVAL_RUN_MAX_BUDGET_USD)
    .default(EVAL_RUN_DEFAULT_BUDGET_USD),
  prompt: EvalRunPromptSchema.optional(),
});
export type EvalRunStart = z.output<typeof EvalRunStartSchema>;
export type EvalRunStartInput = z.input<typeof EvalRunStartSchema>;

/** A step of a dialogue with a violation: its short texts (the dialogues are made up). */
export const EvalRunStepSchema = z.object({
  /** The step of the dialogue, from 1. */
  step: z.int(),
  violations: z.array(z.string()),
  /** What the customer wrote (or said, or the photo), cut at EVAL_RUN_TEXT_MAX. */
  customer: z.string(),
  /** The reply of the AI, cut at EVAL_RUN_TEXT_MAX. */
  reply: z.string(),
});
export type EvalRunStep = z.infer<typeof EvalRunStepSchema>;

/** One dialogue of a run. */
export const EvalRunScenarioSchema = z.object({
  id: z.string(),
  /** Run to its end without a violation or a failure. */
  clean: z.boolean(),
  violations: z.array(z.string()),
  /** The code of the pass that gave no reply (`refusal`, `model_timeout`, …); null — none. */
  failure: z.string().nullable(),
  /** Not run, or not to its end: the ceiling was reached. */
  skipped: z.boolean(),
  costUsd: z.number(),
  turns: z.int(),
  steps: z.array(EvalRunStepSchema),
});
export type EvalRunScenario = z.infer<typeof EvalRunScenarioSchema>;

/** Response of `GET /api/eval-runs/:id`. */
export const EvalRunSchema = z.object({
  id: z.uuid(),
  status: z.enum(EVAL_RUN_STATUSES),
  /** The name of the administrator who started it; null — the account is gone. */
  startedBy: z.string().nullable(),
  /** The dialogues asked for; empty — the whole set. */
  scenarioIds: z.array(z.string()),
  budgetUsd: z.number(),
  /** The key of the prompt whose draft the run went with; null — the active prompts. */
  draftKey: z.enum(PROMPT_KEYS).nullable(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
  /** The dialogues of the run. */
  total: z.int(),
  /** The dialogues over so far. */
  done: z.int(),
  /** The clean ones, once the run is over; null before. */
  clean: z.int().nullable(),
  costUsd: z.number(),
  /** Why it failed: a code (`internal`, `cancelled`, `timeout`), never a text. */
  error: z.string().nullable(),
  results: z.array(EvalRunScenarioSchema),
  createdAt: z.iso.datetime({ offset: true }),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type EvalRun = z.infer<typeof EvalRunSchema>;

/** A run in the list: without its dialogues. */
export const EvalRunSummarySchema = EvalRunSchema.omit({ results: true });
export type EvalRunSummary = z.infer<typeof EvalRunSummarySchema>;

/** Response of `GET /api/eval-runs`: the kept runs, newest first. */
export const EvalRunListSchema = z.object({ runs: z.array(EvalRunSummarySchema) });
export type EvalRunList = z.infer<typeof EvalRunListSchema>;

/** Response of `POST /api/eval-runs` (202). */
export const EvalRunStartedSchema = z.object({ id: z.uuid(), status: z.literal('queued') });
export type EvalRunStarted = z.infer<typeof EvalRunStartedSchema>;

/** A dialogue of the set as the panel lists it. */
export const EvalScenarioInfoSchema = z.object({
  id: z.string(),
  language: z.string(),
  channel: z.enum(['whatsapp', 'instagram']),
  steps: z.int(),
  /** The first message of the customer, cut at EVAL_SCENARIO_FIRST_MAX. */
  first: z.string(),
});
export type EvalScenarioInfo = z.infer<typeof EvalScenarioInfoSchema>;

/** Response of `GET /api/eval-runs/scenarios`. */
export const EvalScenarioListSchema = z.object({ scenarios: z.array(EvalScenarioInfoSchema) });
export type EvalScenarioList = z.infer<typeof EvalScenarioListSchema>;

export const EvalRunErrorCode = {
  /** 409: a run is under way (younger than EVAL_RUN_WAIT_MS). */
  busy: 'EVAL_RUN_BUSY',
  /** 400: a dialogue asked for is not in the set. */
  unknownScenario: 'EVAL_RUN_UNKNOWN_SCENARIO',
} as const;
```

Создайте `packages/contracts/src/ai-eval-runs.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  EVAL_RUN_DEFAULT_BUDGET_USD,
  EVAL_RUN_MAX_BUDGET_USD,
  EvalRunErrorCode,
  EvalRunStartSchema,
  EvalRunSummarySchema,
} from './ai-eval-runs.js';

/** The start of a run of the check from the panel (stage 10, part 10). */
describe('the start of a run of the check', () => {
  it('runs the whole set with a ceiling of two dollars unless told otherwise', () => {
    expect(EvalRunStartSchema.parse({})).toEqual({
      scenarios: [],
      budgetUsd: EVAL_RUN_DEFAULT_BUDGET_USD,
    });
    expect(EVAL_RUN_DEFAULT_BUDGET_USD).toBe(2);
    expect(EVAL_RUN_MAX_BUDGET_USD).toBe(10);
  });

  it('takes chosen dialogues, a ceiling up to ten dollars and the draft of a prompt', () => {
    expect(
      EvalRunStartSchema.parse({
        scenarios: ['ru-01', 'ig-01'],
        budgetUsd: 10,
        prompt: { key: 'system.sales', content: 'Черновик' },
      }),
    ).toEqual({
      scenarios: ['ru-01', 'ig-01'],
      budgetUsd: 10,
      prompt: { key: 'system.sales', content: 'Черновик' },
    });
  });

  it('refuses a ceiling out of bounds, a dialogue named twice, an empty draft, an unknown key and more', () => {
    for (const body of [
      { budgetUsd: 0 },
      { budgetUsd: 10.01 },
      { budgetUsd: '2' },
      { scenarios: ['ru-01', 'ru-01'] },
      { scenarios: [''] },
      { prompt: { key: 'system.sales', content: '  ' } },
      { prompt: { key: 'system.nope', content: 'x' } },
      { prompt: { key: 'system.sales', content: 'x', version: 1 } },
      { extra: 1 },
    ]) {
      expect(EvalRunStartSchema.safeParse(body).success).toBe(false);
    }
    expect(EvalRunErrorCode).toEqual({
      busy: 'EVAL_RUN_BUSY',
      unknownScenario: 'EVAL_RUN_UNKNOWN_SCENARIO',
    });
  });

  it('lists a run without its dialogues', () => {
    expect(Object.keys(EvalRunSummarySchema.shape)).not.toContain('results');
  });
});
```

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('packages/contracts/src/index.ts')
s = p.read_text()
old = "export * from './ai-models.js';\n"
assert s.count(old) == 1
p.write_text(s.replace(old, "export * from './ai-eval-runs.js';\n" + old))
print('edited')
PY
```

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/contracts exec vitest run src/ai-eval-runs.spec.ts 2>&1 | grep -E "Test Files |Tests " ; pnpm --filter @amin/contracts build && echo built`

Expected: PASS, `built`. Настоящий вывод: см. итоги части в карте этапа.

- [ ] **Step 3: Коммит**

```bash
git add packages/contracts/src
git commit -q -m "feat(contracts): the runs of the check of the AI from the panel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Таблица прогонов (миграция 0057)

**Files:**
- Modify: `apps/api/src/db/schema.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`
- Create: `apps/api/drizzle/0057_eval_runs.sql`, `apps/api/drizzle/meta/0057_snapshot.json` (drizzle-kit), `apps/api/test/eval-runs-tables.int-spec.ts`

- [ ] **Step 1: Таблица в схеме, миграция, счётчики**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/db/schema.ts', [
    ("import type {\n  SearchQuery,\n",
     "import type {\n  EvalRunPrompt,\n  EvalRunScenario,\n  SearchQuery,\n"),
    ("/**\n * The offers the AI showed a conversation, under short numbers",
     """/** The way of a run of the check (stage 10, part 10): EVAL_RUN_STATUSES of @amin/contracts. */
export const EVAL_RUN_STATUSES = ['queued', 'running', 'done', 'failed', 'stopped'] as const;

/**
 * The runs of the test dialogues of the AI from the panel (stage 10, part 10; migration 0057): who
 * asked, the dialogues and the ceiling, the draft of a prompt, the progress and the outcome by
 * dialogue — codes, numbers and, of a step with a violation, the short texts of the made-up
 * dialogue; nothing of a customer. The newest EVAL_RUNS_KEPT stay (EvalRuns.start removes the rest).
 */
export const aiEvalRuns = pgTable(
  'ai_eval_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who started it; empty once the account is gone. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    status: text('status', { enum: EVAL_RUN_STATUSES }).notNull().default('queued'),
    /** The dialogues asked for; empty — the whole set. */
    scenarioIds: jsonb('scenario_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    budgetUsd: numeric('budget_usd', { precision: 10, scale: 4, mode: 'number' }).notNull(),
    /** The draft of a prompt the run goes with in place of its active text; empty — none. */
    prompt: jsonb('prompt').$type<EvalRunPrompt>(),
    /** The model and the effort of the run, once it started. */
    model: text('model'),
    effort: text('effort'),
    total: integer('total').notNull().default(0),
    done: integer('done').notNull().default(0),
    /** The clean dialogues, once it is over. */
    clean: integer('clean'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8, mode: 'number' }).notNull().default(0),
    results: jsonb('results')
      .$type<EvalRunScenario[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Why it failed: a code (`internal`, `cancelled`), never a text. */
    error: text('error'),
    createdAt: createdAt(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    /** When it ended; empty while it is queued or runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The list, newest first, and the removal of the oldest.
    index('ai_eval_runs_created_at_idx').on(t.createdAt),
    check('ai_eval_runs_status_check', sql`${t.status} in ${sqlList(EVAL_RUN_STATUSES)}`),
    check('ai_eval_runs_budget_check', sql`${t.budgetUsd} > 0 and ${t.budgetUsd} <= 10`),
    check('ai_eval_runs_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check(
      'ai_eval_runs_finished_at_check',
      sql`(${t.status} in ('queued', 'running')) = (${t.finishedAt} is null)`,
    ),
  ],
);

/**
 * The offers the AI showed a conversation, under short numbers"""),
    ("export type AiTestTurn = typeof aiTestTurns.$inferSelect;\n",
     "export type AiTestTurn = typeof aiTestTurns.$inferSelect;\nexport type AiEvalRun = typeof aiEvalRuns.$inferSelect;\n"),
])

edit('apps/api/test/migrate.int-spec.ts', [
    ("    expect(result).toEqual({ applied: 57 });\n    const tables", "    expect(result).toEqual({ applied: 58 });\n    const tables"),
    ("    expect(tables.map((row) => row.tablename)).toEqual([\n      'ai_runs',",
     "    expect(tables.map((row) => row.tablename)).toEqual([\n      'ai_eval_runs',\n      'ai_runs',"),
    ("'DROP TABLE saved_deal_filters, customer_tags, customer_notes, deal_events, prompts, ai_test_turns,",
     "'DROP TABLE saved_deal_filters, customer_tags, customer_notes, deal_events, prompts, ai_eval_runs, ai_test_turns,"),
    ("    expect(results).toEqual([{ applied: 57 }, { applied: 0 }]);", "    expect(results).toEqual([{ applied: 58 }, { applied: 0 }]);"),
    ("    // 0054, the line of the beach of part 7 (0055) and the sales' budget of part 9 (0056).\n    expect(await runMigrations(url)).toEqual({ applied: 3 });",
     "    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs\n    // of the check of part 10 (0057).\n    expect(await runMigrations(url)).toEqual({ applied: 4 });"),
    ("    // 0055 and the sales' budget of part 9 (0056).\n    expect(await runMigrations(url)).toEqual({ applied: 2 });",
     "    // 0055, the sales' budget of part 9 (0056) and the runs of the check of part 10 (0057).\n    expect(await runMigrations(url)).toEqual({ applied: 3 });"),
    ("    // of the beach of part 7 (0055), the sales' budget of part 9 (0056).\n    expect(await runMigrations(url)).toEqual({ applied: 6 });",
     "    // of the beach of part 7 (0055), the sales' budget of part 9 (0056), the runs of the check of\n    // part 10 (0057).\n    expect(await runMigrations(url)).toEqual({ applied: 7 });"),
])
p = Path('apps/api/test/migrate.int-spec.ts')
s = p.read_text()
assert s.count("[{ count: '57' }]") == 4
p.write_text(s.replace("[{ count: '57' }]", "[{ count: '58' }]"))

edit('apps/api/test/database.int-spec.ts', [
    ("    expect(tables.rows.map((row) => row.tablename)).toEqual([\n      'ai_runs',",
     "    expect(tables.rows.map((row) => row.tablename)).toEqual([\n      'ai_eval_runs',\n      'ai_runs',"),
])
edit('apps/api/test/schema.int-spec.ts', [
    ("      'ai_runs_conversation_id_created_at_idx',\n",
     "      'ai_eval_runs_created_at_idx',\n      'ai_eval_runs_pkey',\n      'ai_runs_conversation_id_created_at_idx',\n"),
])
edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("    // 0055; part 9: 0056).\n    expect(await runMigrations(url)).toEqual({ applied: 11 });",
     "    // 0055; part 9: 0056; part 10: 0057).\n    expect(await runMigrations(url)).toEqual({ applied: 12 });"),
])
edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("    // 0040 to 0056 (stage 10, part 7: the line of the beach; part 9: the sales’ budget).\n    expect(reopened).toBe(17);",
     "    // 0040 to 0057 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:\n    // the runs of the check).\n    expect(reopened).toBe(18);"),
    ("    expect(again).toEqual({ applied: 17 });", "    expect(again).toEqual({ applied: 18 });"),
])
print('edited')
PY
pnpm --filter @amin/api db:generate --name eval_runs 2>&1 | tail -2
```

Expected: `edited`, drizzle-kit пишет `0057_eval_runs.sql` и `meta/0057_snapshot.json`. Затем SQL заменяется на повторяемый (как 0053).

Замените содержимое `apps/api/drizzle/0057_eval_runs.sql`:

```sql
-- drizzle-kit (`db:generate --name eval_runs`) by schema.ts, then made safe to run again (stage 10,
-- part 10): the runs of the test dialogues of the AI from the panel. A table of its own, used by
-- nothing old.
CREATE TABLE IF NOT EXISTS "ai_eval_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid,
	"status" text DEFAULT 'queued' NOT NULL,
	"scenario_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"budget_usd" numeric(10, 4) NOT NULL,
	"prompt" jsonb,
	"model" text,
	"effort" text,
	"total" integer DEFAULT 0 NOT NULL,
	"done" integer DEFAULT 0 NOT NULL,
	"clean" integer,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_status_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_status_check" CHECK ("ai_eval_runs"."status" in ('queued', 'running', 'done', 'failed', 'stopped'));--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_budget_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_budget_check" CHECK ("ai_eval_runs"."budget_usd" > 0 and "ai_eval_runs"."budget_usd" <= 10);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_error_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_error_check" CHECK (char_length("ai_eval_runs"."error") between 1 and 100);--> statement-breakpoint
ALTER TABLE "ai_eval_runs" DROP CONSTRAINT IF EXISTS "ai_eval_runs_finished_at_check";--> statement-breakpoint
ALTER TABLE "ai_eval_runs" ADD CONSTRAINT "ai_eval_runs_finished_at_check" CHECK (("ai_eval_runs"."status" in ('queued', 'running')) = ("ai_eval_runs"."finished_at" is null));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_eval_runs_created_at_idx" ON "ai_eval_runs" USING btree ("created_at");
```

Создайте `apps/api/test/eval-runs-tables.int-spec.ts`:

```ts
import pg from 'pg';
import { EVAL_RUN_STATUSES } from '@amin/contracts';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * What migration 0057 (stage 10, part 10) gives the check of the AI from the panel: the runs
 * (`ai_eval_runs`). A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the table of the runs of the check', () => {
  const created: string[] = [];
  let client: pg.Client;
  let managerId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const manager = await client.query<{ id: string }>(
      `INSERT INTO managers (email, name, password_hash, role) VALUES ('e@example.com', 'E', 'x', 'admin') RETURNING id`,
    );
    managerId = manager.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const insert = (status: string, budget: number, finished: boolean, error: string | null = null) =>
    client.query(
      `INSERT INTO ai_eval_runs (manager_id, status, budget_usd, error, finished_at) VALUES ($1, $2, $3, $4, $5) RETURNING id, scenario_ids, results, total, done, cost_usd`,
      [managerId, status, budget, error, finished ? new Date() : null],
    );

  it('keeps the states of a run, its ceiling up to ten dollars, and its end only once it is over', async () => {
    expect([...schema.EVAL_RUN_STATUSES]).toEqual([...EVAL_RUN_STATUSES]);
    const made = await insert('queued', 2, false);
    expect(made.rows[0]).toMatchObject({
      scenario_ids: [],
      results: [],
      total: 0,
      done: 0,
      cost_usd: '0.00000000',
    });
    expect(await brokenConstraint(insert('stopped', 0.0001, true))).toBeUndefined();
    expect(await brokenConstraint(insert('failed', 10, true, 'internal'))).toBeUndefined();
    expect(await brokenConstraint(insert('nope', 2, true))).toBe('ai_eval_runs_status_check');
    expect(await brokenConstraint(insert('done', 0, true))).toBe('ai_eval_runs_budget_check');
    expect(await brokenConstraint(insert('done', 10.5, true))).toBe('ai_eval_runs_budget_check');
    expect(await brokenConstraint(insert('done', 2, false))).toBe('ai_eval_runs_finished_at_check');
    expect(await brokenConstraint(insert('running', 2, true))).toBe(
      'ai_eval_runs_finished_at_check',
    );
    expect(await brokenConstraint(insert('failed', 2, true, ''))).toBe('ai_eval_runs_error_check');
  });

  it('keeps a run once its administrator is gone, without them', async () => {
    const other = await client.query<{ id: string }>(
      `INSERT INTO managers (email, name, password_hash, role) VALUES ('f@example.com', 'F', 'x', 'admin') RETURNING id`,
    );
    const run = await client.query<{ id: string }>(
      `INSERT INTO ai_eval_runs (manager_id, budget_usd) VALUES ($1, 2) RETURNING id`,
      [other.rows[0]!.id],
    );
    await client.query('DELETE FROM managers WHERE id = $1', [other.rows[0]!.id]);
    const left = await client.query('SELECT manager_id FROM ai_eval_runs WHERE id = $1', [
      run.rows[0]!.id,
    ]);
    expect(left.rows).toEqual([{ manager_id: null }]);
  });
});
```

- [ ] **Step 2: Проверить**

Run (по одному файлу): `for f in eval-runs-tables migrate database schema deals-transfer hotel-tables; do pnpm vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done`

Expected: PASS во всех. Настоящий вывод: см. итоги части в карте этапа.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test
git commit -q -m "feat(ai): the runs of the check of the AI from the panel (migration 0057)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Задача worker `ai.eval-run`

**Files:**
- Create: `apps/api/src/ai/eval/eval-run-result.ts`, `apps/api/src/ai/eval/eval-run-result.spec.ts`, `apps/api/src/ai/eval/eval-run-runner.ts`, `apps/api/src/queue/eval-run-queue.spec.ts`, `apps/api/test/eval-run-runner.int-spec.ts`
- Modify: `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/queue/queues.ts`, `apps/api/src/ai/ai-turn.module.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/test/worker-queue.int-spec.ts`

- [ ] **Step 1: Очередь, сигнал остановки, итог по сценарию, задача**

Создайте `apps/api/src/ai/eval/eval-run-result.ts`:

```ts
import {
  EVAL_RUN_TEXT_MAX,
  EVAL_SCENARIO_FIRST_MAX,
  type EvalRunPrompt,
  type EvalRunScenario,
  type EvalScenarioInfo,
} from '@amin/contracts';
import type { ActivePrompts } from '../prompts-store.js';
import type { EvalScenarioReport } from './ai-eval.js';
import type { EvalScenario, EvalStep } from './eval-scenarios.js';

/** A text cut at `max` characters, an ellipsis at the cut. */
export function shortText(text: string, max = EVAL_RUN_TEXT_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** What the customer wrote in a step: the text, or the transcript of a voice, or the photo. */
export function stepText(step: EvalStep | undefined): string {
  return step?.text ?? step?.voice ?? step?.photo ?? '';
}

/**
 * A dialogue of a run as `ai_eval_runs` keeps it (stage 10, part 10): codes and numbers, and of a
 * step with a violation the customer's message and the reply, cut — the dialogues are made up.
 */
export function scenarioResult(
  report: EvalScenarioReport,
  scenario: EvalScenario | undefined,
): EvalRunScenario {
  return {
    id: report.id,
    clean: !report.skipped && report.failure === null && report.violations.length === 0,
    violations: [...report.violations],
    failure: report.failure,
    skipped: report.skipped,
    costUsd: report.costUsd,
    turns: report.turns,
    steps: (report.replies ?? []).map((turn) => ({
      step: turn.step,
      violations: [...turn.violations],
      customer: shortText(stepText(scenario?.steps[turn.step - 1])),
      reply: shortText(turn.reply),
    })),
  };
}

/** The active prompts with the draft of one key in place of its text (version 0: no version). */
export function withDraft(prompts: ActivePrompts, draft: EvalRunPrompt | null): ActivePrompts {
  if (draft === null) return prompts;
  const own = new Map(prompts);
  own.set(draft.key, { version: 0, content: draft.content });
  return own;
}

/** The dialogues of the set as the panel lists them: no description of their own — the first message. */
export function scenarioInfos(scenarios: readonly EvalScenario[]): EvalScenarioInfo[] {
  return scenarios.map((scenario) => ({
    id: scenario.id,
    language: scenario.language,
    channel: scenario.channel ?? 'whatsapp',
    steps: scenario.steps.length,
    first: shortText(stepText(scenario.steps[0]), EVAL_SCENARIO_FIRST_MAX),
  }));
}
```

Создайте `apps/api/src/ai/eval/eval-run-result.spec.ts`:

```ts
import { EVAL_RUN_TEXT_MAX, EVAL_VIOLATION_CODES } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import type { EvalScenarioReport } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { scenarioInfos, scenarioResult, shortText, withDraft } from './eval-run-result.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

const report = (overrides: Partial<EvalScenarioReport> = {}): EvalScenarioReport => ({
  id: 't-1',
  language: 'ru',
  turns: 2,
  requests: 3,
  inputTokens: 100,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 10,
  reasoningTokens: 0,
  costUsd: 0.001,
  turnMs: [5, 6],
  failure: null,
  violations: [],
  skipped: false,
  ...overrides,
});
const SCENARIO: EvalScenario = {
  id: 't-1',
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [
    { text: 'Нужен тур в Турцию', expect: {} },
    { text: null, type: 'audio', voice: 'Беру первый', expect: {} },
  ],
};

/** What a run of the check keeps of a dialogue (stage 10, part 10). */
describe('the outcome of a dialogue of a run', () => {
  it('names the same codes as the checks of the turns', () => {
    expect([...EVAL_VIOLATION_CODES]).toEqual([...EVAL_VIOLATIONS]);
  });

  it('keeps a clean dialogue as numbers only', () => {
    expect(scenarioResult(report(), SCENARIO)).toEqual({
      id: 't-1',
      clean: true,
      violations: [],
      failure: null,
      skipped: false,
      costUsd: 0.001,
      turns: 2,
      steps: [],
    });
    expect(scenarioResult(report({ skipped: true }), SCENARIO).clean).toBe(false);
    expect(scenarioResult(report({ failure: 'refusal' }), SCENARIO).clean).toBe(false);
  });

  it('keeps of a step with a violation the customer’s message and the reply, cut, and nothing of the calls', () => {
    const kept = scenarioResult(
      report({
        violations: ['search_missing', 'style_lines'],
        replies: [
          {
            step: 2,
            violations: ['search_missing', 'style_lines'],
            tools: ['search_tours'],
            calls: [{ name: 'search_tours', arguments: '{"country":"Турция"}' }],
            reply: 'а'.repeat(EVAL_RUN_TEXT_MAX + 50),
            list: '№1 — отель',
          },
        ],
      }),
      SCENARIO,
    );
    expect(kept.clean).toBe(false);
    expect(kept.steps).toEqual([
      {
        step: 2,
        violations: ['search_missing', 'style_lines'],
        customer: 'Беру первый',
        reply: `${'а'.repeat(EVAL_RUN_TEXT_MAX - 1)}…`,
      },
    ]);
    expect(JSON.stringify(kept)).not.toContain('Турция');
    expect(JSON.stringify(kept)).not.toContain('отель');
    expect(shortText('коротко')).toBe('коротко');
  });

  it('puts the draft of a prompt in place of its active text, the rest as it is', () => {
    const active: ActivePrompts = new Map([
      ['system.role', { version: 2, content: 'Роль' }],
      ['system.sales', { version: 4, content: 'Продажи' }],
    ]);
    expect(withDraft(active, null)).toBe(active);
    const draft = withDraft(active, { key: 'system.sales', content: 'Черновик' });
    expect([...draft]).toEqual([
      ['system.role', { version: 2, content: 'Роль' }],
      ['system.sales', { version: 0, content: 'Черновик' }],
    ]);
    expect(active.get('system.sales')?.content).toBe('Продажи');
  });

  it('lists every dialogue of the set by its id, channel and first message', () => {
    const infos = scenarioInfos(EVAL_SCENARIOS);
    expect(infos).toHaveLength(EVAL_SCENARIOS.length);
    expect(new Set(infos.map((info) => info.id)).size).toBe(infos.length);
    expect(scenarioInfos([SCENARIO])).toEqual([
      { id: 't-1', language: 'ru', channel: 'whatsapp', steps: 2, first: 'Нужен тур в Турцию' },
    ]);
  });
});
```

Создайте `apps/api/src/ai/eval/eval-run-runner.ts`:

```ts
import { aiModel, DEFAULT_AI_MODEL, effortFor, type EvalRunScenario } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiEvalRuns } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { AiTurnLogger } from '../ai-turn.js';
import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
import { PromptsStore } from '../prompts-store.js';
import { runAiEval } from './ai-eval.js';
import { scenarioResult, withDraft } from './eval-run-result.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

/** What a job of ai.eval-run came to: a code, kept as the job's output. */
export interface EvalRunOutcome {
  outcome: string;
}

/**
 * The job `ai.eval-run` (stage 10, part 10): a run of the test dialogues of the AI started from the
 * panel. The row of `ai_eval_runs` is taken (`queued` → `running`; another status — the job is a
 * repeat and does nothing), and the dialogues it names (none — the whole set) run through
 * `runAiEval`, the function of the command `ai-eval`: the worker's own turn and tools with the
 * worker's model, over the made-up world of EvalWorld — no table of the platform is written, no
 * supplier is asked, nothing is sent to WhatsApp or Instagram, and its passes are counted in its
 * own log (EvalRunLog), not in the AI's daily spending, as the command's. The prompts are the
 * active ones, one of them the run's draft when it has one; the model and the effort are the
 * settings'. The progress is written after every dialogue, the outcome at the end: `done`,
 * `stopped` at its ceiling, or `failed` with a code. The log names the run, codes and numbers.
 */
@Injectable()
export class EvalRunRunner {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @InjectPinoLogger(EvalRunRunner.name) private readonly logger: AiTurnLogger,
  ) {}

  async run(
    runId: string,
    signal?: AbortSignal,
    scenarios: readonly EvalScenario[] = EVAL_SCENARIOS,
  ): Promise<EvalRunOutcome> {
    const [taken] = await this.db
      .update(aiEvalRuns)
      .set({ status: 'running', startedAt: new Date() })
      .where(and(eq(aiEvalRuns.id, runId), eq(aiEvalRuns.status, 'queued')))
      .returning({
        scenarioIds: aiEvalRuns.scenarioIds,
        budgetUsd: aiEvalRuns.budgetUsd,
        prompt: aiEvalRuns.prompt,
      });
    if (taken === undefined) return { outcome: 'skipped' };
    const chosen =
      taken.scenarioIds.length === 0
        ? scenarios
        : scenarios.filter((scenario) => taken.scenarioIds.includes(scenario.id));
    const byId = new Map(chosen.map((scenario) => [scenario.id, scenario]));
    const where = eq(aiEvalRuns.id, runId);
    let progress: Promise<unknown> = Promise.resolve();
    try {
      const [modelId, effortSetting, active] = await Promise.all([
        this.settings.get('ai.model'),
        this.settings.get('ai.effort'),
        this.prompts.active(),
      ]);
      const model = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
      const effort = effortFor(model, effortSetting);
      await this.db
        .update(aiEvalRuns)
        .set({ model: modelId, effort, total: chosen.length })
        .where(where);
      const results: EvalRunScenario[] = [];
      let spent = 0;
      const report = await runAiEval({
        model: this.model,
        modelId,
        effort,
        budgetUsd: taken.budgetUsd,
        scenarios: chosen,
        prompts: withDraft(active, taken.prompt),
        settings: this.settings,
        replies: 'violations',
        ...(signal === undefined ? {} : { signal }),
        onScenario: (scenario) => {
          results.push(scenarioResult(scenario, byId.get(scenario.id)));
          spent += scenario.costUsd;
          const values = { done: results.length, results: [...results], costUsd: spent };
          // One write after another, in the order of the dialogues; the end waits for them.
          progress = progress.then(() => this.db.update(aiEvalRuns).set(values).where(where));
        },
      });
      await progress;
      const status = report.stoppedByBudget ? 'stopped' : 'done';
      const all = report.scenarios.map((scenario) =>
        scenarioResult(scenario, byId.get(scenario.id)),
      );
      await this.db
        .update(aiEvalRuns)
        .set({
          status,
          done: all.filter((scenario) => !scenario.skipped).length,
          clean: report.totals.clean,
          costUsd: report.spentUsd,
          results: all,
          finishedAt: new Date(),
        })
        .where(where);
      this.logger.info(
        {
          runId,
          status,
          scenarios: report.totals.scenarios,
          clean: report.totals.clean,
          costUsd: report.spentUsd,
        },
        'eval run over',
      );
      return { outcome: status };
    } catch (error) {
      await progress.catch(() => undefined);
      const code = signal?.aborted === true ? 'cancelled' : 'internal';
      await this.db
        .update(aiEvalRuns)
        .set({ status: 'failed', error: code, finishedAt: new Date() })
        .where(where);
      this.logger.warn(
        { runId, code, error: error instanceof Error ? error.name : 'unknown' },
        'eval run failed',
      );
      return { outcome: `failed:${code}` };
    }
  }
}
```

Создайте `apps/api/src/queue/eval-run-queue.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  AI_EVAL_RUN_QUEUE,
  aiEvalRunQueue,
  APP_QUEUES,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

/** The queue of the runs of the check from the panel (stage 10, part 10). */
describe('the queue of the runs of the check', () => {
  it('runs a run once, within two hours, one at a time, and forgets a finished job in a day', () => {
    expect(AI_EVAL_RUN_QUEUE).toBe('ai.eval-run');
    expect(aiEvalRunQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      expireInSeconds: 2 * 60 * 60,
      deleteAfterSeconds: 24 * 60 * 60,
    });
    expect(aiEvalRunQueue.concurrency).toBeUndefined();
    expect(queueByName(AI_EVAL_RUN_QUEUE)).toBe(aiEvalRunQueue);
    expect(APP_QUEUES).toContain(aiEvalRunQueue);
  });
});
```

Создайте `apps/api/test/eval-run-runner.int-spec.ts`:

```ts
import { settingDefinition } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { count, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EvalScenario } from '../src/ai/eval/eval-scenarios.js';
import { EvalRunRunner } from '../src/ai/eval/eval-run-runner.js';
import type { ActivePrompts } from '../src/ai/prompts-store.js';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiEvalRuns,
  aiRuns,
  conversations,
  customers,
  leads,
  managers,
  messages,
  searches,
  toolCalls,
} from '../src/db/schema.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerTestModule, settingsStub } from './support/worker-test-module.js';

const QUIET = { info: () => undefined, warn: () => undefined };
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
]);
const scenario = (id: string, text: string, search: boolean): EvalScenario => ({
  id,
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [{ text, expect: { search } }],
});
const SCENARIOS = [
  scenario('t-clean', 'Здравствуйте', false),
  scenario('t-search', 'Нужен тур в Турцию на неделю', true),
];

/**
 * The job of a run of the check from the panel (stage 10, part 10): the command's own runAiEval with
 * the scripted model (no request reaches OpenAI) over made-up dialogues, and the real table of the
 * runs; nothing of a customer, a conversation or a supplier is written.
 */
describe('the run of the check from the panel (worker)', () => {
  const model = new ScriptedModelClient();
  let moduleRef: TestingModule;
  let db: Db;
  let managerId: string;

  const runner = (settings: Pick<SettingsService, 'get'> = settingsStub({})) =>
    new EvalRunRunner(db, settings, { active: () => Promise.resolve(PROMPTS) }, model, QUIET);
  const queued = async (values: Partial<typeof aiEvalRuns.$inferInsert> = {}) => {
    const [made] = await db
      .insert(aiEvalRuns)
      .values({ managerId, budgetUsd: 2, total: 2, ...values })
      .returning({ id: aiEvalRuns.id });
    return made!.id;
  };
  const row = async (id: string) =>
    (await db.select().from(aiEvalRuns).where(eq(aiEvalRuns.id, id)))[0]!;
  /** The rows of the tables a customer's turn writes to. */
  const theirRows = () =>
    Promise.all(
      [conversations, messages, customers, leads, aiRuns, toolCalls, searches].map(
        async (table) => (await db.select({ n: count() }).from(table))[0]!.n,
      ),
    );

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [] });
    db = moduleRef.get<Db>(DATABASE);
    const [manager] = await db
      .insert(managers)
      .values({
        email: `eval-${Date.now()}@example.test`,
        name: 'Eval',
        passwordHash: 'x',
        role: 'admin',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterAll(async () => {
    await db.delete(aiEvalRuns).where(eq(aiEvalRuns.managerId, managerId));
    await db.delete(managers).where(inArray(managers.id, [managerId]));
    await moduleRef.close();
  });

  it('runs the chosen dialogues over the made-up world and keeps the outcome by dialogue, writing nothing of a customer', async () => {
    const before = await theirRows();
    model.script(
      modelText('Здравствуйте, куда хотите поехать?'),
      modelText('Куда именно в Турции?'),
    );
    const id = await queued({ scenarioIds: ['t-search', 't-clean'] });

    const outcome = await runner().run(id, undefined, [
      ...SCENARIOS,
      scenario('t-other', 'Не этот', false),
    ]);

    expect(outcome).toEqual({ outcome: 'done' });
    expect(model.remaining).toBe(0);
    const done = await row(id);
    expect(done).toMatchObject({
      status: 'done',
      model: settingDefinition('ai.model').default,
      total: 2,
      done: 2,
      clean: 1,
      error: null,
    });
    expect(done.effort).not.toBeNull();
    expect(done.startedAt).not.toBeNull();
    expect(done.finishedAt).not.toBeNull();
    expect(done.costUsd).toBeGreaterThan(0);
    expect(done.results).toEqual([
      {
        id: 't-clean',
        clean: true,
        violations: [],
        failure: null,
        skipped: false,
        costUsd: 0.00016,
        turns: 1,
        steps: [],
      },
      {
        id: 't-search',
        clean: false,
        violations: ['search_missing'],
        failure: null,
        skipped: false,
        costUsd: 0.00016,
        turns: 1,
        steps: [
          {
            step: 1,
            violations: ['search_missing'],
            customer: 'Нужен тур в Турцию на неделю',
            reply: 'Куда именно в Турции?',
          },
        ],
      },
    ]);
    expect(await theirRows()).toEqual(before);
  });

  it('stops at its ceiling: the dialogues after it are not run', async () => {
    model.script(modelText('Здравствуйте, куда хотите поехать?'));
    const id = await queued({ budgetUsd: 0.0001 });

    expect(await runner().run(id, undefined, SCENARIOS)).toEqual({ outcome: 'stopped' });

    const stopped = await row(id);
    expect(model.remaining).toBe(0);
    expect(stopped).toMatchObject({ status: 'stopped', total: 2, done: 1, clean: 1 });
    expect(stopped.results.map((result) => [result.id, result.skipped])).toEqual([
      ['t-clean', false],
      ['t-search', true],
    ]);
  });

  it('runs with the draft of a prompt in place of its active text', async () => {
    let request = '';
    model.script((seen) => {
      request = JSON.stringify(seen);
      return modelText('Здравствуйте, куда хотите поехать?');
    });
    const id = await queued({
      scenarioIds: ['t-clean'],
      prompt: { key: 'system.role', content: 'Черновик роли: ты продавец туров.' },
    });

    expect(await runner().run(id, undefined, SCENARIOS)).toEqual({ outcome: 'done' });

    expect(request).toContain('Черновик роли: ты продавец туров.');
    expect(request).not.toContain('Ты ассистент турфирмы.');
    expect(request).toContain('Офис в Бишкеке.');
  });

  it('does nothing with a run taken already, writes its own failure as `failed`, and a stop as `cancelled`', async () => {
    const taken = await queued({ status: 'running' });
    expect(await runner().run(taken, undefined, SCENARIOS)).toEqual({ outcome: 'skipped' });
    expect((await row(taken)).status).toBe('running');

    const broken = await queued();
    const failing = { get: () => Promise.reject(new Error('settings are gone')) };
    expect(await runner(failing).run(broken, undefined, SCENARIOS)).toEqual({
      outcome: 'failed:internal',
    });
    expect(await row(broken)).toMatchObject({ status: 'failed', error: 'internal' });
    expect((await row(broken)).finishedAt).not.toBeNull();

    const stopped = await queued();
    const controller = new AbortController();
    controller.abort();
    expect(await runner().run(stopped, controller.signal, SCENARIOS)).toEqual({
      outcome: 'failed:cancelled',
    });
    expect(await row(stopped)).toMatchObject({ status: 'failed', error: 'cancelled' });
  });
});
```

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("  replies?: 'violations' | 'all';\n}\n\n/** A turn's texts",
     "  replies?: 'violations' | 'all';\n  /**\n   * Stops the run before the next step once aborted (stage 10, part 10: the job of the worker is\n   * stopped): the run throws the signal's reason; the turn under way is told too.\n   */\n  signal?: AbortSignal;\n}\n\n/** A turn's texts"),
    ("    for (const [at, step] of scenario.steps.entries()) {\n      if (runs.spentUsd >= options.budgetUsd) {",
     "    for (const [at, step] of scenario.steps.entries()) {\n      options.signal?.throwIfAborted();\n      if (runs.spentUsd >= options.budgetUsd) {"),
    ("        reply = await turn.run(dialogue.id, { turnId: 'ai-eval' });",
     "        reply = await turn.run(dialogue.id, {\n          turnId: 'ai-eval',\n          ...(options.signal === undefined ? {} : { signal: options.signal }),\n        });"),
])

edit('apps/api/src/queue/queues.ts', [
    ("""export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
});
""", """export const aiTestTurnQueue = defineQueue<AiTestTurnJob>(AI_TEST_TURN_QUEUE, {
  retryLimit: 0,
  deleteAfterSeconds: 60 * 60,
});

/**
 * `ai.eval-run` (stage 10, part 10): a run of the test dialogues of the AI started from the panel,
 * in the worker (the only role with the key of the model). The job carries the id of its row of
 * `ai_eval_runs` and nothing else. No retry — a failure is written into the row; two hours at most
 * (EVAL_RUN_WAIT_MS of @amin/contracts: the panel reads a run older as failed); one at a time (the
 * web role refuses a second, and the worker runs one job of a queue); a finished job goes in a day.
 */
export const AI_EVAL_RUN_QUEUE = 'ai.eval-run';
export interface AiEvalRunJob {
  /** `ai_eval_runs.id`. */
  runId: string;
}
export const aiEvalRunQueue = defineQueue<AiEvalRunJob>(AI_EVAL_RUN_QUEUE, {
  retryLimit: 0,
  expireInSeconds: 2 * 60 * 60,
  deleteAfterSeconds: 24 * 60 * 60,
});
"""),
    ("  aiTestTurnQueue,\n  systemWatchQueue,\n", "  aiTestTurnQueue,\n  aiEvalRunQueue,\n  systemWatchQueue,\n"),
])

edit('apps/api/src/ai/ai-turn.module.ts', [
    ("import { AiModule } from './ai.module.js';\n",
     "import { AiModule } from './ai.module.js';\nimport { EvalRunRunner } from './eval/eval-run-runner.js';\n"),
    ("        TestChatRunner,\n      ],\n      exports: [AiTurn, AiRunLog, MODEL_CLIENT, TestChatRunner, HotelLinkSearch],",
     "        TestChatRunner,\n        // The runs of the check from the panel (stage 10, part 10): the command's runAiEval.\n        EvalRunRunner,\n      ],\n      exports: [AiTurn, AiRunLog, MODEL_CLIENT, TestChatRunner, EvalRunRunner, HotelLinkSearch],"),
])

edit('apps/api/src/worker/worker.module.ts', [
    ("import { TestChatRunner } from '../ai/test-chat/test-chat-runner.js';\n",
     "import { TestChatRunner } from '../ai/test-chat/test-chat-runner.js';\nimport { EvalRunRunner } from '../ai/eval/eval-run-runner.js';\n"),
    ("  aiReplyQueue,\n  aiTestTurnQueue,\n", "  aiEvalRunQueue,\n  aiReplyQueue,\n  aiTestTurnQueue,\n"),
    ("\n  testChat: TestChatRunner,\n  hotels: HotelJobs,\n", "\n  testChat: TestChatRunner,\n  evalRuns: EvalRunRunner,\n  hotels: HotelJobs,\n"),
    ("    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),\n",
     "    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),\n    // A run of the check from the panel (stage 10, part 10); its outcome is the job's output.\n    jobHandler(aiEvalRunQueue, (job) => evalRuns.run(job.data.runId, job.signal)),\n"),
    ("            TestChatRunner,\n            HotelJobs,\n", "            TestChatRunner,\n            EvalRunRunner,\n            HotelJobs,\n"),
    ("            testChat: TestChatRunner,\n            hotels: HotelJobs,\n", "            testChat: TestChatRunner,\n            evalRuns: EvalRunRunner,\n            hotels: HotelJobs,\n"),
    ("              testChat,\n              hotels,\n", "              testChat,\n              evalRuns,\n              hotels,\n"),
])

edit('apps/api/test/worker-queue.int-spec.ts', [
    ("        'ai.test-turn',\n", "        'ai.test-turn',\n        'ai.eval-run',\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/queue/eval-run-queue.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/queue/queues.spec.ts apps/api/src/queue/ai-reply-queue.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5; for f in eval-run-runner worker-queue; do pnpm vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done`

Expected: `types-ok`, PASS. Настоящий вывод: см. итоги части в карте этапа.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -q -m "feat(ai): the job ai.eval-run runs the test dialogues with the command's runAiEval and keeps the outcome by dialogue

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: API `/api/eval-runs`

**Files:**
- Create: `apps/api/src/ai/eval/eval-runs.ts`, `apps/api/src/ai/eval/eval-runs.controller.ts`, `apps/api/test/eval-runs-api.int-spec.ts`
- Modify: `apps/api/src/ai/ai-admin.module.ts`

- [ ] **Step 1: Служба, контроллер, тест**

Создайте `apps/api/src/ai/eval/eval-runs.ts`:

```ts
import {
  EVAL_RUN_WAIT_MS,
  EVAL_RUNS_KEPT,
  type EvalRun,
  type EvalRunList,
  type EvalRunStart,
  type EvalRunStarted,
  EvalRunSummarySchema,
  type EvalScenarioList,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../../db/client.js';
import { DATABASE_POOL, InjectDb } from '../../db/database.module.js';
import { type AiEvalRun, aiEvalRuns, managers } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { aiEvalRunQueue } from '../../queue/queues.js';
import { scenarioInfos } from './eval-run-result.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/** A run is under way (younger than EVAL_RUN_WAIT_MS). */
export class EvalRunBusyError extends Error {
  override readonly name = 'EvalRunBusyError';

  constructor() {
    super('A run of the test dialogues is under way');
  }
}

/** A dialogue asked for is not in the set. */
export class EvalRunScenarioError extends Error {
  override readonly name = 'EvalRunScenarioError';

  constructor() {
    super('No such test dialogue');
  }
}

/**
 * The run as the panel reads it. One left `queued` or `running` longer than EVAL_RUN_WAIT_MS — a
 * worker stopped under it — reads as `failed` with `timeout`. The draft's text is not given back:
 * its key only.
 */
export function evalRunView(row: AiEvalRun, startedBy: string | null, now = new Date()): EvalRun {
  const unfinished = row.status === 'queued' || row.status === 'running';
  const late = unfinished && now.getTime() - row.createdAt.getTime() > EVAL_RUN_WAIT_MS;
  return {
    id: row.id,
    status: late ? 'failed' : row.status,
    startedBy,
    scenarioIds: row.scenarioIds,
    budgetUsd: row.budgetUsd,
    draftKey: row.prompt?.key ?? null,
    model: row.model,
    effort: row.effort,
    total: row.total,
    done: row.done,
    clean: row.clean,
    costUsd: row.costUsd,
    error: late ? 'timeout' : row.error,
    results: row.results,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/**
 * The runs of the check of the AI as the web role handles them (stage 10, part 10): `start` checks
 * the dialogues asked for, then — under one lock for every administrator — refuses while a run is
 * under way, removes all but the newest EVAL_RUNS_KEPT − 1 runs, and writes the row and its job
 * `ai.eval-run` in one transaction (the worker runs it: EvalRunRunner); `list`, `get` and
 * `scenarios` read.
 */
@Injectable()
export class EvalRuns {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
  ) {}

  async start(managerId: string, request: EvalRunStart, now = new Date()): Promise<EvalRunStarted> {
    const known = new Set(EVAL_SCENARIOS.map((scenario) => scenario.id));
    if (request.scenarios.some((id) => !known.has(id))) throw new EvalRunScenarioError();
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('amin.eval-run'))`);
      const since = new Date(now.getTime() - EVAL_RUN_WAIT_MS);
      const [busy] = await tx
        .select({ id: aiEvalRuns.id })
        .from(aiEvalRuns)
        .where(
          and(inArray(aiEvalRuns.status, ['queued', 'running']), gt(aiEvalRuns.createdAt, since)),
        )
        .limit(1);
      if (busy !== undefined) throw new EvalRunBusyError();
      await tx.execute(
        sql`DELETE FROM ai_eval_runs WHERE id NOT IN (SELECT id FROM ai_eval_runs ORDER BY created_at DESC, id DESC LIMIT ${EVAL_RUNS_KEPT - 1})`,
      );
      const [row] = await tx
        .insert(aiEvalRuns)
        .values({
          managerId,
          scenarioIds: request.scenarios,
          budgetUsd: request.budgetUsd,
          prompt: request.prompt ?? null,
          total: request.scenarios.length === 0 ? EVAL_SCENARIOS.length : request.scenarios.length,
        })
        .returning({ id: aiEvalRuns.id });
      await this.queue.enqueue(aiEvalRunQueue, { runId: row!.id }, { tx, singletonKey: row!.id });
      return { id: row!.id, status: 'queued' };
    });
  }

  /** The kept runs, newest first, without their dialogues. */
  async list(now = new Date()): Promise<EvalRunList> {
    const rows = await this.db
      .select({ run: aiEvalRuns, startedBy: managers.name })
      .from(aiEvalRuns)
      .leftJoin(managers, eq(managers.id, aiEvalRuns.managerId))
      .orderBy(desc(aiEvalRuns.createdAt), desc(aiEvalRuns.id))
      .limit(EVAL_RUNS_KEPT);
    return {
      runs: rows.map((row) => EvalRunSummarySchema.parse(evalRunView(row.run, row.startedBy, now))),
    };
  }

  /** The run `id` with its dialogues; undefined for none. */
  async get(id: string, now = new Date()): Promise<EvalRun | undefined> {
    const [row] = await this.db
      .select({ run: aiEvalRuns, startedBy: managers.name })
      .from(aiEvalRuns)
      .leftJoin(managers, eq(managers.id, aiEvalRuns.managerId))
      .where(eq(aiEvalRuns.id, id));
    return row === undefined ? undefined : evalRunView(row.run, row.startedBy, now);
  }

  /** The dialogues of the set. */
  scenarios(): EvalScenarioList {
    return { scenarios: scenarioInfos(EVAL_SCENARIOS) };
  }
}
```

Создайте `apps/api/src/ai/eval/eval-runs.controller.ts`:

```ts
import {
  type EvalRun,
  EvalRunErrorCode,
  type EvalRunList,
  type EvalRunStart,
  EvalRunStartSchema,
  type EvalRunStarted,
  type EvalScenarioList,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../../auth/auth-context.js';
import { CurrentAuth, Roles } from '../../auth/auth.decorators.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { EvalRunBusyError, EvalRuns, EvalRunScenarioError } from './eval-runs.js';

/**
 * The check of the AI from the panel (stage 10, part 10): administrators only, like the prompts and
 * the test chat. A run is queued (202) and read back by its id until it is over; a second run while
 * one is under way — 409 EvalRunErrorCode.busy; a dialogue not in the set — 400
 * EvalRunErrorCode.unknownScenario.
 */
@Controller('eval-runs')
@Roles('admin')
export class EvalRunsController {
  constructor(private readonly runs: EvalRuns) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Body(new ZodValidationPipe(EvalRunStartSchema)) body: EvalRunStart,
    @CurrentAuth() auth: AuthContext,
  ): Promise<EvalRunStarted> {
    try {
      return await this.runs.start(auth.manager.id, body);
    } catch (error) {
      if (error instanceof EvalRunBusyError) {
        throw new HttpException(error.message, HttpStatus.CONFLICT, {
          errorCode: EvalRunErrorCode.busy,
        });
      }
      if (error instanceof EvalRunScenarioError) {
        throw new HttpException(error.message, HttpStatus.BAD_REQUEST, {
          errorCode: EvalRunErrorCode.unknownScenario,
        });
      }
      throw error;
    }
  }

  @Get()
  list(): Promise<EvalRunList> {
    return this.runs.list();
  }

  @Get('scenarios')
  scenarios(): EvalScenarioList {
    return this.runs.scenarios();
  }

  @Get(':id')
  async get(@Param('id', new ZodValidationPipe(z.uuid())) id: string): Promise<EvalRun> {
    const found = await this.runs.get(id);
    if (found === undefined) throw new NotFoundException('No such run of the check');
    return found;
  }
}
```

Создайте `apps/api/test/eval-runs-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  EVAL_RUN_WAIT_MS,
  EVAL_RUNS_KEPT,
  EvalRunListSchema,
  EvalRunSchema,
  EvalRunStartedSchema,
  EvalScenarioListSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { stepText } from '../src/ai/eval/eval-run-result.js';
import { EVAL_SCENARIOS } from '../src/ai/eval/eval-scenarios.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { aiEvalRuns } from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { aiEvalRunQueue } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const RESULT = {
  id: 'ru-01',
  clean: false,
  violations: ['search_missing'],
  failure: null,
  skipped: false,
  costUsd: 0.001,
  turns: 1,
  steps: [{ step: 1, violations: ['search_missing'], customer: 'Тур', reply: 'Куда?' }],
};

/** `/api/eval-runs` (stage 10, part 10): the check of the AI from the panel. */
describe('the check of the AI from the panel (API)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let queue: QueueService;
  let admin: SignedInManager;
  let manager: SignedInManager;

  const call = (
    method: 'GET' | 'POST',
    url: string,
    as: SignedInManager | null = admin,
    payload?: object,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const rows = () => db.select().from(aiEvalRuns).orderBy(asc(aiEvalRuns.createdAt));
  /** A run over, written by the worker's hand. */
  const finished = async (
    createdAt: Date,
    values: Partial<typeof aiEvalRuns.$inferInsert> = {},
  ) => {
    const [made] = await db
      .insert(aiEvalRuns)
      .values({
        managerId: admin.manager.id,
        status: 'done',
        budgetUsd: 2,
        total: 2,
        done: 2,
        clean: 1,
        createdAt,
        finishedAt: createdAt,
        ...values,
      })
      .returning({ id: aiEvalRuns.id });
    return made!.id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    queue = app.get(QueueService);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  beforeEach(async () => {
    await db.delete(aiEvalRuns);
  });

  afterAll(async () => {
    await db.delete(aiEvalRuns);
    await app.close();
  });

  it('is for administrators only', async () => {
    for (const [method, url] of [
      ['POST', '/eval-runs'],
      ['GET', '/eval-runs'],
      ['GET', '/eval-runs/scenarios'],
      ['GET', `/eval-runs/${randomUUID()}`],
    ] as const) {
      const refused = await call(method, url, manager, method === 'POST' ? {} : undefined);
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, null, method === 'POST' ? {} : undefined)).statusCode).toBe(
        401,
      );
    }
    expect(await rows()).toEqual([]);
  });

  it('refuses a ceiling out of bounds, a dialogue named twice or not in the set, a bad draft and more', async () => {
    const id = EVAL_SCENARIOS[0]!.id;
    for (const body of [
      { budgetUsd: 0 },
      { budgetUsd: 10.5 },
      { budgetUsd: '2' },
      { scenarios: [id, id] },
      { prompt: { key: 'system.nope', content: 'x' } },
      { prompt: { key: 'system.sales', content: '   ' } },
      { extra: 1 },
    ]) {
      const res = await call('POST', '/eval-runs', admin, body);
      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    }
    const unknown = await call('POST', '/eval-runs', admin, { scenarios: [id, 'no-such'] });
    expect(unknown.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(unknown.json()).code).toBe('EVAL_RUN_UNKNOWN_SCENARIO');
    expect((await call('GET', '/eval-runs/nope')).statusCode).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it('queues a run of the whole set with the default ceiling, its job carrying the id only, and refuses a second while it waits', async () => {
    const res = await call('POST', '/eval-runs', admin, {});
    expect(res.statusCode).toBe(202);
    const started = EvalRunStartedSchema.parse(res.json());

    const [row] = await rows();
    expect(row).toMatchObject({
      id: started.id,
      managerId: admin.manager.id,
      status: 'queued',
      scenarioIds: [],
      budgetUsd: 2,
      prompt: null,
      total: EVAL_SCENARIOS.length,
      done: 0,
    });
    expect(await queue.findLatest(aiEvalRunQueue, started.id)).toBeDefined();
    const jobs = await db.execute<{ data: unknown }>(
      sql`SELECT data FROM pgboss.job WHERE name = ${aiEvalRunQueue.name} AND singleton_key = ${started.id}`,
    );
    expect(jobs.rows).toEqual([{ data: { runId: started.id } }]);

    const second = await call('POST', '/eval-runs', admin, { scenarios: [EVAL_SCENARIOS[0]!.id] });
    expect(second.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(second.json()).code).toBe('EVAL_RUN_BUSY');
    expect(await rows()).toHaveLength(1);
  });

  it('holds nothing back with a run a stopped worker left, which reads as failed, and keeps a draft without giving its text back', async () => {
    const left = await finished(new Date(Date.now() - EVAL_RUN_WAIT_MS - 60_000), {
      status: 'running',
      finishedAt: null,
      clean: null,
    });
    const late = EvalRunSchema.parse((await call('GET', `/eval-runs/${left}`)).json());
    expect(late).toMatchObject({ status: 'failed', error: 'timeout' });

    const id = EVAL_SCENARIOS[1]!.id;
    const res = await call('POST', '/eval-runs', admin, {
      scenarios: [id],
      budgetUsd: 0.5,
      prompt: { key: 'system.sales', content: 'Черновик продаж' },
    });
    expect(res.statusCode).toBe(202);
    const started = EvalRunStartedSchema.parse(res.json());
    const [, row] = await rows();
    expect(row).toMatchObject({
      id: started.id,
      scenarioIds: [id],
      budgetUsd: 0.5,
      total: 1,
      prompt: { key: 'system.sales', content: 'Черновик продаж' },
    });

    const list = await call('GET', '/eval-runs');
    expect(list.body).not.toContain('Черновик продаж');
    const { runs } = EvalRunListSchema.parse(list.json());
    expect(runs.map((run) => [run.id, run.draftKey])).toEqual([
      [started.id, 'system.sales'],
      [left, null],
    ]);
    expect((await call('GET', `/eval-runs/${started.id}`)).body).not.toContain('Черновик продаж');
  });

  it('keeps the newest fifty runs once a new one is made', async () => {
    const start = Date.now() - 3_600_000;
    const made: string[] = [];
    for (let at = 0; at < EVAL_RUNS_KEPT + 5; at += 1) {
      made.push(await finished(new Date(start + at * 1_000)));
    }

    expect((await call('POST', '/eval-runs', admin, {})).statusCode).toBe(202);

    const kept = await rows();
    expect(kept).toHaveLength(EVAL_RUNS_KEPT);
    expect(kept.slice(0, EVAL_RUNS_KEPT - 1).map((row) => row.id)).toEqual(made.slice(6));
    expect((await db.select({ n: count() }).from(aiEvalRuns))[0]!.n).toBe(EVAL_RUNS_KEPT);
  });

  it('lists the runs newest first with who started them, and gives one with its dialogues', async () => {
    const older = await finished(new Date(Date.now() - 60_000));
    const newer = await finished(new Date(), { results: [RESULT], costUsd: 0.001 });

    const { runs } = EvalRunListSchema.parse((await call('GET', '/eval-runs')).json());
    expect(runs.map((run) => run.id)).toEqual([newer, older]);
    expect(runs[0]).toMatchObject({ startedBy: admin.manager.name, clean: 1, total: 2 });
    expect(runs[0]).not.toHaveProperty('results');

    const one = EvalRunSchema.parse((await call('GET', `/eval-runs/${newer}`)).json());
    expect(one.results).toEqual([RESULT]);
    expect(one.costUsd).toBe(0.001);
    expect((await call('GET', `/eval-runs/${randomUUID()}`)).statusCode).toBe(404);
  });

  it('lists the dialogues of the set with their first message', async () => {
    const { scenarios } = EvalScenarioListSchema.parse(
      (await call('GET', '/eval-runs/scenarios')).json(),
    );
    expect(scenarios).toHaveLength(EVAL_SCENARIOS.length);
    const first = EVAL_SCENARIOS[0]!;
    expect(scenarios[0]).toEqual({
      id: first.id,
      language: first.language,
      channel: first.channel ?? 'whatsapp',
      steps: first.steps.length,
      first: stepText(first.steps[0]).slice(0, 160),
    });
    expect(
      await db.select({ n: count() }).from(aiEvalRuns).where(eq(aiEvalRuns.status, 'queued')),
    ).toEqual([{ n: 0 }]);
  });
});
```

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/ai/ai-admin.module.ts')
s = p.read_text()
pairs = [
    ("import { ConversationOffers } from './conversation-offers.js';\n",
     "import { ConversationOffers } from './conversation-offers.js';\nimport { EvalRunsController } from './eval/eval-runs.controller.js';\nimport { EvalRuns } from './eval/eval-runs.js';\n"),
    ("    TestChatController,\n  ],\n  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers, TestChatTurns],",
     "    TestChatController,\n    EvalRunsController,\n  ],\n  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers, TestChatTurns, EvalRuns],"),
    (" * offers the AI showed a conversation (part 7) for every manager: each controller says who.",
     " * offers the AI showed a conversation (part 7) for every manager: each controller says who. The\n * runs of the check (stage 10, part 10: the run itself in the worker) for administrators."),
]
for old, new in pairs:
    assert s.count(old) == 1, old[:60]
    s = s.replace(old, new)
p.write_text(s)
print('edited')
PY
```

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run apps/api/test/eval-runs-api.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5`

Expected: `types-ok`, PASS. Настоящий вывод: см. итоги части в карте этапа.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -q -m "feat(ai): /api/eval-runs starts, lists and reads the runs of the check, administrators only, one at a time, fifty kept

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Страница «AI → Проверка» и «Проверить черновик»

**Files:**
- Create: `apps/admin/src/api/eval-runs.ts`, `apps/admin/src/ai/eval-tab.tsx`, `apps/admin/src/ai/eval-tab.spec.tsx`
- Modify: `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/app.tsx`, `apps/admin/src/layout/nav.ts`, `apps/admin/src/i18n/ru-ui.ts`, `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/ai/prompts-tab.tsx`, `apps/admin/src/layout/app-layout.spec.tsx`

- [ ] **Step 1: Страница, тексты, кнопка черновика, тесты**

Создайте `apps/admin/src/api/eval-runs.ts`:

```ts
import {
  type EvalRun,
  type EvalRunList,
  EvalRunListSchema,
  EvalRunSchema,
  type EvalRunStarted,
  EvalRunStartedSchema,
  type EvalRunStartInput,
  type EvalScenarioList,
  EvalScenarioListSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The check of the AI from the panel (stage 10, part 10): administrators only. Loaded with its
 * page, and by the prompts for «Проверить черновик».
 */

/** Queues a run (202); 409 EvalRunErrorCode.busy while one is under way. */
export function startEvalRun(request: EvalRunStartInput): Promise<EvalRunStarted> {
  return apiRequest('/eval-runs', { method: 'POST', body: request, schema: EvalRunStartedSchema });
}

/** The kept runs, newest first, without their dialogues. */
export function listEvalRuns(signal?: AbortSignal): Promise<EvalRunList> {
  return apiRequest('/eval-runs', { schema: EvalRunListSchema, signal });
}

/** One run with its dialogues. */
export function getEvalRun(id: string, signal?: AbortSignal): Promise<EvalRun> {
  return apiRequest(`/eval-runs/${encodeURIComponent(id)}`, { schema: EvalRunSchema, signal });
}

/** The dialogues of the set. */
export function listEvalScenarios(signal?: AbortSignal): Promise<EvalScenarioList> {
  return apiRequest('/eval-runs/scenarios', { schema: EvalScenarioListSchema, signal });
}
```

Создайте `apps/admin/src/ai/eval-tab.tsx`:

```tsx
import {
  EVAL_RUN_DEFAULT_BUDGET_USD,
  EVAL_RUN_MAX_BUDGET_USD,
  EVAL_RUN_POLL_MS,
  EVAL_VIOLATION_CODES,
  type EvalRun,
  EvalRunErrorCode,
  type EvalRunScenario,
  type EvalRunStatus,
  type EvalRunSummary,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Paper,
  Progress,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { getEvalRun, listEvalRuns, listEvalScenarios, startEvalRun } from '../api/eval-runs.js';
import { formatDateTime } from '../format.js';
import { dollars } from './ai-text.js';

/** The runs and each run under it: a start refreshes them all. */
export const EVAL_RUNS_KEY = ['eval-runs'] as const;
const EVAL_SCENARIOS_KEY = ['eval-scenarios'] as const;

const unfinished = (run: { status: EvalRunStatus } | undefined): boolean =>
  run !== undefined && (run.status === 'queued' || run.status === 'running');

/** The name of a code of a check in Russian; a code the panel does not know, as it is. */
export function violationName(code: string, t: TFunction): string {
  const known = EVAL_VIOLATION_CODES.find((found) => found === code);
  return known === undefined ? code : `${t(`ai.eval.codes.${known}`)} (${code})`;
}

const STATUS_COLORS: Record<EvalRunStatus, string> = {
  queued: 'gray',
  running: 'blue',
  done: 'green',
  failed: 'red',
  stopped: 'yellow',
};

/** The busy refusal in plain words, any other error as the panel says it. */
function startError(error: unknown, t: TFunction): string {
  return isApiRequestError(error, EvalRunErrorCode.busy)
    ? t('ai.eval.busy')
    : errorMessage(error, t);
}

/**
 * The check of the AI (stage 10, part 10): the test dialogues of `ai-eval` started by a button and
 * run by the worker — the whole set or the chosen ones, under a ceiling of spending; the run under
 * way with its progress (asked again every EVAL_RUN_POLL_MS); the outcome — clean of all, the cost,
 * the violations by code, the dialogues with their failed steps; and the history of the runs, each
 * against the one before.
 */
export function EvalTab() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const runs = useQuery({
    queryKey: EVAL_RUNS_KEY,
    queryFn: ({ signal }) => listEvalRuns(signal),
    refetchInterval: (query) =>
      query.state.data?.runs.some((run) => unfinished(run)) === true ? EVAL_RUN_POLL_MS : false,
  });
  const [chosen, setChosen] = useState<string | undefined>();
  const list = runs.data?.runs ?? [];
  const shown = chosen ?? list[0]?.id;
  return (
    <Stack>
      <StartForm
        busy={list.some((run) => unfinished(run))}
        onStarted={(id) => {
          setChosen(id);
          void client.invalidateQueries({ queryKey: EVAL_RUNS_KEY });
        }}
      />
      {runs.error && (
        <Alert color="red" role="alert">
          {errorMessage(runs.error, t)}
        </Alert>
      )}
      {shown !== undefined && <RunDetail key={shown} id={shown} />}
      {runs.data !== undefined && <History runs={list} shown={shown} onShow={setChosen} />}
    </Stack>
  );
}

function StartForm({ busy, onStarted }: { busy: boolean; onStarted: (id: string) => void }) {
  const { t } = useTranslation();
  const scenarios = useQuery({
    queryKey: EVAL_SCENARIOS_KEY,
    queryFn: ({ signal }) => listEvalScenarios(signal),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [mode, setMode] = useState<'all' | 'chosen'>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [budget, setBudget] = useState<number | string>(EVAL_RUN_DEFAULT_BUDGET_USD);
  const start = useMutation({
    mutationFn: startEvalRun,
    onSuccess: (started) => onStarted(started.id),
  });
  const all = scenarios.data?.scenarios ?? [];
  const needle = search.trim().toLocaleLowerCase('ru');
  const found =
    needle === ''
      ? all
      : all.filter(
          (scenario) =>
            scenario.id.toLocaleLowerCase('ru').includes(needle) ||
            scenario.first.toLocaleLowerCase('ru').includes(needle),
        );
  const budgetUsd = typeof budget === 'number' ? budget : Number.NaN;
  const budgetOk =
    Number.isFinite(budgetUsd) && budgetUsd > 0 && budgetUsd <= EVAL_RUN_MAX_BUDGET_USD;
  const canStart = !busy && budgetOk && (mode === 'all' || picked.length > 0);

  return (
    <Paper withBorder p="md">
      <Stack>
        <Text size="sm">{t('ai.eval.hint', { count: all.length })}</Text>
        <SegmentedControl
          aria-label={t('ai.eval.which')}
          value={mode}
          onChange={(value) => setMode(value === 'chosen' ? 'chosen' : 'all')}
          data={[
            { value: 'all', label: t('ai.eval.all', { count: all.length }) },
            { value: 'chosen', label: t('ai.eval.chosen', { count: picked.length }) },
          ]}
        />
        {mode === 'chosen' && (
          <Stack gap="xs">
            <TextInput
              label={t('ai.eval.search')}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <ScrollArea.Autosize mah={280}>
              <Stack gap={4}>
                {found.map((scenario) => (
                  <Checkbox
                    key={scenario.id}
                    label={`${scenario.id} — ${scenario.first}`}
                    checked={picked.includes(scenario.id)}
                    onChange={(event) => {
                      const on = event.currentTarget.checked;
                      setPicked((was) =>
                        on ? [...was, scenario.id] : was.filter((id) => id !== scenario.id),
                      );
                    }}
                  />
                ))}
              </Stack>
            </ScrollArea.Autosize>
          </Stack>
        )}
        <NumberInput
          label={t('ai.eval.budget')}
          description={t('ai.eval.budgetHint', { max: EVAL_RUN_MAX_BUDGET_USD })}
          value={budget}
          onChange={setBudget}
          min={0.01}
          max={EVAL_RUN_MAX_BUDGET_USD}
          step={0.5}
          decimalScale={2}
          w={260}
        />
        {busy && (
          <Text size="sm" c="dimmed">
            {t('ai.eval.running')}
          </Text>
        )}
        {start.error && (
          <Alert color="red" role="alert">
            {startError(start.error, t)}
          </Alert>
        )}
        <Group>
          <Button
            onClick={() => start.mutate({ scenarios: mode === 'all' ? [] : picked, budgetUsd })}
            disabled={!canStart}
            loading={start.isPending}
          >
            {t('ai.eval.start')}
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}

/** Who, how and with what a run went. */
function runLine(run: EvalRun, t: TFunction): string {
  return [
    run.startedBy ?? t('ai.eval.nobody'),
    run.scenarioIds.length === 0
      ? t('ai.eval.wholeSet')
      : t('ai.eval.some', { count: run.scenarioIds.length }),
    run.model === null ? null : `${run.model} · ${run.effort ?? ''}`,
    t('ai.eval.ceiling', { budget: dollars(run.budgetUsd) }),
    run.draftKey === null ? null : t('ai.eval.draft', { key: run.draftKey }),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

function RunDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const run = useQuery({
    queryKey: [...EVAL_RUNS_KEY, id],
    queryFn: ({ signal }) => getEvalRun(id, signal),
    refetchInterval: (query) => (unfinished(query.state.data) ? EVAL_RUN_POLL_MS : false),
  });
  if (run.error) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(run.error, t)}
      </Alert>
    );
  }
  const data = run.data;
  if (data === undefined) return null;
  return (
    <Paper withBorder p="md">
      <Stack>
        <Group justify="space-between">
          <Title order={3}>{t('ai.eval.runTitle', { at: formatDateTime(data.createdAt) })}</Title>
          <Badge color={STATUS_COLORS[data.status]}>{t(`ai.eval.status.${data.status}`)}</Badge>
        </Group>
        <Text size="sm" c="dimmed">
          {runLine(data, t)}
        </Text>
        {unfinished(data) ? (
          <>
            <Progress
              value={data.total === 0 ? 0 : (100 * data.done) / data.total}
              aria-label={t('ai.eval.progressLabel')}
            />
            <Text>
              {t('ai.eval.progress', {
                done: data.done,
                total: data.total,
                cost: dollars(data.costUsd),
              })}
            </Text>
          </>
        ) : (
          <Outcome run={data} />
        )}
      </Stack>
    </Paper>
  );
}

/** The codes of the dialogues, each counted once a dialogue, most first. */
function violationCounts(results: readonly EvalRunScenario[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const result of results) {
    for (const code of new Set(result.violations)) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts].sort((one, other) => other[1] - one[1]);
}

function Outcome({ run }: { run: EvalRun }) {
  const { t } = useTranslation();
  const counts = violationCounts(run.results);
  const problems = run.results.filter((result) => !result.clean && !result.skipped);
  const skipped = run.results.filter((result) => result.skipped).length;
  return (
    <>
      <Text fw={700} size="lg">
        {t('ai.eval.clean', { clean: run.clean ?? 0, total: run.total })}
      </Text>
      <Text>{t('ai.eval.cost', { cost: dollars(run.costUsd) })}</Text>
      {run.status === 'stopped' && (
        <Alert color="yellow">{t('ai.eval.stopped', { skipped })}</Alert>
      )}
      {run.status === 'failed' && (
        <Alert color="red">{t('ai.eval.failed', { error: run.error ?? '' })}</Alert>
      )}
      {counts.length > 0 && (
        <Table aria-label={t('ai.eval.violations')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('ai.eval.violation')}</Table.Th>
              <Table.Th>{t('ai.eval.dialogues')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {counts.map(([code, dialogues]) => (
              <Table.Tr key={code}>
                <Table.Td>{violationName(code, t)}</Table.Td>
                <Table.Td>{dialogues}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {problems.map((result) => (
        <ScenarioRow key={result.id} result={result} />
      ))}
    </>
  );
}

function ScenarioRow({ result }: { result: EvalRunScenario }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const codes = [...new Set(result.violations)].map((code) => violationName(code, t)).join(', ');
  return (
    <Paper withBorder p="xs">
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">
          {t('ai.eval.scenario', { id: result.id, codes })}
          {result.failure === null ? '' : ` · ${t('ai.eval.failure', { code: result.failure })}`}
        </Text>
        <Button
          size="xs"
          variant="subtle"
          aria-expanded={open}
          aria-label={t(open ? 'ai.eval.hide' : 'ai.eval.show', { id: result.id })}
          onClick={() => setOpen((was) => !was)}
        >
          {open ? t('ai.eval.hideShort') : t('ai.eval.showShort')}
        </Button>
      </Group>
      {open && (
        <Stack gap="xs" mt="xs">
          {result.steps.length === 0 && (
            <Text size="sm" c="dimmed">
              {t('ai.eval.noSteps')}
            </Text>
          )}
          {result.steps.map((step) => (
            <Stack key={step.step} gap={2}>
              <Text size="sm" fw={600}>
                {t('ai.eval.step', {
                  step: step.step,
                  codes: step.violations.map((code) => violationName(code, t)).join(', '),
                })}
              </Text>
              <Text size="sm">{t('ai.eval.customer', { text: step.customer })}</Text>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {t('ai.eval.reply', { text: step.reply })}
              </Text>
            </Stack>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

/** A run against the one before it that came to an end: clean of all then. */
function before(runs: readonly EvalRunSummary[], at: number, t: TFunction): string {
  const run = runs[at]!;
  const earlier = runs.slice(at + 1).find((other) => other.clean !== null);
  if (run.clean === null || earlier === undefined || earlier.clean === null) return '—';
  return t('ai.eval.before', { clean: earlier.clean, total: earlier.total });
}

function History({
  runs,
  shown,
  onShow,
}: {
  runs: readonly EvalRunSummary[];
  shown: string | undefined;
  onShow: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (runs.length === 0) return <Text c="dimmed">{t('ai.eval.none')}</Text>;
  return (
    <Stack gap="xs">
      <Title order={3}>{t('ai.eval.history')}</Title>
      <Table.ScrollContainer minWidth={720}>
        <Table aria-label={t('ai.eval.history')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('ai.eval.when')}</Table.Th>
              <Table.Th>{t('ai.eval.who')}</Table.Th>
              <Table.Th>{t('ai.eval.what')}</Table.Th>
              <Table.Th>{t('ai.eval.outcome')}</Table.Th>
              <Table.Th>{t('ai.eval.compare')}</Table.Th>
              <Table.Th>{t('ai.eval.costColumn')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {runs.map((run, at) => (
              <Table.Tr
                key={run.id}
                bg={run.id === shown ? 'var(--mantine-color-blue-light)' : undefined}
              >
                <Table.Td>{formatDateTime(run.createdAt)}</Table.Td>
                <Table.Td>{run.startedBy ?? t('ai.eval.nobody')}</Table.Td>
                <Table.Td>
                  {run.scenarioIds.length === 0
                    ? t('ai.eval.wholeSet')
                    : t('ai.eval.some', { count: run.scenarioIds.length })}
                  {run.draftKey === null ? '' : ` · ${t('ai.eval.draft', { key: run.draftKey })}`}
                </Table.Td>
                <Table.Td>
                  {run.clean === null || run.status === 'failed'
                    ? t(`ai.eval.status.${run.status}`)
                    : t('ai.eval.clean', { clean: run.clean, total: run.total })}
                </Table.Td>
                <Table.Td>{before(runs, at, t)}</Table.Td>
                <Table.Td>{dollars(run.costUsd)}</Table.Td>
                <Table.Td>
                  <Button
                    size="xs"
                    variant="subtle"
                    disabled={run.id === shown}
                    aria-label={t('ai.eval.open', { at: formatDateTime(run.createdAt) })}
                    onClick={() => onShow(run.id)}
                  >
                    {t('ai.eval.openShort')}
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
```

Создайте `apps/admin/src/ai/eval-tab.spec.tsx`:

```tsx
import {
  type EvalRun,
  EvalRunSummarySchema,
  PROMPT_KEYS,
  type PromptSummary,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { AT, signedIn } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const RUN = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e11';
const OLD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e12';
const OLD_AT = '2026-10-09T08:00:00.000Z';
const SCENARIOS = {
  scenarios: [
    { id: 'ru-01', language: 'ru', channel: 'whatsapp', steps: 2, first: 'Хочу в Турцию' },
    { id: 'ig-01', language: 'ru', channel: 'instagram', steps: 1, first: 'Привет из Инстаграма' },
  ],
};
const TODAY = {
  date: '2026-10-10',
  enabled: true,
  model: 'gpt-6-luna',
  effort: 'low',
  spentUsd: 0,
  dailyBudgetUsd: 5,
  budgetSpent: false,
  waiting: { noKey: 0, budget: 0 },
};

const run = (overrides: Partial<EvalRun> = {}): EvalRun => ({
  id: RUN,
  status: 'done',
  startedBy: 'Админ',
  scenarioIds: [],
  budgetUsd: 2,
  draftKey: null,
  model: 'gpt-6-luna',
  effort: 'low',
  total: 2,
  done: 2,
  clean: 1,
  costUsd: 0.012,
  error: null,
  results: [
    {
      id: 'ru-01',
      clean: true,
      violations: [],
      failure: null,
      skipped: false,
      costUsd: 0.006,
      turns: 2,
      steps: [],
    },
    {
      id: 'ru-02',
      clean: false,
      violations: ['price_not_from_tool'],
      failure: null,
      skipped: false,
      costUsd: 0.006,
      turns: 1,
      steps: [
        {
          step: 1,
          violations: ['price_not_from_tool'],
          customer: 'Сколько стоит Турция?',
          reply: 'Около 1000 долларов.',
        },
      ],
    },
  ],
  createdAt: AT,
  startedAt: AT,
  finishedAt: AT,
  ...overrides,
});
const RUNNING = run({
  status: 'running',
  done: 1,
  clean: null,
  costUsd: 0.006,
  finishedAt: null,
  results: [],
});

/** The runs the server gives, each with its own address. */
function serve(api: FetchMock, runs: EvalRun[]): void {
  api.on('GET', '/eval-runs', {
    status: 200,
    body: { runs: runs.map((one) => EvalRunSummarySchema.parse(one)) },
  });
  for (const one of runs) api.on('GET', `/eval-runs/${one.id}`, { status: 200, body: one });
}

/** An administrator on the page of the check. */
async function openCheck(runs: EvalRun[] = []) {
  const api = signedIn(MANAGER);
  api.on('GET', '/usage/today', { status: 200, body: TODAY });
  api.on('GET', '/eval-runs/scenarios', { status: 200, body: SCENARIOS });
  serve(api, runs);
  const { user } = renderApp('/ai/eval');
  await screen.findByRole('button', { name: 'Проверить на тестовых диалогах' });
  return { api, user };
}

const posts = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'POST /api/eval-runs');

describe('the check of the AI from the panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts a run of the whole set with its ceiling, shows its progress, then its outcome by code', async () => {
    const { api, user } = await openCheck();
    expect(await screen.findByText('Прогонов ещё не было.')).toBeInTheDocument();
    expect(
      screen.getByText(/клиентам, поставщикам, в WhatsApp и Instagram ничего не уходит/),
    ).toBeInTheDocument();
    api.on('POST', '/eval-runs', () => {
      serve(api, [RUNNING]);
      return { status: 202, body: { id: RUN, status: 'queued' } };
    });

    const budget = screen.getByRole('textbox', { name: 'Потолок расхода, USD' });
    await user.clear(budget);
    await user.type(budget, '1.5');
    await user.click(screen.getByRole('button', { name: 'Проверить на тестовых диалогах' }));

    expect(await screen.findByText('Пройдено 1 из 2 · $0,006')).toBeInTheDocument();
    expect(posts(api)[0]?.body).toEqual({ scenarios: [], budgetUsd: 1.5 });
    expect(screen.getByRole('button', { name: 'Проверить на тестовых диалогах' })).toBeDisabled();
    expect(screen.getByText('Прогон идёт — новый можно запустить после него.')).toBeInTheDocument();

    serve(api, [run()]);
    expect(
      (await screen.findAllByText('Чисто 1 из 2', {}, { timeout: 8_000 })).length,
    ).toBeGreaterThan(0);
    expect(
      await screen.findByText('Стоимость: $0,012', {}, { timeout: 8_000 }),
    ).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Нарушения по кодам' });
    expect(within(table).getByText('Цена не из поиска (price_not_from_tool)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать шаги ru-02' }));
    expect(screen.getByText('Клиент: Сколько стоит Турция?')).toBeInTheDocument();
    expect(screen.getByText('Бот: Около 1000 долларов.')).toBeInTheDocument();
  }, 15_000);

  it('runs the chosen dialogues only, found by a search', async () => {
    const { api, user } = await openCheck();
    api.on('POST', '/eval-runs', { status: 202, body: { id: RUN, status: 'queued' } });

    await user.click(screen.getByText('Выбранные (0)'));
    expect(screen.getByRole('button', { name: 'Проверить на тестовых диалогах' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Поиск диалога' }), 'инстаграм');
    expect(screen.queryByRole('checkbox', { name: /ru-01/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'ig-01 — Привет из Инстаграма' }));
    await user.click(screen.getByRole('button', { name: 'Проверить на тестовых диалогах' }));

    await waitFor(() =>
      expect(posts(api)[0]?.body).toEqual({ scenarios: ['ig-01'], budgetUsd: 2 }),
    );
  });

  it('shows the history, each run against the one before, and opens an earlier run', async () => {
    const { user } = await openCheck([
      run(),
      run({
        id: OLD,
        createdAt: OLD_AT,
        clean: 0,
        startedBy: 'Другой',
        draftKey: 'system.sales',
        results: [],
      }),
    ]);
    const history = await screen.findByRole('table', { name: 'История прогонов' });
    expect(within(history).getByText('было 0 из 2')).toBeInTheDocument();
    expect(within(history).getByText(/Черновик system\.sales/)).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: `Прогон ${formatDateTime(AT)}` }),
    ).toBeInTheDocument();

    await user.click(
      within(history).getByRole('button', { name: `Открыть прогон ${formatDateTime(OLD_AT)}` }),
    );

    expect(
      await screen.findByRole('heading', { name: `Прогон ${formatDateTime(OLD_AT)}` }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Чисто 0 из 2').length).toBe(2);
  });

  it('says plainly that a run is under way when the server refuses a second', async () => {
    const { api, user } = await openCheck();
    api.on('POST', '/eval-runs', {
      status: 409,
      body: { statusCode: 409, code: 'EVAL_RUN_BUSY', message: 'busy' },
    });

    await user.click(screen.getByRole('button', { name: 'Проверить на тестовых диалогах' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Прогон уже идёт — дождитесь его конца',
    );
  });

  it('checks the draft of a prompt from its edit, without saving it', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/usage/today', { status: 200, body: TODAY });
    const prompt = (key: (typeof PROMPT_KEYS)[number]): PromptSummary => ({
      key,
      versions: 1,
      active: {
        key,
        version: 1,
        active: true,
        content: `Текст ${key}`,
        length: 10,
        createdAt: AT,
        createdBy: null,
      },
    });
    api.on('GET', '/prompts', { status: 200, body: { prompts: PROMPT_KEYS.map(prompt) } });
    api.on('POST', '/eval-runs', { status: 202, body: { id: RUN, status: 'queued' } });
    const { user } = renderApp('/ai/prompts');
    const sales = await screen.findByRole('region', { name: 'Правила продаж' });
    await user.click(within(sales).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить: Правила продаж' });
    const check = within(dialog).getByRole('button', { name: 'Проверить черновик' });
    expect(check).toBeDisabled();

    await user.type(within(dialog).getByRole('textbox', { name: 'Текст' }), ' и ещё');
    await user.click(check);

    expect(await within(dialog).findByText(/Проверка черновика запущена/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Открыть «Проверку»' })).toHaveAttribute(
      'href',
      '/ai/eval',
    );
    expect(posts(api)[0]?.body).toEqual({
      scenarios: [],
      budgetUsd: 2,
      prompt: { key: 'system.sales', content: 'Текст system.sales и ещё' },
    });
    expect(
      api.calls().some((call) => call.route === 'POST /api/prompts/system.sales/versions'),
    ).toBe(false);
  });
});
```

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/pages/ai-page.tsx', [
    ("/** The test chat (stage 6, part 5b): the same, a file of its own. */\n",
     "/** The check of the AI (stage 10, part 10): the same, a file of its own. */\nconst EvalTab = lazySection(() => import('../ai/eval-tab.js').then((module) => module.EvalTab));\n/** The test chat (stage 6, part 5b): the same, a file of its own. */\n"),
    ("export function AiSettingsPage() {",
     """/** The check of the AI on the test dialogues (stage 10, part 10). */
export function AiEvalPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiEval')} description={t('ai.eval.intro')}>
      <Loading>
        <EvalTab />
      </Loading>
    </Page>
  );
}

export function AiSettingsPage() {"""),
])
edit('apps/admin/src/app.tsx', [
    ("const AiSettingsPage = lazySection(() =>",
     "const AiEvalPage = lazySection(() =>\n  import('./pages/ai-page.js').then((module) => module.AiEvalPage),\n);\nconst AiSettingsPage = lazySection(() =>"),
    ('          <Route path="test-chat" element={<AiTestChatPage />} />\n',
     '          <Route path="test-chat" element={<AiTestChatPage />} />\n          <Route path="eval" element={<AiEvalPage />} />\n'),
])
edit('apps/admin/src/layout/nav.ts', [
    ("  | 'aiTestChat'\n", "  | 'aiTestChat'\n  | 'aiEval'\n"),
    ("      { to: '/ai/test-chat', label: 'aiTestChat', icon: IconMessageChatbot },\n",
     "      { to: '/ai/test-chat', label: 'aiTestChat', icon: IconMessageChatbot },\n      { to: '/ai/eval', label: 'aiEval', icon: IconChecklist },\n"),
])
p = Path('apps/admin/src/layout/nav.ts')
s = p.read_text()
old = "  IconChartBar,\n"
assert s.count(old) == 1
p.write_text(s.replace(old, old + "  IconChecklist,\n"))
edit('apps/admin/src/i18n/ru-ui.ts', [
    ("    aiTestChat: 'Тестовый чат',\n", "    aiTestChat: 'Тестовый чат',\n    aiEval: 'Проверка',\n"),
])
edit('apps/admin/src/layout/app-layout.spec.tsx', [
    ("      '/ai/test-chat',\n", "      '/ai/test-chat',\n      '/ai/eval',\n"),
])
edit('apps/admin/src/i18n/ru-ai.ts', [
    ("    save: 'Сохранить новую версию',\n",
     "    save: 'Сохранить новую версию',\n    checkDraft: 'Проверить черновик',\n    draftStarted:\n      'Проверка черновика запущена: весь набор тестовых диалогов с этим текстом, потолок $2. Текст не сохранён.',\n    draftOpen: 'Открыть «Проверку»',\n"),
    ("  testChat: {\n", """  eval: {
    intro:
      'Тестовые диалоги AI с действующими промптами и настройками — чтобы сравнить поведение до и после правки.',
    hint: 'В наборе {{count}} выдуманных диалогов; AI отвечает в них так же, как клиентам, но клиентам, поставщикам, в WhatsApp и Instagram ничего не уходит. Полный прогон идёт около 30–60 минут и стоит около $0,1–0,3; в дневной бюджет AI и в «Расход» не входит.',
    which: 'Какие диалоги',
    all: 'Весь набор ({{count}})',
    chosen: 'Выбранные ({{count}})',
    search: 'Поиск диалога',
    budget: 'Потолок расхода, USD',
    budgetHint: 'Прогон остановится, когда потратит столько; не больше {{max}}',
    start: 'Проверить на тестовых диалогах',
    running: 'Прогон идёт — новый можно запустить после него.',
    busy: 'Прогон уже идёт — дождитесь его конца',
    runTitle: 'Прогон {{at}}',
    nobody: 'учётная запись удалена',
    wholeSet: 'весь набор',
    some: 'выбрано: {{count}}',
    ceiling: 'потолок {{budget}}',
    draft: 'Черновик {{key}}',
    progressLabel: 'Пройдено диалогов',
    progress: 'Пройдено {{done}} из {{total}} · {{cost}}',
    clean: 'Чисто {{clean}} из {{total}}',
    cost: 'Стоимость: {{cost}}',
    stopped: 'Остановлен на потолке расхода: не пройдено диалогов — {{skipped}}.',
    failed: 'Прогон прерван ({{error}}). Запустите снова.',
    violations: 'Нарушения по кодам',
    violation: 'Нарушение',
    dialogues: 'Диалогов',
    scenario: '{{id}}: {{codes}}',
    failure: 'сбой {{code}}',
    show: 'Показать шаги {{id}}',
    hide: 'Скрыть шаги {{id}}',
    showShort: 'Показать',
    hideShort: 'Скрыть',
    noSteps: 'Текстов шагов нет: ход не дал ответа.',
    step: 'Шаг {{step}}: {{codes}}',
    customer: 'Клиент: {{text}}',
    reply: 'Бот: {{text}}',
    none: 'Прогонов ещё не было.',
    history: 'История прогонов',
    when: 'Когда',
    who: 'Кто',
    what: 'Что',
    outcome: 'Итог',
    compare: 'Прошлый',
    before: 'было {{clean}} из {{total}}',
    costColumn: 'Стоимость',
    open: 'Открыть прогон {{at}}',
    openShort: 'Открыть',
    status: {
      queued: 'В очереди',
      running: 'Идёт',
      done: 'Готов',
      failed: 'Сбой',
      stopped: 'Остановлен по потолку',
    },
    // By the code of a check (EVAL_VIOLATION_CODES of @amin/contracts).
    codes: {
      price_not_from_tool: 'Цена не из поиска',
      offer_not_shown: 'Вариант, которого клиент не видел',
      search_missing: 'Не искал туры',
      search_unexpected: 'Искал туры без нужды',
      lead_missing: 'Не создал заявку',
      lead_unexpected: 'Заявка без согласия клиента',
      price_accepted_for_customer: 'Сам согласился с ценой за клиента',
      lead_unknown_offer: 'Заявка на неизвестный вариант',
      handoff_missing: 'Не передал менеджеру',
      handoff_unexpected: 'Передал менеджеру без нужды',
      variants_missing: 'Не показал варианты номеров',
      variants_unexpected: 'Варианты номеров без нужды',
      list_missing: 'Нет списка вариантов',
      list_numbers: 'Неверные номера в списке',
      list_links: 'Неверные ссылки в списке',
      link_in_reply: 'Ссылка в тексте ответа',
      knowledge_missing: 'Не заглянул в базу знаний',
      knowledge_miss: 'Не нашёл ответ в базе знаний',
      fact_missing: 'Не назвал нужное',
      said_forbidden: 'Сказал запрещённое',
      language: 'Не на языке клиента',
      reply_too_long: 'Слишком длинный ответ',
      hotel_info_missing: 'Не взял описание отеля',
      room_photos_missing: 'Не отправил фото номеров',
      style_lines: 'Длинная строка или две фразы в строке',
      markup_in_reply: 'Разметка в ответе',
      hotel_search_missing: 'Не искал туры в названный отель',
      destinations_missing: 'Не подсказал направления',
      new_year_missed: 'Не учёл Новый год',
      departure_not_told: 'Не сказал, что вылет из другого города',
      choice_missing: 'Не выбрал варианты сам',
      choice_unexpected: 'Выбирал варианты без нужды',
      list_choice: 'В списке не те варианты',
      label_in_reply: 'Служебная метка в ответе',
      direction_missing: 'Не спросил направление в стране',
      direction_unexpected: 'Спросил направление без нужды',
      departure_missing: 'Не искал из города, на который согласился клиент',
      budget_missing: 'Не передал бюджет в поиск',
      budget_unexpected: 'Бюджет в поиске без нужды',
      turn_failed: 'Ход без ответа',
    } satisfies Record<EvalViolationCode, string>,
  },
  testChat: {
"""),
])
p = Path('apps/admin/src/i18n/ru-ai.ts')
s = p.read_text()
p.write_text("import type { EvalViolationCode } from '@amin/contracts';\n\n" + s)

edit('apps/admin/src/ai/prompts-tab.tsx', [
    ("import {\n  PROMPT_CONTENT_MAX,\n", "import {\n  EVAL_RUN_DEFAULT_BUDGET_USD,\n  EvalRunErrorCode,\n  PROMPT_CONTENT_MAX,\n"),
    ("import {\n  Alert,\n  Badge,\n", "import {\n  Alert,\n  Anchor,\n  Badge,\n"),
    ("import { IconShieldCheck } from '@tabler/icons-react';\n",
     "import { IconShieldCheck } from '@tabler/icons-react';\nimport { useMutation } from '@tanstack/react-query';\n"),
    ("import { useTranslation } from 'react-i18next';\nimport { isApiRequestError } from '../api/client.js';\nimport { errorMessage } from '../api/error-message.js';\n",
     "import { useTranslation } from 'react-i18next';\nimport { Link } from 'react-router';\nimport { isApiRequestError } from '../api/client.js';\nimport { errorMessage } from '../api/error-message.js';\nimport { startEvalRun } from '../api/eval-runs.js';\n"),
    ("  const unchanged = content === start.content;\n  const unchangedId = useId();\n",
     "  const unchanged = content === start.content;\n  const unchangedId = useId();\n  // The draft checked on the test dialogues without a version (stage 10, part 10).\n  const draft = useMutation({ mutationFn: startEvalRun });\n  const draftable =\n    !unchanged && content.trim() !== '' && content.length <= PROMPT_CONTENT_MAX;\n"),
    ("""          {add.error && (
            <Alert color="red" role="alert">
              {editErrorMessage(add.error, t)}
            </Alert>
          )}
""", """          {add.error && (
            <Alert color="red" role="alert">
              {editErrorMessage(add.error, t)}
            </Alert>
          )}
          {draft.isSuccess && (
            <Alert color="blue">
              {t('ai.prompts.draftStarted')}{' '}
              <Anchor component={Link} to="/ai/eval">
                {t('ai.prompts.draftOpen')}
              </Anchor>
            </Alert>
          )}
          {draft.error && (
            <Alert color="red" role="alert">
              {isApiRequestError(draft.error, EvalRunErrorCode.busy)
                ? t('ai.eval.busy')
                : errorMessage(draft.error, t)}
            </Alert>
          )}
"""),
    ("""            <Button variant="default" onClick={onClose}>
              {t('ai.cancel')}
            </Button>
            <Button
              type="submit"
              loading={add.isPending}""", """            <Button variant="default" onClick={onClose}>
              {t('ai.cancel')}
            </Button>
            <Button
              variant="default"
              disabled={!draftable}
              loading={draft.isPending}
              onClick={() =>
                draft.mutate({
                  scenarios: [],
                  budgetUsd: EVAL_RUN_DEFAULT_BUDGET_USD,
                  prompt: { key: prompt.key, content },
                })
              }
            >
              {t('ai.prompts.checkDraft')}
            </Button>
            <Button
              type="submit"
              loading={add.isPending}"""),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/ai/eval-tab.tsx apps/admin/src/ai/eval-tab.spec.tsx apps/admin/src/ai/prompts-tab.tsx apps/admin/src/i18n/ru-ai.ts >/dev/null && echo formatted
```

Expected: `edited`, `formatted`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm --filter @amin/admin exec vitest run src/ai/eval-tab.spec.tsx src/layout/app-layout.spec.tsx src/pages/ai-prompts.spec.tsx 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5`

Expected: `types-ok`, PASS. Настоящий вывод: см. итоги части в карте этапа.

- [ ] **Step 3: Коммит**

```bash
git add apps/admin/src
git commit -q -m "feat(admin): the page «AI → Проверка» starts the test dialogues, shows the progress, the outcome by code and the history; «Проверить черновик» in the edit of a prompt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Проверки и документы

- [ ] **Step 1: Проверка — один раз**

Run: `pnpm typecheck 2>&1 | tail -3; pnpm exec eslint <изменённые файлы>; pnpm exec prettier --check <изменённые файлы>; pnpm --filter @amin/admin exec vitest run 2>&1 | tail -5; pnpm build 2>&1 | tail -3`

Expected: типы чисты, eslint и prettier чисты, все тесты админки проходят, сборка без ошибок. Настоящий вывод — в итогах части карты этапа.

- [ ] **Step 2: Карта этапа**

Строка части 10 в таблицу «Части», итоги части и переносы в `README.md` этой папки.

- [ ] **Step 3: Коммит**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10
git commit -q -m "docs: stage 10 part 10 — the check of the AI from the panel: the plan, the map of the stage and the results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
