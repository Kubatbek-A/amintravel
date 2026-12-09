import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type BookingPageRoom, readBookingPage } from './booking-page.js';
import { bookingRoomMatchName, matchRoom } from './room-match.js';

const ROOMS = [
  { name: 'Deluxe Room' },
  { name: 'Premium Room' },
  { name: 'Deluxe Sea View Room' },
  { name: 'One Bedroom Deluxe Suite' },
  { name: 'Family Suite' },
];
const name = (wanted: string) => matchRoom(ROOMS, wanted)?.name;

describe('which room of the page a name of a room is (stage 6, part 5l)', () => {
  it('takes the same words, whatever their case and punctuation', () => {
    expect(name('DELUXE ROOM')).toBe('Deluxe Room');
    expect(name('deluxe room')).toBe('Deluxe Room');
    expect(name('Premium Room.')).toBe('Premium Room');
  });

  it('reads the supplier’s short forms', () => {
    expect(name('DLX RM')).toBe('Deluxe Room');
    expect(name('Premium')).toBe('Premium Room');
    expect(name('DLX SV')).toBe('Deluxe Sea View Room');
  });

  it('takes a name inside a longer one when one room fits', () => {
    expect(name('Deluxe Sea View')).toBe('Deluxe Sea View Room');
    expect(name('Family Suite with Balcony')).toBe('Family Suite');
  });

  it('gives no room of another kind', () => {
    expect(name('Family Room')).toBeUndefined();
    expect(name('Deluxe Villa')).toBeUndefined();
    expect(name('Deluxe Swim Up Room')).toBeUndefined();
    expect(name('Deluxe Beachfront Room')).toBeUndefined();
    expect(name('Family Deluxe Room')).toBeUndefined();
    expect(matchRoom([{ name: 'Suite' }], 'Two Bedroom Suite')).toBeUndefined();
    expect(matchRoom([{ name: 'Deluxe Room' }], 'Deluxe Room Sea View')?.name).toBe('Deluxe Room');
  });

  it('gives no room when two fit equally or none does', () => {
    expect(matchRoom([{ name: 'Superior Room' }, { name: 'Superior Suite' }], 'Superior')).toBe(
      undefined,
    );
    expect(name('Honeymoon Pavilion')).toBeUndefined();
    expect(name('   ')).toBeUndefined();
  });
});

/** The types of rooms of a sample of the probe, as the page names them (stage 10, part 71). */
function bookingRooms(sample: string): BookingPageRoom[] {
  const page = readBookingPage(
    gunzipSync(
      readFileSync(
        join(
          import.meta.dirname,
          '../../../../docs/discovery/booking-probe/samples',
          `${sample}.html.gz`,
        ),
      ),
    ).toString('utf8'),
  );
  if (page.state !== 'hotel') throw new Error(`${sample} is no page of a hotel`);
  return page.rooms;
}

describe('which type of room of a page of Booking.com in Russian the room of a tour is (stage 10, part 71)', () => {
  const booking = (sample: string, wanted: string) =>
    matchRoom(bookingRooms(sample), wanted, bookingRoomMatchName)?.name;

  it('reads the Russian words of the names as the supplier’s English ones', () => {
    // Stella Di Mare Dubai Marina: the king bed by the name, the twin beds by Booking's type.
    expect(booking('01-ae', 'DELUXE KING')).toBe('Номер «Делюкс» с кроватью размера «king-size»');
    expect(booking('01-ae', 'Deluxe King Room')).toBe(
      'Номер «Делюкс» с кроватью размера «king-size»',
    );
    expect(booking('01-ae', 'DLX TWIN')).toBe('Двухместный номер Делюкс');
    expect(booking('01-ae', 'Deluxe Twin Room - Block')).toBe('Двухместный номер Делюкс');
    expect(booking('01-ae', 'DELUXE KING ROOM MARINA VIEW')).toBe(
      'Номер Делюкс с кроватью размера «king-size» и видом на гавань',
    );
    expect(booking('01-ae', 'Deluxe Twin Harbour View / DBL')).toBe(
      'Двухместный номер Делюкс с видом на гавань',
    );
    expect(booking('01-ae', 'Large Double Room')).toBe('Большой двухместный номер с 1 кроватью');
    expect(booking('01-ae', 'FAMILY DELUXE ROOM')).toBe('Семейный номер «Делюкс»');
    // Cullinan Belek.
    expect(booking('08-tr', 'SUPERIOR GOLF VIEW')).toBe('Улучшенный номер с видом на гольф-поле');
    expect(booking('08-tr', 'Superior Room Sea View')).toBe(
      'Улучшенный двухместный номер с 1 кроватью или 2 отдельными кроватями и видом на море',
    );
    expect(booking('08-tr', 'FAMILY ROOM GOLF VIEW')).toBe(
      'Семейный номер, вид на поле для гольфа',
    );
    expect(booking('08-tr', 'Family Room Sea View')).toBe('Семейный номер с видом на море');
    expect(booking('08-tr', 'Семейный номер с видом на море')).toBe(
      'Семейный номер с видом на море',
    );
    // Mövenpick Phu Quoc.
    expect(booking('10-vn', 'STUDIO KING BALCONY')).toBe(
      'Номер-студия с кроватью размера "king-size" и балконом',
    );
    expect(booking('10-vn', 'Studio King Sea View')).toBe(
      'Номер-студио с кроватью размера «king-size» и балконом, вид на море',
    );
    expect(booking('10-vn', 'STUDIO TWIN')).toBe(
      'Номер-студио с 2 отдельными кроватями и балконом',
    );
    expect(booking('10-vn', 'One Bedroom Pool Villa')).toBe(
      'Вилла с 1 спальней и собственным бассейном, вид на озеро',
    );
    expect(booking('10-vn', '1 BDR VILLA LAKE VIEW')).toBe(
      'Вилла с 1 спальней и собственным бассейном, вид на озеро',
    );
    expect(booking('10-vn', 'Two Bedroom Apartment Sea View')).toBe(
      'Апартаменты с 2 спальнями и видом на море',
    );
    expect(booking('10-vn', 'STUDIO KING POOL VIEW')).toBe(
      'Номер-студия с кроватью размера «king-size», балконом и видом на бассейн',
    );
  });

  it('gives none of two that fit equally, or of a name inside several', () => {
    // Deluxe rooms of a king bed and of twin beds, with a view and without.
    expect(booking('01-ae', 'DELUXE ROOM')).toBeUndefined();
    expect(booking('01-ae', 'DELUXE MARINA VIEW')).toBeUndefined();
    // Superior rooms of the golf, of the sea, of the pool.
    expect(booking('08-tr', 'SUPERIOR ROOM')).toBeUndefined();
    expect(booking('08-tr', 'Superior room (KING) / DBL')).toBeUndefined();
    expect(booking('08-tr', 'FAMILY ROOM')).toBeUndefined();
    // Three villas of three bedrooms.
    expect(booking('10-vn', '3 BEDROOM POOL VILLA')).toBeUndefined();
    expect(booking('10-vn', 'STUDIO KING')).toBeUndefined();
  });

  it('gives no room of another view or of another kind', () => {
    expect(booking('08-tr', 'SUPERIOR GARDEN VIEW')).toBeUndefined();
    expect(booking('01-ae', 'DELUXE KING SEA VIEW')).toBeUndefined();
    expect(booking('10-vn', 'STUDIO KING GARDEN VIEW')).toBeUndefined();
    // A villa is no room, an apartment no villa.
    expect(booking('10-vn', 'Deluxe Room Lake View')).toBeUndefined();
    expect(booking('10-vn', 'Two Bedroom Villa Sea View')).toBeUndefined();
    expect(booking('10-vn', '2 BEDROOM APARTMENT LAKE VIEW')).toBeUndefined();
    expect(booking('01-ae', 'Deluxe Villa')).toBeUndefined();
    expect(booking('08-tr', 'STANDARD ROOM')).toBeUndefined();
    expect(booking('08-tr', 'TWIN BUILDING ROOM')).toBeUndefined();
  });

  it('adds the bed of Booking’s type only to a name without one, and never two beds', () => {
    expect(
      bookingRoomMatchName({
        name: 'Двухместный номер Делюкс',
        typeName: 'Двухместный с 2 отдельными кроватями',
      }),
    ).toBe('Двухместный номер Делюкс twin');
    expect(
      bookingRoomMatchName({
        name: 'Номер «Делюкс» с кроватью размера «king-size»',
        typeName: 'Двухместный с 1 кроватью',
      }),
    ).toBe('Номер «Делюкс» с кроватью размера «king-size»');
    expect(
      bookingRoomMatchName({
        name: 'Улучшенный номер',
        typeName: 'Двухместный с 1 кроватью или 2 отдельными кроватями',
      }),
    ).toBe('Улучшенный номер');
    expect(bookingRoomMatchName({ name: 'Вилла', typeName: null })).toBe('Вилла');
  });

  it('gives no room for one or three for the supplier’s DBL, of Booking.com or of Kompas (the final review of part 71)', () => {
    const ru = (names: string[], wanted: string) =>
      matchRoom(
        names.map((name) => ({ name, typeName: null })),
        wanted,
        bookingRoomMatchName,
      )?.name;
    const en = (names: string[], wanted: string) =>
      matchRoom(
        names.map((name) => ({ name })),
        wanted,
      )?.name;
    expect(
      ru(
        ['Стандартный одноместный номер', 'Стандартный двухместный номер с 1 кроватью'],
        'STANDARD ROOM / DBL',
      ),
    ).toBeUndefined();
    expect(ru(['Одноместный номер', 'Трехместный номер с видом на море'], 'TRPL ROOM')).toBe(
      'Трехместный номер с видом на море',
    );
    expect(ru(['Стандартный одноместный номер', 'Стандартный номер'], 'STANDARD ROOM / DBL')).toBe(
      'Стандартный номер',
    );
    expect(en(['Single Room', 'Double Room'], 'DBL ROOM')).toBeUndefined();
    expect(
      en(['Standard Single Room', 'Standard Double Room'], 'STANDARD ROOM DBL'),
    ).toBeUndefined();
    expect(en(['Standard Single Room', 'Standard Double Room'], 'Standard Double Room')).toBe(
      'Standard Double Room',
    );
  });

  it('reads a parking and a horizon as themselves, not as a park or a mountain (the final review of part 71)', () => {
    expect(
      matchRoom(
        [{ name: 'Номер с видом на горизонт', typeName: null }],
        'ROOM MOUNTAIN VIEW',
        bookingRoomMatchName,
      ),
    ).toBeUndefined();
    expect(
      matchRoom([{ name: 'Номер с парковкой', typeName: null }], 'ROOM PARK', bookingRoomMatchName),
    ).toBeUndefined();
    expect(
      matchRoom(
        [{ name: 'Номер с видом на город', typeName: null }],
        'ROOM CITY VIEW',
        bookingRoomMatchName,
      )?.name,
    ).toBe('Номер с видом на город');
  });

  it('reads a children’s themed room in English and in Russian alike, never as a plain room (stage 10, part 82)', () => {
    const AMIANA = [
      { name: 'Номер «Делюкс» с видом на горы', typeName: null },
      { name: 'Детский тематический номер «Делюкс» с видом на горы', typeName: null },
      { name: 'Номер «Делюкс» с видом на море', typeName: null },
    ];
    const ru = (rooms: typeof AMIANA, wanted: string) =>
      matchRoom(rooms, wanted, bookingRoomMatchName)?.name;
    // The room of the tour of the owner's complaint (Amiana Resort Nha Trang, 2026-12-09).
    expect(ru(AMIANA, 'Deluxe Mountain View Children Themed Room')).toBe(
      'Детский тематический номер «Делюкс» с видом на горы',
    );
    expect(ru(AMIANA, 'DELUXE MOUNTAIN VIEW KIDS THEME ROOM')).toBe(
      'Детский тематический номер «Делюкс» с видом на горы',
    );
    expect(ru(AMIANA, "Deluxe Mountain View Children's Themed Room")).toBe(
      'Детский тематический номер «Делюкс» с видом на горы',
    );
    expect(ru(AMIANA, 'Deluxe Mountain View')).toBe('Номер «Делюкс» с видом на горы');
    expect(ru(AMIANA, 'Deluxe Sea View')).toBe('Номер «Делюкс» с видом на море');
    // Strict still: a children's themed room is not a plain one, nor of another view.
    const plain = [AMIANA[0]!, AMIANA[2]!];
    expect(ru(plain, 'Deluxe Mountain View Children Themed Room')).toBeUndefined();
    expect(ru([AMIANA[2]!], 'Deluxe Mountain View')).toBeUndefined();
    expect(
      ru(
        [{ name: 'Детский тематический номер «Делюкс» с видом на море', typeName: null }],
        'Deluxe Mountain View Children Themed Room',
      ),
    ).toBeUndefined();
    expect(matchRoom([{ name: 'Kids Themed Room' }], 'Children Theme Room')?.name).toBe(
      'Kids Themed Room',
    );
  });
});
