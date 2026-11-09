/*
 * Which room of the page of a hotel a name of a room is (stage 6, part 5l; the owner: «когда просят
 * фотографии номера надо именно номера отправлять»): the supplier's words of an offer («DELUXE SEA
 * VIEW», «DLX RM») and the page's («Deluxe Sea View Room») differ; a wrong room's photos are worse
 * than none, so a name fits only when it is the same words, or one name inside the other — and no
 * two rooms fit it equally.
 */

/** The supplier's short forms of the words of rooms. */
const SHORT_FORMS: Readonly<Record<string, readonly string[]>> = {
  std: ['standard'],
  stand: ['standard'],
  dlx: ['deluxe'],
  sup: ['superior'],
  jr: ['junior'],
  fam: ['family'],
  rm: ['room'],
  bdr: ['bedroom'],
  br: ['bedroom'],
  sv: ['sea', 'view'],
  gv: ['garden', 'view'],
  pv: ['pool', 'view'],
  // In Russian, as a manager may write: the page's rooms are in English.
  номер: ['room'],
  номера: ['room'],
  сюит: ['suite'],
  делюкс: ['deluxe'],
  стандарт: ['standard'],
  стандартный: ['standard'],
};
/** Small words that tell nothing about the room. */
const NOISE = new Set(['the', 'a', 'an', 'with', 'of', 'and', 'и', 'с', 'со', 'на', 'вид']);
/** The words of the kind of a room: two names of different kinds are different rooms. */
const KINDS = new Set(['room', 'suite', 'villa', 'bungalow', 'apartment', 'studio']);
/** The most longer words a name may have and still be read as the shorter one. */
const EXTRA_WORDS_MAX = 2;
/** The words a longer name may add and still be the same room, besides its kind: the view. */
const VIEW_WORDS = new Set([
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
]);

/** The words of a name, in lower case, with the short forms read and the noise left out. */
function wordsOf(name: string): string[] {
  const parts = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part !== '');
  return parts.flatMap((part) => SHORT_FORMS[part] ?? [part]).filter((part) => !NOISE.has(part));
}

const isSubset = (small: ReadonlySet<string>, big: ReadonlySet<string>): boolean =>
  [...small].every((word) => big.has(word));

/** How well `wanted` fits a room's words: 0 — no; else the higher the closer (1 — the same words). */
function fit(wanted: ReadonlySet<string>, room: ReadonlySet<string>): number {
  const kind = (words: ReadonlySet<string>) => [...words].find((word) => KINDS.has(word));
  const wantedKind = kind(wanted);
  const roomKind = kind(room);
  if (wantedKind !== undefined && roomKind !== undefined && wantedKind !== roomKind) return 0;
  const [small, big] = wanted.size <= room.size ? [wanted, room] : [room, wanted];
  if (small.size === 0 || !isSubset(small, big)) return 0;
  const extras = [...big].filter((word) => !small.has(word));
  if (extras.length > EXTRA_WORDS_MAX) return 0;
  if (!extras.every((word) => KINDS.has(word) || VIEW_WORDS.has(word))) return 0;
  return small.size / big.size;
}

/**
 * The room of `rooms` the name `wanted` is: the closest fit by words (fit); undefined when nothing
 * fits or two rooms fit it equally. Case, punctuation and the supplier's short forms do not matter.
 */
export function matchRoom<T extends { name: string }>(
  rooms: readonly T[],
  wanted: string,
): T | undefined {
  const words = new Set(wordsOf(wanted));
  if (words.size === 0) return undefined;
  const fits = rooms
    .map((room) => ({ room, score: fit(words, new Set(wordsOf(room.name))) }))
    .filter((one) => one.score > 0)
    .sort((one, other) => other.score - one.score);
  const best = fits[0];
  if (best === undefined || best.score === fits[1]?.score) return undefined;
  return best.room;
}
