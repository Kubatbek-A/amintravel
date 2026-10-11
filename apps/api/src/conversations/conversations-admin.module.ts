import { Module } from '@nestjs/common';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, a manager's reply put in the queue of message.send (OutgoingMessages), the
 * manager's actions (ConversationModes). The database, the queue and the settings come from their
 * global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [ConversationsController],
  providers: [ConversationsReader, OutgoingMessages],
})
export class ConversationsAdminModule {}
