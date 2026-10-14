import { Module } from '@nestjs/common';
import { KnowledgeSearch } from './knowledge-search.js';
import { KnowledgeStore } from './knowledge-store.js';
import { KnowledgeController } from './knowledge.controller.js';

/**
 * The knowledge base of the «AI» section (stage 5, part 2), in the web role only: the articles and
 * their versions for administrators, and what the AI would find. The worker searches through
 * AiTurnModule. The database comes from its global module.
 */
@Module({
  controllers: [KnowledgeController],
  providers: [KnowledgeStore, KnowledgeSearch],
})
export class KnowledgeAdminModule {}
