import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiUsage } from './ai-usage.js';
import { AiModule } from './ai.module.js';
import { ConversationOffers } from './conversation-offers.js';
import { EvalRunsController } from './eval/eval-runs.controller.js';
import { EvalRuns } from './eval/eval-runs.js';
import { ModelsController } from './models.controller.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptsController } from './prompts.controller.js';
import { ShownOffersController } from './shown-offers.controller.js';
import { TestChatController } from './test-chat/test-chat.controller.js';
import { TestChatTurns } from './test-chat/test-chat-turns.js';
import { UsageController } from './usage.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1), the prompts
 * (part 5, from AiModule's store), the costs (part 5) and the test chat (stage 6, part 5b: the
 * turn itself runs in the worker) for administrators; the traces of the turns (part 5) and the
 * offers the AI showed a conversation (part 7) for every manager: each controller says who. The
 * runs of the check (stage 10, part 10: the run itself in the worker) for administrators.
 */
@Module({
  imports: [AiModule],
  controllers: [
    ModelsController,
    AiTraceController,
    PromptsController,
    UsageController,
    ShownOffersController,
    TestChatController,
    EvalRunsController,
  ],
  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers, TestChatTurns, EvalRuns],
})
export class AiAdminModule {}
