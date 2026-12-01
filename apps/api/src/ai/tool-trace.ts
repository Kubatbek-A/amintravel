import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { aiToolTraces } from '../db/schema.js';

/*
 * The trace of the AI's calls of tools without a customer's data (stage 10, part 49 — the task of
 * 01.12: «нечем разбирать ошибки»: every live conversation of the 14 days was erased with the calls
 * of its tools; the owner, 2026-12-01: kept 30 days, without the name, the phone and the text of
 * the messages, and it stays when the customer is erased): the tool, the parameters of the search
 * (traceParams), what came back (traceResult), how long — `ai_tool_traces`, written with every call
 * (AiRunLog.addToolCall), of the test chat too.
 */

/** The trace is kept this long (the owner's decision of 2026-12-01). */
export const TOOL_TRACE_RETENTION_DAYS = 30;
/** How much one cleanup removes: as the calls of the tools (tool-call-retention.ts). */
export const TOOL_TRACE_RETENTION_BATCH = 1_000;
export const TOOL_TRACE_RETENTION_MAX_BATCHES = 20;

/**
 * The fields of the input a trace keeps: of the search and of an offer — the cities, the country,
 * the places, the hotel, the dates, the nights, the party and its rooms, the stars, the meals, the
 * budget, the flight, the days of an occasion, the number of an offer and of its list, the labels chosen and
 * the code of a handoff. Never a name, a phone, a note, a summary or a question of the knowledge
 * base (create_lead, handoff_to_human, note_for_manager, search_knowledge_base): they are not here.
 */
export const TRACE_PARAMS: readonly string[] = [
  'departure',
  'departures',
  'country',
  'resort',
  'resorts',
  'destination',
  'direction',
  'hotel',
  'check_in_from',
  'check_in_to',
  'return_date',
  'nights_from',
  'nights_to',
  'adults',
  'children_ages',
  'rooms',
  'one_room',
  'stars',
  'meals',
  'budget_max',
  'budget_currency',
  'charter_only',
  'airline',
  'must_include',
  'new_year',
  'cheaper',
  'room_only',
  'offer',
  'list',
  'labels',
  'reason',
];

/** The texts of an answer a trace keeps: codes and names of the catalog, never a sentence. */
const TRACE_RESULT_CODES: ReadonlySet<string> = new Set([
  'status',
  'error',
  'field',
  'flight_kinds',
  'direction',
  'country_used',
  'departure_used',
]);

/** A text of a trace at most; the items of a list at most. */
const TEXT_MAX = 60;
const LIST_MAX = 20;

/** A value of a parameter as the trace keeps it; undefined — not kept. */
function traceValue(value: unknown, depth: number): unknown {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, TEXT_MAX);
  if (Array.isArray(value) && depth === 0) {
    return value
      .slice(0, LIST_MAX)
      .map((one) => traceValue(one, 1))
      .filter((one) => one !== undefined);
  }
  // A room of `rooms`: its party only.
  if (typeof value === 'object' && !Array.isArray(value) && depth === 1) {
    const room = value as Record<string, unknown>;
    const ages = Array.isArray(room['children_ages']) ? room['children_ages'] : [];
    return {
      adults: typeof room['adults'] === 'number' ? room['adults'] : null,
      children_ages: ages.slice(0, LIST_MAX).filter((age) => typeof age === 'number'),
    };
  }
  return undefined;
}

/** The days of an occasion (`must_include`): its dates only; anything else is not kept. */
function occasionDays(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return undefined;
  const days = value as Record<string, unknown>;
  return {
    from: typeof days['from'] === 'string' ? days['from'].slice(0, TEXT_MAX) : null,
    to: typeof days['to'] === 'string' ? days['to'].slice(0, TEXT_MAX) : null,
  };
}

/** The parameters of a call a trace keeps (TRACE_PARAMS), cut to their bounds. */
export function traceParams(input: Record<string, unknown>): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const field of TRACE_PARAMS) {
    if (!Object.hasOwn(input, field)) continue;
    const value =
      field === 'must_include' ? occasionDays(input[field]) : traceValue(input[field], 0);
    if (value !== undefined) kept[field] = value;
  }
  return kept;
}

/**
 * What a trace keeps of an answer: its codes (TRACE_RESULT_CODES), its numbers and its switches,
 * and the length of each of its lists (`lists`) — no other text, nothing nested.
 */
export function traceResult(output: Record<string, unknown> | null): Record<string, unknown> {
  if (output === null) return {};
  const kept: Record<string, unknown> = {};
  const lists: Record<string, number> = {};
  for (const [field, value] of Object.entries(output)) {
    if (Array.isArray(value)) lists[field] = value.length;
    else if (typeof value === 'boolean') kept[field] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) kept[field] = value;
    else if (typeof value === 'string' && TRACE_RESULT_CODES.has(field)) {
      kept[field] = value.slice(0, TEXT_MAX);
    }
  }
  return Object.keys(lists).length === 0 ? kept : { ...kept, lists };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the trace of the calls made more than TOOL_TRACE_RETENTION_DAYS ago, oldest first, in
 * bounded batches picked by `ai_tool_traces_created_at_idx`. Returns how many rows went.
 */
export async function removeOldToolTraces(
  db: Db,
  now: Date,
  limits: { batch: number; maxBatches: number } = {
    batch: TOOL_TRACE_RETENTION_BATCH,
    maxBatches: TOOL_TRACE_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - TOOL_TRACE_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: aiToolTraces.id })
      .from(aiToolTraces)
      .where(lt(aiToolTraces.createdAt, before))
      .orderBy(asc(aiToolTraces.createdAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(aiToolTraces).where(inArray(aiToolTraces.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
