import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseInMenu,
  calls,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const REFRESH = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
const RESULT = { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 };

/** «Обновить» of the «Диалоги» section (stage 3, part 4c). */
describe('the refresh of the conversations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refreshes the open conversation, waits for it, shows the counts and loads it again', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/refresh`, { status: 202, body: { refreshId: REFRESH } });
    let asked = 0;
    api.on('GET', `/conversations/refresh/${REFRESH}`, () => {
      asked += 1;
      return {
        status: 200,
        body: asked === 1 ? { state: 'running', result: null } : { state: 'done', result: RESULT },
      };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    await screen.findByRole('heading', { name: 'Айгуль' });
    const loads = calls(api, `GET /api/conversations/${ID}`).length;

    await chooseInMenu(user, 'Обновить диалог');

    expect(
      await screen.findByText(
        'Добавлено сообщений: 6, файлов загружено: 4',
        {},
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument();
    expect(asked).toBe(2);
    expect(calls(api, `GET /api/conversations/${ID}`).length).toBeGreaterThan(loads);
    expect(calls(api, `POST /api/conversations/${ID}/refresh`)).toHaveLength(1);
  });

  it('refreshes all the conversations from the list', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: { conversations: [conversation()], nextBefore: null },
    });
    api.on('POST', '/conversations/refresh', { status: 202, body: { refreshId: REFRESH } });
    api.on('GET', `/conversations/refresh/${REFRESH}`, {
      status: 200,
      body: {
        state: 'done',
        result: { ...RESULT, conversations: 3, messages: 0, files: 0, failed: 1 },
      },
    });
    const { user } = renderApp('/conversations');

    await user.click(await screen.findByRole('button', { name: 'Обновить все диалоги' }));

    expect(
      await screen.findByText('Добавлено сообщений: 0, файлов загружено: 0'),
    ).toBeInTheDocument();
    expect(screen.getByText('Не получилось шагов: 1 — попробуйте позже')).toBeInTheDocument();
    expect(calls(api, 'POST /api/conversations/refresh')).toHaveLength(1);
  });

  it('says when a refresh was refused or failed', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/refresh`, {
      status: 409,
      body: {
        statusCode: 409,
        code: 'CONVERSATION_CHANNEL_NOT_CONFIGURED',
        message: 'WhatsApp is not configured',
      },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Обновить диалог');
    expect(
      await screen.findByText('WhatsApp не настроен на сервере: обновить нельзя.'),
    ).toBeInTheDocument();

    api.on('POST', `/conversations/${ID}/refresh`, { status: 202, body: { refreshId: REFRESH } });
    api.on('GET', `/conversations/refresh/${REFRESH}`, {
      status: 200,
      body: { state: 'failed', result: null },
    });
    await chooseInMenu(user, 'Обновить диалог');
    expect(await screen.findByText('Обновить не удалось — попробуйте ещё раз')).toBeInTheDocument();
  });

  it('offers no refresh of a conversation whose contact is off the list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    const { user } = renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(screen.queryByRole('menuitem', { name: 'Обновить диалог' })).not.toBeInTheDocument();
  });
});
