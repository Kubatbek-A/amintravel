import { describe, expect, it } from 'vitest';
import { SPEECH_MODEL, SPEECH_MODELS, speechCostUsd, speechModel } from './media.js';

describe('the models of the recognition of speech', () => {
  it('uses gpt-transcribe at $0.0045 a minute', () => {
    expect(SPEECH_MODELS.map((model) => [model.id, model.usdPerMinute])).toEqual([
      ['gpt-transcribe', 0.0045],
    ]);
    expect(speechModel(SPEECH_MODEL)).toBe(SPEECH_MODELS[0]);
    expect(speechModel('whisper-1')).toBeUndefined();
  });

  it('prices the seconds of audio, to eight decimals, never below nothing', () => {
    const model = speechModel(SPEECH_MODEL)!;

    expect(speechCostUsd(model, 60)).toBe(0.0045);
    expect(speechCostUsd(model, 30)).toBe(0.00225);
    expect(speechCostUsd(model, 1)).toBe(0.000075);
    expect(speechCostUsd(model, 7.3)).toBe(0.0005475);
    expect(speechCostUsd(model, 0)).toBe(0);
    expect(speechCostUsd(model, -5)).toBe(0);
  });
});
