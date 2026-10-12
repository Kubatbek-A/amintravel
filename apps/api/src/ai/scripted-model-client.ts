import type {
  ResponseFunctionToolCall,
  ResponseOutputItem,
  ResponseOutputMessage,
  ResponseReasoningItem,
  ResponseUsage,
} from 'openai/resources/responses/responses';
import {
  type ModelClient,
  ModelError,
  type ModelRequest,
  type ModelResponse,
} from './model-client.js';

/** One scripted answer: a response, a failure, or a function of the request that gives either. */
export type ScriptStep =
  | ModelResponse
  | ModelError
  | ((
      request: ModelRequest,
      signal?: AbortSignal,
    ) => ModelResponse | ModelError | Promise<ModelResponse | ModelError>);

/** The tokens a scripted response counts unless it says otherwise. */
export const SCRIPTED_USAGE: ResponseUsage = {
  input_tokens: 1_200,
  input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
  output_tokens: 80,
  output_tokens_details: { reasoning_tokens: 0 },
  total_tokens: 1_280,
};

/**
 * The model of the tests (stage 4 plan: no test reaches OpenAI). It answers each request with the
 * next step of its script and records every request as it was at the time (a copy: a turn goes on
 * adding to its input). A request with no step left fails the test loudly.
 */
export class ScriptedModelClient implements ModelClient {
  readonly requests: ModelRequest[] = [];
  #steps: ScriptStep[];

  constructor(steps: readonly ScriptStep[] = []) {
    this.#steps = [...steps];
  }

  /** Replaces what is left of the script, and forgets the requests recorded so far. */
  script(...steps: ScriptStep[]): this {
    this.#steps = [...steps];
    this.requests.length = 0;
    return this;
  }

  /** Steps not used yet. */
  get remaining(): number {
    return this.#steps.length;
  }

  async respond(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse> {
    if (signal?.aborted) throw new ModelError('cancelled');
    this.requests.push(structuredClone(request));
    const step = this.#steps.shift();
    if (step === undefined) {
      throw new Error(
        `ScriptedModelClient: no answer scripted for request ${this.requests.length}`,
      );
    }
    const result = typeof step === 'function' ? await step(request, signal) : step;
    if (result instanceof ModelError) throw result;
    return structuredClone(result);
  }
}

let counter = 0;
const nextId = (prefix: string): string => `${prefix}_scripted_${(counter += 1)}`;

/** Usage of `input` tokens in all, `cached` of them read from the cache, `output` given back. */
export function scriptedUsage(
  input: number,
  output: number,
  options: { cached?: number; cacheWrite?: number; reasoning?: number } = {},
): ResponseUsage {
  return {
    input_tokens: input,
    input_tokens_details: {
      cached_tokens: options.cached ?? 0,
      cache_write_tokens: options.cacheWrite ?? 0,
    },
    output_tokens: output,
    output_tokens_details: { reasoning_tokens: options.reasoning ?? 0 },
    total_tokens: input + output,
  };
}

/** A reasoning item as the API gives it with `store: false`: only its encrypted content is useful. */
export function scriptedReasoning(encrypted = `encrypted-${nextId('rs')}`): ResponseReasoningItem {
  return { id: nextId('rs'), type: 'reasoning', summary: [], encrypted_content: encrypted };
}

const message = (
  content: ResponseOutputMessage['content'],
  status: ResponseOutputMessage['status'] = 'completed',
): ResponseOutputMessage => ({
  id: nextId('msg'),
  type: 'message',
  role: 'assistant',
  status,
  content,
});

const response = (
  output: ResponseOutputItem[],
  usage: ResponseUsage,
  status: ModelResponse['status'] = 'completed',
  incomplete: ModelResponse['incomplete_details'] = null,
): ModelResponse => ({
  id: nextId('resp'),
  status,
  error: null,
  incomplete_details: incomplete,
  output,
  usage,
});

/** The model's reply to the customer: a completed response with one message. */
export function modelText(
  text: string,
  options: { usage?: ResponseUsage; reasoning?: ResponseReasoningItem } = {},
): ModelResponse {
  return response(
    [
      ...(options.reasoning ? [options.reasoning] : []),
      message([{ type: 'output_text', text, annotations: [] }]),
    ],
    options.usage ?? SCRIPTED_USAGE,
  );
}

/** The model calls one function with `args` (given as the JSON string the API sends). */
export function modelCall(
  name: string,
  args: Record<string, unknown>,
  options: { usage?: ResponseUsage; reasoning?: ResponseReasoningItem; callId?: string } = {},
): ModelResponse {
  const call: ResponseFunctionToolCall = {
    id: nextId('fc'),
    type: 'function_call',
    call_id: options.callId ?? nextId('call'),
    name,
    arguments: JSON.stringify(args),
    status: 'completed',
  };
  return response(
    [...(options.reasoning ? [options.reasoning] : []), call],
    options.usage ?? SCRIPTED_USAGE,
  );
}

/** A response cut short: `max_output_tokens` or `content_filter`, with what was written so far. */
export function modelIncomplete(
  reason: 'max_output_tokens' | 'content_filter',
  partialText = 'Подобрал для вас',
): ModelResponse {
  return response(
    [message([{ type: 'output_text', text: partialText, annotations: [] }], 'incomplete')],
    SCRIPTED_USAGE,
    'incomplete',
    { reason },
  );
}

/** The model refuses to answer. */
export function modelRefusal(refusal = 'Я не могу помочь с этим.'): ModelResponse {
  return response([message([{ type: 'refusal', refusal }])], SCRIPTED_USAGE);
}
