import {
  type BudgetCurrenciesResponse,
  type PanelDepartureDatesQuery,
  PanelDepartureDatesQuerySchema,
  type PanelDepartureDatesResponse,
  type PanelDeparturePricesQuery,
  PanelDeparturePricesQuerySchema,
  type PanelDeparturePricesResponse,
  type PanelHotelListQuery,
  PanelHotelListQuerySchema,
  type PanelHotelListResponse,
  type SearchOptionsQuery,
  SearchOptionsQuerySchema,
  type SearchOptionsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { DepartureDates } from './departure-dates.js';
import { DeparturePrices } from './departure-prices.js';
import { SearchHotelList } from './search-hotel-list.js';
import { SearchOptionsService } from './search-options.js';
import { budgetCurrenciesOf } from './search-results.js';

/** The lists of the «Поиск туров» form: whoever may search (spec, section 9). */
@Controller('search')
@Roles('manager', 'admin')
export class SearchOptionsController {
  constructor(
    private readonly options: SearchOptionsService,
    private readonly settings: SettingsService,
    private readonly hotels: SearchHotelList,
    private readonly dates: DepartureDates,
    private readonly prices: DeparturePrices,
  ) {}

  /** `?departure=…&country=…`: the lists for the city and the country chosen so far. */
  @Get('options')
  list(
    @Query(new ZodValidationPipe(SearchOptionsQuerySchema)) query: SearchOptionsQuery,
  ): Promise<SearchOptionsResponse> {
    return this.options.options(query);
  }

  /**
   * `?departure=…&country=…&resorts=…`: every hotel of the direction for the list of the form
   * (stage 10, part 50) — the agency's first, a hotel of several suppliers once.
   */
  @Get('hotel-list')
  hotelList(
    @Query(new ZodValidationPipe(PanelHotelListQuerySchema)) query: PanelHotelListQuery,
  ): Promise<PanelHotelListResponse> {
    return this.hotels.list(query);
  }

  /**
   * `?departure=…&country=…&adults=…&children=…`: the days with departures of the direction for
   * the calendar of the form (stage 10, part 74) with the seats of each for the party (part 75),
   * of every supplier that sells it — up to some 15 s the first time, then kept
   * `search.departureDatesMinutes`.
   */
  @Get('departure-dates')
  departureDates(
    @Query(new ZodValidationPipe(PanelDepartureDatesQuerySchema)) query: PanelDepartureDatesQuery,
  ): Promise<PanelDepartureDatesResponse> {
    return this.dates.of(query.departure, query.country, {
      adults: query.adults,
      children: query.children,
    });
  }

  /**
   * `?departure=…&country=…&month=YYYY-MM&adults=…&ages=5,12&nightsFrom=…&nightsTo=…`: the
   * cheapest tour of each day of the month for the conditions of the form, for the calendar (stage
   * 10, part 77), of every supplier that sells the direction — a request a month a supplier, then
   * kept `search.departurePricesMinutes` (part 80).
   */
  @Get('departure-prices')
  departurePrices(
    @Query(new ZodValidationPipe(PanelDeparturePricesQuerySchema)) query: PanelDeparturePricesQuery,
  ): Promise<PanelDeparturePricesResponse> {
    return this.prices.of(query.departure, query.country, query.month, {
      adults: query.adults,
      childrenAges: query.ages,
      nights: { from: query.nightsFrom, to: query.nightsTo },
    });
  }

  /**
   * The currencies the budget of the form is applied in now (stage 4, part 7): a budget in another
   * one would not filter, since its som rate is not set. From the settings' cache.
   */
  @Get('budget-currencies')
  async budgetCurrencies(): Promise<BudgetCurrenciesResponse> {
    return { currencies: budgetCurrenciesOf(await this.settings.get('business.kgsRates')) };
  }
}
