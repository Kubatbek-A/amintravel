import { Module } from '@nestjs/common';
import { PromptsStore } from './prompts-store.js';

/**
 * What the AI needs in both processes: the prompts (stage 4, part 1). The worker's turn (part 2)
 * and the «AI» section (web, part 5) read and write them through the same store.
 */
@Module({
  providers: [PromptsStore],
  exports: [PromptsStore],
})
export class AiModule {}
