import {
  type LeadDetails,
  type LeadsQuery,
  LeadsQuerySchema,
  type LeadsResponse,
  type LeadUpdate,
  LeadUpdateSchema,
} from '@amin/contracts';
import { Body, Controller, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { LeadsStore } from './leads-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing lead. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () => new NotFoundException('No such lead');

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): every signed-in manager, of either role, sees and changes every lead (the owner's
 * answer 4). The section's page and the manual lead (`POST /leads`) come in part 5 and later.
 */
@Controller('leads')
@Roles('manager', 'admin')
export class LeadsController {
  constructor(private readonly store: LeadsStore) {}

  @Get()
  list(@Query(new ZodValidationPipe(LeadsQuerySchema)) query: LeadsQuery): Promise<LeadsResponse> {
    return this.store.list(query.status, query.before, query.q);
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<LeadDetails> {
    const lead = await this.store.get(id);
    if (lead === undefined) throw missing();
    return lead;
  }

  /** A manager's change: answers with the card as it is after it. */
  @Patch(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(LeadUpdateSchema)) body: LeadUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<LeadDetails> {
    const outcome = await this.store.update(id, auth.manager.id, body);
    if (outcome === 'missing') throw missing();
    if (outcome === 'lost_reason_required' || outcome === 'customer_erased') {
      throw dealRefusal(outcome);
    }
    const lead = await this.store.get(id);
    if (lead === undefined) throw missing();
    return lead;
  }
}
