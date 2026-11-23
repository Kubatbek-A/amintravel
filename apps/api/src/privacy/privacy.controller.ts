import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { SettingsService } from '../settings/settings.service.js';
import { PRIVACY_CSP, renderPrivacyPage } from './privacy-page.js';

/**
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy (the AI links it no more: stage
 * 10, part 21).
 * Public, outside the prefix `/api` (create-http-app.ts), before the pages of the admin panel. The
 * settings are read through their cache (30 s): a change of the details shows within a minute.
 */
@Controller('privacy')
@Public()
export class PrivacyController {
  constructor(@Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>) {}

  @Get()
  async page(@Res({ passthrough: true }) reply: FastifyReply): Promise<string> {
    const [operator, attachmentDays] = await Promise.all([
      this.settings.get('storage.privacyOperator'),
      this.settings.get('storage.attachmentDays'),
    ]);
    reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('content-security-policy', PRIVACY_CSP)
      .header('cache-control', 'no-cache');
    return renderPrivacyPage({ operator, attachmentDays });
  }
}
