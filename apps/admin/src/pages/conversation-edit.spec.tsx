import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calls,
  conversation,
  ID,
  message,
  STAFF,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const SENT = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e07';
const OTHER_MANAGER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d99';

/** A message the signed-in manager sent from the panel `minutesAgo` minutes ago. */
const mine = (minutesAgo: number, overrides: Parameters<typeof message>[0] = {}) =>
  message({
    id: SENT,
    direction: 'out',
    author: 'manager',
    managerId: STAFF.id,
    managerName: STAFF.name,
    text: 'Есть тур в Турцию',
    status: 'delivered',
    occurredAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    ...overrides,
  });

describe('editing a message', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('edits the manager’s own message and shows it again', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [mine(2)]);
    api.on('PATCH', `/conversations/${ID}/messages/${SENT}`, {
      status: 200,
      body: { messageId: SENT },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const article = await screen.findByRole('article');

    await user.click(within(article).getByRole('button', { name: 'Изменить' }));
    const field = within(article).getByRole('textbox', { name: 'Новый текст сообщения' });
    await user.clear(field);
    await user.type(field, 'Есть тур в Анталью ');
    await user.click(within(article).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(within(article).queryByRole('textbox')).not.toBeInTheDocument());
    expect(
      calls(api, `PATCH /api/conversations/${ID}/messages/${SENT}`).map((call) => call.body),
    ).toEqual([{ text: 'Есть тур в Анталью' }]);
  });

  it('saves the new text on Enter, starts a new line on Shift+Enter, and saves nothing empty', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [mine(2)]);
    api.on('PATCH', `/conversations/${ID}/messages/${SENT}`, {
      status: 200,
      body: { messageId: SENT },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const article = await screen.findByRole('article');
    const edits = () =>
      calls(api, `PATCH /api/conversations/${ID}/messages/${SENT}`).map((call) => call.body);

    await user.click(within(article).getByRole('button', { name: 'Изменить' }));
    const field = within(article).getByRole('textbox', { name: 'Новый текст сообщения' });
    expect(
      within(article).getByText('Enter — сохранить, Shift+Enter — новая строка'),
    ).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '  {Enter}');
    expect(field).toHaveValue('  ');
    await user.clear(field);
    await user.type(field, 'Есть тур{Shift>}{Enter}{/Shift}в Анталью');
    expect(field).toHaveValue('Есть тур\nв Анталью');
    expect(edits()).toEqual([]);
    await user.type(field, '{Enter}');

    await waitFor(() => expect(within(article).queryByRole('textbox')).not.toBeInTheDocument());
    expect(edits()).toEqual([{ text: 'Есть тур\nв Анталью' }]);
  });

  it('offers no edit of another’s message, an old one, one not sent, or the customer’s', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      mine(1, { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e11', managerId: OTHER_MANAGER }),
      mine(16, { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e12' }),
      mine(1, { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e13', status: 'queued' }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findAllByRole('article')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Изменить' })).not.toBeInTheDocument();
  });

  it('says why an edit was refused and keeps the field', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [mine(14)]);
    api.on('PATCH', `/conversations/${ID}/messages/${SENT}`, {
      status: 409,
      body: { statusCode: 409, code: 'MESSAGE_NOT_EDITABLE', message: 'Not editable' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const article = await screen.findByRole('article');

    await user.click(within(article).getByRole('button', { name: 'Изменить' }));
    await user.type(within(article).getByRole('textbox'), '!');
    await user.click(within(article).getByRole('button', { name: 'Сохранить' }));

    expect(await within(article).findByRole('alert')).toHaveTextContent(
      'Это сообщение уже нельзя изменить',
    );
    expect(within(article).getByRole('textbox')).toHaveValue('Есть тур в Турцию!');
  });
});
