import type { AiTrace } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const REPLY = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
const SERVICE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03';
const NOTE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e04';

const TRACE: AiTrace = {
  messageId: REPLY,
  conversationId: ID,
  runs: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
      status: 'replied',
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.000531,
      durationMs: 3_400,
      error: null,
      createdAt: AT,
      finishedAt: AT,
      reply: true,
      toolCallsRemoved: false,
      toolCalls: [
        {
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01',
          step: 1,
          name: 'search_tours',
          input: { country: 'Турция' },
          output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
          status: 'ok',
          error: null,
          durationMs: 2_100,
          createdAt: AT,
        },
      ],
    },
  ],
};

/** The trace of a reply of the AI and the notes of the system in a conversation (stage 4, part 5). */
describe('the AI in a conversation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the trace of the turn behind a reply of the AI on request', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({ id: REPLY, direction: 'out', author: 'ai', text: 'Нашёл тур', status: 'sent' }),
      message(),
    ]);
    api.on('GET', `/messages/${REPLY}/trace`, { status: 200, body: TRACE });
    const { user } = renderApp(`/conversations/${ID}`);
    const reply = await screen.findByRole('article', { name: /^AI,/ });
    const toggle = within(reply).getByRole('button', { name: 'Ход AI' });
    expect(api.calls().some((call) => call.route.endsWith('/trace'))).toBe(false);

    await user.click(toggle);

    const panel = await within(reply).findByRole('region', { name: 'Ход AI' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await within(panel).findByText('Проход 1 из 1');
    expect(within(panel).getByText('ответ поставлен')).toBeInTheDocument();
    expect(within(panel).getByText('Модель: gpt-6-luna, рассуждение: low')).toBeInTheDocument();
    expect(
      within(panel).getByText(
        'Запросов к модели: 2. Токены: вход 6 000 (из кеша 4 500, в кеш 1 000), выход 600 (рассуждение 200)',
      ),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Время: 3,4 с, стоимость: $0,000531')).toBeInTheDocument();
    expect(within(panel).getByText('Шаг 1: Поиск туров (search_tours), 2,1 с')).toBeInTheDocument();
    expect(within(panel).getByText(/"price": "1 000 USD"/)).toBeInTheDocument();

    await user.click(toggle);
    expect(within(reply).queryByRole('region')).not.toBeInTheDocument();
  });

  it('says when a message of the AI has no turn behind it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: SERVICE,
        direction: 'out',
        author: 'ai',
        text: 'Передаю менеджеру',
        status: 'sent',
      }),
    ]);
    const { user } = renderApp(`/conversations/${ID}`);
    const reply = await screen.findByRole('article', { name: /^AI,/ });

    await user.click(within(reply).getByRole('button', { name: 'Ход AI' }));

    expect(await within(reply).findByText(/нет записи хода/)).toBeInTheDocument();
  });

  it('draws a note of the system in the middle, without a status or a reply', async () => {
    const api = signedIn();
    withConversation(api, conversation({ mode: 'human' }), [
      message({
        id: NOTE,
        direction: 'out',
        author: 'system',
        text: 'Создана заявка — диалог передан менеджеру.',
        status: 'received',
      }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    const note = await screen.findByRole('article', { name: /^Система,/ });
    expect(
      within(note).getByText('Создана заявка — диалог передан менеджеру.'),
    ).toBeInTheDocument();
    expect(within(note).queryByRole('button')).not.toBeInTheDocument();
    expect(within(note).queryByText('Получено')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(screen.getByRole('article', { name: /^Клиент,/ })).getByRole('button', {
          name: 'Ответить',
        }),
      ).toBeInTheDocument(),
    );
  });
});
