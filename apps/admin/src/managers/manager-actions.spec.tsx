import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, type MockResponse, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const ME = {
  id: MANAGER.id,
  username: MANAGER.username,
  name: MANAGER.name,
  role: 'admin',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-10-01T05:00:00.000Z',
} as const;
const BORIS = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  username: 'boris',
  name: 'Борис',
  role: 'manager',
  active: true,
  mustChangePassword: false,
  createdAt: '2026-10-02T05:00:00.000Z',
} as const;
const VERA = {
  ...BORIS,
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  username: 'vera',
  name: 'Вера',
  active: false,
} as const;

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/managers', { status: 200, body: { managers: [ME, BORIS, VERA] } });
  return api;
}

const rowOf = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
/** An action of a row: its menu «⋯» opened, the item found. */
async function rowAction(
  user: { click: (element: Element) => Promise<void> },
  row: HTMLElement | Promise<HTMLElement>,
  action: string,
) {
  await user.click(within(await row).getByRole('button', { name: /^Действия/ }));
  return screen.getByRole('menuitem', { name: action });
}
const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

describe('changing accounts in the «Менеджеры» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens an account and shows its password once', async () => {
    const api = signedInAdmin();
    api.on('POST', '/managers', {
      status: 201,
      body: {
        manager: {
          ...BORIS,
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
          username: 'gleb',
          name: 'Глеб',
          mustChangePassword: true,
        },
        temporaryPassword: 'Xk3-issued-once-pw',
      },
    });
    const { user } = renderApp('/managers');

    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });
    await user.type(within(dialog).getByLabelText('Имя пользователя', { exact: false }), ' Gleb ');
    await user.type(within(dialog).getByLabelText(/^Имя(?! пользователя)/), 'Глеб');
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Xk3-issued-once-pw');
    expect(within(issued).getByText(/показывается один раз/)).toBeInTheDocument();
    expect(within(issued).getByText('gleb')).toBeInTheDocument();
    expect(requests(api, 'POST /api/managers')[0]?.body).toEqual({
      username: 'gleb',
      name: 'Глеб',
      role: 'admin',
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/managers').length).toBeGreaterThan(1);
    });

    await user.click(within(issued).getByRole('button', { name: 'Готово' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByDisplayValue('Xk3-issued-once-pw')).not.toBeInTheDocument();
  });

  it('checks the form before asking the server: the rule of the username, and a name taken', async () => {
    const api = signedInAdmin();
    api.on('POST', '/managers', {
      status: 409,
      body: { statusCode: 409, code: 'MANAGER_USERNAME_TAKEN', message: 'Taken' },
    });
    const { user } = renderApp('/managers');
    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });
    const username = within(dialog).getByLabelText('Имя пользователя', { exact: false });

    await user.type(username, 'boris@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    expect(within(dialog).getByText(/^От 3 до 30 знаков/)).toBeInTheDocument();
    expect(within(dialog).getByText('Введите имя (до 100 символов)')).toBeInTheDocument();
    expect(requests(api, 'POST /api/managers')).toHaveLength(0);

    // Taken by an account of the list, in another case: said at once, nothing sent.
    await user.clear(username);
    await user.type(username, 'BORIS');
    expect(within(dialog).getByText('Такое имя уже занято')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Имя(?! пользователя)/), 'Борис');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    expect(requests(api, 'POST /api/managers')).toHaveLength(0);

    // Taken in between, by an account the list does not have yet: the server says so.
    await user.clear(username);
    await user.type(username, 'boris2');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    expect(await within(dialog).findByText('Такое имя уже занято')).toBeInTheDocument();
  });

  it('renames and changes the role, sending only what changed', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, { status: 200, body: { manager: BORIS } });
    const { user } = renderApp('/managers');

    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Изменить'),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `PATCH /api/managers/${BORIS.id}`)[0]?.body).toEqual({ role: 'admin' });
  });

  it('shows the new name in the header when an administrator renames themselves', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${ME.id}`, () => {
      // From now on the server knows the manager by the new name.
      api.on('GET', '/auth/me', { status: 200, body: { ...MANAGER, name: 'Анна Петрова' } });
      return { status: 200, body: { manager: { ...ME, name: 'Анна Петрова' } } };
    });
    const { user } = renderApp('/managers');
    const header = await screen.findByRole('banner');
    expect(await within(header).findByText('Анна')).toBeInTheDocument();

    await user.click(await rowAction(user, rowOf('Анна'), 'Изменить'));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    const name = within(dialog).getByLabelText(/^Имя(?! пользователя)/);
    await user.clear(name);
    await user.type(name, 'Анна Петрова');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(header).findByText('Анна Петрова')).toBeInTheDocument();
  });

  it('keeps an administrator from changing their own role or switching themselves off', async () => {
    signedInAdmin();
    const { user } = renderApp('/managers');

    const own = await screen.findByRole('row', { name: /Анна/ });
    await user.click(within(own).getByRole('button', { name: /^Действия/ }));
    expect(screen.queryByRole('menuitem', { name: 'Отключить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Сбросить пароль' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    expect(within(dialog).getByRole('radio', { name: 'Менеджер' })).toBeDisabled();
    expect(within(dialog).getByText('Свою роль изменить нельзя')).toBeInTheDocument();
  });

  it('explains a change refused because the account no longer exists', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, {
      status: 404,
      body: { statusCode: 404, code: 'MANAGER_NOT_FOUND', message: 'Manager not found' },
    });
    const { user } = renderApp('/managers');

    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Изменить'),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Изменить учётную запись' });
    await user.click(within(dialog).getByRole('radio', { name: 'Администратор' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Учётная запись не найдена');
  });

  it('keeps a password shown once from being closed by Esc, the X or a failed refresh', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, {
      status: 200,
      body: { temporaryPassword: 'Kp2-kept-on-screen' },
    });
    const { user, queryClient } = renderApp('/managers');
    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Сбросить пароль'),
    );
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Сбросить пароль' })).getByRole('button', {
        name: 'Выдать новый пароль',
      }),
    );
    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });

    await user.keyboard('{Escape}');
    api.on('GET', '/managers', { status: 502, text: '<html>Bad Gateway</html>' });
    await queryClient.refetchQueries({ queryKey: ['managers'] });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('dialog', { name: 'Пароль выдан' })).toBe(issued);
    expect(
      within(issued)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Скопировать', 'Готово']);
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Kp2-kept-on-screen');
  });

  it('shows the password at once even when the list refresh after it hangs', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, () => {
      // From now on the list does not answer at all.
      api.on('GET', '/managers', () => new Promise<MockResponse>(() => undefined));
      return { status: 200, body: { temporaryPassword: 'Hn4-not-waiting' } };
    });
    const { user } = renderApp('/managers');
    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Сбросить пароль'),
    );
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Сбросить пароль' })).getByRole('button', {
        name: 'Выдать новый пароль',
      }),
    );

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Hn4-not-waiting');
  });

  it('cannot be closed while the account is being opened: the answer carries the password', async () => {
    const api = signedInAdmin();
    let answer: ((reply: MockResponse) => void) | undefined;
    api.on(
      'POST',
      '/managers',
      () =>
        new Promise<MockResponse>((resolve) => {
          answer = resolve;
        }),
    );
    const { user } = renderApp('/managers');
    await user.click(await screen.findByRole('button', { name: 'Добавить менеджера' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый менеджер' });
    await user.type(within(dialog).getByLabelText('Имя пользователя', { exact: false }), 'gleb');
    await user.type(within(dialog).getByLabelText(/^Имя(?! пользователя)/), 'Глеб');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => {
      expect(answer).toBeDefined();
    });

    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Новый менеджер' })).toBeInTheDocument();

    answer?.({
      status: 201,
      body: {
        manager: {
          ...BORIS,
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15',
          username: 'gleb',
          name: 'Глеб',
        },
        temporaryPassword: 'Gl3-answered-later',
      },
    });
    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Gl3-answered-later');
  });

  it('switches an account off only after a confirmation', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${BORIS.id}`, {
      status: 200,
      body: { manager: { ...BORIS, active: false } },
    });
    const { user } = renderApp('/managers');

    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Отключить'),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Отключить учётную запись' });
    expect(within(dialog).getByText(/все её сеансы завершатся сразу/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(requests(api, `PATCH /api/managers/${BORIS.id}`)).toHaveLength(0);

    await user.click(await rowAction(user, rowOf('Борис'), 'Отключить'));
    const again = await screen.findByRole('dialog', { name: 'Отключить учётную запись' });
    // The choice of whom the customers go to is made on purpose: the button waits for it.
    const submit = within(again).getByRole('button', { name: 'Отключить' });
    expect(submit).toBeDisabled();
    await user.selectOptions(
      within(again).getByLabelText('Клиентов передать'),
      'Никому — в список «Без ответственного»',
    );
    await user.click(submit);

    await waitFor(() => {
      expect(requests(api, `PATCH /api/managers/${BORIS.id}`)[0]?.body).toEqual({
        active: false,
        customersTo: null,
      });
    });
  });

  it('switches an account back on at once', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/managers/${VERA.id}`, {
      status: 200,
      body: { manager: { ...VERA, active: true } },
    });
    const { user } = renderApp('/managers');

    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Вера/ }), 'Включить'),
    );

    await waitFor(() => {
      expect(requests(api, `PATCH /api/managers/${VERA.id}`)[0]?.body).toEqual({ active: true });
    });
  });

  it('resets a password after a confirmation and shows the new one once', async () => {
    const api = signedInAdmin();
    api.on('POST', `/managers/${BORIS.id}/password-reset`, {
      status: 200,
      body: { temporaryPassword: 'Nw7-reset-once-pw' },
    });
    const { user } = renderApp('/managers');

    await user.click(
      await rowAction(user, await screen.findByRole('row', { name: /Борис/ }), 'Сбросить пароль'),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Сбросить пароль' });
    await user.click(within(dialog).getByRole('button', { name: 'Выдать новый пароль' }));

    const issued = await screen.findByRole('dialog', { name: 'Пароль выдан' });
    expect(within(issued).getByLabelText('Выданный пароль')).toHaveValue('Nw7-reset-once-pw');
    expect(requests(api, `POST /api/managers/${BORIS.id}/password-reset`)).toHaveLength(1);
  });
});
