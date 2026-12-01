import type { PackageItem } from '@amin/contracts';
import { plain } from './ai-format.js';

/*
 * The excursions of a package by their names (stage 10, part 47 — the owner, 01.12.2026: «почему
 * про экскурсию бот ничего не сказал?», «если спросят детали про экскурсии - надо раскрывать чуть
 * больше инфо»). The supplier gives a name only (`SearchTour_PACKET`: no description; the link of
 * a line, `url`, is empty in every sample of an excursion), so the name is what is told — without
 * the supplier's service words. The live names of Kompas: «Экскурсии: TH: Group Exc Discovery
 * Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free,
 * 5 ч)», «Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)»; Crystal Bay's samples have
 * none. Pure functions.
 */

/** An excursion of a package as its name tells it. */
export interface Excursion {
  /** «Discovery Tour Phuket». */
  name: string;
  /** What it is made of by its name: «Храм Ват Чалонг, змеиная ферма, …»; null — not said. */
  program: string | null;
  /** How many hours, «5»; null — not said. */
  hours: string | null;
  /** The supplier marks it «paid»: it is not in the price (only set when so). */
  paid?: true;
  /** The supplier stopped its sale. */
  stopped: boolean;
}

/** The kind before the name: «Экскурсии: », «Excursion: ». */
const KIND = /^\s*(?:экскурси\p{L}*|excursions?)\s*:\s*/iu;
/** The codes of the countries before the name: «TH: », «AE: ». */
const COUNTRY = /^(?:[A-Za-z]{2}\s*:\s*)+/u;
/** The supplier's words of the kind of a service before the name: «TK Group Exc», «SIC», «Ind». */
const SERVICE_WORDS = /^(?:(?:TK|SIC|Group|Grp|Exc|Excursion|Ind)\b\.?\s*)+/iu;
/** The last brackets of the name. */
const TAIL = /\s*\(([^()]*)\)\s*$/u;
/** Brackets of the supplier's marks: «(free, 5 ч)», «(paid, 3.5 h)», «(6 часов)». */
const MARKS =
  /(?:^|[\s,])(?:free|paid|бесплатн\p{L}*|платн\p{L}*)(?!\p{L})|\d\s*(?:ч|час\p{L}*|h|hours?)(?!\p{L})/iu;
/** The mark «paid» in the brackets. */
const PAID = /(?:^|[\s,])(?:paid|платн\p{L}*)(?!\p{L})/iu;
/** The colon before what it is made of: not the one of a time of day, «10:00». */
const PROGRAM_COLON = /(?<!\d):|:(?!\d)/u;
/** The hours in the marks. */
const HOURS = /(\d+(?:[.,]\d+)?)\s*(?:ч|час\p{L}*|h|hours?)(?!\p{L})/iu;

/**
 * An excursion by the name of its line of the package: without the kind, the codes of the
 * countries, the service words and the brackets of the marks (their hours kept); what follows the
 * first colon is what it is made of, «+» between its parts; null — nothing but service words.
 */
export function excursionOf(name: string, stopped = false): Excursion | null {
  let text = plain(name, 300).replace(KIND, '').replace(COUNTRY, '');
  let hours: string | null = null;
  let paid = false;
  const tail = TAIL.exec(text);
  if (tail !== null && MARKS.test(tail[1]!)) {
    hours = HOURS.exec(tail[1]!)?.[1]?.replace(',', '.') ?? null;
    paid = PAID.test(tail[1]!);
    text = text.slice(0, tail.index);
  }
  text = text.replace(SERVICE_WORDS, '').trim();
  const colon = text.search(PROGRAM_COLON);
  const title = (colon === -1 ? text : text.slice(0, colon)).trim();
  const parts = (colon === -1 ? '' : text.slice(colon + 1))
    .split('+')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const program = parts.length === 0 ? null : plain(parts.join(', '), 200);
  if (title === '') {
    return program === null
      ? null
      : {
          name: plain(program, 80),
          program: null,
          hours,
          ...(paid ? { paid: true as const } : {}),
          stopped,
        };
  }
  return {
    name: plain(title, 80),
    program,
    hours,
    ...(paid ? { paid: true as const } : {}),
    stopped,
  };
}

/** The excursions of a package (`PackageItem` of the kind `excursion`); none read — none. */
export function excursionsOf(
  items: readonly Pick<PackageItem, 'kind' | 'name' | 'stopped'>[] | null | undefined,
): Excursion[] {
  return (items ?? [])
    .filter((item) => item.kind === 'excursion')
    .map((item) => excursionOf(item.name, item.stopped))
    .filter((excursion) => excursion !== null);
}

/** An excursion as the model reads it: in the package, so in the price. */
export interface ExcursionForAi {
  name: string;
  program: string | null;
  /** «5 ч»; null — not said. */
  duration: string | null;
  /** In the package, so in the price; not set of an excursion the supplier marks «paid». */
  in_price?: true;
  /** The supplier marks it «paid»: not in the price. */
  paid?: true;
  /** The supplier stopped its sale: the manager tells. */
  stopped?: true;
}

/** The excursions for the model (`excursions` of a variant). */
export function excursionsForAi(excursions: readonly Excursion[]): ExcursionForAi[] {
  return excursions.map((excursion) => ({
    name: excursion.name,
    program: excursion.program,
    duration: excursion.hours === null ? null : `${excursion.hours} ч`,
    ...(excursion.paid === true ? { paid: true as const } : { in_price: true as const }),
    ...(excursion.stopped ? { stopped: true as const } : {}),
  }));
}

/** The short title of the list: «Discovery Tour Phuket (5 ч)», the hours in `hoursWord`. */
export function excursionTitle(excursion: Excursion, hoursWord = 'ч'): string {
  return excursion.hours === null
    ? excursion.name
    : `${excursion.name} (${excursion.hours} ${hoursWord})`;
}
