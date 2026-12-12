import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { DestinationsModule } from '../destinations/destinations.module.js';
import { ExcursionTours } from '../excursions/excursion-tours.js';
import { BookingLinkFinder } from '../hotels/booking-link-finder.js';
import { HotelLinkSearch } from '../hotels/hotel-link-search.js';
import { HotelsModule } from '../hotels/hotels.module.js';
import { KnowledgeSearch } from '../knowledge/knowledge-search.js';
import { SearchCoreModule } from '../search/search-core.module.js';
import { AiContextBuilder } from './ai-context.js';
import { AiLeads } from './ai-leads.js';
import { AiRunLog } from './ai-run-log.js';
import { AiTools } from './ai-tools.js';
import { AiTurn } from './ai-turn.js';
import { AiModule } from './ai.module.js';
import { ChildBedAsks } from './child-bed-asks.js';
import { LastSearches } from './last-searches.js';
import { EvalRunRunner } from './eval/eval-run-runner.js';
import { ConversationOffers } from './conversation-offers.js';
import { MODEL_CLIENT, type ModelClient, NoKeyModelClient } from './model-client.js';
import { OpenAiModelClient } from './openai-model-client.js';
import { TestChatRunner } from './test-chat/test-chat-runner.js';

export interface AiTurnModuleOptions {
  /** The model instead of OpenAI's: the tests' ScriptedModelClient. */
  modelClient?: ModelClient;
}

/**
 * The AI's turn, for the worker alone: only the worker asks the model, and only it gets the key
 * (stage 4 plan, section 3). The client of the model is built from the configuration's key and
 * nothing else; without a key every request fails with `no_key` (the worker still starts). The
 * search is the worker's own (SearchCoreModule): the same services, cache and limits as the panel's;
 * so is the recheck of a lead (AiLeads, part 3) and the search of the knowledge base (stage 5,
 * part 2: KnowledgeSearch, one query to the database). The turn of the test chat of the «AI»
 * section (stage 6, part 5b: TestChatRunner) runs over the same model, search, knowledge base and
 * prompts. No reply links the privacy policy (stage 10, part 21).
 */
@Module({})
export class AiTurnModule {
  static forRoot(options: AiTurnModuleOptions = {}): DynamicModule {
    return {
      module: AiTurnModule,
      // DestinationsModule: what the directions sell, for suggest_destinations (stage 6, part 5k).
      imports: [AiModule, SearchCoreModule, HotelsModule, DestinationsModule],
      providers: [
        {
          provide: MODEL_CLIENT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): ModelClient =>
            options.modelClient ??
            (config.OPENAI_API_KEY === undefined
              ? new NoKeyModelClient()
              : new OpenAiModelClient({ apiKey: config.OPENAI_API_KEY })),
        },
        ConversationOffers,
        // Whether the only child needs a bed of its own (stage 10, part 92).
        ChildBedAsks,
        // The request of the search before (stage 10, part 93).
        LastSearches,
        // The agency's excursion tours (stage 10, part 97): the tools, the context, the test chat.
        ExcursionTours,
        AiLeads,
        AiContextBuilder,
        KnowledgeSearch,
        // The search of the pages with reviews (stage 6, part 5c; part 5h): the job of the worker
        // and the tools of the turn, which wait for the hotels of a list.
        BookingLinkFinder,
        HotelLinkSearch,
        AiTools,
        AiRunLog,
        AiTurn,
        TestChatRunner,
        // The runs of the check from the panel (stage 10, part 10): the command's runAiEval.
        EvalRunRunner,
      ],
      exports: [AiTurn, AiRunLog, MODEL_CLIENT, TestChatRunner, EvalRunRunner, HotelLinkSearch],
    };
  }
}
