import { screen, waitFor } from '@testing-library/react';
import { QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import { mockFetch, type MockResponse } from '../test/fetch-mock.js';
import { MANAGER, renderApp, signOut, UNAUTHORIZED } from '../test/render-app.js';
import { withToday } from '../test/today.js';

const PASSWORD = 'correct horse battery';

describe('admin panel pages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('signing in', () => {
    it('sends a visitor without a session to the sign-in form, then back to the page asked for', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { user } = renderApp('/no-such-page?tab=ai');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
      expect(api.calls().find((call) => call.route === 'POST /api/auth/login')?.body).toEqual({
        username: MANAGER.username,
        password: PASSWORD,
      });
    });

    it('opens the home page with the manager’s name after signing in', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Администратор')).toBeInTheDocument();
    });

    it('checks the form before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      const { user } = renderApp('/login');

      await user.type(await screen.findByLabelText('Имя пользователя', { exact: false }), '   ');
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByText('Введите имя пользователя')).toBeInTheDocument();
      expect(screen.getByText('Введите пароль')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/login')).toBe(false);
    });

    it('says the username or the password is wrong, without saying which', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 401,
        body: {
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid username or password',
        },
      });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), 'wrong password');
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Неверное имя пользователя или пароль',
      );
    });

    it('tells how long to wait after too many attempts', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 429,
        body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many' },
        headers: { 'retry-after': '900' },
      });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте через 15 мин.');
    });

    it('says the server is not answering when a proxy answers instead of the API', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', { status: 502, text: '<html>Bad Gateway</html>' });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');
    });

    it('says a password is too long before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.click(screen.getByLabelText('Пароль', { exact: false }));
      await user.paste('x'.repeat(129));
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByText('Не длиннее 128 символов')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/login')).toBe(false);
    });

    it('sends a manager with an issued password straight to the password form', async () => {
      const api = mockFetch();
      let signedIn = false;
      const issued = { ...MANAGER, mustChangePassword: true };
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: issued } : UNAUTHORIZED));
      api.on('POST', '/auth/login', () => {
        signedIn = true;
        return { status: 200, body: { manager: issued } };
      });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByText('Пароль выдан администратором', { exact: false }),
      ).toBeInTheDocument();
    });

    it('explains a request refused as coming from another site', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', UNAUTHORIZED);
      api.on('POST', '/auth/login', {
        status: 403,
        body: { statusCode: 403, code: 'CROSS_SITE_REQUEST', message: 'Request from another site' },
      });
      const { user } = renderApp('/login');

      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'откройте админку по её основному адресу',
      );
    });

    it('offers to retry when the server cannot be reached at all', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      );
      renderApp('/');

      expect(await screen.findByText('Нет связи с сервером', { exact: false })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    });

    it('opens the page once «Повторить» reaches the server again', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      );
      const { user } = renderApp('/');
      const retry = await screen.findByRole('button', { name: 'Повторить' });

      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      await user.click(retry);

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
    });
  });

  describe('a password issued by an administrator', () => {
    it('must be replaced before anything else, then the home page opens', async () => {
      const api = mockFetch();
      let changed = false;
      api.on('GET', '/auth/me', () => ({
        status: 200,
        body: { ...MANAGER, mustChangePassword: !changed },
      }));
      api.on('POST', '/auth/password', () => {
        changed = true;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      expect(
        await screen.findByText('Пароль выдан администратором', { exact: false }),
      ).toBeInTheDocument();
      await user.type(screen.getByLabelText('Текущий пароль', { exact: false }), 'issued-password');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
      expect(api.calls().find((call) => call.route === 'POST /api/auth/password')?.body).toEqual({
        currentPassword: 'issued-password',
        newPassword: PASSWORD,
      });
    });

    it('checks length and the repeated password before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'issued');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), 'short');
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), 'other');
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByText('Не короче 6 символов')).toBeInTheDocument();
      expect(screen.getByText('Пароли не совпадают')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/password')).toBe(false);
    });

    it('lets the manager sign out instead of changing the password now', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () =>
        signedIn ? { status: 200, body: { ...MANAGER, mustChangePassword: true } } : UNAUTHORIZED,
      );
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('button', { name: 'Выйти' }));

      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
    });

    it('asks for the current password before asking the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByText('Введите текущий пароль')).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/password')).toBe(false);
    });

    it('tells how long to wait after too many wrong current passwords', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 429,
        body: { statusCode: 429, code: 'TOO_MANY_ATTEMPTS', message: 'Too many failed attempts' },
        headers: { 'retry-after': '900' },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'wrong');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте через 15 мин.');
    });

    it('says when the current password is wrong', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 403,
        body: {
          statusCode: 403,
          code: 'INVALID_CURRENT_PASSWORD',
          message: 'Current password is wrong',
        },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), 'wrong');
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Текущий пароль неверен');
    });

    it('says when the new password is the current one', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, mustChangePassword: true } });
      api.on('POST', '/auth/password', {
        status: 400,
        body: {
          statusCode: 400,
          code: 'PASSWORD_UNCHANGED',
          message: 'New password must differ from the current one',
        },
      });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), PASSWORD);
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), PASSWORD);
      await user.type(screen.getByLabelText('Новый пароль ещё раз', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Новый пароль совпадает с текущим',
      );
    });
  });

  describe('the signed-in frame', () => {
    it('signs out and returns to the sign-in form', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { user } = renderApp('/');

      await signOut(user);

      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
      expect(api.calls().some((call) => call.route === 'POST /api/auth/logout')).toBe(true);
    });

    it('stays signed out when a session check sent before the sign-out answers after it', async () => {
      const api = mockFetch();
      let signedIn = true;
      let answerLateCheck: ((reply: MockResponse) => void) | undefined;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      const { queryClient, user } = renderApp('/');
      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();

      // Something that stays on screen across the sign-out (a header, a notification badge)
      // keeps watching the manager: TanStack would otherwise cancel the check itself when every
      // page watching it unmounts, and hide the race.
      const unwatch = new QueryObserver(queryClient, {
        queryKey: CURRENT_MANAGER_KEY,
        enabled: false,
      }).subscribe(() => undefined);
      // A focus refetch leaves while still signed in and is answered only after the sign-out.
      api.on(
        'GET',
        '/auth/me',
        () =>
          new Promise<MockResponse>((resolve) => {
            answerLateCheck = resolve;
          }),
      );
      try {
        const lateCheck = queryClient.refetchQueries({ queryKey: CURRENT_MANAGER_KEY });
        await waitFor(() => {
          expect(answerLateCheck).toBeDefined();
        });
        api.on('GET', '/auth/me', UNAUTHORIZED);
        await signOut(user);
        expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();

        answerLateCheck?.({ status: 200, body: MANAGER });
        await lateCheck;
        // TanStack tells the page on the next tick: let it render whatever follows.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(screen.getByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();
        expect(queryClient.getQueryData(CURRENT_MANAGER_KEY)).toBeNull();
      } finally {
        unwatch();
      }
    });

    it('returns to the sign-in form when the session ends, and back to the same page after it', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/login', { status: 200, body: { manager: MANAGER } });
      const { queryClient, user } = renderApp('/no-such-page');
      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();

      api.on('GET', '/auth/me', UNAUTHORIZED);
      await queryClient.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      expect(await screen.findByRole('heading', { name: 'Вход в админку' })).toBeInTheDocument();

      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      await user.type(
        screen.getByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
    });

    it('keeps the page when a background check of the session fails', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      withToday(api, []);
      const { queryClient } = renderApp('/');
      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();

      api.on('GET', '/auth/me', { status: 502, text: '<html>Bad Gateway</html>' });
      await queryClient.refetchQueries({ queryKey: CURRENT_MANAGER_KEY });
      await waitFor(() => {
        expect(queryClient.getQueryState(CURRENT_MANAGER_KEY)?.status).toBe('error');
      });
      // TanStack notifies the page on the next tick: let it render the failed check.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(screen.getByRole('heading', { name: 'Здравствуйте, Анна' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    });

    it('starts whoever signs in after a sign-out at home, not at the previous page', async () => {
      const api = mockFetch();
      let signedIn = true;
      api.on('GET', '/auth/me', () => (signedIn ? { status: 200, body: MANAGER } : UNAUTHORIZED));
      api.on('POST', '/auth/logout', () => {
        signedIn = false;
        return { status: 204 };
      });
      api.on('POST', '/auth/login', () => {
        signedIn = true;
        return { status: 200, body: { manager: MANAGER } };
      });
      const { user } = renderApp('/no-such-page');

      await signOut(user);
      await user.type(
        await screen.findByLabelText('Имя пользователя', { exact: false }),
        MANAGER.username,
      );
      await user.type(screen.getByLabelText('Пароль', { exact: false }), PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Войти' }));

      expect(
        await screen.findByRole('heading', { name: 'Здравствуйте, Анна' }),
      ).toBeInTheDocument();
    });

    it('stays signed in and says so when signing out fails on the server', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/logout', { status: 503, text: 'Service Unavailable' });
      withToday(api, []);
      const { user } = renderApp('/');

      await signOut(user);

      expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось выйти');
      expect(screen.getByRole('heading', { name: 'Здравствуйте, Анна' })).toBeInTheDocument();
    });

    it('offers the password form from the account menu, inside the frame', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      const { user } = renderApp('/');

      await user.click(await screen.findByRole('button', { name: 'Учётная запись' }));
      await user.click(screen.getByRole('menuitem', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
      expect(screen.getByRole('navigation', { name: 'Меню' })).toBeInTheDocument();
    });

    it('changes the password from the menu and stays in the frame', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      api.on('POST', '/auth/password', { status: 204 });
      const { user } = renderApp('/change-password');

      await user.type(await screen.findByLabelText('Текущий пароль', { exact: false }), PASSWORD);
      await user.type(screen.getByLabelText(/^Новый пароль(?! ещё)/), 'another long password');
      await user.type(
        screen.getByLabelText('Новый пароль ещё раз', { exact: false }),
        'another long password',
      );
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Пароль изменён');
      expect(screen.getByRole('button', { name: 'Учётная запись' })).toBeInTheDocument();
      expect(screen.getByLabelText('Текущий пароль', { exact: false })).toHaveValue('');
    });

    it('shows a not-found page for an unknown address', async () => {
      const api = mockFetch();
      api.on('GET', '/auth/me', { status: 200, body: MANAGER });
      renderApp('/no-such-page');

      expect(
        await screen.findByRole('heading', { name: 'Такой страницы нет' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole('link', { name: 'На главную' })).toBeInTheDocument(),
      );
    });
  });
});
