import {
  type LeadCreate,
  type LeadCreated,
  LeadCreateSchema,
  type LeadDetails,
  LeadErrorCode,
  type LeadsQuery,
  LeadsQuerySchema,
  type LeadsResponse,
  type LeadUpdate,
  LeadUpdateSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { LeadsStore } from './leads-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing lead. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () => new NotFoundException('No such lead');

const managerUnknown = () =>
  new HttpException('No such active manager', HttpStatus.BAD_REQUEST, {
    errorCode: LeadErrorCode.managerUnknown,
  });

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): every signed-in manager, of either role, sees and changes every lead (the owner's
 * answer 4). A lead by hand (`POST /leads`, stage 10, part 46) from the card of a customer or of a
 * deal; the log names the ids and which fields were given, never a value.
 */
@Controller('leads')
@Roles('manager', 'admin')
export class LeadsController {
  constructor(
    private readonly store: LeadsStore,
    @InjectPinoLogger(LeadsController.name) private readonly logger: PinoLogger,
  ) {}

  @Post()
  async create(
    @Body(new ZodValidationPipe(LeadCreateSchema)) body: LeadCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<LeadCreated> {
    const outcome = await this.store.create(body, auth.manager.id);
    if (outcome === 'owner_missing') {
      throw new HttpException('No such deal or customer', HttpStatus.NOT_FOUND, {
        errorCode: LeadErrorCode.ownerNotFound,
      });
    }
    if (outcome === 'manager_unknown') throw managerUnknown();
    if (outcome === 'customer_erased' || outcome === 'closed' || outcome === 'not_customer') {
      throw dealRefusal(outcome);
    }
    this.logger.info(
      {
        leadId: outcome.id,
        dealId: outcome.dealId,
        managerId: auth.manager.id,
        fields: Object.keys(body).filter((key) => body[key as keyof LeadCreate] !== undefined),
      },
      'lead added by hand',
    );
    return outcome;
  }

  @Get()
  list(
    @Query(new ZodValidationPipe(LeadsQuerySchema)) query: LeadsQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<LeadsResponse> {
    return this.store.list(query.status, query.before, query.q, query.holder, auth.manager.id);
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
    if (outcome === 'manager_unknown') throw managerUnknown();
    if (outcome === 'currency_fixed') {
      throw new HttpException(
        'The currency of a lead with an offer is its own',
        HttpStatus.BAD_REQUEST,
        { errorCode: LeadErrorCode.currencyFixed },
      );
    }
    if (outcome === 'lost_reason_required' || outcome === 'customer_erased') {
      throw dealRefusal(outcome);
    }
    const lead = await this.store.get(id);
    if (lead === undefined) throw missing();
    return lead;
  }
}
