import type { PriorityHotelKind, PriorityHotelMark, PriorityHotelSegment } from '@amin/contracts';
import { hotelNameKeys, LOOSE_KEY_MIN, nameVariants, nameWords } from '../hotels/hotel-matching.js';

/*
 * The names of the agency's list against the names of the suppliers' hotels (stage 10, part 1).
 * The keys of a name are those of the matching of two suppliers (hotel-matching.ts): the stars,
 * the case, «Hotel», «Resort», «& Spa» and a former name in brackets («ex. …») tell nothing. A row
 * of the list is matched within its country only (the caller gives the rows of one country), never
 * by its resort: the resorts of the lists («Кемер», «Al Barsha») are not the suppliers'. The tiers,
 * the surest first:
 *
 * 1. the same strict key (the letters and digits of the name: «lagohotel»);
 * 2. the same loose key (without the words every hotel has, LOOSE_KEY_MIN characters at least);
 * 3. the same core key (the loose words in any order, as long);
 * 4. the supplier's name begins with every word of the row that tells hotels apart, when there are
 *    PREFIX_WORDS_MIN of them at least («Movenpick Resort Al Marjan Island» of «… Ras Al Khaimah»;
 *    «Novotel Phuket Resort» is two words, so «Novotel Phuket Kata Avista» is not it), or
 *    CHAIN_MEMBER_WORDS_MIN when the row begins with a chain's word («RIXOS SUNGATE» of «Rixos
 *    Sungate Kemer»: not the chain RIXOS);
 * 5. a chain: its words begin the name («Gloria Serenity Resort» of GLORIA; not «Villa Gloria»: a
 *    hotel of the chain named otherwise is a row of its own, or another name of the chain's row).
 *
 * A chain is matched by the fifth tier only. Of the rows of the best tier, the first one given wins.
 */

/** A row of the list as the matching and the AI read it. */
export interface PriorityRow {
  id: string;
  name: string;
  kind: PriorityHotelKind;
  aliases: readonly string[];
  first: boolean;
  last: boolean;
  segment: PriorityHotelSegment | null;
  adultsOnlyFrom: number | null;
  /** The line of the beach (stage 10, part 7): 1 — the first, 2, 3 — farther; null — not known. */
  beachLine: number | null;
  note: string | null;
}

/** A row's name of this many words that tell hotels apart, or more, matches a name it begins. */
export const PREFIX_WORDS_MIN = 3;
/**
 * A row that begins with the first word of a chain of its country matches a name it begins from
 * this many words: «RIXOS SUNGATE» of «Rixos Sungate Kemer», «Rixos Sungate (Kem)» — else the
 * chain RIXOS would take it.
 */
export const CHAIN_MEMBER_WORDS_MIN = 2;

const STRICT = 1;
const LOOSE = 2;
const CORE = 3;
const PREFIX = 4;
const CHAIN = 5;

interface Entry<T> {
  row: T;
  /** The place of the row in the list given: the first wins a tie. */
  at: number;
}
interface WordsEntry<T> extends Entry<T> {
  words: readonly string[];
}

function put<V>(index: Map<string, V[]>, key: string, value: V): void {
  const found = index.get(key);
  if (found === undefined) index.set(key, [value]);
  else found.push(value);
}

/** Whether `words` has `part` from `from` on. */
const standsAt = (words: readonly string[], part: readonly string[], from: number): boolean =>
  part.every((word, index) => words[from + index] === word);

/** The rows of one country's list, ready to be asked for the row of a supplier's name. */
export class PriorityMatcher<T extends Pick<PriorityRow, 'name' | 'kind' | 'aliases'>> {
  readonly #keys = new Map<string, Entry<T>[]>();
  /** The rows of tier 4, by their first word. */
  readonly #prefixes = new Map<string, WordsEntry<T>[]>();
  /** The chains, by their first word. */
  readonly #chains = new Map<string, WordsEntry<T>[]>();

  constructor(rows: readonly T[]) {
    const chainStarts = new Set<string>();
    for (const row of rows) {
      if (row.kind !== 'chain') continue;
      for (const name of [row.name, ...row.aliases]) {
        for (const variant of nameVariants(name)) {
          const [word] = nameWords(variant);
          if (word !== undefined) chainStarts.add(word);
        }
      }
    }
    rows.forEach((row, at) => {
      for (const name of [row.name, ...row.aliases]) {
        if (row.kind === 'chain') {
          for (const variant of nameVariants(name)) {
            const words = nameWords(variant);
            if (words.length > 0) put(this.#chains, words[0]!, { row, at, words });
          }
          continue;
        }
        const keys = hotelNameKeys(name);
        for (const key of keys.strict) put(this.#keys, `${STRICT}:${key}`, { row, at });
        for (const key of keys.loose) put(this.#keys, `${LOOSE}:${key}`, { row, at });
        for (const key of keys.core) {
          if (key.length >= LOOSE_KEY_MIN) put(this.#keys, `${CORE}:${key}`, { row, at });
        }
        for (const variant of nameVariants(name)) {
          const words = nameWords(variant);
          const least = chainStarts.has(words[0] ?? '') ? CHAIN_MEMBER_WORDS_MIN : PREFIX_WORDS_MIN;
          if (words.length >= least) put(this.#prefixes, words[0]!, { row, at, words });
        }
      }
    });
  }

  /** The row of the list a supplier's hotel of this name is, and its tier (1 — the surest); undefined when none. */
  find(name: string): { row: T; tier: number } | undefined {
    let best: { tier: number; at: number; row: T } | undefined;
    const consider = (tier: number, entry: Entry<T>) => {
      if (best === undefined || tier < best.tier || (tier === best.tier && entry.at < best.at)) {
        best = { tier, at: entry.at, row: entry.row };
      }
    };
    const keys = hotelNameKeys(name);
    for (const key of keys.strict) {
      for (const entry of this.#keys.get(`${STRICT}:${key}`) ?? []) consider(STRICT, entry);
    }
    for (const key of keys.loose) {
      for (const entry of this.#keys.get(`${LOOSE}:${key}`) ?? []) consider(LOOSE, entry);
    }
    for (const key of keys.core) {
      for (const entry of this.#keys.get(`${CORE}:${key}`) ?? []) consider(CORE, entry);
    }
    for (const variant of nameVariants(name)) {
      const words = nameWords(variant);
      if (words.length === 0) continue;
      for (const entry of this.#prefixes.get(words[0]!) ?? []) {
        if (entry.words.length <= words.length && standsAt(words, entry.words, 0)) {
          consider(PREFIX, entry);
        }
      }
      for (const entry of this.#chains.get(words[0]!) ?? []) {
        if (standsAt(words, entry.words, 0)) consider(CHAIN, entry);
      }
    }
    return best === undefined ? undefined : { row: best.row, tier: best.tier };
  }

  /** The row of the list a supplier's hotel of this name is; undefined when none. */
  match(name: string): T | undefined {
    return this.find(name)?.row;
  }
}

/** The mark of a row: advised first, in the list, advised last. */
export function markOf(row: Pick<PriorityRow, 'first' | 'last'>): PriorityHotelMark {
  if (row.first) return 'first';
  return row.last ? 'last' : 'listed';
}

/** The segments as the model reads them. */
const SEGMENT_WORDS: Record<PriorityHotelSegment, string> = {
  budget: 'бюджетный',
  middle: 'средний и выше среднего',
  premium: 'премиум',
  lux: 'люкс',
};
const MARK_WORDS: Record<PriorityHotelMark, string> = {
  first: 'турфирма советует в первую очередь',
  listed: 'турфирма советует',
  last: 'турфирма советует в последнюю очередь',
};

/**
 * What the agency says of a hotel of its list, for the model (`agency_advice`): the mark, the
 * segment in words, the age of a hotel for adults only, the note — by «; ».
 */
export function agencyNote(
  row: Pick<PriorityRow, 'first' | 'last' | 'segment' | 'adultsOnlyFrom' | 'note'>,
): string {
  const parts = [MARK_WORDS[markOf(row)]];
  if (row.segment !== null) parts.push(SEGMENT_WORDS[row.segment]);
  if (row.adultsOnlyFrom !== null) parts.push(`только для взрослых, с ${row.adultsOnlyFrom} лет`);
  if (row.note !== null && row.note.trim() !== '') parts.push(row.note.trim());
  return parts.join('; ');
}
