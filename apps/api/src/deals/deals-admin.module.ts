import { Module } from '@nestjs/common';
import { DealCardReader } from './deal-card-reader.js';
import { DealFiltersController } from './deal-filters.controller.js';
import { DealFiltersStore } from './deal-filters-store.js';
import { DealsController } from './deals.controller.js';
import { DealsReader } from './deals-reader.js';

/**
 * The «Сделки» section (stage 8), in the web role only: the reading of the deals and the saved
 * filters. The job `deal.sweep` lives in the worker. The database comes from its global module.
 */
@Module({
  controllers: [DealsController, DealFiltersController],
  providers: [DealsReader, DealCardReader, DealFiltersStore],
})
export class DealsAdminModule {}
