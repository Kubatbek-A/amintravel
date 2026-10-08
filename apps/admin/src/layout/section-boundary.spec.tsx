import { MantineProvider } from '@mantine/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, Suspense } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { lazySection, SectionBoundary } from './section-boundary.js';

// The file of the «Поставщики» section is gone, as after a deploy: its import fails.
vi.mock('../pages/suppliers-page.js', () => {
  throw new TypeError('Failed to fetch dynamically imported module: /assets/suppliers-page-old.js');
});

/** The browser's own failure when a file of the old build is asked for. */
const GoneSection = lazySection<object>(() =>
  Promise.reject(
    new TypeError('Failed to fetch dynamically imported module: /assets/search-page-old.js'),
  ),
);

function BrokenSection(): never {
  throw new Error('Cannot read properties of undefined (reading "name")');
}

/** A menu link and the boundary around the page, as in AppLayout. */
function Frame({ onReload }: { onReload: () => void }) {
  return (
    <>
      <Link to="/other">Другой раздел</Link>
      <Suspense fallback={null}>
        <SectionBoundary onReload={onReload}>
          <Outlet />
        </SectionBoundary>
      </Suspense>
    </>
  );
}

function renderSection(section: ReactNode) {
  const onReload = vi.fn();
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={createI18n()}>
      <MantineProvider env="test">
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<Frame onReload={onReload} />}>
              <Route index element={section} />
              <Route path="other" element={<h1>Другой раздел открыт</h1>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </MantineProvider>
    </I18nextProvider>,
  );
  return { onReload, user };
}

describe('a section that fails', () => {
  beforeEach(() => {
    // React reports every error a boundary catches; here they are expected.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('says the panel was updated when its file is gone, and reloads the page', async () => {
    const { onReload, user } = renderSection(<GoneSection />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Админка обновилась — обновите страницу.',
    );
    await user.click(screen.getByRole('button', { name: 'Обновить страницу' }));

    expect(onReload).toHaveBeenCalledOnce();
  });

  it('shows a short message for any other error, without the error itself', async () => {
    const { onReload, user } = renderSection(<BrokenSection />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    );
    expect(alert).not.toHaveTextContent('Cannot read');
    await user.click(screen.getByRole('button', { name: 'Обновить страницу' }));

    expect(onReload).toHaveBeenCalledOnce();
  });

  it('starts afresh at another address of the menu', async () => {
    const { user } = renderSection(<BrokenSection />);
    await screen.findByRole('alert');

    await user.click(screen.getByRole('link', { name: 'Другой раздел' }));

    expect(
      await screen.findByRole('heading', { name: 'Другой раздел открыт' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the menu of the panel and says it was updated, instead of a blank page', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    renderApp('/suppliers');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Админка обновилась — обновите страницу.',
    );
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Менеджеры' })).toBeInTheDocument();
  });
});
