import type { CustomerListItem } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, customer, signedIn, STAFF } from '../test/conversations.js';
import { cardRoute, withCard, withCrm } from '../test/crm.js';
import { CUSTOMER, customerCard, customerDeal } from '../test/customers.js';
import { addressNow, DEAL, dealCard, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const found = (overrides: Partial<CustomerListItem> = {}): CustomerListItem => ({
  customer: customer(),
  instagram: null,
  source: 'call',
  tags: [],
  lastContactAt: AT,
  assignedManager: null,
  openDeal: null,
  archivedAt: null,
  createdAt: AT,
  ...overrides,
});

const posted = (api: FetchMock) => api.calls().find((call) => call.route === 'POST /api/deals');

/** «Новая сделка» without a conversation (stage 10, part 46; task 3, item 5). */
describe('a new deal by hand', () => {
  beforeAll(async () => {
    await import('./crm-page.js');
    await import('../crm/customer-card.js');
    await import('../deals/new-deal-dialog.js');
  });

  it('finds the customer by the number, takes what is known, and opens the new deal', async () => {
    const api = signedIn(STAFF);
    const created = dealCard({ conversationId: null, channel: null, conversations: [] });
    withCard(api, { deal: created, card: customerCard({ conversations: [] }) });
    api.on('GET', '/customers', { status: 200, body: { customers: [found()], nextBefore: null } });
    api.on('POST', '/deals', { status: 201, body: created });
    const { user } = renderAt('/');

    await user.click(await screen.findByRole('button', { name: 'Новая сделка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая сделка' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Клиент' }), '555 12');
    const list = await within(dialog).findByRole('list', { name: 'Найденные клиенты' });
    await user.click(within(list).getByText('Айгуль'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Куда' }), 'Турция');
    await user.type(within(dialog).getByRole('textbox', { name: 'Взрослых' }), '2');
    await user.type(within(dialog).getByRole('textbox', { name: 'Дети, возраст' }), '5, 9');
    await user.type(within(dialog).getByRole('textbox', { name: 'Сумма' }), '2400 usd');
    await user.type(within(dialog).getByRole('textbox', { name: 'Комментарий' }), 'Звонил');
    await user.click(within(dialog).getByRole('button', { name: 'Создать сделку' }));

    await waitFor(() =>
      expect(posted(api)?.body).toEqual({
        customerId: CUSTOMER,
        destination: 'Турция',
        adults: 2,
        childrenAges: [5, 9],
        amount: 2400,
        currency: 'USD',
        comment: 'Звонил',
      }),
    );
    // The new deal opens in the card of its customer (the page reads the deal to find them).
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(
      await screen.findByText(/Клиент ещё не писал в WhatsApp или Instagram/),
    ).toBeInTheDocument();
  });

  it('shows each wrong field under it and asks nothing', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    api.on('GET', '/customers', { status: 200, body: { customers: [found()], nextBefore: null } });
    const { user } = renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Новая сделка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая сделка' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Клиент' }), 'Айгуль');
    await user.click(await within(dialog).findByText('Айгуль'));

    await user.type(within(dialog).getByRole('textbox', { name: 'Дети, возраст' }), '19');
    await user.type(within(dialog).getByRole('textbox', { name: 'Сумма' }), 'много');
    await user.type(within(dialog).getByRole('textbox', { name: 'Взрослых' }), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Создать сделку' }));

    expect(
      within(dialog).getByText('Возраст каждого ребёнка от 0 до 17 через запятую: 5, 9'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Сумма числом и валюта тремя буквами: 1500 USD'),
    ).toBeInTheDocument();
    expect(posted(api)).toBeUndefined();
  });

  it('adds a new customer in the same window and opens their deal', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', '/customers', { status: 200, body: { customers: [], nextBefore: null } });
    api.on('GET', '/crm/tags', { status: 200, body: { tags: [] } });
    api.on('POST', '/customers', {
      status: 201,
      body: { created: true, matchedBy: null, customer: found() },
    });
    api.on('POST', '/deals', { status: 201, body: dealCard() });
    const { user } = renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Новая сделка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая сделка' });
    await user.click(within(dialog).getByRole('button', { name: 'Новый клиент' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Имя/ }), 'Айгуль');
    await user.type(within(dialog).getByRole('textbox', { name: /Телефон/ }), '+996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Добавить и выбрать' }));

    expect(await within(dialog).findByText('Айгуль')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Создать сделку' }));
    await waitFor(() => expect(posted(api)?.body).toEqual({ customerId: CUSTOMER }));
  });

  it('offers the open deal instead of a second one', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', '/customers', {
      status: 200,
      body: {
        customers: [found({ openDeal: { id: DEAL, stage: 'lead', assignedManager: null } })],
        nextBefore: null,
      },
    });
    const { user } = renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Новая сделка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая сделка' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Клиент' }), 'Айгуль');
    await user.click(await within(dialog).findByText('Айгуль'));

    expect(
      within(dialog).getByText('У клиента уже есть открытая сделка: вторую открыть нельзя.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Создать сделку' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Открыть сделку' }));
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
  });

  it('opens a deal from the card of the customer for that customer', async () => {
    const api = signedIn(STAFF);
    withCard(api, {
      deal: null,
      card: customerCard({ deals: [customerDeal({ stage: 'lost', closedAt: AT })] }),
    });
    api.on('POST', '/deals', { status: 201, body: dealCard() });
    const { user } = renderAt(cardRoute());
    await screen.findByRole('tab', { name: /Тур и заявки/ });

    // The button of the card, not the one of the page under it.
    const actions = await screen.findByRole('group', { name: 'Действия с клиентом' });
    await user.click(within(actions).getByRole('button', { name: 'Новая сделка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая сделка' });
    expect(within(dialog).getByText('Айгуль')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Клиент' })).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Куда' }), 'ОАЭ');
    await user.click(within(dialog).getByRole('button', { name: 'Создать сделку' }));

    await waitFor(() =>
      expect(posted(api)?.body).toEqual({ customerId: CUSTOMER, destination: 'ОАЭ' }),
    );
    // The card is already the customer's: the window closes and the card stays on them.
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Новая сделка' })).not.toBeInTheDocument(),
    );
    expect(addressNow().get('customer')).toBe(CUSTOMER);
  });
});
