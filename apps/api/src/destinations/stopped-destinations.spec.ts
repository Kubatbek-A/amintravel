import { describe, expect, it } from 'vitest';
import { isStopped, stopList } from './stopped-destinations.js';

describe('the directions not sold now (stage 6, part 5l)', () => {
  const stops = stopList({
    countries: 'Египет, Egypt,  Шарм-эль-Шейх , , Хургада',
    reason: 'новые правила',
  });

  it('reads the names, without spaces and empty ones', () => {
    expect(stops.names).toEqual(['Египет', 'Egypt', 'Шарм-эль-Шейх', 'Хургада']);
    expect(stops.reason).toBe('новые правила');
  });

  it('compares a name as people write it, and only the whole name', () => {
    expect(isStopped('египет', stops)).toBe(true);
    expect(isStopped('  ЕГИПЕТ ', stops)).toBe(true);
    expect(isStopped('EGYPT', stops)).toBe(true);
    expect(isStopped('шарм-эль-шейх', stops)).toBe(true);
    expect(isStopped('Турция', stops)).toBe(false);
  });

  it('stops nothing with an empty list: the owner lifts the stop by the setting', () => {
    const none = stopList({ countries: '  ', reason: 'x' });
    expect(none.names).toEqual([]);
    expect(isStopped('Египет', none)).toBe(false);
  });
});
