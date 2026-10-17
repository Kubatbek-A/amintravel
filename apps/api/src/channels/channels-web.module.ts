import { Module } from '@nestjs/common';
import { AlertsController } from './alerts.controller.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { ChannelAlerts } from './channel-alerts.js';
import type { ChannelIntake } from './channel-intake.js';
import { ChannelsController } from './channels.controller.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { EventShapes } from './whatsapp/event-shapes.js';
import { EventShapesController } from './whatsapp/event-shapes.controller.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { wahaClientProvider } from './whatsapp/waha.providers.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WhatsAppSessionAdmin } from './whatsapp/whatsapp-session-admin.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`), the
 * «Каналы» section (with the count of lost messages, LostMessages; part 4c) and the alerts of the
 * watchdog (`/api/alerts`). WhatsApp comes through WAHA; a
 * new channel adds its intake to CHANNEL_INTAKES. The capture of the shapes of WAHA's webhooks
 * (EventShapes) serves the check on the live number: off unless switched on from the server.
 * The database, the queue and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController, ChannelsController, AlertsController, EventShapesController],
  providers: [
    ChannelAlerts,
    // The open alerts of the platform for an administrator (stage 6, part 2).
    SystemAlertsStore,
    wahaClientProvider,
    WhatsAppSessionAdmin,
    WhatsAppContacts,
    LidDirectory,
    LostMessages,
    WahaIntake,
    DroppedChannelEvents,
    EventShapes,
    {
      provide: CHANNEL_INTAKES,
      inject: [WahaIntake],
      useFactory: (whatsapp: WahaIntake): ChannelIntake[] => [whatsapp],
    },
    WebhookReceiver,
  ],
})
export class ChannelsWebModule {}
