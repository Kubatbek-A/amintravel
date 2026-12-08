import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type BookingPageRoom, readBookingPage } from './booking-page.js';
import {
  categoryOfParty,
  type RoomFacts,
  roomCategories,
  roomFitsParty,
} from './room-categories.js';

const SAMPLES = join(import.meta.dirname, '../../../../docs/discovery/booking-probe/samples');

function roomsOf(sample: string): BookingPageRoom[] {
  const page = readBookingPage(
    gunzipSync(readFileSync(join(SAMPLES, `${sample}.html.gz`))).toString('utf8'),
  );
  if (page.state !== 'hotel') throw new Error(`${sample} is no page of a hotel`);
  return page.rooms;
}

const ROOM: RoomFacts = {
  name: 'Номер',
  typeName: null,
  description: null,
  adults: 2,
  children: 0,
  guests: 2,
  beds: [],
  extraBeds: 0,
};
const of = (room: Partial<RoomFacts>) => roomCategories({ ...ROOM, ...room });

describe('the categories of a type of room (stage 10, part 71; task 12, items 19–20)', () => {
  it('counts for one, two and three by the adults: N or N + 1, the guests when the adults are not said', () => {
    expect(of({ adults: 1, guests: 1 })).toEqual(['single']);
    expect(of({ adults: 2 })).toEqual(['single', 'double']);
    expect(of({ adults: 3, guests: 3 })).toEqual(['double', 'triple']);
    expect(of({ adults: 4, guests: 4 })).toEqual(['triple']);
    // A villa for nine is a room for none of them.
    expect(of({ adults: 9, guests: 9 })).toEqual([]);
    expect(of({ adults: null, guests: 3 })).toEqual(['double', 'triple']);
    expect(of({ adults: null, guests: null })).toEqual([]);
  });

  it('counts with children by the children, by more guests than adults, or by the family type', () => {
    expect(of({ children: 1, guests: 3 })).toContain('family');
    // Belek: no children said, four guests for two adults.
    expect(of({ children: 0, guests: 4 })).toContain('family');
    expect(of({ typeName: 'Семейный' })).toContain('family');
    expect(of({ name: 'Family Room' })).toContain('family');
    expect(of({})).not.toContain('family');
    // A room for adults only takes no children, whatever the guests.
    expect(of({ name: 'Улучшенный номер, 12+', guests: 4 })).not.toContain('family');
    expect(of({ name: 'Deluxe Room (Adults Only)', guests: 4 })).not.toContain('family');
  });

  it('counts an extra bed only where a bed is named: the most guests alone is none', () => {
    expect(of({ guests: 4, children: 2 })).not.toContain('extra_bed');
    expect(of({ extraBeds: 1 })).toContain('extra_bed');
    expect(of({ beds: [[{ kind: 'LARGE_DOUBLE_BED', count: 1 }]] })).not.toContain('extra_bed');
    expect(
      of({
        beds: [
          [{ kind: 'LARGE_DOUBLE_BED', count: 1 }],
          [
            { kind: 'SINGLE_BED', count: 2 },
            { kind: 'SOFA_BED', count: 1 },
          ],
        ],
      }),
    ).toContain('extra_bed');
    expect(of({ description: 'В номере есть диван-кровать.' })).toContain('extra_bed');
    expect(of({ name: 'Двухместный номер с доп. кроватью' })).toContain('extra_bed');
    expect(of({ name: 'Deluxe Room with Extra Bed' })).toContain('extra_bed');
    expect(of({ description: 'A sofa bed is provided.' })).toContain('extra_bed');
    expect(of({ extraBeds: null })).not.toContain('extra_bed');
  });

  it('counts connecting rooms by the words of the name only', () => {
    expect(of({ name: 'Смежные номера' })).toContain('connecting');
    expect(of({ name: 'Connecting Family Room' })).toContain('connecting');
    expect(of({ name: 'Два сообщающихся номера' })).toContain('connecting');
    expect(of({ description: 'Номера могут быть смежными по запросу.' })).not.toContain(
      'connecting',
    );
  });

  it('reads the types of rooms of the three samples of the probe', () => {
    const table = (sample: string) =>
      roomsOf(sample).map((room) => [room.name, roomCategories(room).join(' ')]);

    expect(table('01-ae')).toEqual([
      ['Номер «Делюкс» с кроватью размера «king-size»', 'single double family extra_bed'],
      ['Двухместный номер Делюкс', 'single double family extra_bed'],
      [
        'Номер Делюкс с кроватью размера «king-size» и видом на гавань',
        'single double family extra_bed',
      ],
      ['Двухместный номер Делюкс с видом на гавань', 'single double family extra_bed'],
      ['Суперлюкс с кроватью размера «king-size»', 'double triple family extra_bed'],
      // Two adults and two children, no extra bed: a family room of four beds.
      ['Семейный номер «Делюкс»', 'triple family'],
      ['Большой двухместный номер с 1 кроватью', 'double triple family extra_bed'],
    ]);
    expect(table('08-tr')).toEqual([
      ['Улучшенный номер с видом на гольф-поле', 'single double family extra_bed'],
      [
        'Улучшенный двухместный номер с 1 кроватью или 2 отдельными кроватями и видом на море',
        'single double family extra_bed',
      ],
      ['Семейный номер, вид на поле для гольфа', 'double triple family extra_bed'],
      ['Улучшенный номер у кромки бассейна', 'single double family extra_bed'],
      // A suite of four adults and four guests: no children said.
      ['Улучшенный двухуровневый номер у кромки бассейна', 'triple'],
      ['Номер «Лагуна и гольф» у кромки бассейна', 'single double family extra_bed'],
      ['Номер «Лагуна и пляж» у кромки бассейна', 'single double family extra_bed'],
      ['Улучшенный номер с видом на поле для гольфа, 12+', 'double triple extra_bed'],
      [
        'Улучшенный двухместный номер с 1 кроватью или 2 отдельными кроватями и видом на море, 12+',
        'double triple extra_bed',
      ],
      ['Улучшенный номер у кромки бассейна, 12+', 'double triple extra_bed'],
      ['Семейный номер с видом на море', 'triple family extra_bed'],
      ['Семейный двухуровневый номер', 'triple family'],
      ['Семейный люкс на крыше с джакузи', 'double triple family'],
      ['Двухуровневый номер «Гранд» у кромки бассейна', 'triple family'],
      ['Семейный номер «Гранд»', 'triple family'],
    ]);
    expect(table('10-vn')).toEqual([
      ['Номер-студия с кроватью размера "king-size" и балконом', 'single double family'],
      [
        'Номер-студио с кроватью размера «king-size» и балконом, вид на море',
        'single double family extra_bed',
      ],
      ['Номер-студио с 2 отдельными кроватями и балконом', 'single double family extra_bed'],
      ['Семейный номер-студио с 2 спальнями и видом на море', 'triple family extra_bed'],
      [
        'Вилла с 1 спальней и собственным бассейном, вид на озеро',
        'single double family extra_bed',
      ],
      ['Вилла с 2 спальнями и собственным бассейном, вид на озеро', 'triple family extra_bed'],
      ['Вилла с 3 спальнями и собственным бассейном, рядом с пляжем', 'family extra_bed'],
      ['Вилла с 3 спальнями и собственным бассейном, вид на озеро', 'family extra_bed'],
      [
        'Семейная двухуровневая вилла с 3 спальнями и собственным бассейном, вид на озеро',
        'family',
      ],
      // Two adults and a child, no extra bed.
      [
        'Номер-студия с кроватью размера «king-size», балконом и видом на бассейн',
        'single double family',
      ],
      [
        'Номер-студия с кроватью размера «king-size», балконом и выходом к бассейну',
        'single double family',
      ],
      // A villa for nine: none of one, two, three.
      ['Президентская вилла с 4 спальнями, бассейном и видом на море', 'family'],
      ['Апартаменты с 2 спальнями и видом на море', 'triple family'],
    ]);
  });
});

describe('whether a type of room holds the party of a tour', () => {
  it('holds it when the adults fit and the guests in all fit', () => {
    // Two adults and two children, no extra bed (Stella Di Mare: 4 adults, 4 guests).
    const family = roomsOf('01-ae').find((room) => room.name === 'Семейный номер «Делюкс»')!;
    expect(roomFitsParty(family, 2, 2)).toBe(true);
    expect(roomCategories(family)).not.toContain('extra_bed');
    // Two adults, two children at most, three guests in all: 2 + 1, not 2 + 2.
    const deluxe = roomsOf('01-ae')[0]!;
    expect(roomFitsParty(deluxe, 2, 1)).toBe(true);
    expect(roomFitsParty(deluxe, 2, 2)).toBe(false);
    expect(roomFitsParty(deluxe, 3, 0)).toBe(false);
    // Guests not said: the adults and the children.
    expect(roomFitsParty({ adults: 2, children: 1, guests: null }, 2, 1)).toBe(true);
    expect(roomFitsParty({ adults: 2, children: null, guests: null }, 2, 1)).toBe(false);
    expect(roomFitsParty({ adults: null, children: null, guests: null }, 1, 0)).toBe(false);
  });

  it('names the category of a party: with children, else by the adults', () => {
    expect(categoryOfParty(2, 1)).toBe('family');
    expect(categoryOfParty(1, 0)).toBe('single');
    expect(categoryOfParty(2, 0)).toBe('double');
    expect(categoryOfParty(3, 0)).toBe('triple');
    expect(categoryOfParty(4, 0)).toBeNull();
  });
});
