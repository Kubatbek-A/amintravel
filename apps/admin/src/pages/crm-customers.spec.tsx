import type { CustomerListItem } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, customer, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCard } from '../test/customers.js';
import { crmRow, lastRows, rowsCalls, withCard } from '../test/crm.js';
import { addressNow, BAKYT, dealSummary, pathNow, renderAt } from '../test/deals.js';

/** What the add dialog answers: the customer as `POST /customers` gives them. */
const item = (overrides: Partial<CustomerListItem> = {}): CustomerListItem => ({
  customer: customer(),
  instagram: 'aigul.travel',
  source: 'call',
  tags: ['vip'],
  lastContactAt: AT,
  assignedManager: BAKYT,
  openDeal: { id: dealSummary().id, stage: 'lead', assignedManager: BAKYT },
  archivedAt: null,
  createdAt: AT,
  ...overrides,
});

/** The list of the customers is the tab «Все в работе»; the card opens over it (`withCard`). */
function withList(api: ReturnType<typeof signedIn>, rows = [aigul()]) {
  withCard(api, { card: customerCard(), rows });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
}

/** The row of the customer of these tests: the number, the username, the open deal, the tags. */
const aigul = () =>
  crmRow(dealSummary({ assignedManager: BAKYT }), {
    instagram: 'aigul.travel',
    source: 'call',
    tags: ['vip'],
    holder: BAKYT,
  });

/*
 * The list of the customers (stage 10, part 46) is the tab «Все в работе» of the CRM page (part 62;
 * task 11): the search, the source, the tag and the holder are the filters of the CRM page, the
 * archive is the tab «Завершённые», «Добавить клиента» is a button of the page.
 */
describe('the CRM page: the customers', () => {
  beforeAll(() => import('./crm-page.js'));

  it('shows a customer with the number, the username, the open deal and the last contact', async () => {
    const api = signedIn(STAFF);
    withList(api);
    renderAt('/?tab=open');

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/?tab=open&customer=${CUSTOMER}`,
    );
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByText('@aigul.travel')).toBeInTheDocument();
    expect(within(row).getByText('Заявка')).toBeInTheDocument();
    expect(within(row).getByText('Бакыт')).toBeInTheDocument();
    expect(within(row).getByText('vip')).toBeInTheDocument();
  });

  // The list of the customers showed the source («Звонок»): the row of the CRM page shows it too.
  it('shows the source of the customer in the row', async () => {
    const api = signedIn(STAFF);
    withList(api);
    renderAt('/?tab=open');

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    expect(within(within(table).getAllByRole('row')[1]!).getByText('Звонок')).toBeInTheDocument();
  });

  it('says what will be here when there is nobody yet', async () => {
    const api = signedIn(STAFF);
    withList(api, []);
    renderAt('/?tab=open');
    expect(await screen.findByText('Клиентов в работе нет.')).toBeInTheDocument();
  });

  it('keeps the archive in the tab «Завершённые», with the mark of it', async () => {
    const api = signedIn(STAFF);
    withList(api, [crmRow(null, { archivedAt: AT })]);
    renderAt('/customers?archived=yes');

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    // The old address of the archive opens the tab.
    expect(addressNow().get('tab')).toBe('closed');
    expect(lastRows(api).get('tab')).toBe('closed');
    expect(within(table).getByText('В архиве')).toBeInTheDocument();
  });

  it('opens the old address of the list with its search, source, tag and holder', async () => {
    const api = signedIn(STAFF);
    withList(api);
    renderAt(`/customers?q=555&source=office&tag=vip&manager=${BAKYT.id}`);

    await screen.findByRole('table', { name: 'Клиенты' });
    expect(addressNow().get('tab')).toBe('open');
    expect(pathNow()).toBe('/');
    expect(lastRows(api).get('q')).toBe('555');
    expect(lastRows(api).get('source')).toBe('office');
    expect(lastRows(api).get('tag')).toBe('vip');
    expect(lastRows(api).get('assignee')).toBe(BAKYT.id);
  });

  it('searches and filters through the address', async () => {
    const api = signedIn(STAFF);
    withList(api);
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });

    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), '555 12');
    await user.tab();
    await waitFor(() => expect(lastRows(api).get('q')).toBe('555 12'));
    await user.click(screen.getByRole('button', { name: /^Фильтры/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Источник' }), 'office');
    await waitFor(() => expect(lastRows(api).get('source')).toBe('office'));
    // Not here any more: the filter «Открытая сделка» (the customers without a deal). They are in
    // «Все в работе» with the stage «Без этапа».
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ответственный' }), BAKYT.id);
    await waitFor(() => expect(lastRows(api).get('assignee')).toBe(BAKYT.id));
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(addressNow().toString()).toBe('tab=open'));
    expect([...lastRows(api).keys()].sort()).toEqual(['scope', 'sort', 'tab']);
    expect(rowsCalls(api).length).toBeGreaterThan(1);
  });

  it('adds a customer and opens the new card', async () => {
    const api = signedIn(STAFF);
    withList(api);
    api.on('POST', '/customers', {
      status: 201,
      body: { created: true, matchedBy: null, customer: item() },
    });
    const { user } = renderAt('/?tab=open');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });

    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Айгуль');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996 555 12 34 56');
    await user.type(within(dialog).getByRole('textbox', { name: /Instagram/ }), '@Aigul');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Источник' }), 'call');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    // The card opens over the list, in the address of the page.
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(pathNow()).toBe('/');
    const post = api.calls().find((call) => call.route === 'POST /api/customers');
    expect(post?.body).toEqual({
      name: 'Айгуль',
      phone: '+996 555 12 34 56',
      instagram: '@Aigul',
      source: 'call',
    });
  });

  it('shows each error under its field and asks nothing', async () => {
    const api = signedIn(STAFF);
    withList(api);
    const { user } = renderAt('/?tab=open');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });

    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '0555 123 456');
    await user.type(within(dialog).getByRole('textbox', { name: /Instagram/ }), 'не ник');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(within(dialog).getByText('Укажите имя')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Номер в международном виде, с кодом страны: +996 555 123 456'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Имя пользователя Instagram: латинские буквы, цифры, точка и _'),
    ).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'POST /api/customers')).toBe(false);
  });

  it('names the customer who has the number already and opens them', async () => {
    const api = signedIn(STAFF);
    withList(api);
    api.on('POST', '/customers', {
      status: 200,
      body: { created: false, matchedBy: 'phone', customer: item() },
    });
    const { user } = renderAt('/?tab=open');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Другая');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(
      await within(dialog).findByText('Клиент с этим номером уже есть: Айгуль.'),
    ).toBeInTheDocument();
    expect(addressNow().has('customer')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Открыть карточку' }));
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(pathNow()).toBe('/');
  });

  it('says that the customer who has the number is in the archive, and brings them back', async () => {
    const api = signedIn(STAFF);
    withList(api);
    api.on('POST', '/customers', {
      status: 200,
      body: { created: false, matchedBy: 'phone', customer: item({ archivedAt: AT }) },
    });
    api.on('PATCH', `/customers/${CUSTOMER}`, {
      status: 200,
      body: customerCard({ archivedAt: null }),
    });
    const { user } = renderAt('/?tab=open');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Другая');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(await within(dialog).findByText(/Клиент в архиве/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть из архива' }));
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(pathNow()).toBe('/');
    const patch = api.calls().find((call) => call.route === `PATCH /api/customers/${CUSTOMER}`);
    expect(patch?.body).toEqual({ archived: false });
  });

  it('puts the error of the server under its field', async () => {
    const api = signedIn(STAFF);
    withList(api);
    api.on('POST', '/customers', {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        issues: [{ path: ['phone'], code: 'custom', message: 'Not an international phone number' }],
      },
    });
    const { user } = renderAt('/?tab=open');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Айгуль');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));
    expect(
      await within(dialog).findByText(
        'Номер в международном виде, с кодом страны: +996 555 123 456',
      ),
    ).toBeInTheDocument();
  });
});
