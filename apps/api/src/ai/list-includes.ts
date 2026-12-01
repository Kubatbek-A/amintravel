import type { PackageItem } from '@amin/contracts';
import { isDinner } from '../search/offer-charges.js';

/** A flight inside the country of the package (Kompas: «Внутренний перелёт»; stage 10, part 41). */
const INNER_FLIGHT = /внутренн\S*\s+перел|domestic\s+flight/iu;

/*
 * What a tour includes, as the list of the customer says it (stage 10, part 32a: the owner,
 * 2026-11-25 — «отправлять только корректные данные»): the words of the kinds of the lines of the
 * supplier's package of the offer (`SearchTour_PACKET`), never a text of the settings. The tour
 * code and the other lines of the supplier's service are not told. Stage 10, part 39 (the agency's
 * manager, 30.11 — «это тоже уберите … Вы же и так пишете что входит в стоимость», with the sample
 * of the managers): what every variant includes is a block of points in the head of the list.
 */

/** The transfer of the package in words: its kind by the supplier's words. */
function transferWords(names: readonly string[]): string {
  if (names.some((name) => /group|групп/iu.test(name))) return 'групповой трансфер';
  if (names.some((name) => /\bind|индивид|private/iu.test(name))) return 'индивидуальный трансфер';
  return 'трансфер';
}

/**
 * What a tour includes, in the order a customer reads it: «перелёт», the transfer of its kind,
 * «страховка», «экскурсия», «проживание»; null — the supplier said nothing of it, or only its tour
 * code and service lines.
 */
export function includesWords(
  items: readonly Pick<PackageItem, 'kind' | 'name'>[] | null | undefined,
): string[] | null {
  if (items === null || items === undefined) return null;
  const of = (kind: PackageItem['kind']) =>
    items.filter((item) => item.kind === kind).map((item) => item.name);
  const words: string[] = [];
  if (of('flight').length > 0) words.push('перелёт');
  const transfers = of('transfer');
  if (transfers.length > 0) words.push(transferWords(transfers));
  if (of('insurance').length > 0) words.push('страховка');
  if (of('excursion').length > 0) words.push('экскурсия');
  if (of('hotel').length > 0) words.push('проживание');
  // The services of the package in its price (stage 10, part 41 — the task of 30.11, point 5: the
  // New Year dinner of Crystal Bay was not told): the dinner and a flight inside the country.
  const services = of('service');
  if (services.some(isDinner)) words.push('новогодний ужин');
  if (services.some((name) => INNER_FLIGHT.test(name))) words.push('внутренний перелёт');
  return words.length === 0 ? null : words;
}

/** «✅ входит: перелёт, проживание»: the line under a variant. */
export const includesLine = (words: readonly string[]): string => `✅ входит: ${words.join(', ')}`;

/**
 * The head of the block of what every variant includes (stage 10, part 39): «В стоимость входит:»,
 * then a point a line (includedPoints), the meal, the nights, the party and the prices after it.
 */
export const INCLUDED_HEAD = 'В стоимость входит:';

/**
 * The marks and the order of the points of the block by the word of includesWords — the flight,
 * the stay, the transfer, the insurance, the excursion, as the managers' sample has them; a word not
 * here (a service of the package a later part adds to includesWords) comes after them, «➕».
 */
const POINTS: readonly { of: (word: string) => boolean; mark: string }[] = [
  { of: (word) => word === 'перелёт', mark: '✈️' },
  { of: (word) => word === 'проживание', mark: '🏨' },
  { of: (word) => word.endsWith('трансфер'), mark: '🚗' },
  { of: (word) => word === 'страховка', mark: '➕' },
  { of: (word) => word === 'экскурсия', mark: '🗺️' },
];
const OTHER_MARK = '➕';

/**
 * What the block says beside the words (stage 10, part 47): `kind` — the kind of the flight of
 * every variant after the airline («чартер»); `excursion` — the point of the excursion of every
 * variant with its name («экскурсия: Discovery Tour Phuket (5 ч)»).
 */
export interface IncludedMore {
  kind?: string;
  excursion?: string;
}

/**
 * The points of the block (stage 10, part 39): `words` of includesWords in the order of POINTS,
 * each «mark words» in the words of the list (`say`); the flight with `flight` — the airline and the
 * class of every variant, '' when not known — and the kind of the flight (stage 10, part 47:
 * «авиаперелёт Air Astana, чартер»); no flight among them and the airline or the kind known — its
 * line first, as the head had it. The excursion — by its name when every variant has the same.
 */
export function includedPoints(
  words: readonly string[],
  flight: string,
  say: (word: string) => string,
  more: IncludedMore = {},
): string[] {
  const rank = (word: string) => {
    const at = POINTS.findIndex((point) => point.of(word));
    return at === -1 ? POINTS.length : at;
  };
  const kind = more.kind === undefined ? [] : [more.kind];
  const points = [...words]
    .sort((a, b) => rank(a) - rank(b))
    .map((word) => {
      const mark = POINTS[rank(word)]?.mark ?? OTHER_MARK;
      if (word === 'перелёт') {
        return `${mark} ${[`${say(word)}${flight === '' ? '' : ` ${flight}`}`, ...kind].join(', ')}`;
      }
      if (word === 'экскурсия' && more.excursion !== undefined) return `${mark} ${more.excursion}`;
      return `${mark} ${say(word)}`;
    });
  const line = [flight, ...kind].filter((part) => part !== '').join(', ');
  return words.includes('перелёт') || line === '' ? points : [`✈️ ${line}`, ...points];
}

/**
 * The words every one of `ids` has, the same; undefined — no ids, one has none, or they differ: then
 * each variant with words has a line of its own.
 */
export function commonIncludes(
  ids: readonly string[],
  includes: Readonly<Record<string, readonly string[]>> | undefined,
): readonly string[] | undefined {
  const all = ids.map((id) => includes?.[id]);
  const first = all[0];
  if (first === undefined) return undefined;
  const key = first.join('|');
  return all.every((one) => one !== undefined && one.join('|') === key) ? first : undefined;
}
