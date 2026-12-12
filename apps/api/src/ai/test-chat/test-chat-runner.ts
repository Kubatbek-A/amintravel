import { aiModel, DEFAULT_AI_MODEL, effortFor, type TestChatReport } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiTestTurns } from '../../db/schema.js';
import { DestinationCalendar, NO_DESTINATIONS } from '../../destinations/destination-calendar.js';
import { HotelLinkSearch, NO_LINK_SEARCH } from '../../hotels/hotel-link-search.js';
import { KnowledgeSearch } from '../../knowledge/knowledge-search.js';
import { NO_PRIORITY_HOTELS, PriorityHotels } from '../../priority-hotels/priority-hotels.js';
import { HotelLinks } from '../../hotels/hotel-links.js';
import { HotelDetails } from '../../search/hotel-details.js';
import { HotelFinder, NO_HOTEL_FINDER } from '../../search/hotel-finder.js';
import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
import { fileMark } from '../../conversations/reply-files.js';
import { replyListPreview } from '../../conversations/reply-list.js';
import { ExcursionTours, NO_EXCURSIONS } from '../../excursions/excursion-tours.js';
import { NO_FINAL_PRICE, OfferFinalPrice } from '../../search/final-price.js';
import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';
import { SearchOptionsService } from '../../search/search-options.js';
import { SearchService } from '../../search/search.service.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { CustomerLanguage } from '../ai-context.js';
import { stopList } from '../../destinations/stopped-destinations.js';
import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
import { AiTurn, AiTurnError, type AiTurnLogger, type AiTurnReply } from '../ai-turn.js';
import { spentSince } from '../daily-spend.js';
import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
import { PromptsStore } from '../prompts-store.js';
import { handoffView, reportOf, sentMessages } from './test-chat-report.js';
import { TestChatRunLog } from './test-chat-run-log.js';
import { testChatTools, type TurnSearch, type TurnToolDeps } from './test-chat-tools.js';
import { TestChatWorld } from './test-chat-world.js';

/**
 * The longest a turn of the test may run: within the ten minutes of the job (`expireInSeconds` of
 * ai.test-turn), as a customer's turn (TURN_DEADLINE_MS of AiReplies; stage 10, part 40).
 */
export const TEST_CHAT_DEADLINE_MS = 8 * 60_000;
/** The longest error code `ai_test_turns` keeps (its check). */
const TEST_CHAT_ERROR_MAX = 100;

/** What a job of ai.test-turn came to: a code, kept as the job's output (no text). */
export interface TestChatOutcome {
  outcome: string;
}

/**
 * The job `ai.test-turn` (stage 6, part 5b): one turn of the test chat of the «AI» section, in the
 * worker. The row of `ai_test_turns` is taken (`queued` → `running`; another status — the job is a
 * repeat and does nothing), the world of the test is made of its request (TestChatWorld), and the
 * worker's own turn runs over it with the worker's own tools — the same AiTurn and AiTools, made
 * of what a customer's turn is made of (stage 10, part 14: testChatTools — only the conversation
 * differs). The daily limit is checked before the turn, as a customer's take does; the pass is
 * recorded as a test (TestChatRunLog). Then the reply, the report and the offers shown go into the
 * row (`done`), or the code of the failure with the report of what was done (`failed`). Nothing is
 * sent and nothing of a customer is written. The log names the turn, the pass, codes and numbers.
 */
@Injectable()
export class TestChatRunner {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchService) private readonly search: TurnSearch,
    @Inject(SearchOptionsService) private readonly options: Pick<SearchOptionsService, 'options'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(KnowledgeSearch) private readonly knowledge: Pick<KnowledgeSearch, 'find'>,
    @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,
    @Inject(HotelLinks) private readonly links: TurnToolDeps['links'],
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @Inject(AiRunLog)
    private readonly runs: Pick<AiRunLog, 'start' | 'addResponse' | 'replied' | 'fail' | 'finish'>,
    @InjectPinoLogger(TestChatRunner.name) private readonly logger: AiTurnLogger,
    /** The variants of a hotel for `get_hotel_variants` (stage 6, part 5e): the worker's own. */
    @Inject(HotelVariants)
    private readonly variants: Pick<HotelVariants, 'variantsOf'> = NO_HOTEL_VARIANTS,
    /** The hotel a customer names for `find_hotel_tours` (stage 9, part 1): the worker's own. */
    @Inject(HotelFinder)
    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,
    /** What an offer is made of for `get_offer_details` (stage 9, part 5): the worker's own. */
    @Inject(OfferContents)
    private readonly contents: TurnToolDeps['contents'] = NO_OFFER_CONTENTS,
    /** The search of the pages of the hotels a list waits for (stage 6, part 5h): the worker's own. */
    @Inject(HotelLinkSearch)
    private readonly linkSearch: TurnToolDeps['linkSearch'] = NO_LINK_SEARCH,
    /** What the directions sell, for `suggest_destinations` (stage 6, part 5k): the worker's own. */
    @Inject(DestinationCalendar)
    private readonly destinations: TurnToolDeps['destinations'] = NO_DESTINATIONS,
    /** The agency's word on a hotel (stage 10, part 1: `agency_advice`): the worker's own. */
    @Inject(PriorityHotels)
    private readonly priority: TurnToolDeps['priority'] = NO_PRIORITY_HOTELS,
    /** The final price by the draft of a claim (stage 10, part 41): the worker's own. */
    @Inject(OfferFinalPrice)
    private readonly finalPrice: TurnToolDeps['finalPrice'] = NO_FINAL_PRICE,
    /** The agency's excursion tours (stage 10, part 97): the worker's own. */
    @Inject(ExcursionTours)
    private readonly excursions: TurnToolDeps['excursions'] = NO_EXCURSIONS,
  ) {}

  async run(turnId: string, jobSignal?: AbortSignal, now = new Date()): Promise<TestChatOutcome> {
    const [taken] = await this.db
      .update(aiTestTurns)
      .set({ status: 'running' })
      .where(and(eq(aiTestTurns.id, turnId), eq(aiTestTurns.status, 'queued')))
      .returning({ request: aiTestTurns.request });
    if (taken === undefined) return { outcome: 'skipped' };
    const started = performance.now();
    const [modelId, effortSetting, dailyBudgetUsd] = await Promise.all([
      this.settings.get('ai.model'),
      this.settings.get('ai.effort'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    const model = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
    const effort = effortFor(model, effortSetting);
    const log = new TestChatRunLog(this.db, this.runs);
    const world = await TestChatWorld.load(this.db, turnId, taken.request, {
      prompts: this.prompts,
      now: () => now,
      stoppedDestinations: stopList(await this.settings.get('ai.stoppedDestinations')),
      excursions: this.excursions,
    });
    const report = (language: CustomerLanguage | null, reply: AiTurnReply | AiTurnError) =>
      reportOf(log, {
        model: log.started?.model ?? model.id,
        effort: log.started?.effort ?? effort,
        promptVersions: log.started?.promptVersions ?? {},
        durationMs: performance.now() - started,
        language,
        handoff: handoffView(reply.handoff, (leadId) => world.leadOf(leadId)),
      });
    const finish = async (values: {
      status: 'done' | 'failed';
      reply: string | null;
      error: string | null;
      report: TestChatReport | null;
    }): Promise<void> => {
      await this.db
        .update(aiTestTurns)
        .set({
          ...values,
          error: values.error === null ? null : values.error.slice(0, TEST_CHAT_ERROR_MAX),
          aiRunId: log.runId ?? null,
          shown: world.shownState(),
          finishedAt: new Date(),
        })
        .where(eq(aiTestTurns.id, turnId));
    };

    // The daily limit, as a customer's take checks it (AiTurns.take): no pass is started past it.
    if ((await spentSince(this.db, bishkekDayStart(now))) >= dailyBudgetUsd) {
      await finish({ status: 'failed', reply: null, error: 'budget', report: null });
      this.logger.warn({ turnId, code: 'budget' }, 'test chat turn gave no reply');
      return { outcome: 'failed:budget' };
    }

    // The tools of a customer's turn (stage 10, part 14): what differs is in testChatTools.
    const tools = testChatTools(
      {
        search: this.search,
        options: this.options,
        settings: this.settings,
        prompts: this.prompts,
        knowledge: this.knowledge,
        hotels: this.hotels,
        links: this.links,
        variants: this.variants,
        linkSearch: this.linkSearch,
        destinations: this.destinations,
        hotelFinder: this.hotelFinder,
        contents: this.contents,
        priority: this.priority,
        finalPrice: this.finalPrice,
        excursions: this.excursions,
      },
      world,
    );
    const turn = new AiTurn(this.model, world, tools, log, this.settings, this.logger);
    const signal = AbortSignal.any([
      AbortSignal.timeout(TEST_CHAT_DEADLINE_MS),
      ...(jobSignal === undefined ? [] : [jobSignal]),
    ]);
    let reply: AiTurnReply;
    try {
      reply = await turn.run(turnId, { turnId, signal });
    } catch (error) {
      if (!(error instanceof AiTurnError)) throw error;
      await finish({
        status: 'failed',
        reply: null,
        error: error.code,
        report: report(null, error),
      });
      this.logger.warn(
        { turnId, runId: error.runId ?? null, code: error.code },
        'test chat turn gave no reply',
      );
      return { outcome: `failed:${error.code}` };
    }
    // A pass with a reply stays `running` until its reply is queued: here it is given at once.
    if (log.runId !== undefined) await this.runs.finish(this.db, log.runId, 'replied', null);
    // The list of the offers comes before the text, as the customer gets it (stage 6, part 5g;
    // stage 10, part 55): the panel shows both, and the next turn's history has both. Stage 10,
    // part 99: the files in their places as marks (what would be sent), the PDF after the reply.
    await finish({
      status: 'done',
      reply: [
        ...(reply.list ? [replyListPreview(reply.list)] : []),
        reply.text,
        ...(reply.files ?? []).map(fileMark),
      ]
        .filter((part) => part !== '')
        .join('\n\n'),
      error: null,
      // Stage 10, part 100: what the customer would get, message by message, for the panel to draw.
      report: { ...report(reply.language, reply), messages: sentMessages(reply) },
    });
    this.logger.info(
      {
        turnId,
        runId: log.runId ?? null,
        steps: reply.steps,
        tools: log.calls.length,
        durationMs: Math.round(performance.now() - started),
        handoff: reply.handoff?.reason ?? null,
      },
      'test chat turn replied',
    );
    return { outcome: 'done' };
  }
}
