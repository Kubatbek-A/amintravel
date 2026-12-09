import { Module } from '@nestjs/common';
import { HotelsModule } from '../hotels/hotels.module.js';
import { PriorityHotels } from '../priority-hotels/priority-hotels.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { DepartureDates } from './departure-dates.js';
import { DeparturePrices } from './departure-prices.js';
import { HotelDetails } from './hotel-details.js';
import { HotelFinder } from './hotel-finder.js';
import { HotelVariants } from './hotel-variants.js';
import { OfferFinalPrice } from './final-price.js';
import { OfferContents } from './offer-contents.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { OfferStudy } from './offer-study.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchOptionsService } from './search-options.js';
import { SearchStore } from './search-store.js';
import { SEARCH_DEADLINE, SearchService } from './search.service.js';

/**
 * The search of tours, the recheck of a price and the lists of the search form, without routes:
 * the web role gets them with their routes (SearchModule), the worker for the AI's tools (stage 4,
 * AiTurnModule) — one search, one cache and one limit of requests per supplier and process. The
 * descriptions of hotels (stage 5, part 6: HotelDetails) too: the card of a tour reads them in the
 * web role, `get_offer_details` in the worker. The hotels across the suppliers (stage 6, part 5c:
 * HotelsModule) come with them: the search keys its offers by the hotel they stand for. The
 * variants of a hotel (part 5e: HotelVariants) — `get_hotel_variants` in the worker; the hotel a
 * customer names (stage 9, part 1: HotelFinder) — `find_hotel_tours`. What an offer is made of
 * (stage 9, part 5: OfferContents) — the card of a tour and `get_offer_details`. The agency's list
 * of hotels (stage 10, part 1: PriorityHotels) — the AI's list of a search and `get_offer_details`.
 * The study of the hotels of a family's list (stage 9, part 6: OfferStudy) — the AI's search.
 */
@Module({
  imports: [SuppliersModule, HotelsModule],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    SearchOptionsService,
    HotelDetails,
    HotelVariants,
    HotelFinder,
    OfferContents,
    // The final price by the draft of a claim (stage 10, part 41): `get_offer_details`, the lead.
    OfferFinalPrice,
    PriorityHotels,
    OfferStudy,
    // The days with departures of the calendar of the «Поиск туров» form (stage 10, part 74).
    DepartureDates,
    // The prices of the days of the calendar (stage 10, part 77).
    DeparturePrices,
    // The setting `search.deadlineSeconds` at each search (stage 10, part 40).
    { provide: SEARCH_DEADLINE, useValue: null },
  ],
  exports: [
    SearchService,
    SearchStore,
    OfferRecheck,
    SearchOptionsService,
    HotelDetails,
    HotelVariants,
    HotelFinder,
    OfferContents,
    OfferFinalPrice,
    HotelsModule,
    PriorityHotels,
    DepartureDates,
    DeparturePrices,
  ],
})
export class SearchCoreModule {}
