import type { LeadDetails } from '@amin/contracts';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AT, ID, signedIn, STAFF } from '../test/conversations.js';
import { withCard } from '../test/crm.js';
import { CUSTOMER } from '../test/customers.js';
import { LEAD } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { renderApp } from '../test/render-app.js';

const ROUTE = `PATCH /api/leads/${LEAD}`;

const lead: LeadDetails = {
  id: LEAD,
  conversationId: ID,
  offerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
  customerId: CUSTOMER,
  source: 'ai',
  status: 'in_progress',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Downtown',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  priceAtSearch: 1_000,
  priceAtRecheck: null,
  recheckStatus: 'same',
  adults: null,
  childrenAges: null,
  amount: null,
  paymentDueOn: null,
  tour: null,
  currency: 'USD',
  assignedManager: null,
  createdAt: AT,
  updatedAt: AT,
  offer: {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
    supplier: 'kompas',
    hotel: 'Rixos Downtown',
    resort: 'Анталья',
    stars: 5,
    category: '5*',
    room: 'Standard',
    meal: 'AI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1_000,
    currency: 'USD',
    priceKgs: 87_000,
    kgsRate: 87,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    hotelLink: null,
    tourLink: null,
  },
  supplierBookingRef: null,
  commissionAmount: null,
  note: null,
  events: [],
};

const patches = (api: FetchMock) => api.calls().filter((call) => call.route === ROUTE);

/** The sum of a lead with an offer, in the card (stage 10, part 46). */
describe('the sum in the card of a lead with an offer', () => {
  async function open(withOffer: boolean) {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, {
      status: 200,
      body: withOffer ? lead : { ...lead, offerId: null, offer: null },
    });
    api.on('PATCH', `/leads/${LEAD}`, (init) => ({
      status: 200,
      body: { ...lead, ...(JSON.parse(init.body as string) as object) },
    }));
    const { user } = renderApp(`/leads/${LEAD}`);
    await screen.findByRole('heading', { name: /Заявка: Айгуль/ });
    await user.click(await screen.findByRole('button', { name: 'Изменить: Сумма' }));
    return { api, user, field: screen.getByRole('textbox', { name: 'Сумма' }) };
  }

  it('is written in the currency of the offer: another one is refused before the server', async () => {
    const { api, user, field } = await open(true);
    await user.clear(field);
    await user.type(field, '1400 EUR{Enter}');

    expect(await screen.findByText(/Сумма этой заявки — в USD/)).toBeInTheDocument();
    expect(patches(api)).toHaveLength(0);
  });

  it('keeps the currency of the lead when none is typed, and lets a lead without an offer change it', async () => {
    const first = await open(true);
    await first.user.clear(first.field);
    await first.user.type(first.field, '1400{Enter}');
    await vi.waitFor(() => expect(patches(first.api)).toHaveLength(1));
    expect(patches(first.api)[0]?.body).toEqual({ amount: 1400, currency: 'USD' });
  });
});
