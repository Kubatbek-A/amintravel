import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelMatches,
  supplierCountries,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../db/schema.js';
import { HotelMatches, hotelRefKey } from '../hotels/hotel-matches.js';
import { normalizeName } from './search-plan.js';
import { hotelKeyOf, starsOf } from './search-results.js';

/*
 * The hotel the customer names (stage 9, part 1; the owner's case of 2026-11-12: «Wyndham уже
 * отдыхали, как у них сейчас по ценам?»): the active hotels of the switched-on suppliers whose name
 * has every word of the request, the copies of one hotel across the suppliers as one candidate.
 */

/** A hotel the name may be: one hotel, at each supplier that has it. */
export interface HotelCandidate {
  /** The key of the hotel (hotelKeyOf of the canonical hotel, HotelMatches.canonicalMany). */
  key: string;
  /** As the supplier writes it; the model reads it through hotelNameForAi. */
  name: string;
  /** `5*`, as the supplier's category tells it; null — none. */
  stars: string | null;
  /** The name of its resort (`supplier_resorts`). */
  resort: string;
  /** The name of its country (`supplier_countries`). */
  country: string;
  /** This hotel at each switched-on supplier that has it. */
  at: { supplierId: string; hotelExternalId: string }[];
  /** Its name is the request itself (the words of the request, nothing more). */
  exact: boolean;
}

/** Candidates given at most, unless asked otherwise. */
export const HOTEL_CANDIDATES_MAX = 8;
/** How alike a name must be by its trigrams when no name has every word (`pg_trgm`, migration 0030). */
export const HOTEL_SIMILARITY_MIN = 0.35;
/** Rows read for one request at most, before they are judged word by word. */
const HOTEL_ROWS_MAX = 400;
/** Spellings of one Cyrillic word in Latin letters tried at most. */
const SPELLINGS_MAX = 16;

/** Words that say nothing of which hotel it is. */
const EMPTY_WORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'spa',
  'and',
  'the',
  'by',
  'отель',
  'отели',
  'отеле',
  'гостиница',
  '&',
]);
/** A mark of the stars: `5*`, `*****`, `4`, `5звезд`. */
const STAR_WORD = /^(?:[1-5]\*?|\*{1,5}|[1-5]\s*зв\p{L}*)$/u;

/**
 * Cyrillic letters in Latin ones: one or more spellings each (`в` — v or w, `х` — h or kh, `и` — i
 * or y: «виндхам» is Wyndham; `к` — k or c: «титаник» is Titanic).
 */
const LATIN: Record<string, readonly string[]> = {
  а: ['a'],
  б: ['b'],
  в: ['v', 'w'],
  г: ['g'],
  д: ['d'],
  е: ['e'],
  ж: ['zh', 'j'],
  з: ['z'],
  и: ['i', 'y'],
  й: ['y', 'i'],
  к: ['k', 'c'],
  л: ['l'],
  м: ['m'],
  н: ['n'],
  о: ['o'],
  п: ['p'],
  р: ['r'],
  с: ['s'],
  т: ['t'],
  у: ['u'],
  ф: ['f'],
  х: ['h', 'kh'],
  ц: ['ts', 'c'],
  ч: ['ch'],
  ш: ['sh'],
  щ: ['sch'],
  ъ: [''],
  ы: ['y'],
  ь: [''],
  э: ['e'],
  ю: ['yu'],
  я: ['ya'],
};

/** The words of a name or a request, compared as normalizeName compares names. */
function wordsOf(text: string): string[] {
  return normalizeName(text)
    .split(/[^\p{L}\p{N}*&]+/u)
    .filter((word) => word !== '');
}

/** The words of a request that tell the hotel: no empty words, no stars. */
function queryWords(text: string): string[] {
  return wordsOf(text.replace(/(\d)\s*\*/gu, '$1*')).filter(
    (word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word),
  );
}

/**
 * The spellings of a word in Latin letters: itself when it has no Cyrillic; else every choice of
 * the letters of LATIN with more than one spelling (the same choice for every place of a letter),
 * `кс` as `x` too («риксос» — Rixos), SPELLINGS_MAX at most.
 */
export function latinSpellings(word: string): string[] {
  if (!/\p{Script=Cyrillic}/u.test(word)) return [word];
  const bases = word.includes('кс') ? [word, word.replaceAll('кс', 'x')] : [word];
  const found = new Set<string>();
  for (const base of bases) {
    const letters = [...new Set([...base].filter((letter) => (LATIN[letter]?.length ?? 0) > 1))];
    let choices: Map<string, string>[] = [new Map<string, string>()];
    for (const letter of letters) {
      choices = choices.flatMap((choice) =>
        LATIN[letter]!.map((spelling) => new Map<string, string>([...choice, [letter, spelling]])),
      );
      if (choices.length >= SPELLINGS_MAX) break;
    }
    for (const choice of choices) {
      found.add(
        [...base].map((letter) => choice.get(letter) ?? LATIN[letter]?.[0] ?? letter).join(''),
      );
    }
  }
  return [...found].slice(0, SPELLINGS_MAX);
}

/** A row of the catalog as the finder reads it. */
interface HotelRow {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  stars: string | null;
  resort: string;
  country: string;
}

/** How well a name fits the request: 0 — exactly, 1 — it starts with it, 2 — it has its words. */
function fitOf(row: HotelRow, spellings: readonly string[][]): number | undefined {
  let best: number | undefined;
  for (const name of [row.name, row.latinName].filter((one): one is string => one !== null)) {
    const words = wordsOf(name).filter((word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word));
    const has = spellings.every((variants) =>
      variants.some((variant) => words.some((word) => word.startsWith(variant))),
    );
    if (!has) continue;
    const exact =
      words.length === spellings.length &&
      spellings.every((variants, at) => variants.includes(words[at]!));
    const starts = spellings.every((variants, at) =>
      variants.some((variant) => words[at]?.startsWith(variant) === true),
    );
    const fit = exact ? 0 : starts ? 1 : 2;
    best = best === undefined ? fit : Math.min(best, fit);
  }
  return best;
}

/**
 * The hotels a name the customer wrote may be (stage 9, part 1): `find`. The words of the request
 * — the empty ones (hotel, resort, spa, отель …) and the stars left out — must each begin a word of
 * the name or the Latin name of the hotel («wyndh» finds Wyndham); a Cyrillic word is tried in its
 * Latin spellings («виндхам», «риксос»). When no name has every word, the names alike by their
 * trigrams (HOTEL_SIMILARITY_MIN) are taken. Only active hotels of switched-on suppliers; a country
 * or a resort the catalog knows narrows them, one it does not know narrows nothing. A hotel at
 * several suppliers is one candidate (HotelMatches: its twin at Kompas). The exact name first,
 * then the names that start with the request, then the rest; the shorter name first among equals.
 */
@Injectable()
export class HotelFinder {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
  ) {}

  async find(
    name: string,
    where: { country?: string | null; resort?: string | null } = {},
    limit = HOTEL_CANDIDATES_MAX,
  ): Promise<HotelCandidate[]> {
    const words = queryWords(name);
    if (!words.some((word) => [...word].length >= 3)) return [];
    const spellings = words.map(latinSpellings);
    // Every word of the request in the name (in one of its spellings): a common word alone
    // («Grand», «Club») would fill HOTEL_ROWS_MAX with other hotels and lose the one asked.
    const byWords = await this.#rows(
      and(
        ...spellings.map(
          (variants) =>
            or(
              ...variants.flatMap((word) => {
                const pattern = `%${word.replaceAll(/[\\%_]/gu, '\\$&')}%`;
                return [
                  sql`lower(${supplierHotels.name}) like ${pattern}`,
                  sql`lower(coalesce(${supplierHotels.latinName}, '')) like ${pattern}`,
                ];
              }),
            )!,
        ),
      )!,
    );
    let fitted = byWords.flatMap((row) => {
      const fit = fitOf(row, spellings);
      return fit === undefined ? [] : [{ row, fit }];
    });
    if (fitted.length === 0) {
      const phrases = [
        ...new Set(cartesian(spellings.map((variants) => variants.slice(0, 2))).slice(0, 8)),
      ];
      const alike = sql.join(
        phrases.map(
          (phrase) =>
            sql`greatest(similarity(lower(${supplierHotels.name}), ${phrase}), word_similarity(${phrase}, lower(${supplierHotels.name})), word_similarity(${phrase}, lower(coalesce(${supplierHotels.latinName}, ''))))`,
        ),
        sql`, `,
      );
      const rows = await this.#rows(
        sql`greatest(${alike}, 0) >= ${HOTEL_SIMILARITY_MIN}`,
        sql`greatest(${alike}, 0) desc`,
      );
      fitted = rows.map((row) => ({ row, fit: 3 }));
    }
    fitted = await this.#narrow(fitted, where);
    return this.#candidates(fitted, limit);
  }

  /** The active hotels of switched-on suppliers that `condition` keeps, with their places. */
  async #rows(condition: SQL, order?: SQL): Promise<HotelRow[]> {
    const query = this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        resort: supplierResorts.name,
        country: supplierCountries.name,
      })
      .from(supplierHotels)
      .innerJoin(
        suppliers,
        and(eq(suppliers.id, supplierHotels.supplierId), eq(suppliers.enabled, true)),
      )
      .innerJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierHotels.supplierId),
          eq(supplierCountries.externalId, supplierHotels.countryExternalId),
        ),
      )
      .where(and(sql`${supplierHotels.active}`, condition))
      .limit(HOTEL_ROWS_MAX);
    return order === undefined ? query : query.orderBy(order);
  }

  /** The rows of the country and the resort asked, when the catalog knows them by that name. */
  async #narrow<T extends { row: HotelRow }>(
    fitted: T[],
    where: { country?: string | null; resort?: string | null },
  ): Promise<T[]> {
    let kept = fitted;
    const country = where.country?.trim() ? normalizeName(where.country) : undefined;
    if (country !== undefined && (await this.#known('country', country))) {
      kept = kept.filter((item) => normalizeName(item.row.country) === country);
    }
    const resort = where.resort?.trim() ? normalizeName(where.resort) : undefined;
    if (resort !== undefined && (await this.#known('resort', resort))) {
      kept = kept.filter((item) => normalizeName(item.row.resort) === resort);
    }
    return kept;
  }

  /** Whether an active country or resort of a switched-on supplier has this name. */
  async #known(what: 'country' | 'resort', name: string): Promise<boolean> {
    const table = what === 'country' ? supplierCountries : supplierResorts;
    const [row] = await this.db
      .select({ one: sql<number>`1` })
      .from(table)
      .innerJoin(suppliers, and(eq(suppliers.id, table.supplierId), eq(suppliers.enabled, true)))
      .where(
        and(
          sql`${table.active}`,
          or(
            sql`lower(${table.name}) = ${name}`,
            sql`lower(coalesce(${table.latinName}, '')) = ${name}`,
          ),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  /**
   * The rows as candidates: those of one hotel (its canonical key) together, with the other
   * suppliers' copies of it the catalog pairs with it; best first, `limit` at most.
   */
  async #candidates(
    fitted: readonly { row: HotelRow; fit: number }[],
    limit: number,
  ): Promise<HotelCandidate[]> {
    if (fitted.length === 0) return [];
    const refs = fitted.map(({ row }) => ({
      supplierId: row.supplierId,
      hotelExternalId: row.externalId,
    }));
    const canonical = await this.matches.canonicalMany(refs);
    const groups = new Map<string, { best: { row: HotelRow; fit: number }; at: Set<string> }>();
    for (const item of fitted) {
      const own = { supplierId: item.row.supplierId, hotelExternalId: item.row.externalId };
      const twin = canonical.get(hotelRefKey(own)) ?? own;
      const key = hotelKeyOf(twin.supplierId, twin.hotelExternalId);
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, { best: item, at: new Set([hotelRefKey(own)]) });
        continue;
      }
      group.at.add(hotelRefKey(own));
      if (better(item, group.best)) group.best = item;
    }
    const ordered = [...groups.entries()]
      .sort(([, one], [, other]) => (better(one.best, other.best) ? -1 : 1))
      .slice(0, limit);
    await this.#addPairs(ordered.map(([key, group]) => ({ key, at: group.at })));
    return ordered.map(([key, { best, at }]) => {
      const stars = starsOf(best.row.stars ?? undefined);
      return {
        key,
        name: best.row.name,
        stars: stars === null ? null : `${stars}*`,
        resort: best.row.resort,
        country: best.row.country,
        at: [...at].map((ref) => {
          const [supplierId, ...rest] = ref.split(':');
          return { supplierId: supplierId!, hotelExternalId: rest.join(':') };
        }),
        exact: best.fit === 0,
      };
    });
  }

  /**
   * Adds to each group the hotel of its key and the copies the catalog pairs with it
   * (`hotel_matches`), when they are active at a switched-on supplier: a hotel found by its name
   * at one supplier is asked at every supplier that has it.
   */
  async #addPairs(groups: readonly { key: string; at: Set<string> }[]): Promise<void> {
    if (groups.length === 0) return;
    const twins = groups.map(({ key }) => {
      const [supplierId, ...rest] = key.split(':');
      return { supplierId: supplierId!, externalId: rest.join(':') };
    });
    const paired = await this.db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(
        inArray(
          hotelMatches.twinExternalId,
          twins.map((twin) => twin.externalId),
        ),
      );
    const candidates = [
      ...twins.map((twin) => ({ ...twin, key: `${twin.supplierId}:${twin.externalId}` })),
      ...paired.map((row) => ({
        supplierId: row.supplierId,
        externalId: row.externalId,
        key: `${row.twinSupplierId}:${row.twinExternalId}`,
      })),
    ].filter((item) => groups.some((group) => group.key === item.key));
    if (candidates.length === 0) return;
    const alive = await this.db
      .select({ supplierId: supplierHotels.supplierId, externalId: supplierHotels.externalId })
      .from(supplierHotels)
      .innerJoin(
        suppliers,
        and(eq(suppliers.id, supplierHotels.supplierId), eq(suppliers.enabled, true)),
      )
      .where(
        and(
          sql`${supplierHotels.active}`,
          inArray(
            supplierHotels.externalId,
            candidates.map((item) => item.externalId),
          ),
        ),
      );
    const living = new Set(alive.map((row) => `${row.supplierId}:${row.externalId}`));
    for (const item of candidates) {
      const ref = `${item.supplierId}:${item.externalId}`;
      if (living.has(ref)) groups.find((group) => group.key === item.key)?.at.add(ref);
    }
  }
}

/** Whether `one` goes before `other`: the better fit, then the shorter name. */
function better(
  one: { row: HotelRow; fit: number },
  other: { row: HotelRow; fit: number },
): boolean {
  if (one.fit !== other.fit) return one.fit < other.fit;
  return one.row.name.length < other.row.name.length;
}

/** Every phrase of one choice from each list, its words joined by a space. */
function cartesian(lists: readonly (readonly string[])[]): string[] {
  return lists.reduce<string[]>(
    (phrases, list) => phrases.flatMap((phrase) => list.map((word) => `${phrase} ${word}`.trim())),
    [''],
  );
}

/** A finder that finds nothing: for the tests and the services that do not search hotels. */
export const NO_HOTEL_FINDER: Pick<HotelFinder, 'find'> = {
  find: () => Promise.resolve([]),
};
