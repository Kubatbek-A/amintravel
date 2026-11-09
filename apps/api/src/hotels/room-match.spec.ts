import { describe, expect, it } from 'vitest';
import { matchRoom } from './room-match.js';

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
