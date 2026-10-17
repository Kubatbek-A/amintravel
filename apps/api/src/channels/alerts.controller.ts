import type { AlertsResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { ChannelAlerts } from './channel-alerts.js';

/**
 * `GET /api/alerts`: the alerts of the channels for every signed-in manager (spec, section 8: when
 * WhatsApp does not work, everyone answering customers must know to answer from the phone); and,
 * for an administrator only, the open alerts of the platform (`system`, stage 6, part 2: what
 * system.watch found — a manager's answer has no such field).
 */
@Controller('alerts')
export class AlertsController {
  constructor(
    private readonly alerts: ChannelAlerts,
    private readonly system: SystemAlertsStore,
  ) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext): Promise<AlertsResponse> {
    const channels = await this.alerts.list();
    if (auth.manager.role !== 'admin') return channels;
    return { ...channels, system: await this.system.list() };
  }
}
