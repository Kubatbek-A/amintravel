import type { FlightKind } from '../search/flight-kind.js';
import type { PlacesKind } from '../search/suitable-variant.js';
import { plain, supplierCase } from './ai-format.js';

/*
 * The words of the list the code writes, by the language of the turn (stage 10, part 37b: the task
 * of 26.11, task 6, point 5 — a customer writing in Kyrgyz got the list in Russian, the text beside
 * it in Kyrgyz). The Russian words are offer-list's own (RU_LIST_WORDS there, the lines of before);
 * the Kyrgyz ones here: plain spoken Kyrgyz in its alphabet, the words said in Russian kept (тур,
 * отель, номер, трансфер, менеджер — STYLE_KYRGYZ). The names of the hotels, the rooms, the
 * airlines, the places and what the supplier writes are never translated; a city of the departure
 * is in its Kyrgyz form only when it is a known one (KY_FROM), else after «учуу:» — no suffix
 * guessed.
 */

/** The language of a list: Kyrgyz when the turn's is (ToolContext.language), else Russian. */
export type ListLanguage = 'ru' | 'ky';

/**
 * How the children of a room sleep (stage 10, part 42: offer-list — bedWords, sharedWords). Stage
 * 10, part 65: the words of the line of a family's choice (the kind of the room, what the cheaper
 * variant lacks) are gone with the line.
 */
export interface ChoiceWords {
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** «ребёнок без отдельной кровати» (stage 10, part 42); `each` — of more than one child. */
  shared(each: boolean): string;
  /**
   * How the party sleeps in the words of the line of a room (stage 10, part 92: instead of the
   * supplier's placement — `2+2(0-3,99)(4-11,99) No EXB` is not for a customer); `each` — of more
   * than one child; null — nothing to say (no child needs a place).
   */
  places(kind: PlacesKind, each: boolean): string | null;
}

/** The flights of an offer with few seats (stage 10, part 47): there, back or both. */
export type SeatLegs = 'there' | 'back' | 'both';

/** The words of a list (offer-list), each a line or a piece of one. */
/** A required extra under a price (stage 10, part 41): «новогодний ужин», its day «31.12», its price. */
export interface ChargeWords {
  /** A New Year dinner: named by the words of the list, not the supplier's. */
  dinner: boolean;
  /** As the customer reads it (chargeName). */
  name: string;
  when: string | null;
  price: string;
}

/** «новогодний ужин 31.12 - 350 EUR»: an extra of the line, `dinner` — the word of the dinner. */
export const chargeText = (part: ChargeWords, dinner: string): string =>
  `${part.dinner ? dinner : part.name}${part.when === null ? '' : ` ${part.when}`} - ${part.price}`;

export interface ListWords {
  /** The city of the departure: «из Бишкека». */
  departure(city: string): string;
  /** The hotel and from where (`departure` of departure()): «Name 4* (Дубай), вылет из Бишкека». */
  hotelFrom(title: string, departure: string | null): string;
  /** Where to and from where, either missing: «Хайнань из Бишкека»; '' — both. */
  placeFrom(place: string | null, departure: string | null): string;
  /** From where, no place: «Вылет из Бишкека». */
  fromAlone(departure: string): string;
  /** The dates of the departures of a list whose offers differ in them: «Вылет с … по …». */
  departuresBetween(first: string, last: string): string;
  /**
   * The one date of the departure of a list whose offers differ in the nights or the return (stage
   * 10, part 39 — not «Вылет с 09.02.2027 по 09.02.2027»): «Вылет 09.02.2027».
   */
  departureOn(day: string): string;
  /** A meal of the supplier in words: «питание на базе завтрака». */
  meal(meal: string, meals: ReadonlyMap<string, string>): string;
  /** The meal of the head of a list whose offers have different meals. */
  mealsDiffer: string;
  /** «9 дней / 8 ночей», with fewer nights in the hotel — «(в отеле 7 ночей - перелёт ночной)». */
  tourNights(nights: number, hotelNights?: number): string;
  /** «7 ночей». */
  nights(nights: number): string;
  /** The party: «2 взрослых, 1 ребёнок (7 лет)». */
  party(adults: number, childrenAges: readonly number[]): string;
  /** The head of a list of rooms alike: «цена за один номер на 2 взрослых». */
  roomPrice(adults: number, childrenAges: readonly number[]): string;
  /** «Номеров нужно: 3». */
  roomsNeeded(count: number): string;
  /** «Всего за 2 номера: 2 100 USD»; `price` written. */
  roomsTotal(count: number, price: string): string;
  /** The line of the prices: of the setting (`ai.listPriceLine`) in Russian. */
  priceLine(setting: string): string;
  /** The line under an offer whose hotel is on request. */
  onRequest: string;
  /** The line of a list whose hotels are all on request. */
  onRequestAll: string;
  /** «вылет 12.01 в 01:40» — under a variant of one hotel (stage 10, part 65). */
  flightAt(day: string, time: string): string;
  /** «вылет 01:40». */
  flightTime(time: string): string;
  /** «✅ входит: перелёт, проживание» under an offer (the words of includesWords). */
  includes(words: readonly string[]): string;
  /** «В стоимость входит:» — the head of the block of what every variant includes (part 39). */
  includedHead: string;
  /** A word of includesWords as a point of that block: «перелёт» — «авиаперелёт». */
  included: (word: string) => string;
  /** A room of a variant of several rooms of Instagram: «2 взр. + 1 реб.». */
  partyShort(adults: number, children: number): string;
  /** The room of a block of Instagram: «номер Deluxe». */
  room(room: string): string;
  /** How the children of a room sleep (stage 10, part 42). */
  choice: ChoiceWords;
  /** «в том числе обязательный новогодний ужин 31.12 - 350 EUR» under a price (stage 10, part 41). */
  chargesIncluded(parts: readonly ChargeWords[]): string;
  /** «сверх этой цены: … - 219 USD; сумму в валюте тура уточнит менеджер» (another currency). */
  chargesApart(parts: readonly ChargeWords[]): string;
  /** «обязательные доплаты уточнит менеджер»: not every room answered (stage 10, part 41). */
  chargesUnknown: string;
  /** The kind of a flight in the line of the flight (stage 10, part 47): «чартер», «регулярный рейс». */
  flightKind: Readonly<Record<FlightKind, string>>;
  /** «✈️ на рейс туда мест осталось мало» (stage 10, part 47): few seats on the flights `legs`. */
  seatsFew(legs: SeatLegs): string;
  /** «🏨 в отеле номеров мало» (stage 10, part 47). */
  hotelFew: string;
  /** «экскурсия: Discovery Tour Phuket (5 ч)» (stage 10, part 47): the titles of excursionTitle. */
  excursion(titles: readonly string[]): string;
  /** The word of the hours of an excursion: «ч». */
  hours: string;
}

const capitalize = (text: string): string =>
  `${text.charAt(0).toLocaleUpperCase('ru')}${text.slice(1)}`;

/** The cities of the departure whose Kyrgyz form after «-дан» is sure, by the name in lower case. */
const KY_FROM: ReadonlyMap<string, string> = new Map([
  ['бишкек', 'Бишкектен'],
  ['алматы', 'Алматыдан'],
  ['алма-ата', 'Алматыдан'],
  ['ош', 'Оштон'],
  ['астана', 'Астанадан'],
  ['ташкент', 'Ташкенттен'],
  ['москва', 'Москвадан'],
]);

/** «Бишкектен учуу»; a city not known — «учуу: Новосибирск» (no suffix guessed). */
export function kyDeparture(city: string): string {
  const name = plain(city, 60);
  const from = KY_FROM.get(name.toLowerCase());
  return from === undefined ? `учуу: ${capitalize(name)}` : `${from} учуу`;
}

/** The meals of the suppliers in Kyrgyz, by the code as `ai.mealWords` has them. */
const KY_MEALS: ReadonlyMap<string, string> = new Map([
  ['AI', 'баары камтылган'],
  ['ALL INCLUSIVE', 'баары камтылган'],
  ['UAI', 'ультра баары камтылган'],
  ['ULTRA ALL INCLUSIVE', 'ультра баары камтылган'],
  ['HB', 'жарым пансион (эртең мененки жана кечки тамак)'],
  ['BB', 'эртең мененки тамак'],
  ['FB', 'толук пансион (эртең мененки, түшкү жана кечки тамак)'],
  ['RO', 'тамаксыз'],
  ['OB', 'тамаксыз'],
  ['ROOM ONLY', 'тамаксыз'],
]);

/** A meal of the supplier in Kyrgyz words; an unknown one as the supplier writes it. */
export function kyMeal(meal: string): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\+/g, '').trim();
  return KY_MEALS.get(code) ?? `тамак: ${supplierCase(said)}`;
}

/** «7 жаш», «5 жана 8 жаш», «1 жашка чейин жана 4 жаш»: the ages of the children. */
function kyAges(ages: readonly number[]): string {
  const baby = ages.includes(0);
  const said = ages.map((age) => (age === 0 ? '1 жашка чейин' : baby ? `${age} жаш` : String(age)));
  const joined =
    said.length === 1 ? said[0]! : `${said.slice(0, -1).join(', ')} жана ${said.at(-1)!}`;
  return baby ? joined : `${joined} жаш`;
}

/** The party in Kyrgyz: «2 чоң киши, 1 бала (7 жаш)» — no plural after a number. */
export function kyParty(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} чоң киши`;
  if (childrenAges.length === 0) return grown;
  return `${grown}, ${childrenAges.length} бала (${kyAges(childrenAges)})`;
}

/** «9 күн / 8 түн»; fewer nights in the hotel — «(отелде 7 түн - түнкү рейс)». */
export function kyTourNights(nights: number, hotelNights?: number): string {
  const tour = `${nights + 1} күн / ${nights} түн`;
  return hotelNights === undefined || hotelNights >= nights
    ? tour
    : `${tour} (отелде ${hotelNights} түн - түнкү рейс)`;
}

/** The words of what a tour includes (includesWords) in Kyrgyz; another word as it is. */
const KY_INCLUDES: ReadonlyMap<string, string> = new Map([
  ['перелёт', 'авиабилет'],
  ['групповой трансфер', 'топтук трансфер'],
  ['индивидуальный трансфер', 'жеке трансфер'],
  ['трансфер', 'трансфер'],
  ['страховка', 'камсыздандыруу'],
  ['экскурсия', 'экскурсия'],
  ['проживание', 'отелде жашоо'],
  // Stage 10, part 41: the services of the package the list names.
  ['новогодний ужин', 'жаңы жылдык кечки тамак'],
  ['внутренний перелёт', 'ички авиакаттам'],
]);

/** The New Year dinner in Kyrgyz (stage 10, part 41). */
const KY_DINNER = 'жаңы жылдык кечки тамак';
const kyIncludes = (words: readonly string[]): string =>
  words.map((word) => KY_INCLUDES.get(word) ?? word).join(', ');

/** The line of the prices of a Kyrgyz list (the setting `ai.listPriceLine` is Russian). */
export const KY_PRICE_LINE = '💰 баалар эсептелген учурга карата актуалдуу';

/** How the children of a room sleep in Kyrgyz (stage 10, part 42). */
const KY_CHOICE_WORDS: ChoiceWords = {
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  shared: (each) => (each ? 'балдарга өзүнчө керебет жок' : 'балага өзүнчө керебет жок'),
  places: (kind, each) => KY_PLACES[kind]?.(each) ?? null,
};

/** How the party sleeps in Kyrgyz (stage 10, part 92). */
const KY_PLACES: Partial<Record<PlacesKind, (each: boolean) => string>> = {
  own: (each) => (each ? 'ар бир балага өзүнчө орун' : 'балага өзүнчө орун'),
  one_shared: (each) =>
    each
      ? 'бир бала ата-энеси менен, калгандарына өзүнчө орун'
      : 'бала ата-энеси менен, кошумча керебетсиз',
  maybe_shared: (each) =>
    each ? 'бир бала ата-энеси менен жатышы мүмкүн' : 'бала ата-энеси менен жатышы мүмкүн',
  shared: () => 'балдарга өзүнчө керебет жок',
  family: () => 'үй-бүлөлүк номер',
  unknown: () => 'балдардын жайгашуусун менеджер тактайт',
};

/** The words of a list in Kyrgyz (stage 10, part 37b). */
export const KY_LIST_WORDS: ListWords = {
  departure: kyDeparture,
  hotelFrom: (title, departure) => (departure === null ? title : `${title}, ${departure}`),
  placeFrom: (place, departure) => [place, departure].filter((part) => part !== null).join(', '),
  fromAlone: capitalize,
  departuresBetween: (first, last) => `Учуу күндөрү: ${first} - ${last}`,
  departureOn: (day) => `Учуу күнү: ${day}`,
  meal: (meal) => kyMeal(meal),
  mealsDiffer: '🍽️ тамак - ар бир варианттын өз сабында',
  tourNights: kyTourNights,
  nights: (nights) => `${nights} түн`,
  party: kyParty,
  roomPrice: (adults, childrenAges) => `бир номердин баасы: ${kyParty(adults, childrenAges)}`,
  roomsNeeded: (count) => `Номер саны: ${count}`,
  roomsTotal: (count, price) => `Жалпы ${count} номер үчүн: ${price}`,
  priceLine: () => KY_PRICE_LINE,
  onRequest: '🏨 отель запрос боюнча - менеджер тактап берет',
  onRequestAll: '🏨 отелдер запрос боюнча - орун барын менеджер тактап берет',
  flightAt: (day, time) => `учуу ${day}, саат ${time}`,
  flightTime: (time) => `учуу ${time}`,
  includes: (words) => `✅ баасына кирет: ${kyIncludes(words)}`,
  includedHead: 'Баасына кирет:',
  included: (word) => KY_INCLUDES.get(word) ?? word,
  partyShort: (adults, children) =>
    `${adults} чоң киши${children === 0 ? '' : ` + ${children} бала`}`,
  room: (room) => `номер ${room}`,
  choice: KY_CHOICE_WORDS,
  chargesIncluded: (parts) => {
    const [one] = parts;
    if (parts.length === 1 && one !== undefined) {
      return one.dinner
        ? `анын ичинде милдеттүү ${chargeText(one, KY_DINNER)}`
        : `анын ичинде милдеттүү кошумча төлөм ${chargeText(one, KY_DINNER)}`;
    }
    return `анын ичинде милдеттүү кошумча төлөмдөр: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}`;
  },
  chargesApart: (parts) =>
    `бул баадан тышкары: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}; тур валютасындагы сумманы менеджер тактайт`,
  chargesUnknown: 'милдеттүү кошумча төлөмдөрдү менеджер тактайт',
  // Stage 10, part 47.
  flightKind: { charter: 'чартер', regular: 'регулярдуу рейс' },
  seatsFew: (legs) =>
    legs === 'both'
      ? '✈️ барчу жана кайтчу рейстерде орун аз калды'
      : `✈️ ${legs === 'there' ? 'барчу' : 'кайтчу'} рейсте орун аз калды`,
  hotelFew: '🏨 отелде номер аз калды',
  excursion: (titles) => `экскурсия: ${titles.join(', ')}`,
  hours: 'саат',
};
