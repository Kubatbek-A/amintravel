import { describe, expect, it } from 'vitest';
import { ModelError } from '../ai/model-client.js';
import { readOggOpus } from './ogg-opus.js';
import { oggOpusSample } from './ogg-opus-sample.js';
import { ScriptedSpeechToText, speechText } from './scripted-speech-to-text.js';
import {
  NoKeySpeechToText,
  STT_LANGUAGES,
  STT_MAX_BYTES,
  STT_OGG_UPLOAD,
  STT_PROMPT,
  STT_UNREAD_MAX_BYTES,
  type SpeechRequest,
  speechUpload,
} from './speech-to-text.js';

const VOICE = oggOpusSample({ seconds: 4 }).bytes;

describe('a voice message made ready for the recognition of speech', () => {
  it('sends a voice note of WhatsApp as it is, its duration read from the file', () => {
    const upload = speechUpload(VOICE, 'audio/ogg; codecs=opus', 'ogg');

    expect(upload).toEqual({
      audio: VOICE,
      fileName: 'voice.ogg',
      mimeType: 'audio/ogg',
      seconds: 4,
      known: true,
    });
  });

  it('repacks it into WebM when Ogg is not taken, the same duration', () => {
    const upload = speechUpload(VOICE, 'audio/ogg; codecs=opus', 'webm');

    expect(upload).toMatchObject({
      fileName: 'voice.webm',
      mimeType: 'audio/webm',
      seconds: 4,
      known: true,
    });
    expect('audio' in upload && Array.from(upload.audio.subarray(0, 4))).toEqual([
      0x1a, 0x45, 0xdf, 0xa3,
    ]);
  });

  it('sends another format OpenAI takes as it is, its duration guessed by its size', () => {
    const mp3 = new Uint8Array(40_000);

    expect(speechUpload(mp3, 'audio/mpeg', 'ogg')).toEqual({
      audio: mp3,
      fileName: 'voice.mp3',
      mimeType: 'audio/mpeg',
      seconds: 10,
      known: false,
    });
    expect(speechUpload(mp3, 'audio/mp4', 'ogg')).toMatchObject({ fileName: 'voice.m4a' });
    expect(speechUpload(mp3, 'Audio/WAV', 'ogg')).toMatchObject({ fileName: 'voice.wav' });
  });

  it('takes a voice note of Instagram, which comes as an MP4 file with the type of a video', () => {
    const mp4 = new Uint8Array(46_581);

    expect(speechUpload(mp4, 'video/mp4', 'ogg')).toEqual({
      audio: mp4,
      fileName: 'voice.mp4',
      mimeType: 'audio/mp4',
      seconds: mp4.length / 4_000,
      known: false,
    });
  });

  it('refuses what OpenAI does not take, Ogg that is not Opus, and what is too large', () => {
    expect(speechUpload(VOICE, 'audio/amr', 'ogg')).toEqual({ refused: 'format' });
    expect(speechUpload(VOICE, null, 'ogg')).toEqual({ refused: 'format' });
    expect(speechUpload(VOICE, 'toString', 'ogg')).toEqual({ refused: 'format' });
    expect(
      speechUpload(oggOpusSample({ seconds: 1, head: 'vorbis' }).bytes, 'audio/ogg', 'ogg'),
    ).toEqual({ refused: 'unreadable' });
    expect(speechUpload(new Uint8Array(STT_MAX_BYTES + 1), 'audio/ogg', 'ogg')).toEqual({
      refused: 'too_large',
    });
    expect(speechUpload(new Uint8Array(STT_UNREAD_MAX_BYTES + 1), 'audio/mpeg', 'ogg')).toEqual({
      refused: 'too_large',
    });
  });

  it('sends Ogg as it is and no hint of the language: the probe found `ky` refused', () => {
    expect(STT_OGG_UPLOAD).toBe('ogg');
    expect(STT_LANGUAGES).toEqual([]);
    expect(readOggOpus(VOICE)?.seconds).toBe(4);
  });

  it('hints at Russian or Kyrgyz speech written in Cyrillic, naming no language (stage 5, part 6c)', () => {
    expect(STT_PROMPT).toContain('на русском или кыргызском языке');
    expect(STT_PROMPT).toContain('кириллицей');
    expect(STT_PROMPT).toContain('без перевода');
    expect(STT_PROMPT).toMatch(/[ңөү]/);
    // Words, not a question of a customer: the model may give its hint back for a silent note.
    expect(STT_PROMPT).not.toContain('?');
    expect(STT_PROMPT).not.toMatch(/[a-z]/i);
    expect(STT_LANGUAGES).toEqual([]);
  });

  it('hints at the words of a tour in both languages: the directions, the children, the ages, the months (stage 10, part 37a)', () => {
    for (const word of [
      'Хайнань',
      'Санья',
      'Дадунхай',
      'Пхукет',
      'балдар',
      'жаш',
      'чоң киши',
      'январь',
    ]) {
      expect([word, STT_PROMPT.includes(word)]).toEqual([word, true]);
    }
    // No order to write the numbers in digits: a word heard badly would come back a sure number.
    expect(STT_PROMPT).not.toContain('цифр');
    expect(STT_PROMPT.length).toBeLessThanOrEqual(400);
  });
});

describe('the scripted recognition of speech', () => {
  const request: SpeechRequest = {
    audio: VOICE,
    fileName: 'voice.ogg',
    mimeType: 'audio/ogg',
    model: 'gpt-transcribe',
    languages: ['ru', 'ky'],
    prompt: 'турфирма',
  };

  it('answers with its script, records each request without its bytes, and fails loudly past it', async () => {
    const speech = new ScriptedSpeechToText([
      speechText('Хочу в Турцию', { languages: ['ru'], seconds: 4 }),
      new ModelError('unavailable', { status: 503 }),
    ]);

    await expect(speech.transcribe(request)).resolves.toEqual({
      text: 'Хочу в Турцию',
      languages: ['ru'],
      seconds: 4,
    });
    await expect(speech.transcribe(request)).rejects.toMatchObject({ code: 'unavailable' });
    await expect(speech.transcribe(request)).rejects.toThrow('no answer scripted for request 3');
    expect(speech.requests[0]).toEqual({
      fileName: 'voice.ogg',
      mimeType: 'audio/ogg',
      model: 'gpt-transcribe',
      languages: ['ru', 'ky'],
      prompt: 'турфирма',
      bytes: VOICE.length,
    });
  });

  it('is cancelled by an aborted signal, and the server without a key has no recognition', async () => {
    const aborted = AbortSignal.abort();

    await expect(new ScriptedSpeechToText().transcribe(request, aborted)).rejects.toMatchObject({
      code: 'cancelled',
    });
    await expect(new NoKeySpeechToText().transcribe()).rejects.toMatchObject({ code: 'no_key' });
  });
});
