import { OpenAiModelClient } from './ai/openai-model-client.js';
import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { LocalFileStorage } from './files/local-file-storage.js';
import {
  latestPhoto,
  latestVoices,
  parseProbeArgs,
  PROBE_PHOTO_MAX_BYTES,
  type ProbeFile,
  runMediaProbe,
} from './media/media-probe.js';
import { OpenAiSpeechToText } from './media/openai-speech-to-text.js';
import { STT_MAX_BYTES } from './media/speech-to-text.js';
import { readStoredFile } from './media/stored-file.js';

// The probe of the recognition of speech (stage 5, part 4):
// `node dist/ai-media-probe.js [--voices N] [--format ogg|webm|both] [--languages all|ru,ky|ru|none] [--photo] [--max-usd D]`
// in the worker's container — the only one with OPENAI_API_KEY and the volume of the files. It reads
// the latest stored voice messages of the customers (and a photo), then closes its connections:
// nothing is written to the database. A line per request (stderr) and the report (stdout, JSON)
// hold numbers and codes only, never a transcript or a description. Exit code 0 when it ran, 1
// without a key, files or anything to send, 2 on bad arguments.
const parsed = parseProbeArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const config = loadConfigOrExit();
const key = config.OPENAI_API_KEY;
if (key === undefined || config.MEDIA_DIR === undefined) {
  process.stderr.write(
    'OPENAI_API_KEY or MEDIA_DIR is not set: run the probe in the worker container\n',
  );
  process.exit(1);
}

/** The files to send: one read with a pool of its own, then closed. */
async function readFiles(): Promise<[ProbeFile[], ProbeFile | undefined]> {
  const pool = createPool(config, 'amin-media-probe', () => undefined);
  try {
    const db = createDb(pool);
    return await Promise.all([
      latestVoices(db, parsed.ok ? parsed.args.voices : 0),
      parsed.ok && parsed.args.photo ? latestPhoto(db) : Promise.resolve(undefined),
    ]);
  } finally {
    await pool.end();
  }
}

const [voices, photo] = await readFiles();
if (voices.length === 0 && photo === undefined) {
  process.stderr.write('no stored voice message or photo of a customer to send\n');
  process.exit(1);
}
const storage = new LocalFileStorage(config.MEDIA_DIR);
const report = await runMediaProbe(
  {
    voices,
    photo,
    read: (file) =>
      readStoredFile(
        storage,
        file.storageKey,
        file === photo ? PROBE_PHOTO_MAX_BYTES : STT_MAX_BYTES,
      ),
    speech: new OpenAiSpeechToText({ apiKey: key }),
    model: new OpenAiModelClient({ apiKey: key }),
    onLine: (line) => process.stderr.write(`${JSON.stringify(line)}\n`),
  },
  parsed.args,
);
// The connections of the clients to OpenAI may keep the process a while: it ends once it has written.
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`, () => process.exit(0));
