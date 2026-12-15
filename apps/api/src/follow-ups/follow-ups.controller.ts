import {
  type CustomerFollowUps,
  type FollowUpBulk,
  type FollowUpBulkResponse,
  FollowUpBulkSchema,
  type FollowUpCounts,
  type FollowUpCountsQuery,
  FollowUpCountsQuerySchema,
  type FollowUpCreate,
  FollowUpCreateSchema,
  type FollowUpDone,
  FollowUpDoneSchema,
  type FollowUpRow,
  type FollowUpsQuery,
  FollowUpsQuerySchema,
  type FollowUpsResponse,
  type FollowUpUpdate,
  FollowUpUpdateSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { idPipe } from '../deals/deals.controller.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { followUpRefusal, isRefusal } from './follow-up-refusals.js';
import { FollowUpsReader } from './follow-ups-reader.js';
import { FollowUpsStore } from './follow-ups-store.js';

/**
 * The calendar of the follow-ups (stage 10, part 107): the list under the filters, the count of the
 * menu, the block of the card of a customer, and what a manager does with them. Every signed-in
 * manager of either role; a manager changes their own customers' and nobody's, an administrator
 * everybody's (`follow-up-rights.ts`). A change answers with the follow-up as it is after it.
 */
@Controller('follow-ups')
@Roles('manager', 'admin')
export class FollowUpsController {
  constructor(
    private readonly reader: FollowUpsReader,
    private readonly store: FollowUpsStore,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(FollowUpsQuerySchema)) query: FollowUpsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpsResponse> {
    return this.reader.list(query, auth.manager);
  }

  /** Before `:id`: `counts` and `customers` are not ids. */
  @Get('counts')
  counts(
    @Query(new ZodValidationPipe(FollowUpCountsQuerySchema)) query: FollowUpCountsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpCounts> {
    return this.reader.counts(query, auth.manager);
  }

  @Get('customers/:id')
  ofCustomer(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerFollowUps> {
    return this.reader.ofCustomer(id, auth.manager);
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(FollowUpCreateSchema)) body: FollowUpCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const made = await this.store.create(body, auth.manager);
    if (isRefusal(made)) throw followUpRefusal(made);
    return this.#rowOf(made.id, auth);
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  bulk(
    @Body(new ZodValidationPipe(FollowUpBulkSchema)) body: FollowUpBulk,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpBulkResponse> {
    return this.store.bulk(body.ids, body.action, auth.manager);
  }

  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(FollowUpUpdateSchema)) body: FollowUpUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const outcome = await this.store.update(id, body, auth.manager);
    if (isRefusal(outcome)) throw followUpRefusal(outcome);
    return this.#rowOf(id, auth);
  }

  @Post(':id/done')
  @HttpCode(HttpStatus.OK)
  async done(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(FollowUpDoneSchema)) body: FollowUpDone,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FollowUpRow> {
    const outcome = await this.store.done(id, body.outcome, auth.manager);
    if (isRefusal(outcome) && outcome !== 'done') throw followUpRefusal(outcome);
    return this.#rowOf(id, auth);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    const outcome = await this.store.remove(id, auth.manager);
    if (isRefusal(outcome)) throw followUpRefusal(outcome);
  }

  async #rowOf(id: string, auth: AuthContext): Promise<FollowUpRow> {
    const row = await this.reader.one(id, auth.manager);
    if (row === undefined) throw followUpRefusal('missing');
    return row;
  }
}
