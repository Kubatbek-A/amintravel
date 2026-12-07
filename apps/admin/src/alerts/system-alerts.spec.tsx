import type { AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SINCE = '2026-10-17T08:00:00.000Z';
const SYSTEM: NonNullable<AlertsResponse['system']> = [
  { kind: 'disk_low', code: null, value: 12, since: SINCE, lastSeen: SINCE },
  { kind: 'queue_stuck', code: 'ai.reply', value: 3, since: SINCE, lastSeen: SINCE },
];

function signedIn(manager: typeof MANAGER | typeof STAFF, alerts: AlertsResponse): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: alerts });
  return api;
}

/** The alerts of the platform above every page (stage 6, part 2): an administrator's. */
describe('the alerts of the platform', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells an administrator what is wrong, what to do, and since when', async () => {
    signedIn(MANAGER, { alerts: [], heldMessages: 0, system: SYSTEM });
    const { user } = renderApp('/');

    // Two alerts and more fold into one line; it opens them, «Подробнее» — the whole text and time.
    await user.click(await screen.findByRole('button', { name: /Оповещений: 2/ }));
    expect(screen.getByText('Диск почти заполнен')).toBeVisible();
    expect(screen.getByText(/Свободно 12 %/)).toBeVisible();
    expect(screen.getByText('Очередь задач стоит')).toBeVisible();
    for (const details of screen.getAllByRole('button', { name: 'Подробнее' })) {
      await user.click(details);
    }
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)}`)).toBeInTheDocument();
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)} · код ai.reply`)).toBeInTheDocument();
  });

  it('names the second number of WhatsApp in words, not by its code (stage 10, part 54)', async () => {
    signedIn(MANAGER, {
      alerts: [],
      heldMessages: 0,
      system: [
        { kind: 'whatsapp_down', code: 'n2:stopped', value: null, since: SINCE, lastSeen: SINCE },
        {
          kind: 'whatsapp_unpaired',
          code: 'n2:whatsapp_unpaired',
          value: null,
          since: SINCE,
          lastSeen: SINCE,
        },
      ],
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('button', { name: /Оповещений: 2/ }));
    expect(screen.getByText('Второй номер: WhatsApp не работает')).toBeVisible();
    expect(screen.getByText('Второй номер: Номер WhatsApp отвязан')).toBeVisible();
    for (const details of screen.getAllByRole('button', { name: 'Подробнее' })) {
      await user.click(details);
    }
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)} · код stopped`)).toBeInTheDocument();
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)}`)).toBeInTheDocument();
    expect(screen.queryByText(/n2:/)).not.toBeInTheDocument();
  });

  it('shows a manager none of them, even if they came', async () => {
    const api = signedIn(STAFF, { alerts: [], heldMessages: 0, system: SYSTEM });
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);
    expect(screen.queryByText('Диск почти заполнен')).not.toBeInTheDocument();
  });

  it('shows nothing while none is open', async () => {
    const api = signedIn(MANAGER, { alerts: [], heldMessages: 0, system: [] });
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(screen.queryByText('Диск почти заполнен')).not.toBeInTheDocument();
  });
});
