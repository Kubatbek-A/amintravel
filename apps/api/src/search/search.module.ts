import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchStore } from './search-store.js';
import { SearchController } from './search.controller.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours and the recheck of a price, with their routes: the web role's (the «Поиск
 * туров» section, part 5); the AI of stage 4 uses the same services from the worker.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [SearchController],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore, OfferRecheck],
})
export class SearchModule {}
