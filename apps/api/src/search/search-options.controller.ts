import {
  type BudgetCurrenciesResponse,
  type SearchOptionsQuery,
  SearchOptionsQuerySchema,
  type SearchOptionsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { SearchOptionsService } from './search-options.js';
import { budgetCurrenciesOf } from './search-results.js';

/** The lists of the «Поиск туров» form: whoever may search (spec, section 9). */
@Controller('search')
@Roles('manager', 'admin')
export class SearchOptionsController {
  constructor(
    private readonly options: SearchOptionsService,
    private readonly settings: SettingsService,
  ) {}

  /** `?departure=…&country=…`: the lists for the city and the country chosen so far. */
  @Get('options')
  list(
    @Query(new ZodValidationPipe(SearchOptionsQuerySchema)) query: SearchOptionsQuery,
  ): Promise<SearchOptionsResponse> {
    return this.options.options(query);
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
