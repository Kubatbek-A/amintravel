import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { withCrm } from '../test/crm.js';

const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

function signedIn(manager: typeof MANAGER | typeof STAFF) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  withCrm(api, []);
  return api;
}

/** The text of each group heading of the menu, in order. */
function groupTitles(menu: HTMLElement) {
  return ['Работа', 'AI-ассистент', 'Система'].filter((title) => within(menu).queryByText(title));
}

describe('the frame of the panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a manager the group «Работа» only', async () => {
    signedIn(STAFF);
    renderApp('/');
    const menu = await screen.findByRole('navigation', { name: 'Меню' });

    const links = within(menu)
      .getAllByRole('link')
      .map((link) => link.textContent);
    // Changed: «Сегодня», «Клиенты», «Сделки» and «Заявки» are one item, «Клиенты» (the CRM page,
    // stage 10, part 62); «Избранное» (part 63); «Отели турфирмы» of «AI-ассистент» at the end: the
    // photos of the hotels (stage 10, part 61); «Экскурсионные туры» — the managers keep them
    // (stage 10, part 97).
    // Stage 10, part 107: «Календарь» right after «Клиенты».
    expect(links).toEqual([
      'Клиенты',
      'Календарь',
      'Диалоги',
      'Поиск туров',
      'Избранное',
      'Отели турфирмы',
      'Экскурсионные туры',
    ]);
    expect(within(menu).queryByText('AI-ассистент')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Система')).not.toBeInTheDocument();
  });

  it('shows an administrator three groups in the order of the work', async () => {
    signedIn(MANAGER);
    renderApp('/');
    const menu = await screen.findByRole('navigation', { name: 'Меню' });

    expect(groupTitles(menu)).toEqual(['Работа', 'AI-ассистент', 'Система']);
    const links = within(menu)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(links).toEqual([
      '/',
      // Stage 10, part 107.
      '/calendar',
      '/conversations',
      '/search',
      '/favourites',
      // Stage 10, part 105: «Аналитика», the administrators' only.
      '/analytics',
      '/ai/prompts',
      '/ai/knowledge',
      '/ai/hotels',
      '/ai/excursions',
      '/ai/test-chat',
      '/ai/eval',
      '/ai/settings',
      '/ai/usage',
      '/channels',
      '/suppliers',
      '/managers',
      '/settings',
      '/errors',
    ]);
    expect(within(menu).queryByText('Сменить пароль')).not.toBeInTheDocument();
  });

  it('keeps the change of the password and the sign-out in the account menu', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('button', { name: 'Учётная запись' }));

    expect(screen.getByRole('menuitem', { name: 'Сменить пароль' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Выйти' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Звук уведомлений/ })).toBeInTheDocument();
  });

  it('opens the prompts for the old address /ai', async () => {
    signedIn(MANAGER);
    renderApp('/ai');
    const menu = await screen.findByRole('navigation', { name: 'Меню' });

    await waitFor(() =>
      expect(within(menu).getByRole('link', { name: 'Промпты' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  });

  it('lets the page area alone scroll', async () => {
    signedIn(MANAGER);
    const { container } = renderApp('/');
    await screen.findByRole('navigation', { name: 'Меню' });

    const areas = container.ownerDocument.querySelectorAll('[data-scroll="page"]');
    expect(areas).toHaveLength(1);
    expect((areas[0] as HTMLElement).style.overflowY).toBe('auto');
  });
});
