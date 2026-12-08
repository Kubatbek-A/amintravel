import type { Alert, AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { withToday } from '../test/today.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SINCE = '2026-10-10T08:00:00.000Z';
const UNTIL = '2026-10-11T08:00:00.000Z';

const alert = (overrides: Partial<Alert>): Alert => ({
  channel: 'whatsapp',
  kind: 'session_down',
  since: SINCE,
  until: null,
  reason: null,
  ...overrides,
});

function signedIn(manager: typeof MANAGER | typeof STAFF, alerts: AlertsResponse): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: alerts });
  return api;
}

describe('the alerts of the channels', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells every manager that WhatsApp does not work and to answer from the phone', async () => {
    signedIn(STAFF, { alerts: [alert({})], heldMessages: 2 });
    const { user } = renderApp('/');

    // The alert and the held messages fold into one line; it opens them.
    await user.click(await screen.findByRole('button', { name: /Оповещений: 2/ }));
    expect(screen.getByText('WhatsApp не работает')).toBeVisible();
    expect(screen.getByText(/Отвечайте клиентам с телефона/)).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]!);
    expect(screen.getByText(`С ${formatDateTime(SINCE)}`)).toBeVisible();
    expect(screen.getByText(/Исходящих ждут канала: 2/)).toBeInTheDocument();
    // «Каналы» are an administrator's.
    expect(screen.queryByRole('link', { name: 'Открыть «Каналы»' })).not.toBeInTheDocument();
  });

  it('gives an administrator the way to «Каналы»', async () => {
    const api = signedIn(MANAGER, {
      alerts: [alert({ kind: 'session_unpaired' })],
      heldMessages: 0,
    });
    api.on('GET', '/channels/whatsapp', {
      status: 200,
      body: { configured: true, session: 'SCAN_QR_CODE', connectedAt: null },
    });
    api.on('GET', '/channels/whatsapp/qr', {
      status: 200,
      body: { image: 'data:image/png;base64,iVBORw0KGgo=' },
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Открыть «Каналы»' }));

    expect(await screen.findByRole('heading', { name: 'Каналы' })).toBeInTheDocument();
  });

  it('tells a restriction of WhatsApp with its end, and a restart with its reason', async () => {
    signedIn(STAFF, {
      alerts: [
        alert({ kind: 'restricted', since: null, until: UNTIL }),
        alert({ kind: 'restarted', reason: 'send_failures' }),
      ],
      heldMessages: 0,
    });
    renderApp('/');

    expect(await screen.findByText('WhatsApp ограничил номер')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Снимется ${formatDateTime(UNTIL)}`))).toBeInTheDocument();
    expect(screen.getByText(/Причина: несколько отправок подряд не прошли/)).toBeInTheDocument();
  });

  it('shows nothing while all is well, nor when the alerts cannot be read', async () => {
    const api = signedIn(STAFF, { alerts: [], heldMessages: 0 });
    withToday(api, []);
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();

    vi.unstubAllGlobals();
    const failing = mockFetch();
    failing.on('GET', '/auth/me', { status: 200, body: STAFF });
    failing.on('GET', '/alerts', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    withToday(failing, []);
    renderApp('/');

    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);
    // Not `queryByRole('alert')`: the page of «/» answers its own unmocked requests with an error
    // of the role `alert` (two of them on a slow machine - the test failed in CI by the race).
    expect(screen.queryByRole('button', { name: /Оповещений/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();
  });

  it('asks nothing of a manager who must change the password first', async () => {
    const api = signedIn({ ...STAFF, mustChangePassword: true } as never, {
      alerts: [alert({})],
      heldMessages: 0,
    });
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(false);
  });
});
