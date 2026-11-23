import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { HOTEL_ON_REQUEST } from './ai-format.js';
import { HANDOFF_FALLBACK_TEXT } from './ai-replies.js';
import { nightsWords, ON_REQUEST_ALL_LINE, ON_REQUEST_LINE, PACKAGE_LINES } from './offer-list.js';

/*
 * The texts the code writes to the customer itself (stage 10, part 25; the owner, 2026-11-23:
 * «короткий дефис вместо длинного тире»): a short hyphen, never a long or a middle dash.
 */

const LONG_DASH = /[—–]/u;

describe('the texts the code writes to the customer (stage 10, part 25)', () => {
  it('have a short hyphen, never a long or a middle dash', () => {
    for (const text of [
      HANDOFF_FALLBACK_TEXT,
      HOTEL_ON_REQUEST,
      ON_REQUEST_LINE,
      ON_REQUEST_ALL_LINE,
      ...PACKAGE_LINES,
      SETTINGS['ai.packageIncludes'].default.list,
      nightsWords(8, 7),
    ]) {
      expect([text, LONG_DASH.test(text)]).toEqual([text, false]);
    }
    expect(HANDOFF_FALLBACK_TEXT).toBe(
      'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
    );
  });
});
