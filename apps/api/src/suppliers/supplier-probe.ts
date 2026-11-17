import { parseArgs } from 'node:util';
import * as z from 'zod';
import { SUPPLIER_ENV_INDEXES, type SupplierCredentials } from '../config/config.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { SamoAdapter } from './samo/samo-adapter.js';
import {
  type SamoCallOptions,
  type SamoParams,
  SamoTransport,
  type SupplierLogger,
} from './samo/samo-transport.js';
import { sanitizeDetail, SupplierError, type SupplierErrorCode } from './supplier-error.js';
import {
  isSellable,
  type SupplierHotelDetails,
  type SupplierListing,
  type SupplierOffer,
  type SupplierSearchQuery,
} from './travel-supplier.js';

/*
 * The check of one supplier's live API (`node dist/supplier-probe.js --supplier N`, stage 2 part
 * 7): every read method the application uses, once, through the same transport and adapter, with
 * a report of how each answered — time, outcome, rows and the form of the rows (field names and
 * value types) — and what the adapter made of it. Only reading methods are called (directories,
 * prices, a recheck: about ten requests); nothing is written anywhere.
 *
 * The report is safe to print and to paste by construction: it holds our own names (methods,
 * steps), numbers, outcome codes, ids of the departure city and the country, field names that look
 * like field names and hold no secret, and the supplier's error text only as the transport keeps it
 * (`detail`, without the token), run again through `sanitizeDetail` with the token, the address and
 * its host (with and without the port). No value of an answer is ever copied into it.
 */

/**
 * `--supplier N --departure ID --country ID --from YYYY-MM-DD --days N --nights N --details N
 * --contents N`.
 */
export const SUPPLIER_PROBE_USAGE =
  'usage: supplier-probe --supplier <N> [--departure <id>] [--country <id>] [--from <YYYY-MM-DD>] [--days <1-31>] [--nights <1-30>] [--details <1-5>] [--contents <1-5>]';

/** The default first departure date: two weeks ahead, when tours are on sale everywhere. */
export const PROBE_DAYS_AHEAD = 14;

const SamoIdSchema = z.string().regex(/^\d+$/, { error: 'must be a SAMO id (digits)' });

const ProbeArgsSchema = z.object({
  supplier: z.coerce
    .number()
    .int()
    .refine((value) => (SUPPLIER_ENV_INDEXES as readonly number[]).includes(value), {
      error: `must be one of ${SUPPLIER_ENV_INDEXES.join(', ')}`,
    }),
  departure: SamoIdSchema.optional(),
  country: SamoIdSchema.optional(),
  from: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(31).default(7),
  nights: z.coerce.number().int().min(1).max(30).default(7),
  details: z.coerce.number().int().min(1).max(5).optional(),
  contents: z.coerce.number().int().min(1).max(5).optional(),
});

export interface ProbeArgs {
  /** `N` of `SUPPLIER_<N>_*`. */
  supplier: number;
  /** The departure city; by default Bishkek when the supplier has it, else its first. */
  departureId?: string;
  /** The country; by default the first one sold from the departure city. */
  countryId?: string;
  /** The window of departure dates of the search, ISO, both ends included. */
  checkIn: { from: string; to: string };
  nights: number;
  /**
   * Hotels whose description is read (`Hotels_DETAILS`, stage 5, part 6): the first ones, each
   * once, of the offers the search found; absent — none is read.
   */
  details?: number;
  /**
   * Offers whose contents are read (stage 9, part 5: the package, the flights, the paid extras): the
   * first ones the search found; absent — none is read.
   */
  contents?: number;
}

export type ParsedProbeArgs = { ok: true; args: ProbeArgs } | { ok: false; message: string };

/** The command line, checked; `today` is the date in Bishkek (the default window starts after it). */
export function parseProbeArgs(argv: string[], today: string): ParsedProbeArgs {
  let values: Record<string, string | undefined>;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        supplier: { type: 'string' },
        departure: { type: 'string' },
        country: { type: 'string' },
        from: { type: 'string' },
        days: { type: 'string' },
        nights: { type: 'string' },
        details: { type: 'string' },
        contents: { type: 'string' },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    return { ok: false, message: `${(error as Error).message}\n${SUPPLIER_PROBE_USAGE}` };
  }
  const result = ProbeArgsSchema.safeParse(values);
  if (!result.success) {
    return { ok: false, message: `${z.prettifyError(result.error)}\n${SUPPLIER_PROBE_USAGE}` };
  }
  const { supplier, departure, country, from, days, nights, details, contents } = result.data;
  const first = from ?? addDays(today, PROBE_DAYS_AHEAD);
  const args: ProbeArgs = {
    supplier,
    checkIn: { from: first, to: addDays(first, days - 1) },
    nights,
  };
  if (departure !== undefined) args.departureId = departure;
  if (country !== undefined) args.countryId = country;
  if (details !== undefined) args.details = details;
  if (contents !== undefined) args.contents = contents;
  return { ok: true, args };
}

/** Today in Bishkek, ISO: what the default window counts from. */
export const probeToday = (now = new Date()): string => dateIn(SEARCH_TIME_ZONE, now);

/** How a request or a step ended: `ok`, a supplier error code, or a failure of ours. */
export type ProbeOutcome = 'ok' | SupplierErrorCode | 'failed' | 'skipped';

/** A failure as the report tells it. */
export interface ProbeError {
  /** `SupplierError` for a supplier's failure; the class of ours otherwise. */
  name: string;
  samoCode?: number;
  httpStatus?: number;
  /** The supplier's or the transport's explanation, without the token and the address. */
  detail?: string;
}

/** One request to the supplier: how long, how it ended, the form of what came. */
export interface ProbeRequest {
  action: string;
  ms: number;
  outcome: ProbeOutcome;
  /** Rows of the answer: of the list, or of `prices`. */
  rows?: number;
  /** Every field of the rows and the types of its values (`number`, `string|empty`, …). */
  fields?: Record<string, string>;
  /** The fields of an answer that is an object (`pager`, `part` beside `prices`), and their types. */
  top?: Record<string, string>;
  /** Field names that do not look like field names or contain a secret, counted and left out. */
  otherFields?: number;
  /** `pager` of a price answer. */
  pages?: { current: number; total: number };
  error?: ProbeError;
}

export type ProbeStepName =
  | 'departures'
  | 'countries'
  | 'resorts'
  | 'meals'
  | 'hotels'
  | 'search'
  | 'search page 2'
  | 'recheck'
  | 'hotel details'
  | 'offer contents';

/**
 * What the description of one hotel came to (`--details`): numbers and yes/no only — no text, no
 * link, no name of the answer is ever in the report.
 */
export interface ProbeHotelDetails {
  /** The answer named the hotel asked for (`HOTELINC` is the price's `hotelKey`); null: no id. */
  sameId: boolean | null;
  /** The answer's name is the offer's, compared by letters and digits; null: no name. */
  sameName: boolean | null;
  /** Characters of each text as the adapter keeps it (no markup); 0 — none. */
  description: number;
  location: number;
  transfer: number;
  /** Characters of the address, and the features the adapter keeps (stage 5, part 6b). */
  address: number;
  amenities: number;
  /** Photos the adapter keeps (`https://`, nothing of the token), and the ones it left out. */
  photos: number;
  skippedPhotos: number;
}

/**
 * What an offer was said to be made of (`--contents`, stage 9, part 5): how many lines of the
 * package, flights there and back and paid extras the adapter read; null — not said. Numbers only.
 */
export interface ProbeOfferContents {
  items: number | null;
  there: number | null;
  back: number | null;
  /** Flights of a day to choose from there and back (stage 9, part 5b); null — none. */
  thereOptions: number | null;
  backOptions: number | null;
  extras: number | null;
  /** Requests of the three that failed: a failure is not "nothing said". */
  failed: number;
}

/** One method of the adapter: what it made of the answers. */
export interface ProbeStep {
  step: ProbeStepName;
  ms: number;
  outcome: ProbeOutcome;
  /** Rows the adapter read: departure cities, countries, resorts, meal groups, hotels, offers. */
  count?: number;
  /** Rows left out as unreadable, and where the first ones went wrong (`[3].townKey`). */
  skipped?: number;
  problems?: string[];
  /** Offers that can be sold (places, no stop-sale). */
  sellable?: number;
  pages?: { current: number; total: number };
  /** What the recheck of the first offer found. */
  status?: 'same' | 'changed' | 'unavailable';
  /** What the description of the hotel came to (`hotel details`, when the supplier had one). */
  hotel?: ProbeHotelDetails;
  /** What the offer is made of (`offer contents`). */
  contents?: ProbeOfferContents;
  error?: ProbeError;
}

export interface ProbeReport {
  supplier: string;
  startedAt: string;
  ms: number;
  /** The departure city and the country the steps after `countries` ask for. */
  departureId?: string;
  countryId?: string;
  search: { checkIn: { from: string; to: string }; nights: number; adults: number };
  steps: ProbeStep[];
  requests: ProbeRequest[];
  /**
   * No step failed: each one ended `ok`, found nothing (`no_results`), or was skipped because an
   * earlier one found nothing to go on.
   */
  ok: boolean;
}

/**
 * A field name as SAMO writes them (`hotelKey`, `registry_code`: short, letters, digits and `_`);
 * anything else is not shown, and neither is a name that contains a secret — a token of letters and
 * digits is a valid field name, and a supplier that echoes it as a key must not put it in the report.
 */
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

/** Whether `name` may be shown: a field name with no secret in it, compared without case. */
function showable(name: string, secrets: readonly string[]): boolean {
  if (!FIELD_NAME.test(name)) return false;
  const lower = name.toLowerCase();
  return !secrets.some((secret) => secret !== '' && lower.includes(secret.toLowerCase()));
}

/** The type of a value as the report names it: `""` is `empty`, a list `array`. */
function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (value === '') return 'empty';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** Field name → the types its values have over `rows`, sorted, joined with `|`. */
function fieldsOf(
  rows: readonly unknown[],
  secrets: readonly string[],
): {
  fields: Record<string, string>;
  otherFields: number;
} {
  const types = new Map<string, Set<string>>();
  let otherFields = 0;
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    for (const [name, value] of Object.entries(row)) {
      if (!showable(name, secrets)) {
        otherFields += 1;
        continue;
      }
      const seen = types.get(name) ?? new Set<string>();
      seen.add(typeOf(value));
      types.set(name, seen);
    }
  }
  const fields = Object.fromEntries(
    [...types].map(([name, seen]) => [name, [...seen].sort().join('|')]),
  );
  return { fields, otherFields };
}

const PagerSchema = z.object({ current: z.coerce.number().int(), total: z.coerce.number().int() });

/** The form of an answer: rows, their fields, the fields beside them, the pages. */
function formOf(value: unknown, secrets: readonly string[]): Partial<ProbeRequest> {
  const isObject = typeof value === 'object' && value !== null && !Array.isArray(value);
  const record = isObject ? (value as Record<string, unknown>) : undefined;
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(record?.['prices'])
      ? (record['prices'] as unknown[])
      : undefined;
  const form: Partial<ProbeRequest> = {};
  if (rows) {
    const { fields, otherFields } = fieldsOf(rows, secrets);
    Object.assign(form, { rows: rows.length, fields });
    if (otherFields > 0) form.otherFields = otherFields;
  }
  if (record) {
    const { fields, otherFields } = fieldsOf(
      [Object.fromEntries(Object.entries(record).filter(([name]) => name !== 'prices'))],
      secrets,
    );
    form.top = fields;
    if (otherFields > 0) form.otherFields = (form.otherFields ?? 0) + otherFields;
    const pager = PagerSchema.safeParse(record['pager']);
    if (pager.success) form.pages = pager.data;
  }
  return form;
}

/** A failure as the report may tell it: codes, and the explanation without the secrets. */
function errorOf(error: unknown, secrets: readonly string[]): ProbeError {
  if (!(error instanceof SupplierError)) {
    return { name: error instanceof Error ? error.name : typeof error };
  }
  const told: ProbeError = { name: error.name };
  if (error.samoCode !== undefined) told.samoCode = error.samoCode;
  if (error.httpStatus !== undefined) told.httpStatus = error.httpStatus;
  if (error.detail) told.detail = sanitizeDetail(error.detail, secrets);
  return told;
}

const outcomeOf = (error: unknown): ProbeOutcome =>
  error instanceof SupplierError ? error.code : 'failed';

/** The transport of the probe: the same requests, each one written down with the form it got. */
class ProbeTransport extends SamoTransport {
  readonly requests: ProbeRequest[] = [];

  constructor(
    supplierCode: string,
    credentials: SupplierCredentials,
    private readonly secrets: readonly string[],
  ) {
    const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
    super({ supplierCode, credentials, logger: silent });
  }

  override async call<S extends z.ZodType>(
    action: string,
    schema: S,
    params: SamoParams = {},
    options: SamoCallOptions = {},
  ): Promise<z.output<S>> {
    const request: ProbeRequest = { action, ms: 0, outcome: 'ok' };
    this.requests.push(request);
    const started = performance.now();
    // The form is taken from the value as it came, before the caller's schema reads it.
    const noted = z
      .unknown()
      .transform((value) => {
        Object.assign(request, formOf(value, this.secrets));
        return value;
      })
      .pipe(schema);
    try {
      return await super.call(action, noted, params, options);
    } catch (error) {
      request.outcome = outcomeOf(error);
      request.error = errorOf(error, this.secrets);
      throw error;
    } finally {
      request.ms = Math.round(performance.now() - started);
    }
  }
}

/** Letters and digits of a name, in lower case: `Red Castle Hotel*` and `RED CASTLE HOTEL` agree. */
const nameKey = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The description of the hotel `hotelId` (the offer's `hotelName`) as numbers and yes/no. */
function hotelForm(
  details: SupplierHotelDetails,
  hotelId: string,
  hotelName: string,
): ProbeHotelDetails {
  const length = (text: string | undefined): number => (text === undefined ? 0 : [...text].length);
  return {
    sameId: details.externalId === undefined ? null : details.externalId === hotelId,
    sameName: details.name === undefined ? null : nameKey(details.name) === nameKey(hotelName),
    description: length(details.description),
    location: length(details.location),
    transfer: length(details.transfer),
    address: length(details.address),
    amenities: details.amenities?.length ?? 0,
    photos: details.photos.length,
    skippedPhotos: details.skippedPhotos,
  };
}

/** Bishkek, by either name: the city our customers fly from. */
const BISHKEK = /^(бишкек|bishkek)$/i;

/**
 * Runs the check of one supplier: the departure cities, the countries of one city, the resorts,
 * meal groups and hotels of one country, a search of one window (page 1, and page 2 when there
 * is one), the recheck of the first offer found. A step that fails is reported and the ones that
 * need it are `skipped`; the others still run.
 */
export async function probeSupplier(
  supplierCode: string,
  credentials: SupplierCredentials,
  args: Omit<ProbeArgs, 'supplier'>,
): Promise<ProbeReport> {
  const secrets = [
    credentials.token.reveal(),
    credentials.baseUrl,
    new URL(credentials.baseUrl).host,
    new URL(credentials.baseUrl).hostname,
  ];
  const transport = new ProbeTransport(supplierCode, credentials, secrets);
  const adapter = new SamoAdapter(transport);
  const startedAt = new Date();
  const started = performance.now();
  const steps: ProbeStep[] = [];

  /** Runs one step; its result, or undefined when it failed. */
  async function step<T>(
    name: ProbeStepName,
    run: () => Promise<T>,
    describe: (result: T) => Partial<ProbeStep>,
  ): Promise<T | undefined> {
    const begun = performance.now();
    try {
      const result = await run();
      steps.push({
        step: name,
        ms: Math.round(performance.now() - begun),
        outcome: 'ok',
        ...describe(result),
      });
      return result;
    } catch (error) {
      steps.push({
        step: name,
        ms: Math.round(performance.now() - begun),
        outcome: outcomeOf(error),
        error: errorOf(error, secrets),
      });
      return undefined;
    }
  }
  const skip = (...names: ProbeStepName[]) => {
    for (const name of names) steps.push({ step: name, ms: 0, outcome: 'skipped' });
  };
  const listing = (result: SupplierListing<unknown>): Partial<ProbeStep> => ({
    count: result.items.length,
    skipped: result.skipped,
    problems: result.problems,
  });
  const offers = (result: SupplierListing<SupplierOffer>): Partial<ProbeStep> => ({
    ...listing(result),
    sellable: result.items.filter(isSellable).length,
    ...(result.pages ? { pages: result.pages } : {}),
  });

  /** `Hotels_DETAILS` of the first `count` hotels of `offers`, each once (`--details`). */
  async function hotelDetails(offers: readonly SupplierOffer[], count: number): Promise<void> {
    const hotels = new Map<string, string>();
    for (const offer of offers) {
      if (hotels.size === count) break;
      if (!hotels.has(offer.hotelExternalId)) hotels.set(offer.hotelExternalId, offer.hotelName);
    }
    if (hotels.size === 0) {
      skip('hotel details');
      return;
    }
    for (const [hotelId, hotelName] of hotels) {
      await step(
        'hotel details',
        () => adapter.getHotelDetails(hotelId),
        (details) =>
          details === undefined
            ? { count: 0 }
            : { count: 1, hotel: hotelForm(details, hotelId, hotelName) },
      );
    }
  }

  /**
   * `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET` and `SearchTour_ADDITIONAL_SERVICES` of
   * the first `count` offers (`--contents`), in the currency of each price.
   */
  async function offerContents(offers: readonly SupplierOffer[], count: number): Promise<void> {
    if (offers.length === 0) {
      skip('offer contents');
      return;
    }
    const size = (list: readonly unknown[] | null) => (list === null ? null : list.length);
    for (const offer of offers.slice(0, count)) {
      const currencyId = offer.details['currencyId'];
      // The times of the flight there of the price (`listTime`, stage 9, part 5b).
      const times = offer.details['departureTimes'];
      const departureTimes = Array.isArray(times)
        ? times.filter((time): time is string => typeof time === 'string')
        : [];
      await step(
        'offer contents',
        () =>
          adapter.getOfferContents({
            externalId: offer.externalId,
            ...(typeof currencyId === 'string' ? { currencyId } : {}),
            ...(departureTimes.length === 0 ? {} : { departureTimes }),
          }),
        (said) => ({
          count: 1,
          contents: {
            items: size(said.items),
            there: size(said.there),
            back: size(said.back),
            thereOptions: size(said.thereOptions ?? null),
            backOptions: size(said.backOptions ?? null),
            extras: size(said.extras),
            failed: said.failed,
          },
        }),
      );
    }
  }

  const report: ProbeReport = {
    supplier: supplierCode,
    startedAt: startedAt.toISOString(),
    ms: 0,
    search: { checkIn: args.checkIn, nights: args.nights, adults: 2 },
    steps,
    requests: transport.requests,
    ok: false,
  };

  const departures = await step(
    'departures',
    () => adapter.listDepartures(),
    (list) => ({
      count: list.length,
    }),
  );
  const departureId =
    args.departureId ??
    (
      departures?.find((one) => BISHKEK.test(one.name) || BISHKEK.test(one.latinName ?? '')) ??
      departures?.[0]
    )?.externalId;
  if (departureId === undefined) {
    skip('countries', 'resorts', 'meals', 'hotels', 'search', 'search page 2', 'recheck');
  } else {
    report.departureId = departureId;
    const countries = await step(
      'countries',
      () => adapter.listCountries(departureId),
      (list) => ({
        count: list.length,
      }),
    );
    const countryId = args.countryId ?? countries?.[0]?.externalId;
    if (countryId === undefined) {
      skip('resorts', 'meals', 'hotels', 'search', 'search page 2', 'recheck');
    } else {
      report.countryId = countryId;
      await step('resorts', () => adapter.listResorts(departureId, countryId), listing);
      await step('meals', () => adapter.listMeals(departureId, countryId), listing);
      await step('hotels', () => adapter.listHotels(departureId, countryId), listing);
      const query: SupplierSearchQuery = {
        departureId,
        countryId,
        resortIds: [],
        mealIds: [],
        starGroupIds: [],
        checkIn: args.checkIn,
        nights: { from: args.nights, to: args.nights },
        adults: 2,
        childrenAges: [],
      };
      const found = await step('search', () => adapter.searchOffers(query, 1), offers);
      if (found?.pages && found.pages.total > 1) {
        await step('search page 2', () => adapter.searchOffers(query, 2), offers);
      } else {
        skip('search page 2');
      }
      const first = found?.items[0];
      if (first === undefined) {
        skip('recheck');
      } else {
        await step(
          'recheck',
          () =>
            adapter.recheckOffer({
              externalId: first.externalId,
              price: first.price,
              currency: first.currency,
              request: first.request,
            }),
          (result) => ({ status: result.status }),
        );
      }
      if (args.details !== undefined) await hotelDetails(found?.items ?? [], args.details);
      if (args.contents !== undefined) await offerContents(found?.items ?? [], args.contents);
    }
  }
  report.ms = Math.round(performance.now() - started);
  report.ok = steps.every((one) => ['ok', 'no_results', 'skipped'].includes(one.outcome));
  return report;
}
