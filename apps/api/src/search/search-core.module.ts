import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchOptionsService } from './search-options.js';
import { SearchStore } from './search-store.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours, the recheck of a price and the lists of the search form, without routes:
 * the web role gets them with their routes (SearchModule), the worker for the AI's tools (stage 4,
 * AiTurnModule) — one search, one cache and one limit of requests per supplier and process.
 */
@Module({
  imports: [SuppliersModule],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    SearchOptionsService,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore, OfferRecheck, SearchOptionsService],
})
export class SearchCoreModule {}
