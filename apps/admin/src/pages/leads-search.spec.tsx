import type { LeadSummary } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { addressNow, renderAt } from '../test/deals.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
const lead = (overrides: Partial<LeadSummary> = {}): LeadSummary => ({
  id: LEAD,
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  offerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  source: 'ai',
  status: 'new',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Premium',
  resort: 'Белек',
  checkIn: '2026-11-03',
  nights: 7,
  priceAtSearch: 1_000,
  priceAtRecheck: 1_000,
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
  ...overrides,
});
const listCalls = (api: ReturnType<typeof signedIn>) =>
  api.calls().filter((call) => call.route === 'GET /api/leads');

/** The status and the search of the leads live in the address (stage 9, part 2). */
describe('finding a lead', () => {
  beforeAll(() => import('./leads-page.js'));
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the status from the address', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', { status: 200, body: { leads: [lead()], nextBefore: null } });
    renderAt('/leads?status=booked');

    await screen.findByRole('table', { name: 'Заявки' });
    expect(screen.getByRole('combobox', { name: 'Статус' })).toHaveValue('booked');
    expect(listCalls(api)[0]!.search).toBe('?status=booked');
  });

  it('writes the status and the search into the address and the request', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', { status: 200, body: { leads: [lead()], nextBefore: null } });
    const { user } = renderAt('/leads');
    await screen.findByRole('table', { name: 'Заявки' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'paid');
    await user.type(screen.getByRole('textbox', { name: 'Поиск по заявкам' }), 'Rixos');

    await waitFor(() => expect(addressNow().get('q')).toBe('Rixos'), { timeout: 2000 });
    expect(addressNow().get('status')).toBe('paid');
    await waitFor(() => expect(listCalls(api).at(-1)!.search).toBe('?status=paid&q=Rixos'));
  });

  it('opens a lead by a click anywhere on its row', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', { status: 200, body: { leads: [lead()], nextBefore: null } });
    const { user } = renderAt('/leads');

    await user.click(await screen.findByText('Rixos Premium'));

    await waitFor(() => expect(addressNow().toString()).toBe(''));
    await waitFor(() =>
      expect(api.calls().some((call) => call.route === `GET /api/leads/${LEAD}`)).toBe(true),
    );
  });
});
