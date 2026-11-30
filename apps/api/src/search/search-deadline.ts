import { SETTINGS } from '@amin/contracts';

/**
 * How long the suppliers of a search are waited for, all together, by default: the setting
 * `search.deadlineSeconds` (stage 10, part 40 — the owner, 2026-11-30: 90 s; it was 25 s here). A
 * request still running then is cancelled and counts as `timeout`. A module of its own (stage 9,
 * part 6): the variants of a hotel wait as long, and the search studies them — the search and the
 * variants must not import each other.
 */
export const SEARCH_DEADLINE_MS = SETTINGS['search.deadlineSeconds'].default * 1_000;
/**
 * The token of the deadline: the application gives null — the setting in force at each search —,
 * a test a number of its own.
 */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');
