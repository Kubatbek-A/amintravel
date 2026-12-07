import type { CustomerListItem } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, customer, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCard, withCustomer } from '../test/customers.js';
import { BAKYT, DEAL, pathNow, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const item = (overrides: Partial<CustomerListItem> = {}): CustomerListItem => ({
  customer: customer(),
  instagram: 'aigul.travel',
  source: 'call',
  tags: ['vip'],
  lastContactAt: AT,
  assignedManager: BAKYT,
  openDeal: { id: DEAL, stage: 'lead', assignedManager: BAKYT },
  archivedAt: null,
  createdAt: AT,
  ...overrides,
});

function withList(api: FetchMock, items: CustomerListItem[] = [item()]) {
  api.on('GET', '/customers', { status: 200, body: { customers: items, nextBefore: null } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
  api.on('GET', '/crm/tags', { status: 200, body: { tags: [] } });
}

const listSearch = (api: FetchMock) =>
  new URLSearchParams(
    api
      .calls()
      .filter((call) => call.route === 'GET /api/customers')
      .at(-1)?.search,
  );

/** The «Клиенты» section (stage 10, part 46). */
describe('the list of the customers', () => {
  beforeAll(() => import('./customers-page.js'));

  it('shows a customer with the number, the username, the open deal and the last contact', async () => {
    const api = signedIn(STAFF);
    withList(api);
    renderAt('/customers');

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const row = within(table).getAllByRole('row')[1]!;
    expect(within(row).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByText('@aigul.travel')).toBeInTheDocument();
    expect(within(row).getByText('Заявка')).toBeInTheDocument();
    expect(within(row).getByText('Бакыт')).toBeInTheDocument();
    expect(within(row).getByText('Звонок')).toBeInTheDocument();
  });

  it('says what will be here when there is nobody yet', async () => {
    const api = signedIn(STAFF);
    withList(api, []);
    renderAt('/customers');
    expect(await screen.findByText('Клиентов пока нет.')).toBeInTheDocument();
  });

  it('searches and filters through the address', async () => {
    const api = signedIn(STAFF);
    withList(api);
    const { user } = renderAt('/customers');
    await screen.findByRole('table', { name: 'Клиенты' });

    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), '555 12');
    await waitFor(() => expect(listSearch(api).get('q')).toBe('555 12'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Источник' }), 'office');
    await waitFor(() => expect(listSearch(api).get('source')).toBe('office'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Открытая сделка' }), 'no');
    await waitFor(() => expect(listSearch(api).get('openDeal')).toBe('no'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ответственный' }), BAKYT.id);
    await waitFor(() => expect(listSearch(api).get('manager')).toBe(BAKYT.id));
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() => expect(listSearch(api).toString()).toBe(''));
  });

  it('adds a customer and opens the new card', async () => {
    const api = signedIn(STAFF);
    withList(api);
    withCustomer(api, customerCard());
    api.on('POST', '/customers', {
      status: 201,
      body: { created: true, matchedBy: null, customer: item() },
    });
    const { user } = renderAt('/customers');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });

    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Айгуль');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996 555 12 34 56');
    await user.type(within(dialog).getByRole('textbox', { name: /Instagram/ }), '@Aigul');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Источник' }), 'call');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    await waitFor(() => expect(pathNow()).toBe(`/customers/${CUSTOMER}`));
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
    const { user } = renderAt('/customers');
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
    withCustomer(api, customerCard());
    api.on('POST', '/customers', {
      status: 200,
      body: { created: false, matchedBy: 'phone', customer: item() },
    });
    const { user } = renderAt('/customers');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Другая');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(
      await within(dialog).findByText('Клиент с этим номером уже есть: Айгуль.'),
    ).toBeInTheDocument();
    expect(pathNow()).toBe('/customers');
    await user.click(within(dialog).getByRole('button', { name: 'Открыть карточку' }));
    await waitFor(() => expect(pathNow()).toBe(`/customers/${CUSTOMER}`));
  });

  it('says that the customer who has the number is in the archive, and brings them back', async () => {
    const api = signedIn(STAFF);
    withList(api);
    withCustomer(api, customerCard({ archivedAt: AT }));
    api.on('POST', '/customers', {
      status: 200,
      body: { created: false, matchedBy: 'phone', customer: item({ archivedAt: AT }) },
    });
    api.on('PATCH', `/customers/${CUSTOMER}`, {
      status: 200,
      body: customerCard({ archivedAt: null }),
    });
    const { user } = renderAt('/customers');
    await user.click(await screen.findByRole('button', { name: 'Добавить клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый клиент' });
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Другая');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить' }));

    expect(await within(dialog).findByText(/Клиент в архиве/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть из архива' }));
    await waitFor(() => expect(pathNow()).toBe(`/customers/${CUSTOMER}`));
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
    const { user } = renderAt('/customers');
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
