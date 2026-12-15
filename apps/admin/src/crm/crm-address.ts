import {
  CRM_TABS,
  type CrmTab,
  DEAL_ALL_STAGES,
  LEAD_STATUSES,
  type LeadStatus,
  TODAY_KINDS,
  TODAY_SCOPES,
  type TodayKind,
  type TodayScope,
} from '@amin/contracts';
import { addressOf, ASSIGNEE_ALL, type DealsAddress } from '../deals/deal-address.js';

/*
 * The address of the CRM page (stage 10, part 62; task 11), `/`: the tab of the list, the filters
 * of «Сделки» (the same names, so a link of «Сделки» reads the same), the lead status, and the
 * card of a customer over the list (`customer`, its tab `card`, a lead opened in it `lead`).
 */

/** The tabs of the card of a customer; the first is the default and stays out of the address. */
export const CARD_TABS = ['chat', 'tour', 'details', 'notes', 'history'] as const;
export type CardTab = (typeof CARD_TABS)[number];

/** The state of the list. `view` follows the tab: the counters of the stages read it. */
export interface CrmAddress extends DealsAddress {
  tab: CrmTab;
  /** «Нужно действие»: the manager's cases and nobody's, or everybody's. */
  scope: TodayScope;
  /** «Нужно действие»: the cases of one kind. */
  kind: TodayKind | undefined;
  leadStatus: LeadStatus | undefined;
}

const TAB_DEFAULT: CrmTab = 'action';

export const viewOfTab = (tab: CrmTab): 'open' | 'closed' => (tab === 'closed' ? 'closed' : 'open');

/**
 * Reads the address; what is empty or wrong is dropped, as on «Сделки». `defaultScope` — the scope
 * without one in the address: everybody's for an administrator (stage 10, part 103), the manager's
 * own and nobody's for a manager.
 */
export function crmAddressOf(
  params: URLSearchParams,
  defaultScope: TodayScope = 'mine_or_none',
): CrmAddress {
  const tab = CRM_TABS.find((value) => value === params.get('tab')) ?? TAB_DEFAULT;
  const deals = addressOf(params);
  const stages = params.getAll('stages');
  return {
    ...deals,
    view: viewOfTab(tab),
    stages: DEAL_ALL_STAGES.filter((stage) => stages.includes(stage)),
    // Every holder by default: the tabs «Мои» and «Без ответственного» narrow it.
    assignee: params.get('assignee') === null ? ASSIGNEE_ALL : deals.assignee,
    tab,
    scope: TODAY_SCOPES.find((value) => value === params.get('scope')) ?? defaultScope,
    kind: TODAY_KINDS.find((value) => value === params.get('kind')),
    leadStatus: LEAD_STATUSES.find((value) => value === params.get('leadStatus')),
  };
}

function put(params: URLSearchParams, name: string, value: string | number | undefined): void {
  if (value !== undefined && value !== '') params.set(name, String(value));
}

/** The filters as the API reads them, and as the address writes them; the stages apart. */
function filterParams(address: CrmAddress, withStages = true): URLSearchParams {
  const params = new URLSearchParams();
  if (withStages) for (const stage of address.stages) params.append('stages', stage);
  if (address.assignee !== ASSIGNEE_ALL) params.set('assignee', address.assignee);
  put(params, 'channel', address.channel);
  put(params, 'destination', address.destination);
  put(params, 'tripMonth', address.tripMonth);
  put(params, 'minSilentDays', address.minSilentDays);
  put(params, 'minIdleDays', address.minIdleDays);
  put(params, 'tag', address.tag);
  put(params, 'source', address.source);
  put(params, 'q', address.q);
  put(params, 'leadStatus', address.leadStatus);
  return params;
}

/** The card of a customer over the list, kept in the address. */
export interface CardState {
  customer: string | null;
  card: CardTab;
  lead: string | null;
}

export function cardOf(params: URLSearchParams): CardState {
  return {
    customer: params.get('customer') || null,
    card: CARD_TABS.find((value) => value === params.get('card')) ?? 'chat',
    lead: params.get('lead') || null,
  };
}

/** The address of the page: no empty value and no default (the scope — of `defaultScope`). */
export function crmSearchOf(
  address: CrmAddress,
  card?: Partial<CardState>,
  defaultScope: TodayScope = 'mine_or_none',
): URLSearchParams {
  const params = new URLSearchParams();
  if (address.tab !== TAB_DEFAULT) params.set('tab', address.tab);
  if (address.tab === 'action' && address.scope !== defaultScope) {
    params.set('scope', address.scope);
  }
  if (address.tab === 'action') put(params, 'kind', address.kind);
  for (const [name, value] of filterParams(address)) params.append(name, value);
  if (address.sort !== 'moved') params.set('sort', address.sort);
  if (card?.customer) {
    params.set('customer', card.customer);
    if (card.card !== undefined && card.card !== 'chat') params.set('card', card.card);
    if (card.lead) params.set('lead', card.lead);
  }
  return params;
}

/** The query of `GET /crm/counts`: the counters do not depend on the stage. */
export function countsParams(address: CrmAddress): URLSearchParams {
  const params = filterParams(address, false);
  params.set('tab', address.tab);
  params.set('scope', address.scope);
  return params;
}

/** The query of `GET /crm/rows` (the cursor is added page by page). */
export function rowsParams(address: CrmAddress, limit: number): URLSearchParams {
  const params = countsParams(address);
  for (const stage of address.stages) params.append('stages', stage);
  params.set('sort', address.sort);
  if (address.tab === 'action') {
    put(params, 'kind', address.kind);
    params.set('limit', String(limit));
  }
  return params;
}

/** Whether a filter narrows the list (the tab and the order do not count). */
export function isFiltered(address: CrmAddress): boolean {
  return filterParams(address).toString() !== '';
}

/** The address of the card of a customer: from anywhere in the panel. */
export function customerHref(customerId: string, card?: CardTab, lead?: string): string {
  const params = new URLSearchParams({ customer: customerId });
  if (card !== undefined && card !== 'chat') params.set('card', card);
  if (lead !== undefined) params.set('lead', lead);
  return `/?${params.toString()}`;
}

/** The tab of the card that the tab of the old card of a deal (`?tab=`) became. */
export function cardTabOfDealTab(tab: string | null): CardTab {
  if (tab === 'leads') return 'tour';
  return CARD_TABS.find((value) => value === tab) ?? 'chat';
}

/** `/deals?…`: the same filters; the view is the tab (`closed` — «Завершённые»). */
export function fromDealsSearch(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  for (const name of [
    'channel',
    'destination',
    'tripMonth',
    'minSilentDays',
    'minIdleDays',
    'tag',
    'source',
    'q',
    'sort',
  ]) {
    put(next, name, params.get(name) ?? undefined);
  }
  for (const stage of params.getAll('stages')) next.append('stages', stage);
  // «Сделки» showed the manager's and nobody's by default.
  next.set('assignee', params.get('assignee') ?? 'mine_or_none');
  if (next.get('assignee') === ASSIGNEE_ALL) next.delete('assignee');
  next.set('tab', params.get('view') === 'closed' ? 'closed' : 'open');
  const deal = params.get('deal');
  if (deal) {
    next.set('deal', deal);
    const tab = cardTabOfDealTab(params.get('tab'));
    if (tab !== 'chat') next.set('card', tab);
  }
  return next;
}

/** `/customers?…`: the search, the source, the tag, the holder; the archive — «Завершённые». */
export function fromCustomersSearch(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  for (const name of ['q', 'source', 'tag']) put(next, name, params.get(name) ?? undefined);
  put(next, 'assignee', params.get('manager') ?? undefined);
  next.set('tab', params.get('archived') === 'yes' ? 'closed' : 'open');
  return next;
}

/** `/leads?…`: the search and the status of a lead. */
export function fromLeadsSearch(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  put(next, 'q', params.get('q') ?? undefined);
  put(next, 'leadStatus', params.get('status') ?? undefined);
  const holder = params.get('holder');
  if (holder === 'mine') next.set('assignee', 'me');
  if (holder === 'none') next.set('assignee', 'none');
  next.set('tab', 'open');
  return next;
}
