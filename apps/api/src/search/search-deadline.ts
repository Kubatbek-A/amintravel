/**
 * How long the suppliers of a search are waited for, all together (stage 2 plan, section 3: a
 * search answers within 30 seconds; the rest of the 30 s is for reading the catalog and storing
 * the results). A request still running then is cancelled and counts as `timeout`. A module of its
 * own (stage 9, part 6): the variants of a hotel wait as long, and the search studies them — the
 * search and the variants must not import each other.
 */
export const SEARCH_DEADLINE_MS = 25_000;
/** The token of the deadline, so a test can shorten it. */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');
