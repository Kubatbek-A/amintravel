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
