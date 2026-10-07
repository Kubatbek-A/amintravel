import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchStore } from './search-store.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours: the web role's (the «Поиск туров» section, part 5); the AI of stage 4 uses
 * the same service from the worker.
 */
@Module({
  imports: [SuppliersModule],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore],
})
export class SearchModule {}
