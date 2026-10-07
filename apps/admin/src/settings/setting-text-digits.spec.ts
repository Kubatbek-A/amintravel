import { describe, expect, it, vi } from 'vitest';
import { formatNumber } from './setting-text.js';

// The panel shows a rate with as many decimals as the registry allows, not a number of its own:
// raising the precision of rates must not make the panel round them.
vi.mock('@amin/contracts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@amin/contracts')>()),
  KGS_RATE_FRACTION_DIGITS: 6,
}));

describe('the numbers of the settings', () => {
  it('keeps every decimal a rate may have', () => {
    expect(formatNumber(0.172_713)).toBe('0,172713');
  });
});
