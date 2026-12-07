import type { WhatsAppChannel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const AT = '2026-10-10T08:00:00.000Z';
const QR = 'data:image/png;base64,iVBORw0KGgo=';

const state = (overrides: Partial<WhatsAppChannel> = {}): WhatsAppChannel => ({
  account: 1,
  name: 'Основной',
  aiEnabled: true,
  available: true,
  configured: true,
  session: 'none',
  connectedAt: null,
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

const posts = (api: FetchMock) =>
  api
    .calls()
    .filter((call) => call.route.startsWith('POST'))
    .map((call) => call.route);

describe('the «Каналы» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and connects WhatsApp with a button', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/accounts/1/start', {
      status: 200,
      body: state({ session: 'STARTING' }),
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Каналы' }));

    expect(await screen.findByRole('heading', { name: 'Каналы' })).toBeInTheDocument();
    // The title shows at once; the state comes with the answer.
    expect(await screen.findByText('Не подключён')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отвязать номер' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Подключить' }));

    expect(await screen.findByText('Запускается')).toBeInTheDocument();
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/accounts/1/start']);
  });

  it('shows «Подключить» of the second number unavailable, saying it comes with the next release (stage 10, part 54)', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 200,
      body: {
        accounts: [
          state({ session: 'WORKING', connectedAt: AT }),
          state({ account: 2, name: 'Второй', available: false }),
        ],
      },
    });
    renderApp('/channels');

    expect(
      await screen.findByText(/Второй номер включится следующим обновлением платформы/),
    ).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Подключить' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Перезапустить' })).toBeEnabled();
    expect(posts(api)).toEqual([]);
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/channels');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Каналы' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.includes('/channels'))).toBe(false);
  });

  it('says WAHA is not configured on the server, and offers no action', async () => {
    signedInAdmin(state({ configured: false }));
    renderApp('/channels');

    expect(
      await screen.findByText(/WhatsApp не настроен на сервере: не заданы WAHA_URL/),
    ).toBeInTheDocument();
    for (const name of ['Подключить', 'Перезапустить', 'Отвязать номер']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('shows the QR code while the session waits for it, with what to do on the phone', async () => {
    const api = signedInAdmin(state({ session: 'SCAN_QR_CODE' }));
    api.on('GET', '/channels/whatsapp/accounts/1/qr', { status: 200, body: { image: QR } });
    renderApp('/channels');

    const image = await screen.findByRole('img', { name: 'QR-код для привязки WhatsApp' });

    expect(image).toHaveAttribute('src', QR);
    expect(screen.getByText(/«Связанные устройства» → «Привязка устройства»/)).toBeInTheDocument();
    expect(screen.getByText('Ждёт QR-код')).toBeInTheDocument();
  });

  it('shows a working session with the moment it was connected, and restarts it', async () => {
    const api = signedInAdmin(state({ session: 'WORKING', connectedAt: AT }));
    api.on('POST', '/channels/whatsapp/accounts/1/restart', {
      status: 200,
      body: state({ session: 'STARTING', connectedAt: AT }),
    });
    const { user } = renderApp('/channels');

    expect(await screen.findByText('Работает')).toBeInTheDocument();
    expect(screen.getByText(`Номер подключён ${formatDateTime(AT)}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подключить' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByText('Запускается')).toBeInTheDocument();
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/accounts/1/restart']);
  });

  it('unlinks the number only once confirmed', async () => {
    const api = signedInAdmin(state({ session: 'WORKING', connectedAt: AT }));
    api.on('POST', '/channels/whatsapp/accounts/1/logout', {
      status: 200,
      body: state({ session: 'SCAN_QR_CODE' }),
    });
    api.on('GET', '/channels/whatsapp/accounts/1/qr', { status: 200, body: { image: QR } });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Опасные действия' }));
    await user.click(screen.getByRole('button', { name: 'Отвязать номер' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отвязать номер?' });
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(posts(api)).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Отвязать номер' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Отвязать номер?' })).getByRole('button', {
        name: 'Отвязать',
      }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts(api)).toEqual(['POST /api/channels/whatsapp/accounts/1/logout']);
    expect(await screen.findByText('Ждёт QR-код')).toBeInTheDocument();
  });

  it('says WAHA did not do what was asked', async () => {
    const api = signedInAdmin(state({ session: 'FAILED' }));
    api.on('POST', '/channels/whatsapp/accounts/1/start', {
      status: 424,
      body: {
        statusCode: 424,
        code: 'CHANNEL_UNAVAILABLE',
        message: 'WAHA could not create the session: HTTP 500',
      },
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Подключить' }));

    expect(
      await screen.findByText('Шлюз WAHA не выполнил действие. Повторите попытку через минуту.'),
    ).toBeInTheDocument();
  });

  it('offers to try again when the state could not be read', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    api.on('GET', '/channels/instagram', {
      status: 200,
      body: {
        configured: true,
        state: 'none',
        username: null,
        connectedAt: null,
        connectedBy: null,
        reason: null,
      },
    });
    const { user } = renderApp('/channels');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    api.on('GET', '/channels/whatsapp/accounts', {
      status: 200,
      body: { accounts: [state({ session: 'WORKING' })] },
    });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Работает')).toBeInTheDocument();
  });
});
