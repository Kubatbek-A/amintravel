import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { KnowledgeSearch } from '../knowledge/knowledge-search.js';
import { PRIVACY_PAGE_URL, privacyPageUrl } from '../privacy/privacy-link.js';
import { SearchCoreModule } from '../search/search-core.module.js';
import { AiContextBuilder } from './ai-context.js';
import { AiLeads } from './ai-leads.js';
import { AiRunLog } from './ai-run-log.js';
import { AiTools } from './ai-tools.js';
import { AiTurn } from './ai-turn.js';
import { AiModule } from './ai.module.js';
import { ConversationOffers } from './conversation-offers.js';
import { MODEL_CLIENT, type ModelClient, NoKeyModelClient } from './model-client.js';
import { OpenAiModelClient } from './openai-model-client.js';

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
 * part 2: KnowledgeSearch, one query to the database). The first reply of a conversation links the
 * privacy policy at the domain of the panel (stage 6, part 4: PRIVACY_PAGE_URL; none without
 * `DOMAIN`).
 */
@Module({})
export class AiTurnModule {
  static forRoot(options: AiTurnModuleOptions = {}): DynamicModule {
    return {
      module: AiTurnModule,
      imports: [AiModule, SearchCoreModule],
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
        {
          provide: PRIVACY_PAGE_URL,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): string | null => privacyPageUrl(config.DOMAIN),
        },
        ConversationOffers,
        AiLeads,
        AiContextBuilder,
        KnowledgeSearch,
        AiTools,
        AiRunLog,
        AiTurn,
      ],
      exports: [AiTurn, AiRunLog, MODEL_CLIENT],
    };
  }
}
