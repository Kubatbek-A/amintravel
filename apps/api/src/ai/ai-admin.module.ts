import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1, administrators)
 * and the traces of the turns (part 5, every manager: each controller says who); the prompts (from
 * AiModule) and the costs get their routes in part 5 as well.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController, AiTraceController],
  providers: [AiTraces],
})
export class AiAdminModule {}
