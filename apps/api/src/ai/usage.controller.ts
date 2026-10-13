import {
  type AiToday,
  type UsageQuery,
  UsageQuerySchema,
  type UsageResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AiUsage } from './ai-usage.js';

/**
 * What the AI costs (spec, section 9: `GET /usage`; stage 4, part 5): administrators only, like the
 * models and the prompts — the costs by day and model, and today against the daily limit.
 */
@Controller('usage')
@Roles('admin')
export class UsageController {
  constructor(private readonly usage: AiUsage) {}

  @Get()
  byDay(@Query(new ZodValidationPipe(UsageQuerySchema)) query: UsageQuery): Promise<UsageResponse> {
    return this.usage.byDay(query);
  }

  @Get('today')
  today(): Promise<AiToday> {
    return this.usage.today();
  }
}
