import { namesPlace } from '../search/ai-scope.js';
import { plain } from './ai-format.js';

/*
 * The resorts the customer named that a list has none of (stage 10, part 39; the dialogue of 30.11:
 * «Анталия и Белек» — every place was a hotel of the agency in Belek, Antalya only the cheapest
 * beside the list, and the customer was told of Belek alone).
 */

/** The longest name of a resort the model is told. */
const RESORT_NAME_MAX = 60;

/**
 * The resorts of `named` (two and more) no offer of the list is in, when every offer is of one of
 * the others (namesPlace: any spelling, Russian or Latin); none — fewer named, every one listed, or
 * an offer of a resort none of them names: it may be a part of one («Лара» of Antalya).
 */
export function resortsMissing(
  named: readonly string[],
  offers: readonly { resort: string }[],
): string[] {
  if (named.length < 2 || offers.length === 0) return [];
  const listed = offers.map((offer) => named.filter((name) => namesPlace(name, [offer.resort])));
  if (listed.some((names) => names.length === 0)) return [];
  const found = new Set(listed.flat());
  return named.filter((name) => !found.has(name)).map((name) => plain(name, RESORT_NAME_MAX));
}
