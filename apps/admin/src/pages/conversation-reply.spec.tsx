import { screen, waitFor, within } from '@testing-library/react';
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

const ASKED = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e21';
const QUOTING = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e22';

const asked = () => message({ id: ASKED, text: 'Сколько стоит тур в Анталью?' });

describe('replies that quote a message', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the message a message answers above it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: QUOTING,
        direction: 'out',
        author: 'manager',
        managerName: 'Анна',
        text: '1 450 $',
        status: 'read',
        replyTo: {
          id: ASKED,
          author: 'customer',
          type: 'text',
          text: 'Сколько стоит?',
          deleted: false,
        },
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e23',
        replyTo: { id: ASKED, author: 'manager', type: 'image', text: null, deleted: false },
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const [photo, answer] = await screen.findAllByRole('article');
    expect(within(answer!).getByText('Ответ на сообщение: клиент')).toBeInTheDocument();
    expect(within(answer!).getByText('Сколько стоит?')).toBeInTheDocument();
    expect(within(photo!).getByText('Ответ на сообщение: менеджер')).toBeInTheDocument();
    expect(within(photo!).getByText('Фото')).toBeInTheDocument();
  });

  it('sends a reply that quotes the message chosen, and forgets it once sent', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [asked()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const article = await screen.findByRole('article');

    await user.click(within(article).getByRole('button', { name: 'Ответить' }));
    expect(
      screen.getByText('Ответ на сообщение (клиент): Сколько стоит тур в Анталью?'),
    ).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Ответ клиенту' }), '1 450 ${Enter}');

    await waitFor(() =>
      expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual(
        [{ text: '1 450 $', replyToId: ASKED }],
      ),
    );
    await waitFor(() =>
      expect(screen.queryByText(/Ответ на сообщение \(клиент\)/)).not.toBeInTheDocument(),
    );
  });

  it('sends without the quote once it is taken back', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [asked()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Ответить' }));
    await user.click(screen.getByRole('button', { name: 'Не отвечать на это сообщение' }));
    await user.type(screen.getByRole('textbox', { name: 'Ответ клиенту' }), 'Да{Enter}');

    await waitFor(() =>
      expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual(
        [{ text: 'Да' }],
      ),
    );
  });

  it('says why the quote was refused, and offers no quote to a contact off the list', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [asked()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 409,
      body: { statusCode: 409, code: 'REPLY_TARGET_NOT_FOUND', message: 'No target' },
    });
    const { user, unmount } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Ответить' }));
    await user.type(screen.getByRole('textbox', { name: 'Ответ клиенту' }), 'Да{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'На это сообщение нельзя ответить цитатой',
    );
    unmount();

    withConversation(api, conversation({ listed: false }), [asked()]);
    renderApp(`/conversations/${ID}`);
    expect(await screen.findByRole('article')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ответить' })).not.toBeInTheDocument();
  });
});
