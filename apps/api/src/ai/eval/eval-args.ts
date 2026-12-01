import {
  AI_EFFORTS,
  AI_MODEL_IDS,
  type AiEffort,
  aiModel,
  type AiModelId,
  DEFAULT_AI_MODEL,
  effortFor,
} from '@amin/contracts';
import type { SettingsService } from '../../settings/settings.service.js';
import { EVAL_DEFAULT_BUDGET_USD, EVAL_MAX_BUDGET_USD } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/** What a run of `ai-eval` is asked for. */
export interface EvalArgs {
  /** The model; undefined — the setting `ai.model`. */
  model: AiModelId | undefined;
  /** The effort; undefined — the setting `ai.effort`. */
  effort: AiEffort | undefined;
  /** The ceiling of the run's spending, in dollars. */
  budgetUsd: number;
  /** The dialogues to run, by id; empty — all of them. */
  scenarios: string[];
  /**
   * The texts of the turns in the report (stage 9, part 6b): of those with a violation, or of all;
   * none — numbers and codes only.
   */
  replies?: 'violations' | 'all';
}

export type ParsedEvalArgs = { ok: true; args: EvalArgs } | { ok: false; message: string };

export const EVAL_USAGE =
  'usage: node dist/ai-eval.js [--model <id>] [--effort <level>] [--budget <dollars>] [--scenario <id>]... [--replies [all]]';

const failed = (message: string): ParsedEvalArgs => ({
  ok: false,
  message: `${message}\n${EVAL_USAGE}`,
});

/**
 * The model and the effort of a run (stage 10, part 48): those of `--model` and `--effort`, each
 * on its own; without them the settings in force, `ai.model` and `ai.effort` — the bot's own, the
 * command has no model of its own. The effort is the one a request to the model asks (effortFor:
 * `none` to a model without it — `low`); a model of the settings the code no longer has — the
 * default one, and its id is the one named.
 */
export async function evalModelAndEffort(
  args: Pick<EvalArgs, 'model' | 'effort'>,
  settings: Pick<SettingsService, 'get'>,
): Promise<{ modelId: AiModelId; effort: AiEffort }> {
  const asked = args.model ?? (await settings.get('ai.model'));
  const model = aiModel(asked) ?? aiModel(DEFAULT_AI_MODEL)!;
  const effort = effortFor(model, args.effort ?? (await settings.get('ai.effort')));
  return { modelId: model.id as AiModelId, effort };
}

/** Reads the arguments of `ai-eval`: each flag with its value; `--scenario` may come again. */
export function parseEvalArgs(argv: readonly string[]): ParsedEvalArgs {
  const args: EvalArgs = {
    model: undefined,
    effort: undefined,
    budgetUsd: EVAL_DEFAULT_BUDGET_USD,
    scenarios: [],
  };
  const ids = EVAL_SCENARIOS.map((scenario) => scenario.id);
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index] ?? '';
    const value = argv[index + 1];
    // A flag without a value, or with `all` (stage 9, part 6b): the texts of the turns.
    if (flag === '--replies') {
      if (value === 'all' || value === 'violations') {
        args.replies = value;
      } else {
        args.replies = 'violations';
        index -= 1;
      }
      continue;
    }
    if (value === undefined || value.startsWith('--')) return failed(`${flag} needs a value`);
    switch (flag) {
      case '--model': {
        const model = AI_MODEL_IDS.find((id) => id === value);
        if (model === undefined) return failed(`--model is one of ${AI_MODEL_IDS.join(', ')}`);
        args.model = model;
        break;
      }
      case '--effort': {
        const effort = AI_EFFORTS.find((level) => level === value);
        if (effort === undefined) return failed(`--effort is one of ${AI_EFFORTS.join(', ')}`);
        args.effort = effort;
        break;
      }
      case '--budget': {
        const dollars = Number(value);
        if (!Number.isFinite(dollars) || dollars <= 0 || dollars > EVAL_MAX_BUDGET_USD) {
          return failed(`--budget is in dollars, more than 0 and at most ${EVAL_MAX_BUDGET_USD}`);
        }
        args.budgetUsd = dollars;
        break;
      }
      case '--scenario':
        if (!ids.includes(value)) return failed(`--scenario is one of ${ids.join(', ')}`);
        if (!args.scenarios.includes(value)) args.scenarios.push(value);
        break;
      default:
        return failed(`unknown argument ${flag.slice(0, 40)}`);
    }
  }
  return { ok: true, args };
}
