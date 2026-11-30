import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { HOTEL_ON_REQUEST } from './ai-format.js';
import { HANDOFF_FALLBACK_TEXT } from './ai-replies.js';
import { INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
import { nightsWords, ON_REQUEST_ALL_LINE, ON_REQUEST_LINE } from './offer-list.js';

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
      includesLine(['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание']),
      INCLUDED_HEAD,
      ...includedPoints(['перелёт', 'групповой трансфер', 'проживание'], 'Air Astana', (w) => w),
      nightsWords(8, 7),
    ]) {
      expect([text, LONG_DASH.test(text)]).toEqual([text, false]);
    }
    expect(HANDOFF_FALLBACK_TEXT).toBe(
      'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
    );
  });

  it('gives the model the samples of phrases it repeats with a short hyphen', () => {
    expect(AI_RULES).toContain('(«05.01-12.01, 7 ночей»)');
    // Stage 10, part 34b: the sample of the cheaper date went with it (the owner, 2026-11-26).
    expect(AI_RULES).not.toContain('<cheaper_by>');
    expect(AI_RULES).toContain('(«На майские, 1-9 мая, нашлись варианты…»)');
  });

  it('tells of the lost days of Hainan when the customer chose it, not in the list of the directions', () => {
    const notes = SETTINGS['ai.seasonNotes'].default.notes;

    expect(LONG_DASH.test(notes)).toBe(false);
    expect(notes).toContain(
      'Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори.',
    );
    expect(notes).not.toContain('предупреждай');
  });
});
