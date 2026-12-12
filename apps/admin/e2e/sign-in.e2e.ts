import { expect, test } from '@playwright/test';

const username = process.env.E2E_USERNAME ?? '';
const issuedPassword = process.env.E2E_PASSWORD ?? '';
const chosenPassword = 'chosen in the browser 1';

// The second scenario signs in with the password the first one chose.
test.describe.configure({ mode: 'serial' });

test('a new administrator signs in, replaces the issued password and signs out', async ({
  page,
}) => {
  test.skip(username === '' || issuedPassword === '', 'E2E_USERNAME and E2E_PASSWORD are not set');
  // The page runs under the server's content security policy: anything it blocks shows up here.
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  // A blocked eval that the page catches leaves no console message, only this event.
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Имя пользователя/).fill(username);
  await page.getByLabel(/^Пароль/).fill(issuedPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Пароль выдан администратором', { exact: false })).toBeVisible();
  await page.getByLabel(/^Текущий пароль/).fill(issuedPassword);
  await page.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
  await page.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.getByRole('heading', { name: 'Клиенты' })).toBeVisible();
  // A reload keeps the session: the cookie, not the page, holds it.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Клиенты' })).toBeVisible();

  await page.getByRole('button', { name: 'Учётная запись' }).click();
  await page.getByRole('menuitem', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Имя пользователя/).fill(username);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Клиенты' })).toBeVisible();
  // Expected 401s of GET /api/auth/me (signed out) are logged by Chrome as failed resources.
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('an administrator opens an account; the manager has no managers section and is signed out when switched off', async ({
  page,
  browser,
}) => {
  test.skip(username === '' || issuedPassword === '', 'E2E_USERNAME and E2E_PASSWORD are not set');
  const managerUsername = `e2e-${Date.now()}`;

  await page.goto('/login');
  await page.getByLabel(/^Имя пользователя/).fill(username);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('link', { name: 'Менеджеры' }).click();
  await page.getByRole('button', { name: 'Добавить менеджера' }).click();
  const create = page.getByRole('dialog', { name: 'Новый менеджер' });
  await create.getByLabel(/^Имя пользователя/).fill(managerUsername);
  await create.getByLabel(/^Имя(?! пользователя)/).fill('Менеджер из браузера');
  await create.getByRole('button', { name: 'Добавить' }).click();
  const issued = page.getByRole('dialog', { name: 'Пароль выдан' });
  const managerPassword = await issued.getByLabel('Выданный пароль').inputValue();
  expect(managerPassword.length).toBeGreaterThanOrEqual(12);
  await issued.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('row', { name: /Менеджер из браузера/ })).toBeVisible();

  // The manager signs in in a browser of their own.
  const managerContext = await browser.newContext();
  try {
    const manager = await managerContext.newPage();
    await manager.goto('/login');
    await manager.getByLabel(/^Имя пользователя/).fill(managerUsername);
    await manager.getByLabel(/^Пароль/).fill(managerPassword);
    await manager.getByRole('button', { name: 'Войти' }).click();
    await manager.getByLabel(/^Текущий пароль/).fill(managerPassword);
    await manager.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
    await manager.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
    await manager.getByRole('button', { name: 'Сменить пароль' }).click();
    await expect(manager.getByRole('heading', { name: 'Клиенты' })).toBeVisible();
    await expect(manager.getByRole('link', { name: 'Менеджеры' })).toHaveCount(0);
    await manager.goto('/managers');
    await expect(manager.getByRole('heading', { name: 'Нет доступа' })).toBeVisible();

    // The administrator switches the account off: the manager's open session ends at once.
    const row = page.getByRole('row', { name: /Менеджер из браузера/ });
    await row.getByRole('button', { name: /^Действия/ }).click();
    await page.getByRole('menuitem', { name: 'Отключить' }).click();
    const switchOff = page.getByRole('dialog', { name: 'Отключить учётную запись' });
    // Stage 10, part 57: whom the customers of the account go to is chosen first.
    await switchOff
      .getByRole('combobox', { name: 'Клиентов передать' })
      .selectOption({ label: 'Никому — в список «Без ответственного»' });
    await switchOff.getByRole('button', { name: 'Отключить' }).click();
    await expect(row.getByText('Отключён')).toBeVisible();
    await manager.reload();
    await expect(manager.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();
  } finally {
    await managerContext.close();
  }
});

test('an administrator opens the sections of stage 4: the leads, the AI and its failures; the calendar of the dates fits a phone', async ({
  page,
}) => {
  test.skip(username === '' || issuedPassword === '', 'E2E_USERNAME and E2E_PASSWORD are not set');
  // Each section is a file of its own, loaded on first visit under the content security policy.
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('/login');
  await page.getByLabel(/^Имя пользователя/).fill(username);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  // The leads are on the CRM page now (stage 10, part 62): «Нужно действие» of a fresh database.
  await page.getByRole('link', { name: 'Клиенты' }).click();
  await expect(page.getByRole('heading', { name: 'Клиенты' })).toBeVisible();
  await expect(page.getByText('Дел нет. Новые появятся сами.')).toBeVisible();

  await page.getByRole('link', { name: 'Промпты' }).click();
  await expect(page.getByRole('region', { name: 'Роль и тон' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'После заявки' })).toContainText('reply_promise');
  await page.getByRole('link', { name: 'Расход' }).click();
  await expect(page.getByText('Потрачено $0 из $5')).toBeVisible();

  await page.getByRole('link', { name: 'Ошибки' }).click();
  await page.getByRole('tab', { name: 'AI' }).click();
  await expect(page.getByText('Сбоев AI нет.')).toBeVisible();

  // The calendar of the dates of «Поиск туров» on a phone (stage 10, part 79 — the owner's photo of
  // 2026-12-09: on 390 the window of «по» wider than the screen, the page moved aside): the window
  // of either field within the screen, the page no wider than it.
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/search');
    for (const field of ['Вылет с', 'Вылет по']) {
      await page.getByRole('textbox', { name: field }).click();
      const dropdown = page.locator('[data-dates-dropdown]');
      await expect(dropdown).toBeVisible();
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const box = document.querySelector('[data-dates-dropdown]')?.getBoundingClientRect();
              return (
                box !== undefined &&
                document.documentElement.scrollWidth <= window.innerWidth &&
                box.left >= 0 &&
                box.right <= window.innerWidth
              );
            }),
          { message: `${width} px, ${field}` },
        )
        .toBe(true);
      await page.keyboard.press('Escape');
      await expect(dropdown).toBeHidden();
    }
  }
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('the window of an excursion tour fits a phone: «Важно знать», the posters of migration 0130, the PDF (stage 10, part 99)', async ({
  page,
}) => {
  test.skip(username === '' || issuedPassword === '', 'E2E_USERNAME and E2E_PASSWORD are not set');
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.goto('/login');
  await page.getByLabel(/^Имя пользователя/).fill(username);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('link', { name: 'Клиенты' })).toBeVisible();

  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/ai/excursions');
    await page.getByText('Великолепный век', { exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Экскурсионный тур' });
    await expect(dialog.getByRole('textbox', { name: /Важно знать/u })).toHaveValue(
      /Группа обычно 30-35 человек/u,
    );
    await expect(dialog.getByRole('region', { name: 'Афиша «Новогодняя дата»' })).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Афиша «Январь-март»' })).toBeVisible();
    await expect(dialog.getByText('PDF программы', { exact: true })).toBeVisible();
    // The window on the whole screen, nothing of it or of the page wider than the screen.
    expect(
      await page.evaluate(() => {
        const box = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
        return (
          box !== undefined &&
          document.documentElement.scrollWidth <= window.innerWidth &&
          box.left >= 0 &&
          box.right <= window.innerWidth
        );
      }),
    ).toBe(true);
    if (process.env.E2E_SHOTS_DIR !== undefined) {
      await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/excursion-tour-${width}.png` });
      await dialog.getByRole('region', { name: 'Афиша «Январь-март»' }).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `${process.env.E2E_SHOTS_DIR}/excursion-posters-${width}.png`,
      });
    }
    await page.keyboard.press('Escape');
  }
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('an unknown API path answers JSON, not the page', async ({ request }) => {
  const res = await request.get('/api/no-such-route');

  expect(res.status()).toBe(404);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
});
