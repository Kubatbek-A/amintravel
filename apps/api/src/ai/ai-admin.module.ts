import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptsController } from './prompts.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1) and the prompts
 * (part 5, from AiModule's store) for administrators; the traces of the turns (part 5) for every
 * manager: each controller says who. The costs get their routes in part 5 as well.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController, AiTraceController, PromptsController],
  providers: [AiTraces, PromptsAdmin],
})
export class AiAdminModule {}
