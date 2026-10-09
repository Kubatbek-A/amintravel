import { Module } from '@nestjs/common';
import { ContactAllowList } from './contact-allow-list.js';
import { ConversationModes } from './conversation-modes.js';
import { ConversationsStore } from './conversations-store.js';
import { MessageChanges } from './message-changes.js';

/**
 * Customers, conversations and messages (spec, section 3, module `conversations`), for the web
 * role (the «Диалоги» section, part 6) and the worker (the channels' jobs, parts 2–5) alike. The
 * database and the settings come from their global modules.
 */
@Module({
  providers: [ContactAllowList, ConversationsStore, MessageChanges, ConversationModes],
  exports: [ContactAllowList, ConversationsStore, MessageChanges, ConversationModes],
})
export class ConversationsModule {}
