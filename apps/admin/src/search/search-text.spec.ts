import {
  OFFER_AVAILABILITY,
  SEARCH_SKIP_REASONS,
  SEARCH_UNAVAILABLE_REASONS,
  SEARCH_UNKNOWN_FIELDS,
  SUPPLIER_ERROR_KINDS,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { UNKNOWN_OPTIONS_SHOWN, unknownText } from './search-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the «Поиск туров» section', () => {
  it('names every kind of supplier failure, reason to skip one, availability, and reason not to search', () => {
    for (const kind of SUPPLIER_ERROR_KINDS) {
      expect(i18n.exists(`search.errorKinds.${kind}`), kind).toBe(true);
    }
    for (const reason of SEARCH_SKIP_REASONS) {
      expect(i18n.exists(`search.skipReasons.${reason}`), reason).toBe(true);
    }
    for (const value of OFFER_AVAILABILITY) {
      expect(i18n.exists(`search.availability.${value}`), value).toBe(true);
    }
    for (const reason of SEARCH_UNAVAILABLE_REASONS) {
      expect(i18n.exists(`search.unavailable.${reason}`), reason).toBe(true);
    }
    for (const field of SEARCH_UNKNOWN_FIELDS) {
      expect(i18n.exists(`search.unknown.${field}`), field).toBe(true);
    }
  });

  it(`shows at most ${UNKNOWN_OPTIONS_SHOWN} names in place of an unknown one, and counts the rest`, () => {
    const options = Array.from({ length: UNKNOWN_OPTIONS_SHOWN + 4 }, (_, index) => `К${index}`);

    const lines = unknownText(
      { kind: 'unknown', field: 'departure', values: ['Караганда'], options },
      t,
    );

    expect(lines[0]).toBe('Такого города вылета у поставщиков нет: Караганда.');
    expect(lines[1]).toMatch(/^Есть: К0, К1, .* К29 и ещё 4$/);
  });

  it('shows no list when there is nothing to offer', () => {
    expect(
      unknownText({ kind: 'unknown', field: 'meals', values: ['HB', 'FB'], options: [] }, t),
    ).toEqual(['Такого питания нет: HB, FB.']);
  });
});
