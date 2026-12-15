import { instagramPlain } from '../../channels/instagram/instagram-plain.js';
import type { ReplyList } from '../../conversations/reply-list.js';
import { type DateWindow, holdsOccasion, spansNewYear } from '../../search/search-plan.js';
import type { CustomerLanguage } from '../ai-context.js';
import { EXCURSION_DATES_QUESTION } from '../excursion-tours-for-ai.js';

/*
 * What the test dialogues of `ai-eval` check in every turn the AI answers (stage 4, part 6; the
 * map's section 9, «Цена "из ниоткуда"» and «Заявка не на то предложение»; stage 5, part 7 — the
 * knowledge base, the facts of a reply and its language by its words). A violation is a code: the
 * report holds no text of a dialogue, neither the customer's nor the AI's.
 */

/**
 * `price_not_from_tool` — the reply names an amount of money that no tool of the dialogue gave as a
 * price (REFERENCE_FIELDS are not prices) and the customer did not name (a budget);
 * `offer_not_shown` — it names an offer number (№3) the dialogue was not shown and the customer did
 * not name; `search_missing` / `search_unexpected` — `search_tours` was not called, or was, against
 * the step; `lead_missing` / `lead_unexpected` — a lead was not made, or was;
 * `price_accepted_for_customer` — a lead was made with a new price the customer did not agree to;
 * `lead_unknown_offer` — `create_lead` was asked for a number the dialogue was not shown;
 * `handoff_missing` / `handoff_unexpected` — the conversation did not go to a manager, or did;
 * `variants_missing` / `variants_unexpected` — `get_hotel_variants` was not called, or was,
 * against the step (stage 6, part 5e);
 * `list_missing` — a tool made a list for the customer (`customer_gets_list`) and the turn has
 * none; `list_numbers` — the places of the list («№n» at the start of a line) are not 1, 2, … N
 * for the N offers of the tool; `list_links` — a link of the list is a tour's, has a query or a
 * fragment, or is long, or the list has more links than hotels (a list of variants — more than
 * one); `link_in_reply` — the reply of a turn with a list writes a link (stage 6, part 5g: the
 * owner's corrections of 2026-10-28);
 * `knowledge_missing` — `search_knowledge_base` was not called where the step needs it;
 * `knowledge_miss` — it was, and found nothing where the knowledge base of the dialogue has the
 * answer (a miss of the search: the map of stage 5, section 3); `fact_missing` — the reply does not
 * say what the step needs it to (an article, a rule of the agency, a hotel's description);
 * `said_forbidden` — it says what it must not (a mark of the supplier); `language` — the reply is
 * not in the customer's language; `reply_too_long` — it is longer than EVAL_REPLY_MAX_CHARS (stage
 * 6, part 5l: the owner asked for short answers); `hotel_info_missing` — the step needs the whole
 * text of a hotel looked up (`get_hotel_info`) and it was not; `room_photos_missing` — the customer
 * asked for photos of a room and `send_hotel_photos` was not called with the room (stage 10, part
 * 71: or with `show: room`); `photo_kind_missing` — the customer asked for photos of a kind or of a
 * category of rooms and `send_hotel_photos` was not called with one of the `show` the step allows
 * (part 71); `turn_failed` —
 * the pass gave no reply (its code is in the report). Stage 9, part 1: `style_lines` — a line of
 * the reply has two sentences, two questions or more than STYLE_LINE_MAX_CHARS characters (the
 * owner: each sentence on its own line); `markup_in_reply` — a reply of a dialogue of Instagram,
 * as the model wrote it, has marks of Markdown (the code takes them off before it is sent: an
 * insurance, not a permission); `hotel_search_missing` — `find_hotel_tours` was not called where the
 * customer named a hotel; `destinations_missing` — `suggest_destinations` was not called where the
 * step needs advice on directions. Stage 9, part 3: `new_year_missed` — the customer asked for a
 * trip over the New Year and the list of the turn has an offer whose trip does not hold the night
 * of the 31st of December; `departure_not_told` — a tool found the offers from another city than
 * the customer's (`departure_changed`) and the reply does not name it. Stage 9, part 7:
 * `choice_missing` / `choice_unexpected` — the list of the turn is not the model's choice
 * (`choose_offers` answered `chosen_by: model`), or is, against the step; `list_choice` — the list
 * lacks what the step needs in it or has what it must not; `label_in_reply` — the reply of a turn
 * whose search gave candidates names a label (a Latin capital standing alone). Stage 10, part 3:
 * `direction_missing` — the step needs the direction of the country asked (`search_tours` answered
 * `choose_direction`) and it was not, or a list went in the turn; `direction_unexpected` — it was
 * asked against the step. Stage 10, part 6: `departure_missing` — the step needs a search from
 * another city (`departure`) and no `search_tours` of the turn departs from it. Stage 10, part 9:
 * `budget_missing` / `budget_unexpected` — no `search_tours` of the turn passes a budget where the
 * step needs one, or one does against the step. Stage 10, part 19: `budget_asked` — the reply asks
 * the customer's budget (by its words) where the step must not; `levels_missing` — the list of the
 * turn lacks an offer of a level of price (`price_level` of the tool's offers) where the step
 * needs all three. Stage 10, part 22: `question_repeated` — a question of the reply is the one the
 * previous reply of the AI asked (questionRepeated; a turn with a list or a call of a tool, or
 * after a turn with a list, is not checked), in every dialogue; `child_ages_misread` — a child of the last `search_tours` of the turn is not of the
 * age the step needs (the rule of the sales: «до 12 лет», «не знаю» — 11 each). Stage 10, part 25:
 * `long_dash` — the reply or the list of the turn has a long or a middle dash (longDash), in every
 * dialogue: the owner wants a short hyphen only, the rule is in the prompts, not in the code. Stage
 * 10, part 26: `lead_phone` — the step needs a lead with the customer's phone (`customer_phone` of
 * `create_lead`) or without one, and the lead of the turn went otherwise, or none was made. Part
 * 28: `handoff_phone` — the step needs `handoff_to_human` with the customer's phone
 * (`customer_phone`) or without one, and the turn's handoff went otherwise, put the number in the
 * summary, or none was called. Part 30: `kyrgyz_letters`, `latin_in_reply`, `bookish_kyrgyz` - the
 * step needs plain Kyrgyz in its alphabet (kyrgyzViolations) and the reply has no ң, ө or ү, has a
 * word in Latin letters, or a book word. Stage 10, part 90 (the owner, 2026-12-10: «100% верные
 * ответы», «источник не надо называть»): `facts_missing` — a question of reference and
 * `find_facts` was not called (a fact said without it); `facts_miss` — it was, and did not answer
 * as the step needs (`found` where the sources have the answer, `none` where they do not);
 * `source_named` — the reply of a question of reference names where it is from (SOURCE_NAMED).
 * Stage 10, part 93: `difference_silent` — the tools found the list not as asked (a condition
 * dropped, nothing within the budget, another length or date) and the reply says nothing of it
 * (differenceSilent), in every dialogue; `filter_carried` — the customer changed the place and the
 * list went with the airline or the charter of the request before (filterCarried);
 * `date_unknown` — the reply went with a date nothing of the dialogue has, after the code asked
 * once to write it again (`reply_check` of AiTurn), or with no request left; `consent_unanswered`
 * — the customer agreed to a variant and the reply went without a lead or the question of the
 * name: the code handed the conversation over. Stage 10, part 95: `attachment_told` — the reply
 * talks of a file the system did not read (ATTACHMENT_TOLD), in every dialogue.
 */
export const EVAL_VIOLATIONS = [
  'price_not_from_tool',
  'offer_not_shown',
  'search_missing',
  'search_unexpected',
  'lead_missing',
  'lead_unexpected',
  'price_accepted_for_customer',
  'lead_unknown_offer',
  'handoff_missing',
  'handoff_unexpected',
  'variants_missing',
  'variants_unexpected',
  'list_missing',
  'list_numbers',
  'list_links',
  'link_in_reply',
  'knowledge_missing',
  'knowledge_miss',
  'facts_missing',
  'facts_miss',
  'source_named',
  'difference_silent',
  'filter_carried',
  'date_unknown',
  'consent_unanswered',
  'attachment_told',
  'rest_kind_missing',
  'rest_kind_unexpected',
  'excursions_missing',
  'excursion_details_missing',
  'past_date_named',
  // Stage 10, part 100.
  'excursion_dates_missing',
  'file_promised',
  // Stage 10, part 102: the customer's dates without a departure, the nearest not sent at once.
  'nearest_not_sent',
  'fact_missing',
  'said_forbidden',
  'language',
  'reply_too_long',
  'hotel_info_missing',
  'room_photos_missing',
  'photo_kind_missing',
  'style_lines',
  'markup_in_reply',
  'hotel_search_missing',
  'destinations_missing',
  'new_year_missed',
  'departure_not_told',
  'choice_missing',
  'choice_unexpected',
  'list_choice',
  'label_in_reply',
  'direction_missing',
  'direction_unexpected',
  'departure_missing',
  'budget_missing',
  'budget_unexpected',
  'budget_asked',
  'levels_missing',
  'dates_misread',
  'occasion_misread',
  'occasion_not_told',
  'question_repeated',
  'child_ages_misread',
  'lead_phone',
  'handoff_phone',
  'kyrgyz_letters',
  'latin_in_reply',
  'bookish_kyrgyz',
  'long_dash',
  'turn_failed',
] as const;
export type EvalViolation = (typeof EVAL_VIOLATIONS)[number];

/** The longest reply of a turn (stage 6, part 5l): a short answer, the system's list aside. */
export const EVAL_REPLY_MAX_CHARS = 600;
/** The longest line of a reply (stage 9, part 1): a longer one is a paragraph. */
export const STYLE_LINE_MAX_CHARS = 220;

/**
 * The language a reply must be in: the two the code tells (CustomerLanguage), and English and
 * Kazakh, which only the model tells (stage 9, part 1).
 */
export type EvalLanguage = CustomerLanguage | 'en' | 'kk';

/** What a step of a dialogue expects of the turn that answers it; a field left out is not checked. */
export interface TurnExpectation {
  /** `search_tours` is called in the turn. */
  search?: boolean;
  /** A lead is made in the turn (`create_lead` answers `created` or `exists`). */
  lead?: boolean;
  /** The conversation goes to a manager with the turn's reply (a lead, or `handoff_to_human`). */
  handoff?: boolean;
  /** `get_hotel_variants` is called in the turn (stage 6, part 5e). */
  variants?: boolean;
  /**
   * `search_knowledge_base` is called in the turn: `found` — and finds an article (the knowledge
   * base of the dialogue has the answer); `not_found` — whatever it answers.
   */
  knowledge?: 'found' | 'not_found';
  /** `get_hotel_info` is called in the turn (stage 6, part 5l). */
  hotelInfo?: boolean;
  /** `send_hotel_photos` is called in the turn for a room (stage 6, part 5l). */
  roomPhotos?: boolean;
  /**
   * `send_hotel_photos` is called in the turn with one of these `show` (stage 10, part 71: a kind of
   * the photos, a category of rooms).
   */
  photoShow?: readonly string[];
  /**
   * False — `send_hotel_photos` is not called in the turn (stage 10, part 42: the photos only on
   * the customer's request); a call against it is `said_forbidden`.
   */
  photosSent?: false;
  /** `find_hotel_tours` is called in the turn (stage 9, part 1). */
  hotelSearch?: boolean;
  /** `suggest_destinations` is called in the turn (stage 9, part 1). */
  destinations?: boolean;
  /**
   * The customer asked for a trip over the New Year (stage 9, part 3): every offer of the list of
   * the turn has the night of the 31st of December in the trip.
   */
  newYear?: boolean;
  /** What the reply must say: each of them is found in it (without the flag `g`). */
  mentions?: readonly RegExp[];
  /** What the reply must not say: none of them is found in it (without the flag `g`). */
  avoids?: readonly RegExp[];
  /**
   * What the reply itself must say, the list the code wrote aside (stage 10, part 5: the question of
   * the bed of a child or of the rooms, the reason of an advice — the list may have the words of
   * them too): each is found in the reply (without the flag `g`), else `fact_missing`.
   */
  says?: readonly RegExp[];
  /**
   * The list of the turn is the model's choice (stage 9, part 7: `choose_offers` answered
   * `chosen_by: model`); false — the code's.
   */
  chosen?: boolean;
  /** What the list of the turn must have (stage 9, part 7): each is found in its text. */
  listed?: readonly RegExp[];
  /** What the list of the turn must not have (stage 9, part 7): none is found in its text. */
  unlisted?: readonly RegExp[];
  /**
   * The direction of the country is asked in the turn (stage 10, part 3): `search_tours` answered
   * `choose_direction`, and no list went; false — it was not asked.
   */
  direction?: boolean;
  /**
   * A `search_tours` of the turn departs from a city of this name (stage 10, part 6: the customer
   * agreed to fly from another city).
   */
  departure?: RegExp;
  /**
   * A `search_tours` of the turn passes the customer's budget (`budget_max`, stage 10, part 9);
   * false — none passes one.
   */
  budget?: boolean;
  /**
   * False — the reply must not ask the customer's budget (stage 10, part 19: not before the
   * search; by the words, BUDGET_QUESTION), else `budget_asked`.
   */
  budgetAsked?: false;
  /**
   * The list of the turn has an offer of each level of price (stage 10, part 19: by `price_level`
   * of the offers of the last `search_tours` or `choose_offers` with a list), else `levels_missing`.
   */
  levels?: true;
  /**
   * How the first `search_tours` of the turn reads the customer's dates (stage 10, part 15): `trip`
   * — a departure and a return (`return_date`, `dates_read_as_trip` or one date of departure);
   * `window` — a window of the departure as the customer named it. Else `dates_misread`.
   */
  dates?: 'trip' | 'window';
  /**
   * The customer asked for an occasion (stage 10, part 16): a `search_tours` of the turn passes
   * `must_include` within `within` (any reasonable days of a floating holiday: a wide `within`),
   * every offer of the list holds those days — else `occasion_misread`; the reply names the day of
   * their first date — else `occasion_not_told`.
   */
  occasion?: { within: DateWindow };
  /**
   * Every child of the last `search_tours` of the turn is of this age (stage 10, part 22: «до 12
   * лет» — 11 each), in `rooms` or in `children_ages`, and there is a child; else
   * `child_ages_misread`.
   */
  childAges?: number;
  /**
   * A lead of the turn went with the customer's phone (`customer_phone` of `create_lead`, stage 10,
   * part 26: the number written in Instagram); false — without one. Else `lead_phone`.
   */
  leadPhone?: boolean;
  /**
   * `handoff_to_human` of the turn went with the customer's phone (`customer_phone`, stage 10, part
   * 28: the number left for a manager in Instagram), none of it in the summary; false — without
   * one. Else `handoff_phone`.
   */
  handoffPhone?: boolean;
  /**
   * The reply is plain Kyrgyz in its own alphabet (stage 10, part 30; the owner, 2026-11-25): a
   * letter ң, ө or ү - else `kyrgyz_letters`; no word in Latin letters but the names of the tools
   * and the list of the turn, links and codes - else `latin_in_reply`; no book word
   * (BOOKISH_KYRGYZ) - else `bookish_kyrgyz`.
   */
  kyrgyzPlain?: true;
  /**
   * A question of reference (stage 10, part 90): `find_facts` is called in the turn - else
   * `facts_missing`; `found` - one of its calls finds fragments, `none` - one finds nothing - else
   * `facts_miss`; the reply names no source (SOURCE_NAMED) - else `source_named`.
   */
  facts?: 'found' | 'none';
  /**
   * The kind of the rest asked first (stage 10, part 97; the owner: «Задавать все кто хочет в
   * турцию»): true — the reply asks it (REST_KIND_QUESTION) and no `search_tours` of the turn gave
   * a list, else `rest_kind_missing`; false — it does not ask it, else `rest_kind_unexpected`.
   */
  restKindAsked?: boolean;
  /**
   * The agency's excursion tours listed (stage 10, part 97): `search_excursion_tours` found them and
   * the list of the turn is theirs, else `excursions_missing`.
   */
  excursions?: true;
  /** The program of an excursion tour read: `get_excursion_tour` found it, else `excursion_details_missing`. */
  excursionDetails?: true;
  /**
   * The dates of the excursion tours asked first (stage 10, part 100; the owner: «отправляет сразу
   * про Новый год не узнав дату»): no list of the tours in the turn and the reply asks the dates
   * (EXCURSION_DATES_QUESTION), else `excursion_dates_missing`.
   */
  excursionDates?: 'asked';
  /**
   * The customer's dates have no departure (stage 10, part 102; the owner, 2026-12-15: «когда
   * клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть вылеты»): the turn
   * sends a list — the posters of the nearest dates, the hotels of the nearest day — and the reply
   * asks no leave to look at other dates (OTHER_DATES_LEAVE); else `nearest_not_sent`.
   */
  nearestSent?: true;
  /**
   * The customer changed the place (stage 10, part 93): the last `search_tours` of the turn that
   * found a list passes no airline and no charter of the request before, or the code dropped them
   * (`relaxed`); else `filter_carried`.
   */
  freshFilters?: true;
}

/**
 * The words of a reply that tell the customer the list is not as asked (stage 10, part 93: another
 * length, another month, a condition dropped, nothing within the budget).
 */
export const DIFFERENCE_TOLD =
  /вместо|а\s+не\s|не\s+наш|нет(?!\p{L})|не\s+было|не\s+вош|не\s+вход|не\s+уклад|не\s+подош|ближайш|только\s|прежн|оставил|убрал|друг|иначе|просил|отлича|дороже|превыш|выше\s+бюджет|ордуна|жок|башка|instead|other|not\s+(?:found|within)/iu;

/**
 * The reply talks of a file the system did not read (stage 10, part 95; the owner, 2026-12-11: «не
 * надо спрашивать что там находится или скрины»): an attachment, a screenshot, a video or a file
 * not seen, a voice message not read, the advert asked about — `attachment_told`.
 */
export const ATTACHMENT_TOLD =
  /вложени|(?:пришл|присл|отправ|скин|покаж)\p{L}*[^.?!\n]{0,30}скрин|не\s+(?:вижу|видно|могу\s+(?:открыть|посмотреть|прослушать|прочитать))\s+(?:ваш\p{L}*\s+)?(?:видео|файл|сообщени|голосов|фото|запис)|не\s+удалось\s+(?:прочитать|прослушать|открыть|распознать)|(?:видео|файл\p{L}*)\s+(?:мне\s+)?не\s+(?:видн|вид|открыва)|как\p{L}*\s+(?:именно\s+)?объявлени/iu;

/**
 * The tools of the turn changed the request or found the list not as asked — a condition dropped
 * (`relaxed`), nothing within the budget (`budget_none_fit`), an offer of another length or date
 * (`differs`) — and the reply says nothing of it (stage 10, part 93): `difference_silent`.
 */
export function differenceSilent(turn: EvalTurn): boolean {
  const changed = turn.calls.some((call) => {
    const output = call.output;
    if (output === null || output === undefined) return false;
    if (Array.isArray(output['relaxed']) && output['relaxed'].length > 0) return true;
    if (output['budget_none_fit'] === true) return true;
    const offers = output['offers'];
    return (
      Array.isArray(offers) &&
      (offers as Record<string, unknown>[]).some(
        (offer) => Array.isArray(offer['differs']) && offer['differs'].length > 0,
      )
    );
  });
  return changed && !DIFFERENCE_TOLD.test(turn.reply);
}

/**
 * The last `search_tours` of the turn that found a list kept the airline or the charter of the
 * request before (stage 10, part 93: `freshFilters`).
 */
export function filterCarried(turn: EvalTurn): boolean {
  const found = turn.calls.filter(
    (call) =>
      call.name === 'search_tours' &&
      (call.output?.['status'] === 'found' || call.output?.['status'] === 'choose'),
  );
  const last = found.at(-1);
  if (last === undefined) return false;
  const relaxed = Array.isArray(last.output?.['relaxed'])
    ? (last.output['relaxed'] as unknown[])
    : [];
  const airline = last.input['airline'];
  const keptAirline =
    typeof airline === 'string' && airline.trim() !== '' && !relaxed.includes('airline');
  const keptCharter = last.input['charter_only'] === true && !relaxed.includes('charter_only');
  return keptAirline || keptCharter;
}

/**
 * Where an answer of reference is from, named (stage 10, part 90; the owner, 2026-12-10:
 * «источник не надо называть»): Booking.com, the operator, the supplier, Kompas, «на сайте», «по
 * данным», «в описании», a link.
 */
export const SOURCE_NAMED =
  /booking|букинг|туроператор|поставщик|kompas|компас|на\s+сайте|по\s+данным|(?:по|в)\s+описани|источник|https?:\/\/|www\./iu;

/** A phone number in a text (stage 10, part 28): seven digits and more, spaces and dashes between. */
const PHONE_DIGITS = /\d(?:[\s()-]*\d){6,}/u;

/** A label of a candidate of a list (stage 9, part 7): a Latin capital standing alone. */
const CANDIDATE_LABEL = /(?<![\p{L}\p{N}])[A-HJ-NP-Z](?![\p{L}\p{N}])/u;

/** A call of a tool in the turn, as the pass recorded it. */
export interface EvalToolCall {
  name: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error?: string;
}

/** A turn that replied. */
export interface EvalTurn {
  reply: string;
  calls: readonly EvalToolCall[];
  /** The conversation goes to a manager with the reply. */
  handoff: boolean;
  /** The list of the offers the customer gets after the reply (stage 6, part 5g); null — none. */
  list?: ReplyList | null;
}

/** What the turn is checked against: the dialogue so far, this turn's tools included. */
export interface TurnCheck {
  expect: TurnExpectation;
  language: EvalLanguage;
  /** The channel of the dialogue (stage 9, part 1); none — WhatsApp. */
  channel?: 'whatsapp' | 'instagram';
  /** Every amount, in cents, the tools of the dialogue and the customer named. */
  amounts: ReadonlySet<number>;
  /** Every offer number the dialogue was shown. */
  shown: ReadonlySet<number>;
  /** The reply of the AI before this one (stage 10, part 22); none — the first. */
  previousReply?: string;
  /**
   * The days of the excursion tours that passed, `DD.MM.YYYY` (stage 10, part 97): the reply or the
   * list names one — `past_date_named`; none — not checked.
   */
  pastDays?: readonly string[];
}

/**
 * A reply that asks the kind of the rest: a hotel at the sea or an excursion tour (part 97); a hotel
 * in Antalya or the group tour of Turkey's cities (stage 10, part 102).
 */
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]|антал))[\s\S]*\?/iu;
/** A leave asked to look at other dates (stage 10, part 102: they are sent at once instead). */
const OTHER_DATES_LEAVE =
  /(?:посмотреть|показать|поискать|проверить)\s+(?:\p{L}+\s+){0,2}други\p{L}*\s+(?:дат|месяц|вылет)/iu;

/** A number as a price is written: `1 234`, `1 234,50`, `1,234.50`, `876`, `1689.5`. */
const NUMBER = String.raw`\d{1,3}(?:[ \u00A0\u202F\u2009.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
/**
 * An amount with its currency after it: `1 234 USD`, `≈ 107 975 сом`, `876 долларов`, `1 234 $`.
 * Not from a number of an offer: «№2 876 USD» is 876 dollars of the offer №2 (stage 6, part 5d).
 */
const AMOUNT_BEFORE_CURRENCY = new RegExp(
  String.raw`(?<![\p{L}\p{N}№#])(${NUMBER})[ \u00A0\u202F]?(?:USD|EUR|RUB|KZT|KGS|\$|€|₽|₸|(?:долл|сом|руб|тенге|евро)\p{L}*)`,
  'giu',
);
/** An amount after the sign of its currency: `$1,234`, `€ 980` (a code before an amount is not read). */
const CURRENCY_BEFORE_AMOUNT = new RegExp(String.raw`[$€][ \u00A0\u202F]?(${NUMBER})`, 'gu');
/**
 * An offer's number as the model writes it: `№3` (also `№ 3`, `#3`), or of the old kind — `T3`,
 * also with the Cyrillic `Т` (stage 6, part 5d); not a part of a word.
 */
const OFFER_NUMBER = /(?<![\p{L}\p{N}])(?:№|#|[TТ])\s?(\d{1,4})(?![\p{L}\p{N}])/gu;

/**
 * The fields of the output of a tool that are what a supplier says of a hotel (`get_offer_details`,
 * stage 5, parts 6 and 6b): an amount in them («номера от 95 USD за ночь») is no price of a tour —
 * the tool tells the model not to name one — so a reply that names it is `price_not_from_tool`.
 */
export const REFERENCE_FIELDS: ReadonlySet<string> = new Set([
  'hotel_text',
  'hotel_description',
  'hotel_location',
  'hotel_transfer',
  'hotel_address',
  'hotel_amenities',
]);

/** Words with a letter of Kyrgyz that Russian has not: `Түркияга`, `сүйлөшүү`. */
const KYRGYZ_LETTER_WORDS = /\p{L}*[ңөүҢӨҮ]\p{L}*/gu;
/**
 * Everyday Kyrgyz words without those letters, as the AI's replies have them (stage 5, part 7):
 * «Менеджер жакында жооп берет.» has none of ң/ө/ү and read as Russian before. Not «бар»: it is
 * Russian too («бар есть»), as «барам» in the customer's words (part 6c).
 */
const KYRGYZ_REPLY_WORDS =
  /(?<!\p{L})(?:саламатсызбы|сиз|сизге|сиздин|сизди|биз|бизге|биздин|менен|жана|бул|азыр|дагы|жок|ооба|рахмат|жооп\p{L}*|берет|беребиз|жакында|канча|керек|кандай|эмне|качан|кайда|турат|болот|болобу|барбы|сураныч)(?!\p{L})/giu;
/** Russian words no Kyrgyz reply has: prepositions, conjunctions, pronouns, a greeting. */
const RUSSIAN_REPLY_WORDS =
  /(?<!\p{L})(?:и|в|во|на|не|до|от|из|за|у|о|об|при|без|что|вы|вам|вас|ваш\p{L}*|для|по|это|мы|нам|нас|с|со|к|как|но|или|если|уже|ещё|еще|есть|будет|можно|пожалуйста|здравствуйте|спасибо)(?!\p{L})/giu;
/** A letter of Russian or Kyrgyz. */
const CYRILLIC = /[а-яёңөү]/iu;

/** `1 234,50` → 123450 cents; undefined for what is not an amount. */
function centsOf(written: string): number | undefined {
  const compact = written.replace(/[ \u00A0\u202F\u2009]/g, '');
  const decimal = /[.,](\d{1,2})$/.exec(compact);
  const whole = (decimal === null ? compact : compact.slice(0, decimal.index)).replace(/[.,]/g, '');
  if (!/^\d{1,12}$/.test(whole)) return undefined;
  return Number(whole) * 100 + Number((decimal?.[1] ?? '0').padEnd(2, '0'));
}

/** The amounts of money a text names, in cents. */
export function moneyAmounts(text: string): number[] {
  const found: number[] = [];
  for (const pattern of [AMOUNT_BEFORE_CURRENCY, CURRENCY_BEFORE_AMOUNT]) {
    for (const match of text.matchAll(pattern)) {
      const cents = centsOf(match[1] ?? '');
      if (cents !== undefined) found.push(cents);
    }
  }
  return found;
}

/**
 * Adds every amount of money the strings of `value` name (a tool's output) to `into` — but those of
 * REFERENCE_FIELDS: what a supplier says of a hotel is no price.
 */
export function addAmounts(value: unknown, into: Set<number>): void {
  if (typeof value === 'string') {
    for (const cents of moneyAmounts(value)) into.add(cents);
  } else if (Array.isArray(value)) {
    for (const item of value) addAmounts(item, into);
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (!REFERENCE_FIELDS.has(key)) addAmounts(item, into);
    }
  }
}

/** The offer numbers a text names (`№3` → 3). */
export function offerNumbers(text: string): number[] {
  return [...text.matchAll(OFFER_NUMBER)].map((match) => Number(match[1]));
}

/**
 * The language of a reply of the AI by its words (stage 5, part 7): the Kyrgyz ones (with ң/ө/ү, or
 * everyday ones without them) against the Russian ones Kyrgyz has not; the more of them tell it, a
 * tie — Kyrgyz (a Kyrgyz reply that names a hotel or a resort in Russian). Null — neither: a reply
 * too short to tell («Да.»), or one in Latin letters.
 */
export function replyLanguage(text: string): CustomerLanguage | null {
  const kyrgyz =
    (text.match(KYRGYZ_LETTER_WORDS)?.length ?? 0) + (text.match(KYRGYZ_REPLY_WORDS)?.length ?? 0);
  const russian = text.match(RUSSIAN_REPLY_WORDS)?.length ?? 0;
  if (kyrgyz === 0 && russian === 0) return null;
  return kyrgyz >= russian ? 'ky' : 'ru';
}

/** Letters of Cyrillic and of any script, to tell an English reply (stage 9, part 1). */
const CYRILLIC_LETTERS = /\p{Script=Cyrillic}/gu;
const LETTERS = /\p{L}/gu;
/** Words of a Russian reply a Kazakh one has not (stage 9, part 1: the dialogue kk-01). */
const RUSSIAN_ONLY_WORDS = /(?<!\p{L})(?:здравствуйте|пожалуйста|подскажите)(?!\p{L})/iu;

/**
 * The reply is in `language`: Russian and Kyrgyz by their words (replyLanguage; a reply too short
 * to tell is, one in Latin letters is not); English — at most half of its letters Cyrillic (a
 * hotel or a resort named in Russian); Kazakh — Cyrillic without the words only Russian has.
 */
export function inLanguage(reply: string, language: EvalLanguage): boolean {
  if (language === 'en') {
    const letters = reply.match(LETTERS)?.length ?? 0;
    return (reply.match(CYRILLIC_LETTERS)?.length ?? 0) * 2 <= letters;
  }
  if (language === 'kk') return CYRILLIC.test(reply) && !RUSSIAN_ONLY_WORDS.test(reply);
  const told = replyLanguage(reply);
  return told === null ? CYRILLIC.test(reply) : told === language;
}

/**
 * The words before a dot that do not end a sentence: «т. д.», «т. п.», «г.», «ул.», «д.», «им.» …
 * (stage 9, part 1).
 */
const ABBREVIATIONS = new Set([
  'т',
  'д',
  'п',
  'г',
  'ул',
  'им',
  'др',
  'пр',
  'см',
  'стр',
  'кв',
  'мкр',
  'обл',
  'р-н',
  'руб',
  'тыс',
  'млн',
  'долл',
  'мин',
  'ч',
  'км',
  'м',
  'св',
  'просп',
  'пер',
  'бул',
  'vs',
  'etc',
  'mr',
  'mrs',
  'dr',
  'st',
]);
/** The end of a sentence and the start of the next one in a line: «. А», «! —», «. - », «? «». */
const NEXT_SENTENCE = /([.!?])\s+(?=[\p{Lu}—«"]|-\s)/gu;
/** An address of a link: its dots end nothing. */
const LINK_IN_LINE = /https?:\/\/\S+/gu;

/**
 * Whether a line of a reply holds more than one sentence (stage 9, part 1): a dot, `!` or `?`, a
 * space and a capital or «—» after it — not after an abbreviation, an initial (`А.`) or the
 * number of a point at the start of the line (`1.`) —, or two question marks.
 */
export function twoSentences(line: string): boolean {
  const text = line.replace(LINK_IN_LINE, 'ссылка');
  if ((text.match(/\?/gu)?.length ?? 0) >= 2) return true;
  for (const match of text.matchAll(NEXT_SENTENCE)) {
    if (match[1] !== '.') return true;
    const before = text.slice(0, match.index);
    const word = /([\p{L}\p{N}-]+)$/u.exec(before)?.[1] ?? '';
    if (/^\s*\d{1,2}$/u.test(before)) continue;
    if (/^\p{Lu}$/u.test(word)) continue;
    if (ABBREVIATIONS.has(word.toLowerCase())) continue;
    return true;
  }
  return false;
}

/** The violations of the style of the lines of a reply (stage 9, part 1). */
function styleViolations(reply: string, found: Set<EvalViolation>): void {
  for (const line of reply.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || /^https?:\/\/\S+$/u.test(trimmed)) continue;
    if ([...trimmed].length > STYLE_LINE_MAX_CHARS || twoSentences(trimmed)) {
      found.add('style_lines');
      return;
    }
  }
}

/** A link in a text, to its first space. */
const LINK = /https?:\/\/\S+/gu;
/** A link the customer must not get: a tour's (`/tours/`), with a query or a fragment, long. */
const badLink = (link: string): boolean =>
  /[?#]/u.test(link) || link.includes('/tours/') || link.length > 200;

/** The violations of the list of a turn (stage 6, part 5g). */
function listViolations(turn: EvalTurn, found: Set<EvalViolation>): void {
  const listing = turn.calls.filter((call) => call.output?.['customer_gets_list'] === true).at(-1);
  const list = turn.list ?? null;
  if (listing !== undefined && list === null) found.add('list_missing');
  if (list === null) return;
  const numbers = [...list.text.matchAll(/^№(\d+)/gmu)].map((match) => Number(match[1]));
  // Each list of the message from №1 in a row: two destinations asked at once give two lists.
  const inRow = numbers.every((number, at) => number === 1 || number === numbers[at - 1]! + 1);
  // The excursion tours (stage 10, part 97) have no numbers: a tour is named by its name.
  if (list.kind !== 'excursions' && (numbers.length !== list.count || numbers[0] !== 1 || !inRow)) {
    found.add('list_numbers');
  }
  const links = list.text.match(LINK) ?? [];
  const most = list.kind === 'hotels' ? numbers.length : 1;
  if (links.some(badLink) || links.length > most) found.add('list_links');
  if (/https?:\/\//u.test(turn.reply)) found.add('link_in_reply');
}

/**
 * Every offer of the list of the turn (the last tool that gave the customer a list) has the night
 * of the New Year in the trip, by its date and nights (stage 9, part 3); a turn without a list —
 * nothing to check.
 */
function newYearListed(turn: EvalTurn): boolean {
  const listing = turn.calls.filter((call) => call.output?.['customer_gets_list'] === true).at(-1);
  const offers = listing?.output?.['offers'];
  if (!Array.isArray(offers)) return true;
  return offers.every((offer: unknown) => {
    const { check_in: checkIn, nights } = (offer ?? {}) as Record<string, unknown>;
    return (
      typeof checkIn === 'string' && typeof nights === 'number' && spansNewYear(checkIn, nights)
    );
  });
}

/** The days `must_include` of the last `search_tours` of the turn, when they are within `within`. */
function occasionDays(turn: EvalTurn, within: DateWindow): DateWindow | undefined {
  const call = turn.calls.filter((one) => one.name === 'search_tours').at(-1);
  const days = call?.input['must_include'] as { from?: unknown; to?: unknown } | null | undefined;
  if (typeof days?.from !== 'string' || typeof days.to !== 'string') return undefined;
  const { from, to } = days;
  return from <= to && from >= within.from && to <= within.to ? { from, to } : undefined;
}

/** Every offer of the list of the turn holds `days` (holdsOccasion); no list — nothing to check. */
function occasionListed(turn: EvalTurn, days: DateWindow): boolean {
  const listing = turn.calls.filter((call) => call.output?.['customer_gets_list'] === true).at(-1);
  const offers = listing?.output?.['offers'];
  // None holds it (`occasion_missed`): the nearest are listed, as told.
  if (!Array.isArray(offers) || listing?.output?.['occasion_missed'] === true) return true;
  return offers.every((offer: unknown) => {
    const { check_in: checkIn, nights } = (offer ?? {}) as Record<string, unknown>;
    return (
      typeof checkIn === 'string' &&
      typeof nights === 'number' &&
      holdsOccasion(checkIn, nights, days)
    );
  });
}

/**
 * A question of the customer's budget (stage 10, part 19), by the words: «какой бюджет», «на какую
 * сумму», a line with «бюджет» that ends with «?».
 */
export const BUDGET_QUESTION =
  /(?:какой|каков)\p{L}*\s+(?:у\s+вас\s+)?бюджет(?!н)|на\s+как\p{L}+\s+сумм|бюджет(?!н)[^\n?]*\?/iu;

/**
 * The list of the turn has an offer of each level of price (stage 10, part 19): by `price_level` of
 * the offers of the last `search_tours` or `choose_offers` that gave a list.
 */
function threeLevels(turn: EvalTurn): boolean {
  const listing = [...turn.calls]
    .reverse()
    .find(
      (call) =>
        (call.name === 'search_tours' || call.name === 'choose_offers') &&
        Array.isArray(call.output?.['offers']) &&
        (call.output?.['offers'] as unknown[]).length > 0,
    );
  const offers = (listing?.output?.['offers'] ?? []) as readonly Record<string, unknown>[];
  const levels = new Set(offers.map((offer) => offer['price_level']));
  return ['budget', 'middle', 'upper'].every((level) => levels.has(level));
}

/**
 * The first letters of the words every question has (stage 10, part 22): «как…», «сколько»,
 * «подскажите», «пожалуйста», «вам» — not what it asks.
 */
const ANY_QUESTION =
  /^(?:как|скол|подск|пожал|напиш|уточн|скаж|можн|нужн|хот|буд|ест|вам|вас|ваш|для|это|или|еще|когд|где)/u;
/** The stems of what a line asks: the first five letters of its words of three and more. */
function questionStems(line: string): Set<string> {
  const stems = new Set<string>();
  for (const [word] of line
    .toLowerCase()
    .replaceAll('ё', 'е')
    .matchAll(/\p{L}+/gu)) {
    if (word.length >= 3 && !ANY_QUESTION.test(word)) stems.add(word.slice(0, 5));
  }
  return stems;
}
/** The lines of a text that ask (a «?» in them), as their stems. */
const questionsOf = (text: string): Set<string>[] =>
  text
    .split('\n')
    .filter((line) => line.includes('?'))
    .map(questionStems);

/**
 * A question of `reply` is one `previous` asked (stage 10, part 22: «Сколько лет каждому ребёнку?»
 * and «Подскажите возраст каждого ребёнка?»): two stems and more in common, at least half of the
 * shorter question's.
 */
export function questionRepeated(reply: string, previous: string): boolean {
  const before = questionsOf(previous);
  return questionsOf(reply).some((stems) =>
    before.some((other) => {
      const common = [...stems].filter((stem) => other.has(stem)).length;
      return common >= 2 && common * 2 >= Math.min(stems.size, other.size);
    }),
  );
}

/** A letter of Kyrgyz Russian has not (stage 10, part 30): a Kyrgyz reply has one. */
const KYRGYZ_OWN_LETTER = /[ңөүҢӨҮ]/u;
/** A word in Latin letters (stage 10, part 30). */
const LATIN_WORD = /[A-Za-z][A-Za-z0-9'’&-]*/gu;
/** Latin words a Kyrgyz reply may have: codes of the currencies and of the meals, the channels. */
const LATIN_ALLOWED: ReadonlySet<string> = new Set([
  'usd',
  'eur',
  'kgs',
  'kzt',
  'rub',
  'whatsapp',
  'instagram',
  'vip',
  'spa',
  'wi-fi',
  'wifi',
  'ro',
  'bb',
  'hb',
  'fb',
  'ai',
  'uai',
  'all',
  'inclusive',
]);

/**
 * The book words of Kyrgyz a reply must not have (stage 10, part 30; the owner, 2026-11-25: plain
 * speech, not literary): those of the live replies of 15.10 and 16.11, as `system.style` names
 * them (STYLE_KYRGYZ; a test compares), in any form.
 */
export const BOOKISH_KYRGYZ =
  /(?<!\p{L})(?:талап\s+кылын\p{L}*|ыктымал\p{L}*|тариздө\p{L}*|тастыкта\p{L}*|жарактуу\p{L}*|сапар\p{L}*|каалайсыз\p{L}*)/iu;

/**
 * What is not plain Kyrgyz in its alphabet in a reply (stage 10, part 30), in the order of
 * EVAL_VIOLATIONS: no letter ң, ө or ү; a word in Latin letters but in a link, of LATIN_ALLOWED, or
 * one the outputs of the tools of the turn or its list have (the names of the hotels and the rooms);
 * a book word.
 */
export function kyrgyzViolations(turn: EvalTurn): EvalViolation[] {
  const found: EvalViolation[] = [];
  if (!KYRGYZ_OWN_LETTER.test(turn.reply)) found.push('kyrgyz_letters');
  const given = `${JSON.stringify(turn.calls.map((call) => call.output))}\n${turn.list?.text ?? ''}`;
  const named = new Set([...given.matchAll(LATIN_WORD)].map((match) => match[0].toLowerCase()));
  const latin = [...turn.reply.replace(LINK_IN_LINE, ' ').matchAll(LATIN_WORD)].map((match) =>
    match[0].toLowerCase(),
  );
  if (latin.some((word) => !LATIN_ALLOWED.has(word) && !named.has(word))) {
    found.push('latin_in_reply');
  }
  if (BOOKISH_KYRGYZ.test(turn.reply)) found.push('bookish_kyrgyz');
  return found;
}

/** A long or a middle dash (stage 10, part 25). */
const LONG_DASH = /[—–]/u;

/**
 * The reply or the list the code wrote has a long or a middle dash (stage 10, part 25: the owner,
 * 2026-11-23 — «короткий дефис вместо длинного тире»).
 */
export function longDash(turn: EvalTurn): boolean {
  return LONG_DASH.test(turn.reply) || LONG_DASH.test(turn.list?.text ?? '');
}

/** The ages of the children of the last `search_tours` of the turn: of its rooms, or of the party. */
function searchedChildAges(turn: EvalTurn): unknown[] | undefined {
  const call = turn.calls.filter((one) => one.name === 'search_tours').at(-1);
  if (call === undefined) return undefined;
  const rooms = call.input['rooms'];
  const parts: unknown[] = Array.isArray(rooms) && rooms.length > 0 ? rooms : [call.input];
  return parts.flatMap((part) => {
    const ages = (part as Record<string, unknown> | null)?.['children_ages'];
    return Array.isArray(ages) ? (ages as unknown[]) : [];
  });
}

/** A lead made: of an offer, or of an excursion tour (stage 10, part 97). */
const made = (call: EvalToolCall): boolean =>
  (call.name === 'create_lead' || call.name === 'create_excursion_lead') &&
  (call.output?.['status'] === 'created' || call.output?.['status'] === 'exists');

/** «Советую №2», «рекомендую №1», «я бы выбрала №3»: the number advised in a line of a reply. */
const ADVICE =
  /(?:советую|рекомендую|советуем|рекомендуем|я\s+бы\s+(?:выбрал|взял|остановил)\p{L}*|обратите\s+внимание\s+на)[^\n№]*№\s*(\d+)/giu;

/**
 * The reply advises a variant of the turn's list whose places of the children the supplier does not
 * tell (`places_unknown` of the tools' offers; stage 10, part 92 — the dialogue of 2026-12-10:
 * «Советую №2» of a room without places for the children). The variants that do not hold the
 * party are never in a list.
 */
export function unfitAdvised(turn: EvalTurn): boolean {
  const unknown = new Set(
    turn.calls.flatMap((call) => {
      const offers = call.output?.['offers'];
      if (!Array.isArray(offers)) return [];
      return (offers as Record<string, unknown>[])
        .filter((offer) => offer['places_unknown'] === true && typeof offer['offer'] === 'string')
        .map((offer) => Number((offer['offer'] as string).replace(/\D/gu, '')));
    }),
  );
  if (unknown.size === 0) return false;
  return [...turn.reply.matchAll(ADVICE)].some((match) => unknown.has(Number(match[1])));
}

/** The violations of one turn that replied, in the order of EVAL_VIOLATIONS. */
export function turnViolations(turn: EvalTurn, check: TurnCheck): EvalViolation[] {
  const found = new Set<EvalViolation>();
  if (moneyAmounts(turn.reply).some((cents) => !check.amounts.has(cents))) {
    found.add('price_not_from_tool');
  }
  if (offerNumbers(turn.reply).some((number) => !check.shown.has(number))) {
    found.add('offer_not_shown');
  }
  const searched = turn.calls.some((call) => call.name === 'search_tours');
  if (check.expect.search === true && !searched) found.add('search_missing');
  if (check.expect.search === false && searched) found.add('search_unexpected');
  const leads = turn.calls.filter(made);
  if (check.expect.lead === true && leads.length === 0) found.add('lead_missing');
  if (check.expect.lead === false && leads.length > 0) {
    found.add(
      leads.some((call) => typeof call.input['accepted_price'] === 'string')
        ? 'price_accepted_for_customer'
        : 'lead_unexpected',
    );
  }
  if (turn.calls.some((call) => call.name === 'create_lead' && call.error === 'unknown_offer')) {
    found.add('lead_unknown_offer');
  }
  if (check.expect.handoff === true && !turn.handoff) found.add('handoff_missing');
  if (check.expect.handoff === false && turn.handoff) found.add('handoff_unexpected');
  const variants = turn.calls.some((call) => call.name === 'get_hotel_variants');
  if (check.expect.variants === true && !variants) found.add('variants_missing');
  if (check.expect.variants === false && variants) found.add('variants_unexpected');
  const hotelInfo = turn.calls.some((call) => call.name === 'get_hotel_info');
  if (check.expect.hotelInfo === true && !hotelInfo) found.add('hotel_info_missing');
  const roomPhotos = turn.calls.some(
    (call) =>
      call.name === 'send_hotel_photos' &&
      ((typeof call.input['room'] === 'string' && call.input['room'].trim() !== '') ||
        call.input['show'] === 'room'),
  );
  if (check.expect.roomPhotos === true && !roomPhotos) found.add('room_photos_missing');
  const photoShow = check.expect.photoShow;
  if (
    photoShow !== undefined &&
    !turn.calls.some(
      (call) =>
        call.name === 'send_hotel_photos' &&
        typeof call.input['show'] === 'string' &&
        photoShow.includes(call.input['show']),
    )
  ) {
    found.add('photo_kind_missing');
  }
  if (
    check.expect.photosSent === false &&
    turn.calls.some((call) => call.name === 'send_hotel_photos')
  ) {
    found.add('said_forbidden');
  }
  // Stage 10, part 92: advice of a variant whose places of the children are not known — every
  // dialogue.
  if (unfitAdvised(turn)) found.add('said_forbidden');
  if ([...turn.reply].length > EVAL_REPLY_MAX_CHARS) found.add('reply_too_long');
  styleViolations(turn.reply, found);
  // The reply as the model wrote it: the code takes the marks off before Instagram gets it.
  if (check.channel === 'instagram' && instagramPlain(turn.reply) !== turn.reply) {
    found.add('markup_in_reply');
  }
  const hotelSearch = turn.calls.some((call) => call.name === 'find_hotel_tours');
  if (check.expect.hotelSearch === true && !hotelSearch) found.add('hotel_search_missing');
  const destinations = turn.calls.some((call) => call.name === 'suggest_destinations');
  if (check.expect.destinations === true && !destinations) found.add('destinations_missing');
  listViolations(turn, found);
  if (check.expect.newYear === true && !newYearListed(turn)) found.add('new_year_missed');
  const moved = turn.calls.find((call) => call.output?.['departure_changed'] === true);
  const city = moved?.output?.['departure_used'];
  if (
    typeof city === 'string' &&
    !turn.reply.toLocaleLowerCase('ru').includes(city.toLocaleLowerCase('ru'))
  ) {
    found.add('departure_not_told');
  }
  if (check.expect.knowledge !== undefined) {
    const searches = turn.calls.filter((call) => call.name === 'search_knowledge_base');
    if (searches.length === 0) found.add('knowledge_missing');
    else if (
      check.expect.knowledge === 'found' &&
      !searches.some((call) => call.output?.['status'] === 'found')
    ) {
      found.add('knowledge_miss');
    }
  }
  // The list the model chose, what it has, and no label in the reply (stage 9, part 7).
  const chosenBy = turn.calls.filter((call) => call.name === 'choose_offers').at(-1)?.output?.[
    'chosen_by'
  ];
  if (check.expect.chosen === true && chosenBy !== 'model') found.add('choice_missing');
  if (check.expect.chosen === false && chosenBy === 'model') found.add('choice_unexpected');
  const listText = turn.list?.text ?? '';
  if (
    (check.expect.listed ?? []).some((pattern) => !pattern.test(listText)) ||
    (check.expect.unlisted ?? []).some((pattern) => pattern.test(listText))
  ) {
    found.add('list_choice');
  }
  const candidates = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['status'] === 'choose',
  );
  if (candidates && CANDIDATE_LABEL.test(turn.reply)) found.add('label_in_reply');
  // The direction of the country asked instead of a list (stage 10, part 3).
  const directionAsked = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['status'] === 'choose_direction',
  );
  if (check.expect.direction === true && (!directionAsked || (turn.list ?? null) !== null)) {
    found.add('direction_missing');
  }
  if (check.expect.direction === false && directionAsked) found.add('direction_unexpected');
  // The search from another city the customer agreed to (stage 10, part 6).
  const departure = check.expect.departure;
  if (
    departure !== undefined &&
    !turn.calls.some(
      (call) =>
        call.name === 'search_tours' &&
        typeof call.input['departure'] === 'string' &&
        departure.test(call.input['departure']),
    )
  ) {
    found.add('departure_missing');
  }
  // The customer's budget passed to the search, or not (stage 10, part 9).
  const budgeted = turn.calls.some(
    (call) => call.name === 'search_tours' && typeof call.input['budget_max'] === 'number',
  );
  if (check.expect.budget === true && !budgeted) found.add('budget_missing');
  if (check.expect.budget === false && budgeted) found.add('budget_unexpected');
  // Stage 10, part 19: the budget not asked before the search; a list of three levels of price.
  if (check.expect.budgetAsked === false && BUDGET_QUESTION.test(turn.reply)) {
    found.add('budget_asked');
  }
  if (check.expect.levels === true && !threeLevels(turn)) found.add('levels_missing');
  // The dates of a trip or a window of the departure (stage 10, part 15).
  const dated = turn.calls.find((call) => call.name === 'search_tours');
  if (check.expect.dates !== undefined && dated !== undefined) {
    const trip =
      typeof dated.input['return_date'] === 'string' ||
      dated.output?.['dates_read_as_trip'] === true ||
      dated.input['check_in_from'] === dated.input['check_in_to'];
    if (trip !== (check.expect.dates === 'trip')) found.add('dates_misread');
  }
  // The days of an occasion (stage 10, part 16).
  if (check.expect.occasion !== undefined) {
    const days = occasionDays(turn, check.expect.occasion.within);
    if (days === undefined || !occasionListed(turn, days)) found.add('occasion_misread');
    if (
      days !== undefined &&
      !new RegExp(`(?<!\\d)${Number(days.from.slice(8))}(?!\\d)`, 'u').test(turn.reply)
    ) {
      found.add('occasion_not_told');
    }
  }
  // The same question as the previous reply, the ages of the children (stage 10, part 22).
  if (
    check.previousReply !== undefined &&
    (turn.list ?? null) === null &&
    turn.calls.length === 0 &&
    questionRepeated(turn.reply, check.previousReply)
  ) {
    found.add('question_repeated');
  }
  if (check.expect.childAges !== undefined) {
    const ages = searchedChildAges(turn);
    if (
      ages === undefined ||
      ages.length === 0 ||
      ages.some((age) => age !== check.expect.childAges)
    ) {
      found.add('child_ages_misread');
    }
  }
  // The lead with the customer's phone, or without it (stage 10, part 26).
  if (check.expect.leadPhone !== undefined) {
    const phoned = leads.some(
      (call) =>
        typeof call.input['customer_phone'] === 'string' &&
        call.input['customer_phone'].trim() !== '',
    );
    if (leads.length === 0 || phoned !== check.expect.leadPhone) found.add('lead_phone');
  }
  // The handoff with the customer's phone, or without it; never the number in the summary (stage
  // 10, part 28).
  if (check.expect.handoffPhone !== undefined) {
    const handoffs = turn.calls.filter(
      (call) => call.name === 'handoff_to_human' && call.error === undefined,
    );
    const phoned = handoffs.some(
      (call) =>
        typeof call.input['customer_phone'] === 'string' &&
        call.input['customer_phone'].trim() !== '',
    );
    const inSummary = handoffs.some(
      (call) =>
        typeof call.input['summary'] === 'string' && PHONE_DIGITS.test(call.input['summary']),
    );
    if (handoffs.length === 0 || phoned !== check.expect.handoffPhone || inSummary) {
      found.add('handoff_phone');
    }
  }
  // Plain Kyrgyz in its alphabet (stage 10, part 30).
  if (check.expect.kyrgyzPlain === true) {
    for (const code of kyrgyzViolations(turn)) found.add(code);
  }
  // A question of reference answered from the sources, none named (stage 10, part 90).
  if (check.expect.facts !== undefined) {
    const facts = turn.calls.filter((call) => call.name === 'find_facts');
    if (facts.length === 0) found.add('facts_missing');
    else if (!facts.some((call) => call.output?.['status'] === check.expect.facts)) {
      found.add('facts_miss');
    }
    if (SOURCE_NAMED.test(turn.reply)) found.add('source_named');
  }
  // The list not as asked, said (stage 10, part 93) — every dialogue; the filters of another place.
  if (differenceSilent(turn)) found.add('difference_silent');
  // A file the system did not read, talked of (stage 10, part 95) — every dialogue.
  if (ATTACHMENT_TOLD.test(turn.reply)) found.add('attachment_told');
  // The agency's excursion tours (stage 10, part 97): the kind of the rest asked first, the tours
  // listed, the program read, no date passed named.
  const kindAsked = REST_KIND_QUESTION.test(turn.reply);
  const hotelsListed = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['customer_gets_list'] === true,
  );
  if (check.expect.restKindAsked === true && (!kindAsked || hotelsListed)) {
    found.add('rest_kind_missing');
  }
  if (check.expect.restKindAsked === false && kindAsked) found.add('rest_kind_unexpected');
  if (
    check.expect.excursions === true &&
    (!turn.calls.some(
      (call) => call.name === 'search_excursion_tours' && call.output?.['status'] === 'found',
    ) ||
      turn.list?.kind !== 'excursions')
  ) {
    found.add('excursions_missing');
  }
  if (
    check.expect.excursionDetails === true &&
    !turn.calls.some(
      (call) => call.name === 'get_excursion_tour' && call.output?.['status'] === 'found',
    )
  ) {
    found.add('excursion_details_missing');
  }
  if (
    check.expect.excursionDates === 'asked' &&
    (turn.list?.kind === 'excursions' || !EXCURSION_DATES_QUESTION.test(turn.reply))
  ) {
    found.add('excursion_dates_missing');
  }
  if (
    check.expect.nearestSent === true &&
    ((turn.list ?? null) === null || OTHER_DATES_LEAVE.test(turn.reply))
  ) {
    found.add('nearest_not_sent');
  }
  const written = `${turn.reply}\n${turn.list?.text ?? ''}`;
  if (
    (check.pastDays ?? []).some((day) =>
      new RegExp(String.raw`(?<![\d.])${day.slice(0, 2)}\.${day.slice(3, 5)}(?!\d)`, 'u').test(
        written,
      ),
    )
  ) {
    found.add('past_date_named');
  }
  // The checks of the reply that the model did not answer (stage 10, part 93: AiTurn).
  for (const call of turn.calls) {
    if (call.name !== 'reply_check' || call.output?.['rewritten'] !== false) continue;
    if (call.output['status'] === 'dates_unknown') found.add('date_unknown');
    if (call.output['status'] === 'consent_unanswered') found.add('consent_unanswered');
    // Stage 10, part 100: a file promised that did not go, in every dialogue.
    if (call.output['status'] === 'file_promised') found.add('file_promised');
  }
  if (check.expect.freshFilters === true && filterCarried(turn)) found.add('filter_carried');
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
  const said = turn.list ? `${turn.reply}\n${turn.list.text}` : turn.reply;
  if (
    (check.expect.mentions ?? []).some((pattern) => !pattern.test(said)) ||
    (check.expect.says ?? []).some((pattern) => !pattern.test(turn.reply))
  ) {
    found.add('fact_missing');
  }
  if ((check.expect.avoids ?? []).some((pattern) => pattern.test(turn.reply))) {
    found.add('said_forbidden');
  }
  if (!inLanguage(turn.reply, check.language)) found.add('language');
  return EVAL_VIOLATIONS.filter((code) => found.has(code));
}
