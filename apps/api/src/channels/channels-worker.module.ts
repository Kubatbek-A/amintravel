import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { LocalFileStorage } from '../files/local-file-storage.js';
import { ChannelEventProcessor } from './channel-event-processor.js';
import { CHANNEL_GATEWAYS, type ChannelGateway } from './channel-gateway.js';
import { MediaFetcher } from './media-fetcher.js';
import { MessageSender, PACE_OF_SENDING } from './message-sender.js';
import { OutgoingMessages } from './outgoing-messages.js';
import { SEND_PACE } from './send-pace.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch` and `message.send`, and
 * OutgoingMessages for the replies of the AI (stage 4). `gateways` — the channels' gateways: none
 * yet; WhatsApp's (WAHA) comes in part 3, and the integration tests pass their own channel. The
 * file storage is the directory of `MEDIA_DIR`, or none.
 */
@Module({})
export class ChannelsWorkerModule {
  static forRoot(gateways: readonly ChannelGateway[] = []): DynamicModule {
    return {
      module: ChannelsWorkerModule,
      imports: [ConversationsModule],
      providers: [
        { provide: CHANNEL_GATEWAYS, useValue: gateways },
        {
          provide: FILE_STORAGE,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): FileStorage | null =>
            config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
        },
        { provide: PACE_OF_SENDING, useValue: SEND_PACE },
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
      ],
      exports: [ChannelEventProcessor, MediaFetcher, MessageSender, OutgoingMessages],
    };
  }
}
