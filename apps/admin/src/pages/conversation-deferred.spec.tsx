import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTime } from '../format.js';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const later = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();

/**
 * A reply held back by the limit of messages to a contact in an hour (stage 10, part 36 — the
 * dialogue of 26.11: two replies looked hung for half an hour).
 */
describe('a message that waits for the limit of a contact in an hour', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows until when it waits, and tells the manager of a reply of the AI held back long', async () => {
    const until = later(37);
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e06',
        direction: 'out',
        author: 'ai',
        text: 'На какие даты смотреть Хайнань?',
        status: 'queued',
        deferredUntil: until,
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const [deferred] = await screen.findAllByRole('article');
    expect(
      within(deferred!).getByText(
        `Отложено до ${formatTime(until)}: лимит сообщений контакту в час`,
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(new RegExp(`^Ответ бота отложен до ${formatTime(until)}`, 'u')),
    ).toBeInTheDocument();
  });

  it('tells nothing of a short wait or of a manager’s message, and shows a stale reply as not sent', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e08',
        direction: 'out',
        author: 'manager',
        text: 'Сейчас уточню',
        status: 'queued',
        deferredUntil: later(40),
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e07',
        direction: 'out',
        author: 'ai',
        text: 'Есть тур',
        status: 'queued',
        deferredUntil: later(3),
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e06',
        direction: 'out',
        author: 'ai',
        text: 'На какие даты смотреть Хайнань?',
        status: 'cancelled',
        cancelReason: 'stale',
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const [stale, short] = await screen.findAllByRole('article');
    expect(
      within(stale!).getByText(
        'Не отправлено: устарело — клиент написал снова, бот ответит заново',
      ),
    ).toBeInTheDocument();
    expect(
      within(short!).getByText(
        `Отложено до ${formatTime(later(3))}: лимит сообщений контакту в час`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Ответ бота отложен/u)).not.toBeInTheDocument();
  });
});
