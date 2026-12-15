import {
  type AnalyticsItemsQuery,
  AnalyticsItemsQuerySchema,
  type AnalyticsItemsResponse,
  type AnalyticsOverview,
  type AnalyticsQuery,
  AnalyticsQuerySchema,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AnalyticsReader } from './analytics-reader.js';

/**
 * «Аналитика» (stage 10, part 105): the administrators only, like the costs of the AI — the numbers
 * of the customers and of the managers' work. A manager is refused (403), and the panel hides the
 * section from them.
 */
@Controller('analytics')
@Roles('admin')
export class AnalyticsController {
  constructor(private readonly reader: AnalyticsReader) {}

  @Get()
  overview(
    @Query(new ZodValidationPipe(AnalyticsQuerySchema)) query: AnalyticsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<AnalyticsOverview> {
    return this.reader.overview(query, auth.manager.id);
  }

  @Get('items')
  items(
    @Query(new ZodValidationPipe(AnalyticsItemsQuerySchema)) query: AnalyticsItemsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<AnalyticsItemsResponse> {
    return this.reader.items(query, auth.manager.id);
  }
}
