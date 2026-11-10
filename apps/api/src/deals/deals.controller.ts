import {
  type DealCard,
  type DealCounts,
  type DealCountsQuery,
  DealCountsQuerySchema,
  DealErrorCode,
  type DealsQuery,
  DealsQuerySchema,
  type DealsResponse,
} from '@amin/contracts';
import { Controller, Get, HttpException, HttpStatus, Param, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealCardReader } from './deal-card-reader.js';
import { DealsReader } from './deals-reader.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/**
 * The reading of the «Сделки» section (stage 8, part 3; the spec of the CRM, section 7): the list,
 * the counters, the card. Every signed-in manager of either role reads every deal (section 10).
 */
@Controller('deals')
@Roles('manager', 'admin')
export class DealsController {
  constructor(
    private readonly reader: DealsReader,
    private readonly cards: DealCardReader,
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

  @Get(':id')
  async card(@Param('id', idPipe) id: string): Promise<DealCard> {
    const card = await this.cards.card(id);
    if (card === undefined) {
      throw new HttpException('No such deal', HttpStatus.NOT_FOUND, {
        errorCode: DealErrorCode.notFound,
      });
    }
    return card;
  }
}
