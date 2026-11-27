import { ModelError } from '../ai/model-client.js';
import { oggOpusToWebm, readOggOpus } from './ogg-opus.js';

/*
 * The recognition of speech (stage 5, part 4; the map of the stage, section 3: OpenAI
 * `gpt-transcribe`). The transcriber talks to it through SpeechToText only: OpenAiSpeechToText in
 * the worker, ScriptedSpeechToText in every test — no test reaches OpenAI. Another service is another
 * implementation; nothing else changes. A failure is a ModelError, as the model's: its code and the
 * HTTP status, never the request or the answer.
 */

/**
 * The languages the speech may be in (`languages` of `gpt-transcribe`, ISO 639-1); none — no hint,
 * the model tells the language itself. The probe of 2026-10-15 on the server: any request with `ky`
 * among the languages is refused (400), Ogg as it is and `ru` alone are taken, and so is no hint —
 * which hears every note and, unlike `['ru']`, does not force Kyrgyz speech into Russian.
 */
export const STT_LANGUAGES: readonly string[] = [];
/**
 * How a voice note of WhatsApp (Ogg Opus) goes to OpenAI: `ogg` — as it is; `webm` — the same packets
 * repacked into WebM (oggOpusToWebm), if the probe of part 4 shows that Ogg is refused.
 */
export const STT_OGG_UPLOAD: 'ogg' | 'webm' = 'ogg';
/**
 * A fixed hint (`prompt`): the same for everyone, never anything of the customer. The topic, and
 * that the speech is Russian or Kyrgyz, written in Cyrillic as said (stage 5, part 6c: a Kyrgyz note
 * came back in Latin letters, marked `en`); the language itself is not named (STT_LANGUAGES). The
 * Kyrgyz words show the model the letters ө, ү — words, not a question of a customer: a model may
 * give its hint back for a silent note, and a question there would be answered.
 */
export const STT_PROMPT =
  'Голосовое сообщение клиента турфирме на русском или кыргызском языке. Записывай кириллицей, как сказано, без перевода. Туры, курорты, отели, перелёт, даты, ночи, цены, взрослые, дети; Хайнань, Санья, Дадунхай, Пхукет, Нячанг, Анталия, Дубай; Түркия, Ысык-Көл, мейманкана, түн, баа, балдар, бала, жаш, чоң киши, январь, февраль.';
/** The longest one request may take: a note of five minutes takes seconds. */
export const STT_TIMEOUT_MS = 60_000;
/** The largest file OpenAI takes (25 MB). */
export const STT_MAX_BYTES = 25_000_000;
/**
 * A file whose duration is not read without decoding (not Ogg Opus) is sent only up to this size.
 * Its duration is guessed at UNREAD_BYTES_PER_SECOND, so `media.maxVoiceSeconds` (300 s) passes
 * such a file up to about 1.2 MB: an MP3 of 128 kbit/s up to some 75 s.
 */
export const STT_UNREAD_MAX_BYTES = 3 * 1024 * 1024;
/**
 * Bytes a second assumed for such a file, for the cost reserved before the request (32 kbit/s:
 * more seconds than most files have); the answer's seconds replace it.
 */
const UNREAD_BYTES_PER_SECOND = 4_000;

/** One request to the recognition of speech. */
export interface SpeechRequest {
  /** The file as it goes (speechUpload). */
  audio: Uint8Array;
  fileName: string;
  mimeType: string;
  model: string;
  /** The languages the speech may be in; none — no hint. */
  languages: readonly string[];
  /** A fixed hint of the topic; empty — none. */
  prompt: string;
}

/** What the recognition heard. */
export interface SpeechResult {
  text: string;
  /** The codes of the languages it heard; none when it could not tell. */
  languages: string[];
  /** The seconds of audio billed, when the answer tells them. */
  seconds: number | undefined;
}

/** Recognises one file. Throws ModelError, never retries: the queue repeats a failed job. */
export interface SpeechToText {
  transcribe(request: SpeechRequest, signal?: AbortSignal): Promise<SpeechResult>;
}

/** The token of the worker's SpeechToText. */
export const SPEECH_TO_TEXT = Symbol('SPEECH_TO_TEXT');

/** The recognition of a server without OPENAI_API_KEY: every request fails with `no_key`. */
export class NoKeySpeechToText implements SpeechToText {
  transcribe(): Promise<SpeechResult> {
    return Promise.reject(new ModelError('no_key'));
  }
}

/** A file made ready for the recognition. */
export interface SpeechUpload {
  audio: Uint8Array;
  fileName: string;
  mimeType: string;
  /** How long it is: read from the file (`known`), or guessed by its size. */
  seconds: number;
  known: boolean;
}

/** Why a file is not sent: a format OpenAI does not take, Ogg that is not Opus, too large. */
export type SpeechRefusal = 'format' | 'unreadable' | 'too_large';

/** The formats OpenAI takes, by the MIME type the channel gave (its parameters cut off). */
const FORMATS = new Map<string, { extension: string; mimeType: string }>([
  ['audio/ogg', { extension: 'ogg', mimeType: 'audio/ogg' }],
  ['audio/mpeg', { extension: 'mp3', mimeType: 'audio/mpeg' }],
  ['audio/mp3', { extension: 'mp3', mimeType: 'audio/mpeg' }],
  ['audio/mp4', { extension: 'm4a', mimeType: 'audio/mp4' }],
  ['audio/m4a', { extension: 'm4a', mimeType: 'audio/mp4' }],
  ['audio/x-m4a', { extension: 'm4a', mimeType: 'audio/mp4' }],
  // A voice note of Instagram comes as an MP4 file with the type of a video (live, 2026-11-18): only
  // the files of messages of the type audio get here, a video message is never recognised.
  ['video/mp4', { extension: 'mp4', mimeType: 'audio/mp4' }],
  ['audio/wav', { extension: 'wav', mimeType: 'audio/wav' }],
  ['audio/wave', { extension: 'wav', mimeType: 'audio/wav' }],
  ['audio/x-wav', { extension: 'wav', mimeType: 'audio/wav' }],
  ['audio/webm', { extension: 'webm', mimeType: 'audio/webm' }],
  ['audio/flac', { extension: 'flac', mimeType: 'audio/flac' }],
  ['audio/x-flac', { extension: 'flac', mimeType: 'audio/flac' }],
]);

/**
 * Makes a file ready for the recognition. Ogg Opus — a voice note of WhatsApp — is read for its
 * duration (and repacked into WebM when `oggUpload` says so); another format OpenAI takes goes as it
 * is, up to STT_UNREAD_MAX_BYTES, its duration guessed by its size. Anything else is refused.
 */
export function speechUpload(
  bytes: Uint8Array,
  mimeType: string | null,
  oggUpload: 'ogg' | 'webm' = STT_OGG_UPLOAD,
): SpeechUpload | { refused: SpeechRefusal } {
  const format = FORMATS.get((mimeType ?? '').split(';')[0]!.trim().toLowerCase());
  if (format === undefined) return { refused: 'format' };
  if (bytes.length > STT_MAX_BYTES) return { refused: 'too_large' };
  if (format.extension === 'ogg') {
    const ogg = readOggOpus(bytes);
    if (ogg === undefined) return { refused: 'unreadable' };
    return oggUpload === 'webm'
      ? {
          audio: oggOpusToWebm(ogg),
          fileName: 'voice.webm',
          mimeType: 'audio/webm',
          seconds: ogg.seconds,
          known: true,
        }
      : {
          audio: bytes,
          fileName: 'voice.ogg',
          mimeType: 'audio/ogg',
          seconds: ogg.seconds,
          known: true,
        };
  }
  if (bytes.length > STT_UNREAD_MAX_BYTES) return { refused: 'too_large' };
  return {
    audio: bytes,
    fileName: `voice.${format.extension}`,
    mimeType: format.mimeType,
    seconds: bytes.length / UNREAD_BYTES_PER_SECOND,
    known: false,
  };
}
