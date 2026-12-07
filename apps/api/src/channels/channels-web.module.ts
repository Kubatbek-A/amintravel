import { Module } from '@nestjs/common';
import { type AppConfig, instagramConfigOf, zernioConfigOf } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AlertsController } from './alerts.controller.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { ChannelAlerts } from './channel-alerts.js';
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { InstagramIntake } from './instagram/instagram-intake.js';
import { InstagramAccountStore } from './instagram/instagram-account.js';
import { InstagramChannelAdmin } from './instagram/instagram-channel-admin.js';
import { InstagramChannelController } from './instagram/instagram-channel.controller.js';
import { instagramClientProvider, zernioClientProvider } from './instagram/instagram.providers.js';
import { ZernioIntake } from './instagram/zernio-intake.js';
import { EventShapes } from './whatsapp/event-shapes.js';
import { EventShapesController } from './whatsapp/event-shapes.controller.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppAccounts } from './whatsapp/whatsapp-accounts.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section (with the count of lost messages, LostMessages; part 4c) and the alerts of the
 * watchdog (`/api/alerts`). WhatsApp comes through WAHA; a
 * new channel adds its intake to CHANNEL_INTAKES — Instagram's (stage 7, the quick test) only while
 * it is connected — through Zernio (ZERNIO_*) or else through Meta (INSTAGRAM_*): otherwise its
 * webhook answers 404, as any unknown channel's. The capture of the shapes of WAHA's webhooks
 * (EventShapes) serves the check on the live number: off unless switched on from the server.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [
    WebhookController,
    ChannelsController,
    InstagramChannelController,
    AlertsController,
    EventShapesController,
  ],
  providers: [
    ChannelAlerts,
    // The open alerts of the platform for an administrator (stage 6, part 2).
    SystemAlertsStore,
    wahaClientProvider,
    WhatsAppSessionAdmin,
    // The two numbers of WhatsApp (stage 10, part 54).
    WhatsAppAccounts,
    WhatsAppContacts,
    LidDirectory,
    LostMessages,
    WahaIntake,
    instagramClientProvider,
    InstagramIntake,
    // The account Instagram goes through in Zernio and its client (stage 10, part 29): the intake
    // takes in that account's events only.
    InstagramAccountStore,
    zernioClientProvider,
    // «Каналы» → Instagram (stage 10, part 29).
    InstagramChannelAdmin,
    ZernioIntake,
    DroppedChannelEvents,
    EventShapes,
    {
      provide: CHANNEL_INTAKES,
      inject: [WahaIntake, InstagramIntake, ZernioIntake, APP_CONFIG],
      useFactory: (
        whatsapp: WahaIntake,
        instagram: InstagramIntake,
        zernio: ZernioIntake,
        config: AppConfig,
      ): ChannelIntake[] => {
        if (zernioConfigOf(config) !== undefined) return [whatsapp, zernio];
        return instagramConfigOf(config) === undefined ? [whatsapp] : [whatsapp, instagram];
      },
    },
    WebhookReceiver,
  ],
})
export class ChannelsWebModule {}
