import {
  CRM_TABS,
  type CrmCounts,
  type CrmRow,
  type CrmRowsResponse,
  type CrmTab,
  DEAL_ALL_STAGES,
  type CustomerCard,
  type DealCard,
  type DealStage,
  type DealSummary,
  TODAY_KINDS,
} from '@amin/contracts';
import { AT, conversation, message, withConversation } from './conversations.js';
import { customerCard, customerDeal } from './customers.js';
import { dealCard, dealSummary } from './deals.js';
import type { FetchMock } from './fetch-mock.js';

/*
 * What the tests of the CRM page share (stage 10, part 62): rows as `GET /crm/rows` gives them, the
 * counts of `GET /crm/counts`, and the requests the page made.
 */

/** A row of a customer with this deal (null — a customer without one). */
export const crmRow = (
  deal: DealSummary | null = dealSummary(),
  overrides: Partial<CrmRow> = {},
): CrmRow => ({
  customer: deal?.customer ?? dealSummary().customer,
  instagram: null,
  source: null,
  tags: [],
  holder: deal?.assignedManager ?? null,
  archivedAt: null,
  conversationId: deal?.conversationId ?? null,
  channel: deal?.channel ?? null,
  deal,
  lastMessage: null,
  lead: null,
  action: null,
  unheld: null,
  lastContactAt: AT,
  ...overrides,
});

/** The answer of a page of rows; `queue` — of the tab «Нужно действие». */
export function rowsOf(
  rows: CrmRow[],
  options: { nextBefore?: string | null; queue?: boolean } = {},
): CrmRowsResponse {
  const counts = Object.fromEntries(
    TODAY_KINDS.map((kind) => [kind, rows.filter((row) => row.action?.kind === kind).length]),
  ) as Record<(typeof TODAY_KINDS)[number], number>;
  return {
    rows,
    nextBefore: options.nextBefore ?? null,
    queue: options.queue === true ? { total: rows.length, counts } : null,
  };
}

/** The answer of the counts: every tab and stage, zero when not named. */
export function crmCountsOf(
  tabs: Partial<Record<CrmTab, number>> = {},
  stages: Partial<Record<DealStage, number>> = {},
  noDeal = 0,
): CrmCounts {
  return {
    tabs: Object.fromEntries(CRM_TABS.map((tab) => [tab, tabs[tab] ?? 0])) as CrmCounts['tabs'],
    stages: Object.fromEntries(
      DEAL_ALL_STAGES.map((stage) => [stage, stages[stage] ?? 0]),
    ) as CrmCounts['stages'],
    noDeal,
  };
}

/**
 * The CRM page with these rows in every tab (the queue too), their counts, no saved filters, nobody
 * to choose from, nobody without a holder.
 */
export function withCrm(
  api: FetchMock,
  rows: CrmRow[] = [crmRow()],
  counts: CrmCounts = crmCountsOf(
    { action: rows.length, open: rows.length },
    { lead: rows.filter((row) => row.deal?.stage === 'lead').length },
  ),
): void {
  api.on('GET', '/crm/rows', (_init, url) => ({
    status: 200,
    body: rowsOf(rows, { queue: (url.searchParams.get('tab') ?? 'action') === 'action' }),
  }));
  api.on('GET', '/crm/counts', { status: 200, body: counts });
  api.on('GET', '/deal-filters', { status: 200, body: { filters: [] } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
  api.on('GET', '/customers/unheld', {
    status: 200,
    body: { customers: [], count: 0, overdue: 0 },
  });
}

export const rowsCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/crm/rows');
export const crmCountCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/crm/counts');
/** The parameters of the latest request of the rows. */
export const lastRows = (api: FetchMock) => new URLSearchParams(rowsCalls(api).at(-1)?.search);

/**
 * The card of a customer over the list (`/?customer=`): the customer, the current deal and its
 * conversation, and the page under it with one row of that customer.
 */
export function withCard(
  api: FetchMock,
  options: { card?: CustomerCard; deal?: DealCard | null; rows?: CrmRow[] } = {},
): void {
  const deal = options.deal === undefined ? dealCard() : options.deal;
  const card =
    options.card ??
    customerCard({
      deals: deal === null ? [] : [customerDeal({ id: deal.id, stage: deal.stage })],
    });
  withCrm(api, options.rows ?? [crmRow(deal === null ? null : dealSummary({ id: deal.id }))]);
  api.on('GET', `/customers/${card.customer.id}`, { status: 200, body: card });
  api.on('GET', '/crm/tags', { status: 200, body: { tags: [] } });
  if (deal !== null) api.on('GET', `/deals/${deal.id}`, { status: 200, body: deal });
  // The favourites of the customer in «Тур и заявки» (stage 10, part 63): none.
  api.on('GET', '/favourites/tours', { status: 200, body: { tours: [] } });
  api.on('GET', '/favourites/searches', { status: 200, body: { searches: [] } });
  withConversation(api, conversation(), [message()]);
}

/** The address of the card of the test customer, over «Все в работе». */
export const cardRoute = (tab?: string) =>
  `/?tab=open&customer=${conversation().customer.id}${tab === undefined ? '' : `&card=${tab}`}`;
