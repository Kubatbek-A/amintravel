import {
  type EvalRun,
  type EvalRunList,
  EvalRunListSchema,
  EvalRunSchema,
  type EvalRunStarted,
  EvalRunStartedSchema,
  type EvalRunStartInput,
  type EvalScenarioList,
  EvalScenarioListSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The check of the AI from the panel (stage 10, part 10): administrators only. Loaded with its
 * page, and by the prompts for «Проверить черновик».
 */

/** Queues a run (202); 409 EvalRunErrorCode.busy while one is under way. */
export function startEvalRun(request: EvalRunStartInput): Promise<EvalRunStarted> {
  return apiRequest('/eval-runs', { method: 'POST', body: request, schema: EvalRunStartedSchema });
}

/** The kept runs, newest first, without their dialogues. */
export function listEvalRuns(signal?: AbortSignal): Promise<EvalRunList> {
  return apiRequest('/eval-runs', { schema: EvalRunListSchema, signal });
}

/** One run with its dialogues. */
export function getEvalRun(id: string, signal?: AbortSignal): Promise<EvalRun> {
  return apiRequest(`/eval-runs/${encodeURIComponent(id)}`, { schema: EvalRunSchema, signal });
}

/** The dialogues of the set. */
export function listEvalScenarios(signal?: AbortSignal): Promise<EvalScenarioList> {
  return apiRequest('/eval-runs/scenarios', { schema: EvalScenarioListSchema, signal });
}
