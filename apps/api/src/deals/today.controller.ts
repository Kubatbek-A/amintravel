import { type TodayQuery, TodayQuerySchema, type TodayResponse } from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { TodayReader } from './today-reader.js';

/** The queue «Сегодня» (the spec of the CRM, section 6): every signed-in manager of either role. */
@Controller('today')
@Roles('manager', 'admin')
export class TodayController {
  constructor(private readonly reader: TodayReader) {}

  @Get()
  today(
    @Query(new ZodValidationPipe(TodayQuerySchema)) query: TodayQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<TodayResponse> {
    return this.reader.today(query, auth.manager.id);
  }
}
