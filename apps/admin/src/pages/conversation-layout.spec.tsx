import type { AiTrace } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { renderAt } from '../test/deals.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const REPLY = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
const LONG = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`key${i}`, `value ${i}`]));
const TRACE: AiTrace = {
  messageId: REPLY,
  conversationId: ID,
  runs: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
      status: 'replied',
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: {},
      steps: 1,
      inputTokens: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 1,
      reasoningTokens: 0,
      costUsd: 0.0001,
      durationMs: 1_000,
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
          output: LONG,
          status: 'ok',
          error: null,
          durationMs: 100,
          createdAt: AT,
        },
      ],
    },
  ],
};

/** The conversation is one column: the header, the messages that scroll, the reply (stage 9, part 2). */
describe('the layout of a conversation', () => {
  beforeAll(() => import('./conversation-page.js'));
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lets the messages alone scroll, with no height of their own, the reply after them', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    renderApp(`/conversations/${ID}`);

    const log = await screen.findByRole('log', { name: 'Переписка' });
    expect(log.style.maxHeight).toBe('');
    expect(log.style.overflowY).toBe('auto');
    expect(log.style.flex).toContain('1');
    const column = log.closest<HTMLElement>('[data-conversation]');
    const composer = screen.getByRole('textbox', { name: 'Ответ клиенту' }).closest('form');
    expect(column).not.toBeNull();
    expect(composer?.parentElement).toBe(column);
    // The form comes after the messages in the column.
    const parts = Array.from(column!.children);
    const logPart = parts.findIndex((part) => part.contains(log));
    expect(parts.indexOf(composer!)).toBeGreaterThan(logPart);
  });

  it('shows a long JSON of the trace folded, in the conversation, without a box that scrolls', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({ id: REPLY, direction: 'out', author: 'ai', text: 'Нашёл тур', status: 'sent' }),
    ]);
    api.on('GET', `/messages/${REPLY}/trace`, { status: 200, body: TRACE });
    const { user } = renderApp(`/conversations/${ID}`);
    const reply = await screen.findByRole('article', { name: /^AI,/ });
    await user.click(within(reply).getByRole('button', { name: 'Ход AI' }));
    const panel = await within(reply).findByRole('region', { name: 'Ход AI' });

    await within(panel).findByText(/"key0": "value 0"/);
    expect(within(panel).queryByText(/"key19"/)).not.toBeInTheDocument();
    for (const element of Array.from(panel.querySelectorAll<HTMLElement>('*'))) {
      expect(element.style.overflow).not.toBe('auto');
      expect(element.style.maxHeight).toBe('');
    }
    await user.click(within(panel).getByRole('button', { name: 'Показать полностью' }));
    expect(within(panel).getByText(/"key19": "value 19"/)).toBeInTheDocument();
  });

  it('keeps the rare actions in the menu «⋯», the erasure among them for an administrator', async () => {
    const api = signedIn(MANAGER);
    withConversation(api, conversation(), [message()]);
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Ещё действия' }));

    expect(screen.getByRole('menuitem', { name: 'Удалить данные клиента' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Изменить имя' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Предложения клиенту' })).toBeInTheDocument();
  });

  it('has no erasure in the menu of a manager', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Ещё действия' }));

    expect(
      screen.queryByRole('menuitem', { name: 'Удалить данные клиента' }),
    ).not.toBeInTheDocument();
  });
});

/** Task 11: the card of a deal and its tabs are the tabs of the one card of a customer. */
describe('the card of a customer and its tabs', () => {
  beforeAll(() => import('./crm-page.js'));

  it('opens the tab the address names', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(cardRoute('history'));

    const panel = await screen.findByRole('dialog', { name: 'Клиент' });
    expect(
      await within(panel).findByRole('tab', { name: 'История', selected: true }),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole('log', { name: 'Переписка' })).not.toBeInTheDocument();
  });

  it('opens on the conversation by default, the reply at the bottom of the card', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(cardRoute());

    const panel = await screen.findByRole('dialog', { name: 'Клиент' });
    expect(
      await within(panel).findByRole('tab', { name: 'Чат', selected: true }),
    ).toBeInTheDocument();
    expect(await within(panel).findByRole('log', { name: 'Переписка' })).toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Ответ клиенту' })).toBeInTheDocument();
  });
});
