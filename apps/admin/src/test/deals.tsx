import {
  DEAL_ALL_STAGES,
  type DealCounts,
  type DealStage,
  type DealSummary,
} from '@amin/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';
import { AT, conversation } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/*
 * What the tests of the «Сделки» section share (stage 8, part 5): deals as the API gives them, and
 * the panel at one address with that address readable.
 */

export const DEAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
export const DEAL_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
export const DEAL_3 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03';
export const MOVED_CURSOR = `moved_1791435600000000_${DEAL}`;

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
  lostReason: null,
  assignedManager: null,
  movedAt: AT,
  lastCustomerMessageAt: AT,
  closedAt: null,
  createdAt: AT,
  lastAction: { kind: 'stage', actor: 'auto', manager: null, at: AT },
  ...overrides,
});

/** The answer of the counters: every stage, zero when not named. */
export function countsOf(numbers: Partial<Record<DealStage, number>> = {}): DealCounts {
  const counts = Object.fromEntries(
    DEAL_ALL_STAGES.map((stage) => [stage, numbers[stage] ?? 0]),
  ) as Record<DealStage, number>;
  return { counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

/** One page of deals, the counters of those deals, no saved filters. */
export function withDeals(api: FetchMock, deals: DealSummary[] = [dealSummary()]): void {
  api.on('GET', '/deals', { status: 200, body: { deals, nextBefore: null } });
  api.on('GET', '/deals/counts', { status: 200, body: countsOf({ lead: deals.length }) });
  api.on('GET', '/deal-filters', { status: 200, body: { filters: [] } });
}

export const listCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals');
export const countCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals/counts');
/** The parameters of the latest request of the list. */
export const lastList = (api: FetchMock) => new URLSearchParams(listCalls(api).at(-1)?.search);

function Address() {
  const { search } = useLocation();
  return <output data-testid="address">{search}</output>;
}

/** The whole panel at one address, and the address as it changes. */
export function renderAt(path: string) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App i18n={createI18n()} queryClient={createQueryClient({ retryDelay: 0 })} env="test" />
      <Address />
    </MemoryRouter>,
  );
  return { ...view, user };
}

/** The parameters of the address of the page. */
export const addressNow = () =>
  new URLSearchParams(screen.getByTestId('address').textContent ?? '');
