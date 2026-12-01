import { MEAL_CLASSES, type MealClass, mealClassOf } from '@amin/contracts';
import { readOfferRaw } from './offer-details.js';

/*
 * The offers without a meal (stage 10, part 42 — the owner of 01.12.2026: «room only никогда не
 * добавляем в подборку. только когда клиент просит»): an offer whose meal group of the supplier,
 * else its meal, is of the class `room_only` (mealClassOf: RO, ROOM ONLY, OB, «без питания»). The
 * AI's searches leave them out unless the customer asked for them; a search of nothing but them
 * keeps them, and the tools tell the customer so before any list. Pure functions.
 */

/** What is read of an offer: its meal and its `raw` (the meal group of the supplier). */
export interface MealOf {
  meal: string;
  raw: unknown;
}

/** An offer without a meal. */
export function isRoomOnly(offer: MealOf): boolean {
  return mealClassOf(readOfferRaw(offer.raw).mealGroup, offer.meal) === 'room_only';
}

/** The customer asked for no meal: one of the meals named is of the class `room_only` («RO»). */
export function asksRoomOnly(meals: readonly string[] | undefined): boolean {
  return (meals ?? []).some((meal) => mealClassOf(meal) === 'room_only');
}

/**
 * `offers` without those of no meal (`dropped` — how many went); none of them with a meal — every
 * one kept, `only` true.
 */
export function dropRoomOnly<T extends MealOf>(
  offers: readonly T[],
): { kept: T[]; dropped: number; only: boolean } {
  const kept = offers.filter((offer) => !isRoomOnly(offer));
  if (kept.length === 0 && offers.length > 0) return { kept: [...offers], dropped: 0, only: true };
  return { kept, dropped: offers.length - kept.length, only: false };
}

/** Every one of `offers` is without a meal (none — false): the tools tell `only_room_only`. */
export const onlyRoomOnly = (offers: readonly MealOf[]): boolean =>
  offers.length > 0 && offers.every(isRoomOnly);

/** The classes of meal of `from` and above (stage 10, part 45: «BB и лучше» — BB, HB, FB, AI, UAI). */
export function mealClassesFrom(from: MealClass): MealClass[] {
  return MEAL_CLASSES.slice(MEAL_CLASSES.indexOf(from));
}

/**
 * Whether an offer is of the meal of `from` and above (stage 10, part 45): by the meal group of its
 * supplier, else its meal (as isRoomOnly); a meal of no class («по программе») is kept — nothing
 * says it is below.
 */
export function fitsMealFrom(offer: MealOf, from: MealClass): boolean {
  const kind = mealClassOf(readOfferRaw(offer.raw).mealGroup, offer.meal);
  return kind === null || MEAL_CLASSES.indexOf(kind) >= MEAL_CLASSES.indexOf(from);
}
