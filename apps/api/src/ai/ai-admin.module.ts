import { Module } from '@nestjs/common';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';

/**
 * The «AI» section, for administrators: web only. Part 1 has the models; the prompts (from
 * AiModule) and the costs get their routes in part 5.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController],
})
export class AiAdminModule {}
