import { TODAY_KINDS, type TodayItem, type TodayResponse } from '@amin/contracts';
import { AT, conversation, customer } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/** The deal of the items, the same as `DEAL` of the deals' test data. */
const DEAL_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';

/** A case of the queue as the API gives it. */
export const todayItem = (overrides: Partial<TodayItem> = {}): TodayItem => ({
  kind: 'customer_waiting',
  since: AT,
  dealId: DEAL_ID,
  conversationId: conversation().id,
  customer: customer(),
  channel: 'whatsapp',
  stage: 'lead',
  assignedManager: null,
  attention: null,
  paymentDueOn: null,
  reminder: null,
  ...overrides,
});

/** The answer of `GET /today` for these cases. */
export function todayOf(items: TodayItem[], total = items.length): TodayResponse {
  const counts = Object.fromEntries(
    TODAY_KINDS.map((kind) => [kind, items.filter((item) => item.kind === kind).length]),
  ) as TodayResponse['counts'];
  return { items, counts, total };
}

export function withToday(api: FetchMock, items: TodayItem[] = [todayItem()]): void {
  api.on('GET', '/today', { status: 200, body: todayOf(items) });
}

export const todayCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/today');
