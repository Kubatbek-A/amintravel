import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchOptionsController } from './search-options.controller.js';
import { SearchOptionsService } from './search-options.js';
import { SearchStore } from './search-store.js';
import { SearchController } from './search.controller.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours, the recheck of a price and the lists of the search form, with their routes:
 * the web role's (the «Поиск туров» section); the AI of stage 4 uses the same services from the
 * worker.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [SearchController, SearchOptionsController],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    SearchOptionsService,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore, OfferRecheck],
})
export class SearchModule {}
