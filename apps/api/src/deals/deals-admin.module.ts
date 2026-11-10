import { Module } from '@nestjs/common';
import { DealCardReader } from './deal-card-reader.js';
import { DealFiltersController } from './deal-filters.controller.js';
import { DealFiltersStore } from './deal-filters-store.js';
import { DealNotesController } from './deal-notes.controller.js';
import { DealsController } from './deals.controller.js';
import { DealsReader } from './deals-reader.js';
import { DealsStore } from './deals-store.js';

/**
 * The «Сделки» section (stage 8), in the web role only: the reading and the writing of the deals,
 * the notes and the saved filters. The job `deal.sweep` lives in the worker. The database comes
 * from its global module.
 */
@Module({
  controllers: [DealsController, DealNotesController, DealFiltersController],
  providers: [DealsReader, DealCardReader, DealsStore, DealFiltersStore],
})
export class DealsAdminModule {}
