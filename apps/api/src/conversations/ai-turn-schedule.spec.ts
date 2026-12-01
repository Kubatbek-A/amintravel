import { describe, expect, it } from 'vitest';
import {
  FRAGMENT_SILENCE_SECONDS,
  isFragment,
  silenceAfter,
  silenceInSeries,
} from './ai-turn-schedule.js';

/*
 * A fragment of the customer (stage 10, part 34c — the dialogue of 26.11: «C», a slip of the
 * keyboard, was answered «Вы имеете в виду №4 или №5?» a second before the next message, 12 s after
 * it): the turn waits longer for the rest.
 */
describe('a fragment of the customer (stage 10, part 34c)', () => {
  it('is a letter or two with nothing but punctuation', () => {
    for (const text of ['C', 'с', 'С.', 'пр', ' x ']) {
      expect([text, isFragment(text)]).toEqual([text, true]);
    }
  });

  it('is never a number, a short answer, an emoji, a sign or a message', () => {
    for (const text of [
      '2',
      '№2',
      'да',
      'Да!',
      'ок',
      'OK',
      'no',
      'ия',
      'ну?',
      '👍',
      '+',
      '?',
      '',
      'нет',
      'Фукуок',
      'А виндхам гарден есть?',
    ]) {
      expect([text, isFragment(text)]).toEqual([text, false]);
    }
    expect(isFragment(null)).toBe(false);
  });

  it('waits FRAGMENT_SILENCE_SECONDS after one, the silence of the settings when it is longer', () => {
    const pace = { silenceSeconds: 8, seriesMaxSeconds: 40 };
    expect(FRAGMENT_SILENCE_SECONDS).toBe(20);
    expect(silenceAfter(pace, 'C')).toBe(20);
    expect(silenceAfter(pace, 'да')).toBe(8);
    expect(silenceAfter(pace, null)).toBe(8);
    expect(silenceAfter({ ...pace, silenceSeconds: 30 }, 'C')).toBe(30);
  });
});

/*
 * A message that comes while the turn waits (stage 10, part 49 — the task of 01.12: 8 runs of 108
 * superseded, the customer wrote again while the AI thought): the series waits longer than its
 * first message.
 */
describe('the silence of a series (stage 10, part 49)', () => {
  it('waits the silence of the series after a later message, never less than after the first', () => {
    const pace = { silenceSeconds: 8, seriesMaxSeconds: 40, seriesSilenceSeconds: 15 };
    expect(silenceInSeries(pace, 'А на март?')).toBe(15);
    expect(silenceInSeries(pace, 'C')).toBe(20);
    expect(silenceInSeries({ ...pace, silenceSeconds: 30 }, 'да')).toBe(30);
    expect(silenceInSeries({ ...pace, seriesSilenceSeconds: 0 }, 'да')).toBe(8);
    // A pace without it (read before the part): as the first message.
    expect(silenceInSeries({ silenceSeconds: 8, seriesMaxSeconds: 40 }, 'да')).toBe(8);
  });
});
