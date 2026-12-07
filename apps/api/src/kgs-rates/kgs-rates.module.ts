import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { KgsRateUpdater } from './kgs-rate-updater.js';

/**
 * The som rates of Kompas (stage 10, part 59): the worker's job `kgs.rates` and the block «Курс
 * сома» of the settings (KgsRatesAdminModule) share the updater.
 */
@Module({
  imports: [SuppliersModule],
  providers: [KgsRateUpdater],
  exports: [KgsRateUpdater],
})
export class KgsRatesModule {}
