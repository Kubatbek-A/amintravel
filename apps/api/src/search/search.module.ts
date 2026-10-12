import { Module } from '@nestjs/common';
import { SearchCoreModule } from './search-core.module.js';
import { SearchOptionsController } from './search-options.controller.js';
import { SearchController } from './search.controller.js';

/**
 * The routes of the search of tours, the recheck of a price and the lists of the search form: the
 * web role's (the «Поиск туров» section). The services are SearchCoreModule's; the worker imports
 * that one alone (the AI's tools, stage 4).
 */
@Module({
  imports: [SearchCoreModule],
  controllers: [SearchController, SearchOptionsController],
  exports: [SearchCoreModule],
})
export class SearchModule {}
