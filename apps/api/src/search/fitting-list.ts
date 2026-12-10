import type { PartyFit } from '@amin/contracts';
import { readOfferRaw } from './offer-details.js';
import { partyPlaces, type VariantParty } from './suitable-variant.js';

/*
 * The candidates of the AI's list a party may be offered (stage 10, part 92 — the owner,
 * 2026-12-10: «зачем вообще показывать номера без доп кроватей или те которые не подходят кол-ву
 * гостей … говорить клиенту только подходящие варианты»): an offer that does not hold the party
 * (partyPlaces) is never a candidate; one the supplier says too little of is — only while the
 * hotels whose offers hold the party are fewer than the list has places (the tools mark it «размещение
 * детей уточнит менеджер»). A hotel without an offer of either kind is not listed.
 */

/** A candidate as the pool reads it: its hotel, its offer, and what a study told of the fit. */
export interface FittingCandidate {
  hotel: string;
  stored: { room: string; raw: unknown };
  /** Whether the variant studied holds the party (#studied); none — read of its placement. */
  fit?: PartyFit;
}

/** The candidates kept, the hotels kept though not known to hold the party, the hotels looked at. */
export interface FittingPool<T> {
  pool: T[];
  unknown: string[];
  hotels: number;
}

/** Whether a candidate holds the party: as its study told, else as its placement says. */
export function candidateFit(one: FittingCandidate, party: VariantParty): PartyFit {
  return (
    one.fit ??
    partyPlaces(
      { placement: readOfferRaw(one.stored.raw).placement ?? null, room: one.stored.room },
      party,
    ).fit
  );
}

/**
 * The candidates of `pool` the party may be offered, in their order: those that hold it; those not
 * known to as well while fewer than `limit` hotels hold it.
 */
export function fittingPool<T extends FittingCandidate>(
  pool: readonly T[],
  party: VariantParty,
  limit: number,
): FittingPool<T> {
  const fits = pool.map((one) => candidateFit(one, party));
  const fitting = new Set(pool.filter((_, at) => fits[at] === 'fits').map((one) => one.hotel));
  const unknown =
    fitting.size >= limit
      ? new Set<string>()
      : new Set(
          pool
            .filter((one, at) => fits[at] === 'unknown' && !fitting.has(one.hotel))
            .map((one) => one.hotel),
        );
  return {
    pool: pool.filter(
      (one, at) => fits[at] === 'fits' || (fits[at] === 'unknown' && unknown.has(one.hotel)),
    ),
    unknown: [...unknown],
    hotels: new Set(pool.map((one) => one.hotel)).size,
  };
}

/**
 * The variants of one hotel a party may be offered (stage 10, part 92: `get_hotel_variants` — the
 * dialogue of 2026-12-10, «А есть с доп кроватью?» answered with four rooms `No EXB`): those that
 * hold it, cheapest first, those not known to only while they are fewer than `count`; at most
 * `count`; `notFitting` — how many do not hold it.
 */
export function fittingVariants<T extends FittingCandidate['stored']>(
  rows: readonly T[],
  party: VariantParty,
  count: number,
): { offers: T[]; notFitting: number } {
  const fits = rows.map((one) => candidateFit({ hotel: '', stored: one }, party));
  let room = Math.max(0, count - fits.filter((fit) => fit === 'fits').length);
  const kept = rows.filter((_, at) => {
    if (fits[at] === 'fits') return true;
    if (fits[at] !== 'unknown' || room === 0) return false;
    room -= 1;
    return true;
  });
  return {
    offers: kept.slice(0, count),
    notFitting: fits.filter((fit) => fit === 'not').length,
  };
}
