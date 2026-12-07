import {
  type CrmCounts,
  type CrmCountsQuery,
  CrmCountsQuerySchema,
  type CrmRowsQuery,
  CrmRowsQuerySchema,
  type CrmRowsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CrmReader } from './crm-reader.js';

/**
 * The CRM on one page (stage 10, part 62; task 11): the customers of a tab with their current
 * affair, and the counts of every tab in one request. Every signed-in manager of either role.
 */
@Controller('crm')
@Roles('manager', 'admin')
export class CrmController {
  constructor(private readonly reader: CrmReader) {}

  @Get('rows')
  rows(
    @Query(new ZodValidationPipe(CrmRowsQuerySchema)) query: CrmRowsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CrmRowsResponse> {
    return this.reader.rows(query, auth.manager.id);
  }

  @Get('counts')
  counts(
    @Query(new ZodValidationPipe(CrmCountsQuerySchema)) query: CrmCountsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CrmCounts> {
    return this.reader.counts(query, auth.manager.id);
  }
}
