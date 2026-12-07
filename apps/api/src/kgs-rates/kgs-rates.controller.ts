import type { KgsRatesRefreshResponse, KgsRatesResponse } from '@amin/contracts';
import { Controller, Get, HttpCode, HttpStatus, Module, Post } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { KgsRateUpdater } from './kgs-rate-updater.js';
import { KgsRatesModule } from './kgs-rates.module.js';

/** The block «Курс сома» of the settings (stage 10, part 59): administrators only. */
@Controller('kgs-rates')
@Roles('admin')
export class KgsRatesController {
  constructor(private readonly updater: KgsRateUpdater) {}

  @Get()
  status(): Promise<KgsRatesResponse> {
    return this.updater.status();
  }

  /** «Обновить сейчас»: reads Kompas at once, whatever the day; the rates by hand stay. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(): Promise<KgsRatesRefreshResponse> {
    const outcome = await this.updater.refresh();
    return { outcome, status: await this.updater.status() };
  }
}

/** The web's part: the controller over the updater. */
@Module({ imports: [KgsRatesModule], controllers: [KgsRatesController] })
export class KgsRatesAdminModule {}
