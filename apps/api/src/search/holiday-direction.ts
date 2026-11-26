import { type DateWindow, holdsOccasion, spansNewYear } from './search-plan.js';

/*
 * The holiday and the direction of the AI's search (stage 10, part 34a: the dialogue of 26.11 —
 * «Пхукет из Алматы на Новый год» was told «на Новый год туров не нашлось» though 57 of the 159
 * offers of the search held the 31st). Pure functions.
 */

/** A trip of a search as the candidates of a holiday read it: its rank, hotel, departure, nights. */
export interface TripRank {
  rank: number;
  hotel: string;
  checkIn: string;
  nights: number;
}

/**
 * The ranks of the `perHotel` cheapest trips of each hotel that hold the days `days` (holdsOccasion;
 * null — the New Year, spansNewYear), cheapest first: candidates of the AI's list beside the
 * `perHotel` cheapest of every hotel, which may all be before the holiday.
 */
export function heldRanks(
  trips: readonly TripRank[],
  days: DateWindow | null,
  perHotel: number,
): number[] {
  const taken = new Map<string, number>();
  const ranks: number[] = [];
  for (const trip of [...trips].sort((one, other) => one.rank - other.rank)) {
    const holds =
      days === null
        ? spansNewYear(trip.checkIn, trip.nights)
        : holdsOccasion(trip.checkIn, trip.nights, days);
    const count = taken.get(trip.hotel) ?? 0;
    if (!holds || count >= perHotel) continue;
    taken.set(trip.hotel, count + 1);
    ranks.push(trip.rank);
  }
  return ranks;
}
