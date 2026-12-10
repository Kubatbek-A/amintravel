import type { OfferContentsResponse, PackageItemKind } from '@amin/contracts';
import type { HotelFacts } from '../hotels/hotel-facts.js';
import type { KeptPhotos } from '../priority-hotels/hotel-photo-pick.js';
import type { HotelInfo } from '../search/hotel-details.js';
import { readOfferRaw } from '../search/offer-details.js';
import type { StoredOffer } from '../search/search-store.js';
import type { SourceText } from './source-search.js';

/*
 * The texts of the sources of one variant (stage 10, part 90), in the order of the owner's words —
 * the suppliers, then Booking.com (what is kept only), then the web: each with the code of its
 * source and what it is (for the model, the trace and the manager; the customer is never told —
 * the owner, 2026-12-10: «источник не надо называть») and when the data was got. Pure.
 */

/** The sources, in their order: what each is, for the model and the trace. */
export const FACT_SOURCES = {
  tour: 'название тура у туроператора',
  room: 'название номера у туроператора',
  meal: 'питание у туроператора',
  placement: 'размещение у туроператора',
  offer_notes: 'пометки туроператора к варианту',
  hotel_features: 'особенности отеля у туроператора',
  package: 'состав тура у туроператора',
  extras: 'доп. услуги туроператора',
  operator_description: 'описание отеля у туроператора',
  operator_rooms: 'номера отеля у туроператора',
  operator_amenities: 'удобства отеля у туроператора',
  operator_notes: 'важная информация отеля у туроператора',
  agency: 'справка турфирмы',
  booking: 'сведения об отеле с Booking',
  booking_rooms: 'типы номеров с Booking',
  booking_photos: 'подписи фото с Booking',
  web: 'страница в интернете',
} as const;
export type FactSource = keyof typeof FACT_SOURCES;

/** What the supplier calls the parts of a package, in words. */
const PACKAGE_KINDS: Record<PackageItemKind, string> = {
  flight: 'перелёт',
  transfer: 'трансфер',
  hotel: 'проживание',
  insurance: 'страховка',
  excursion: 'экскурсия',
  fee: 'сбор',
  service: 'услуга',
};

/** The marks of a supplier that say nothing of a hotel (as get_offer_details drops them). */
const SUPPLIER_MARKS = new Set(['гарантия', 'рекомендуем']);

/** What the texts of a variant are made of: whatever is known now, none asked here. */
export interface OfferSourceData {
  offer: Pick<StoredOffer, 'hotelName' | 'room' | 'meal' | 'raw' | 'createdAt'>;
  contents?: OfferContentsResponse | null;
  hotel?: HotelInfo | null;
  /** The facts kept of its page at Booking.com (stage 10, part 52). */
  facts?: HotelFacts | null;
  /** The types of rooms and the photos kept of Booking.com (stage 10, parts 69–72). */
  kept?: KeptPhotos | null;
  /** What the agency says of the hotel (stage 10, part 1). */
  agency?: string | null;
}

const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

/** The texts of the sources of a variant, empty ones left out, in the order of FACT_SOURCES. */
export function offerSourceTexts(data: OfferSourceData): SourceText[] {
  const out: SourceText[] = [];
  const add = (source: FactSource, text: string | null | undefined, asOf: string | null) => {
    const value = text?.trim();
    if (value !== undefined && value !== '') {
      out.push({ source, label: FACT_SOURCES[source], asOf, text: value });
    }
  };
  const lines = (items: readonly (string | null | undefined)[]): string =>
    items
      .filter((item): item is string => item !== null && item !== undefined && item.trim() !== '')
      .join('\n');

  const found = dayOf(data.offer.createdAt);
  const raw = readOfferRaw(data.offer.raw);
  add('tour', raw.tour, found);
  add('room', data.offer.room, found);
  add('meal', lines([data.offer.meal, raw.mealGroup]), found);
  add('placement', raw.placement, found);
  add(
    'offer_notes',
    lines([
      raw.roomNote,
      raw.mealNote,
      raw.specialOffer,
      raw.specialOfferNote,
      raw.programType,
      raw.note,
    ]),
    found,
  );
  add(
    'hotel_features',
    lines(
      (raw.hotelAttributes ?? []).filter((name) => !SUPPLIER_MARKS.has(name.trim().toLowerCase())),
    ),
    found,
  );
  const contents = data.contents?.status === 'found' ? data.contents : undefined;
  add(
    'package',
    lines((contents?.items ?? []).map((item) => `${PACKAGE_KINDS[item.kind]}: ${item.name}`)),
    null,
  );
  add(
    'extras',
    lines(
      (contents?.extras ?? []).map(
        (extra) => `${extra.title || extra.name}${extra.required ? ' (обязательная)' : ''}`,
      ),
    ),
    null,
  );
  const hotel = data.hotel?.status === 'found' ? data.hotel : undefined;
  if (hotel !== undefined) {
    const read = dayOf(hotel.fetchedAt);
    add(
      'operator_description',
      lines([hotel.description, hotel.location, hotel.transfer, hotel.address]),
      read,
    );
    add(
      'operator_rooms',
      lines(
        hotel.rooms.map((room) =>
          [
            room.name,
            room.text,
            room.inRoom.length === 0 ? null : `в номере: ${room.inRoom.join(', ')}`,
          ]
            .filter((part) => part !== null && part !== undefined && part !== '')
            .join(' — '),
        ),
      ),
      read,
    );
    add(
      'operator_amenities',
      lines(
        hotel.amenities.map((one) =>
          [one.group === undefined ? null : `${one.group}:`, one.name, one.value]
            .filter((part) => part !== null && part !== undefined && part !== '')
            .join(' '),
        ),
      ),
      read,
    );
    add('operator_notes', hotel.notes, read);
  }
  add('agency', data.agency, null);
  const facts = data.facts;
  if (facts !== null && facts !== undefined) {
    add(
      'booking',
      lines([
        facts.beachfront ? 'Отель на берегу (beachfront).' : null,
        facts.beach === null ? null : `Пляж: ${facts.beach}.`,
        facts.center === null ? null : `Центр: ${facts.center}.`,
        facts.airport === null ? null : `Аэропорт: ${facts.airport}.`,
        ...facts.nearby.map(
          (one) => `Рядом: ${one.place}${one.distance === null ? '' : ` — ${one.distance}`}.`,
        ),
        ...facts.amenities.map((one) => `Удобства: ${one}.`),
        ...facts.rooms.map(
          (room) =>
            `Номер: ${[room.name, room.size, room.view === null ? null : `вид: ${room.view}`]
              .filter((part) => part !== null)
              .join(', ')}.`,
        ),
        facts.built === null ? null : `Построен или обновлён: ${facts.built}.`,
      ]),
      null,
    );
  }
  const kept = data.kept;
  if (kept !== null && kept !== undefined) {
    add(
      'booking_rooms',
      lines(
        kept.rooms.map((room) =>
          [room.name, room.typeName, room.description]
            .filter((part) => part !== null && part !== '')
            .join(' — '),
        ),
      ),
      null,
    );
    add(
      'booking_photos',
      lines([
        ...kept.general.map((photo) => photo.caption),
        ...kept.rooms.flatMap((room) => room.photos.map((photo) => photo.caption)),
      ]),
      null,
    );
  }
  return out;
}
