import {
  type OfferHotelAmenity,
  type PackageItem,
  type PaidExtra,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';

/*
 * The words of the «Поиск туров» page instead of the suppliers' codes (stage 10, part 58 — the
 * owner's remarks of 2026-12-07, 2, 6, 7, 9, 11, 13): the name of a hotel without the suppliers'
 * litter, the meal and the placement in words with the code beside, what a tour includes by its
 * kinds, the sections of what is known of a hotel, one form of the dates, the nights and the party
 * on the whole page. Pure functions; the data is never changed — only what is shown.
 */

/**
 * The name of a hotel as shown (the owner's remark 2): no comma, dot or space at its end, no stars
 * repeated in it («Combine Roulette 3* Phu Quoc Hotel» → «Combine Roulette Phu Quoc Hotel»: the
 * stars are drawn beside it); the case as the supplier writes it. A name of nothing but stars stays.
 */
export function hotelTitle(name: string): string {
  const shown = name
    .replace(/\(\s*[1-5]\s*\*+\s*\)/gu, ' ')
    .replace(/(^|\s)[1-5]\s?\*+(?=\s|,|$)/gu, '$1')
    .replace(/(^|\s)\*{2,5}(?=\s|,|$)/gu, '$1')
    .replace(/\s{2,}/gu, ' ')
    .replace(/[\s,.;:\-–—]+$/u, '')
    .trim();
  return shown === '' ? name.trim() : shown;
}

/** The words of the meal codes: the dictionary of the list of the bot (`ai.mealWords`, its default). */
const MEAL_WORDS = new Map(
  parseMealWords(SETTINGS['ai.mealWords'].default.words).words.map((one) => [one.code, one.words]),
);

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A meal in words with its code beside (the owner's remark 7): «BB» → «Питание на базе завтрака
 * (BB)»; a code the dictionary does not know — as the supplier writes it.
 */
export function mealText(meal: string): { words: string | null; code: string } {
  const code = meal.trim();
  const words = MEAL_WORDS.get(code.toUpperCase().replace(/\+/gu, '').replace(/\s+/gu, ' '));
  return { words: words === undefined ? null : capital(words), code };
}

/** A meal in one line: «Питание на базе завтрака (BB)», or the code alone. */
export function mealLine(meal: string): string {
  const { words, code } = mealText(meal);
  return words === null ? code : `${words} (${code})`;
}

/**
 * The parts of a placement of SAMO (`htPlace`: «DBL», «2ADL+1CHD», «DBL+EXB») in words. Only the
 * common codes; a part not known stays as it is.
 */
const PLACEMENT_WORDS: Record<string, string> = {
  SGL: 'одноместное',
  SNGL: 'одноместное',
  DBL: 'двухместное',
  TWN: 'двухместное, раздельные кровати',
  TWIN: 'двухместное, раздельные кровати',
  TRPL: 'трёхместное',
  TPL: 'трёхместное',
  QDPL: 'четырёхместное',
  QDL: 'четырёхместное',
  EXB: 'доп. кровать',
  ADL: 'взрослый',
  CHD: 'ребёнок',
  INF: 'младенец',
};

/**
 * A placement in words with its code beside (the owner's remark 7): «DBL» → «двухместное (DBL)»;
 * «2ADL+1CHD» → «2 взрослый + 1 ребёнок (2ADL+1CHD)» is not pretty, so a placement of counts is
 * written «2 взр. + 1 реб. (2ADL+1CHD)»; nothing known — the code alone.
 */
export function placementLine(placement: string): string {
  const code = placement.trim();
  const parts = code.split('+').map((part) => part.trim().toUpperCase());
  const words = parts.map((part) => {
    const counted = /^(\d+)\s*(ADL|CHD|INF)$/u.exec(part);
    if (counted !== null) {
      const short = { ADL: 'взр.', CHD: 'реб.', INF: 'млад.' }[counted[2] as 'ADL' | 'CHD' | 'INF'];
      return `${counted[1]} ${short}`;
    }
    return PLACEMENT_WORDS[part];
  });
  if (words.some((word) => word === undefined)) {
    const known = words.filter((word) => word !== undefined);
    return known.length === 0 ? code : `${known.join(' + ')} (${code})`;
  }
  return `${words.join(' + ')} (${code})`;
}

/**
 * The placement of the supplier under the name of a room (stage 10, part 69), as it came
 * (`2+2(4-11,99)one exb`); null — none, or the name of the room has it already (`STANDARD DBL`).
 */
export function placementUnder(room: string, placement: string | null): string | null {
  const shown = placement?.trim() ?? '';
  if (shown === '') return null;
  return room.toLowerCase().includes(shown.toLowerCase()) ? null : shown;
}

/** The kinds of «что входит» of a tour, in the order of the sample of the owner. */
export const INCLUDED_KINDS = [
  'flight',
  'hotel',
  'meal',
  'transfer',
  'insurance',
  'excursion',
  'other',
] as const;
export type IncludedKind = (typeof INCLUDED_KINDS)[number];

/** A line of «что входит»: its kind, its words, its days when they are not the tour's. */
export interface IncludedLine {
  kind: IncludedKind;
  /** The transfer: a group one or an own one, when the supplier says. */
  note: 'group' | 'individual' | null;
  /** The supplier's words, kept for the block of the supplier. */
  name: string;
  /** The days, only when they differ from the days of the tour. */
  dates: { from: string; to: string | null } | null;
  stopped: boolean;
}

const GROUP = /group|групп|sic\b|shared/iu;
const INDIVIDUAL = /individ|индивид|private|vip/iu;

/**
 * What a tour includes, by kinds (the owner's remark 9): a flight, the hotel, the meal (of the
 * offer), a transfer (group or individual), an insurance, an excursion, anything else (a fee, a
 * service); the days of a line only when they are not the tour's. Each kind once, the first line
 * of it, in the order of INCLUDED_KINDS.
 */
export function includedLines(
  items: readonly PackageItem[],
  tour: { from: string; to: string | null },
): IncludedLine[] {
  const lines: IncludedLine[] = [];
  const kindOf = (item: PackageItem): IncludedKind =>
    item.kind === 'fee' || item.kind === 'service' ? 'other' : item.kind;
  for (const item of items) {
    const kind = kindOf(item);
    const own =
      item.dateFrom === null ||
      (item.dateFrom === tour.from && (item.dateTo === null || item.dateTo === tour.to)) ||
      // The hotel of a night flight starts a day later: still the days of the tour.
      (kind === 'hotel' && item.dateTo === tour.to);
    const line: IncludedLine = {
      kind,
      note:
        kind !== 'transfer'
          ? null
          : INDIVIDUAL.test(item.name)
            ? 'individual'
            : GROUP.test(item.name)
              ? 'group'
              : null,
      name: item.name,
      dates: own || item.dateFrom === null ? null : { from: item.dateFrom, to: item.dateTo },
      stopped: item.stopped,
    };
    if (kind === 'other' || !lines.some((one) => one.kind === kind)) lines.push(line);
  }
  return lines.sort(
    (one, other) => INCLUDED_KINDS.indexOf(one.kind) - INCLUDED_KINDS.indexOf(other.kind),
  );
}

/**
 * The short name of a paid extra (the owner's remark 11): its own name, without the hotel, the room
 * and the meal the supplier repeats in its title.
 */
export function extraName(extra: Pick<PaidExtra, 'name' | 'title'>): string {
  const name = extra.name.trim();
  if (name !== '') return name;
  return extra.title.split(/\s+\/\s+/u)[0]?.trim() ?? extra.title;
}

/** The sections of what is known of a hotel, in the order of the sample of the owner. */
export const HOTEL_SECTIONS = [
  'general',
  'beach',
  'territory',
  'services',
  'children',
  'food',
  'room',
  'other',
] as const;
export type HotelSection = (typeof HOTEL_SECTIONS)[number];

const SECTION_WORDS: [HotelSection, RegExp][] = [
  ['beach', /пляж|beach|мор[ея]|sea/iu],
  ['children', /дет|child|kid|baby|мини-?клуб/iu],
  ['food', /питан|ресторан|бар\b|бары|кафе|кухн|food|restaurant|meal|dining/iu],
  ['room', /номер|в номере|room/iu],
  [
    'territory',
    /территор|бассейн|pool|сад|garden|площад|спорт|sport|фитнес|развлеч|анимац|entertain|спа|spa|wellness/iu,
  ],
  ['services', /услуг|сервис|service|интернет|wi-?fi|парков|parking|трансфер|бизнес/iu],
  ['general', /общ|general|информац|располож|location|адрес|год|реноват|расстоян|distance/iu],
];

/** The section of a group of features of the supplier; null group — «Прочее». */
export function sectionOf(group: string | null): HotelSection {
  if (group === null) return 'other';
  return SECTION_WORDS.find(([, words]) => words.test(group))?.[0] ?? 'other';
}

/**
 * What is known of a hotel as a table «раздел — пункты» (the task of 2026-12-07, point 3): the
 * features of the supplier gathered into the sections by the words of their groups, what fits none
 * — «Прочее»; a section without a point is left out. A point keeps its value («До пляжа (м) — 50»).
 */
export function hotelSections(
  amenities: readonly OfferHotelAmenity[],
): { section: HotelSection; points: string[] }[] {
  const points = new Map<HotelSection, string[]>();
  for (const { group, name, value } of amenities) {
    const section = sectionOf(group);
    const own = value === null ? name : `${name} — ${value}`;
    // A point of «Прочее» keeps its group: «Вид: Гарантия» says what «Гарантия» is of.
    const point = section === 'other' && group !== null ? `${group}: ${own}` : own;
    const list = points.get(section) ?? [];
    if (!list.includes(point)) list.push(point);
    points.set(section, list);
  }
  return HOTEL_SECTIONS.flatMap((section) => {
    const list = points.get(section);
    return list === undefined || list.length === 0 ? [] : [{ section, points: list }];
  });
}

const shortDay = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

/** `2026-12-08` → `8 дек.`: a day of the page, its year in the head. */
export function dayText(iso: string): string {
  return shortDay.format(new Date(`${iso}T00:00:00Z`));
}

/** `8 дек. – 17 дек.`; one day — the day. */
export function daysText(from: string, to: string | null): string {
  return to === null || to === from ? dayText(from) : `${dayText(from)} – ${dayText(to)}`;
}

/** «1 ночь», «2 ночи», «9 ночей». */
export function nightsText(count: number): string {
  const ten = count % 10;
  const hundred = count % 100;
  const word =
    ten === 1 && hundred !== 11
      ? 'ночь'
      : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)
        ? 'ночи'
        : 'ночей';
  return `${count} ${word}`;
}

/** «1 взрослый», «2 взрослых». */
const adultsText = (count: number): string =>
  `${count} ${count % 10 === 1 && count % 100 !== 11 ? 'взрослый' : 'взрослых'}`;

/** «год», «года», «лет». */
const yearsWord = (age: number): string => {
  const ten = age % 10;
  const hundred = age % 100;
  if (ten === 1 && hundred !== 11) return 'год';
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return 'года';
  return 'лет';
};

/**
 * The party in one form on the whole page (the task, point 22): «2 взрослых», «2 взрослых +
 * ребёнок 5 лет», «2 взрослых + дети 4 и 7 лет».
 */
export function partyLine(adults: number, childrenAges: readonly number[]): string {
  if (childrenAges.length === 0) return adultsText(adults);
  const ages = [...childrenAges].sort((a, b) => a - b);
  const last = ages.at(-1)!;
  if (ages.length === 1) {
    return `${adultsText(adults)} + ${last === 0 ? 'младенец до года' : `ребёнок ${last} ${yearsWord(last)}`}`;
  }
  return `${adultsText(adults)} + дети ${ages.slice(0, -1).join(', ')} и ${last} ${yearsWord(last)}`;
}
