import { Module } from '@nestjs/common';
import { OfferClientText } from '../ai/offer-client-text.js';
import { FavouritesController } from '../favourites/favourites.controller.js';
import { FavouritesStore } from '../favourites/favourites-store.js';
import { SearchCoreModule } from './search-core.module.js';
import { SearchHotelList } from './search-hotel-list.js';
import { SearchPanel } from './search-panel.js';
import { SearchProgress } from './search-progress.js';
import { SearchOptionsController } from './search-options.controller.js';
import { SearchController } from './search.controller.js';

/**
 * The routes of the search of tours, the recheck of a price and the lists of the search form: the
 * web role's (the «Поиск туров» section). The services are SearchCoreModule's; the worker imports
 * that one alone (the AI's tools, stage 4).
 */
@Module({
  imports: [SearchCoreModule],
  // «Избранное» (stage 10, part 63): the saved tours and searches of a manager.
  controllers: [SearchController, SearchOptionsController, FavouritesController],
  // The «Поиск туров» page (stage 10, part 45): its offers, and who has answered while it runs;
  // the list of hotels of its form (part 50).
  providers: [
    SearchPanel,
    SearchHotelList,
    // The text of variants for the customer (stage 10, part 58).
    OfferClientText,
    FavouritesStore,
    { provide: SearchProgress, useFactory: () => new SearchProgress() },
  ],
  exports: [SearchCoreModule],
})
export class SearchModule {}
