import {
  SEARCH_ROW_SAMPLES_MAX,
  SEARCH_ROW_TEXT_MAX,
  type SearchRowReason,
  type SearchRowSample,
  type SearchRowsResponse,
  type SearchSupplierStatus,
  type StoredSupplierStatus,
  type SupplierRowReport,
  SupplierRowReportSchema,
} from '@amin/contracts';
import type { SupplierOffer, SupplierUnreadRow } from '../suppliers/travel-supplier.js';

/*
 * What each supplier's answers to a search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas, «в компасе есть но у нас в админке не отображаются»): the rows that came,
 * those kept, those dropped and why, the rows dropped themselves up to SEARCH_ROW_SAMPLES_MAX, an
 * answer with dynamic tours, the pages read. Counted on the search's own path (SearchService
 * #recordsOf), which it does not change; kept with the statuses of the page's search
 * (`searches.supplier_results`, `rows`), read by the administrator alone (`GET
 * /api/searches/:id/rows`); the answers of the search and of its page leave it out (answerStatus).
 */

/** What one request of a search read, as the tally counts it. */
export interface RowsRead {
  offers: readonly SupplierOffer[];
  unread?: readonly SupplierUnreadRow[] | undefined;
  dynamic?: boolean | undefined;
  pages?: { current: number; total: number } | undefined;
  error?: string | undefined;
}

/** SAMO's stop flags: a row stopped by one of an unexpected form is counted by their values. */
const STOP_FLAGS = ['stopSale', 'stopSpog'] as const;

/**
 * A text the report keeps: SEARCH_ROW_TEXT_MAX at most, without control characters (`jsonb` refuses
 * `\u0000`) and without half an emoji — either would fail the save of the whole search.
 */
export const cut = (text: string): string =>
  text
    .slice(0, SEARCH_ROW_TEXT_MAX)
    .replace(/\p{Cc}/gu, ' ')
    .toWellFormed();
export const cutAll = (raw: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, cut(value)]));

/** A number of a row read as text, when it is one. */
function numberOf(text: string | undefined): number | null {
  if (text === undefined) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** A row dropped, as the report keeps it. */
export function sampleOf(offer: SupplierOffer, reason: SearchRowReason): SearchRowSample {
  const tour = offer.details['tour'];
  return {
    reason,
    field: null,
    hotel: cut(offer.hotelName),
    category: offer.category === undefined ? null : cut(offer.category),
    resort: cut(offer.resortName),
    room: cut(offer.room),
    meal: cut(offer.meal),
    checkIn: cut(offer.checkIn),
    nights: offer.nights,
    price: offer.price,
    currency: cut(offer.currency),
    tour: typeof tour === 'string' ? cut(tour) : null,
    raw: cutAll(offer.rowFacts ?? {}),
  };
}

/** A row left out as unreadable, as the report keeps it. */
export function unreadSampleOf(row: SupplierUnreadRow): SearchRowSample {
  const nights = numberOf(row.text.nights);
  return {
    reason: 'unreadable',
    field: row.field,
    hotel: cut(row.text.hotel ?? ''),
    category: row.text.category === undefined ? null : cut(row.text.category),
    resort: cut(row.text.resort ?? ''),
    room: cut(row.text.room ?? ''),
    meal: cut(row.text.meal ?? ''),
    checkIn: row.text.checkIn === undefined ? null : cut(row.text.checkIn),
    nights: nights !== null && Number.isSafeInteger(nights) ? nights : null,
    price: numberOf(row.text.price),
    currency: row.text.currency === undefined ? null : cut(row.text.currency),
    tour: row.text.tour === undefined ? null : cut(row.text.tour),
    raw: cutAll(row.facts),
  };
}

/** The rows of one supplier's answers to a search, counted as the search goes through them. */
export class RowTally {
  readonly #limit: number;
  #rows = 0;
  #kept = 0;
  readonly #reasons: Partial<Record<SearchRowReason, number>> = {};
  readonly #unreadable: Record<string, number> = {};
  readonly #oddFlags: Record<string, number> = {};
  #dynamic = false;
  readonly #pages = { read: 0, total: 0 };
  readonly #samples: SearchRowSample[] = [];

  constructor(limit: number = SEARCH_ROW_SAMPLES_MAX) {
    this.#limit = limit;
  }

  /**
   * A request's answer: its rows, read or not, the unreadable among them dropped; a `searchKey`;
   * `paged` — a window of the dates, whose pages count (the agency's hotels and the tours of a
   * charter are a page each, not counted). A request that failed read no page.
   */
  read(request: RowsRead, paged: boolean): void {
    const unread = request.unread ?? [];
    this.#rows += request.offers.length + unread.length;
    for (const row of unread) {
      this.#unreadable[row.field] = (this.#unreadable[row.field] ?? 0) + 1;
      this.#drop('unreadable', unreadSampleOf(row));
    }
    if (request.dynamic === true) this.#dynamic = true;
    if (!paged || (request.error !== undefined && request.pages === undefined)) return;
    const current = request.pages?.current ?? 1;
    this.#pages.read += current;
    this.#pages.total += Math.max(current, request.pages?.total ?? current);
  }

  /** A row among the results. */
  kept(): void {
    this.#kept += 1;
  }

  /** A row read and dropped; one stopped by a flag of an unexpected form — by the stop flags too. */
  dropped(offer: SupplierOffer, reason: SearchRowReason): void {
    if (reason === 'stop_flag') {
      const facts = offer.rowFacts ?? {};
      const key = cut(
        STOP_FLAGS.flatMap((name) =>
          facts[name] === undefined ? [] : [`${name}=${facts[name]}`],
        ).join(' '),
      );
      this.#oddFlags[key] = (this.#oddFlags[key] ?? 0) + 1;
    }
    this.#drop(reason, sampleOf(offer, reason));
  }

  report(): SupplierRowReport {
    return {
      rows: this.#rows,
      kept: this.#kept,
      reasons: { ...this.#reasons },
      unreadable: { ...this.#unreadable },
      oddFlags: { ...this.#oddFlags },
      dynamic: this.#dynamic,
      pages: { ...this.#pages },
      samples: [...this.#samples],
    };
  }

  #drop(reason: SearchRowReason, sample: SearchRowSample): void {
    this.#reasons[reason] = (this.#reasons[reason] ?? 0) + 1;
    if (this.#samples.length < this.#limit) this.#samples.push(sample);
  }
}

/** Two answers of a window together (#more): their rows left out, a `searchKey` of either. */
export function bothRows(
  one: Pick<RowsRead, 'unread' | 'dynamic'>,
  other: Pick<RowsRead, 'unread' | 'dynamic'>,
): { unread?: SupplierUnreadRow[]; dynamic?: boolean } {
  const unread = [...(one.unread ?? []), ...(other.unread ?? [])];
  return {
    ...(unread.length === 0 ? {} : { unread }),
    ...(one.dynamic === true || other.dynamic === true ? { dynamic: true } : {}),
  };
}

/** The statuses of a search with what each supplier's answers held, by its code. */
export function withRows(
  statuses: readonly SearchSupplierStatus[],
  tallies: ReadonlyMap<string, RowTally>,
): StoredSupplierStatus[] {
  return statuses.map((status) => {
    const tally = tallies.get(status.supplier);
    return tally === undefined ? status : { ...status, rows: tally.report() };
  });
}

/** Whether the stored statuses of a search carry the rows of the answers (an administrator's search). */
export function hasRows(stored: readonly StoredSupplierStatus[]): boolean {
  return stored.some((status) => status.rows !== undefined);
}

/** A status as the answers of the search and of its page give it: without its rows. */
export function answerStatus(stored: StoredSupplierStatus): SearchSupplierStatus {
  const { rows, ...status } = stored;
  void rows;
  return status;
}

/**
 * What each supplier's answers to a search held (`GET /api/searches/:id/rows`): a status without
 * rows, or with rows of another form — none.
 */
export function rowsResponseOf(
  searchId: string,
  statuses: readonly StoredSupplierStatus[],
): SearchRowsResponse {
  return {
    searchId,
    suppliers: statuses.map((status) => {
      const report = SupplierRowReportSchema.safeParse(status.rows);
      return {
        supplier: status.supplier,
        name: status.name,
        report: report.success ? report.data : null,
      };
    }),
  };
}
