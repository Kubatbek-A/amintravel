import type { TestChatHandoff, TestChatReport, TestChatTool } from '@amin/contracts';
import type { AiHandoff } from '../../conversations/system-notes.js';
import type { CustomerLanguage } from '../ai-context.js';
import type { RunUsage, ToolCallRecord } from '../ai-run-log.js';
import type { SimulatedLead } from './test-chat-world.js';

/*
 * The report of a turn of the test chat (stage 6, part 5b): what the panel shows under a reply —
 * every call of a tool in short (by what it answered the model, never the answer itself), what the
 * AI would have done with the conversation, the versions of the prompts, the tokens, the cost and
 * the time. Numbers, codes, the numbers of the offers, the titles of the articles found and the
 * name the administrator gave for the lead: nothing of a supplier as it is.
 */

const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const field = (item: unknown, name: string): unknown =>
  typeof item === 'object' && item !== null ? (item as Record<string, unknown>)[name] : undefined;
const texts = (items: unknown[], name: string): string[] =>
  items.map((item) => text(field(item, name))).filter((value) => value !== undefined);

/** What a call of `name` did, in short: its `summary` of TestChatToolSchema. */
export function toolSummary(
  name: string,
  input: Record<string, unknown>,
  output: Record<string, unknown> | null,
): Record<string, unknown> {
  const out = output ?? {};
  const error = text(out['error']);
  if (error !== undefined) {
    const where = text(out['field']);
    return { error, ...(where === undefined ? {} : { field: where }) };
  }
  switch (name) {
    case 'search_tours':
      return {
        status: text(out['status']) ?? 'found',
        found: typeof out['found'] === 'number' ? out['found'] : 0,
        partial: out['partial'] === true,
        offers: texts(list(out['offers']), 'offer'),
      };
    case 'get_search_options':
      return {
        departures: list(out['departures']).length,
        countries: list(out['countries']).length,
        resorts: list(out['resorts']).length,
        meals: list(out['meals']).length,
      };
    case 'get_offer_details':
      return {
        offer: text(out['offer']) ?? text(input['offer']) ?? '',
        hotel: text(out['hotel']) ?? '',
        described: typeof out['hotel_description'] === 'string',
      };
    case 'search_knowledge_base':
      return {
        status: text(out['status']) ?? 'not_found',
        titles: texts(list(out['articles']), 'title'),
      };
    case 'create_lead': {
      const newPrice = text(out['new_price']);
      return {
        simulated: true,
        status: text(out['status']) ?? '',
        offer: text(input['offer']) ?? '',
        customerName: text(input['customer_name']) ?? '',
        ...(newPrice === undefined ? {} : { newPrice }),
      };
    }
    case 'handoff_to_human':
      return { simulated: true, topic: text(input['reason']) ?? '' };
    case 'send_hotel_photos': {
      const photos = out['photos'];
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        photos: typeof photos === 'number' ? photos : list(photos).length,
      };
    }
    case 'get_hotel_variants':
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        found: typeof out['found'] === 'number' ? out['found'] : 0,
        offers: texts(list(out['offers']), 'offer'),
      };
    default:
      return {};
  }
}

/** A call of a tool as the panel reads it. */
export function toolView(call: ToolCallRecord): TestChatTool {
  return {
    step: call.step,
    name: call.name,
    status: call.error === undefined ? 'ok' : 'error',
    error: call.error ?? null,
    durationMs: Math.max(0, Math.round(call.durationMs)),
    summary: toolSummary(call.name, call.input, call.output),
  };
}

/** What the AI would have done with the conversation after its reply; null — nothing. */
export function handoffView(
  handoff: AiHandoff | null,
  leadOf: (leadId: string) => SimulatedLead | undefined,
): TestChatHandoff | null {
  if (handoff === null) return null;
  if (handoff.reason === 'lead') {
    const lead = leadOf(handoff.leadId);
    return lead === undefined
      ? null
      : {
          reason: 'lead',
          offer: lead.offer,
          customerName: lead.customerName,
          again: handoff.again === true,
        };
  }
  if (handoff.reason === 'asked') {
    return { reason: 'asked', topic: handoff.topic, summary: handoff.summary };
  }
  return null;
}

/** What the record of the pass gives the report. */
export interface ReportedRun {
  steps: number;
  usage: RunUsage;
  costUsd: number;
  calls: readonly ToolCallRecord[];
}

/** What the turn itself gives the report. */
export interface ReportSource {
  model: string;
  effort: string;
  promptVersions: Partial<Record<string, number>>;
  durationMs: number;
  language: CustomerLanguage | null;
  handoff: TestChatHandoff | null;
}

/** The report of the turn: the record of its pass and what the turn told of itself. */
export function reportOf(run: ReportedRun, source: ReportSource): TestChatReport {
  const promptVersions: Record<string, number> = {};
  for (const [key, version] of Object.entries(source.promptVersions)) {
    if (version !== undefined) promptVersions[key] = version;
  }
  return {
    model: source.model,
    effort: source.effort,
    promptVersions,
    steps: run.steps,
    inputTokens: run.usage.inputTokens,
    cacheReadTokens: run.usage.cacheReadTokens,
    cacheWriteTokens: run.usage.cacheWriteTokens,
    outputTokens: run.usage.outputTokens,
    reasoningTokens: run.usage.reasoningTokens,
    costUsd: Math.round(run.costUsd * 1e8) / 1e8,
    durationMs: Math.max(0, Math.round(source.durationMs)),
    language: source.language,
    tools: run.calls.map(toolView),
    handoff: source.handoff,
  };
}
