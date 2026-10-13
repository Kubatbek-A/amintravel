import {
  type AiFailuresQuery,
  AiFailuresQuerySchema,
  type AiFailuresResponse,
  type DeadLetterJobsQuery,
  type DeliveryFailuresQuery,
  DeliveryFailuresQuerySchema,
  type DeliveryFailuresResponse,
  DeadLetterJobsQuerySchema,
  type DeadLetterJobsResponse,
  type DeleteDeadLetterJobResponse,
  type ErrorLogSummary,
  type RedriveResponse,
  type SupplierErrorsQuery,
  SupplierErrorsQuerySchema,
  type SupplierErrorsResponse,
} from '@amin/contracts';
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SupplierErrorStore } from '../suppliers/supplier-error-store.js';
import { AiFailures } from './ai-failures.js';
import { DeliveryFailures } from './delivery-failures.js';

/** An id that is not a UUID is a malformed request (400), not a missing job. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * The «Ошибки» section (spec, section 9, `GET /errors`): administrators only. Failed requests to
 * suppliers, the jobs of the dead-letter queue, with their redrive and deletion, the failures of
 * message delivery (stage 3, part 6) and of the AI — its failed passes and the errors of its
 * tools (stage 4, part 5).
 */
@Controller('errors')
@Roles('admin')
export class ErrorLogController {
  constructor(
    private readonly supplierErrors: SupplierErrorStore,
    private readonly deadLetter: DeadLetterJobs,
    private readonly deliveries: DeliveryFailures,
    private readonly aiFailures: AiFailures,
  ) {}

  /** What the tabs count: each supplier's failures of the last day, the waiting jobs by queue. */
  @Get('summary')
  async summary(): Promise<ErrorLogSummary> {
    const [suppliers, sources] = await Promise.all([
      this.supplierErrors.summary(),
      this.deadLetter.sources(),
    ]);
    return {
      suppliers,
      jobs: { total: sources.reduce((sum, source) => sum + source.count, 0), sources },
    };
  }

  @Get('suppliers')
  suppliers(
    @Query(new ZodValidationPipe(SupplierErrorsQuerySchema)) query: SupplierErrorsQuery,
  ): Promise<SupplierErrorsResponse> {
    return this.supplierErrors.page(query);
  }

  @Get('jobs')
  jobs(
    @Query(new ZodValidationPipe(DeadLetterJobsQuerySchema)) query: DeadLetterJobsQuery,
  ): Promise<DeadLetterJobsResponse> {
    return this.deadLetter.page(query);
  }

  /** The outgoing messages that did not go out, newest first. */
  @Get('deliveries')
  deliveryFailures(
    @Query(new ZodValidationPipe(DeliveryFailuresQuerySchema)) query: DeliveryFailuresQuery,
  ): Promise<DeliveryFailuresResponse> {
    return this.deliveries.page(query);
  }

  /** The failed passes of the AI's turns and the errors of its tools, newest first. */
  @Get('ai')
  ai(
    @Query(new ZodValidationPipe(AiFailuresQuerySchema)) query: AiFailuresQuery,
  ): Promise<AiFailuresResponse> {
    return this.aiFailures.page(query);
  }

  /** Sends the job back to its queue; repeating it is harmless (`gone`). */
  @Post('jobs/:id/redrive')
  @HttpCode(HttpStatus.OK)
  async redrive(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<RedriveResponse> {
    return { outcome: await this.deadLetter.redrive(id, auth.manager.id) };
  }

  /** Deletes the job for good; repeating it is harmless (`deleted: false`). */
  @Delete('jobs/:id')
  async remove(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DeleteDeadLetterJobResponse> {
    return { deleted: await this.deadLetter.remove(id, auth.manager.id) };
  }
}
