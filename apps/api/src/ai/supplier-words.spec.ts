import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { roomForAi } from './ai-format.js';
import { type ListedOffer, offerList } from './offer-list.js';
import { withoutSupplierWords } from './supplier-words.js';

describe('withoutSupplierWords (stage 10, part 93)', () => {
  it('takes out the market and the block of the dialogues of 2026-12-10', () => {
    const cases: [string, string][] = [
      ['Deluxe Room (Except Moldova Market)', 'Deluxe Room'],
      ['Deluxe Room Except Moldova Market', 'Deluxe Room'],
      ['Superior Room - Except Moldova Market', 'Superior Room'],
      ['King Deluxe Room with Bay View B Block', 'King Deluxe Room with Bay View'],
      ['Family Room (B Block) Except Moldova Market', 'Family Room'],
      ['Standard Room (RU Market)', 'Standard Room'],
      ['Standard Room Russian market only', 'Standard Room'],
      ['Twin Room (excl. CIS & Russia markets)', 'Twin Room'],
      ['Deluxe Sea View [Market: RU]', 'Deluxe Sea View'],
      ['Club Room Block A', 'Club Room'],
    ];
    for (const [name, clean] of cases)
      expect([name, withoutSupplierWords(name)]).toEqual([name, clean]);
  });

  it('keeps every room name of the supplier samples that has none of them', () => {
    const samples = JSON.parse(
      readFileSync(
        path.resolve(import.meta.dirname, '../../test/fixtures/samo/variants/variants.json'),
        'utf8',
      ),
    ) as { cases: { variants: string[][]; search: string[] }[] };
    const rooms = new Set(
      samples.cases.flatMap((one) => [one.search[0]!, ...one.variants.map((row) => row[0]!)]),
    );
    expect(rooms.size).toBeGreaterThan(50);
    for (const room of rooms)
      expect([room, withoutSupplierWords(room)]).toEqual([room, room.trim()]);
    // A building of the hotel in brackets is the hotel's, not a block of a contract.
    expect(withoutSupplierWords('DELUXE POOL VIEW (MAIN BUILDING)')).toBe(
      'DELUXE POOL VIEW (MAIN BUILDING)',
    );
    expect(withoutSupplierWords('Market View Room')).toBe('Market View Room');
    expect(withoutSupplierWords('Block')).toBe('Block');
  });

  it('is what the model and the customer read of a room', () => {
    expect(roomForAi('DELUXE ROOM (EXCEPT MOLDOVA MARKET)')).toBe('Deluxe Room');
    expect(roomForAi('King Deluxe Room with Bay View & Yas Theme Park Access B Block')).toBe(
      'King Deluxe Room with Bay View & Yas Theme Park Access',
    );
  });

  it('takes the service words out of the name of the hotel in the list of Instagram too (final review)', () => {
    const offer = {
      id: 'o1',
      index: 1,
      hotelName: 'Yas Island Resort B Block',
      stars: 5,
      resortName: 'Абу-Даби',
      room: 'Deluxe Room',
      meal: 'BB',
      checkIn: '2026-12-25',
      nights: 7,
      adults: 2,
      childrenAges: [],
      price: 3000,
      currency: 'USD',
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      raw: {},
    } as unknown as ListedOffer;
    const text = offerList({
      kind: 'hotels',
      links: new Map(),
      place: 'Абу-Даби',
      departure: 'Бишкек',
      offers: [offer],
      channel: 'instagram',
    })!.text;
    expect(text).toContain('№1 Yas Island Resort 5★');
    expect(text).not.toContain('B Block');
  });
});
