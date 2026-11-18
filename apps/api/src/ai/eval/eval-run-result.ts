import {
  EVAL_RUN_TEXT_MAX,
  EVAL_SCENARIO_FIRST_MAX,
  type EvalRunPrompt,
  type EvalRunScenario,
  type EvalScenarioInfo,
} from '@amin/contracts';
import type { ActivePrompts } from '../prompts-store.js';
import type { EvalScenarioReport } from './ai-eval.js';
import type { EvalScenario, EvalStep } from './eval-scenarios.js';

/** A text cut at `max` characters, an ellipsis at the cut. */
export function shortText(text: string, max = EVAL_RUN_TEXT_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** What the customer wrote in a step: the text, or the transcript of a voice, or the photo. */
export function stepText(step: EvalStep | undefined): string {
  return step?.text ?? step?.voice ?? step?.photo ?? '';
}

/**
 * A dialogue of a run as `ai_eval_runs` keeps it (stage 10, part 10): codes and numbers, and of a
 * step with a violation the customer's message and the reply, cut — the dialogues are made up.
 */
export function scenarioResult(
  report: EvalScenarioReport,
  scenario: EvalScenario | undefined,
): EvalRunScenario {
  return {
    id: report.id,
    clean: !report.skipped && report.failure === null && report.violations.length === 0,
    violations: [...report.violations],
    failure: report.failure,
    skipped: report.skipped,
    costUsd: report.costUsd,
    turns: report.turns,
    steps: (report.replies ?? []).map((turn) => ({
      step: turn.step,
      violations: [...turn.violations],
      customer: shortText(stepText(scenario?.steps[turn.step - 1])),
      reply: shortText(turn.reply),
    })),
  };
}

/** The active prompts with the draft of one key in place of its text (version 0: no version). */
export function withDraft(prompts: ActivePrompts, draft: EvalRunPrompt | null): ActivePrompts {
  if (draft === null) return prompts;
  const own = new Map(prompts);
  own.set(draft.key, { version: 0, content: draft.content });
  return own;
}

/** The dialogues of the set as the panel lists them: no description of their own — the first message. */
export function scenarioInfos(scenarios: readonly EvalScenario[]): EvalScenarioInfo[] {
  return scenarios.map((scenario) => ({
    id: scenario.id,
    language: scenario.language,
    channel: scenario.channel ?? 'whatsapp',
    steps: scenario.steps.length,
    first: shortText(stepText(scenario.steps[0]), EVAL_SCENARIO_FIRST_MAX),
  }));
}
