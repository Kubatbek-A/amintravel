/*
 * The names of hotels as people write them (stage 9, part 1; in the contracts since stage 10,
 * part 50): the API's finder of the hotel a customer names (HotelFinder) and the list of hotels of
 * the search form read the words of a name and of a request alike — «виндхам» finds Wyndham.
 */

/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}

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

/** The words of a hotel's name that tell the hotel: no empty words (hotel, отель …), no stars. */
export function hotelNameWords(name: string): string[] {
  return wordsOf(name).filter((word) => !EMPTY_WORDS.has(word) && !STAR_WORD.test(word));
}

/** The words of a request that tell the hotel: `5 *` is one mark of the stars, left out too. */
export function hotelQueryWords(text: string): string[] {
  return hotelNameWords(text.replace(/(\d)\s*\*/gu, '$1*'));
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

/**
 * The spellings each word of a request is looked for in (stage 10, part 50: the list of the form):
 * the word itself and its Latin spellings — a Cyrillic word finds a name in either alphabet.
 */
export function hotelQuerySpellings(text: string): string[][] {
  return hotelQueryWords(text).map((word) => [...new Set([word, ...latinSpellings(word)])]);
}

/**
 * Whether a hotel has every word of a request (`spellings` — the spellings of each word): each
 * begins a word of one and the same of its names (`names` — hotelNameWords of each name). A request
 * without words — every hotel.
 */
export function hotelNameHas(
  names: readonly (readonly string[])[],
  spellings: readonly (readonly string[])[],
): boolean {
  if (spellings.length === 0) return true;
  return names.some((words) =>
    spellings.every((variants) =>
      variants.some((variant) => words.some((word) => word.startsWith(variant))),
    ),
  );
}
