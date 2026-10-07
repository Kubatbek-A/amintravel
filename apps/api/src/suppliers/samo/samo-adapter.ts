import * as z from 'zod';
import { SupplierError } from '../supplier-error.js';
import type {
  SupplierCallOptions,
  SupplierCapability,
  SupplierCountry,
  SupplierDeparture,
  SupplierHotel,
  SupplierListing,
  SupplierMeal,
  SupplierResort,
  TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional } from './samo-codecs.js';
import type { SamoParams, SamoTransport } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry. By the reference (section 2: towns, hotels,
 * currencies; the JSON example of `SearchTour_TOWNFROMS`) `name` is Latin and `nameAlt` Russian
 * (`Moscow` / `Москва`); some method pages show only `name`, in Russian (`SearchTour_STATES`). So
 * the Russian `nameAlt` is shown when it is there, `name` otherwise, and `name` is kept as the
 * Latin one only next to a `nameAlt`. Part 7 confirms it on the live answers (question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

function names(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  return entry.nameAlt ? { name: entry.nameAlt, latinName: entry.name } : { name: entry.name };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; regions are not used. */
export const TownSchema = z.object({ id: samoId, ...NAMES });

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set(['reference', 'hotels']);

  constructor(private readonly transport: SamoTransport) {}

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...names(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...names(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...names(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...names(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...names(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * A directory of a departure city and a country, read row by row: an unreadable row is left
   * out and counted; more than `unreadableRowsAllowed` of them fail the call with `unknown`,
   * naming where the first one went wrong (never its values).
   */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    const items: T[] = [];
    const problems: string[] = [];
    let skipped = 0;
    let first: z.core.$ZodIssue | undefined;
    values.forEach((value, index) => {
      const parsed = row.safeParse(value);
      if (parsed.success) {
        items.push(map(parsed.data));
        return;
      }
      skipped += 1;
      const [issue] = parsed.error.issues;
      first ??= issue;
      if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
    });
    if (skipped > unreadableRowsAllowed(values.length)) {
      throw new SupplierError({
        code: 'unknown',
        action,
        detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
      });
    }
    return { items, skipped, problems };
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
