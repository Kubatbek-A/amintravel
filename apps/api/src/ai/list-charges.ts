import { toCents } from '../money/money.js';
import type { FlightLeg } from '@amin/contracts';
import type { FinalPrice, FinalPriceReason } from '../search/final-price.js';
import type { Charge, DinnerState, OfferCharges } from '../search/offer-charges.js';
import { kgsPriceOf } from '../search/search-results.js';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';
import { chargeText, type ChargeWords, type ListWords } from './list-words.js';
import { perRoom, sameRoomsOf } from './room-search.js';

/*
 * The required extras under a price of the customer's list (stage 10, part 41 — the owner,
 * 2026-12-01: the main price the total with the required extras, «из чего он сложен … писать под
 * ним строкой»): «в том числе обязательный новогодний ужин 31.12 - 350 EUR»; a required extra of
 * another currency — «сверх этой цены: …». The words of the line are of its language (ListWords).
 */

/** The codes of a country before the words (`TR: `, `CN: `). */
const COUNTRY_CODES = /^(?:[A-Z]{2}\s*:\s*)+/u;
/** The kind before the words of a service, in Russian («Питание: »; «Ind: » is a word of the name). */
const KIND_PREFIX = /^[\p{Script=Cyrillic}\s]{2,40}:\s*/u;

/** The name of an extra as the customer reads it: no code of the country, no kind before it. */
export function chargeName(name: string): string {
  const bare = name.replace(COUNTRY_CODES, '').trim();
  const words = bare.replace(KIND_PREFIX, '').trim();
  return supplierCase(plain(words === '' ? bare : words, 80));
}

/** `2026-12-31` → «31.12»; null — no day. */
export const chargeDay = (date: string | null): string | null =>
  date === null ? null : `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** An extra as the line writes it; `rooms` — of one of so many rooms alike (their price is of one). */
export function chargeWords(charge: Charge, rooms = 1): ChargeWords {
  return {
    dinner: charge.dinner,
    name: chargeName(charge.name),
    when: chargeDay(charge.date),
    price: formatMoney(rooms > 1 ? perRoom(charge.amount, rooms) : charge.amount, charge.currency),
  };
}

/** The price a list writes: the total with the required extras, else the price of the tour. */
export const chargedTotal = (offer: { price: number }, charges: OfferCharges | undefined): number =>
  charges?.total ?? offer.price;

/** Optional extras the model is given at most (the required ones are all given). */
export const OPTIONAL_EXTRAS_FOR_AI = 12;

/** An extra as the model reads it: its name, day, sum for everyone, of each room when several. */
function chargeForAi(charge: Charge): Record<string, unknown> {
  return {
    name: chargeName(charge.name),
    ...(charge.date === null ? {} : { date: charge.date }),
    price: formatMoney(charge.amount, charge.currency),
    ...(charge.rooms.length > 1
      ? {
          by_room: charge.rooms.map((one) =>
            one === null ? null : formatMoney(one, charge.currency),
          ),
        }
      : {}),
    ...(charge.dinner ? { new_year_dinner: true } : {}),
  };
}

/**
 * What the model reads of the charges of an offer (stage 10, part 41), over the fields of before:
 * `price` — the total with the required extras (rooms alike — of one room, as the list writes it,
 * the sum `total_all_rooms`), `tour_price` — the tour alone, `required_extras_status`,
 * `required_extras`, `extras_other_currency`, `optional_extras` with `price_with` — the total with
 * it, which the code adds —, `new_year_dinner`; none — nothing changes.
 */
export function chargesForAi(
  offer: { price: number; currency: string; fxRate: number | null; raw: unknown },
  charges: OfferCharges | undefined,
): Record<string, unknown> {
  if (charges === undefined) return {};
  const same = sameRoomsOf(offer.raw);
  const one = (amount: number): number =>
    same === undefined ? amount : perRoom(amount, same.count);
  const kgs = (amount: number): string | null =>
    offer.fxRate === null ? null : formatKgs(kgsPriceOf(amount, offer.fxRate));
  const added = charges.required.length > 0;
  return {
    ...(added
      ? {
          price: formatMoney(one(charges.total), offer.currency),
          price_kgs: kgs(one(charges.total)),
          tour_price: formatMoney(one(charges.tour), offer.currency),
          ...(same === undefined
            ? {}
            : {
                total_all_rooms: formatMoney(charges.total, offer.currency),
                total_all_rooms_kgs: kgs(charges.total),
              }),
        }
      : {}),
    required_extras_status: charges.complete ? charges.status : 'unknown',
    ...(added ? { required_extras: charges.required.map(chargeForAi) } : {}),
    ...(charges.otherCurrency.length === 0
      ? {}
      : { extras_other_currency: charges.otherCurrency.map(chargeForAi) }),
    ...(charges.optional.length === 0
      ? {}
      : {
          optional_extras: charges.optional.slice(0, OPTIONAL_EXTRAS_FOR_AI).map((charge) => ({
            ...chargeForAi(charge),
            price_with:
              charge.currency === charges.currency
                ? formatMoney(one(toCents(charges.total + charge.amount)), offer.currency)
                : null,
          })),
        }),
    ...(charges.dinner === null ? {} : { new_year_dinner: charges.dinner }),
  };
}

/** The words of the reason of a price not of the draft, for the manager (stage 10, part 41). */
const FINAL_REASONS: Readonly<Record<Exclude<FinalPriceReason, 'disabled'>, string>> = {
  failed: 'Расчёт поставщика не получен',
  gds: 'Расчёт поставщика без перелёта (рейс GDS)',
  off: 'Расчёт поставщика недоступен (бронирование через API у него не включено)',
  other_currency: 'Расчёт поставщика в другой валюте',
};

/** The line of the other flights: one price when the lowest and the highest are the same. */
const otherFlights = (from: string, to: string): string =>
  from === to
    ? `есть другие рейсы или тарифы, цена ${from}`
    : `есть другие рейсы или тарифы, цена от ${from} до ${to}`;

/**
 * What the model reads of the final price (stage 10, part 41): `final_price` — `supplier_draft`
 * (the supplier priced the draft of the claim) or `search_and_extras`; a draft whose price, in
 * whole units, is not the price of the list — `price` the new one and `price_changed_by_supplier`
 * (was, is, why), told as a price changed at a recheck. Rooms alike — of one room. A scheduled
 * flight priced with its flights (stage 10, part 60): `flight_fare` (baggage, fare, refund of its
 * words), `other_flights` (the other offers of flights, from and to), and the reason of a change —
 * the flights chosen.
 */
export function finalForAi(
  offer: { currency: string; fxRate: number | null; raw: unknown },
  final: FinalPrice,
  shown: { flightsNamed?: boolean } = {},
): Record<string, unknown> {
  const same = sameRoomsOf(offer.raw);
  const one = (amount: number): number =>
    same === undefined ? amount : perRoom(amount, same.count);
  const price = formatMoney(one(final.total), offer.currency);
  const listed = formatMoney(one(final.listTotal), offer.currency);
  const gds = final.source === 'calc' ? final.gds : undefined;
  // The fare belongs to the flights named with the price: not named (the tour's own flights) — none.
  const fare =
    gds === undefined || shown.flightsNamed === false
      ? {}
      : {
          flight_fare: {
            baggage: gds.fare.baggage === null ? null : plain(gds.fare.baggage, 120),
            tariff: gds.fare.tariff === null ? null : plain(gds.fare.tariff, 60),
            refund: gds.fare.refund === null ? null : plain(gds.fare.refund, 120),
          },
          ...(gds.others === null
            ? {}
            : {
                other_flights: otherFlights(
                  formatMoney(one(gds.others.from), offer.currency),
                  formatMoney(one(gds.others.to), offer.currency),
                ),
              }),
        };
  if (final.source !== 'calc' || price === listed) {
    return {
      final_price: final.source === 'calc' ? 'supplier_draft' : 'search_and_extras',
      ...fare,
    };
  }
  return {
    ...fare,
    price,
    price_kgs: offer.fxRate === null ? null : formatKgs(kgsPriceOf(one(final.total), offer.fxRate)),
    ...(same === undefined ? {} : { total_all_rooms: formatMoney(final.total, offer.currency) }),
    final_price: 'supplier_draft',
    price_changed_by_supplier: {
      list_price: listed,
      price,
      reason:
        gds === undefined
          ? 'туроператор пересчитал заявку с обязательными доплатами'
          : 'цена с выбранными рейсами по расчёту туроператора',
      message:
        'Цена изменилась по расчёту туроператора: назови клиенту новую цену price и причину, как при изменении цены на перепроверке; прежнюю цену больше не называй.',
    },
  };
}

/**
 * The line of the note of a lead of the final price (stage 10, part 41): the draft's price and the
 * list's total, or why the total is of the search (no answer in time — «расчёт поставщика не
 * получен»); none while the setting is off.
 */
export function finalPriceNote(final: FinalPrice): string | undefined {
  if (final.source === 'calc' && final.gds !== undefined && final.flights !== undefined) {
    // A scheduled flight priced with its flights (stage 10, part 60): the manager books those.
    const way = (legs: readonly FlightLeg[] | null, options?: readonly FlightLeg[]) =>
      legs !== null && legs.length > 0
        ? legs.map(legNote).join(', ')
        : options !== undefined && options.length > 0
          ? `один из ${options.map(legNote).join(', ')}`
          : 'не названы';
    const fare = [
      final.gds.fare.tariff === null ? undefined : `тариф ${final.gds.fare.tariff}`,
      final.gds.fare.baggage === null ? undefined : `багаж: ${final.gds.fare.baggage}`,
    ].filter((one): one is string => one !== undefined);
    return `Расчёт поставщика с рейсами: ${formatMoney(final.total, final.currency)}, итог списка ${formatMoney(final.listTotal, final.currency)}; туда ${way(final.flights.there, final.flights.thereOptions)}; обратно ${way(final.flights.back, final.flights.backOptions)}${fare.length === 0 ? '' : `; ${fare.join(', ')}`}`;
  }
  if (final.source === 'calc') {
    return `Расчёт поставщика: ${formatMoney(final.total, final.currency)}, итог списка ${formatMoney(final.listTotal, final.currency)}`;
  }
  if (final.reason === undefined || final.reason === 'disabled') return undefined;
  return `${FINAL_REASONS[final.reason]}: итог по цене поиска и обязательным доплатам`;
}

/** A flight in the note of a lead: «FZ 1690 14.12.2026 05:55 BSZ-DXB». */
function legNote(leg: FlightLeg): string {
  const day = leg.date === null ? '' : ` ${leg.date.split('-').reverse().join('.')}`;
  const time = leg.departure.time === null ? '' : ` ${leg.departure.time}`;
  const route =
    leg.departure.code === null || leg.arrival.code === null
      ? ''
      : ` ${leg.departure.code}-${leg.arrival.code}`;
  return `${leg.number}${day}${time}${route}`;
}

/** The New Year dinner in the words of «Сведения хода». */
const DINNER_FOR_CONTEXT: Readonly<Record<DinnerState, string>> = {
  required: 'обязательная доплата',
  included: 'входит в цену',
  optional: 'по желанию за доплату',
  unknown: 'в данных нет - уточнит менеджер',
};

/**
 * What «Сведения хода» add to the line of an offer shown (stage 10, part 41: the question «входит
 * ли гала-ужин?» of the list is answered by them, no call): the total and the extras, or that none
 * are required or not known, the extras of another currency, the New Year dinner; '' — no charges.
 */
export function chargesForContext(charges: OfferCharges | undefined): string {
  if (charges === undefined) return '';
  const text = (list: readonly Charge[]) =>
    list.map((charge) => chargeText(chargeWords(charge), 'новогодний ужин')).join('; ');
  const parts: string[] = [];
  if (charges.required.length > 0) {
    parts.push(
      `с обязательными доплатами ${formatMoney(charges.total, charges.currency)} (${text(charges.required)})`,
    );
  } else if (charges.status === 'none') {
    parts.push('обязательных доплат нет');
  } else if (charges.status === 'unknown') {
    parts.push('об обязательных доплатах туроператор не ответил');
  }
  if (charges.required.length > 0 && !charges.complete) {
    parts.push('по части номеров туроператор не ответил - доплаты уточнит менеджер');
  }
  if (charges.otherCurrency.length > 0) {
    parts.push(`сверх цены в другой валюте: ${text(charges.otherCurrency)}`);
  }
  if (charges.dinner !== null) parts.push(`новогодний ужин: ${DINNER_FOR_CONTEXT[charges.dinner]}`);
  return parts.length === 0 ? '' : `; ${parts.join('; ')}`;
}

/** The sum of the required extras in the currency of the price; 0 — none. */
export const requiredSum = (charges: OfferCharges | undefined): number =>
  (charges?.required ?? []).reduce((sum, charge) => toCents(sum + charge.amount), 0);

/** An extra as the manager reads it: its name, day, sum, of each room when several. */
function chargeNoteText(charge: Charge): string {
  const day = chargeDay(charge.date);
  const rooms =
    charge.rooms.length > 1
      ? ` (${charge.rooms.map((one, at) => `номер ${at + 1} - ${one === null ? 'нет ответа' : formatMoney(one, charge.currency)}`).join(', ')})`
      : '';
  return `${chargeName(charge.name)}${day === null ? '' : ` ${day}`} - ${formatMoney(charge.amount, charge.currency)}${rooms}`;
}

/**
 * The lines of the note of a lead (stage 10, part 41, point 6 of the task: the price of the tour,
 * the required extras and the total apart): the tour at `tourPrice` (the recheck's), the required
 * extras by room and the total; none required — so said, or not answered; another currency — apart,
 * not added; the New Year dinner not known — for the manager to ask. No commission.
 */
export function chargesNote(charges: OfferCharges, tourPrice: number, currency: string): string {
  const lines = [`Цена тура: ${formatMoney(tourPrice, currency)}`];
  if (charges.required.length > 0) {
    lines.push(
      `Обязательные доплаты: ${charges.required.map(chargeNoteText).join('; ')}`,
      `Итого с обязательными доплатами: ${formatMoney(toCents(tourPrice + requiredSum(charges)), currency)}`,
    );
    if (!charges.complete) lines.push('Доплаты известны не по всем номерам - уточнить');
  } else if (charges.status === 'none') {
    lines.push('Обязательных доплат нет (ответ туроператора)');
  } else if (charges.otherCurrency.length === 0) {
    lines.push('Обязательные доплаты: туроператор не ответил - уточнить');
  }
  if (charges.otherCurrency.length > 0) {
    lines.push(
      `Обязательная доплата в другой валюте, к цене не прибавлена: ${charges.otherCurrency.map(chargeNoteText).join('; ')}`,
    );
  }
  if (charges.dinner === 'unknown')
    lines.push('Новогодний ужин: в данных туроператора нет - уточнить');
  return lines.join('\n');
}

/** The lines under a price: the required extras in it, those of another currency apart. */
export function chargeLines(
  charges: OfferCharges | undefined,
  words: Pick<ListWords, 'chargesIncluded' | 'chargesApart' | 'chargesUnknown'>,
  rooms = 1,
): string[] {
  if (charges === undefined) return [];
  const of = (list: readonly Charge[]) => list.map((charge) => chargeWords(charge, rooms));
  return [
    ...(charges.required.length === 0 ? [] : [words.chargesIncluded(of(charges.required))]),
    ...(charges.otherCurrency.length === 0 ? [] : [words.chargesApart(of(charges.otherCurrency))]),
    // Not every room answered: a line only when it is not the plain tour (an extra already found,
    // or a trip over the New Year); else a delay of the supplier would change every list.
    ...(!charges.complete &&
    (charges.required.length > 0 || charges.otherCurrency.length > 0 || charges.dinner !== null)
      ? [words.chargesUnknown]
      : []),
  ];
}
