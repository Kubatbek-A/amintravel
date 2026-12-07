import type { LeadDetails } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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

function opened() {
  const api = signedIn(STAFF);
  withCard(api);
  api.on('GET', `/leads/${LEAD}`, { status: 200, body: lead });
  api.on('PATCH', `/leads/${LEAD}`, (init) => {
    const body = JSON.parse(init.body as string) as { lostReason?: string; status: string };
    return body.lostReason === undefined
      ? {
          status: 409,
          body: { statusCode: 409, code: 'DEAL_LOST_REASON_REQUIRED', message: 'reason' },
        }
      : { status: 200, body: { ...lead, status: body.status } };
  });
  return { api, user: renderApp(`/leads/${LEAD}`).user };
}

async function cancel(user: ReturnType<typeof opened>['user']) {
  await screen.findByRole('heading', { name: /Заявка: Айгуль/ });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'cancelled');
  await user.click(screen.getByRole('button', { name: 'Сохранить статус' }));
  return screen.findByRole('dialog', { name: 'Заявка была последней в сделке' });
}

/** The last lead of a deal cancelled in its own card: the reason (section 8.5). */
describe('the card of a lead when its deal would close', () => {
  it('asks the reason, and sends it with the same change', async () => {
    const { api, user } = opened();

    const dialog = await cancel(user);

    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Причина' }),
      'competitor',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Отменить заявку и закрыть сделку' }),
    );

    await waitFor(() => expect(patches(api)).toHaveLength(2));
    expect(patches(api)[0]?.body).toEqual({ status: 'cancelled' });
    expect(patches(api)[1]?.body).toEqual({ status: 'cancelled', lostReason: 'competitor' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Заявка была последней в сделке' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows no raw refusal behind the question, and «Другое» needs a comment', async () => {
    const { user } = opened();

    const dialog = await cancel(user);

    expect(screen.queryByText('Сделка закроется: нужна причина')).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'other');
    expect(
      within(dialog).getByRole('button', { name: 'Отменить заявку и закрыть сделку' }),
    ).toBeDisabled();
  });
});
