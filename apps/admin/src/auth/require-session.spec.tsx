import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense, use } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, UNAUTHORIZED } from '../test/render-app.js';
import { RequireSession } from './require-session.js';
import { CURRENT_MANAGER_KEY, createQueryClient, useLogin, useLogout } from './session.js';

/** A promise the test resolves when it wants: until then, whatever `use`s it stays suspended. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

function GuardedPage() {
  const logout = useLogout();
  return (
    <>
      <h1>Guarded page</h1>
      <button type="button" onClick={() => logout.mutate()}>
        Sign out
      </button>
    </>
  );
}

/**
 * The sign-in form's address: it waits for `ready` first, which holds the router's navigation
 * (a transition) uncommitted, exactly as a slow device does, while urgent updates still render.
 */
function LoginRoute({ ready }: { ready: Promise<void> }) {
  use(ready);
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return (
    <>
      <h1>Sign-in form</h1>
      <p>{`returns to: ${from ?? 'home'}`}</p>
      <LoginButton />
      <OpenSettingsButton />
    </>
  );
}

function LoginButton() {
  const login = useLogin();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() =>
        login.mutate(
          { username: MANAGER.username, password: 'correct horse battery' },
          { onSuccess: () => void navigate('/settings') },
        )
      }
    >
      Sign in
    </button>
  );
}

function OpenSettingsButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate('/settings')}>
      Open settings
    </button>
  );
}

function renderGuarded(ready: Promise<void>) {
  const queryClient = createQueryClient({ retryDelay: 0 });
  queryClient.setQueryData(CURRENT_MANAGER_KEY, MANAGER);
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={createI18n()}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/settings']}>
          <Suspense fallback={<p>loading</p>}>
            <Routes>
              <Route path="/login" element={<LoginRoute ready={ready} />} />
              <Route
                path="/settings"
                element={
                  <RequireSession>
                    <GuardedPage />
                  </RequireSession>
                }
              />
            </Routes>
          </Suspense>
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>,
  );
  return { queryClient, user };
}

describe('RequireSession', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the sign-in form no page to return to after a sign-out, even when the page renders again before the router moves', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/logout', { status: 204 });
    const loginPage = gate();
    const { queryClient, user } = renderGuarded(loginPage.promise);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    // The router's move to /login is held. The cache tells the guarded page on the next tick, so
    // it renders again at its old address /settings, signed out, and redirects from there.
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole('heading', { name: 'Guarded page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign-in form' })).not.toBeInTheDocument();

    await act(async () => {
      loginPage.open();
      await loginPage.promise;
    });

    expect(await screen.findByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
    expect(screen.getByText('returns to: home')).toBeInTheDocument();
  });

  it('still returns to the page when the server ends a session started after a sign-out', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/logout', { status: 204 });
    api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
    const loginPage = gate();
    loginPage.open();
    const { queryClient, user } = renderGuarded(loginPage.promise);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Guarded page' })).toBeInTheDocument();

    api.on('GET', '/auth/me', UNAUTHORIZED);
    await queryClient.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });

    expect(await screen.findByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
    expect(screen.getByText('returns to: /settings')).toBeInTheDocument();
  });

  it('still returns to the page when the server ends a session that another tab signed in', async () => {
    const api = mockFetch();
    api.on('POST', '/auth/logout', { status: 204 });
    const loginPage = gate();
    loginPage.open();
    const { queryClient, user } = renderGuarded(loginPage.promise);

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
    // Signed in from another tab: this one learns it from GET /auth/me, not from its own form.
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    await queryClient.refetchQueries({ queryKey: CURRENT_MANAGER_KEY });
    await user.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(await screen.findByRole('heading', { name: 'Guarded page' })).toBeInTheDocument();

    api.on('GET', '/auth/me', UNAUTHORIZED);
    await queryClient.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });

    expect(await screen.findByRole('heading', { name: 'Sign-in form' })).toBeInTheDocument();
    expect(screen.getByText('returns to: /settings')).toBeInTheDocument();
  });
});
