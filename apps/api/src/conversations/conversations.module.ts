import { Module } from '@nestjs/common';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { ContactPolicy } from './contact-policy.js';
import { ConversationModes } from './conversation-modes.js';
import { ConversationsStore } from './conversations-store.js';
import { MessageChanges } from './message-changes.js';

/**
 * Customers, conversations and messages (spec, section 3, module `conversations`), for the web
 * role (the «Диалоги» section, part 6) and the worker (the channels' jobs, parts 2–5) alike. The
 * database, the settings and the queue come from their global modules. A customer's message sets
 * when the AI's turn is due (AiTurnSchedule, stage 4 part 4).
 */
@Module({
  providers: [ContactPolicy, AiTurnSchedule, ConversationsStore, MessageChanges, ConversationModes],
  exports: [ContactPolicy, AiTurnSchedule, ConversationsStore, MessageChanges, ConversationModes],
})
export class ConversationsModule {}
