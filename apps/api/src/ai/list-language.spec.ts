import { describe, expect, it } from 'vitest';
import { PRICE_DISCLAIMER } from './ai-context.js';
import { arrivalCity, arrivalListWords, arrivalWords } from './arrival.js';
import { KY_PRICE_LINE } from './list-words.js';
import { PRICE_LINE } from './offer-list.js';

/*
 * What reads or writes the list beside offer-list in the language of the turn (stage 10, part
 * 37b): the caveat of the price said once — by the Russian or the Kyrgyz line of the prices; the
 * landing in another city — in Kyrgyz by the name of the city, the model reads the Russian words.
 */
describe('what reads the list in Kyrgyz (stage 10, part 37b)', () => {
  it('takes the Kyrgyz line of the prices for the caveat said, as the Russian one', () => {
    expect(PRICE_DISCLAIMER.test(PRICE_LINE)).toBe(true);
    expect(PRICE_DISCLAIMER.test(KY_PRICE_LINE)).toBe(true);
    expect(PRICE_DISCLAIMER.test('Баасы 1 200 USD')).toBe(false);
  });

  it('writes the landing in Kyrgyz by the name of the city, else the Russian words', () => {
    const sharjah = arrivalCity(null, 'AE: Шарджа из Бишкека (Air Arabia)')!;

    expect(arrivalWords(sharjah)).toBe('прилёт в Шарджу');
    expect(arrivalListWords(sharjah, 'ky')).toBe('конуу: Шарджа');
    expect(arrivalListWords(sharjah, 'ru')).toBe('прилёт в Шарджу');
    expect(arrivalListWords(sharjah, null)).toBe('прилёт в Шарджу');
  });
});
