import { SEARCH_MAX_OPTIONS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { distinctNames } from './search-names.js';

const KOMPAS = 'kompas-id';
const CRYSTAL = 'crystal-id';

describe('distinctNames', () => {
  it('gives each name once, in Russian alphabetical order', () => {
    const rows = [
      { supplierId: KOMPAS, name: 'Турция' },
      { supplierId: KOMPAS, name: 'Египет' },
      { supplierId: CRYSTAL, name: 'Турция' },
      { supplierId: CRYSTAL, name: 'ОАЭ' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Египет', 'ОАЭ', 'Турция']);
  });

  it('takes names that differ in case, ё or spaces for one, written as the first supplier writes it', () => {
    const rows = [
      { supplierId: CRYSTAL, name: 'ШАРМ-ЭЛЬ-ШЕЙХ' },
      { supplierId: KOMPAS, name: ' Шарм-эль-Шейх ' },
      { supplierId: CRYSTAL, name: 'Алёнушка' },
      { supplierId: KOMPAS, name: 'Аленушка' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Аленушка', 'Шарм-эль-Шейх']);
    expect(distinctNames(rows, [CRYSTAL, KOMPAS])).toEqual(['Алёнушка', 'ШАРМ-ЭЛЬ-ШЕЙХ']);
  });

  it('gives the same list whatever the order of the rows', () => {
    const rows = [
      { supplierId: KOMPAS, name: 'анталья' },
      { supplierId: KOMPAS, name: 'Анталья' },
      { supplierId: CRYSTAL, name: 'АНТАЛЬЯ' },
    ];

    expect(distinctNames(rows, [KOMPAS, CRYSTAL])).toEqual(['Анталья']);
    expect(distinctNames([...rows].reverse(), [KOMPAS, CRYSTAL])).toEqual(['Анталья']);
  });

  it('leaves out a name that is only spaces', () => {
    expect(distinctNames([{ supplierId: KOMPAS, name: '  ' }], [KOMPAS])).toEqual([]);
  });

  it(`gives at most ${SEARCH_MAX_OPTIONS} names`, () => {
    const rows = Array.from({ length: SEARCH_MAX_OPTIONS + 20 }, (_, index) => ({
      supplierId: KOMPAS,
      name: `Отель ${String(index).padStart(4, '0')}`,
    }));

    const names = distinctNames(rows, [KOMPAS]);

    expect(names).toHaveLength(SEARCH_MAX_OPTIONS);
    expect(names[0]).toBe('Отель 0000');
  });
});
