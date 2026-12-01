import type { SearchSupplierStatus } from '@amin/contracts';
import { Injectable } from '@nestjs/common';

/*
 * Who has answered a search of the panel while it runs (stage 10, part 45 — «пока поиск идёт, видно,
 * кто уже ответил»): the page names an id with its search, the search tells each supplier's answer
 * under it, the page reads them a second at a time. Kept in the process a few minutes; the search
 * answers in one process (the web role's), so nothing is shared.
 */

/** How long the answers of a search are kept after its last one. */
export const SEARCH_PROGRESS_TTL_MS = 5 * 60_000;
/** The searches kept at most: the oldest goes first. */
export const SEARCH_PROGRESS_MAX = 200;

@Injectable()
export class SearchProgress {
  readonly #runs = new Map<string, { at: number; suppliers: SearchSupplierStatus[] }>();

  constructor(private readonly now: () => number = Date.now) {}

  /** A supplier of the search `id` has answered: its answer replaces an earlier one of it. */
  tell(id: string, status: SearchSupplierStatus): void {
    this.#drop();
    const run = this.#runs.get(id) ?? { at: this.now(), suppliers: [] };
    run.suppliers = [...run.suppliers.filter((one) => one.supplier !== status.supplier), status];
    run.at = this.now();
    // A Map keeps the order of insertion: the run moves to the end, the oldest stays first.
    this.#runs.delete(id);
    this.#runs.set(id, run);
    while (this.#runs.size > SEARCH_PROGRESS_MAX) {
      this.#runs.delete(this.#runs.keys().next().value!);
    }
  }

  /** The answers of the search `id` so far, in the order they came; none yet — empty. */
  of(id: string): SearchSupplierStatus[] {
    this.#drop();
    return [...(this.#runs.get(id)?.suppliers ?? [])];
  }

  #drop(): void {
    const old = this.now() - SEARCH_PROGRESS_TTL_MS;
    for (const [id, run] of this.#runs) if (run.at < old) this.#runs.delete(id);
  }
}
