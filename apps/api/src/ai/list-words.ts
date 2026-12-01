import type { OfferChoice } from '@amin/contracts';
import type { FlightKind } from '../search/flight-kind.js';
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

/** What a room chosen for a family is, by its supplier's name (offer-list: familyRoomKind). */
export type FamilyRoom = 'family' | 'villa' | 'suite' | 'connecting';

/** The words of the line under an offer chosen for a family (offer-list: choiceLine). */
export interface ChoiceWords {
  /** The kind of the room: «семейный номер». */
  rooms: Readonly<Record<FamilyRoom, string>>;
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** «ребёнок без отдельной кровати» (stage 10, part 42); `each` — of more than one child. */
  shared(each: boolean): string;
  /** What the cheapest variant of the hotel lacks, by the reason: «без питания». */
  lacks: Readonly<Record<OfferChoice['why'][number], string>>;
  /** The cheapest variant lacks nothing told: «другой вариант этого отеля». */
  other: string;
  /** «дешевле без питания - 4 051 USD». */
  cheaper(what: string, price: string): string;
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
  /** «🏖 1-я линия»; null — the third and farther, or not known. */
  beach(line: number | undefined): string | null;
  /** «вылет 12.01 в 01:40». */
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
  /** The question a list of hotels of Instagram ends with. */
  question: string;
  /** The words of the line of a family's choice. */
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
/** The question a Kyrgyz list of hotels of Instagram ends with. */
export const KY_LIST_QUESTION = 'Кайсы вариантты кененирээк айтып берейин?';

/** The words of the line of a family's choice in Kyrgyz. */
const KY_CHOICE_WORDS: ChoiceWords = {
  rooms: {
    family: 'үй-бүлөлүк номер',
    villa: 'вилла',
    suite: 'люкс',
    connecting: 'бири-бирине кошулган номерлер',
  },
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  shared: (each) => (each ? 'балдарга өзүнчө керебет жок' : 'балага өзүнчө керебет жок'),
  lacks: {
    child_bed: 'балага өзүнчө керебетсиз',
    family_room: 'жөнөкөй номерде',
    meal: 'тамаксыз',
  },
  other: 'ушул отелдин башка варианты',
  cheaper: (what, price) => `арзаныраак: ${what} - ${price}`,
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
  beach: (line) => (line === 1 || line === 2 ? `🏖 ${line}-линия` : null),
  flightAt: (day, time) => `учуу ${day}, саат ${time}`,
  flightTime: (time) => `учуу ${time}`,
  includes: (words) => `✅ баасына кирет: ${kyIncludes(words)}`,
  includedHead: 'Баасына кирет:',
  included: (word) => KY_INCLUDES.get(word) ?? word,
  partyShort: (adults, children) =>
    `${adults} чоң киши${children === 0 ? '' : ` + ${children} бала`}`,
  room: (room) => `номер ${room}`,
  question: KY_LIST_QUESTION,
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
