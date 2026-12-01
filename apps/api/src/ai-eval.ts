import { evalPassed, replyCallLine, runAiEval } from './ai/eval/ai-eval.js';
import { evalModelAndEffort, parseEvalArgs } from './ai/eval/eval-args.js';
import { EVAL_SCENARIOS } from './ai/eval/eval-scenarios.js';
import { OpenAiModelClient } from './ai/openai-model-client.js';
import { type ActivePrompts, PromptsStore } from './ai/prompts-store.js';
import { type AppConfig, loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { type StoredSetting, SettingsStore } from './settings/settings-store.js';
import { SettingsService } from './settings/settings.service.js';

// The test dialogues of the AI against the real model (stage 4, part 6):
// `node dist/ai-eval.js [--model <id>] [--effort <level>] [--budget <dollars>] [--scenario <id>]...
// [--replies [all]]`
// (without --model or --effort — the settings' `ai.model` and `ai.effort`, the bot's own; the
// first line of stderr names both and where each came from: stage 10, part 48)
// in the worker's container, the only one with OPENAI_API_KEY. It reads the active prompts and the
// settings, then closes its connections: it writes nothing to the database, asks no supplier and
// sends nothing to WhatsApp. The report (stdout, JSON) and a line per dialogue (stderr) hold
// numbers and codes only; with `--replies` also the texts of the turns with a violation
// (`--replies all` — of every turn; the dialogues are made up: stage 9, part 6b), each call of a
// tool of the turn with its arguments and, of a search, what it found (after the live check of
// stage 9, part 7). Exit code 0 when
// every dialogue ran to its end without a violation or a failure, 1 otherwise or without a key, 2
// on bad arguments.
const parsed = parseEvalArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const config = loadConfigOrExit();
const key = config.OPENAI_API_KEY;
if (key === undefined) {
  process.stderr.write('OPENAI_API_KEY is not set: run ai-eval in the worker container\n');
  process.exit(1);
}

/** The active prompts and the stored settings: two reads with a pool of its own, then closed. */
async function readPromptsAndSettings(
  appConfig: AppConfig,
): Promise<[ActivePrompts, StoredSetting[]]> {
  const pool = createPool(appConfig, 'amin-ai-eval', () => undefined);
  try {
    const db = createDb(pool);
    return await Promise.all([
      new PromptsStore(db, pool).active(),
      new SettingsStore(db, pool).load(),
    ]);
  } finally {
    await pool.end();
  }
}

const [prompts, stored] = await readPromptsAndSettings(config);
const settings = new SettingsService(
  { load: () => Promise.resolve(stored) },
  { warn: () => undefined },
);
const { modelId, effort } = await evalModelAndEffort(parsed.args, settings);
const from = (asked: unknown): string => (asked === undefined ? 'settings' : 'asked');
process.stderr.write(
  `model=${modelId} (${from(parsed.args.model)}) effort=${effort} (${from(parsed.args.effort)})\n`,
);
const chosen = parsed.args.scenarios;
const report = await runAiEval({
  model: new OpenAiModelClient({ apiKey: key }),
  modelId,
  effort,
  budgetUsd: parsed.args.budgetUsd,
  scenarios:
    chosen.length === 0
      ? EVAL_SCENARIOS
      : EVAL_SCENARIOS.filter((scenario) => chosen.includes(scenario.id)),
  prompts,
  settings,
  ...(parsed.args.replies === undefined ? {} : { replies: parsed.args.replies }),
  onScenario: (scenario) => {
    const failure = scenario.failure === null ? '' : ` failure=${scenario.failure}`;
    process.stderr.write(
      `${scenario.id}: turns=${scenario.turns} requests=${scenario.requests} cost=${scenario.costUsd} violations=${scenario.violations.join(',') || '-'}${failure}${scenario.skipped ? ' skipped' : ''}\n`,
    );
    // The texts of the turns, when asked (stage 9, part 6b): under the line of the dialogue.
    const indented = (text: string): string => text.replace(/^/gmu, '    ');
    for (const turn of scenario.replies ?? []) {
      const list = turn.list === null ? '' : `  list:\n${indented(turn.list)}\n`;
      process.stderr.write(
        `  step ${turn.step}: violations=${turn.violations.join(',') || '-'} tools=${turn.tools.join(',') || '-'}\n${turn.calls.map((call) => `  call ${replyCallLine(call)}\n`).join('')}  reply:\n${indented(turn.reply)}\n${list}`,
      );
    }
  },
});
const exitCode = evalPassed(report) ? 0 : 1;
// The connections of the client to OpenAI may keep the process a while: it ends once it has written.
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`, () => process.exit(exitCode));
