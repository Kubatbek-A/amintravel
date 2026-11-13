import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const ACCOUNTS = [
  {
    id: MANAGER.id,
    email: MANAGER.email,
    name: MANAGER.name,
    role: 'admin',
    active: true,
    mustChangePassword: false,
    createdAt: '2026-10-06T20:30:00.000Z',
  },
  {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
    email: 'boris@example.com',
    name: 'Борис',
    role: 'manager',
    active: true,
    mustChangePassword: true,
    createdAt: '2026-10-07T05:00:00.000Z',
  },
  {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
    email: 'vera@example.com',
    name: 'Вера',
    role: 'manager',
    active: false,
    mustChangePassword: false,
    createdAt: '2026-09-01T05:00:00.000Z',
  },
];

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

describe('the «Менеджеры» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and lists every account with its role and state', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Менеджеры' }));

    expect(await screen.findByRole('heading', { name: 'Менеджеры' })).toBeInTheDocument();
    const me = await waitFor(() => rowOf('Анна'));
    expect(within(me).getByText('(вы)')).toBeInTheDocument();
    expect(within(me).getByText('Администратор')).toBeInTheDocument();
    expect(within(me).getByText('7 октября 2026 г.')).toBeInTheDocument();
    const boris = rowOf('Борис');
    expect(within(boris).getByText('Менеджер')).toBeInTheDocument();
    expect(within(boris).getByText('Работает')).toBeInTheDocument();
    expect(within(boris).getByText('Ждёт смены пароля')).toBeInTheDocument();
    expect(within(rowOf('Вера')).getByText('Отключён')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/managers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Менеджеры' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/managers')).toBe(false);
  });

  it('follows the server when the admin role was taken away while the panel was open', async () => {
    const api = mockFetch();
    let role: 'admin' | 'manager' = 'admin';
    api.on('GET', '/auth/me', () => ({ status: 200, body: { ...MANAGER, role } }));
    api.on('GET', '/managers', () => {
      role = 'manager';
      return {
        status: 403,
        body: { statusCode: 403, code: 'FORBIDDEN', message: 'This action needs another role' },
      };
    });
    renderApp('/managers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Менеджеры' })).not.toBeInTheDocument();
  });

  it('offers to retry when the list cannot be loaded, and shows it once it can', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/managers');

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');

    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('row', { name: /Борис/ })).toBeInTheDocument();
  });

  it('keeps the list when a background refresh fails', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/managers', { status: 200, body: { managers: ACCOUNTS } });
    const { queryClient } = renderApp('/managers');
    expect(await screen.findByRole('row', { name: /Борис/ })).toBeInTheDocument();

    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    await queryClient.refetchQueries({ queryKey: ['managers'] });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('row', { name: /Борис/ })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
