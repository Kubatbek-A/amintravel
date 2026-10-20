import { describe, expect, it } from 'vitest';
import { historyText, PHOTO_MARKS, VOICE_MARKS, type VoiceState } from './ai-context.js';

const expired: VoiceState = { file: 'expired', extract: null, text: null, error: null };

/** A file that went past the days files are kept (stage 6, part 4), as a turn of the AI reads it. */
describe('a file of the customer that went in the history of a turn', () => {
  it('is marked as gone by the time files are kept, not as one to write again', () => {
    expect(VOICE_MARKS.expired).toBe('[голосовое сообщение, файл удалён по сроку хранения]');
    expect(PHOTO_MARKS.expired).toBe('[фото, файл удалён по сроку хранения]');
    expect(historyText({ type: 'audio', text: null, voice: expired })).toBe(VOICE_MARKS.expired);
    expect(historyText({ type: 'image', text: null, photo: expired })).toBe(PHOTO_MARKS.expired);
    expect(historyText({ type: 'image', text: 'Вот такой отель', photo: expired })).toBe(
      `${PHOTO_MARKS.expired}\n${PHOTO_MARKS.caption} Вот такой отель`,
    );
  });
});
