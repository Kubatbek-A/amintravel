import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conversation,
  customer,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const AVATAR = '/api/customers/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11/avatar?v=1791619200000';

/** The customer's WhatsApp profile in the «Диалоги» section (stage 3, live fixes). */
describe('the profile of a customer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the customer as the owner's phone does, with their WhatsApp name and picture", async () => {
    const api = signedIn();
    withConversation(
      api,
      conversation({
        customer: customer({
          name: null,
          contactName: 'Айгуль (Анталья)',
          whatsappName: 'Aigul',
          avatarUrl: AVATAR,
        }),
      }),
      [message()],
    );
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль (Анталья)' })).toBeInTheDocument();
    expect(screen.getByText('Имя в WhatsApp: Aigul')).toBeInTheDocument();
    expect(screen.getByText('+996555123456')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Фото профиля' })).toHaveAttribute('src', AVATAR);
  });

  it('falls back to the WhatsApp name, and shows the picture in the list', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: {
        conversations: [
          conversation({
            customer: customer({ name: null, whatsappName: 'Aigul', avatarUrl: AVATAR }),
          }),
        ],
        nextBefore: null,
      },
    });
    renderApp('/conversations');

    const row = (await screen.findByRole('link', { name: 'Aigul' })).closest(
      'div.mantine-Paper-root',
    );
    expect(within(row as HTMLElement).getByRole('img', { name: 'Фото профиля' })).toHaveAttribute(
      'src',
      AVATAR,
    );
    expect(within(row as HTMLElement).queryByText(/Имя в WhatsApp/)).not.toBeInTheDocument();
  });
});
