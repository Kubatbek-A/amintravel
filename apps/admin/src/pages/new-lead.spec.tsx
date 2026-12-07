import type { LeadDetails } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCard, customerDeal, withCustomer } from '../test/customers.js';
import { BAKYT, DEAL, LEAD, pathNow, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

/** A lead by hand: no conversation, no offer. */
const manual = (overrides: Partial<LeadDetails> = {}): LeadDetails => ({
  id: LEAD,
  conversationId: null,
  offerId: null,
  customerId: CUSTOMER,
  source: 'manager',
  status: 'new',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Premium',
  resort: 'Белек',
  checkIn: '2027-06-01',
  nights: 7,
  adults: 2,
  childrenAges: [6],
  amount: 2_400,
  paymentDueOn: null,
  tour: 'DBL, AI',
  priceAtSearch: 2_400,
  priceAtRecheck: null,
  recheckStatus: 'unconfirmed',
  currency: 'EUR',
  assignedManager: null,
  createdAt: AT,
  updatedAt: AT,
  offer: null,
  supplierBookingRef: null,
  commissionAmount: null,
  note: null,
  events: [],
  ...overrides,
});

function withLead(api: FetchMock, lead: LeadDetails = manual()) {
  api.on('GET', `/leads/${lead.id}`, { status: 200, body: lead });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
}
const patches = (api: FetchMock) =>
  api.calls().filter((call) => call.route === `PATCH /api/leads/${LEAD}`);

/** A lead by hand and the fields of a lead changed in place (stage 10, part 46). */
describe('a lead by hand', () => {
  beforeAll(async () => {
    await import('./customer-page.js');
    await import('./lead-page.js');
    await import('../leads/new-lead-dialog.js');
  });

  it('adds one from the card of the customer and opens it', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ deals: [customerDeal({ stage: 'discovery' })] }));
    withLead(api);
    api.on('POST', '/leads', { status: 201, body: { id: LEAD, dealId: DEAL } });
    const { user } = renderAt(`/customers/${CUSTOMER}`);

    await user.click(await screen.findByRole('button', { name: 'Новая заявка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая заявка' });
    expect(
      within(dialog).getByText('Заявка войдёт в сделку «Выясняем потребности».'),
    ).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Отель' }), 'Rixos Premium');
    await user.type(within(dialog).getByRole('textbox', { name: 'Направление' }), 'Белек');
    await user.type(within(dialog).getByRole('textbox', { name: 'Ночей' }), '7');
    await user.type(within(dialog).getByRole('textbox', { name: 'Сумма' }), '2400 eur');
    await user.type(within(dialog).getByRole('textbox', { name: /^Тур/ }), 'DBL, AI');
    await user.click(within(dialog).getByRole('button', { name: 'Создать заявку' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === 'POST /api/leads')?.body).toEqual({
        customerId: CUSTOMER,
        hotel: 'Rixos Premium',
        resort: 'Белек',
        nights: 7,
        amount: 2400,
        currency: 'EUR',
        tour: 'DBL, AI',
      }),
    );
    await waitFor(() => expect(pathNow()).toBe(`/leads/${LEAD}`));
    expect(await screen.findByText('Данные заявки')).toBeInTheDocument();
  });

  it('says a deal will be opened when the customer has none, and shows wrong fields', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ deals: [] }));
    const { user } = renderAt(`/customers/${CUSTOMER}`);
    await user.click(await screen.findByRole('button', { name: 'Новая заявка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая заявка' });
    expect(within(dialog).getByText(/откроется сделка на стадии «Заявка»/)).toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: 'Ночей' }), '100');
    await user.type(within(dialog).getByRole('textbox', { name: 'Дети, возраст' }), 'пять');
    await user.click(within(dialog).getByRole('button', { name: 'Создать заявку' }));

    expect(within(dialog).getByText('Целое число от 1 до 60')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Возраст каждого ребёнка от 0 до 17 через запятую: 5, 9'),
    ).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'POST /api/leads')).toBe(false);
  });

  it('shows a lead by hand without an offer and without a conversation', async () => {
    const api = signedIn(STAFF);
    withLead(api);
    renderAt(`/leads/${LEAD}`);

    expect(await screen.findByText('Данные заявки')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подробнее о туре' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Открыть диалог' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
    expect(screen.getByRole('button', { name: 'Изменить: Отель' })).toHaveTextContent(
      'Rixos Premium',
    );
  });

  it('changes the fields of a lead in place, each saved at once', async () => {
    const api = signedIn(STAFF);
    withLead(api);
    api.on('PATCH', `/leads/${LEAD}`, { status: 200, body: manual({ nights: 10 }) });
    const { user } = renderAt(`/leads/${LEAD}`);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Ночей' }));
    const nights = screen.getByRole('textbox', { name: 'Ночей' });
    await user.clear(nights);
    await user.type(nights, '10{Enter}');
    await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ nights: 10 }));

    await user.click(await screen.findByRole('button', { name: 'Изменить: Сумма' }));
    const sum = screen.getByRole('textbox', { name: 'Сумма' });
    await user.clear(sum);
    await user.type(sum, '2 600{Enter}');
    await waitFor(() =>
      expect(patches(api).at(-1)?.body).toEqual({ amount: 2600, currency: 'EUR' }),
    );

    // The holder of the customer (stage 10, part 57): the common block «Ответственный».
    await user.selectOptions(screen.getByRole('combobox', { name: 'Ответственный' }), BAKYT.id);
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route.startsWith('PUT /api/customers/'))?.body,
      ).toEqual({ managerId: BAKYT.id, expected: null }),
    );
    expect(screen.queryByRole('button', { name: 'Сохранить поля' })).not.toBeInTheDocument();
  });

  it('refuses a wrong value under its field before asking the server', async () => {
    const api = signedIn(STAFF);
    withLead(api);
    const { user } = renderAt(`/leads/${LEAD}`);
    await user.click(await screen.findByRole('button', { name: 'Изменить: Ночей' }));
    const nights = screen.getByRole('textbox', { name: 'Ночей' });
    await user.clear(nights);
    await user.type(nights, '0{Enter}');
    expect(await screen.findByText('Целое число от 1 до 60')).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);
  });
});
