/*
 * Which room of the page of a hotel a name of a room is (stage 6, part 5l; the owner: «когда просят
 * фотографии номера надо именно номера отправлять»): the supplier's words of an offer («DELUXE SEA
 * VIEW», «DLX RM») and the page's («Deluxe Sea View Room») differ; a wrong room's photos are worse
 * than none, so a name fits only when it is the same words, or one name inside the other — and no
 * two rooms fit it equally.
 *
 * Stage 10, part 71 (task 12, item 21): the types of rooms of the pages of Booking.com are read in
 * Russian («Номер «Делюкс» с кроватью размера «king-size» и видом на гавань»), the rooms of the
 * tours are the supplier's English or short words: the Russian words of the names are read as the
 * same English words (делюкс — deluxe, видом на море — view sea, с 2 спальнями — 2 bedroom, …), the
 * words that tell nothing of a room («номер» aside: room) are left out, the bed of Booking's type is
 * added to a name that names none (bookingRoomMatchName). And stricter for both: the words of the
 * kind of a room aside, the same words are the best fit; a shorter name inside two or more longer
 * ones is none of them (a «SUPERIOR ROOM» of a hotel with superior rooms of the golf, of the sea and
 * of the pool is none of them).
 *
 * Stage 10, part 81: the words of a children's themed room read alike on both sides (kids, child,
 * «детский» — children; theme, thematic, «тематический» — themed). They stay words of the room:
 * a plain room is never the children's themed room of the tour, nor the other way round.
 */

/** The supplier's short forms of the words of rooms, and the English words of the same. */
const SHORT_FORMS: Readonly<Record<string, readonly string[]>> = {
  std: ['standard'],
  stand: ['standard'],
  dlx: ['deluxe'],
  delux: ['deluxe'],
  sup: ['superior'],
  jr: ['junior'],
  fam: ['family'],
  rm: ['room'],
  bdr: ['bedroom'],
  br: ['bedroom'],
  bedrooms: ['bedroom'],
  sv: ['sea', 'view'],
  gv: ['garden', 'view'],
  pv: ['pool', 'view'],
  twn: ['twin'],
  sgl: ['single'],
  sng: ['single'],
  trpl: ['triple'],
  tpl: ['triple'],
  trp: ['triple'],
  kingsize: ['king'],
  harbour: ['marina'],
  harbor: ['marina'],
  apartments: ['apartment'],
  // Stage 10, part 81: a children's themed room — the same two words whatever the supplier says.
  kids: ['children'],
  kid: ['children'],
  child: ['children'],
  childrens: ['children'],
  theme: ['themed'],
  thematic: ['themed'],
  one: ['1'],
  two: ['2'],
  three: ['3'],
  four: ['4'],
  // In Russian, as a manager may write: the page's rooms are in English.
  номер: ['room'],
  номера: ['room'],
  сюит: ['suite'],
  делюкс: ['deluxe'],
  стандарт: ['standard'],
  стандартный: ['standard'],
};
/**
 * The Russian words of the names of Booking.com, by their beginnings (stage 10, part 71), in the
 * order they are tried: the longer first where one begins another («суперлюкс» before «люкс»,
 * «город» before «гор»). An empty list — a word that tells nothing of the room.
 */
const RUSSIAN_STEMS: readonly (readonly [string, readonly string[]])[] = [
  ['суперлюкс', ['suite']],
  ['полулюкс', ['junior', 'suite']],
  ['джуниор', ['junior']],
  ['люкс', ['suite']],
  ['делюкс', ['deluxe']],
  ['улучшен', ['superior']],
  ['стандарт', ['standard']],
  ['семейн', ['family']],
  ['вилл', ['villa']],
  ['студи', ['studio']],
  ['апартамент', ['apartment']],
  ['бунгало', ['bungalow']],
  ['номер', ['room']],
  ['сюит', ['suite']],
  ['эконом', ['economy']],
  ['классическ', ['classic']],
  ['премиум', ['premium']],
  ['президент', ['presidential']],
  ['королевск', ['royal']],
  ['панорам', ['panoramic']],
  ['больш', ['large']],
  ['двухуровнев', ['duplex']],
  ['смежн', ['connecting']],
  // Stage 10, part 81: «Детский тематический номер» — the supplier's «Children Themed Room».
  ['детск', ['children']],
  ['тематическ', ['themed']],
  ['спальн', ['bedroom']],
  ['мор', ['sea']],
  ['океан', ['ocean']],
  ['сад', ['garden']],
  ['бассейн', ['pool']],
  ['город', ['city']],
  ['горизонт', ['horizon']],
  ['гор', ['mountain']],
  ['гаван', ['marina']],
  ['марин', ['marina']],
  ['озер', ['lake']],
  ['пляж', ['beach']],
  ['парковк', ['parking']],
  ['парк', ['park']],
  ['гольф', ['golf']],
  ['балкон', ['balcony']],
  ['террас', ['terrace']],
  ['лагун', ['lagoon']],
  ['частичн', ['partial']],
  ['боков', ['side']],
  ['вид', ['view']],
  // How many the room is for and the words of the beds are said otherwise (the phrases below).
  ['одноместн', ['single']],
  ['двухместн', []],
  ['трехместн', ['triple']],
  ['четырехместн', ['quadruple']],
  ['кроват', []],
  ['размер', []],
  ['собствен', []],
  ['отдельн', []],
  ['кромк', []],
  ['выход', []],
];
/**
 * Phrases of the names read before the words: the beds, the bedrooms, a studio, the golf. «С 1
 * кроватью или 2 отдельными кроватями» names both beds: none.
 */
const PHRASES: readonly (readonly [RegExp, string])[] = [
  [/номер[\s-]+студи\p{L}*/gu, ' studio '],
  [/(?:king|кинг)[\s-]*(?:size|сайз)/gu, ' king '],
  [/queen[\s-]*size/gu, ' queen '],
  [/(?:с\s+)?1\s+кроват\p{L}*\s+или\s+(?:с\s+)?2\s+отдельн\p{L}*\s+кроват\p{L}*/gu, ' '],
  [/(?:с\s+)?(?:2|двумя)\s+(?:отдельн|раздельн)\p{L}*\s+кроват\p{L}*/gu, ' twin '],
  [/(?:с\s+)?(?:1\s+|одн\p{L}*\s+)?двуспальн\p{L}*\s+кроват\p{L}*/gu, ' double '],
  [/(?:с\s+)?1\s+кроват\p{L}*/gu, ' double '],
  [/(?:с\s+)?(?:1|одн\p{L}*)\s+спальн\p{L}*/gu, ' 1 bedroom '],
  [/(?:с\s+)?(\d+)\s+спальн\p{L}*/gu, ' $1 bedroom '],
  [/пол\p{L}*\s+для\s+гольф\p{L}*|гольф[\s-]+пол\p{L}*/gu, ' golf '],
];
/** Small words that tell nothing about the room; the supplier's marks of how many it is for. */
const NOISE = new Set([
  'the',
  'a',
  'an',
  'with',
  'of',
  'and',
  'bed',
  'beds',
  'block',
  'private',
  'dbl',
  // «Children's»: the letter after the apostrophe (stage 10, part 81).
  's',
  'и',
  'с',
  'со',
  'на',
  'у',
  'к',
  'в',
  'во',
  'для',
  'или',
  'из',
  'рядом',
]);
/** The words of the kind of a room: two names of different kinds are different rooms. */
const KINDS = new Set(['room', 'suite', 'villa', 'bungalow', 'apartment', 'studio']);
/** The beds a name may say. */
const BED_WORDS = new Set(['king', 'queen', 'twin', 'double']);
/** The most longer words a name may have and still be read as the shorter one. */
const EXTRA_WORDS_MAX = 2;
/**
 * The words a longer name may add and still be the same room, besides its kind: the view, the bed
 * (stage 10, part 71: a page's «Deluxe King Room» is the supplier's «Deluxe Room» when it is the
 * only deluxe one).
 */
const EXTRA_WORDS = new Set([
  'view',
  'sea',
  'ocean',
  'city',
  'garden',
  'land',
  'side',
  'lake',
  'mountain',
  'park',
  'partial',
  'balcony',
  'terrace',
  'marina',
  'golf',
  'pool',
  ...BED_WORDS,
]);

const CYRILLIC = /\p{Script=Cyrillic}/u;

/** One word read: the supplier's short forms, the Russian words by their beginnings. */
function readWord(word: string): readonly string[] {
  const short = SHORT_FORMS[word];
  if (short !== undefined) return short;
  if (!CYRILLIC.test(word)) return [word];
  return RUSSIAN_STEMS.find(([stem]) => word.startsWith(stem))?.[1] ?? [word];
}

/** The words of a name, in lower case, with the short forms read and the noise left out. */
function wordsOf(name: string): string[] {
  const text = PHRASES.reduce(
    (line, [phrase, words]) => line.replace(phrase, words),
    name.normalize('NFKC').toLowerCase().replace(/ё/g, 'е'),
  );
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part !== '')
    .flatMap(readWord)
    .filter((part) => !NOISE.has(part));
}

const isSubset = (small: ReadonlySet<string>, big: ReadonlySet<string>): boolean =>
  [...small].every((word) => big.has(word));

/** The kind of a room by its words: the first word of a kind but «room» (a studio room is a studio). */
function kindOf(words: ReadonlySet<string>): string | undefined {
  const kinds = [...words].filter((word) => KINDS.has(word));
  return kinds.find((word) => word !== 'room') ?? kinds[0];
}

/** The words of a name but those of its kind. */
const coreOf = (words: ReadonlySet<string>): Set<string> =>
  new Set([...words].filter((word) => !KINDS.has(word)));

/** Two names of different kinds. */
function otherKind(wanted: ReadonlySet<string>, room: ReadonlySet<string>): boolean {
  const wantedKind = kindOf(wanted);
  const roomKind = kindOf(room);
  return wantedKind !== undefined && roomKind !== undefined && wantedKind !== roomKind;
}

/**
 * How well `wanted` fits a room's words: 0 — no; 1 — the same words, those of the kind aside; else
 * the higher the closer.
 */
function fit(wanted: ReadonlySet<string>, room: ReadonlySet<string>): number {
  if (otherKind(wanted, room)) return 0;
  const wantedCore = coreOf(wanted);
  const roomCore = coreOf(room);
  if (wantedCore.size === roomCore.size && isSubset(wantedCore, roomCore)) return 1;
  const [small, big] = wanted.size <= room.size ? [wanted, room] : [room, wanted];
  if (small.size === 0 || !isSubset(small, big)) return 0;
  const extras = [...big].filter((word) => !small.has(word));
  if (extras.length > EXTRA_WORDS_MAX) return 0;
  if (!extras.every((word) => KINDS.has(word) || EXTRA_WORDS.has(word))) return 0;
  return small.size / big.size;
}

/**
 * The room of `rooms` the name `wanted` is: the closest fit by words (fit); undefined when nothing
 * fits, when two rooms fit it equally, or when no room has the same words and the words of
 * `wanted` are inside those of two rooms or more (of its kind). Case, punctuation, the supplier's
 * short forms and the Russian words of the names do not matter. `nameOf` — the name of a room read
 * (bookingRoomMatchName for the types of rooms of Booking.com).
 */
export function matchRoom<T extends { name: string }>(
  rooms: readonly T[],
  wanted: string,
  nameOf: (room: T) => string = (room) => room.name,
): T | undefined {
  const words = new Set(wordsOf(wanted));
  if (words.size === 0) return undefined;
  const read = rooms.map((room) => ({ room, words: new Set(wordsOf(nameOf(room))) }));
  const fits = read
    .map((one) => ({ room: one.room, score: fit(words, one.words) }))
    .filter((one) => one.score > 0)
    .sort((one, other) => other.score - one.score);
  const best = fits[0];
  if (best === undefined || best.score === fits[1]?.score) return undefined;
  if (best.score < 1) {
    const core = coreOf(words);
    const wider = read.filter(
      (one) =>
        !otherKind(words, one.words) &&
        coreOf(one.words).size > core.size &&
        isSubset(core, coreOf(one.words)),
    );
    if (wider.length > 1) return undefined;
  }
  return best.room;
}

/**
 * The name of a type of room of Booking.com as the match reads it (stage 10, part 71): its name,
 * and the bed of Booking's type («Двухместный с 2 отдельными кроватями» — twin) when the name names
 * no bed and the type names one only.
 */
export function bookingRoomMatchName(room: { name: string; typeName: string | null }): string {
  if (wordsOf(room.name).some((word) => BED_WORDS.has(word)) || room.typeName === null) {
    return room.name;
  }
  const beds = new Set(wordsOf(room.typeName).filter((word) => BED_WORDS.has(word)));
  return beds.size === 1 ? `${room.name} ${[...beds][0]!}` : room.name;
}
