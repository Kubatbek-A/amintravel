import { Module } from '@nestjs/common';
import { ModelsController } from './models.controller.js';

/** The «AI» section, for administrators: web only (stage 4; its prompts and costs come in part 5). */
@Module({
  controllers: [ModelsController],
})
export class AiAdminModule {}
