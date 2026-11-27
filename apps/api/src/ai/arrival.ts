import type { FlightLeg } from '@amin/contracts';
import { namesAgree } from '../search/ai-scope.js';
import { plain } from './ai-format.js';
import type { ListLanguage } from './list-words.js';

/*
 * The city a tour lands in when it is not the city of its hotel (stage 10, part 17: the agency's
 * task 8 of 19.11 — a hotel of Abu Dhabi listed under «Абу-Даби из Бишкека» on a tour to Sharjah).
 * The line is written only between two different cities of OWN_AIRPORT_CITIES — each a direction
 * a customer chooses as a city, with an airport of its own: who chose one and lands in another
 * does not expect it. A resort reached by the airport of a city nearby — Kemer, Belek, Side,
 * Alanya by Antalya, Khao Lak by Phuket, Nha Trang by Cam Ranh — is the ordinary case: none of
 * them is in the list, and nothing is written. The city of the arrival is the one of the flights
 * of the tour (the last flight there: the code of its airport, else its town), else the one of
 * the name of the supplier's tour («AE: Шарджа из Бишкека (Air Arabia)»); not known — nothing.
 * A false line is worse than none. Pure functions.
 */

/** A city of an airport of its own a customer chooses as a direction. */
export interface AirportCity {
  /** Its names, in Russian and in Latin, as namesAgree compares them. */
  names: readonly string[];
  /** The codes of its airports. */
  codes: readonly string[];
  /** After «прилёт»: «в Шарджу». */
  to: string;
}

/** The cities of the line (stage 10, part 17): the emirates of an airport of their own. */
export const OWN_AIRPORT_CITIES: readonly AirportCity[] = [
  { names: ['Дубай', 'Dubai'], codes: ['DXB', 'DWC'], to: 'в Дубай' },
  { names: ['Абу-Даби', 'Abu Dhabi'], codes: ['AUH'], to: 'в Абу-Даби' },
  { names: ['Шарджа', 'Sharjah'], codes: ['SHJ'], to: 'в Шарджу' },
  {
    names: ['Рас-эль-Хайма', 'Рас-аль-Хайма', 'Ras Al Khaimah'],
    codes: ['RKT'],
    to: 'в Рас-эль-Хайму',
  },
  { names: ['Фуджейра', 'Фуджайра', 'Fujairah'], codes: ['FJR'], to: 'в Фуджейру' },
];

/** The city of the list a name is of; undefined — none. */
function cityNamed(name: string | null | undefined): AirportCity | undefined {
  const said = plain(name ?? '', 80);
  if (said === '') return undefined;
  return OWN_AIRPORT_CITIES.find((city) => city.names.some((one) => namesAgree(one, said)));
}

/** «AE: Шарджа из Бишкека (Air Arabia)», «Санья из Алматы (BLOCK: Air Astana)»: the city. */
const TOUR_CITY = /^(?:[A-Z]{2,3}\s*:\s*)?([^():]+?)\s+из\s+\S/u;

/** The city a tour of SAMO is named by (`offers.raw.tour`); undefined — not of that form. */
export function tourCity(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  return TOUR_CITY.exec(plain(tour, 200))?.[1]?.trim();
}

/**
 * The city of the list the tour lands in: by its flights there (the last one: its code, else its
 * town), else by the name of the tour; undefined — not known, or a city out of the list.
 */
export function arrivalCity(
  there: readonly FlightLeg[] | null | undefined,
  tour: string | null | undefined,
): AirportCity | undefined {
  const last = there?.at(-1);
  if (last !== undefined && (last.arrival.code !== null || last.arrival.town !== null)) {
    const code = last.arrival.code;
    return (
      OWN_AIRPORT_CITIES.find((city) => code !== null && city.codes.includes(code)) ??
      cityNamed(last.arrival.town)
    );
  }
  return cityNamed(tourCity(tour));
}

/**
 * The city of the arrival when the hotel is in another city of the list: the hotel's by the first
 * of `hotelPlaces` of the list (its resort, then the place of the list); undefined — the same
 * city, or one of them not known.
 */
export function arrivalElsewhere(
  hotelPlaces: readonly (string | null | undefined)[],
  arrival: AirportCity | undefined,
): AirportCity | undefined {
  if (arrival === undefined) return undefined;
  const hotel = hotelPlaces.map(cityNamed).find((one) => one !== undefined);
  return hotel === undefined || hotel === arrival ? undefined : arrival;
}

/** What the list and the model say of it: the fact only, «прилёт в Шарджу». */
export const arrivalWords = (city: AirportCity): string => `прилёт ${city.to}`;

/**
 * The words of the landing in the list of `language` (stage 10, part 37b): Kyrgyz — «конуу:
 * Шарджа», the name of the city without a suffix guessed; else arrivalWords.
 */
export const arrivalListWords = (
  city: AirportCity,
  language: ListLanguage | null | undefined,
): string => (language === 'ky' ? `конуу: ${city.names[0]!}` : arrivalWords(city));
