import type { LeadDetails } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { CUSTOMER, customerCard, customerDeal } from '../test/customers.js';
import { addressNow, BAKYT, DEAL, dealCard, LEAD, renderAt } from '../test/deals.js';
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
    await import('./crm-page.js');
    await import('../crm/customer-card.js');
    await import('../leads/lead-view.js');
    await import('../leads/new-lead-dialog.js');
  });

  it('adds one from the card of the customer and opens it', async () => {
    const api = signedIn(STAFF);
    withCard(api, {
      card: customerCard({ deals: [customerDeal({ stage: 'discovery' })] }),
      deal: dealCard({ stage: 'discovery' }),
    });
    withLead(api);
    api.on('POST', '/leads', { status: 201, body: { id: LEAD, dealId: DEAL } });
    const { user } = renderAt(cardRoute());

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
        // The customer has an open deal: the lead joins it (the card asks by the deal).
        dealId: DEAL,
        hotel: 'Rixos Premium',
        resort: 'Белек',
        nights: 7,
        amount: 2400,
        currency: 'EUR',
        tour: 'DBL, AI',
      }),
    );
    // The lead opens inside the card of the customer («Тур и заявки»), not on a page of its own.
    await waitFor(() => expect(addressNow().get('lead')).toBe(LEAD));
    expect(addressNow().get('card')).toBe('tour');
    expect(addressNow().get('customer')).toBe(CUSTOMER);
    expect(await screen.findByText('Данные заявки')).toBeInTheDocument();
  });

  it('says a deal will be opened when the customer has none, and shows wrong fields', async () => {
    const api = signedIn(STAFF);
    withCard(api, { card: customerCard({ deals: [] }), deal: null });
    const { user } = renderAt(cardRoute());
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
    // A customer who has never written: the card has no chat to open either.
    withCard(api, { card: customerCard({ conversations: [] }) });
    withLead(api);
    renderAt(`/leads/${LEAD}`);

    expect(await screen.findByText('Данные заявки')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подробнее о туре' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Открыть диалог' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Открыть диалог' })).not.toBeInTheDocument();
    // The old address opens the lead inside the card of its customer: no link to the card needed.
    expect(addressNow().get('customer')).toBe(CUSTOMER);
    expect(addressNow().get('lead')).toBe(LEAD);
    expect(screen.getByRole('button', { name: 'Изменить: Отель' })).toHaveTextContent(
      'Rixos Premium',
    );
  });

  it('changes the fields of a lead in place, each saved at once', async () => {
    const api = signedIn(STAFF);
    withCard(api);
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
    // The card, the deal and the lead each have the block of the holder: the same customer's.
    const holders = screen.getAllByRole('combobox', { name: 'Ответственный' });
    expect(holders.length).toBeGreaterThan(1);
    await user.selectOptions(holders.at(-1)!, BAKYT.id);
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route.startsWith('PUT /api/customers/'))?.body,
      ).toEqual({ managerId: BAKYT.id, expected: null }),
    );
    expect(screen.queryByRole('button', { name: 'Сохранить поля' })).not.toBeInTheDocument();
  });

  it('refuses a wrong value under its field before asking the server', async () => {
    const api = signedIn(STAFF);
    withCard(api);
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
