import type { WhatsAppChannel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const state = (overrides: Partial<WhatsAppChannel> = {}): WhatsAppChannel => ({
  account: 1,
  name: 'Основной',
  aiEnabled: true,
  available: true,
  configured: true,
  session: 'WORKING',
  connectedAt: '2026-10-10T08:00:00.000Z',
  ...overrides,
});

function signedInAdmin(channel: WhatsAppChannel): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/channels/whatsapp/accounts', {
    status: 200,
    body: { accounts: [channel] },
  });
  return api;
}

const erasures = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'POST /api/channels/whatsapp/accounts/1/erase');

/** «Отвязать и стереть данные WAHA» (stage 6, part 5): confirmed by typing «стереть». */
describe('the erasure of the data of WAHA in «Каналы»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('erases only once the word is typed, and shows the session gone', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/accounts/1/erase', {
      status: 200,
      body: state({ session: 'none', connectedAt: null }),
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Опасные действия' }));
    await user.click(screen.getByRole('button', { name: 'Отвязать и стереть данные WAHA' }));
    const dialog = await screen.findByRole('dialog', { name: 'Стереть данные WAHA?' });
    expect(within(dialog).getByText(/На телефоне переписка остаётся/)).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Стереть' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), 'удалить');
    expect(submit).toBeDisabled();
    await user.clear(within(dialog).getByRole('textbox'));
    await user.type(within(dialog).getByRole('textbox'), 'Стереть');
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(erasures(api).map((call) => call.body)).toEqual([{ confirm: 'Стереть' }]);
    expect(await screen.findByText('Не подключён')).toBeInTheDocument();
  });

  it('says WAHA did not erase, and keeps the dialog open', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/accounts/1/erase', {
      status: 424,
      body: {
        statusCode: 424,
        code: 'CHANNEL_UNAVAILABLE',
        message: 'WAHA could not delete the session: HTTP 500',
      },
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Опасные действия' }));
    await user.click(screen.getByRole('button', { name: 'Отвязать и стереть данные WAHA' }));
    const dialog = await screen.findByRole('dialog', { name: 'Стереть данные WAHA?' });
    await user.type(within(dialog).getByRole('textbox'), 'стереть');
    await user.click(within(dialog).getByRole('button', { name: 'Стереть' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Шлюз WAHA не выполнил действие',
    );
    expect(erasures(api)).toHaveLength(1);
  });

  it('offers no erasure while WhatsApp has no session', async () => {
    signedInAdmin(state({ session: 'none', connectedAt: null }));
    renderApp('/channels');

    expect(await screen.findByText('Не подключён')).toBeInTheDocument();
    // No session: nothing to unlink or erase, not even the block of the dangerous actions.
    expect(screen.queryByRole('button', { name: 'Опасные действия' })).not.toBeInTheDocument();
  });
});
