import type { OfferFlights } from '../search/offer-contents.js';
import { plain, supplierCase } from './ai-format.js';

/*
 * The airlines of the tours (stage 10, part 24: the agency's task 8 of 23.11 — the tour «AE: Шарджа
 * из Бишкека (Air Arabia)» names its airline in brackets without a tag, and the list had none). A
 * name in such brackets is an airline only when it is a known one: of KNOWN_AIRLINES, or the
 * beginning of a name the flights of a supplier gave in this process (rememberAirlines) — a resort
 * or a note in brackets («(Кемер)», «(раннее заселение)») is not one. The airline of a flight is
 * named as the customer reads it: the known name it begins with («AIR ARABIA PJSC SHARJAH» — Air
 * Arabia). The names remembered live in the memory of the process: after a restart KNOWN_AIRLINES
 * holds alone.
 */

/** The airlines the tours of the agency fly, as the customer reads them. */
export const KNOWN_AIRLINES: readonly string[] = [
  'Air Arabia',
  'Air Arabia Abu Dhabi',
  'Flydubai',
  'Emirates',
  'Etihad Airways',
  'Qatar Airways',
  'Saudia',
  'Flynas',
  'Gulf Air',
  'Oman Air',
  'SalamAir',
  'Jazeera Airways',
  'Kuwait Airways',
  'Air Astana',
  'FlyArystan',
  'SCAT',
  // Stage 10, part 34c: the flights VSV of the tours «BLOCK: Scat» (the dialogue of 26.11).
  'Sunday Airlines',
  'Qazaq Air',
  'Air Manas',
  'Avia Traffic Company',
  'Aero Nomad',
  'TezJet',
  'Asman Airlines',
  'Uzbekistan Airways',
  'Somon Air',
  'Belavia',
  'Turkish Airlines',
  'Pegasus Airlines',
  'AJet',
  'SunExpress',
  'Corendon Airlines',
  'Southwind Airlines',
  'Aeroflot',
  'Rossiya',
  'S7 Airlines',
  'Ural Airlines',
  'Pobeda',
  'Red Wings',
  'Nordwind',
  'Azur Air',
  'Royal Flight',
  'Yamal',
  'iFly',
  'China Southern Airlines',
  'China Eastern Airlines',
  'Air China',
  'Hainan Airlines',
  'Sichuan Airlines',
  'Xiamen Airlines',
  'Shenzhen Airlines',
  'Vietnam Airlines',
  'VietJet Air',
  'Bamboo Airways',
  'Thai Airways',
  'Thai AirAsia',
  'AirAsia',
  'Thai Lion Air',
  'Bangkok Airways',
  'SriLankan Airlines',
  'IndiGo',
  'Air India',
  'Egyptair',
  'Air Cairo',
  'Nesma Airlines',
  'Wizz Air',
  'Korean Air',
  'Malaysia Airlines',
  'Singapore Airlines',
];

/**
 * The short names of KNOWN_AIRLINES (shortOf) that are places — «(Hainan)», «(Bangkok)» in the
 * brackets of a tour are a resort or a region, not Hainan Airlines or Bangkok Airways.
 */
const PLACE_WORDS: ReadonlySet<string> = new Set([
  'hainan',
  'sichuan',
  'xiamen',
  'shenzhen',
  'vietnam',
  'thai',
  'bangkok',
  'malaysia',
  'singapore',
  'kuwait',
  'qatar',
  'uzbekistan',
  'ural',
  'asman',
]);

/** The names of the flights remembered at most; the oldest is forgotten first. */
const REMEMBERED_MAX = 300;
/** A name of brackets shorter than this (its letters) is not compared with those remembered. */
const REMEMBERED_MIN_LETTERS = 4;
/** The words of the names of the airlines of the flights read (wordsOf). */
const remembered = new Set<string>();

/** «AIR ARABIA PJSC, Sharjah» → «air arabia pjsc sharjah». */
const wordsOf = (name: string): string =>
  (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
/** The words without the spaces: «Fly Arystan» is FlyArystan. */
const squashed = (words: string): string => words.replace(/ /gu, '');
/** A known name without «Airlines» or «Airways» at its end: «Pegasus» is Pegasus Airlines. */
const shortOf = (words: string): string => words.replace(/ (?:airlines|airways)$/u, '');
/** A name of brackets as the customer reads it: a short name of capitals is its own («SCAT»). */
const ownName = (name: string): string => (/^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name));

/**
 * The airline a name of brackets of a tour is (stage 10, part 24): the known one it names, else
 * itself when it begins a name the flights gave; undefined — not an airline.
 */
export function knownAirline(said: string): string | undefined {
  const name = plain(said, 60);
  const words = wordsOf(name);
  if (words === '') return undefined;
  const known = KNOWN_AIRLINES.find((one) => {
    const own = wordsOf(one);
    const short = shortOf(own);
    const keys = short === own || PLACE_WORDS.has(short) ? [own] : [own, short];
    return keys.some((key) => squashed(key) === squashed(words));
  });
  if (known !== undefined) return known;
  if (squashed(words).length < REMEMBERED_MIN_LETTERS) return undefined;
  for (const one of remembered) {
    // One word only by the whole name: «(Almaty)» is not ALMATY AVIA.
    if (one === words || (words.includes(' ') && one.startsWith(`${words} `))) {
      return ownName(name);
    }
  }
  return undefined;
}

/**
 * The codes of the airlines (IATA) a supplier writes in place of a name (stage 10, part 93: «FZ»
 * beside «FlyDubai» and «flydubai» in one dialogue), as KNOWN_AIRLINES names them.
 */
export const AIRLINE_CODES: Readonly<Record<string, string>> = {
  FZ: 'Flydubai',
  G9: 'Air Arabia',
  '3L': 'Air Arabia Abu Dhabi',
  EK: 'Emirates',
  EY: 'Etihad Airways',
  QR: 'Qatar Airways',
  SV: 'Saudia',
  XY: 'Flynas',
  GF: 'Gulf Air',
  WY: 'Oman Air',
  OV: 'SalamAir',
  J9: 'Jazeera Airways',
  KC: 'Air Astana',
  FS: 'FlyArystan',
  DV: 'SCAT',
  QH: 'Air Manas',
  HY: 'Uzbekistan Airways',
  SZ: 'Somon Air',
  TK: 'Turkish Airlines',
  PC: 'Pegasus Airlines',
  VF: 'AJet',
  XQ: 'SunExpress',
  SU: 'Aeroflot',
  S7: 'S7 Airlines',
  U6: 'Ural Airlines',
  CZ: 'China Southern Airlines',
  MU: 'China Eastern Airlines',
  CA: 'Air China',
  HU: 'Hainan Airlines',
  VN: 'Vietnam Airlines',
  VJ: 'VietJet Air',
  TG: 'Thai Airways',
  FD: 'Thai AirAsia',
  UL: 'SriLankan Airlines',
  MS: 'Egyptair',
};

/**
 * One spelling of an airline in a dialogue (stage 10, part 93 — the owner's dialogue of 2026-12-10:
 * «FlyDubai», «flydubai» and «FZ» of one airline): its code (AIRLINE_CODES), else the known name
 * it is (knownAirline: «FLYDUBAI», «Fly Dubai»), else as written.
 */
export function canonicalAirline(name: string): string {
  const said = plain(name, 60).trim();
  return AIRLINE_CODES[said.toUpperCase()] ?? knownAirline(said) ?? said;
}

/**
 * The airline of a flight as the customer reads it: the longest known name it begins with
 * («AIR ARABIA PJSC SHARJAH» — Air Arabia), its code (AIRLINE_CODES), else its own in normal case;
 * undefined — none.
 */
export function flightAirline(name: string | null | undefined): string | undefined {
  const said = plain(name ?? '', 60);
  const words = wordsOf(said);
  if (words === '') return undefined;
  let best: string | undefined;
  for (const one of KNOWN_AIRLINES) {
    const own = wordsOf(one);
    const begins = words === own || words.startsWith(`${own} `);
    if (begins && (best === undefined || one.length > best.length)) best = one;
  }
  return best ?? AIRLINE_CODES[said.toUpperCase()] ?? supplierCase(said);
}

/**
 * The one airline of the flights there of a tour (stage 10, part 24): of its flights, else of the
 * flights of the day it flies one of; undefined — none, a flight of no airline, or two airlines.
 */
export function flightsAirline(
  flights: Pick<OfferFlights, 'there' | 'thereOptions'>,
): string | undefined {
  const names = (flights.there ?? flights.thereOptions ?? []).map((leg) =>
    flightAirline(leg.airline),
  );
  if (names.length === 0 || names.some((one) => one === undefined)) return undefined;
  return new Set(names).size === 1 ? names[0] : undefined;
}

/** The fewest letters of a name of an airline the model names that the code checks (stage 10, part 32a). */
const NAMED_MIN_LETTERS = 3;

/**
 * The airline the model named for a variant (stage 10, part 32a: `choose_offers.airlines`) when
 * the name of its tour or its flights (`texts`) name it: its letters and digits, without the case
 * and the spaces, within those of one of `texts` («AirAstana» of «(Soft Block: AirAstana)»); the
 * known name it is (KNOWN_AIRLINES or a name of the flights remembered); undefined — named nowhere,
 * or not a known airline: «Charter», «Phuket», «business class» never.
 */
export function airlineNamedIn(
  airline: string,
  texts: readonly (string | null | undefined)[],
): string | undefined {
  const name = plain(airline, 60);
  const own = squashed(wordsOf(name));
  if (own.length < NAMED_MIN_LETTERS) return undefined;
  const named = texts.some(
    (text) =>
      text !== null && text !== undefined && squashed(wordsOf(plain(text, 300))).includes(own),
  );
  return named ? knownAirline(name) : undefined;
}

/** Remembers the names of the airlines of the flights read (knownAirline compares with them). */
export function rememberAirlines(
  flights: Pick<OfferFlights, 'there' | 'back' | 'thereOptions' | 'backOptions'>,
): void {
  const legs = [
    ...(flights.there ?? []),
    ...(flights.back ?? []),
    ...(flights.thereOptions ?? []),
    ...(flights.backOptions ?? []),
  ];
  for (const leg of legs) {
    const words = wordsOf(plain(leg.airline ?? '', 60));
    if (words === '' || remembered.has(words)) continue;
    const oldest = remembered.values().next();
    if (remembered.size >= REMEMBERED_MAX && oldest.done !== true) remembered.delete(oldest.value);
    remembered.add(words);
  }
}

/** Forgets the names remembered (the tests). */
export function forgetAirlines(): void {
  remembered.clear();
}
