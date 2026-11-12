import {
  type CustomerMergeCandidates,
  type CustomerMergeCandidatesQuery,
  CustomerMergeCandidatesQuerySchema,
  CustomerMergeErrorCode,
  type CustomerMergePreview,
  type CustomerMergePreviewQuery,
  CustomerMergePreviewQuerySchema,
  type CustomerMergeRefusal,
  type CustomerMergeRequest,
  CustomerMergeRequestSchema,
  type CustomerMergeResponse,
  CustomerErrorCode,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomerMerge } from './customer-merge.js';
import { CustomerMergeReader } from './customer-merge-reader.js';

const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

function customerMissing(): HttpException {
  return new HttpException('No such customer', HttpStatus.NOT_FOUND, {
    errorCode: CustomerErrorCode.notFound,
  });
}

function refused(refusal: CustomerMergeRefusal): HttpException {
  return new HttpException(
    'These customers cannot be merged',
    refusal === 'same' ? HttpStatus.BAD_REQUEST : HttpStatus.CONFLICT,
    { errorCode: CustomerMergeErrorCode[refusal] },
  );
}

/**
 * The merge of two customers (stage 8, part 9; the spec of the CRM, section 11.3): an administrator's
 * alone, the search and the preview too (the owner's decision of 2026-11-10). `:id` stays, `otherId`
 * goes; the word of the body confirms it. 200 on a repeat.
 */
@Controller('customers')
@Roles('admin')
export class CustomerMergeController {
  constructor(
    private readonly merges: CustomerMerge,
    private readonly reader: CustomerMergeReader,
  ) {}

  @Get(':id/merge-candidates')
  async candidates(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(CustomerMergeCandidatesQuerySchema))
    query: CustomerMergeCandidatesQuery,
  ): Promise<CustomerMergeCandidates> {
    return this.reader.candidates(id, query.q);
  }

  @Get(':id/merge-preview')
  async preview(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(CustomerMergePreviewQuerySchema)) query: CustomerMergePreviewQuery,
  ): Promise<CustomerMergePreview> {
    const preview = await this.reader.preview(id, query.otherId);
    if (preview === undefined) throw customerMissing();
    return preview;
  }

  @Post(':id/merge')
  @HttpCode(HttpStatus.OK)
  async merge(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(CustomerMergeRequestSchema)) body: CustomerMergeRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerMergeResponse> {
    const outcome = await this.merges.merge(id, body.otherId, auth.manager.id);
    if (outcome.kind === 'missing') throw customerMissing();
    if (outcome.kind === 'refused') throw refused(outcome.refusal);
    return { customerId: outcome.customerId, alreadyMerged: outcome.kind === 'already' };
  }
}
