import {
  type DealAssigneesResponse,
  type DealCard,
  type DealCounts,
  type DealCountsQuery,
  DealCountsQuerySchema,
  type DealCreate,
  DealCreateSchema,
  type DealLose,
  DealLoseSchema,
  type DealNoteCreate,
  DealNoteCreateSchema,
  type DealNoteView,
  type DealReopen,
  DealReopenSchema,
  type DealsQuery,
  DealsQuerySchema,
  type DealsResponse,
  type DealUpdate,
  DealUpdateSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealCardReader } from './deal-card-reader.js';
import { dealRefusal } from './deal-refusals.js';
import { DealsReader } from './deals-reader.js';
import { DealsStore } from './deals-store.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/**
 * The «Сделки» section (stage 8, parts 3 and 4; the spec of the CRM, section 7): the list, the
 * counters, the card, and what a manager changes. Every signed-in manager of either role reads and
 * changes every deal (section 10). A change answers with the card as it is after it.
 */
@Controller('deals')
@Roles('manager', 'admin')
export class DealsController {
  constructor(
    private readonly reader: DealsReader,
    private readonly cards: DealCardReader,
    private readonly store: DealsStore,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(DealsQuerySchema)) query: DealsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealsResponse> {
    return this.reader.list(query, auth.manager.id);
  }

  @Get('counts')
  counts(
    @Query(new ZodValidationPipe(DealCountsQuerySchema)) query: DealCountsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCounts> {
    return this.reader.counts(query, auth.manager.id);
  }

  /** Before `:id`: `assignees` is not an id. */
  @Get('assignees')
  assignees(): Promise<DealAssigneesResponse> {
    return this.reader.assignees();
  }

  @Get(':id')
  card(@Param('id', idPipe) id: string): Promise<DealCard> {
    return this.#cardOf(id);
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(DealCreateSchema)) body: DealCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const made =
      'conversationId' in body
        ? await this.store.create(body.conversationId, auth.manager.id)
        : await this.store.createForCustomer(body, auth.manager.id);
    if (typeof made === 'string') throw dealRefusal(made);
    return this.#cardOf(made.id);
  }

  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealUpdateSchema)) body: DealUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.update(id, auth.manager.id, body);
    if (outcome !== 'changed' && outcome !== 'unchanged') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/lose')
  @HttpCode(HttpStatus.OK)
  async lose(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealLoseSchema)) body: DealLose,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.lose(id, auth.manager.id, body);
    if (outcome !== 'lost') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  async reopen(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealReopenSchema)) body: DealReopen,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealCard> {
    const outcome = await this.store.reopen(id, auth.manager.id, body.stage);
    if (outcome !== 'reopened') throw dealRefusal(outcome);
    return this.#cardOf(id);
  }

  @Post(':id/notes')
  async addNote(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(DealNoteCreateSchema)) body: DealNoteCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealNoteView> {
    const note = await this.store.addNote(id, auth.manager, body.text);
    if (typeof note === 'string') throw dealRefusal(note);
    return note;
  }

  async #cardOf(id: string): Promise<DealCard> {
    const card = await this.cards.card(id);
    if (card === undefined) throw dealRefusal('missing');
    return card;
  }
}
