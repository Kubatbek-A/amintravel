import {
  aiCostUsd,
  aiModel,
  DEFAULT_AI_MODEL,
  SPEECH_MODEL,
  speechCostUsd,
  speechModel,
} from '@amin/contracts';
import { and, desc, eq } from 'drizzle-orm';
import { usageOf } from '../ai/ai-run-log.js';
import { type ModelClient, ModelError, type ModelRequest } from '../ai/model-client.js';
import type { Db } from '../db/client.js';
import { attachments, messages } from '../db/schema.js';
import { type SpeechToText, STT_PROMPT, speechUpload } from './speech-to-text.js';

/*
 * The probe of part 4 of stage 5 (`node dist/ai-media-probe.js`, in the worker's container): sends
 * the latest voice messages of the customers to the recognition of speech in every chosen format and
 * set of languages — does OpenAI take Ogg as WhatsApp records it, does it take `ky`, how long and
 * how much — and, with `--photo`, one photo to the model, for its tokens. It reports numbers and
 * codes only: never a transcript, a description, a name of a file or a key of the storage.
 */

/** The voices a probe takes by default, and at most. */
const PROBE_VOICES_DEFAULT = 5;
const PROBE_VOICES_MAX = 10;
/** Dollars one run may spend by default, and at most. */
const PROBE_USD_DEFAULT = 0.25;
const PROBE_USD_MAX = 1;
/** The photo the probe sends is at most this large (the map: photos up to 5 MB). */
export const PROBE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/** What the model is asked of the photo: the instruction of part 5, in short. */
const PHOTO_INSTRUCTIONS =
  'Опиши коротко, что на фото, и перепиши видимый текст. Не переписывай паспортные и другие личные данные — напиши «документ с личными данными».';

export interface ProbeArgs {
  voices: number;
  formats: ('ogg' | 'webm')[];
  languageSets: string[][];
  photo: boolean;
  maxUsd: number;
}

/** A stored file the probe sends. */
export interface ProbeFile {
  id: string;
  storageKey: string;
  mimeType: string | null;
  size: number | null;
}

/** One request of the probe: numbers and codes. */
export interface VoiceProbeLine {
  attachmentId: string;
  format: 'ogg' | 'webm';
  languages: string;
  ok: boolean;
  /** The ModelError's code (`rejected`, …) or a refusal of the file (`format`, `unreadable`). */
  code: string | null;
  status: number | null;
  /** Read from the file; null when it was not read. */
  fileSeconds: number | null;
  billedSeconds: number | null;
  /** The codes of the languages the model heard. */
  heard: string[];
  /** The length of the transcript: its text is never kept. */
  chars: number;
  ms: number;
  costUsd: number;
}

export interface PhotoProbeLine {
  attachmentId: string;
  ok: boolean;
  code: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ms: number;
}

export interface ProbeReport {
  voices: VoiceProbeLine[];
  photo: PhotoProbeLine | null;
  /** Ogg as it is: taken at least once (true), refused every time (false), not tried (null). */
  oggTaken: boolean | null;
  /** A request with `ky`: taken at least once, refused every time, not tried. */
  kyTaken: boolean | null;
  /** The time of a request for 30 s of speech, on average over the answered ones. */
  msPer30s: number | null;
  totalUsd: number;
  stoppedByBudget: boolean;
}

export interface ProbeDeps {
  voices: readonly ProbeFile[];
  photo: ProbeFile | undefined;
  read: (file: ProbeFile) => Promise<Uint8Array>;
  speech: SpeechToText;
  model: ModelClient;
  /** Each request, as soon as it is answered (stderr). */
  onLine: (line: VoiceProbeLine | PhotoProbeLine) => void;
}

const LANGUAGE_SETS: Record<string, string[][]> = {
  all: [['ru', 'ky'], ['ru']],
  'ru,ky': [['ru', 'ky']],
  ru: [['ru']],
  none: [[]],
};

/** The arguments: `--voices N`, `--format ogg|webm|both`, `--languages all|ru,ky|ru|none`, `--photo`, `--max-usd D`. */
export function parseProbeArgs(
  argv: readonly string[],
): { ok: true; args: ProbeArgs } | { ok: false; message: string } {
  const args: ProbeArgs = {
    voices: PROBE_VOICES_DEFAULT,
    formats: ['ogg', 'webm'],
    languageSets: LANGUAGE_SETS['all']!,
    photo: false,
    maxUsd: PROBE_USD_DEFAULT,
  };
  const usage =
    'usage: ai-media-probe [--voices 1-10] [--format ogg|webm|both] [--languages all|ru,ky|ru|none] [--photo] [--max-usd 0.01-1]';
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === '--photo') {
      args.photo = true;
      continue;
    }
    index += 1;
    if (flag === '--voices' && value !== undefined && /^\d+$/.test(value)) {
      args.voices = Number(value);
      if (args.voices < 1 || args.voices > PROBE_VOICES_MAX) return { ok: false, message: usage };
    } else if (flag === '--format' && (value === 'ogg' || value === 'webm' || value === 'both')) {
      args.formats = value === 'both' ? ['ogg', 'webm'] : [value];
    } else if (
      flag === '--languages' &&
      value !== undefined &&
      Object.hasOwn(LANGUAGE_SETS, value)
    ) {
      args.languageSets = LANGUAGE_SETS[value]!;
    } else if (flag === '--max-usd' && value !== undefined && /^\d+(\.\d+)?$/.test(value)) {
      args.maxUsd = Number(value);
      if (args.maxUsd < 0.01 || args.maxUsd > PROBE_USD_MAX) return { ok: false, message: usage };
    } else {
      return { ok: false, message: usage };
    }
  }
  return { ok: true, args };
}

/** The latest voice messages of the customers whose files are stored, newest first. */
export function latestVoices(db: Db, count: number): Promise<ProbeFile[]> {
  return latestFiles(db, 'audio', count);
}

/** The latest stored photo of a customer, or none. */
export async function latestPhoto(db: Db): Promise<ProbeFile | undefined> {
  return (await latestFiles(db, 'image', 1))[0];
}

async function latestFiles(db: Db, type: 'audio' | 'image', count: number): Promise<ProbeFile[]> {
  const rows = await db
    .select({
      id: attachments.id,
      storageKey: attachments.storageKey,
      mimeType: attachments.mimeType,
      size: attachments.size,
    })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .where(
      and(eq(messages.type, type), eq(messages.direction, 'in'), eq(attachments.status, 'stored')),
    )
    .orderBy(desc(attachments.createdAt))
    .limit(count);
  return rows.flatMap((row) =>
    row.storageKey === null ? [] : [{ ...row, storageKey: row.storageKey }],
  );
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Runs the probe: every voice in every format and set of languages, then the photo. */
export async function runMediaProbe(deps: ProbeDeps, args: ProbeArgs): Promise<ProbeReport> {
  const model = speechModel(SPEECH_MODEL)!;
  const lines: VoiceProbeLine[] = [];
  let totalUsd = 0;
  let stoppedByBudget = false;
  probing: for (const file of deps.voices.slice(0, args.voices)) {
    const bytes = await deps.read(file);
    for (const format of args.formats) {
      const upload = speechUpload(bytes, file.mimeType, format);
      for (const languages of args.languageSets) {
        const line: VoiceProbeLine = {
          attachmentId: file.id,
          format,
          languages: languages.join(',') || 'none',
          ok: false,
          code: null,
          status: null,
          fileSeconds: 'refused' in upload ? null : round(upload.seconds, 3),
          billedSeconds: null,
          heard: [],
          chars: 0,
          ms: 0,
          costUsd: 0,
        };
        if ('refused' in upload) {
          line.code = upload.refused;
        } else {
          if (totalUsd + speechCostUsd(model, upload.seconds) > args.maxUsd) {
            stoppedByBudget = true;
            break probing;
          }
          const started = performance.now();
          try {
            const heard = await deps.speech.transcribe({
              audio: upload.audio,
              fileName: upload.fileName,
              mimeType: upload.mimeType,
              model: model.id,
              languages,
              prompt: STT_PROMPT,
            });
            line.ok = true;
            line.billedSeconds = heard.seconds ?? null;
            line.heard = heard.languages;
            line.chars = heard.text.length;
            line.costUsd = speechCostUsd(model, heard.seconds ?? upload.seconds);
          } catch (error) {
            if (!(error instanceof ModelError)) throw error;
            line.code = error.code;
            line.status = error.status ?? null;
          }
          line.ms = Math.round(performance.now() - started);
          totalUsd = round(totalUsd + line.costUsd, 8);
        }
        lines.push(line);
        deps.onLine(line);
      }
    }
  }
  // The photo's cost is known only from its answer: it is sent while the limit is not reached.
  const photo =
    args.photo && deps.photo !== undefined && !stoppedByBudget && totalUsd < args.maxUsd
      ? await probePhoto(deps, deps.photo)
      : null;
  if (photo !== null) totalUsd = round(totalUsd + photo.costUsd, 8);
  return {
    voices: lines,
    photo,
    oggTaken: taken(lines.filter((line) => line.format === 'ogg' && line.code !== 'format')),
    kyTaken: taken(lines.filter((line) => line.languages.split(',').includes('ky'))),
    msPer30s: per30s(lines),
    totalUsd,
    stoppedByBudget,
  };
}

/** Taken at least once, refused every time, or not tried. */
function taken(lines: readonly VoiceProbeLine[]): boolean | null {
  if (lines.length === 0) return null;
  return lines.some((line) => line.ok);
}

function per30s(lines: readonly VoiceProbeLine[]): number | null {
  const answered = lines.filter(
    (line) => line.ok && line.fileSeconds !== null && line.fileSeconds > 0,
  );
  if (answered.length === 0) return null;
  const total = answered.reduce((sum, line) => sum + (line.ms * 30) / line.fileSeconds!, 0);
  return Math.round(total / answered.length);
}

/** One photo to the model, as part 5 will send it: its tokens and cost, never its description. */
async function probePhoto(deps: ProbeDeps, file: ProbeFile): Promise<PhotoProbeLine> {
  const luna = aiModel(DEFAULT_AI_MODEL)!;
  const bytes = await deps.read(file);
  const line: PhotoProbeLine = {
    attachmentId: file.id,
    ok: false,
    code: null,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    ms: 0,
  };
  const request: ModelRequest = {
    model: luna.id,
    store: false,
    max_output_tokens: 400,
    reasoning: { effort: 'none' },
    instructions: PHOTO_INSTRUCTIONS,
    input: [
      {
        role: 'user',
        content: [
          {
            type: 'input_image',
            image_url: `data:${(file.mimeType ?? 'image/jpeg').split(';')[0]};base64,${Buffer.from(bytes).toString('base64')}`,
            detail: 'high',
          },
        ],
      },
    ],
  };
  const started = performance.now();
  try {
    const response = await deps.model.respond(request);
    const usage = usageOf(response.usage);
    line.ok = true;
    line.inputTokens = usage.inputTokens;
    line.outputTokens = usage.outputTokens;
    line.costUsd = aiCostUsd(luna, usage);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    line.code = error.code;
  }
  line.ms = Math.round(performance.now() - started);
  deps.onLine(line);
  return line;
}
