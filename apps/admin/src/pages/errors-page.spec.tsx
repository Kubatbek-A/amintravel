import type {
  DeadLetterJob,
  DeadLetterJobsResponse,
  ErrorLogSummary,
  SupplierErrorEntry,
  SupplierErrorsResponse,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { pathNow, renderAt } from '../test/deals.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
const JOB_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const AT = '2026-10-08T05:00:00.000Z';
const CURSOR = `1791435600000000_${'019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01'}`;

const SUMMARY: ErrorLogSummary = {
  suppliers: [
    {
      supplierId: KOMPAS,
      code: 'kompas',
      name: 'Kompas',
      lastDay: 3,
      latest: { code: 'auth', action: 'SearchTour_TOWNFROMS', detail: null, occurredAt: AT },
    },
    { supplierId: CRYSTAL, code: 'crystalbay', name: 'Crystal Bay', lastDay: 0, latest: null },
  ],
  jobs: { total: 2, sources: [{ name: 'catalog.sync', count: 2 }] },
};

const entry = (overrides: Partial<SupplierErrorEntry> = {}): SupplierErrorEntry => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
  supplierId: KOMPAS,
  supplierName: 'Kompas',
  action: 'SearchTour_TOWNFROMS',
  code: 'auth',
  samoCode: null,
  httpStatus: 403,
  detail: 'blacklisted address 23.88.122.57',
  durationMs: 1234,
  occurredAt: AT,
  ...overrides,
});

const JOB: DeadLetterJob = {
  id: JOB_ID,
  source: 'catalog.sync',
  failedAt: AT,
  firstQueuedAt: AT,
  attempts: 4,
  error: { name: 'SupplierError', message: 'supplier request SearchTour_TOWNFROMS failed: auth' },
  data: [
    { key: 'phone', value: null, label: null },
    { key: 'supplierId', value: KOMPAS, label: 'Kompas' },
  ],
  moreFields: 0,
  redriveConflict: false,
  keepUntil: '2027-10-08T05:00:00.000Z',
};

function signedInAdmin(
  errors: SupplierErrorsResponse = { entries: [entry()], nextBefore: null },
  jobs: DeadLetterJobsResponse = { jobs: [JOB], nextBefore: null },
): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/errors/summary', { status: 200, body: SUMMARY });
  api.on('GET', '/errors/suppliers', { status: 200, body: errors });
  api.on('GET', '/errors/jobs', { status: 200, body: jobs });
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/**
 * Every address `fetch` was called with, query string included: the panel always passes it as a
 * string (api/client.ts).
 */
const urls = () => vi.mocked(fetch).mock.calls.map(([input]) => input as string);

describe('the addresses of the «Ошибки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the tab and the filters the address names, and an old link on the first tab', async () => {
    const api = signedInAdmin();
    api.on('GET', '/errors/deliveries', { status: 200, body: { failures: [], nextBefore: null } });
    api.on('GET', '/errors/ai', { status: 200, body: { failures: [], nextBefore: null } });
    const view = renderAt('/errors/delivery');

    expect(
      await screen.findByRole('tab', { name: 'Доставка', selected: true }),
    ).toBeInTheDocument();
    view.unmount();

    const again = renderAt(`/errors/suppliers?supplier=${KOMPAS}&code=auth`);
    expect(
      await screen.findByRole('tab', { name: /^Поставщики/, selected: true }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: 'Поставщик' })).toHaveValue(KOMPAS);
    await waitFor(() =>
      expect(
        urls().some((url) => url.includes(`supplierId=${KOMPAS}`) && url.includes('code=auth')),
      ).toBe(true),
    );
    await again.user.click(screen.getByRole('tab', { name: 'AI' }));
    await waitFor(() => expect(pathNow()).toBe('/errors/ai'));
    again.unmount();

    renderAt('/errors');
    expect(
      await screen.findByRole('tab', { name: /^Поставщики/, selected: true }),
    ).toBeInTheDocument();
    expect(pathNow()).toBe('/errors/suppliers');
  });
});

describe('the «Ошибки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is in the menu of an administrator and shows each supplier's failures in plain words", async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Ошибки' }));

    expect(await screen.findByRole('heading', { name: 'Ошибки' })).toBeInTheDocument();
    // The title shows at once; the cards of the suppliers come with the summary.
    const kompas = await screen.findByRole('group', { name: 'Kompas' });
    expect(within(kompas).getByText('За сутки: 3')).toBeInTheDocument();
    expect(
      within(kompas).getByText(`Последний сбой: Нет доступа, ${formatDateTime(AT)}`),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Crystal Bay' })).getByText('Сбоев нет'),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Сбои запросов к поставщикам' });
    const [row] = within(table).getAllByRole('row').slice(1);
    expect(within(row!).getByText('Нет доступа')).toBeInTheDocument();
    expect(within(row!).getByText(/IP сервера не в списке разрешённых/)).toBeInTheDocument();
    expect(within(row!).getByText('SearchTour_TOWNFROMS')).toBeInTheDocument();
    expect(within(row!).getByText('blacklisted address 23.88.122.57')).toBeInTheDocument();
    expect(within(row!).getByText('HTTP 403')).toBeInTheDocument();
    expect(within(row!).getByText('1,2 с')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/errors');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ошибки' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/errors'))).toBe(false);
  });

  it('asks for the failures of one supplier and one code, and for older ones on request', async () => {
    signedInAdmin({ entries: [entry()], nextBefore: CURSOR });
    const { user } = renderApp('/errors');
    await screen.findByRole('table', { name: 'Сбои запросов к поставщикам' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Поставщик' }), 'Kompas');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Что случилось' }),
      'Слишком широкий диапазон',
    );
    await waitFor(() => {
      expect(urls()).toContain(`/api/errors/suppliers?supplierId=${KOMPAS}&code=narrow_range`);
    });
    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => {
      expect(urls()).toContain(
        `/api/errors/suppliers?supplierId=${KOMPAS}&code=narrow_range&before=${CURSOR}`,
      );
    });
  });

  it('lists the jobs that failed for good, showing ids and hiding the rest of their data', async () => {
    signedInAdmin();
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));

    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });
    const [row] = within(table).getAllByRole('row').slice(1);
    expect(within(row!).getByText('Обновление каталога поставщика')).toBeInTheDocument();
    expect(
      within(row!).getByText('supplier request SearchTour_TOWNFROMS failed: auth'),
    ).toBeInTheDocument();
    expect(within(row!).getByText('supplierId: Kompas')).toBeInTheDocument();
    expect(within(row!).getByText('phone: скрыто')).toBeInTheDocument();
    expect(within(row!).getByText('4')).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Очередь' }).querySelectorAll('option')[1],
    ).toHaveTextContent('Обновление каталога поставщика (2)');
  });

  it('drops the queue filter once its queue has no jobs left', async () => {
    const api = signedInAdmin();
    api.on('DELETE', `/errors/jobs/${JOB_ID}`, { status: 200, body: { deleted: true } });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Очередь' }),
      'catalog.sync',
    );
    await waitFor(() => {
      expect(urls().some((url) => url.includes('source=catalog.sync'))).toBe(true);
    });
    api.on('GET', '/errors/summary', {
      status: 200,
      body: { ...SUMMARY, jobs: { total: 0, sources: [] } },
    });
    api.on('GET', '/errors/jobs', { status: 200, body: { jobs: [], nextBefore: null } });
    const before = requests(api, 'GET /api/errors/jobs').length;

    await user.click(await screen.findByRole('button', { name: 'Удалить' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Удалить задачу' })).getByRole('button', {
        name: 'Удалить',
      }),
    );

    await waitFor(() => {
      const later = requests(api, 'GET /api/errors/jobs').slice(before);
      expect(later.at(-1)!.search).not.toContain('source=');
    });
    expect(screen.getByRole('combobox', { name: 'Очередь' })).toHaveValue('');
  });

  it('sends a job back to its queue after asking, and says so', async () => {
    const api = signedInAdmin();
    api.on('POST', `/errors/jobs/${JOB_ID}/redrive`, {
      status: 200,
      body: { outcome: 'redriven' },
    });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Перезапустить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Перезапустить задачу' });
    expect(within(dialog).getByText(/Обновление каталога поставщика/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Задача перезапущена: она снова в своей очереди.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests(api, `POST /api/errors/jobs/${JOB_ID}/redrive`)).toHaveLength(1);
    await waitFor(() => {
      expect(requests(api, 'GET /api/errors/jobs').length).toBeGreaterThan(1);
    });
  });

  it('says why a job was not sent back', async () => {
    const api = signedInAdmin();
    api.on('POST', `/errors/jobs/${JOB_ID}/redrive`, {
      status: 200,
      body: { outcome: 'conflict' },
    });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Перезапустить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Перезапустить задачу' });
    await user.click(within(dialog).getByRole('button', { name: 'Перезапустить' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Не перезапущена: такая задача уже стоит в очереди.',
    );
  });

  it('deletes a job only once it is confirmed', async () => {
    const api = signedInAdmin();
    api.on('DELETE', `/errors/jobs/${JOB_ID}`, { status: 200, body: { deleted: true } });
    const { user } = renderApp('/errors');
    await user.click(await screen.findByRole('tab', { name: /Задачи/ }));
    const table = await screen.findByRole('table', { name: 'Задачи, которые не выполнились' });

    await user.click(within(table).getByRole('button', { name: 'Удалить' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Удалить задачу' })).getByRole('button', {
        name: 'Отмена',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `DELETE /api/errors/jobs/${JOB_ID}`)).toHaveLength(0);

    await user.click(within(table).getByRole('button', { name: 'Удалить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Удалить задачу' });
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Задача удалена.');
    expect(requests(api, `DELETE /api/errors/jobs/${JOB_ID}`)).toHaveLength(1);
  });
});
