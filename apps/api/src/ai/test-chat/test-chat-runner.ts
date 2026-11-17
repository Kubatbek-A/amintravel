import { aiModel, DEFAULT_AI_MODEL, effortFor, type TestChatReport } from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiTestTurns } from '../../db/schema.js';
import { KnowledgeSearch } from '../../knowledge/knowledge-search.js';
import { PRIVACY_PAGE_URL } from '../../privacy/privacy-link.js';
import { HotelLinks } from '../../hotels/hotel-links.js';
import { HotelDetails } from '../../search/hotel-details.js';
import { HotelFinder, NO_HOTEL_FINDER } from '../../search/hotel-finder.js';
import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';
import { SearchOptionsService } from '../../search/search-options.js';
import type { StoredOffer } from '../../search/search-store.js';
import { type SearchOptions, SearchService } from '../../search/search.service.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { CustomerLanguage } from '../ai-context.js';
import { stopList } from '../../destinations/stopped-destinations.js';
import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
import { AiTools } from '../ai-tools.js';
import { AiTurn, AiTurnError, type AiTurnLogger, type AiTurnReply } from '../ai-turn.js';
import { spentSince } from '../daily-spend.js';
import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
import { PromptsStore } from '../prompts-store.js';
import { handoffView, reportOf } from './test-chat-report.js';
import { TestChatRunLog } from './test-chat-run-log.js';
import { TestChatWorld } from './test-chat-world.js';

/**
 * The longest a turn of the test may run: within the five minutes of the job (`expireInSeconds` of
 * ai.test-turn), as a customer's turn (TURN_DEADLINE_MS of AiReplies).
 */
export const TEST_CHAT_DEADLINE_MS = 4 * 60_000;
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
 * worker's own turn runs over it with the worker's own tools — the same AiTurn and AiTools, the
 * model, the search of the suppliers (without a conversation), the lists of the search, the
 * knowledge base, the descriptions of the hotels, the prompts and the settings the AI answers
 * customers with. The daily limit is checked before the turn, as a customer's take does; the pass is
 * recorded as a test (TestChatRunLog). Then the reply, the report and the offers shown go into the
 * row (`done`), or the code of the failure with the report of what was done (`failed`). Nothing is
 * sent and nothing of a customer is written. The log names the turn, the pass, codes and numbers.
 */
@Injectable()
export class TestChatRunner {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchService)
    private readonly search: Pick<SearchService, 'search'> & Partial<Pick<SearchService, 'aiList'>>,
    @Inject(SearchOptionsService) private readonly options: Pick<SearchOptionsService, 'options'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(KnowledgeSearch) private readonly knowledge: Pick<KnowledgeSearch, 'find'>,
    @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linkFor'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @Inject(AiRunLog)
    private readonly runs: Pick<AiRunLog, 'start' | 'addResponse' | 'replied' | 'fail' | 'finish'>,
    @InjectPinoLogger(TestChatRunner.name) private readonly logger: AiTurnLogger,
    /** The page of the privacy policy the lead's reply links (stage 6, parts 4 and 5d); none — no link. */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
    /** The variants of a hotel for `get_hotel_variants` (stage 6, part 5e): the worker's own. */
    @Inject(HotelVariants)
    private readonly variants: Pick<HotelVariants, 'variantsOf'> = NO_HOTEL_VARIANTS,
    /** The hotel a customer names for `find_hotel_tours` (stage 9, part 1): the worker's own. */
    @Inject(HotelFinder)
    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,
    /** What an offer is made of for `get_offer_details` (stage 9, part 5): the worker's own. */
    @Inject(OfferContents)
    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,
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
      privacyUrl: this.privacyUrl,
      now: () => now,
      stoppedDestinations: stopList(await this.settings.get('ai.stoppedDestinations')),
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

    // The real search, without a conversation (`searches.conversation_id` is a conversation's).
    // The list the model chooses is stored as a search without a conversation too (stage 9, part 7).
    const aiList = this.search.aiList?.bind(this.search);
    const search: Pick<SearchService, 'search'> & Partial<Pick<SearchService, 'aiList'>> = {
      search: (query, options?: SearchOptions) =>
        this.search.search(query, {
          ...(options?.pageSize === undefined ? {} : { pageSize: options.pageSize }),
          ...(options?.hotel === undefined ? {} : { hotel: options.hotel }),
          ...(options?.candidates === true && aiList !== undefined ? { candidates: true } : {}),
          forAi: true,
        }),
      ...(aiList === undefined
        ? {}
        : {
            aiList: (searchId: string, offers: readonly StoredOffer[], options: { own: boolean }) =>
              aiList(searchId, offers, { own: options.own }),
          }),
    };
    // The real variants of a hotel, without a conversation too (stage 6, part 5e).
    const variants: Pick<HotelVariants, 'variantsOf'> = {
      variantsOf: (offerId) => this.variants.variantsOf(offerId, {}),
    };
    const tools = new AiTools(
      search,
      this.options,
      world,
      this.settings,
      world,
      this.prompts,
      this.knowledge,
      this.hotels,
      this.links,
      variants,
      undefined,
      undefined,
      this.hotelFinder,
      this.contents,
    );
    const turn = new AiTurn(
      this.model,
      world,
      tools,
      log,
      this.settings,
      this.logger,
      this.privacyUrl,
    );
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
    // The list of the offers comes after the text, as the customer gets it (stage 6, part 5g): the
    // panel shows both, and the next turn's history has both.
    await finish({
      status: 'done',
      reply: reply.list ? `${reply.text}\n\n${reply.list.text}` : reply.text,
      error: null,
      report: report(reply.language, reply),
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
