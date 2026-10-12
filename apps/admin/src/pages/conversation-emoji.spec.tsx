import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calls,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

describe('the smileys of a reply', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('puts a smiley where the cursor is, and the next one after it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const field = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: 'Ответ клиенту',
    });
    await user.type(field, 'Добрый день');
    field.setSelectionRange(6, 6);

    await user.click(screen.getByRole('button', { name: 'Смайлики' }));
    await user.click(await screen.findByRole('button', { name: '👋' }));
    await user.click(screen.getByRole('button', { name: '🙂' }));

    expect(field).toHaveValue('Добрый👋🙂 день');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual(
        [{ text: 'Добрый👋🙂 день' }],
      ),
    );
  });

  it('replaces the selected text with the smiley', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    const { user } = renderApp(`/conversations/${ID}`);
    const field = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: 'Ответ клиенту',
    });
    await user.type(field, 'Спасибо!');
    field.setSelectionRange(7, 8);

    await user.click(screen.getByRole('button', { name: 'Смайлики' }));
    await user.click(await screen.findByRole('button', { name: '🙏' }));

    expect(field).toHaveValue('Спасибо🙏');
  });

  it('offers no smileys to a contact off the allow-list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('button', { name: 'Смайлики' })).toBeDisabled();
  });
});
