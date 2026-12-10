import type { FlightLeg } from '@amin/contracts';
import { namesAgree } from '../search/ai-scope.js';
import { plain } from './ai-format.js';
import type { FlightDays } from './flight-days.js';
import type { ListLanguage } from './list-words.js';

/*
 * What of the flights of a variant the customer must see in its line (stage 10, part 93; the
 * owner's dialogue of 2026-12-10: the flight back landed in Almaty, not in Bishkek — said
 * nowhere): the departure from another city than the customer's, the landing back in another city
 * than the departure, the day lost to a late landing or an early flight back. The cities are of
 * HOME_CITIES only — the cities of the departure of the agency's customers, by the code of the
 * airport, else by the town: a city out of the list says nothing (a false line is worse than
 * none). Pure functions.
 */

/** A city of the departure of the agency's customers. */
export interface HomeCity {
  /** Its names, in Russian and in Latin, as namesAgree compares them. */
  names: readonly string[];
  /** The codes of its airports. */
  codes: readonly string[];
  /** After «вылет»: «из Алматы». */
  from: string;
  /** After «прилёт»: «в Алматы». */
  to: string;
}

/** The cities of the departure (the routes of the agency: Kyrgyzstan, Kazakhstan, Uzbekistan). */
export const HOME_CITIES: readonly HomeCity[] = [
  {
    names: ['Бишкек', 'Bishkek', 'Манас', 'Manas'],
    codes: ['FRU'],
    from: 'из Бишкека',
    to: 'в Бишкек',
  },
  { names: ['Ош', 'Osh'], codes: ['OSS'], from: 'из Оша', to: 'в Ош' },
  { names: ['Алматы', 'Almaty', 'Алма-Ата'], codes: ['ALA'], from: 'из Алматы', to: 'в Алматы' },
  {
    names: ['Астана', 'Astana', 'Нур-Султан', 'Nur-Sultan'],
    codes: ['NQZ', 'TSE'],
    from: 'из Астаны',
    to: 'в Астану',
  },
  { names: ['Шымкент', 'Shymkent'], codes: ['CIT'], from: 'из Шымкента', to: 'в Шымкент' },
  { names: ['Ташкент', 'Tashkent'], codes: ['TAS'], from: 'из Ташкента', to: 'в Ташкент' },
];

/** The city of the list a name is of; undefined — none. */
export function homeCityNamed(name: string | null | undefined): HomeCity | undefined {
  const said = plain(name ?? '', 80);
  if (said === '') return undefined;
  return HOME_CITIES.find((city) => city.names.some((one) => namesAgree(one, said)));
}

/** The city of an end of a leg: by the code of its airport, else by its town. */
function cityOfEnd(end: FlightLeg['departure'] | undefined): HomeCity | undefined {
  if (end === undefined) return undefined;
  const code = end.code?.toUpperCase() ?? null;
  return (
    HOME_CITIES.find((city) => code !== null && city.codes.includes(code)) ??
    homeCityNamed(end.town)
  );
}

/** What the lines of a variant are made of. */
export interface FlightLineFacts {
  /** Its flights there and back as read; null — not read. */
  there: readonly FlightLeg[] | null;
  back: readonly FlightLeg[] | null;
  /** The city the customer departs from (the search's); null — not said. */
  departure: string | null;
  /** The days its flights take (flightDaysOf); null — none lost, or not known. */
  days: FlightDays | null;
}

/** The kinds of the lines, for the model (`flight_notes`) and the tests. */
export type FlightNoteKind = 'departs_elsewhere' | 'returns_elsewhere' | 'first_day' | 'last_day';

/** One line of a variant: its kind and the words of it. */
export interface FlightNote {
  kind: FlightNoteKind;
  /** The words in Russian: what the model reads, and the list in Russian. */
  words: string;
  /** The words of the list in Kyrgyz. */
  ky: string;
}

/**
 * The lines of a variant (stage 10, part 93): «вылет из Алматы» — the flight there departs from
 * another city of HOME_CITIES than the customer's; «обратно прилёт в Алматы» — the flight back
 * lands in another than the one it departed from; «прилёт в 23:55 - первый день уходит на
 * дорогу», «ночной перелёт - прилёт на следующий день», «обратный вылет в 05:40 - последний день
 * уходит на дорогу».
 */
export function flightNotes(facts: FlightLineFacts): FlightNote[] {
  const notes: FlightNote[] = [];
  const asked = homeCityNamed(facts.departure);
  const leaves = cityOfEnd(facts.there?.[0]?.departure);
  if (leaves !== undefined && asked !== undefined && leaves !== asked) {
    notes.push({
      kind: 'departs_elsewhere',
      words: `вылет ${leaves.from}`,
      ky: `учуу: ${leaves.names[0]!}`,
    });
  }
  const home = leaves ?? asked;
  const lands = cityOfEnd(facts.back?.at(-1)?.arrival);
  if (home !== undefined && lands !== undefined && lands !== home) {
    notes.push({
      kind: 'returns_elsewhere',
      words: `обратно прилёт ${lands.to}`,
      ky: `кайра конуу: ${lands.names[0]!}`,
    });
  }
  const days = facts.days;
  if (days !== null && days.firstLost) {
    const at = days.arrivals.join(' или ');
    notes.push(
      days.firstOnTheWay
        ? {
            kind: 'first_day',
            words: 'ночной перелёт - прилёт на следующий день',
            ky: 'түнкү учуу - эртеси күнү конуу',
          }
        : {
            kind: 'first_day',
            words: `прилёт в ${at} - первый день уходит на дорогу`,
            ky: `конуу ${at} - биринчи күн жолго кетет`,
          },
    );
  }
  if (days !== null && days.lastLost) {
    const at = days.departures.join(' или ');
    notes.push({
      kind: 'last_day',
      words: `обратный вылет в ${at} - последний день уходит на дорогу`,
      ky: `кайра учуу ${at} - акыркы күн жолго кетет`,
    });
  }
  return notes;
}

/** The mark of a line of the city of a flight; of a day lost — the clock. */
const NOTE_MARKS: Readonly<Record<FlightNoteKind, string>> = {
  departs_elsewhere: '✈️',
  returns_elsewhere: '✈️',
  first_day: '⏰',
  last_day: '⏰',
};

/** The lines of the list under a variant, in its language. */
export function flightNoteLines(
  notes: readonly FlightNote[],
  language: ListLanguage | null | undefined,
): string[] {
  return notes.map(
    (note) => `${NOTE_MARKS[note.kind]} ${language === 'ky' ? note.ky : note.words}`,
  );
}
