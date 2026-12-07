import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const WORKING = {
  account: 1,
  name: 'Основной',
  aiEnabled: true,
  available: true,
  configured: true,
  session: 'WORKING',
  connectedAt: '2026-10-10T08:00:00.000Z',
};

/** The lost messages in the «Каналы» section (stage 3, part 4c). */
describe('the lost messages of WhatsApp', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells the administrator how many messages were lost and how to bring them back', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 200,
      body: { accounts: [WORKING] },
    });
    api.on('GET', '/channels/whatsapp/losses', { status: 200, body: { lostMessages: 6 } });
    renderApp('/channels');

    expect(
      await screen.findByText(
        'За последние сутки не сохранено сообщений: 6. Откройте «Диалоги» и нажмите «Обновить».',
      ),
    ).toBeInTheDocument();
  });

  it('says nothing while none were lost', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 200,
      body: { accounts: [WORKING] },
    });
    api.on('GET', '/channels/whatsapp/losses', { status: 200, body: { lostMessages: 0 } });
    renderApp('/channels');

    expect(await screen.findByText('Работает')).toBeInTheDocument();
    expect(screen.queryByText(/не сохранено сообщений/)).not.toBeInTheDocument();
  });
});
