import {
  DEAL_ALL_STAGES,
  DEAL_CLOSED_STAGES,
  DEAL_SORTS,
  type DealSort,
  type DealStage,
  type DealsFilter,
  DealsFilterSchema,
  type DealSummary,
  type DealView,
  type SavedDealFilter,
} from '@amin/contracts';
import type * as z from 'zod';

/** In the address only: no limit on who holds a deal. The API has no such value. */
export const ASSIGNEE_ALL = 'all';
/** The owner's default view (question 11 of the map): the manager's deals and nobody's. */
export const ASSIGNEE_DEFAULT = 'mine_or_none';
const SORT_DEFAULT: DealSort = 'moved';
const VIEW_DEFAULT: DealView = 'open';

/** What narrows the list, each field only when it is set. */
type Narrowing = Pick<
  DealsFilter,
  'channel' | 'destination' | 'tripMonth' | 'minSilentDays' | 'minIdleDays' | 'tag' | 'source' | 'q'
>;

/** The state of the «Сделки» section: it lives in the address, so a link can be sent to a colleague. */
export interface DealsAddress extends Narrowing {
  view: DealView;
  stages: DealStage[];
  /** `me`, `none`, `mine_or_none`, a manager's id, or ASSIGNEE_ALL. */
  assignee: string;
  sort: DealSort;
}

/**
 * A change of the filters: a function of the address at the moment it applies, not at the render
 * that made the button. A field left and a counter pressed land in one moment (a phone does it).
 */
export type ChangeAddress = (update: (current: DealsAddress) => DealsAddress) => void;

const { shape } = DealsFilterSchema;

/** A value of the address as the API would read it; empty or refused — as if it was not there. */
function read<S extends z.ZodType>(schema: S, raw: string | null): z.output<S> | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export const isTripMonth = (text: string): boolean => read(shape.tripMonth, text) !== undefined;
export const isFilterDays = (text: string): boolean =>
  read(shape.minSilentDays, text) !== undefined;

const CLOSED: readonly DealStage[] = DEAL_CLOSED_STAGES;

/** The stages a view can show, in the order of the way of a deal. */
export function stagesOfView(view: DealView): readonly DealStage[] {
  if (view === 'all') return DEAL_ALL_STAGES;
  return DEAL_ALL_STAGES.filter((stage) => CLOSED.includes(stage) === (view === 'closed'));
}

/**
 * Reads the address. Whatever is empty or wrong is dropped here and never reaches the API, which
 * would refuse it (400) or read an empty number as 0. A stage the view does not show is dropped too:
 * the table would be empty with no counter to take the filter off.
 */
export function addressOf(params: URLSearchParams): DealsAddress {
  const view = read(shape.view, params.get('view')) ?? VIEW_DEFAULT;
  const stages = params.getAll('stages');
  const assignee = params.get('assignee');
  return {
    view,
    stages: stagesOfView(view).filter((stage) => stages.includes(stage)),
    assignee:
      assignee === ASSIGNEE_ALL
        ? ASSIGNEE_ALL
        : (read(shape.assignee, assignee) ?? ASSIGNEE_DEFAULT),
    channel: read(shape.channel, params.get('channel')),
    destination: read(shape.destination, params.get('destination')),
    tripMonth: read(shape.tripMonth, params.get('tripMonth')),
    minSilentDays: read(shape.minSilentDays, params.get('minSilentDays')),
    minIdleDays: read(shape.minIdleDays, params.get('minIdleDays')),
    tag: read(shape.tag, params.get('tag')),
    source: read(shape.source, params.get('source')),
    q: read(shape.q, params.get('q')),
    sort: DEAL_SORTS.find((sort) => sort === params.get('sort')) ?? SORT_DEFAULT,
  };
}

function put(params: URLSearchParams, name: string, value: string | number | undefined): void {
  if (value !== undefined && value !== '') params.set(name, String(value));
}

/** What the address and the requests write alike. */
function narrowingOf(address: DealsAddress): URLSearchParams {
  const params = new URLSearchParams();
  if (address.view !== VIEW_DEFAULT) params.set('view', address.view);
  put(params, 'channel', address.channel);
  put(params, 'destination', address.destination);
  put(params, 'tripMonth', address.tripMonth);
  put(params, 'minSilentDays', address.minSilentDays);
  put(params, 'minIdleDays', address.minIdleDays);
  put(params, 'tag', address.tag);
  put(params, 'source', address.source);
  put(params, 'q', address.q);
  return params;
}

/** The address of the page, without a single empty value or default; `deal` — the chosen deal. */
export function searchOf(address: DealsAddress, deal?: string | null): URLSearchParams {
  const params = narrowingOf(address);
  for (const stage of address.stages) params.append('stages', stage);
  if (address.assignee !== ASSIGNEE_DEFAULT) params.set('assignee', address.assignee);
  if (address.sort !== SORT_DEFAULT) params.set('sort', address.sort);
  put(params, 'deal', deal ?? undefined);
  return params;
}

export const isDefaultAddress = (address: DealsAddress): boolean =>
  searchOf(address).toString() === '';

/** The query of `GET /deals/counts`: the filters without the stage and the order. */
export function countParams(address: DealsAddress): URLSearchParams {
  const params = narrowingOf(address);
  if (address.assignee !== ASSIGNEE_ALL) params.set('assignee', address.assignee);
  return params;
}

/** The query of the first page of `GET /deals`. The cursor is added page by page (`use-deals.ts`). */
export function listParams(address: DealsAddress): URLSearchParams {
  const params = countParams(address);
  for (const stage of address.stages) params.append('stages', stage);
  params.set('sort', address.sort);
  return params;
}

/**
 * What a saved filter holds, field by field: never the search (it may be a name or a number, section
 * 4.2) and never the order — the API refuses any other key. «Все» is the absence of a holder.
 */
export function savedFilterOf(address: DealsAddress): SavedDealFilter {
  return {
    view: address.view,
    stages: address.stages.length > 0 ? [...address.stages] : undefined,
    assignee: address.assignee === ASSIGNEE_ALL ? undefined : address.assignee,
    channel: address.channel,
    destination: address.destination,
    tripMonth: address.tripMonth,
    minSilentDays: address.minSilentDays,
    minIdleDays: address.minIdleDays,
    tag: address.tag,
    source: address.source,
  };
}

/** A filter over the address: all the filters are its own, the search goes, the order stays. */
export function fromSaved(filter: SavedDealFilter, sort: DealSort): DealsAddress {
  return {
    view: filter.view ?? VIEW_DEFAULT,
    stages: filter.stages ?? [],
    assignee: filter.assignee ?? ASSIGNEE_ALL,
    channel: filter.channel,
    destination: filter.destination,
    tripMonth: filter.tripMonth,
    minSilentDays: filter.minSilentDays,
    minIdleDays: filter.minIdleDays,
    tag: filter.tag,
    source: filter.source,
    sort,
  };
}

/** True when the list is under this filter; the search and the order do not count. */
export function sameFilter(address: DealsAddress, filter: SavedDealFilter): boolean {
  return (
    JSON.stringify(savedFilterOf(address)) ===
    JSON.stringify(savedFilterOf(fromSaved(filter, address.sort)))
  );
}

/** The ready filters (section 4.2): constants of the panel, they take no row of the database. */
export const READY_FILTERS: readonly {
  key: 'myNew' | 'silentThreeDays';
  filter: SavedDealFilter;
}[] = [
  { key: 'myNew', filter: { assignee: 'me', stages: ['new_contact'] } },
  { key: 'silentThreeDays', filter: { assignee: ASSIGNEE_DEFAULT, minSilentDays: 3 } },
];

/**
 * The pages as one list. A deal whose value of the order changed between two requests can come on
 * two pages: it stays where it came first, with what came last.
 */
export function uniqueDeals(pages: readonly { deals: readonly DealSummary[] }[]): DealSummary[] {
  const byId = new Map<string, DealSummary>();
  for (const page of pages) for (const deal of page.deals) byId.set(deal.id, deal);
  return [...byId.values()];
}
