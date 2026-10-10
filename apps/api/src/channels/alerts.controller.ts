import type { AlertsResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import { ChannelAlerts } from './channel-alerts.js';

/**
 * `GET /api/alerts`: the alerts of the channels for every signed-in manager (spec, section 8: when
 * WhatsApp does not work, everyone answering customers must know to answer from the phone).
 */
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: ChannelAlerts) {}

  @Get()
  list(): Promise<AlertsResponse> {
    return this.alerts.list();
  }
}
