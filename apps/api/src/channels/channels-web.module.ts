import { Module } from '@nestjs/common';
import { AlertsController } from './alerts.controller.js';
import { ChannelAlerts } from './channel-alerts.js';
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section and the alerts of the watchdog (`/api/alerts`). WhatsApp comes through WAHA; a new channel adds its intake to CHANNEL_INTAKES.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController, ChannelsController, AlertsController],
  providers: [
    ChannelAlerts,
    wahaClientProvider,
    WhatsAppSessionAdmin,
    WhatsAppContacts,
    LidDirectory,
    WahaIntake,
    DroppedChannelEvents,
    {
      provide: CHANNEL_INTAKES,
      inject: [WahaIntake],
      useFactory: (whatsapp: WahaIntake): ChannelIntake[] => [whatsapp],
    },
    WebhookReceiver,
  ],
})
export class ChannelsWebModule {}
