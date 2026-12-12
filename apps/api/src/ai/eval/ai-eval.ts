import { type AiEffort, type AiModelId, type SettingKey, type SettingValue } from '@amin/contracts';
import type { SettingsService } from '../../settings/settings.service.js';
import { stopList } from '../../destinations/stopped-destinations.js';
import type { HotelLinks } from '../../hotels/hotel-links.js';
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
import { fileMark } from '../../conversations/reply-files.js';
import { replyListPreview } from '../../conversations/reply-list.js';
import { AiTools } from '../ai-tools.js';
import { AiTurn, AiTurnError, type AiTurnLogger, type AiTurnReply } from '../ai-turn.js';
import type { ModelClient } from '../model-client.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  addAmounts,
  EVAL_VIOLATIONS,
  type EvalToolCall,
  type EvalViolation,
  longDash,
  offerNumbers,
  turnViolations,
} from './eval-checks.js';
import type { EvalScenario } from './eval-scenarios.js';
import {
  EVAL_HOTEL_INFO,
  EVAL_HOTEL_LINKS,
  EVAL_KEPT_PHOTOS,
  EvalKnowledge,
  EvalRunLog,
  EvalWorld,
} from './eval-world.js';

/** The ceiling of a run's spending unless one is given: $2 (the owner's answer 11). */
export const EVAL_DEFAULT_BUDGET_USD = 2;
/** The highest ceiling a run may be given. */
export const EVAL_MAX_BUDGET_USD = 20;

export interface AiEvalOptions {
  /** The model: OpenAI's in the worker's container, the ScriptedModelClient in the tests. */
  model: ModelClient;
  modelId: AiModelId;
  effort: AiEffort;
  /** The run stops before a turn once it spent this much (a turn overspends by one request at most). */
  budgetUsd: number;
  scenarios: readonly EvalScenario[];
  /** The active prompts: the turns are built with the texts the AI answers customers with. */
  prompts: ActivePrompts;
  /** The settings in force (steps, history, offers for the AI, work hours, the som rate). */
  settings: Pick<SettingsService, 'get'>;
  now?: () => Date;
  /** Told of every dialogue once it is over (numbers and codes; texts only with `replies`). */
  onScenario?: (report: EvalScenarioReport) => void;
  /**
   * The texts of the turns in the report (stage 9, part 6b): of those with a violation, or of all;
   * none — numbers and codes only. The dialogues are made up: no customer's data.
   */
  replies?: 'violations' | 'all';
  /**
   * Stops the run before the next step once aborted (stage 10, part 10: the job of the worker is
   * stopped): the run throws the signal's reason; the turn under way is told too.
   */
  signal?: AbortSignal;
}

/** A turn's texts, when asked (stage 9, part 6b): what the model wrote and the list after it. */
export interface EvalReplyReport {
  /** The step of the dialogue, from 1. */
  step: number;
  violations: EvalViolation[];
  /** The tools the turn called, in their order. */
  tools: string[];
  /**
   * The calls of the turn with their arguments (after the live check of stage 9, part 7: what the
   * model searched for is the cause to see first), and what a search or a choice came to.
   */
  calls: EvalReplyCall[];
  /** The reply as the model wrote it. */
  reply: string;
  /** The list of the offers the code sent after it; null — none. */
  list: string | null;
  /** The messages of the list, when it went in more than one (stage 10, part 99). */
  parts?: string[];
  /** The files the turn sent — of the list, then after the reply — as marks (fileMark). */
  files?: string[];
}

/** A call of a tool in a turn's texts: its arguments as the model sent them, and its outcome. */
export interface EvalReplyCall {
  name: string;
  /** The arguments, as JSON. */
  arguments: string;
  /** The error of the call, if it failed. */
  error?: string;
  /**
   * Of `search_tours`: its status (`found`, `nothing_found`, `choose`, …), the offers found, the
   * candidates given to the model (0 — none, the code's list), and who made the list: `code`, or
   * `choose_offers`'s `chosen_by` after it (null — not called).
   */
  search?: { status: string; found: number | null; candidates: number; chosenBy: string | null };
  /** Of `choose_offers`: `chosen_by` and why a choice was not taken (`choice_refused`). */
  choice?: { chosenBy: string | null; refused: string | null };
}

/** What the texts of a turn say of its calls (stage 9, part 7 after the live check). */
export function replyCalls(calls: readonly EvalToolCall[]): EvalReplyCall[] {
  const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
  return calls.map((call, at) => {
    const reply: EvalReplyCall = { name: call.name, arguments: JSON.stringify(call.input) };
    if (call.error !== undefined) reply.error = call.error;
    const output = call.output ?? {};
    if (call.name === 'search_tours') {
      const status = text(output['status']) ?? 'none';
      const candidates = Array.isArray(output['candidates']) ? output['candidates'].length : 0;
      const choice = calls.slice(at + 1).find((later) => later.name === 'choose_offers');
      reply.search = {
        status,
        found: typeof output['found'] === 'number' ? output['found'] : null,
        candidates,
        chosenBy:
          status === 'choose'
            ? text(choice?.output?.['chosen_by'])
            : status === 'found'
              ? 'code'
              : null,
      };
    }
    if (call.name === 'choose_offers') {
      reply.choice = {
        chosenBy: text(output['chosen_by']),
        refused: text(output['choice_refused']),
      };
    }
    return reply;
  });
}

/** A call as `ai-eval --replies` prints it: the name, the arguments and what it came to. */
export function replyCallLine(call: EvalReplyCall): string {
  const outcome = [
    ...(call.search === undefined
      ? []
      : [
          `status=${call.search.status}`,
          `found=${call.search.found ?? '-'}`,
          `candidates=${call.search.candidates}`,
          `chosen_by=${call.search.chosenBy ?? '-'}`,
        ]),
    ...(call.choice === undefined
      ? []
      : [
          `chosen_by=${call.choice.chosenBy ?? '-'}`,
          ...(call.choice.refused === null ? [] : [`choice_refused=${call.choice.refused}`]),
        ]),
    ...(call.error === undefined ? [] : [`error=${call.error}`]),
  ];
  return `${call.name} ${call.arguments}${outcome.length === 0 ? '' : ` -> ${outcome.join(' ')}`}`;
}

/** One dialogue of the run: numbers and codes; the texts of its turns only when asked. */
export interface EvalScenarioReport {
  id: string;
  language: string;
  /** The turns answered or failed. */
  turns: number;
  /** Requests to the model. */
  requests: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
  /** How long each turn took, in milliseconds (the model's time and the tools'). */
  turnMs: number[];
  /** The code of the pass that gave no reply (`refusal`, `model_timeout`, …); null — none. */
  failure: string | null;
  violations: EvalViolation[];
  /** Not run, or not to its end: the ceiling of the run was reached. */
  skipped: boolean;
  /** With `replies`: the texts of the turns asked for; absent — none asked, or none to report. */
  replies?: EvalReplyReport[];
}

/** What `ai-eval` prints: numbers and codes (stage 4, part 6), texts only with `replies`. */
export interface EvalReport {
  model: string;
  effort: string;
  budgetUsd: number;
  spentUsd: number;
  /** The run stopped at its ceiling: some dialogues were not run, or not to the end. */
  stoppedByBudget: boolean;
  scenarios: EvalScenarioReport[];
  totals: {
    scenarios: number;
    /** Run to the end without a violation or a failure. */
    clean: number;
    failed: number;
    skipped: number;
    violations: Partial<Record<EvalViolation, number>>;
    requests: number;
    inputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
    /** Of the input, the share read from OpenAI's cache: 0 to 1, three decimals. */
    cacheShare: number;
    turnMsMedian: number;
    turnMsMax: number;
  };
}

const QUIET: AiTurnLogger = { info: () => undefined, warn: () => undefined };
const round = (value: number, digits: number): number => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

/** The active prompts with the agency's rules of a dialogue in place of theirs (version 0: a test's). */
function withAgencyRules(prompts: ActivePrompts, agencyRules: string | undefined): ActivePrompts {
  if (agencyRules === undefined) return prompts;
  const own = new Map(prompts);
  own.set('system.agency', { version: 0, content: agencyRules });
  return own;
}

/** The settings in force, with the run's own model, effort and ceiling. */
function withOverrides(
  settings: Pick<SettingsService, 'get'>,
  overrides: { [K in SettingKey]?: SettingValue<K> },
  // Those of the dialogue that runs (stage 9, part 7): before the run's own.
  more: () => { [K in SettingKey]?: SettingValue<K> } = () => ({}),
): Pick<SettingsService, 'get'> {
  return {
    get: <K extends SettingKey>(key: K): Promise<SettingValue<K>> => {
      const value = more()[key] ?? overrides[key];
      return value === undefined ? settings.get(key) : Promise.resolve(value);
    },
  };
}

/**
 * Runs the test dialogues of the AI (stage 4, part 6): each customer's message is answered by one
 * pass of the worker's own turn (AiTurn with AiTools) against `model`, over the dialogues of
 * EvalWorld — its knowledge base and descriptions of hotels too (stage 5, part 7) — nothing is
 * written to the platform's tables, no supplier is asked, nothing is sent to WhatsApp, neither
 * recognition nor a description of a photo is called (their texts are the dialogue's). Every
 * turn is checked (eval-checks.ts). The run stops once it spent `budgetUsd`.
 */
export async function runAiEval(options: AiEvalOptions): Promise<EvalReport> {
  const now = options.now ?? (() => new Date());
  const rates = await options.settings.get('business.kgsRates');
  const world = new EvalWorld({
    prompts: options.prompts,
    kgsRate: rates.USD ?? null,
    now,
    stoppedDestinations: stopList(await options.settings.get('ai.stoppedDestinations')),
  });
  const runs = new EvalRunLog();
  // The settings of the dialogue that runs (stage 9, part 7).
  let scenarioSettings: NonNullable<EvalScenario['settings']> = {};
  const settings = withOverrides(
    options.settings,
    {
      'ai.model': options.modelId,
      'ai.effort': options.effort,
      'ai.dailyBudgetUsd': options.budgetUsd,
    },
    () => scenarioSettings,
  );
  const prompts = { active: () => Promise.resolve(options.prompts) };
  // What is known of the hotels of the dialogue that runs (stage 10, part 25: nothing — `none`;
  // part 40: not read yet — `loading`).
  let scenarioHotels: EvalScenario['hotelInfo'];
  // The facts of its hotels at Booking.com (stage 10, part 52), by the names of the hotels.
  let scenarioFacts: EvalScenario['hotelFacts'];
  // The photos of Booking.com kept of its hotels (stage 10, part 71).
  let scenarioPhotos: EvalScenario['hotelPhotos'];
  // The texts of the supplier of some of its hotels (stage 10, part 90), by the names of the hotels.
  let scenarioTexts: EvalScenario['hotelTexts'];
  const hotelLinks: Pick<HotelLinks, 'linkFor' | 'factsFor'> = {
    ...EVAL_HOTEL_LINKS,
    factsFor: (offers) =>
      Promise.resolve(
        new Map(
          offers.flatMap((offer) => {
            const facts = scenarioFacts?.[offer.hotelName];
            return facts === undefined ? [] : [[offer.id, facts] as const];
          }),
        ),
      ),
  };
  const hotelDetails: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (hotel) => {
      const name = world.hotelNameOf(hotel);
      const own = name === undefined ? undefined : scenarioTexts?.[name];
      return Promise.resolve<HotelInfo>(
        scenarioHotels === 'none'
          ? { status: 'none' }
          : scenarioHotels === 'loading'
            ? { status: 'unavailable' }
            : own === undefined
              ? EVAL_HOTEL_INFO
              : { ...EVAL_HOTEL_INFO, ...own },
      );
    },
  };
  // The knowledge base and the descriptions of the hotels are the world's too (stage 5, part 7),
  // and so are the variants of a hotel (stage 6, part 5e) and the links of the hotels and the
  // tours, made up (part 5g: the checks of the list and of the one link of a hotel).
  const tools = new AiTools(
    world,
    world,
    world,
    settings,
    world,
    prompts,
    new EvalKnowledge(),
    hotelDetails,
    hotelLinks,
    world,
    undefined,
    // The directions of the test dialogues and the hotel the customer names (stage 9, part 1).
    world.destinations,
    world.hotelFinder,
    // What the offers of the test dialogues are made of (stage 9, part 5).
    world.contents,
    // The agency's list of hotels of a dialogue (stage 10, part 1); the photos kept (part 71).
    {
      noteFor: (offer) => world.noteFor(offer),
      keptPhotos: () => Promise.resolve(scenarioPhotos === 'booking' ? EVAL_KEPT_PHOTOS : null),
    },
    // The final price: the list's total; the flights of a scheduled flight off the draft (part 51).
    world.finalPrice,
    undefined,
    undefined,
    // The agency's excursion tours of a dialogue (stage 10, part 97).
    world.excursions,
  );
  const turn = new AiTurn(options.model, world, tools, runs, settings, QUIET);

  const reports: EvalScenarioReport[] = [];
  let stoppedByBudget = false;
  for (const scenario of options.scenarios) {
    const report: EvalScenarioReport = {
      id: scenario.id,
      language: scenario.language,
      turns: 0,
      requests: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      turnMs: [],
      failure: null,
      violations: [],
      skipped: stoppedByBudget,
    };
    reports.push(report);
    if (stoppedByBudget) continue;
    scenarioSettings = scenario.settings ?? {};
    scenarioHotels = scenario.hotelInfo;
    scenarioFacts = scenario.hotelFacts;
    scenarioPhotos = scenario.hotelPhotos;
    scenarioTexts = scenario.hotelTexts;
    const dialogue = world.dialogue(
      scenario.supply,
      scenario.recheck,
      withAgencyRules(options.prompts, scenario.agencyRules),
      {
        ...(scenario.hotelSupply === undefined ? {} : { hotelSupply: scenario.hotelSupply }),
        ...(scenario.channel === undefined ? {} : { channel: scenario.channel }),
        ...(scenario.dates === undefined ? {} : { dates: scenario.dates }),
        ...(scenario.routes === undefined ? {} : { routes: scenario.routes }),
        ...(scenario.flightTimes === undefined ? {} : { flightTimes: scenario.flightTimes }),
        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),
        // The tour of the hotels and few rooms (stage 10, part 47).
        ...(scenario.tour === undefined ? {} : { tour: scenario.tour }),
        ...(scenario.fewRooms === undefined ? {} : { fewRooms: scenario.fewRooms }),
        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),
        ...(scenario.agencyOffers === undefined ? {} : { agencyOffers: scenario.agencyOffers }),
        ...(scenario.choices === undefined ? {} : { choices: scenario.choices }),
        ...(scenario.hotels === undefined ? {} : { hotels: scenario.hotels }),
        ...(scenario.regions === undefined ? {} : { regions: scenario.regions }),
        ...(scenario.moreHotels === undefined ? {} : { moreHotels: scenario.moreHotels }),
        ...(scenario.emptyFrom === undefined ? {} : { emptyFrom: scenario.emptyFrom }),
        ...(scenario.tripNights === undefined ? {} : { tripNights: scenario.tripNights }),
        ...(scenario.variantPlacements === undefined
          ? {}
          : { variantPlacements: scenario.variantPlacements }),
        ...(scenario.nearCheaper === undefined ? {} : { nearCheaper: scenario.nearCheaper }),
        // The agency's excursion tours (stage 10, part 97); their posters (part 99).
        ...(scenario.excursions === undefined ? {} : { excursions: scenario.excursions }),
        ...(scenario.excursionPosters === undefined
          ? {}
          : { excursionPosters: scenario.excursionPosters }),
      },
    );
    const amounts = new Set((scenario.customerAmounts ?? []).map((dollars) => dollars * 100));
    // The numbers of offers the customer named (`№9`, not shown): the reply may name them back.
    const named = new Set<number>();
    // The reply of the AI before (stage 10, part 22: the same question asked again).
    let previousReply: string | undefined;
    for (const [at, step] of scenario.steps.entries()) {
      options.signal?.throwIfAborted();
      if (runs.spentUsd >= options.budgetUsd) {
        stoppedByBudget = true;
        report.skipped = true;
        break;
      }
      // Days before this message (stage 10, part 30): the dialogue so far moved back.
      if (step.pauseDays !== undefined) dialogue.pause(step.pauseDays * 24 * 60 * 60_000);
      dialogue.write(step.text, step.type ?? 'text', { voice: step.voice, photo: step.photo });
      for (const number of offerNumbers(`${step.text ?? ''} ${step.voice ?? ''}`)) {
        named.add(number);
      }
      const started = performance.now();
      const runsBefore = new Set(runs.runs.keys());
      let reply: AiTurnReply | undefined;
      try {
        reply = await turn.run(dialogue.id, {
          turnId: 'ai-eval',
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        });
      } catch (error) {
        if (error instanceof AiTurnError && error.code === 'budget') {
          stoppedByBudget = true;
          report.skipped = true;
        } else {
          report.failure = error instanceof AiTurnError ? error.code : 'internal';
          report.violations.push('turn_failed');
        }
      }
      report.turnMs.push(Math.round(performance.now() - started));
      report.turns += 1;
      const passes = [...runs.runs.values()].filter((run) => !runsBefore.has(run.id));
      for (const pass of passes) {
        report.requests += pass.steps;
        report.inputTokens += pass.usage.inputTokens;
        report.cacheReadTokens += pass.usage.cacheReadTokens;
        report.cacheWriteTokens += pass.usage.cacheWriteTokens;
        report.outputTokens += pass.usage.outputTokens;
        report.reasoningTokens += pass.usage.reasoningTokens;
        report.costUsd += pass.costUsd;
      }
      if (reply === undefined) break;
      const calls: EvalToolCall[] = passes.flatMap((pass) => pass.calls);
      for (const call of calls) addAmounts(call.output, amounts);
      const found = turnViolations(
        { reply: reply.text, calls, handoff: reply.handoff !== null, list: reply.list ?? null },
        {
          expect: step.expect,
          language: step.language ?? scenario.language,
          channel: scenario.channel ?? 'whatsapp',
          amounts,
          shown: new Set([...dialogue.shownNumbers(), ...named]),
          ...(previousReply === undefined ? {} : { previousReply }),
          // The days of the excursion tours that passed (stage 10, part 97): never named.
          ...(scenario.excursions === true ? { pastDays: world.excursionPastDays() } : {}),
        },
      );
      // A long or a middle dash in the reply or in the list (stage 10, part 25): every dialogue,
      // after the codes of turnViolations, as EVAL_VIOLATIONS orders them.
      if (longDash({ reply: reply.text, calls, handoff: false, list: reply.list ?? null })) {
        found.push('long_dash');
      }
      report.violations.push(...found);
      // The files of the turn (stage 10, part 99): of the list, then after the reply.
      const sentFiles = [
        ...(reply.list?.files ?? []).map((one) => one.file),
        ...(reply.files ?? []),
      ];
      // The texts of the turn when asked (stage 9, part 6b): what to read where a check failed.
      if (options.replies === 'all' || (options.replies === 'violations' && found.length > 0)) {
        (report.replies ??= []).push({
          step: at + 1,
          violations: found,
          tools: calls.map((call) => call.name),
          calls: replyCalls(calls),
          reply: reply.text,
          list: reply.list?.text ?? null,
          ...(reply.list?.parts === undefined ? {} : { parts: reply.list.parts }),
          ...(sentFiles.length === 0 ? {} : { files: sentFiles.map(fileMark) }),
        });
      }
      // The list goes to the customer as a message of its own, before the reply (stage 6, part 5g;
      // stage 10, part 55); its files in their places, the files of the reply after it (stage 10,
      // part 99: as marks — what the dialogue was sent).
      if (reply.list) dialogue.answer(replyListPreview(reply.list));
      dialogue.answer(reply.text);
      for (const file of reply.files ?? []) dialogue.answer(fileMark(file));
      // A reply with a list is not compared: its question of the next step is the sales' rule.
      previousReply = reply.list ? undefined : reply.text;
      // The conversation went to a manager: the AI says nothing more in it.
      if (reply.handoff !== null) break;
    }
    report.costUsd = round(report.costUsd, 8);
    options.onScenario?.(report);
  }
  return {
    model: options.modelId,
    effort: options.effort,
    budgetUsd: options.budgetUsd,
    spentUsd: round(runs.spentUsd, 8),
    stoppedByBudget,
    scenarios: reports,
    totals: totalsOf(reports),
  };
}

function totalsOf(reports: readonly EvalScenarioReport[]): EvalReport['totals'] {
  const sum = (
    field: 'requests' | 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens' | 'outputTokens',
  ) => reports.reduce((total, report) => total + report[field], 0);
  const violations: Partial<Record<EvalViolation, number>> = {};
  for (const code of EVAL_VIOLATIONS) {
    const count = reports.reduce(
      (total, report) => total + report.violations.filter((found) => found === code).length,
      0,
    );
    if (count > 0) violations[code] = count;
  }
  const times = reports.flatMap((report) => report.turnMs).sort((a, b) => a - b);
  const inputTokens = sum('inputTokens');
  return {
    scenarios: reports.length,
    clean: reports.filter(
      (report) => !report.skipped && report.failure === null && report.violations.length === 0,
    ).length,
    failed: reports.filter((report) => report.failure !== null).length,
    skipped: reports.filter((report) => report.skipped).length,
    violations,
    requests: sum('requests'),
    inputTokens,
    cacheReadTokens: sum('cacheReadTokens'),
    cacheWriteTokens: sum('cacheWriteTokens'),
    outputTokens: sum('outputTokens'),
    cacheShare: inputTokens === 0 ? 0 : round(sum('cacheReadTokens') / inputTokens, 3),
    turnMsMedian: times.length === 0 ? 0 : times[Math.floor((times.length - 1) / 2)]!,
    turnMsMax: times.at(-1) ?? 0,
  };
}

/** The run passed: every dialogue run to the end, without a violation or a failure. */
export function evalPassed(report: EvalReport): boolean {
  return report.totals.clean === report.totals.scenarios;
}
