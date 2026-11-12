import type { SupplierView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const SYNCED_AT = '2026-10-07T22:01:00.000Z';
const TRIED_AT = '2026-10-08T04:00:00.000Z';
const RETRY_AT = '2026-10-08T04:07:30.000Z';

const KOMPAS: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  code: 'kompas',
  name: 'Kompas',
  envIndex: 1,
  configured: true,
  enabled: true,
  commissionPercent: 7.5,
  hotelDetails: false,
  catalog: {
    lastSuccessAt: SYNCED_AT,
    lastAttemptAt: SYNCED_AT,
    outcome: 'ok',
    error: 'kept 30 hotels and 2 resorts of countries 6 active: …',
    summary: {
      departures: 2,
      countries: 10,
      routes: 14,
      resorts: 120,
      meals: 8,
      hotels: 4000,
      skipped: { resorts: 0, meals: 0, hotels: 3 },
      held: { all: false, countries: ['6'], departures: [], routes: 0, resorts: 2, hotels: 30 },
    },
    job: null,
  },
};

const CRYSTAL: SupplierView = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
  code: 'crystalbay',
  name: 'Crystal Bay',
  envIndex: 2,
  configured: false,
  enabled: true,
  commissionPercent: null,
  hotelDetails: false,
  catalog: {
    lastSuccessAt: null,
    lastAttemptAt: null,
    outcome: null,
    error: null,
    summary: null,
    job: null,
  },
};

/** Kompas refused the token at the last attempt; its previous catalog is still there. */
const KOMPAS_REFUSED: SupplierView = {
  ...KOMPAS,
  catalog: {
    ...KOMPAS.catalog,
    lastAttemptAt: TRIED_AT,
    outcome: 'auth',
    error: 'supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
  },
};

const withJob = (
  supplier: SupplierView,
  job: NonNullable<SupplierView['catalog']['job']>,
): SupplierView => ({ ...supplier, catalog: { ...supplier.catalog, job } });

function signedInAdmin(list: SupplierView[] = [KOMPAS, CRYSTAL], unused: number[] = []): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/suppliers', { status: 200, body: { suppliers: list, unusedEnvIndexes: unused } });
  return api;
}

const table = () => screen.getByRole('table', { name: 'Поставщики' });
const supplierRow = (name: string) => within(table()).getByRole('row', { name: new RegExp(name) });
const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/** An item of the menu «⋯» of a supplier's row. */
async function menuItem(
  user: { click: (element: Element) => Promise<void> },
  name: string,
  item: string,
) {
  const row = await waitFor(() => supplierRow(name));
  await user.click(within(row).getByRole('button', { name: `Действия: ${name}` }));
  return screen.getByRole('menuitem', { name: item });
}

describe('the «Поставщики» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows each supplier with its state', async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Поставщики' }));

    expect(await screen.findByRole('heading', { name: 'Поставщики' })).toBeInTheDocument();
    // The title shows at once; the rows come with the answer.
    const kompas = await waitFor(() => supplierRow('Kompas'));
    expect(within(kompas).getByText('Настроен')).toBeInTheDocument();
    expect(within(kompas).getByRole('switch', { name: 'Включён: Kompas' })).toBeChecked();
    expect(within(kompas).getByText('Работает')).toBeInTheDocument();
    expect(within(kompas).getByText(`Обновлён ${formatDateTime(SYNCED_AT)}`)).toBeInTheDocument();
    // The text matcher reads the no-break space of `4 000` as a plain one.
    expect(
      within(kompas).getByText(
        'Городов вылета: 2 · стран: 10 · курортов: 120 · питания: 8 · отелей: 4 000',
      ),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Не прочитано строк ответа и пропущено — курортов: 0, питания: 0, отелей: 3',
      ),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Оставлены активными, хотя поставщик перестал их присылать, — отелей: 30, курортов: 2; страны (номера у поставщика): 6. Если повторится, изменения примутся.',
      ),
    ).toBeInTheDocument();
    expect(within(kompas).getByText('7,5 %')).toBeInTheDocument();
    // A successful sync's sentence about what it held back is shown in Russian, not as is.
    expect(within(kompas).queryByText(/kept 30 hotels/)).toBeNull();

    const crystal = supplierRow('Crystal Bay');
    expect(within(crystal).getByText('Не настроен')).toBeInTheDocument();
    expect(
      within(crystal).getByText('Не заданы переменные SUPPLIER_2_BASE_URL и SUPPLIER_2_API_TOKEN'),
    ).toBeInTheDocument();
    expect(within(crystal).getByText('Каталог не загружен')).toBeInTheDocument();
    expect(within(crystal).getByText('Ещё не обновлялся')).toBeInTheDocument();
    expect(within(crystal).getByText('не задана')).toBeInTheDocument();
  });

  it('offers no sync of the catalog of a supplier the server has no address of', async () => {
    signedInAdmin();
    const { user } = renderApp('/suppliers');

    expect(await menuItem(user, 'Crystal Bay', 'Обновить каталог')).toBeDisabled();
  });

  it('marks a supplier that refuses us as not working, in Russian, with the details', async () => {
    signedInAdmin([KOMPAS_REFUSED, CRYSTAL]);
    renderApp('/suppliers');

    const kompas = await waitFor(() => supplierRow('Kompas'));

    expect(within(kompas).getByText('Не работает')).toBeInTheDocument();
    expect(
      within(kompas).getByText('Поставщик не пускает: не принят токен или IP сервера'),
    ).toBeInTheDocument();
    expect(
      within(kompas).getByText(`Последняя попытка ${formatDateTime(TRIED_AT)}`),
    ).toBeInTheDocument();
    expect(within(kompas).getByText(`Обновлён ${formatDateTime(SYNCED_AT)}`)).toBeInTheDocument();
    expect(
      within(kompas).getByText(
        'Подробности: supplier request SearchTour_TOWNFROMS failed: auth (HTTP 403)',
      ),
    ).toBeInTheDocument();
  });

  it('says which supplier variables nobody uses', async () => {
    signedInAdmin([KOMPAS, CRYSTAL], [3, 5]);
    renderApp('/suppliers');

    expect(
      await screen.findByText(
        'Заданы переменные SUPPLIER_3_*, SUPPLIER_5_*, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
      ),
    ).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/suppliers');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Поставщики' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/suppliers'))).toBe(false);
  });

  it('switches a supplier off and on', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/suppliers/${KOMPAS.id}`, {
      status: 200,
      body: { supplier: { ...KOMPAS, enabled: false } },
    });
    const { user } = renderApp('/suppliers');

    // Switching off asks first.
    await user.click(
      within(await waitFor(() => supplierRow('Kompas'))).getByRole('switch', {
        name: 'Включён: Kompas',
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Отключить поставщика «Kompas»?' });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Выключить' }));

    await waitFor(() => {
      expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(1);
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[0]?.body).toEqual({
      enabled: false,
    });
    // The list is asked for again: the server decides what is stored.
    await waitFor(() => {
      expect(requests(api, 'GET /api/suppliers')).toHaveLength(2);
    });
  });

  it('switches the descriptions of hotels of a supplier on, and shows whose are on (stage 5, part 6)', async () => {
    const api = signedInAdmin([{ ...KOMPAS, hotelDetails: true }, CRYSTAL]);
    api.on('PATCH', `/suppliers/${CRYSTAL.id}`, {
      status: 200,
      body: { supplier: { ...CRYSTAL, hotelDetails: true } },
    });
    const { user } = renderApp('/suppliers');

    const kompas = within(await waitFor(() => supplierRow('Kompas')));
    const crystal = within(supplierRow('Crystal Bay'));
    expect(kompas.getByRole('switch', { name: 'Описания отелей: Kompas' })).toBeChecked();
    expect(crystal.getByRole('switch', { name: 'Описания отелей: Crystal Bay' })).not.toBeChecked();
    // Switching on is done at once, without a question.
    await user.click(crystal.getByRole('switch', { name: 'Описания отелей: Crystal Bay' }));

    await waitFor(() => {
      expect(requests(api, `PATCH /api/suppliers/${CRYSTAL.id}`)).toHaveLength(1);
    });
    expect(requests(api, `PATCH /api/suppliers/${CRYSTAL.id}`)[0]?.body).toEqual({
      hotelDetails: true,
    });
  });

  it('switches one supplier at a time', async () => {
    const api = signedInAdmin();
    let answer!: () => void;
    api.on(
      'PATCH',
      `/suppliers/${KOMPAS.id}`,
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve({ status: 200, body: { supplier: { ...KOMPAS, enabled: false } } });
        }),
    );
    const { user } = renderApp('/suppliers');
    const switchOff = (name: string) =>
      within(supplierRow(name)).getByRole('switch', { name: `Включён: ${name}` });

    await waitFor(() => supplierRow('Kompas'));
    await user.click(switchOff('Kompas'));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Выключить' }),
    );

    await waitFor(() => {
      expect(switchOff('Crystal Bay')).toBeDisabled();
    });
    answer();
    await waitFor(() => {
      expect(switchOff('Crystal Bay')).toBeEnabled();
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(1);
  });

  it('changes the commission only within its range, and clears it with an empty field', async () => {
    const api = signedInAdmin();
    api.on('PATCH', `/suppliers/${KOMPAS.id}`, {
      status: 200,
      body: { supplier: { ...KOMPAS, commissionPercent: 10.25 } },
    });
    const { user } = renderApp('/suppliers');
    await user.click(await menuItem(user, 'Kompas', 'Изменить комиссию'));
    const dialog = await screen.findByRole('dialog', { name: 'Комиссия: Kompas' });
    const field = within(dialog).getByRole('textbox', { name: 'Комиссия, %' });
    expect(field).toHaveValue('7,5');

    await user.clear(field);
    await user.type(field, '100,5');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText('Число от 0 до 100, не больше двух знаков после запятой'),
    ).toBeInTheDocument();
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '10,25');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[0]?.body).toEqual({
      commissionPercent: 10.25,
    });

    await user.click(await menuItem(user, 'Kompas', 'Изменить комиссию'));
    const again = await screen.findByRole('dialog', { name: 'Комиссия: Kompas' });
    await user.clear(within(again).getByRole('textbox', { name: 'Комиссия, %' }));
    await user.click(within(again).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)).toHaveLength(2);
    });
    expect(requests(api, `PATCH /api/suppliers/${KOMPAS.id}`)[1]?.body).toEqual({
      commissionPercent: null,
    });
  });

  it('asks for a catalog sync and says it is queued', async () => {
    const api = signedInAdmin();
    const queued = withJob(KOMPAS, { state: 'queued', requestedAt: TRIED_AT, retryAt: null });
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 200,
      body: { queued: true, supplier: queued },
    });
    const { user } = renderApp('/suppliers');
    await waitFor(() => supplierRow('Kompas'));
    api.on('GET', '/suppliers', {
      status: 200,
      body: { suppliers: [queued, CRYSTAL], unusedEnvIndexes: [] },
    });

    await user.click(await menuItem(user, 'Kompas', 'Обновить каталог'));

    expect(
      await screen.findByText('Обновление каталога «Kompas» поставлено в очередь.'),
    ).toBeInTheDocument();
    expect(
      await within(supplierRow('Kompas')).findByText(`В очереди с ${formatDateTime(TRIED_AT)}`),
    ).toBeInTheDocument();
  });

  it.each([
    [
      'running',
      { state: 'running' as const, requestedAt: TRIED_AT, retryAt: null },
      'Каталог «Kompas» уже обновляется.',
      `Обновляется (запрошено ${formatDateTime(TRIED_AT)})`,
    ],
    [
      'waiting for a retry',
      { state: 'waiting_retry' as const, requestedAt: TRIED_AT, retryAt: RETRY_AT },
      `Обновление каталога «Kompas» уже идёт: попытка не удалась, следующая — ${formatDateTime(RETRY_AT)}.`,
      `Попытка не удалась, следующая — ${formatDateTime(RETRY_AT)}`,
    ],
  ])('says that a sync is already %s, and until when', async (_name, job, answer, state) => {
    const pending = withJob(KOMPAS, job);
    const api = signedInAdmin([pending, CRYSTAL]);
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 200,
      body: { queued: false, supplier: pending },
    });
    const { user } = renderApp('/suppliers');
    const kompas = await waitFor(() => supplierRow('Kompas'));
    expect(within(kompas).getByText(state)).toBeInTheDocument();

    await user.click(await menuItem(user, 'Kompas', 'Обновить каталог'));

    expect(await screen.findByText(answer)).toBeInTheDocument();
  });

  it('says why a sync was refused', async () => {
    const api = signedInAdmin([{ ...KOMPAS }, CRYSTAL]);
    api.on('POST', `/suppliers/${KOMPAS.id}/sync`, {
      status: 409,
      body: { statusCode: 409, code: 'SUPPLIER_NOT_CONFIGURED', message: 'not configured' },
    });
    const { user } = renderApp('/suppliers');

    await user.click(await menuItem(user, 'Kompas', 'Обновить каталог'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
    );
  });
});
