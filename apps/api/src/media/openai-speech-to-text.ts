import { inspect } from 'node:util';
import OpenAI, { toFile } from 'openai';
import { OPENAI_BASE_URL, toModelError } from '../ai/openai-model-client.js';
import type { Secret } from '../config/secret.js';
import {
  type SpeechRequest,
  type SpeechResult,
  type SpeechToText,
  STT_TIMEOUT_MS,
} from './speech-to-text.js';

export interface OpenAiSpeechToTextOptions {
  /** The key of the configuration (OPENAI_API_KEY): the client never reads the environment. */
  apiKey: Secret;
  /** OPENAI_BASE_URL by default; a test's own server. */
  baseURL?: string;
  timeoutMs?: number;
}

/**
 * The recognition of speech through OpenAI's SDK (`POST /v1/audio/transcriptions`), in the worker
 * only, set up as OpenAiModelClient is: the key, the address, the organization and the project (none)
 * and the log level (off) given here, never read from the environment; no retries (the queue
 * repeats a failed job). The file goes in the body of the request — never through the Files API,
 * never as a link to our storage. A failure is read by the SDK's classes and the HTTP status
 * (toModelError), never by its text, which may echo the request.
 */
export class OpenAiSpeechToText implements SpeechToText {
  readonly #client: OpenAI;

  constructor(options: OpenAiSpeechToTextOptions) {
    this.#client = new OpenAI({
      apiKey: options.apiKey.reveal(),
      adminAPIKey: null,
      organization: null,
      project: null,
      webhookSecret: null,
      baseURL: options.baseURL ?? OPENAI_BASE_URL,
      timeout: options.timeoutMs ?? STT_TIMEOUT_MS,
      maxRetries: 0,
      logLevel: 'off',
    });
  }

  async transcribe(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult> {
    try {
      const answer = await this.#client.audio.transcriptions.create(
        {
          file: await toFile(request.audio, request.fileName, { type: request.mimeType }),
          model: request.model,
          response_format: 'json',
          ...(request.languages.length === 0 ? {} : { languages: [...request.languages] }),
          ...(request.prompt === '' ? {} : { prompt: request.prompt }),
        },
        signal ? { signal } : {},
      );
      return {
        text: typeof answer.text === 'string' ? answer.text : '',
        languages: (answer.languages ?? []).map((language) => language.code),
        seconds: answer.usage?.type === 'duration' ? answer.usage.seconds : undefined,
      };
    } catch (error) {
      throw toModelError(error, signal);
    }
  }

  /** Nothing of the client (its key above all) shows in a log line or a printout. */
  toJSON(): string {
    return 'OpenAiSpeechToText';
  }

  [inspect.custom](): string {
    return 'OpenAiSpeechToText';
  }
}
