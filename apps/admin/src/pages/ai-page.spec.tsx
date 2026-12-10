import {
  AI_MODELS,
  type AiToday,
  DEFAULT_AI_MODEL,
  PROMPT_KEYS,
  type PromptSummary,
  SETTING_KEYS,
  SETTINGS,
  type SettingView,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const prompt = (key: (typeof PROMPT_KEYS)[number], versions = 1): PromptSummary => ({
  key,
  versions,
  active: {
    key,
    version: versions,
    active: true,
    content: `Текст ${key}`,
    length: `Текст ${key}`.length,
    createdAt: AT,
    createdBy: versions === 1 ? null : 'Анна',
  },
});

const TODAY: AiToday = {
  date: '2026-10-10',
  enabled: true,
  model: 'gpt-6-luna',
  effort: 'low',
  spentUsd: 0.1234,
  dailyBudgetUsd: 5,
  budgetSpent: false,
  waiting: { noKey: 0, budget: 0 },
};

/** An administrator in the «AI» section, with what its tabs read. */
function admin(today: AiToday = TODAY): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', {
    status: 200,
    body: { prompts: PROMPT_KEYS.map((key) => prompt(key, key === 'system.role' ? 2 : 1)) },
  });
  api.on('GET', '/usage/today', { status: 200, body: today });
  return api;
}

describe('the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator only', async () => {
    signedIn(STAFF);
    renderApp('/ai');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Промпты' })).not.toBeInTheDocument();
  });

  it('shows every prompt with its active text, and saves a new version of one', async () => {
    const api = admin();
    api.on('POST', '/prompts/system.sales/versions', (init) => ({
      status: 201,
      body: {
        ...prompt('system.sales', 2).active,
        content: (JSON.parse(init.body as string) as { content: string }).content,
      },
    }));
    const { user } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'Промпты' }));

    const role = await screen.findByRole('region', { name: 'Роль и тон' });
    expect(within(role).getByText('Текст system.role')).toBeInTheDocument();
    expect(within(role).getByText(/^Версия 2 ·/)).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(PROMPT_KEYS.length);

    const sales = screen.getByRole('region', { name: 'Правила продаж' });
    await user.click(within(sales).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить: Правила продаж' });
    const text = within(dialog).getByRole('textbox', { name: 'Текст' });
    expect(text).toHaveValue('Текст system.sales');
    await user.clear(text);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить новую версию' }));
    expect(within(dialog).getByText(/Введите текст/)).toBeInTheDocument();

    await user.type(text, 'Сначала спроси бюджет.');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить новую версию' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/prompts/system.sales/versions')?.body,
      ).toEqual({ content: 'Сначала спроси бюджет.', baseVersion: 1 }),
    );
  });

  it('goes back to an earlier version from the history, after asking', async () => {
    const api = admin();
    api.on('GET', '/prompts/system.role/versions', {
      status: 200,
      body: {
        versions: [
          { version: 2, active: true, length: 17, createdAt: AT, createdBy: 'Анна' },
          { version: 1, active: false, length: 30, createdAt: AT, createdBy: null },
        ],
        nextBefore: null,
      },
    });
    api.on('GET', '/prompts/system.role/versions/1', {
      status: 200,
      body: { ...prompt('system.role').active, active: false, content: 'Первый текст' },
    });
    api.on('POST', '/prompts/system.role/activate', {
      status: 200,
      body: prompt('system.role').active,
    });
    const { user } = renderApp('/ai');
    const role = await screen.findByRole('region', { name: 'Роль и тон' });

    await user.click(within(role).getByRole('button', { name: 'История версий (2)' }));
    const dialog = await screen.findByRole('dialog', { name: 'История: Роль и тон' });
    await user.click(await within(dialog).findByRole('button', { name: 'Показать версию 1' }));
    expect(await within(dialog).findByText('Первый текст')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сделать действующей версию 1' }));
    await user.click(within(dialog).getByRole('button', { name: 'Да, сделать действующей' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/prompts/system.role/activate')?.body,
      ).toEqual({ version: 1 }),
    );
  });

  it('shows the models with their prices and the settings of the AI', async () => {
    const api = admin();
    api.on('GET', '/models', {
      status: 200,
      body: {
        models: AI_MODELS.map((model) => ({ ...model, efforts: [...model.efforts] })),
        defaultModel: DEFAULT_AI_MODEL,
      },
    });
    api.on('GET', '/settings', {
      status: 200,
      body: {
        settings: SETTING_KEYS.map((key): SettingView => ({
          key,
          group: SETTINGS[key].group,
          value: SETTINGS[key].default,
          default: SETTINGS[key].default,
          overridden: false,
          storedValueIgnored: false,
          input: SETTINGS[key].input,
          updatedAt: null,
          updatedBy: null,
        })),
      },
    });
    renderApp('/ai/settings');

    const models = await screen.findByRole('table', { name: 'Модели и цены' });
    const luna = within(models).getByRole('row', { name: /GPT-6 Luna/ });
    expect(within(luna).getByText('Используется')).toBeInTheDocument();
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
    // The settings of the AI in four sections; the price of the models under «Модель и расход».
    const model = await screen.findByRole('table', { name: 'Модель и расход' });
    expect(within(model).getByRole('row', { name: /Дневной предел расхода/ })).toBeInTheDocument();
    const pace = screen.getByRole('table', { name: 'Темп ответа' });
    expect(within(pace).getAllByRole('row').length).toBeGreaterThan(1);
    expect(screen.getByRole('table', { name: 'Голосовые и фото' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Ответы AI' })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Курс сома/ })).not.toBeInTheDocument();
  });

  it('shows today against the daily limit and the costs by day', async () => {
    const api = admin();
    api.on('GET', '/usage', {
      status: 200,
      body: {
        from: '2026-09-11',
        to: '2026-10-10',
        totalUsd: 0.0435,
        days: [
          {
            date: '2026-10-10',
            model: 'gpt-6-luna',
            runs: 12,
            inputTokens: 72_000,
            cacheReadTokens: 50_000,
            cacheWriteTokens: 9_000,
            outputTokens: 7_200,
            costUsd: 0.0435,
          },
          // A model's look at a photo of a hotel of Booking.com (stage 10, part 72: its mark).
          {
            date: '2026-10-10',
            model: 'gpt-6-luna',
            source: 'hotel_photo',
            runs: 30,
            inputTokens: 9_000,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            outputTokens: 600,
            costUsd: 0.006,
          },
          // A customer's question about a hotel answered in the web (stage 10, part 90: its mark).
          {
            date: '2026-10-10',
            model: 'gpt-6-luna',
            source: 'hotel_question',
            runs: 2,
            inputTokens: 3_000,
            cacheReadTokens: 0,
            cacheWriteTokens: 0,
            outputTokens: 300,
            costUsd: 0.031,
          },
        ],
      },
    });
    // The photos of the hotels shown in 30 days (stage 10, part 61; part 72 — by source).
    api.on('GET', '/hotel-photos/coverage', {
      status: 200,
      body: {
        days: 30,
        shown: 120,
        own: 4,
        ownBooking: 3,
        ownAgency: 1,
        operator: 70,
        bookingOnly: 30,
        none: 16,
      },
    });
    renderApp('/ai/usage');

    expect(await screen.findByText('Потрачено $0,1234 из $5')).toBeInTheDocument();
    expect(
      await screen.findByText('С фото 74 из 120 отелей, показанных клиентам за 30 дней'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Фото с Booking — 3, свои фото турфирмы — 1, фото туроператора — 70; без фото, только ссылка на Booking — 30, без фото и ссылки — 16.',
      ),
    ).toBeInTheDocument();
    const days = await screen.findByRole('table', { name: 'Расход по дням' });
    const [row, photos, questions] = within(days).getAllByRole('row', { name: /gpt-6-luna/ });
    expect(within(row!).getByText('72 000')).toBeInTheDocument();
    expect(within(row!).getByText('$0,0435')).toBeInTheDocument();
    expect(within(photos!).getByText('разметка фото отелей')).toBeInTheDocument();
    expect(within(photos!).getByText('$0,006')).toBeInTheDocument();
    expect(within(questions!).getByText('вопросы об отелях')).toBeInTheDocument();
  });

  it('shows the voice messages and the photos of a day apart, in the total', async () => {
    const api = admin();
    api.on('GET', '/usage', {
      status: 200,
      body: {
        from: '2026-09-11',
        to: '2026-10-10',
        totalUsd: 0.0081,
        days: [],
        media: [
          {
            date: '2026-10-10',
            kind: 'transcribe',
            model: 'gpt-transcribe',
            runs: 4,
            audioSeconds: 90,
            inputTokens: 0,
            outputTokens: 0,
            costUsd: 0.0068,
          },
          {
            date: '2026-10-10',
            kind: 'describe',
            model: 'gpt-6-luna',
            runs: 3,
            audioSeconds: 0,
            inputTokens: 9_000,
            outputTokens: 900,
            costUsd: 0.0013,
          },
        ],
      },
    });
    renderApp('/ai/usage');

    const media = await screen.findByRole('table', { name: 'Голосовые и фото по дням' });
    const voice = within(media).getByRole('row', { name: /Голосовые/ });
    expect(within(voice).getByText('gpt-transcribe')).toBeInTheDocument();
    expect(within(voice).getByText('1,5')).toBeInTheDocument();
    expect(within(voice).getByText('$0,0068')).toBeInTheDocument();
    const photos = within(media).getByRole('row', { name: /Фото/ });
    expect(within(photos).getByText('9 000')).toBeInTheDocument();
    expect(within(photos).getByText('$0,0013')).toBeInTheDocument();
    expect(screen.getByText(/: \$0,0081$/)).toBeInTheDocument();
    expect(screen.queryByText('За эти дни AI ничего не потратил.')).toBeNull();
    expect(screen.queryByRole('table', { name: 'Расход по дням' })).toBeNull();
  });

  it('tells an administrator on every page when the AI stopped answering', async () => {
    admin({ ...TODAY, spentUsd: 5.01, budgetSpent: true, waiting: { noKey: 0, budget: 3 } });
    renderApp('/');

    expect(
      await screen.findByText('AI не отвечает: дневной предел расхода исчерпан'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Диалогов ждут менеджера: 3/)).toBeInTheDocument();
    expect(screen.getByText(/«AI-ассистент» → «Настройки AI»/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть «Расход»' })).toHaveAttribute(
      'href',
      '/ai/usage',
    );
  });
});
