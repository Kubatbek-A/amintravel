import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { addressNow, pathNow, renderAt } from '../test/deals.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const CHANGED_AT = '2026-10-06T20:30:00.000Z';
const EARLIER = '2026-10-06T05:00:00.000Z';

/** A setting as the API lists it: its default, unless the test stores something. */
const view = (key: SettingKey, stored: Partial<SettingView> = {}): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
  ...stored,
});

const STORED: Partial<Record<SettingKey, Partial<SettingView>>> = {
  'search.supplierTimeoutSeconds': {
    value: 20,
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
  'search.cacheMinutes': { storedValueIgnored: true, updatedAt: CHANGED_AT },
  'business.kgsRates': {
    value: { USD: 87.45, EUR: 101.2 },
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
  'whatsapp.allowedNumbers': {
    value: ['996555123456'],
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
};
const LIST = { settings: SETTING_KEYS.map((key) => view(key, STORED[key])) };

const FIRST_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
      key: 'search.supplierTimeoutSeconds',
      oldValue: null,
      newValue: 20,
      managerName: 'Анна',
      createdAt: CHANGED_AT,
    },
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
      key: 'business.kgsRates',
      oldValue: { USD: 86 },
      newValue: { USD: 87.45, EUR: 101.2 },
      managerName: null,
      createdAt: EARLIER,
    },
  ],
  nextBefore: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
};
const SECOND_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
      key: 'search.removedLongAgo',
      oldValue: null,
      newValue: 3,
      managerName: 'Борис',
      createdAt: '2026-10-01T05:00:00.000Z',
    },
  ],
  nextBefore: null,
};

/** The block «Курс сома» (stage 10, part 59): dollars of Kompas, euros refused. */
const KGS_RATES = {
  fromKompas: true,
  stale: false,
  currencies: [
    {
      currency: 'USD',
      rate: 87.5,
      source: 'kompas',
      fetchedAt: CHANGED_AT,
      derived: false,
      refused: null,
    },
    {
      currency: 'EUR',
      rate: 100,
      source: 'kompas',
      fetchedAt: EARLIER,
      derived: true,
      refused: { rate: 112, kept: 100, at: CHANGED_AT },
    },
  ],
};

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: LIST });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  api.on('GET', '/kgs-rates', { status: 200, body: KGS_RATES });
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/** The row of a setting in the table of its group. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(label),
  });

describe('the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator: a page per group, without the groups of the AI', async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Настройки' }));

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    // The first group opens; the others are chosen from the list of the groups.
    const groups = await screen.findByRole('combobox', { name: 'Группы настроек' });
    expect(groups).toHaveValue('business');
    expect(
      within(groups)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Бизнес',
      'CRM',
      'Поиск',
      'Поставщики',
      'Отели',
      'WhatsApp',
      'Instagram',
      'Сторож и сверка',
      'Хранение и приватность',
      'Журнал изменений',
    ]);
    const rates = await waitFor(() => settingRow('Бизнес', 'Курс сома'));
    expect(within(rates).getByText('USD 87,45 · EUR 101,2')).toBeInTheDocument();
    expect(within(rates).getByTitle('По умолчанию: не задан')).toBeInTheDocument();

    await user.selectOptions(groups, 'search');

    const timeout = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));
    expect(within(timeout).getByText('20 с')).toBeInTheDocument();
    // The default is in the tip of the value, not in a column of its own.
    expect(within(timeout).getByTitle('По умолчанию: 90 с')).toBeInTheDocument();
    expect(within(timeout).getByText('Изменена')).toBeInTheDocument();
    const concurrency = settingRow('Поиск', 'Одновременных запросов к поставщику');
    expect(within(concurrency).getAllByText('8')).toHaveLength(1);
    expect(within(concurrency).queryByText('Изменена')).not.toBeInTheDocument();
    expect(
      within(settingRow('Поиск', 'Срок кеша поиска')).getByTitle(
        'Сохранённое значение не подходит — действует значение по умолчанию',
      ),
    ).toBeInTheDocument();

    // The page of a group is a page of its own: the list of the groups is drawn anew.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Группы настроек' }), 'whatsapp');
    const allowed = await waitFor(() => settingRow('WhatsApp', 'Разрешённые номера'));
    expect(within(allowed).getByText('+996555123456')).toBeInTheDocument();
    expect(
      within(settingRow('WhatsApp', 'Исключения «Отвечать всем»')).getByText(
        'нет — ни один чат не обрабатывается',
      ),
    ).toBeInTheDocument();
  });

  it('shows «Запросы к Booking.com» first in «Отели», off, with what stops (stage 10, part 108)', async () => {
    signedInAdmin();
    renderApp('/settings/hotels');
    const label = 'Запросы к Booking.com: фото, ссылки и сведения об отелях';
    const row = await waitFor(() => settingRow('Отели', label));
    expect(within(row).getByRole('switch', { name: label })).not.toBeChecked();
    expect(
      within(row).getByText(/Уже найденные ссылки, рейтинги, сведения и фото остаются/),
    ).toBeInTheDocument();
    const rows = within(screen.getByRole('table', { name: 'Отели' })).getAllByRole('row');
    expect(rows[1]).toBe(row);
  });

  it('opens the group of the address, and an old link to a group of the AI on «Настройки AI»', async () => {
    signedInAdmin();
    const view = renderApp('/settings/crm');

    expect(await screen.findByRole('table', { name: 'CRM' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Группы настроек' })).toHaveValue('crm');
    view.unmount();

    renderApp('/settings/pace');
    expect(await screen.findByRole('heading', { name: 'Настройки AI' })).toBeInTheDocument();
  });

  it('switches the nightly updates at the suppliers off in «Поставщики»: on by default again (stage 10, part 110)', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/suppliers.nightlySync', {
      status: 200,
      body: {
        setting: view('suppliers.nightlySync', { value: false, overridden: true }),
        changed: true,
      },
    });
    const { user } = renderApp('/settings/suppliers');
    const label = 'Ночные обновления у поставщиков: каталоги, отели, календарь вылетов';
    const row = await waitFor(() => settingRow('Поставщики', label));
    expect(
      within(row).getByText(/каталог, новые отели и календарь вылетов не обновляются/),
    ).toBeInTheDocument();
    expect(within(row).getByText(/«Поставщики» → «Обновить каталог»/)).toBeInTheDocument();
    expect(within(row).getByText(/По умолчанию включено/)).toBeInTheDocument();
    const toggle = within(row).getByRole('switch', { name: label });
    expect(toggle).toBeChecked();

    await user.click(toggle);

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')[0]?.body).toEqual({
      value: false,
    });
  });

  it('finds a setting by its name in any group and leads to it', async () => {
    signedInAdmin();
    const { user } = renderAt('/settings/search');
    await screen.findByRole('table', { name: 'Поиск' });

    await user.type(screen.getByRole('textbox', { name: 'Найти настройку' }), 'курс');
    const found = screen.getByRole('list', { name: 'Найденные настройки' });
    await user.click(within(found).getByText('Курс сома'));

    await waitFor(() => expect(pathNow()).toBe('/settings/business'));
    expect(addressNow().get('focus')).toBe('business.kgsRates');
    expect(await screen.findByRole('table', { name: 'Бизнес' })).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/settings');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Настройки' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/settings'))).toBe(false);
  });

  it('changes a number only within its range', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds', { value: 30 }), changed: true },
    });
    const { user } = renderApp('/settings/search');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Время на запрос к поставщику' });
    const field = within(dialog).getByRole('textbox', { name: 'Время на запрос к поставщику' });
    expect(field).toHaveValue('20');
    expect(within(dialog).getByText('Целое число от 3 с до 120 с')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '200');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(within(dialog).getByText('Введите целое число от 3 до 120')).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')[0]?.body).toEqual({
      value: 30,
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('sets the som rates of some currencies, checking each one', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/business.kgsRates', {
      status: 200,
      body: { setting: view('business.kgsRates'), changed: true },
    });
    const { user } = renderApp('/settings/business');
    const row = await waitFor(() => settingRow('Бизнес', 'Курс сома'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Курс сома' });
    const field = (currency: string) => within(dialog).getByRole('textbox', { name: currency });
    expect(field('USD')).toHaveValue('87,45');
    expect(field('EUR')).toHaveValue('101,2');
    // Stage 10, part 59: som, dollars and euros only.
    expect(within(dialog).queryByRole('textbox', { name: 'RUB' })).toBeNull();
    expect(within(dialog).queryByRole('textbox', { name: 'KZT' })).toBeNull();
    await user.clear(field('EUR'));
    await user.type(field('EUR'), '101,27271');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText('Число от 0,0001 до 10 000, не больше 4 знаков после запятой'),
    ).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(0);

    await user.clear(field('EUR'));
    await user.type(field('EUR'), '95,8');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/business.kgsRates')[0]?.body).toEqual({
      value: { USD: 87.45, EUR: 95.8 },
    });
  });

  it('sets the allowed WhatsApp numbers one per line, naming a line that is not a number', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/whatsapp.allowedNumbers', {
      status: 200,
      body: { setting: view('whatsapp.allowedNumbers'), changed: true },
    });
    const { user } = renderApp('/settings/whatsapp');
    const row = await waitFor(() => settingRow('WhatsApp', 'Разрешённые номера'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Разрешённые номера' });
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });
    expect(field).toHaveValue('+996555123456');
    await user.type(field, '{Enter}0555 123 456{Enter}+7 (701) 234-56-78');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText(
        'Строка 2: «0555 123 456» — не номер в международном формате (+996 555 123 456)',
      ),
    ).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '+996 555 123 456{Enter}+7 (701) 234-56-78{Enter}996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')[0]?.body).toEqual({
      value: ['996555123456', '77012345678'],
    });
  });

  it('refuses more allowed numbers than the list takes', async () => {
    const api = signedInAdmin();
    const { user } = renderApp('/settings/whatsapp');
    const row = await waitFor(() => settingRow('WhatsApp', 'Разрешённые номера'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Разрешённые номера' });
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });
    await user.clear(field);
    // Pasted at once: typing 21 lines key by key would only make the test slow.
    await user.click(field);
    await user.paste(
      Array.from({ length: 21 }, (_, i) => `+99655500${String(i).padStart(4, '0')}`).join('\n'),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(within(dialog).getByText('Не больше 20 номеров')).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(0);
  });

  it('keeps the dialog open with the reason when the server refuses the value', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.offersForAi', {
      status: 400,
      body: { statusCode: 400, code: 'VALIDATION_FAILED', message: 'Request validation failed' },
    });
    const { user } = renderApp('/settings/search');
    const row = await waitFor(() => settingRow('Поиск', 'Предложений для AI'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Предложений для AI' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Сервер не принял значение');
  });

  it('resets a changed setting to its default', async () => {
    const api = signedInAdmin();
    api.on('DELETE', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds'), changed: true },
    });
    const { user } = renderApp('/settings/search');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    // The reset is in the dialog of the setting, offered only for a changed value.
    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Время на запрос к поставщику' });
    await user.click(within(dialog).getByRole('button', { name: 'Сбросить' }));

    await waitFor(() => {
      expect(requests(api, 'DELETE /api/settings/search.supplierTimeoutSeconds')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('shows the history newest first and loads older changes on request', async () => {
    const api = signedInAdmin();
    let page = 0;
    api.on('GET', '/settings/history', () => {
      page += 1;
      return { status: 200, body: page === 1 ? FIRST_PAGE : SECOND_PAGE };
    });
    const { user } = renderApp('/settings/history');

    const table = await screen.findByRole('table', { name: 'Журнал изменений' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      `${formatDateTime(CHANGED_AT)}Время на запрос к поставщикупо умолчанию20 сАнна`,
      `${formatDateTime(EARLIER)}Курс сомаUSD 86USD 87,45 · EUR 101,2—`,
    ]);

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByText('search.removedLongAgo')).toBeInTheDocument();
    const urls = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => (typeof input === 'string' ? input : ''));
    expect(urls).toContain(`/api/settings/history?before=${FIRST_PAGE.nextBefore}`);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('says when nothing has been changed yet', async () => {
    signedInAdmin();
    renderApp('/settings/history');

    expect(await screen.findByText('Изменений ещё не было.')).toBeInTheDocument();
  });

  it('offers to retry when the settings cannot be loaded, and shows them once they can', async () => {
    const api = signedInAdmin();
    api.on('GET', '/settings', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/settings/search');

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');

    api.on('GET', '/settings', { status: 200, body: LIST });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('table', { name: 'Поиск' })).toBeInTheDocument();
  });
});

describe('the block «Курс сома» (stage 10, part 59)', () => {
  it('shows the rates of Kompas with their dates, a refused value with both numbers, and refreshes them', async () => {
    const api = signedInAdmin();
    api.on('POST', '/kgs-rates/refresh', {
      status: 200,
      body: { outcome: 'unchanged', status: KGS_RATES },
    });
    const { user } = renderApp('/settings/business');

    const block = await screen.findByRole('region', { name: 'Курс сома' });
    expect(
      await within(block).findByText(`Компас, ${formatDateTime(CHANGED_AT)}`),
    ).toBeInTheDocument();
    expect(
      within(block).getByText(
        `Компас, ${formatDateTime(EARLIER)}, расчётный (через другую валюту Компаса)`,
      ),
    ).toBeInTheDocument();
    expect(within(block).getByRole('alert')).toHaveTextContent(
      'Новый курс EUR от Компаса 112 не принят',
    );
    expect(within(block).getByRole('alert')).toHaveTextContent('от действующего 100');

    await user.click(within(block).getByRole('button', { name: 'Обновить сейчас' }));

    expect(await within(block).findByRole('status')).toHaveTextContent('Курс Компаса тот же.');
    expect(requests(api, 'POST /api/kgs-rates/refresh')).toHaveLength(1);
  });

  it('says the rates are set by hand and offers no refresh while the switch is off', async () => {
    const api = signedInAdmin();
    api.on('GET', '/kgs-rates', { status: 200, body: { ...KGS_RATES, fromKompas: false } });
    renderApp('/settings/business');

    const block = await screen.findByRole('region', { name: 'Курс сома' });
    expect(await within(block).findByText(/Курс вводится вручную/)).toBeInTheDocument();
    expect(within(block).queryByRole('button', { name: 'Обновить сейчас' })).toBeNull();
    expect(within(block).queryByRole('alert')).toBeNull();
  });
});
