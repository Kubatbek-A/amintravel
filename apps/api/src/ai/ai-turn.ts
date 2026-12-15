import { type AiEffort, type AiModel, aiModel, DEFAULT_AI_MODEL, effortFor } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type {
  ResponseFunctionToolCall,
  ResponseInputItem,
  ResponseOutputMessage,
} from 'openai/resources/responses/responses';
import {
  addReplyList,
  joinReplyLists,
  refreshReplyLists,
  type ReplyList,
} from '../conversations/reply-list.js';
import { filesForChannel, type ReplyFile } from '../conversations/reply-files.js';
import type { ReplyPhotos } from '../conversations/reply-photos.js';
import type { AiHandoff } from '../conversations/system-notes.js';
import type { Channel } from '../db/schema.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { type AiContext, AiContextBuilder, type CustomerLanguage } from './ai-context.js';
import { AiRunLog, bishkekDayStart } from './ai-run-log.js';
import { AiTools, CHOOSE_OFFERS, type ToolCallResult, type ToolContext } from './ai-tools.js';
import {
  MODEL_CLIENT,
  type ModelClient,
  ModelError,
  type ModelRequest,
  type ModelResponse,
} from './model-client.js';
import {
  asksForContact,
  CONSENT_TOOLS,
  consentIn,
  consentSummary,
  filePromised,
  type FilesGoing,
  NOTHING_GOING,
  type PromisedFile,
  REWRITE_CONSENT,
  REWRITE_FILE,
  rewriteDates,
  unknownDates,
} from './reply-checks.js';

/**
 * The most a response may write, reasoning included (stage 4 plan, section 3; 2 000 until the
 * links of the hotels, stage 6, part 5c — a list of eight offers with their links overran it).
 */
export const AI_MAX_OUTPUT_TOKENS = 4_000;
/** One key for every request: the prefix of all of them is the same (stage 4 plan, section 8). */
export const AI_PROMPT_CACHE_KEY = 'amin-ai';
/** WhatsApp wants short answers. Fixed: a change resets the cache of the prompt. */
export const AI_TEXT_VERBOSITY = 'low';

/**
 * The tools a pass never answers again from its own answers (stage 10, part 49): they do something
 * — a lead, a handoff, a note, photos sent — or choose the list of the model.
 */
export const NOT_REPEATED: ReadonlySet<string> = new Set([
  'create_lead',
  // Stage 10, part 97: the lead of an excursion tour.
  'create_excursion_lead',
  'handoff_to_human',
  'note_for_manager',
  'send_hotel_photos',
  // Stage 10, part 107: a follow-up of the calendar.
  'set_follow_up',
  CHOOSE_OFFERS,
]);

/** JSON of a value with the keys of every object in order: the same arguments, the same text. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const fields = value as Record<string, unknown>;
    const keys = Object.keys(fields).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(fields[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * The key of a call a pass may answer again from its own answers (stage 10, part 49 — the test
 * chat of 18.11-01.12: get_search_options twice in a row 4 times, search_tours twice 4 times): the
 * tool and its arguments as JSON with the keys in order; undefined — a tool of NOT_REPEATED, or
 * arguments that are not a JSON object.
 */
export function repeatKey(name: string, args: string): string | undefined {
  if (NOT_REPEATED.has(name)) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(args);
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
  return `${name}\n${stableJson(parsed)}`;
}

/**
 * Whether the answer of a call may be given again in its pass: not a failure (the supplier may
 * answer now), not a choice still to make (`choose`), not partial (a full one may come).
 */
function answersAgain(result: ToolCallResult): boolean {
  return (
    result.error === undefined &&
    result.output['status'] !== 'choose' &&
    result.output['partial'] !== true
  );
}

/**
 * What a pass writes of itself: AiRunLog in the worker (`ai_runs`, `tool_calls`); the test
 * dialogues of `ai-eval` keep it in memory (stage 4, part 6).
 */
export type AiTurnRunLog = Pick<
  AiRunLog,
  'start' | 'spentSince' | 'addResponse' | 'addToolCall' | 'replied' | 'fail'
>;

/** Where AiTurn writes its lines (ids, counts and codes only). PinoLogger fits it. */
export interface AiTurnLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What a pass of a turn needs from its job. */
export interface AiTurnOptions {
  /** The turn (`ai_turns`) the pass belongs to: the job's (part 4). */
  turnId: string;
  /** Aborted when the worker stops: the pass ends `interrupted`. */
  signal?: AbortSignal;
}

/** The reply of a pass: queued by the job, with the pass finished in the same transaction. */
export interface AiTurnReply {
  runId: string;
  text: string;
  /** The customer's latest message the reply answers. */
  triggerMessageId: string | null;
  language: CustomerLanguage | null;
  /** Requests to the model it took. */
  steps: number;
  /**
   * The conversation goes to a manager with this reply (part 3): a lead was made, or the model
   * called `handoff_to_human`; null when the AI goes on. The job queues the reply with it
   * (OutgoingMessages: the last reply, the mode and the note in one transaction).
   */
  handoff: AiHandoff | null;
  /** The photos of a hotel to send after the reply (stage 6, part 5c); none or null when none. */
  photos?: ReplyPhotos | null;
  /**
   * The list of the offers to send before the reply (stage 6, part 5g; stage 10, part 55): the last
   * one a tool of the pass made; none or null when none.
   */
  list?: ReplyList | null;
  /** The files to send after the reply (stage 10, part 99: the PDF of a program); none or null. */
  files?: ReplyFile[] | null;
}

/**
 * Why a pass gave no reply. `failed` — a failure of the turn (the job tries once more, the second
 * one in a row goes to a manager); `interrupted` — not the turn's fault: the worker stops
 * (`cancelled`), the daily limit is spent between two requests (`budget`) or OpenAI asks to wait
 * (`model_rate_limited`, `retryAfterMs`). `runId` — the
 * pass's record, when it was started.
 */
export class AiTurnError extends Error {
  override readonly name = 'AiTurnError';
  /**
   * What a tool of the pass asked before it failed (a lead was made: it stays, and the job hands
   * the conversation over without the AI's reply); null when no tool asked (stage 4, part 3).
   */
  handoff: AiHandoff | null = null;

  constructor(
    readonly code: string,
    readonly status: 'failed' | 'interrupted',
    readonly runId: string | undefined,
    readonly retryAfterMs?: number,
  ) {
    super(`the AI's turn gave no reply: ${code}`);
  }
}

/** The text of the reply in a response; undefined when it has none. */
function replyText(response: ModelResponse): string | undefined {
  const messages = response.output.filter(
    (item): item is ResponseOutputMessage => item.type === 'message',
  );
  // The final answer only: the model's commentary is not for the customer.
  const final = messages.some((item) => item.phase === 'final_answer')
    ? messages.filter((item) => item.phase === 'final_answer')
    : messages.filter((item) => item.phase !== 'commentary');
  const parts: string[] = [];
  for (const item of final) {
    for (const content of item.content)
      if (content.type === 'output_text') parts.push(content.text);
  }
  const text = parts.join('\n').trim();
  return text === '' ? undefined : text;
}

const refused = (response: ModelResponse): boolean =>
  response.output.some(
    (item) => item.type === 'message' && item.content.some((content) => content.type === 'refusal'),
  );

/**
 * One pass of the AI's turn in a conversation (spec, section 7): the context, then the loop «model
 * → tool → model» of at most `ai.maxToolSteps` requests, then one text for the customer. It sends
 * nothing and queues nothing: the job `ai.reply` (part 4) does, and finishes the pass with it.
 *
 * Every request is the same but for its end (the cache of the prompt): the model, the effort, the
 * tools, the instructions, `parallel_tool_calls`, `text`, `store: false` and the key of the cache
 * never change; the input only grows. Within the pass, what a response gave — its reasoning items
 * (encrypted: `store: false` keeps nothing at OpenAI), its call — goes back into the next request
 * as it came, then the tool's output. The last request allowed may call no tool (`tool_choice:
 * "none"`, the tools themselves unchanged). A response `incomplete`, `failed`, refused or without
 * text fails the pass; so does a failure of the model's API (ModelError), of our tools (`tool_failed`) or of our own code (`internal`). The pass
 * is recorded as it goes (AiRunLog): every response's tokens and cost, every call of a tool. Its
 * parts come by the little of them it uses: `ai-eval` runs the same pass over a conversation in
 * memory (stage 4, part 6).
 */
@Injectable()
export class AiTurn {
  constructor(
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @Inject(AiContextBuilder) private readonly context: Pick<AiContextBuilder, 'build'>,
    @Inject(AiTools)
    private readonly tools: Pick<AiTools, 'definitions' | 'call'> &
      Partial<Pick<AiTools, 'settleChoice' | 'definitionsNow'>>,
    @Inject(AiRunLog) private readonly runs: AiTurnRunLog,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(AiTurn.name) private readonly logger: AiTurnLogger,
  ) {}

  async run(conversationId: string, options: AiTurnOptions): Promise<AiTurnReply> {
    const started = performance.now();
    const [modelId, effortSetting, maxSteps, historyMessages, dailyBudgetUsd, workHours] =
      await Promise.all([
        this.settings.get('ai.model'),
        this.settings.get('ai.effort'),
        this.settings.get('ai.maxToolSteps'),
        this.settings.get('ai.contextMessages'),
        this.settings.get('ai.dailyBudgetUsd'),
        // The turn's message tells the time of work or not (stage 10, part 30).
        settingOf(this.settings, 'business.workHours'),
      ]);
    const model: AiModel = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
    const effort = effortFor(model, effortSetting);
    const context = await this.context.build(conversationId, { historyMessages, workHours });
    if (context === undefined) throw new AiTurnError('no_conversation', 'failed', undefined);
    const runId = await this.runs.start({
      turnId: options.turnId,
      conversationId,
      triggerMessageId: context.triggerMessageId,
      model: model.id,
      effort,
      promptVersions: context.promptVersions,
    });
    // What the tools asked: a lead outweighs a request for a manager (its note says more).
    let handoff: AiHandoff | null = null;
    // The photos of a hotel to send after the reply (stage 6, part 5c): the last call's.
    let photos: ReplyPhotos | null = null;
    // The lists of the offers to send before the reply (stage 6, part 5g): every call's — two
    // destinations asked at once give two — the later of one destination only (addReplyList).
    let lists: ReplyList[] = [];
    // The files to send after the reply (stage 10, part 99): every call's, in order.
    let files: ReplyFile[] = [];
    // The answers of the calls of the pass by repeatKey (stage 10, part 49).
    const answers = new Map<string, Pick<ToolCallResult, 'name' | 'input' | 'output'>>();
    // The tools the pass called, and whether its reply was written again (stage 10, part 93).
    const called: string[] = [];
    let rewritten = false;
    // What the dates of the reply are checked against: the context and the tools' answers, not
    // the model's own words of the pass (stage 10, part 93).
    const known: string[] = [JSON.stringify(context.input)];
    // One per pass: the new prices told in it (create_lead).
    const toolContext: ToolContext = {
      conversationId,
      ...(context.channel === undefined ? {} : { channel: context.channel }),
      language: context.language,
      pricesTold: new Set<string>(),
      questionsNoted: new Set<string>(),
      // The kind of the rest asked first of a country of excursion tours (stage 10, part 97).
      ...(context.excursionsAsk === undefined ? {} : { excursionsAsk: context.excursionsAsk }),
      // The dates of the excursion tours asked once (stage 10, part 100).
      ...(context.excursionDatesAsked === true ? { excursionDatesAsked: true } : {}),
      // The files of the excursion tours queued in the pass (stage 10, part 99).
      filesQueued: new Set<string>(),
    };
    const fail = async (error: AiTurnError): Promise<never> => {
      error.handoff = handoff;
      await this.runs.fail(
        runId,
        error.status,
        error.code === 'cancelled' ? null : error.code,
        performance.now() - started,
      );
      this.logger.warn(
        {
          runId,
          conversationId,
          code: error.code,
          status: error.status,
          handoff: handoff?.reason ?? null,
        },
        'AI pass gave no reply',
      );
      throw error;
    };

    try {
      if (context.triggerMessageId === null) {
        return await fail(new AiTurnError('no_customer_message', 'failed', runId));
      }
      const input: ResponseInputItem[] = [...context.input];
      // The tools with the city and the stars of the settings (stage 10, part 11).
      const tools = (await this.tools.definitionsNow?.()) ?? this.tools.definitions;
      for (let step = 1; step <= maxSteps; step += 1) {
        const last = step === maxSteps;
        // The limit is checked before every request after the first (the take checked the first):
        // a turn overspends by one request at most.
        if (
          step > 1 &&
          (await this.runs.spentSince(bishkekDayStart(new Date()))) >= dailyBudgetUsd
        ) {
          return await fail(new AiTurnError('budget', 'interrupted', runId));
        }
        let response: ModelResponse;
        try {
          response = await this.model.respond(
            this.#request(
              model,
              effort,
              context,
              input,
              last,
              toolContext.choice !== undefined,
              tools,
            ),
            options.signal,
          );
        } catch (error) {
          if (!(error instanceof ModelError)) throw error;
          return await fail(fromModelError(error, runId));
        }
        await this.runs.addResponse(runId, model, response.usage);

        if (response.status === 'incomplete') {
          const reason = response.incomplete_details?.reason ?? 'unknown';
          return await fail(new AiTurnError(`incomplete:${reason}`, 'failed', runId));
        }
        if (response.status !== undefined && response.status !== 'completed') {
          return await fail(new AiTurnError(`model_status:${response.status}`, 'failed', runId));
        }
        if (refused(response)) return await fail(new AiTurnError('refusal', 'failed', runId));

        const calls = response.output.filter(
          (item): item is ResponseFunctionToolCall => item.type === 'function_call',
        );
        if (calls.length === 0) {
          const text = replyText(response);
          if (text === undefined)
            return await fail(new AiTurnError('empty_reply', 'failed', runId));
          // The checks of the reply before it goes (stage 10, part 93): a date nothing of the
          // dialogue has, a consent to a variant without a lead — written again once, while a
          // request is left; a consent still unanswered goes to a manager.
          const checked = checkReply(text, {
            said: context.turnSaid,
            offersShown: context.offersShown === true,
            called,
            handoff: handoff !== null,
            known: [...known, ...lists.map((list) => list.text)].join('\n'),
            // Stage 10, part 100: what of the files goes — the photos of a hotel not with a list.
            going: filesGoing({
              files,
              lists,
              photos: lists.length > 0 || toolContext.choice !== undefined ? null : photos,
              channel: context.channel,
            }),
          });
          if (checked !== undefined) {
            await this.runs.addToolCall({
              aiRunId: runId,
              step,
              name: REPLY_CHECK,
              input: {},
              output: {
                status: checked.code,
                ...(checked.dates === undefined ? {} : { dates: checked.dates }),
                ...(checked.file === undefined ? {} : { file: checked.file }),
                rewritten: !rewritten && !last,
              },
              durationMs: 0,
            });
            this.logger.warn(
              { runId, conversationId, code: checked.code, step, rewritten: !rewritten && !last },
              'AI reply failed a check',
            );
            if (!rewritten && !last) {
              rewritten = true;
              input.push(...(response.output as unknown as ResponseInputItem[]));
              input.push({ role: 'developer', content: checked.message });
              continue;
            }
            if (checked.code === 'consent_unanswered') {
              handoff = {
                reason: 'asked',
                topic: 'customer_asked',
                summary: consentSummary(context.turnSaid ?? ''),
              };
            }
          }
          // The list of a search the model did not choose goes as the code made it (stage 9, part 7).
          const settled = await this.#settle(toolContext, runId, conversationId);
          if (settled !== undefined) lists = addReplyList(lists, settled);
          const durationMs = performance.now() - started;
          await this.runs.replied(runId, durationMs);
          this.logger.info(
            {
              runId,
              conversationId,
              steps: step,
              durationMs: Math.round(durationMs),
              handoff: handoff?.reason ?? null,
            },
            'AI pass replied',
          );
          // The reply goes as the model said it, the one that makes a lead too: no link of the
          // privacy policy is added (stage 10, part 21; the owner, 2026-11-23).
          return {
            runId,
            text,
            triggerMessageId: context.triggerMessageId,
            language: context.language,
            steps: step,
            handoff,
            // No photos with a new list (stage 10, part 55: the owner — only when the customer asks):
            // photos asked before the search of the pass do not go either.
            photos: lists.length > 0 ? null : photos,
            list: joinReplyLists(await refreshReplyLists(lists)),
            files: files.length === 0 ? null : files,
          };
        }
        if (last) return await fail(new AiTurnError('step_limit', 'failed', runId));

        // Reasoning, message and call items go back as they came: the next request continues them.
        input.push(...(response.output as unknown as ResponseInputItem[]));
        // A list may wait for the model's choice only while a request is left for the reply after
        // the choice (stage 9, part 7): else search_tours lists the code's list at once.
        toolContext.choiceAllowed = step + 2 <= maxSteps;
        for (const call of calls) {
          // The worker stops: no tool is called any more (a search may take half a minute and does
          // not hear the signal; stage 4, part 4).
          if (options.signal?.aborted === true) {
            return await fail(new AiTurnError('cancelled', 'interrupted', runId));
          }
          // Another tool while a list waits for the choice: the code's list goes (stage 9, part 7).
          if (call.name !== CHOOSE_OFFERS) {
            const settled = await this.#settle(toolContext, runId, conversationId);
            if (settled !== undefined) lists = addReplyList(lists, settled);
          }
          const callStarted = performance.now();
          // A new list goes in this pass: no photos with it (stage 10, part 55; send_hotel_photos).
          toolContext.listInTurn = lists.length > 0 || toolContext.choice !== undefined;
          // The same tool with the same arguments again in the pass: its answer, the tool not
          // called (stage 10, part 49); the list and the photos of the first call are the pass's.
          const key = repeatKey(call.name, call.arguments);
          const before = key === undefined ? undefined : answers.get(key);
          let result: ToolCallResult;
          try {
            result =
              before === undefined
                ? await this.tools.call(call.name, call.arguments, toolContext)
                : {
                    name: before.name,
                    input: before.input,
                    output: { ...before.output, same_as_before: true },
                  };
          } catch (error) {
            await this.runs.addToolCall({
              aiRunId: runId,
              step,
              name: call.name.slice(0, 64) || 'unnamed',
              input: {},
              output: null,
              error: 'internal',
              durationMs: performance.now() - callStarted,
            });
            this.logger.warn(
              { runId, conversationId, tool: call.name.slice(0, 64), err: error },
              'AI tool failed on our side',
            );
            return await fail(new AiTurnError('tool_failed', 'failed', runId));
          }
          // A choice the tool could not read (its arguments): the code's list goes, once (stage 9, part 7).
          if (call.name === CHOOSE_OFFERS && toolContext.choice !== undefined) {
            const settled = await this.#settle(toolContext, runId, conversationId);
            if (settled !== undefined) lists = addReplyList(lists, settled);
          }
          await this.runs.addToolCall({
            aiRunId: runId,
            step,
            name: result.name,
            input: result.input,
            output: result.output,
            ...(result.error === undefined ? {} : { error: result.error }),
            durationMs: performance.now() - callStarted,
          });
          called.push(result.name);
          if (result.handoff !== undefined && handoff?.reason !== 'lead') handoff = result.handoff;
          if (result.photos !== undefined) photos = result.photos;
          if (result.list !== undefined) lists = addReplyList(lists, result.list);
          if (result.files !== undefined) files = [...files, ...result.files];
          if (before !== undefined) {
            this.logger.info(
              { runId, conversationId, tool: result.name, step },
              'AI tool answered again from the pass',
            );
          } else {
            // A new list (its numbers are the current ones now) or a tool that does something (a
            // lead with a new price, a choice): the answers kept before it may be old (part 49, review).
            if (result.list !== undefined || key === undefined) answers.clear();
            if (key !== undefined && answersAgain(result)) {
              answers.set(key, { name: result.name, input: result.input, output: result.output });
            }
          }
          known.push(JSON.stringify(result.input), JSON.stringify(result.output));
          input.push({
            type: 'function_call_output',
            call_id: call.call_id,
            output: JSON.stringify(result.output),
          });
        }
      }
      // maxSteps is at least 1, and the last step returns or fails above.
      return await fail(new AiTurnError('step_limit', 'failed', runId));
    } catch (error) {
      // A failure of the turn the loop ended itself is recorded already.
      if (error instanceof AiTurnError) throw error;
      // Our own failure (the database, a bug, the SDK's own error): the pass must not stay running.
      await this.runs
        .fail(runId, 'failed', 'internal', performance.now() - started)
        .catch(() => undefined);
      this.logger.warn(
        { runId, conversationId, code: 'internal', err: error },
        'AI pass failed on our side',
      );
      const internal = new AiTurnError('internal', 'failed', runId);
      internal.handoff = handoff;
      throw internal;
    }
  }

  /**
   * The code's list of a search the model did not choose (stage 9, part 7: it replied, or called
   * another tool, without choose_offers): numbered and ready to send; undefined — none waits.
   */
  async #settle(
    context: ToolContext,
    runId: string,
    conversationId: string,
  ): Promise<ReplyList | undefined> {
    if (context.choice === undefined || this.tools.settleChoice === undefined) return undefined;
    this.logger.info(
      { runId, conversationId },
      'AI list not chosen by the model: the code list goes',
    );
    return this.tools.settleChoice(context);
  }

  /**
   * A request of the pass: the same every time but for the input and `tool_choice` — none at the
   * last one; choose_offers right after a search whose list waits for the model's choice (`choose`,
   * stage 9, part 7).
   */
  #request(
    model: AiModel,
    effort: AiEffort,
    context: AiContext,
    input: readonly ResponseInputItem[],
    last: boolean,
    choose: boolean,
    tools: AiTools['definitions'],
  ): ModelRequest {
    return {
      model: model.id,
      instructions: context.instructions,
      input: [...input],
      tools: [...tools],
      tool_choice: last ? 'none' : choose ? { type: 'function', name: CHOOSE_OFFERS } : 'auto',
      parallel_tool_calls: false,
      reasoning: { effort },
      text: { verbosity: AI_TEXT_VERBOSITY },
      max_output_tokens: AI_MAX_OUTPUT_TOKENS,
      store: false,
      include: ['reasoning.encrypted_content'],
      prompt_cache_key: AI_PROMPT_CACHE_KEY,
    };
  }
}

/** The pass's error of a failed request to the model. */
function fromModelError(error: ModelError, runId: string): AiTurnError {
  if (error.code === 'cancelled') return new AiTurnError('cancelled', 'interrupted', runId);
  if (error.code === 'rate_limited') {
    return new AiTurnError('model_rate_limited', 'interrupted', runId, error.retryAfterMs);
  }
  return new AiTurnError(`model_${error.code}`, 'failed', runId);
}

/** The pseudo-tool of the record of a check of the reply (stage 10, part 93): `tool_calls`. */
export const REPLY_CHECK = 'reply_check';

/** A reply that failed a check: why, the days unknown, the file promised, what the model is told. */
interface ReplyCheckFailed {
  code: 'dates_unknown' | 'consent_unanswered' | 'file_promised';
  dates?: string[];
  /** Of `file_promised` (stage 10, part 100): the kind of the file promised. */
  file?: PromisedFile;
  message: string;
}

/**
 * The files that go to the customer with the reply of a pass (stage 10, part 100): those of the
 * reply and of its lists the channel takes (filesForChannel: no document to Instagram; none told —
 * every one), and the photos of a hotel (none when a list goes: the caller passes null then).
 */
export function filesGoing(pass: {
  files: readonly ReplyFile[];
  lists: readonly ReplyList[];
  photos: ReplyPhotos | null;
  channel: Channel | undefined;
}): FilesGoing {
  const all = [
    ...pass.files,
    ...pass.lists.flatMap((list) => (list.files ?? []).map((one) => one.file)),
  ];
  const sent = pass.channel === undefined ? all : filesForChannel(all, pass.channel);
  return {
    document: sent.some((file) => file.kind === 'document'),
    photo: (pass.photos?.urls.length ?? 0) > 0 || sent.some((file) => file.kind === 'image'),
  };
}

/**
 * The checks of the reply (reply-checks.ts): the customer agreed to a variant shown and the pass
 * made no lead, no handoff, no note, and the reply asks no name or phone — `consent_unanswered`;
 * the reply names a day nothing of the dialogue has — `dates_unknown`; the reply promises a file
 * of a kind the pass sends none of (`going`; none told — nothing goes) — `file_promised` (stage
 * 10, part 100). Undefined — it passes.
 */
export function checkReply(
  reply: string,
  pass: {
    said: string | undefined;
    offersShown: boolean;
    called: readonly string[];
    handoff: boolean;
    known: string;
    going?: FilesGoing;
  },
): ReplyCheckFailed | undefined {
  if (
    pass.offersShown &&
    !pass.handoff &&
    consentIn(pass.said) &&
    !pass.called.some((name) => CONSENT_TOOLS.includes(name)) &&
    !asksForContact(reply)
  ) {
    return { code: 'consent_unanswered', message: REWRITE_CONSENT };
  }
  const dates = unknownDates(reply, pass.known);
  if (dates.length > 0) return { code: 'dates_unknown', dates, message: rewriteDates(dates) };
  const file = filePromised(reply, pass.going ?? NOTHING_GOING);
  if (file !== undefined) return { code: 'file_promised', file, message: REWRITE_FILE[file] };
  return undefined;
}
