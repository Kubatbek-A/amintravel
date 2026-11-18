import { describe, expect, it } from 'vitest';
import { agencyNote, markOf, PriorityMatcher, type PriorityRow } from './priority-match.js';

let made = 0;
/** A row of the agency's list: a hotel in the list, nothing more, unless `extra` says. */
const row = (name: string, extra: Partial<PriorityRow> = {}): PriorityRow => {
  made += 1;
  return {
    id: `row-${made}`,
    name,
    kind: 'hotel',
    aliases: [],
    first: false,
    last: false,
    segment: null,
    adultsOnlyFrom: null,
    beachLine: null,
    note: null,
    ...extra,
  };
};
const nameOf = (found: PriorityRow | undefined) => found?.name ?? null;

describe('the names of the agency list against the names of the suppliers (stage 10, part 1)', () => {
  it('takes a short name only as it is: LAGO HOTEL, HOTEL VISTA', () => {
    const matcher = new PriorityMatcher([row('LAGO HOTEL'), row('HOTEL VISTA')]);

    expect(nameOf(matcher.match('Lago Hotel 5*'))).toBe('LAGO HOTEL');
    expect(nameOf(matcher.match('LAGO HOTEL'))).toBe('LAGO HOTEL');
    expect(nameOf(matcher.match('Hotel Vista'))).toBe('HOTEL VISTA');
    for (const other of [
      'Lago Resort',
      'Lago Hotel Side',
      'Club Lago',
      'Vista Hotel',
      'Vista Resort Pattaya',
      'Bella Vista Hotel',
    ]) {
      expect([other, nameOf(matcher.match(other))]).toEqual([other, null]);
    }
  });

  it('takes the stars, the case, «Hotel», «Resort», «& Spa» and the order of the words as one name', () => {
    const matcher = new PriorityMatcher([
      row('KAYA BELEK HOTEL'),
      row('PORT NATURE LUXURY RESORT'),
      row('Nha Trang Horizon'),
      row('Novotel Phuket Vintage Park'),
    ]);

    expect(nameOf(matcher.match('Kaya Belek'))).toBe('KAYA BELEK HOTEL');
    expect(nameOf(matcher.match('Port Nature Luxury Resort Hotel & Spa'))).toBe(
      'PORT NATURE LUXURY RESORT',
    );
    expect(nameOf(matcher.match('Horizon Nha Trang Hotel 5*'))).toBe('Nha Trang Horizon');
    expect(nameOf(matcher.match('Novotel Phuket Vintage Park Resort'))).toBe(
      'Novotel Phuket Vintage Park',
    );
  });

  it('takes a name of three words and more that the supplier goes on after, never one of two', () => {
    const matcher = new PriorityMatcher([
      row('Movenpick Resort Al Marjan Island'),
      row('GLOW MIRA KARON BEACH'),
      row('NOVOTEL PHUKET RESORT'),
      row('NOVOTEL PHUKET KATA AVISTA RESORT & SPA'),
      row('Peninsula Hotel'),
    ]);

    expect(nameOf(matcher.match('Movenpick Resort Al Marjan Island Ras Al Khaimah'))).toBe(
      'Movenpick Resort Al Marjan Island',
    );
    expect(nameOf(matcher.match('Glow Mira Karon Beach Phuket'))).toBe('GLOW MIRA KARON BEACH');
    // «Novotel Phuket» is two words: the other Novotels of Phuket are not it.
    expect(nameOf(matcher.match('Novotel Phuket Kata Avista Resort & Spa'))).toBe(
      'NOVOTEL PHUKET KATA AVISTA RESORT & SPA',
    );
    expect(nameOf(matcher.match('Novotel Phuket Kamala Beach'))).toBeNull();
    expect(nameOf(matcher.match('Novotel Phuket Resort'))).toBe('NOVOTEL PHUKET RESORT');
    expect(nameOf(matcher.match('Peninsula Hotel Danang'))).toBeNull();
  });

  it('takes the former names of either side: (ex. …) of the list and of the supplier', () => {
    const titanic = row('TITANIC DELUXE LARA', { aliases: ['TITANIC BEACH LARA'] });
    const pullman = row('Pullman Dubai Downtown', { aliases: ['Steigenberger Hotel'] });
    const matcher = new PriorityMatcher([titanic, pullman]);

    expect(matcher.match('Titanic Beach Lara')).toBe(titanic);
    expect(matcher.match('Titanic Deluxe Lara (ex. Titanic Beach Lara)')).toBe(titanic);
    expect(matcher.match('Pullman Dubai Downtown (ex. Steigenberger Hotel Business Bay)')).toBe(
      pullman,
    );
    expect(matcher.match('Steigenberger Hotel Business Bay')).toBeUndefined();
  });

  it('takes a chain whose words begin the name, a hotel of the list before its chain', () => {
    const rixos = row('RIXOS', { kind: 'chain', first: true });
    const sungate = row('RIXOS SUNGATE', { last: true });
    const gloria = row('GLORIA', { kind: 'chain', first: true });
    const vinpearl = row('Vinpearl', { kind: 'chain', segment: 'premium' });
    const beachfront = row('Vinpearl Beachfront Nha Trang');
    const matcher = new PriorityMatcher([rixos, sungate, gloria, vinpearl, beachfront]);

    expect(matcher.match('Rixos Downtown Antalya')).toBe(rixos);
    expect(matcher.match('Rixos Sungate')).toBe(sungate);
    expect(matcher.match('Gloria Serenity Resort')).toBe(gloria);
    expect(matcher.match('Glorious Hotel')).toBeUndefined();
    expect(matcher.match('Vinpearl Resort Nha Trang')).toBe(vinpearl);
    // A chain's word inside another name is not the chain: «Villa Gloria», «Melia Vinpearl …» (the
    // owner wrote these as rows of their own; another hotel of the chain — another name of its row).
    expect(matcher.match('Villa Gloria')).toBeUndefined();
    expect(matcher.match('Melia Vinpearl Cam Ranh Beach Resort')).toBeUndefined();
    expect(matcher.match('Vinpearl Beachfront Nha Trang')).toBe(beachfront);
    expect(matcher.match('Vinholidays Fiesta Phu Quoc')).toBeUndefined();
    // A chain is no hotel: its name alone does not make «Rixosa» or «Gloriana» one.
    expect(matcher.match('Rixosa Beach')).toBeUndefined();
  });

  it('tells two hotels of one loose name apart by the strict one', () => {
    const marina = row('MARINA PHUKET RESORT');
    const theMarina = row('The Marina Phuket Hotel');
    const matcher = new PriorityMatcher([marina, theMarina]);

    expect(matcher.match('Marina Phuket Resort')).toBe(marina);
    expect(matcher.match('The Marina Phuket Hotel')).toBe(theMarina);
  });

  it('takes a hotel of a chain by its own row when the supplier adds a town: RIXOS SUNGATE, not RIXOS', () => {
    const matcher = new PriorityMatcher([
      row('RIXOS', { kind: 'chain', first: true }),
      row('RIXOS SUNGATE', { last: true }),
      row('KIRMAN', { kind: 'chain' }),
      row('KIRMAN BELAZUR RESORT & SPA'),
    ]);

    expect(nameOf(matcher.match('Rixos Sungate Kemer'))).toBe('RIXOS SUNGATE');
    expect(nameOf(matcher.match('Rixos Sungate (Kem)'))).toBe('RIXOS SUNGATE');
    expect(nameOf(matcher.match('Rixos Premium Belek'))).toBe('RIXOS');
    expect(nameOf(matcher.match('Kirman Belazur Kumkoy'))).toBe('KIRMAN BELAZUR RESORT & SPA');
    expect(nameOf(matcher.match('Kirman Arycanda'))).toBe('KIRMAN');
  });

  it('tells how sure a match is: the own row before the chain', () => {
    const matcher = new PriorityMatcher([row('RIXOS', { kind: 'chain' }), row('RIXOS SUNGATE')]);

    expect(matcher.find('Rixos Sungate')?.tier).toBe(1);
    expect(matcher.find('Rixos Premium Belek')?.tier).toBe(5);
    expect(matcher.find('Club Med')).toBeUndefined();
  });

  it('matches nothing in an empty list, and nothing of an empty name', () => {
    expect(new PriorityMatcher([]).match('Rixos Sungate')).toBeUndefined();
    expect(new PriorityMatcher([row('LAGO HOTEL')]).match('   ')).toBeUndefined();
  });

  it('names the mark and writes the agency note: the mark, the segment, the age, the note', () => {
    expect(markOf(row('A', { first: true }))).toBe('first');
    expect(markOf(row('A', { last: true }))).toBe('last');
    expect(markOf(row('A'))).toBe('listed');
    expect(
      agencyNote(
        row('CORENDON PLAYA KEMER', { first: true, segment: 'middle', note: 'молодёжный отель' }),
      ),
    ).toBe('турфирма советует в первую очередь; средний и выше среднего; молодёжный отель');
    expect(agencyNote(row('ORANGE COUNTY RESORT KEMER', { adultsOnlyFrom: 18 }))).toBe(
      'турфирма советует; только для взрослых, с 18 лет',
    );
    expect(
      agencyNote(row('RIXOS SUNGATE', { last: true, segment: 'premium', note: 'устаревший' })),
    ).toBe('турфирма советует в последнюю очередь; премиум; устаревший');
    expect(agencyNote(row('Atlantis The Royal', { segment: 'lux' }))).toBe(
      'турфирма советует; люкс',
    );
    expect(agencyNote(row('Anvista Hotel', { segment: 'budget' }))).toBe(
      'турфирма советует; бюджетный',
    );
  });
});
