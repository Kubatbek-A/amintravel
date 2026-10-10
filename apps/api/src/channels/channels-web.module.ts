import { Module } from '@nestjs/common';
import type { ChannelIntake } from './channel-intake.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';
import { LidDirectory } from './whatsapp/lid-directory.js';
import { WahaIntake } from './whatsapp/waha-intake.js';
import { WhatsAppContacts } from './whatsapp/whatsapp-contacts.js';
import { WebhookController } from './webhook.controller.js';
import { CHANNEL_INTAKES, WebhookReceiver } from './webhook-receiver.js';

/**
 * The channels in the web role: their webhooks (spec, section 3, module `channels`). WhatsApp
 * comes through WAHA; a new channel adds its intake to CHANNEL_INTAKES. The database, the queue
 * and the settings come from their global modules.
 */
@Module({
  controllers: [WebhookController],
  providers: [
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
