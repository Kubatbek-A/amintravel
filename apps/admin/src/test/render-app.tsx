import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';

/** The whole panel at one URL, with a fresh query cache: what a browser tab would show. */
export function renderApp(path = '/') {
  // No waiting between retries: a test of a failed request is not a test of the delay.
  const queryClient = createQueryClient({ retryDelay: 0 });
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App i18n={createI18n()} queryClient={queryClient} env="test" />
    </MemoryRouter>,
  );
  return { ...view, user, queryClient };
}

export const MANAGER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  email: 'ana@example.com',
  name: 'Анна',
  role: 'admin',
  mustChangePassword: false,
} as const;

export const UNAUTHORIZED = {
  status: 401,
  body: { statusCode: 401, code: 'UNAUTHORIZED', message: 'Sign in required' },
};

/** Signs out through the account menu of the header. */
export async function signOut(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Учётная запись' }));
  await user.click(screen.getByRole('menuitem', { name: 'Выйти' }));
}
