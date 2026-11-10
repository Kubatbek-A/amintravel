import { type CrmTagsQuery, CrmTagsQuerySchema, type CrmTagsResponse } from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomersReader } from './customers-reader.js';

/** `GET /api/crm/tags` (stage 8, part 8): the tags to suggest, by a prefix; tags and nothing else. */
@Controller('crm')
@Roles('manager', 'admin')
export class CrmTagsController {
  constructor(private readonly reader: CustomersReader) {}

  @Get('tags')
  tags(
    @Query(new ZodValidationPipe(CrmTagsQuerySchema)) query: CrmTagsQuery,
  ): Promise<CrmTagsResponse> {
    return this.reader.tags(query.prefix);
  }
}
