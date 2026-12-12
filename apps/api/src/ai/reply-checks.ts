/*
 * The checks of the reply of a pass before it goes (stage 10, part 93; the owner's dialogues of
 * 2026-12-10): a date the reply names that nothing of the dialogue has — «31 декабря» of the
 * departures of 29.12 — and the customer's consent to a variant («давайте этот», «бронируем»,
 * «беру №2») answered without a lead, a handoff or the question of the name and the phone. The
 * model is asked once to write the reply again (`REWRITE_*`); a consent unanswered then goes to a
 * manager by the code. Pure functions: AiTurn and ai-eval read the same words.
 */

/** The months in the words of a date: the stem of each, January first. */
const MONTH_STEMS = [
  'январ',
  'феврал',
  'март',
  'апрел',
  'ма[яйе]',
  'июн',
  'июл',
  'август',
  'сентябр',
  'октябр',
  'ноябр',
  'декабр',
] as const;

/** «29.12», «29.12.2026», «2026-12-29», «29 декабря», «с 29 по 31 декабря» (the 29th too). */
const NUMERIC_DATE = /(?<![\d.])(\d{1,2})\.(\d{2})(?:\.(?:\d{4}|\d{2}))?(?![\d])/gu;
const ISO_DATE = /(?<!\d)\d{4}-(\d{2})-(\d{2})(?!\d)/gu;
const WORD_DATE = new RegExp(
  String.raw`(?<![\p{L}\d])(\d{1,2})(?:\s*(?:-|–|—|и|по|до)\s*(\d{1,2}))?\s+(${MONTH_STEMS.join('|')})\p{L}*`,
  'giu',
);

/** A day of a month as `MM-DD`; undefined — not a date. */
function dayOf(month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The month of a stem of MONTH_STEMS, from 1. */
function monthOfWord(word: string): number {
  const lower = word.toLowerCase();
  return MONTH_STEMS.findIndex((stem) => new RegExp(`^${stem}`, 'u').test(lower)) + 1;
}

/**
 * Every day of a month a text names, as `MM-DD` (the year aside): «29.12», «2026-12-29», «29
 * декабря», both days of «с 29 по 31 декабря».
 */
export function datesIn(text: string): Set<string> {
  const found = new Set<string>();
  const add = (day: string | undefined) => {
    if (day !== undefined) found.add(day);
  };
  for (const match of text.matchAll(NUMERIC_DATE)) {
    add(dayOf(Number(match[2]), Number(match[1])));
  }
  for (const match of text.matchAll(ISO_DATE)) {
    add(dayOf(Number(match[1]), Number(match[2])));
  }
  for (const match of text.matchAll(WORD_DATE)) {
    const month = monthOfWord(match[3]!);
    add(dayOf(month, Number(match[1])));
    if (match[2] !== undefined) add(dayOf(month, Number(match[2])));
  }
  return found;
}

/**
 * The days the reply names that nothing of the dialogue has (`known`: the history, the turn's
 * facts, the tools' answers and the lists of the pass), as `MM-DD`; none — every one is known.
 */
export function unknownDates(reply: string, known: string): string[] {
  const allowed = datesIn(known);
  return [...datesIn(reply)].filter((day) => !allowed.has(day)).sort();
}

/** What the reply is asked to be written again for: the days, as `DD.MM`. */
export const rewriteDates = (days: readonly string[]): string =>
  `Проверка кода перед отправкой: в ответе есть даты, которых нет ни в вариантах, ни в ответах инструментов, ни в словах клиента: ${days
    .map((day) => `${day.slice(3)}.${day.slice(0, 2)}`)
    .join(
      ', ',
    )}. Перепиши ответ: даты вылета и возвращения — только как в вариантах (их даты) и в словах клиента; не уверен — не называй дату. Остальное оставь как было.`;

/**
 * The customer agrees to a variant (stage 10, part 93: «давайте этот», «бронируем», «беру №2»,
 * «оформляем»): a short message of a word of the consent, with no question, no «но», no ask of
 * another variant. Kyrgyz: «алабыз», «брондойбуз».
 */
const CONSENT =
  /(?<![\p{L}])(?:(?:беру|бер[её]м|возьм[её]м|возьму|бронируем|бронирую|бронируйте|оформляем|оформляйте|оформите|алабыз|алам)(?![\p{L}])|(?:давай(?:те)?|хочу|хотим)\s+(?:этот|эту|его|е[её]|(?:вариант\s+)?№\s*\d|(?:(?:перв|втор|трет|четв[её]рт|пят)\p{L}*|\d{1,2}(?:-?(?:й|ой|ый))?)(?:\s+вариант)?\s*[.!)]*$|бронир|оформ)|этот\s+вариант|забронир|брондо)/iu;
const NOT_CONSENT =
  /\?|(?<![\p{L}])(?:(?:не|но|нет|или|позже|потом|ли)(?![\p{L}])|дорог|дорож|дешевл|друг|ещ[её]|покаж|подума|сравн|уточн|сколько|как(?:ой|ая|ие|ое)|а\s+если|а\s+есть|ноч|звезд|звёзд|взросл|реб[её]н|дет(?:и|ей|ьми)(?![\p{L}])|завтрак|питани|январ|феврал|март|апрел|ма[яе](?![\p{L}])|июн|июл|август|сентябр|октябр|ноябр|декабр)/iu;
/** The longest message read as a consent: a long one says more than a consent. */
const CONSENT_MAX_CHARS = 120;

/** The customer's words of the turn are a consent to a variant shown (CONSENT, NOT_CONSENT). */
export function consentIn(said: string | undefined): boolean {
  const text = (said ?? '').trim();
  if (text === '' || [...text].length > CONSENT_MAX_CHARS) return false;
  return CONSENT.test(text) && !NOT_CONSENT.test(text);
}

/** The reply asks the customer's name or phone: the way to the lead. */
const ASKS_CONTACT =
  /(?:имя|как\s+(?:к\s+вам|вас)\s+(?:обращаться|зовут)|телефон|номер\s+(?:для\s+связи|телефона)|whatsapp|атыңыз|телефонуңуз)/iu;

/** The reply asks the customer's name or phone (stage 10, part 93). */
export const asksForContact = (reply: string): boolean => ASKS_CONTACT.test(reply);

/** The tools of the pass that answer a consent: a lead, a manager, the variants of the hotel. */
export const CONSENT_TOOLS: readonly string[] = [
  'create_lead',
  'handoff_to_human',
  'note_for_manager',
  // Stage 10, part 97: the lead of an excursion tour.
  'create_excursion_lead',
];

/** What the model is told when the customer's consent got none of them. */
export const REWRITE_CONSENT =
  'Проверка кода перед отправкой: клиент согласился на вариант, а заявки нет. Не продолжай подбор: если знаешь имя (и телефон в Instagram) — вызови create_lead с этим вариантом (экскурсионный тур — create_excursion_lead с туром и датой); не знаешь — одним вопросом спроси имя (и телефон в Instagram); вариант не ясен — уточни номер варианта (тур и дату). Перепиши ответ.';

/** The summary of the handoff the code makes of a consent unanswered (the manager reads it). */
export const consentSummary = (said: string): string =>
  `Клиент согласился на вариант («${said.trim().slice(0, 200)}»), а заявка не оформлена: оформите бронь.`;
