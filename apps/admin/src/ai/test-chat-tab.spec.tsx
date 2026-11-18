import {
  type AiToday,
  PROMPT_KEYS,
  type PromptSummary,
  type TestChatTurn,
  type UsageResponse,
} from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const TURN_1 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const TURN_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
const OFFER_1 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';
const OFFER_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f22';
const SHOWN = [
  { number: 1, offerId: OFFER_1 },
  { number: 2, offerId: OFFER_2 },
];
const TODAY: AiToday = {
  date: '2026-10-27',
  enabled: false,
  model: 'gpt-6-luna',
  effort: 'low',
  spentUsd: 0.01,
  dailyBudgetUsd: 5,
  budgetSpent: false,
  waiting: { noKey: 0, budget: 0 },
};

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

/** A finished turn with a search in its report. */
const done = (id: string, reply: string, overrides: Partial<TestChatTurn> = {}): TestChatTurn => ({
  id,
  status: 'done',
  reply,
  error: null,
  report: {
    model: 'gpt-6-luna',
    effort: 'low',
    promptVersions: { 'system.role': 2, 'system.agency': 3 },
    steps: 2,
    inputTokens: 5_200,
    cacheReadTokens: 4_000,
    cacheWriteTokens: 0,
    outputTokens: 140,
    reasoningTokens: 60,
    costUsd: 0.00059,
    durationMs: 4_200,
    language: 'ru',
    tools: [
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        error: null,
        durationMs: 1_500,
        summary: { status: 'found', found: 2, partial: false, offers: ['№1', '№2'] },
      },
    ],
    handoff: null,
  },
  shown: SHOWN,
  createdAt: AT,
  finishedAt: AT,
  ...overrides,
});

/** An administrator in the «AI» section, on the tab of the test chat. */
async function openTestChat(): Promise<{
  api: FetchMock;
  user: ReturnType<typeof renderApp>['user'];
}> {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', { status: 200, body: { prompts: PROMPT_KEYS.map(prompt) } });
  api.on('GET', '/usage/today', { status: 200, body: TODAY });
  const { user } = renderApp('/ai/test-chat');
  await screen.findByText(/Напишите первое сообщение/);
  return { api, user };
}

const posts = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'POST /api/test-chat/turns');

describe('the test chat of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the message as the customer, shows the reply and what the AI did, and carries the history on', async () => {
    const { api, user } = await openTestChat();
    const ids = [TURN_1, TURN_2];
    api.on('POST', '/test-chat/turns', () => ({
      status: 202,
      body: { id: ids.shift(), status: 'queued' },
    }));
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, 'Нашёл 2 варианта: №1 и №2'),
    });
    api.on('GET', `/test-chat/turns/${TURN_2}`, {
      status: 200,
      body: done(TURN_2, 'Заявка оформлена.', {
        report: {
          ...done(TURN_2, '').report!,
          tools: [
            {
              step: 1,
              name: 'create_lead',
              status: 'ok',
              error: null,
              durationMs: 20,
              summary: { simulated: true, status: 'created', offer: '№1', customerName: 'Асан' },
            },
          ],
          handoff: { reason: 'lead', offer: '№1', customerName: 'Асан', again: false },
        },
      }),
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Хочу в Турцию');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Нашёл 2 варианта: №1 и №2')).toBeInTheDocument();
    expect(posts(api)[0]?.body).toEqual({
      messages: [{ author: 'customer', text: 'Хочу в Турцию', voice: false }],
      shown: [],
    });
    expect(screen.getByText('Хочу в Турцию')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Сообщение клиента' })).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Что сделал AI' }));
    expect(screen.getByText('Поиск туров: найдено, вариантов 2 (№1, №2)')).toBeInTheDocument();
    expect(screen.getByText('Промпты: system.role v2, system.agency v3')).toBeInTheDocument();
    expect(screen.getByText(/^Запросов к модели: 2 ·/)).toBeInTheDocument();
    expect(screen.getByText(/\$0,0006 · 4,2 с$/)).toBeInTheDocument();
    expect(screen.getByText('Язык клиента: русский')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Беру №1, Асан');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Заявка оформлена.')).toBeInTheDocument();
    expect(posts(api)[1]?.body).toEqual({
      messages: [
        { author: 'customer', text: 'Хочу в Турцию', voice: false },
        { author: 'ai', text: 'Нашёл 2 варианта: №1 и №2', voice: false },
        { author: 'customer', text: 'Беру №1, Асан', voice: false },
      ],
      shown: SHOWN,
    });
    // The first report stays open («Скрыть»): the last «Что сделал AI» is the second reply's.
    await user.click(screen.getAllByRole('button', { name: 'Что сделал AI' }).at(-1)!);
    expect(
      screen.getByText(
        'Заявка (симулировано, у поставщика не перепроверялось): №1, имя Асан — created',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('AI создал бы заявку на №1 (имя: Асан) — дальше отвечал бы менеджер.'),
    ).toBeInTheDocument();
  });

  it('sends the message on Enter, as the button does', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, 'Нашёл 2 варианта: №1 и №2'),
    });
    const field = screen.getByRole('textbox', { name: 'Сообщение клиента' });
    expect(field).toHaveAttribute(
      'placeholder',
      'Напишите как клиент — Enter отправляет, Shift+Enter — новая строка',
    );

    await user.type(field, 'Хочу в Турцию{Enter}');

    expect(await screen.findByText('Нашёл 2 варианта: №1 и №2')).toBeInTheDocument();
    expect(posts(api).map((call) => call.body)).toEqual([
      { messages: [{ author: 'customer', text: 'Хочу в Турцию', voice: false }], shown: [] },
    ]);
  });

  it('starts a new line on Shift+Enter, and sends nothing empty or composing on Enter', async () => {
    const { api, user } = await openTestChat();
    const field = screen.getByRole('textbox', { name: 'Сообщение клиента' });

    await user.type(field, '   {Enter}');
    expect(field).toHaveValue('   ');
    await user.clear(field);
    await user.type(field, 'Первая{Shift>}{Enter}{/Shift}вторая');
    expect(field).toHaveValue('Первая\nвторая');
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });

    expect(field).toHaveValue('Первая\nвторая');
    expect(posts(api)).toEqual([]);
  });

  it('waits while the turn runs, asking again, and marks a voice message', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    let polls = 0;
    api.on('GET', `/test-chat/turns/${TURN_1}`, () => ({
      status: 200,
      body:
        (polls += 1) === 1
          ? done(TURN_1, '', { status: 'running', reply: null, report: null, finishedAt: null })
          : done(TURN_1, 'Понял, голосовое.'),
    }));

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Тур в Турцию');
    await user.click(screen.getByRole('checkbox', { name: 'Голосовое (расшифровка)' }));
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('status')).toHaveTextContent('AI отвечает…');
    expect(screen.getByRole('button', { name: 'Начать заново' })).toBeDisabled();
    expect(posts(api)[0]?.body).toEqual({
      messages: [{ author: 'customer', text: 'Тур в Турцию', voice: true }],
      shown: [],
    });
    expect(
      await screen.findByText('Понял, голосовое.', {}, { timeout: 3_000 }),
    ).toBeInTheDocument();
    expect(polls).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('голосовое, расшифровка')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Голосовое (расшифровка)' })).not.toBeChecked();
  });

  it('shows a failure of the turn with its code, and starts afresh', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, '', {
        status: 'failed',
        reply: null,
        error: 'model_unavailable',
        report: null,
        shown: [],
      }),
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Привет');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('AI не ответил: model_unavailable');
    expect(screen.getByText('Привет')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Начать заново' }));

    expect(screen.queryByText('Привет')).not.toBeInTheDocument();
    expect(screen.getByText(/Напишите первое сообщение/)).toBeInTheDocument();
  });

  it('tells when a turn is still under way, and when the AI did not answer in time', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', {
      status: 409,
      body: { statusCode: 409, code: 'TEST_CHAT_BUSY', message: 'busy' },
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Привет');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Предыдущий ход ещё не закончился: подождите.',
    );

    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, '', {
        status: 'failed',
        reply: null,
        error: 'timeout',
        report: null,
        finishedAt: null,
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByText('Ответ не пришёл за 5 минут.')).toBeInTheDocument();
  });

  it('marks the passes of the test in the costs by day', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/prompts', { status: 200, body: { prompts: PROMPT_KEYS.map(prompt) } });
    api.on('GET', '/usage/today', { status: 200, body: TODAY });
    const usage: UsageResponse = {
      from: '2026-09-28',
      to: '2026-10-27',
      totalUsd: 0.003,
      days: [
        {
          date: '2026-10-27',
          model: 'gpt-6-luna',
          source: 'chat',
          runs: 1,
          inputTokens: 1_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 100,
          costUsd: 0.001,
        },
        {
          date: '2026-10-27',
          model: 'gpt-6-luna',
          source: 'test_chat',
          runs: 1,
          inputTokens: 2_000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: 200,
          costUsd: 0.002,
        },
      ],
      media: [],
    };
    api.on('GET', '/usage', { status: 200, body: usage });
    renderApp('/ai/usage');

    const days = await screen.findByRole('table', { name: 'Расход по дням' });
    const rows = within(days).getAllByRole('row', { name: /gpt-6-luna/ });
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).queryByText('тест')).toBeNull();
    expect(within(rows[1]!).getByText('тест')).toBeInTheDocument();
    await waitFor(() => expect(within(rows[1]!).getByText('2 000')).toBeInTheDocument());
  });
});
