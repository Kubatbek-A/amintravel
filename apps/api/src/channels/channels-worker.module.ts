import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { LocalFileStorage } from '../files/local-file-storage.js';
import { QueueService } from '../queue/queue.module.js';
import { SettingsService } from '../settings/settings.service.js';
import { ChannelEventProcessor } from './channel-event-processor.js';
import { CHANNEL_GATEWAYS, type ChannelGateway } from './channel-gateway.js';
import { ChannelWatch } from './channel-watch.js';
import type { InstagramClient } from './instagram/instagram-client.js';
import { InstagramGateway } from './instagram/instagram-gateway.js';
import { InstagramPoller } from './instagram/instagram-poller.js';
import { InstagramAccountStore } from './instagram/instagram-account.js';
import {
  INSTAGRAM_CLIENT,
  instagramClientProvider,
  ZERNIO_CLIENT,
  zernioClientProvider,
} from './instagram/instagram.providers.js';
import type { ZernioClient } from './instagram/zernio-client.js';
import { ZernioGateway } from './instagram/zernio-gateway.js';
import { MediaFetcher } from './media-fetcher.js';
import { MessageSender, PACE_OF_SENDING } from './message-sender.js';
import { OutgoingMessages } from './outgoing-messages.js';
import { paceOfSettings } from './send-pace.js';
import { ConversationRefresher } from './whatsapp/conversation-refresh.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import type { WahaClient } from './whatsapp/waha-client.js';
import { WahaEventReader } from './whatsapp/waha-events.js';
import { WahaGateway } from './whatsapp/waha-gateway.js';
import { WAHA_CLIENT, wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppAccounts } from './whatsapp/whatsapp-accounts.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppNewContacts } from './whatsapp/whatsapp-new-contacts.js';
import { WhatsAppProfiles } from './whatsapp/whatsapp-profiles.js';
import { WhatsAppReconciler } from './whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from './whatsapp/whatsapp-watchdog.js';

/**
 * The channels in the worker: the jobs `webhook.process`, `media.fetch`, `message.send`,
 * `whatsapp.contacts`, `channel.watchdog`, `channel.reconcile` and `conversation.refresh` (stage 3,
 * part 4c), and OutgoingMessages for the replies of the AI (stage 4). The gateways are
 * WhatsApp's through WAHA when WAHA is configured (WAHA_URL, WAHA_API_KEY) and Instagram's when it
 * is connected — through Zernio (ZERNIO_*) or else through Meta (INSTAGRAM_*, with its poll:
 * InstagramPoller) — none otherwise;
 * `gateways` replaces them (the integration tests pass their own channel). The file storage is the
 * directory of `MEDIA_DIR`, or none.
 */
@Module({})
export class ChannelsWorkerModule {
  static forRoot(gateways?: readonly ChannelGateway[]): DynamicModule {
    return {
      module: ChannelsWorkerModule,
      imports: [ConversationsModule],
      providers: [
        wahaClientProvider,
        instagramClientProvider,
        // The account Instagram goes through in Zernio: the database's (stage 10, part 29).
        InstagramAccountStore,
        zernioClientProvider,
        // The way in of Instagram's messages while Meta sends no webhook for them (stage 7).
        InstagramPoller,
        // The two numbers of WhatsApp (stage 10, part 54).
        WhatsAppAccounts,
        WhatsAppContacts,
        // «Отвечать всем» (stage 6, part 5): who a new contact is, as the reader asks it.
        WhatsAppNewContacts,
        WahaEventReader,
        {
          provide: CHANNEL_GATEWAYS,
          inject: [
            WAHA_CLIENT,
            WahaEventReader,
            WhatsAppContacts,
            QueueService,
            INSTAGRAM_CLIENT,
            ZERNIO_CLIENT,
            InstagramAccountStore,
          ],
          useFactory: (
            client: WahaClient | null,
            events: WahaEventReader,
            contacts: WhatsAppContacts,
            queue: QueueService,
            instagram: InstagramClient | null,
            zernio: ZernioClient | null,
            accounts: InstagramAccountStore,
          ): readonly ChannelGateway[] =>
            gateways ?? [
              ...(client === null ? [] : [new WahaGateway(client, events, contacts, queue)]),
              // Instagram's (stage 7, the quick test) while it is connected (INSTAGRAM_*).
              ...(instagram === null ? [] : [new InstagramGateway(instagram)]),
              // Instagram through Zernio (ZERNIO_*): then Meta's client above is null.
              ...(zernio === null ? [] : [new ZernioGateway(zernio, Date.now, fetch, accounts)]),
            ],
        },
        {
          provide: FILE_STORAGE,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): FileStorage | null =>
            config.MEDIA_DIR === undefined ? null : new LocalFileStorage(config.MEDIA_DIR),
        },
        {
          // The settings of the «WhatsApp» group, read for each message (stage 3, part 6).
          provide: PACE_OF_SENDING,
          inject: [SettingsService],
          useFactory: (settings: SettingsService) => paceOfSettings(settings),
        },
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppProfiles,
        WhatsAppContactsSync,
        ChannelWatch,
        WhatsAppWatchdog,
        WhatsAppReconciler,
        LostMessages,
        ConversationRefresher,
      ],
      exports: [
        // The AI's turn shows the customer "typing…" through them (stage 4, part 4).
        CHANNEL_GATEWAYS,
        ChannelEventProcessor,
        MediaFetcher,
        MessageSender,
        OutgoingMessages,
        WhatsAppContactsSync,
        WhatsAppWatchdog,
        WhatsAppReconciler,
        ConversationRefresher,
        FILE_STORAGE,
        // The alerts of the platform count the lost messages too (stage 6, part 2).
        LostMessages,
      ],
    };
  }
}
