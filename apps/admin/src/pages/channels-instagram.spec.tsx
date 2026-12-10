import type { InstagramChannel, WhatsAppChannel } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const MARK = 'Qm9vbXNoYWthbGFrYS1tYXJrLW9mLXJldHVybi0xMjM0';
const WHATSAPP: WhatsAppChannel = {
  account: 1,
  name: 'Основной',
  aiEnabled: true,
  configured: false,
  session: 'none',
  connectedAt: null,
};

const state = (overrides: Partial<InstagramChannel> = {}): InstagramChannel => ({
  configured: true,
  state: 'none',
  username: null,
  connectedAt: null,
  connectedBy: null,
  reason: null,
  aiEnabled: true,
  ...overrides,
});

function signedInAdmin(instagram: InstagramChannel): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/channels/whatsapp/accounts', {
    status: 200,
    body: { accounts: [WHATSAPP] },
  });
  api.on('GET', '/channels/instagram', { status: 200, body: instagram });
  return api;
}

/** The card of Instagram: the only «Подключить» on the page while WhatsApp is not configured. */
const card = async () =>
  (await screen.findByRole('heading', { name: 'Instagram' })).closest<HTMLElement>(
    '.mantine-Card-root',
  )!;

/**
 * Instagram in «Каналы» (stage 10, part 29): connected from the page through Instagram's page of
 * consent and back, as WhatsApp is from its card.
 */
describe('Instagram in the «Каналы» section (stage 10, part 29)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says Zernio is not configured on the server, and its button does nothing', async () => {
    signedInAdmin(state({ configured: false }));
    renderApp('/channels');

    const instagram = await card();

    expect(
      await within(instagram).findByText(
        /Instagram не настроен на сервере: не заданы ZERNIO_API_KEY/,
      ),
    ).toBeInTheDocument();
    expect(within(instagram).getByRole('button', { name: 'Подключить' })).toBeDisabled();
  });

  it('shows the account, who connected it and when, and disconnects it after a confirmation', async () => {
    const api = signedInAdmin(
      state({
        state: 'working',
        username: 'agency.kg',
        connectedAt: '2026-11-25T08:00:00.000Z',
        connectedBy: 'Анна',
      }),
    );
    api.on('POST', '/channels/instagram/disconnect', { status: 200, body: state() });
    const { user } = renderApp('/channels');
    const instagram = await card();

    expect(
      await within(instagram).findByText(/Аккаунт @agency\.kg · подключён/),
    ).toBeInTheDocument();
    expect(within(instagram).getByText(/подключил\(а\) Анна/)).toBeInTheDocument();
    expect(within(instagram).getByText('Работает')).toBeInTheDocument();
    await user.click(within(instagram).getByRole('button', { name: 'Отключить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отключить Instagram?' });
    await user.click(within(dialog).getByRole('button', { name: 'Отключить' }));

    expect(await within(instagram).findByText('Не подключён')).toBeInTheDocument();
    expect(
      api
        .calls()
        .filter((call) => call.route.startsWith('POST'))
        .map((call) => call.route),
    ).toEqual(['POST /api/channels/instagram/disconnect']);
  });

  it('switches «AI отвечает в Instagram» off and on (stage 10, part 85)', async () => {
    const api = signedInAdmin(state({ state: 'working', username: 'agency.kg' }));
    api.on('PATCH', '/channels/instagram', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg', aiEnabled: false }),
    });
    const { user } = renderApp('/channels');
    const instagram = await card();

    // The label wraps the hint too: the name begins with the label.
    const toggle = await within(instagram).findByRole('switch', {
      name: /^AI отвечает в Instagram/,
    });
    expect(toggle).toBeChecked();
    expect(
      within(instagram).getByText(/Выключено — бот не отвечает в Instagram/),
    ).toBeInTheDocument();
    await user.click(toggle);

    await vi.waitFor(() => expect(toggle).not.toBeChecked());
    expect(
      api
        .calls()
        .filter((call) => call.route === 'PATCH /api/channels/instagram')
        .map((call) => call.body),
    ).toEqual([{ aiEnabled: false }]);
  });

  it('offers to connect again an account Instagram cut off', async () => {
    signedInAdmin(state({ state: 'reconnect', username: 'agency.kg', reason: 'Token expired' }));
    renderApp('/channels');
    const instagram = await card();

    expect(await within(instagram).findByText('Нужно подключить заново')).toBeInTheDocument();
    expect(within(instagram).getByText('Причина: Token expired')).toBeInTheDocument();
    expect(within(instagram).getByRole('button', { name: 'Переподключить' })).toBeEnabled();
  });

  it('gives the server the mark and the account Zernio came back with, once', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg' }),
    });
    renderApp(
      `/channels?igconnect=${MARK}&connected=instagram&profileId=p-1&accountId=acc-1&username=agency.kg`,
    );
    const instagram = await card();

    expect(await within(instagram).findByText('Аккаунт Instagram подключён.')).toBeInTheDocument();
    const returns = api
      .calls()
      .filter((call) => call.route === 'POST /api/channels/instagram/return');
    expect(returns.map((call) => call.body)).toEqual([{ mark: MARK, accountId: 'acc-1' }]);
  });

  it('cuts a long error of Zernio to what the server accepts', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', { status: 200, body: state() });
    renderApp(`/channels?igconnect=${MARK}&error=${'x'.repeat(300)}`);
    await card();

    await screen.findByText('Аккаунт Instagram подключён.');
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, error: 'x'.repeat(200) });
  });

  it('takes the return from Zernio even while the state of WhatsApp failed to load', async () => {
    const api = signedInAdmin(state());
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 500,
      body: { statusCode: 500, message: 'x' },
    });
    api.on('POST', '/channels/instagram/return', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg' }),
    });
    renderApp(`/channels?igconnect=${MARK}&accountId=acc-1`);
    const instagram = await card();

    expect(await within(instagram).findByText('Аккаунт Instagram подключён.')).toBeInTheDocument();
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, accountId: 'acc-1' });
  });

  it('says why a return was refused', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', {
      status: 409,
      body: {
        statusCode: 409,
        code: 'CHANNEL_CONNECT_REFUSED',
        message: 'Instagram was not connected: oauth_denied',
      },
    });
    renderApp(`/channels?igconnect=${MARK}&error=oauth_denied&platform=instagram`);
    const instagram = await card();

    expect(
      await within(instagram).findByText(/Instagram не подключён: вход отменён/),
    ).toBeInTheDocument();
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, error: 'oauth_denied' });
  });
});
