import type { PackageItem } from '@amin/contracts';
import * as z from 'zod';
import { toCents } from '../money/money.js';

/*
 * The required extras of an offer and its total (stage 10, part 41 — the owner, 2026-12-01: «давать
 * окончательные цены со всеми обяз. расходами»; the dialogue of 30.11: the gala dinner of Innvista
 * told 200 EUR — of the first of two rooms, 350 EUR of both —, and the price of the list without
 * it). What each room's offer of a variant says of its paid extras (SearchTour_ADDITIONAL_SERVICES:
 * the price of an extra is of the party of the room asked), put together: the required ones in the
 * currency of the price, by name and day, the sum of all rooms and each room's; the required ones
 * of another currency apart (never added: there is no rate between them); the optional ones apart;
 * the total — the price of the tour and the required ones. Pure functions.
 */

/** Where an offer keeps its charges, in its `raw` (as `aminRooms`; no supplier writes this key). */
export const CHARGES_RAW_KEY = 'aminCharges';

/**
 * What the suppliers said of the required extras: `found` — some; `none` — every room answered and
 * none is required; `unknown` — a room did not answer, and none is known.
 */
export const EXTRAS_STATUSES = ['found', 'none', 'unknown'] as const;
export type ExtrasStatus = (typeof EXTRAS_STATUSES)[number];

/**
 * The New Year dinner of a trip over the night of the New Year: `required` — a required extra;
 * `included` — a line of the package (Crystal Bay: «Gala Dinner: New Year Gala Dinner»);
 * `optional` — an extra the customer may take; `unknown` — nothing said of it (the manager tells).
 */
export const DINNER_STATES = ['required', 'included', 'optional', 'unknown'] as const;
export type DinnerState = (typeof DINNER_STATES)[number];

const ChargeSchema = z.object({
  /** As the supplier names it. */
  name: z.string(),
  /** Its day, ISO; null — not said. */
  date: z.iso.date().nullable(),
  /** For the whole party of the offer, every room, in `currency`. */
  amount: z.number(),
  currency: z.string(),
  /** Of each room, in their order: 0 — the room has none of it; null — the room did not answer. */
  rooms: z.array(z.number().nullable()),
  /** A New Year dinner (isDinner). */
  dinner: z.boolean(),
});
/** A paid extra of an offer, of all its rooms. */
export type Charge = z.infer<typeof ChargeSchema>;

export const OfferChargesSchema = z.object({
  status: z.enum(EXTRAS_STATUSES),
  /** Every room answered. */
  complete: z.boolean(),
  /** The price of the tour, of every room. */
  tour: z.number(),
  currency: z.string(),
  /** The price of the tour and the required extras in its currency, to the cent. */
  total: z.number(),
  required: z.array(ChargeSchema),
  /** Required, in another currency: told apart, not added. */
  otherCurrency: z.array(ChargeSchema),
  optional: z.array(ChargeSchema),
  /** The New Year dinner; null — the trip is not over the New Year. */
  dinner: z.enum(DINNER_STATES).nullable(),
});
export type OfferCharges = z.infer<typeof OfferChargesSchema>;

/** The words of a New Year dinner, in the names of the suppliers (Kompas, Crystal Bay, 2026-12-01). */
const DINNER_WORDS =
  /(?<!\p{L})(?:gala|new\s*year)(?!\p{L})|гала[\s-]*(?:ужин|вечер)|новогодн|праздничн\S*\s+ужин/iu;

/** Whether a name of an extra or of a line of the package is of a New Year dinner. */
export const isDinner = (name: string): boolean => DINNER_WORDS.test(name);

/** A paid extra of a room as its offer's contents give it. */
export interface RoomExtra {
  name: string;
  price: number;
  currency: string;
  required: boolean;
  dateFrom?: string | null | undefined;
}

export interface ChargesInput {
  /** The price of the tour, of every room, and its currency. */
  price: number;
  currency: string;
  /** The extras of each room's offer, in the order of the rooms: null — not answered. */
  rooms: readonly (readonly RoomExtra[] | null)[];
  /** The lines of the package of the offer (of its first room); null — not known. */
  items: readonly Pick<PackageItem, 'kind' | 'name'>[] | null;
  /** The trip is over the night of the New Year (spansNewYear). */
  overNewYear: boolean;
}

type ChargeKind = 'required' | 'otherCurrency' | 'optional';

/** The required extras of an offer and its total, the optional ones, the New Year dinner. */
export function offerCharges(input: ChargesInput): OfferCharges {
  const currency = input.currency.trim().toUpperCase();
  const charges = new Map<string, { kind: ChargeKind; charge: Charge }>();
  input.rooms.forEach((extras, at) => {
    for (const extra of extras ?? []) {
      const own = extra.currency.trim().toUpperCase();
      const kind: ChargeKind = !extra.required
        ? 'optional'
        : own === currency
          ? 'required'
          : 'otherCurrency';
      const date = extra.dateFrom ?? null;
      const key = JSON.stringify([kind, own, extra.name.trim().toLowerCase(), date]);
      let got = charges.get(key);
      if (got === undefined) {
        got = {
          kind,
          charge: {
            name: extra.name,
            date,
            amount: 0,
            currency: own,
            rooms: input.rooms.map((room) => (room === null ? null : 0)),
            dinner: isDinner(extra.name),
          },
        };
        charges.set(key, got);
      }
      got.charge.rooms[at] = toCents((got.charge.rooms[at] ?? 0) + extra.price);
      got.charge.amount = toCents(got.charge.amount + extra.price);
    }
  });
  const of = (kind: ChargeKind): Charge[] =>
    [...charges.values()].filter((one) => one.kind === kind).map((one) => one.charge);
  const required = of('required');
  const otherCurrency = of('otherCurrency');
  const optional = of('optional');
  const complete = input.rooms.every((room) => room !== null);
  const extra = required.reduce((sum, charge) => toCents(sum + charge.amount), 0);
  return {
    status: required.length + otherCurrency.length > 0 ? 'found' : complete ? 'none' : 'unknown',
    complete,
    tour: input.price,
    currency,
    total: toCents(input.price + extra),
    required,
    otherCurrency,
    optional,
    dinner: input.overNewYear
      ? dinnerOf([...required, ...otherCurrency], optional, input.items)
      : null,
  };
}

/** The New Year dinner by the extras and the package: required, included, optional, else unknown. */
function dinnerOf(
  required: readonly Charge[],
  optional: readonly Charge[],
  items: ChargesInput['items'],
): DinnerState {
  if (required.some((charge) => charge.dinner)) return 'required';
  const inPackage = (items ?? []).some(
    (item) => item.kind !== 'flight' && item.kind !== 'hotel' && isDinner(item.name),
  );
  if (inPackage) return 'included';
  return optional.some((charge) => charge.dinner) ? 'optional' : 'unknown';
}

/**
 * The offers of the rooms of a variant of several rooms, in their order (`raw.aminRooms`: the key
 * ROOMS_RAW_KEY of ai/room-search.ts, which the search does not import); undefined — of one room.
 */
export function roomOfferIds(raw: unknown): string[] | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const rooms = (raw as Record<string, unknown>)['aminRooms'];
  if (!Array.isArray(rooms) || rooms.length < 2) return undefined;
  const ids: unknown[] = rooms.map((room: unknown) =>
    typeof room === 'object' && room !== null ? (room as Record<string, unknown>)['offerId'] : null,
  );
  return ids.every((id): id is string => typeof id === 'string') ? ids : undefined;
}

/** The charges an offer keeps (`raw.aminCharges`); undefined — none, or of another form. */
export function storedCharges(raw: unknown): OfferCharges | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const parsed = OfferChargesSchema.safeParse((raw as Record<string, unknown>)[CHARGES_RAW_KEY]);
  return parsed.success ? parsed.data : undefined;
}
