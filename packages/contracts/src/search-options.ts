import * as z from 'zod';
import {
  boundedList,
  SEARCH_MAX_OPTIONS,
  SEARCH_UNAVAILABLE_REASONS,
  SearchNameSchema,
} from './search.js';

/*
 * What the form of the «Поиск туров» section offers to choose from (`GET /api/search/options`):
 * the names the search understands, read from the catalogs of the suppliers that can be searched
 * now. A request is still checked by the search itself: the catalog may change in between.
 */

/**
 * Query of `GET /api/search/options`: the countries are those sold from `departure`; the resorts
 * and the stars, those of `country` sold from `departure`. A country without a departure city is
 * refused: which countries are sold depends on the city.
 */
export const SearchOptionsQuerySchema = z
  .object({
    departure: SearchNameSchema.optional(),
    country: SearchNameSchema.optional(),
  })
  .refine((query) => query.country === undefined || query.departure !== undefined, {
    path: ['country'],
    message: 'A country needs a departure city',
  });
export type SearchOptionsQuery = z.infer<typeof SearchOptionsQuerySchema>;

/**
 * Response of `GET /api/search/options`. Each list holds every name once, in Russian alphabetical
 * order, at most SEARCH_MAX_OPTIONS names (stars: in increasing order). Two suppliers' names that
 * differ only in case, `ё`/`е` or spaces are one name, written as the supplier first in order
 * (by its environment number) writes it: the search compares names the same way and asks every
 * supplier that knows the name, so one entry stands for them all.
 */
export const SearchOptionsResponseSchema = z.object({
  departures: boundedList(z.string(), SEARCH_MAX_OPTIONS),
  /** Empty without `departure`, or when no country is sold from it. */
  countries: boundedList(z.string(), SEARCH_MAX_OPTIONS),
  /** Empty without `departure` and `country`. */
  resorts: boundedList(z.string(), SEARCH_MAX_OPTIONS),
  /** The meal groups of every searchable supplier, whatever the country. */
  meals: boundedList(z.string(), SEARCH_MAX_OPTIONS),
  /** The stars (1 to 5) of the active hotels of the country; empty without a country. */
  stars: boundedList(z.int().min(1).max(5), 5),
  /**
   * The suppliers a search asks (stage 10, part 45: the ticks of the form), by their order of the
   * environment; empty when none can be searched (and of an answer of before: absent).
   */
  suppliers: z.array(z.object({ code: z.string(), name: z.string() })).default([]),
  /**
   * Why there is nothing to search now, whatever the form says (the reasons of the search's own
   * `unavailable` answer); null when there is.
   */
  unavailable: z.enum(SEARCH_UNAVAILABLE_REASONS).nullable(),
});
export type SearchOptionsResponse = z.infer<typeof SearchOptionsResponseSchema>;
