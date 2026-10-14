import { ModelError } from '../ai/model-client.js';
import type { SpeechRequest, SpeechResult, SpeechToText } from './speech-to-text.js';

/** One scripted answer: a result, a failure, or a function of the request that gives either. */
export type SpeechStep =
  | SpeechResult
  | ModelError
  | ((
      request: SpeechRequest,
      signal?: AbortSignal,
    ) => SpeechResult | ModelError | Promise<SpeechResult | ModelError>);

/** A request as the scripted recognition records it: all but the bytes, and how many there were. */
export type RecordedSpeechRequest = Omit<SpeechRequest, 'audio'> & { bytes: number };

/**
 * The recognition of speech of the tests (stage 5, part 4: no test reaches OpenAI). It answers each
 * request with the next step of its script and records every request; a request with no step left
 * fails the test loudly.
 */
export class ScriptedSpeechToText implements SpeechToText {
  readonly requests: RecordedSpeechRequest[] = [];
  #steps: SpeechStep[];

  constructor(steps: readonly SpeechStep[] = []) {
    this.#steps = [...steps];
  }

  /** Replaces what is left of the script, and forgets the requests recorded so far. */
  script(...steps: SpeechStep[]): this {
    this.#steps = [...steps];
    this.requests.length = 0;
    return this;
  }

  /** Steps not used yet. */
  get remaining(): number {
    return this.#steps.length;
  }

  async transcribe(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    if (signal?.aborted) throw new ModelError('cancelled');
    const { audio, ...rest } = request;
    this.requests.push({ ...rest, languages: [...rest.languages], bytes: audio.length });
    const step = this.#steps.shift();
    if (step === undefined) {
      throw new Error(
        `ScriptedSpeechToText: no answer scripted for request ${this.requests.length}`,
      );
    }
    const result = typeof step === 'function' ? await step(request, signal) : step;
    if (result instanceof ModelError) throw result;
    return { ...result, languages: [...result.languages] };
  }
}

/** What the scripted recognition heard: the text, the languages, the seconds billed. */
export function speechText(
  text: string,
  options: { languages?: string[]; seconds?: number } = {},
): SpeechResult {
  return { text, languages: options.languages ?? [], seconds: options.seconds };
}
