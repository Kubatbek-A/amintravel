import {
  DEAL_ALL_STAGES,
  type DealCard,
  type DealCounts,
  type DealLeadView,
  type DealStage,
  type DealSummary,
} from '@amin/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';
import { AT, conversation, message, withConversation } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/*
 * What the tests of the «Сделки» section share (stage 8, parts 5 and 6): deals as the API gives
 * them, and the panel at one address with that address readable.
 */

export const DEAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
export const DEAL_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
export const DEAL_3 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03';
export const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
export const LEAD_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b02';
export const NOTE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
export const EVENT = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c11';
export const MOVED_CURSOR = `moved_1791435600000000_${DEAL}`;
/** A colleague in the list of who a deal can be given to. */
export const BAKYT = { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d21', name: 'Бакыт' };

export const dealSummary = (overrides: Partial<DealSummary> = {}): DealSummary => ({
  id: DEAL,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  stage: 'lead',
  stageSource: 'auto',
  stageChangedAt: AT,
  destination: 'Турция',
  tripFrom: '2026-11-03',
  tripTo: '2026-11-10',
  amount: 1_000,
  currency: 'USD',
  paymentDueOn: null,
  adults: null,
  childrenAges: null,
  reminder: null,
  lostReason: null,
  assignedManager: null,
  movedAt: AT,
  lastCustomerMessageAt: AT,
  closedAt: null,
  createdAt: AT,
  lastAction: { kind: 'stage', actor: 'auto', manager: null, at: AT },
  ...overrides,
});

export const dealLead = (overrides: Partial<DealLeadView> = {}): DealLeadView => ({
  id: LEAD,
  status: 'in_progress',
  hotel: 'Rixos Premium',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  price: 1_000,
  currency: 'USD',
  createdAt: AT,
  ...overrides,
});

export const dealCard = (overrides: Partial<DealCard> = {}): DealCard => ({
  ...dealSummary(),
  previousDealId: null,
  touchedAt: AT,
  detailsByManager: false,
  lostComment: null,
  lostFromStage: null,
  conversations: [{ id: conversation().id, channel: 'whatsapp', status: 'open' }],
  mainLeadId: null,
  leads: [],
  notes: [],
  events: [],
  ...overrides,
});

/** The answer of the counters: every stage, zero when not named. */
export function countsOf(numbers: Partial<Record<DealStage, number>> = {}): DealCounts {
  const counts = Object.fromEntries(
    DEAL_ALL_STAGES.map((stage) => [stage, numbers[stage] ?? 0]),
  ) as Record<DealStage, number>;
  return { counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

/** One page of deals, the counters of those deals, no saved filters, nobody to choose from. */
export function withDeals(api: FetchMock, deals: DealSummary[] = [dealSummary()]): void {
  api.on('GET', '/deals', { status: 200, body: { deals, nextBefore: null } });
  api.on('GET', '/deals/counts', { status: 200, body: countsOf({ lead: deals.length }) });
  api.on('GET', '/deal-filters', { status: 200, body: { filters: [] } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
}

/** The list, one card open, and the conversation of that card. */
export function withDrawer(api: FetchMock, card: DealCard = dealCard()): void {
  withDeals(api);
  api.on('GET', `/deals/${card.id}`, { status: 200, body: card });
  withConversation(api, conversation(), [message()]);
}

export const listCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals');
export const countCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals/counts');
/** The parameters of the latest request of the list. */
export const lastList = (api: FetchMock) => new URLSearchParams(listCalls(api).at(-1)?.search);

function Address() {
  const { pathname, search } = useLocation();
  return (
    <output data-testid="address" data-path={pathname}>
      {search}
    </output>
  );
}

/** The whole panel at one address, and the address as it changes. */
export function renderAt(path: string, before: readonly string[] = []) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[...before, path]} initialIndex={before.length}>
      <App i18n={createI18n()} queryClient={createQueryClient({ retryDelay: 0 })} env="test" />
      <Address />
    </MemoryRouter>,
  );
  return { ...view, user };
}

/** The parameters of the address of the page. */
/** The path of the address as it is now. */
export const pathNow = () => screen.getByTestId('address').getAttribute('data-path');

export const addressNow = () =>
  new URLSearchParams(screen.getByTestId('address').textContent ?? '');
