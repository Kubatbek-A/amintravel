import { expect, test } from '@playwright/test';

const email = process.env.E2E_EMAIL ?? '';
const issuedPassword = process.env.E2E_PASSWORD ?? '';
const chosenPassword = 'chosen in the browser 1';

test('a new administrator signs in, replaces the issued password and signs out', async ({
  page,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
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

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(issuedPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Пароль выдан администратором', { exact: false })).toBeVisible();
  await page.getByLabel(/^Текущий пароль/).fill(issuedPassword);
  await page.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
  await page.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // A reload keeps the session: the cookie, not the page, holds it.
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // Expected 401s of GET /api/auth/me (signed out) are logged by Chrome as failed resources.
  expect(consoleErrors.filter((text) => !text.includes('401'))).toEqual([]);
});

test('an unknown API path answers JSON, not the page', async ({ request }) => {
  const res = await request.get('/api/no-such-route');

  expect(res.status()).toBe(404);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
});
