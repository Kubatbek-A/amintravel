import { fireEvent, screen, waitFor } from '@testing-library/react';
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

/** The field of a reply in a conversation that takes replies (stage 3, live fixes). */
async function openReply() {
  const api = signedIn();
  withConversation(api, conversation(), [message()]);
  api.on('POST', `/conversations/${ID}/messages`, {
    status: 201,
    body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
  });
  const view = renderApp(`/conversations/${ID}`);
  const field = await screen.findByRole('textbox', { name: 'Ответ клиенту' });
  return { api, field, ...view };
}

const sent = (api: ReturnType<typeof signedIn>) =>
  calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body);

describe('the field of a reply', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends on Enter and clears the field', async () => {
    const { api, field, user } = await openReply();

    await user.type(field, 'Добрый день!{Enter}');

    await waitFor(() => expect(field).toHaveValue(''));
    expect(sent(api)).toEqual([{ text: 'Добрый день!' }]);
  });

  it('starts a new line on Shift+Enter, and sends both lines on Enter', async () => {
    const { api, field, user } = await openReply();

    await user.type(field, 'Первая{Shift>}{Enter}{/Shift}вторая');
    expect(field).toHaveValue('Первая\nвторая');
    expect(sent(api)).toEqual([]);
    await user.type(field, '{Enter}');

    await waitFor(() => expect(sent(api)).toEqual([{ text: 'Первая\nвторая' }]));
  });

  it('does not send on the Enter that ends a word an input method is composing', async () => {
    const { api, field, user } = await openReply();
    await user.type(field, 'にほん');

    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });

    expect(field).toHaveValue('にほん');
    expect(sent(api)).toEqual([]);
  });

  it('says the field is empty on an Enter with nothing to send', async () => {
    const { api, field, user } = await openReply();

    await user.type(field, '   {Enter}');

    expect(await screen.findByText('Введите текст сообщения')).toBeInTheDocument();
    expect(sent(api)).toEqual([]);
  });
});
