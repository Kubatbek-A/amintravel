import { SEARCH_MAX_OPTIONS } from '@amin/contracts';
import { normalizeName } from './search-plan.js';

/** A name of a catalog row and the supplier it belongs to. */
export interface SupplierName {
  supplierId: string;
  name: string;
}

/**
 * The names to offer for one field of a search — the lists of the search form and the options of
 * an unknown name alike: each name once by its normalized form (normalizeName, the form the search
 * compares), written as the first supplier in `supplierOrder` writes it (among one supplier's
 * spellings, the first in code-unit order), trimmed; in Russian alphabetical order; at most
 * SEARCH_MAX_OPTIONS. The result does not depend on the order of `rows`: the same catalog always
 * gives the same list.
 */
export function distinctNames(
  rows: readonly SupplierName[],
  supplierOrder: readonly string[],
): string[] {
  const rank = (supplierId: string) => {
    const index = supplierOrder.indexOf(supplierId);
    return index === -1 ? supplierOrder.length : index;
  };
  const ordered = [...rows].sort(
    (one, other) =>
      rank(one.supplierId) - rank(other.supplierId) ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
  const byName = new Map<string, string>();
  for (const row of ordered) {
    const key = normalizeName(row.name);
    if (key !== '' && !byName.has(key)) byName.set(key, row.name.trim());
  }
  return [...byName.values()]
    .sort((one, other) => one.localeCompare(other, 'ru'))
    .slice(0, SEARCH_MAX_OPTIONS);
}
