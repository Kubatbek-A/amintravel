import { AI_COST_FRACTION_DIGITS } from './ai-models.js';

/*
 * The recognition of speech for the customers' voice messages (stage 5, part 4). Its models are
 * code, not a setting, as AI_MODELS are: a new one is a release, after its price is read from
 * OpenAI's own page (developers.openai.com/api/docs/pricing, checked 2026-10-14).
 */

export interface SpeechModel {
  /** The model's id in a request. */
  readonly id: string;
  /** Its name in the admin panel. */
  readonly name: string;
  /** US dollars per minute of audio. */
  readonly usdPerMinute: number;
}

/**
 * The models the recognition may use, the one in use first: `gpt-transcribe` — OpenAI's cheapest
 * ($0.0045 a minute), recommended for recordings, several possible languages at once and mixed
 * speech (the map of stage 5, section 2).
 */
export const SPEECH_MODELS = [
  { id: 'gpt-transcribe', name: 'GPT Transcribe', usdPerMinute: 0.0045 },
] as const satisfies readonly SpeechModel[];

export type SpeechModelId = (typeof SPEECH_MODELS)[number]['id'];
/** The model of every transcription. */
export const SPEECH_MODEL: SpeechModelId = 'gpt-transcribe';

/** The model of an id; undefined for one the code does not have. */
export function speechModel(id: string): SpeechModel | undefined {
  return SPEECH_MODELS.find((model) => model.id === id);
}

/**
 * What `seconds` of audio cost, in US dollars, rounded to AI_COST_FRACTION_DIGITS decimals. The page
 * gives a price per minute; the answer tells the seconds billed (`usage.seconds`) — whether OpenAI
 * rounds them up is checked against the project's usage in the probe of part 4.
 */
export function speechCostUsd(model: SpeechModel, seconds: number): number {
  const scale = 10 ** AI_COST_FRACTION_DIGITS;
  return Math.round((Math.max(0, seconds) / 60) * model.usdPerMinute * scale) / scale;
}
