import type { MessageView } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversation, ID, message, signedIn, withConversation } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

/** A message of ours with `text` and the given status. */
const outgoing = (n: number, text: string, fields: Partial<MessageView> = {}) =>
  message({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e${String(n).padStart(2, '0')}`,
    direction: 'out',
    author: 'manager',
    managerName: 'Анна',
    text,
    status: 'sent',
    ...fields,
  });

/** The article of the message whose text is `text`. */
const articleOf = async (text: string) =>
  (await screen.findByText(text)).closest('article') as HTMLElement;

describe('the ticks and the marks of a message in a conversation (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows ticks, as in WhatsApp, named by the status: a clock, one, two, two blue', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      outgoing(10, 'Прочитано клиентом', { status: 'read' }),
      outgoing(11, 'Дошло до телефона', { status: 'delivered' }),
      outgoing(12, 'Ушло в WhatsApp', { status: 'sent' }),
      outgoing(13, 'Ещё не ушло', { status: 'queued' }),
    ]);
    renderApp(`/conversations/${ID}`);

    const ticks = async (text: string, name: string) =>
      within(await articleOf(text)).getByRole('img', { name });
    expect(await ticks('Ещё не ушло', 'В очереди')).toHaveTextContent('🕓');
    expect(await ticks('Ушло в WhatsApp', 'Отправлено')).toHaveTextContent(/^✓$/);
    const delivered = await ticks('Дошло до телефона', 'Доставлено');
    const read = await ticks('Прочитано клиентом', 'Прочитано');
    expect(delivered).toHaveTextContent('✓✓');
    expect(read).toHaveTextContent('✓✓');
    expect(delivered).toHaveAttribute('data-status', 'delivered');
    expect(read).toHaveAttribute('data-status', 'read');
    expect(read).toHaveAttribute('title', 'Прочитано');
  });

  it('marks a failed message with a sign before its reason, and gives an incoming one no ticks', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      outgoing(20, 'Не дошло', { status: 'failed', error: 'WAHA refused the message: HTTP 422' }),
      message({ text: 'Здравствуйте' }),
    ]);
    renderApp(`/conversations/${ID}`);

    const failed = within(await articleOf('Не дошло'));
    expect(failed.getByText('⚠')).toBeInTheDocument();
    expect(
      failed.getByText('Не отправлено. Причина: WAHA refused the message: HTTP 422'),
    ).toBeInTheDocument();
    expect(within(await articleOf('Здравствуйте')).queryByRole('img')).toBeNull();
  });

  it('says what it does not show instead of an empty message: a location, a contact, a poll', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e31', type: 'other', text: null }),
      message({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e32', type: 'text', text: null }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e33',
        type: 'image',
        text: null,
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a31',
            mimeType: 'image/jpeg',
            fileName: null,
            size: 2048,
            duration: null,
            status: 'stored',
            extract: null,
          },
        ],
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const articles = await screen.findAllByRole('article');
    const notShown =
      'Сообщение этого вида (геолокация, контакт, опрос) пока не показывается — откройте его в телефоне.';
    expect(articles).toHaveLength(3);
    expect(within(articles[0]!).queryByText(notShown)).toBeNull();
    expect(within(articles[1]!).getByText(notShown)).toBeInTheDocument();
    expect(within(articles[2]!).getByText(notShown)).toBeInTheDocument();
  });
});
