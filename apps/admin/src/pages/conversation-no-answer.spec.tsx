import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { conversation, ID, message, signedIn, withConversation } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

/*
 * «Ответ не нужен» and «Снять вопрос» beside «⋯» of a conversation (stage 10, part 103): the first
 * closes it (the action «Закрыть диалог» of the menu), the second takes the bot's questions off.
 */
describe('a conversation that needs no answer', () => {
  it('takes the questions of the bot off, then closes the conversation, by the buttons of its header', async () => {
    const api = signedIn();
    withConversation(api, conversation({ aiQuestion: true }), [message()]);
    api.on('POST', `/conversations/${ID}/dismiss-questions`, {
      status: 200,
      body: conversation({ aiQuestion: false }),
    });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Снять вопрос' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Снять вопрос' })).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'Ответ не нужен' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ответ не нужен' })).not.toBeInTheDocument(),
    );
    expect(api.calls().map((call) => call.route)).toEqual(
      expect.arrayContaining([
        `POST /api/conversations/${ID}/dismiss-questions`,
        `POST /api/conversations/${ID}/close`,
      ]),
    );
  });

  it('offers neither for a closed conversation without a question of the bot', async () => {
    const api = signedIn();
    withConversation(api, conversation({ status: 'closed' }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('button', { name: 'Ещё действия' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ответ не нужен' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Снять вопрос' })).toBeNull();
  });
});
