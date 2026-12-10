/*
 * Screenshots of every page of the panel at the widths it must look right at (stage 9, part 2).
 * Not a test: run with node against the panel of the seeded database (README, «Админка: просмотр
 * с данными»):
 *
 *   SHOTS_DIR=/tmp/shots node apps/admin/e2e/shots.ts <stage> [name-filter] [--routes=file.json]
 *     [--widths=1000,1440] [--manager] [--signed-out] [--mock]
 *
 * `--mock` (stage 10, part 58): no database, no API — the requests of the panel are answered in the
 * browser by e2e/search-mock.ts (the search of «Поиск туров» with its results); only the routes of
 * the search make sense with it: `node apps/admin/e2e/shots.ts <stage> search --mock`.
 *
 * Signs in (SHOTS_USERNAME, SHOTS_PASSWORD; the seeded administrator by default), opens each route —
 * `:conversation`, `:deal`, `:lead`, `:customer` are the first of their lists — does its clicks,
 * saves `<SHOTS_DIR>/<stage>/<name>-<width>.png` and prints per page two numbers: how far the page
 * goes past the window to the side (must be 0) and how many elements on screen scroll vertically
 * (must be 1, or what the plan names); and `drop` — how far an open calendar of the dates goes past
 * the window to either side (stage 10, part 79: must be 0).
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

/**
 * The answers of the API of `--mock`: node runs the file itself (its `.ts` name), the types come
 * from the same file.
 */
const MOCK_MODULE: string = './search-mock.ts';
const { installSearchMock } = (await import(MOCK_MODULE)) as typeof import('./search-mock.js');

interface Step {
  /** A control by its role and accessible name, clicked. */
  role?: 'button' | 'tab' | 'link' | 'row' | 'menuitem' | 'switch' | 'combobox' | 'option';
  name?: string;
  /** Or a field by the start of its label, clicked (a list of the form opens). */
  label?: string;
  /** Or a CSS selector, clicked (the first match). */
  css?: string;
  /** Or a pause, ms. */
  wait?: number;
  /** Or the page scrolled so that the element (CSS, the first match) is at the top of the window. */
  into?: string;
  /** Or a scroll of the element (CSS) to its top. */
  scrollTop?: string;
  /** Or keys pressed in the field with the focus (stage 10, part 91). */
  press?: string;
  /** Or text typed into it. */
  type?: string;
}

interface Route {
  name: string;
  path: string;
  steps?: Step[];
}

const ROUTES: Route[] = [
  { name: 'today', path: '/' },
  { name: 'conversations', path: '/conversations' },
  { name: 'conversation', path: '/conversations/:conversation' },
  {
    name: 'conversation-trace',
    path: '/conversations/:conversation',
    steps: [{ css: '[data-trace-toggle]' }, { wait: 500 }],
  },
  {
    name: 'conversation-menu',
    path: '/conversations/:conversation',
    steps: [{ role: 'button', name: 'Ещё действия' }],
  },
  { name: 'deals', path: '/deals' },
  { name: 'deals-filters', path: '/deals', steps: [{ css: '[data-filters-toggle]' }] },
  { name: 'deal-chat', path: '/deals?deal=:deal' },
  { name: 'deal-history', path: '/deals?deal=:deal&tab=history' },
  { name: 'deals-empty', path: '/deals?q=zzzzzz' },
  { name: 'leads', path: '/leads' },
  { name: 'lead', path: '/leads/:lead' },
  { name: 'customer', path: '/customers/:customer' },
  { name: 'search', path: '/search' },
  ...searchRoutes(),
  { name: 'ai-prompts', path: '/ai/prompts' },
  { name: 'ai-prompt-edit', path: '/ai/prompts', steps: [{ css: '[data-prompt-edit]' }] },
  { name: 'ai-knowledge', path: '/ai/knowledge' },
  { name: 'ai-knowledge-new', path: '/ai/knowledge', steps: [{ css: '[data-article-new]' }] },
  { name: 'ai-hotels', path: '/ai/hotels' },
  { name: 'ai-hotels-new', path: '/ai/hotels', steps: [{ css: '[data-hotel-new]' }] },
  { name: 'ai-test-chat', path: '/ai/test-chat' },
  { name: 'ai-settings', path: '/ai/settings' },
  { name: 'ai-usage', path: '/ai/usage' },
  { name: 'channels', path: '/channels' },
  { name: 'suppliers', path: '/suppliers' },
  { name: 'managers', path: '/managers' },
  { name: 'managers-new', path: '/managers', steps: [{ css: '[data-manager-new]' }] },
  { name: 'settings-business', path: '/settings/business' },
  { name: 'settings-crm', path: '/settings/crm' },
  { name: 'settings-whatsapp', path: '/settings/whatsapp' },
  {
    name: 'settings-edit',
    path: '/settings/search',
    steps: [{ css: '[data-setting-edit]' }],
  },
  { name: 'settings-history', path: '/settings/history' },
  { name: 'errors-suppliers', path: '/errors/suppliers' },
  { name: 'errors-jobs', path: '/errors/jobs' },
  { name: 'errors-delivery', path: '/errors/delivery' },
  { name: 'errors-ai', path: '/errors/ai' },
  { name: 'change-password', path: '/change-password' },
  { name: 'not-found', path: '/no-such-page' },
];

/**
 * The states of «Поиск туров» (stage 10, part 58): the form filled, the results, a card open, the
 * window of a tour — with `--mock`, the made-up search of search-mock.ts.
 */
function searchRoutes(): Route[] {
  const filled: Step[] = [
    { label: 'Город вылета' },
    { role: 'option', name: 'Алматы' },
    { label: 'Страна' },
    { role: 'option', name: 'Вьетнам' },
  ];
  const found: Step[] = [...filled, { css: 'button[type="submit"]' }, { wait: 1200 }];
  /** The results at the top of the window: the form above them is shot of its own. */
  const results = '[data-shot="results"], [role="toolbar"]';
  return [
    // With the legend of the kinds of the days under the dates (stage 10, parts 75 and 77).
    { name: 'search-form', path: '/search', steps: [...filled, { wait: 800 }] },
    // The calendar of the dates: the days by the prices of the tours, the price under the number,
    // and the seats of their flights (stage 10, parts 74, 75 and 77).
    {
      name: 'search-calendar',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет по' }, { wait: 600 }],
    },
    // The calendar of the first field too (stage 10, part 79: on a phone each keeps to the screen).
    {
      name: 'search-calendar-from',
      path: '/search',
      steps: [...filled, { wait: 800 }, { label: 'Вылет с' }, { wait: 600 }],
    },
    // The checks of the form at their fields, the focus at the first (stage 10, part 91).
    {
      name: 'search-form-errors',
      path: '/search',
      steps: [
        { label: 'Ночей от' },
        { press: 'Control+A' },
        { type: '12' },
        { css: 'button[type="submit"]' },
        { wait: 400 },
      ],
    },
    { name: 'search-results', path: '/search', steps: [...found, { into: results }] },
    // The window of the rows dropped (stage 10, part 83): an administrator's.
    {
      name: 'search-rows-window',
      path: '/search',
      steps: [...found, { role: 'button', name: 'Отброшенные варианты' }, { wait: 800 }],
    },
    // On a phone the summary is folded: opened first from the drawer of the order.
    {
      name: 'search-rows-phone',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Сортировка' },
        { wait: 400 },
        { role: 'button', name: 'Сводка по поставщикам' },
        { wait: 300 },
        { css: '.mantine-Drawer-close' },
        { wait: 400 },
        { role: 'button', name: 'Отброшенные варианты' },
        { wait: 800 },
      ],
    },
    {
      name: 'search-card',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Показать варианты: Cuu Long' },
        { wait: 800 },
        { into: 'article[aria-label^="Cuu Long"]' },
      ],
    },
    // Every variant of a hotel loaded at the first opening of its card (stage 10, part 84).
    {
      name: 'search-variants',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Показать варианты: Cuu Long' },
        { wait: 1500 },
        { into: 'article[aria-label^="Cuu Long"]' },
      ],
    },
    {
      name: 'search-window',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Показать варианты: TTC Lotus' },
        { wait: 600 },
        { role: 'button', name: 'Открыть тур: Superior' },
        { wait: 1500 },
      ],
    },
    {
      name: 'search-window-empty',
      path: '/search',
      steps: [
        ...found,
        { role: 'button', name: 'Показать варианты: Cuu Long' },
        { wait: 600 },
        { role: 'button', name: 'Открыть тур: TWIN' },
        { wait: 1500 },
      ],
    },
  ];
}

const SIZES: Record<number, number> = {
  1000: 700,
  1280: 800,
  1440: 900,
  390: 844,
  360: 780,
  768: 1024,
};

const args = process.argv.slice(2);
const stage = args.find((arg) => !arg.startsWith('--')) ?? 'now';
const filter = args.filter((arg) => !arg.startsWith('--'))[1];
const option = (name: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const widths = (option('widths') ?? '1000,1280,1440,390').split(',').map(Number);
const routesFile = option('routes');
const asManager = args.includes('--manager');
/** Shots of the pages before signing in (the sign-in form). */
const signedOut = args.includes('--signed-out');
/** The API answered in the browser (search-mock.ts): no sign-in, no database. */
const mocked = args.includes('--mock');
const routes: Route[] = (
  routesFile === undefined ? ROUTES : (JSON.parse(readFileSync(routesFile, 'utf8')) as Route[])
).filter((route) => filter === undefined || route.name.includes(filter));

const base = process.env.SHOTS_BASE_URL ?? 'http://127.0.0.1:5273';
const username = process.env.SHOTS_USERNAME ?? (asManager ? 'manager' : 'admin');
const password = process.env.SHOTS_PASSWORD ?? 'amin-ui-local-1';
const outDir = join(process.env.SHOTS_DIR ?? join(tmpdir(), 'amin-shots'), stage);
mkdirSync(outDir, { recursive: true });

/** Side overflow of the page, and the elements on screen that scroll vertically. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const overflowX = root.scrollWidth - root.clientWidth;
    const scrollers: string[] = [];
    if (
      root.scrollHeight > root.clientHeight + 1 &&
      getComputedStyle(root).overflowY !== 'hidden'
    ) {
      const body = getComputedStyle(document.body).overflowY;
      if (body !== 'hidden') scrollers.push('document');
    }
    // With a dialog or a drawer open, what lies under its overlay does not count: only the dialog.
    const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
      (dialog) => dialog.getBoundingClientRect().width > 0,
    );
    if (dialogs.length > 0) scrollers.length = 0;
    for (const element of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (dialogs.length > 0 && !dialogs.some((dialog) => dialog.contains(element))) continue;
      const style = getComputedStyle(element);
      if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') continue;
      if (element.scrollHeight <= element.clientHeight + 1) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
      if (style.visibility === 'hidden') continue;
      const label =
        element.getAttribute('data-scroll') ??
        element.getAttribute('aria-label') ??
        element.className.toString().split(' ').slice(0, 2).join('.');
      scrollers.push(`${element.tagName.toLowerCase()}[${label}]`);
    }
    // An open calendar of the dates past the window to either side, px (stage 10, part 79).
    let drop = 0;
    for (const dropdown of Array.from(document.querySelectorAll('[data-dates-dropdown]'))) {
      const box = dropdown.getBoundingClientRect();
      if (box.width === 0) continue;
      drop = Math.max(drop, Math.ceil(box.right - window.innerWidth), Math.ceil(-box.left));
    }
    return { overflowX, scrollers, drop };
  });
}

/**
 * The answer of the API to the page's own request: a `Secure` session cookie reaches the API from
 * the browser on 127.0.0.1, not from Playwright's request context.
 */
async function read(page: Page, path: string): Promise<string> {
  return page.evaluate(async (url) => (await fetch(url)).text(), `${base}${path}`);
}

async function firstId(page: Page, path: string): Promise<string> {
  const match = /"id":"([0-9a-f-]{36})"/.exec(await read(page, path));
  return match?.[1] ?? 'none';
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ locale: 'ru-RU' });
  const page = await context.newPage();
  if (mocked) await installSearchMock(page);
  if (!signedOut && !mocked) {
    await page.goto(`${base}/login`);
    await page.getByLabel(/^Имя пользователя/).fill(username);
    await page.getByLabel(/^Пароль/).fill(password);
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  }
  const ids: Record<string, string> = mocked
    ? {}
    : {
        conversation: await firstId(page, '/api/conversations'),
        deal: await firstId(page, '/api/deals'),
        lead: await firstId(page, '/api/leads'),
        customer:
          /"customer":\{"id":"([0-9a-f-]{36})"/.exec(await read(page, '/api/deals'))?.[1] ?? 'none',
      };
  const rows: string[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: SIZES[width] ?? 800 });
    for (const route of routes) {
      const path = route.path.replace(
        /:(conversation|deal|lead|customer)\b/g,
        (_, key: string) => ids[key] ?? key,
      );
      await page.goto(`${base}${path}`);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(400);
      let note = '';
      for (const step of route.steps ?? []) {
        try {
          if (step.wait !== undefined) await page.waitForTimeout(step.wait);
          else if (step.into !== undefined)
            await page
              .locator(step.into)
              .first()
              .evaluate((element) => element.scrollIntoView({ block: 'start' }));
          else if (step.label !== undefined)
            await page
              .getByLabel(new RegExp(`^${step.label}`))
              .first()
              .click({ timeout: 3000 });
          else if (step.css !== undefined)
            await page.locator(step.css).first().click({ timeout: 3000 });
          else if (step.press !== undefined) await page.keyboard.press(step.press);
          else if (step.type !== undefined) await page.keyboard.type(step.type);
          else if (step.scrollTop !== undefined)
            await page
              .locator(step.scrollTop)
              .first()
              .evaluate((element) => element.scrollTo(0, 0));
          else if (step.role !== undefined)
            await page.getByRole(step.role, { name: step.name }).first().click({ timeout: 3000 });
          await page.waitForTimeout(300);
        } catch {
          note = ' (step failed)';
        }
      }
      const { overflowX, scrollers, drop } = await measure(page);
      await page.screenshot({ path: join(outDir, `${route.name}-${width}.png`) });
      rows.push(
        `${String(width).padEnd(5)} ${route.name.padEnd(22)} x=${overflowX} y=${scrollers.length} drop=${drop} ${scrollers.join(' ')}${note}`,
      );
    }
  }
  process.stdout.write(`${rows.join('\n')}\n`);
} finally {
  await browser.close();
}
