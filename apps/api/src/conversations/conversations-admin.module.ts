import { Module } from '@nestjs/common';
import { MessageEdits } from '../channels/message-edits.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { wahaClientProvider } from '../channels/whatsapp/waha.providers.js';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { AttachmentsController } from './attachments.controller.js';
import { ConversationRefreshes } from './conversation-refreshes.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';
import { CustomerAvatarController } from './customer-avatar.controller.js';
import { CustomerEraseController } from './customer-erase.controller.js';
import { CustomerErasure } from './customer-erasure.js';
import { CustomerNameController } from './customer-name.controller.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, the files of the messages (the storage of `MEDIA_DIR`), a manager's reply put
 * in the queue of message.send (OutgoingMessages), the manager's actions (ConversationModes), a
 * manager's edit of their own message, sent to WAHA at once (MessageEdits), the customers' WhatsApp
 * profile pictures as our storage keeps them (CustomerAvatarController), the name a manager gives a
 * customer (CustomerNameController, stage 5, part 6c), «Обновить» — a job of `conversation.refresh`
 * for the worker, and how it went (ConversationRefreshes), and «Удалить данные клиента» — an
 * administrator's erasure of a customer's data, the files of the storage removed after it
 * (CustomerErasure, stage 6, part 4). The database, the queue and the settings come from their
 * global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [
    ConversationsController,
    AttachmentsController,
    CustomerAvatarController,
    CustomerNameController,
    CustomerEraseController,
  ],
  providers: [
    ConversationsReader,
    OutgoingMessages,
    fileStorageProvider,
    wahaClientProvider,
    MessageEdits,
    ConversationRefreshes,
    CustomerErasure,
  ],
})
export class ConversationsAdminModule {}
