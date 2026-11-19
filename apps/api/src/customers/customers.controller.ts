import {
  type CustomerCard,
  CustomerErrorCode,
  type CustomerUpdate,
  CustomerUpdateSchema,
  type DealNoteCreate,
  DealNoteCreateSchema,
  type DealNoteView,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';

/** An id that is not a UUID is a malformed request (400). */
const customerIdPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

function customerMissing(): HttpException {
  return new HttpException('No such customer', HttpStatus.NOT_FOUND, {
    errorCode: CustomerErrorCode.notFound,
  });
}

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, section 7): both roles read and
 * change every customer (section 10). A change answers with the card as it is after it. The log
 * names the ids, how many tags and whether the source was given — never a tag, a note or a word.
 */
@Controller('customers')
@Roles('manager', 'admin')
export class CustomersController {
  constructor(
    private readonly reader: CustomersReader,
    private readonly store: CustomersStore,
    @InjectPinoLogger(CustomersController.name) private readonly logger: PinoLogger,
  ) {}

  @Get(':id')
  async card(@Param('id', customerIdPipe) id: string): Promise<CustomerCard> {
    return this.#read(id);
  }

  @Patch(':id')
  async update(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(CustomerUpdateSchema)) change: CustomerUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.store.update(id, change, auth.manager.id);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        outcome,
        tags: change.tags?.length,
        source: change.source !== undefined,
        sourceNote: change.sourceNote !== undefined,
        aiOff: change.aiOff,
      },
      'customer changed',
    );
    return this.#read(id);
  }

  @Post(':id/notes')
  async addNote(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(DealNoteCreateSchema)) body: DealNoteCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealNoteView> {
    const note = await this.store.addNote(id, auth.manager, body.text);
    if (note === 'missing') throw customerMissing();
    if (note === 'customer_erased') throw dealRefusal('customer_erased');
    return note;
  }

  async #read(id: string): Promise<CustomerCard> {
    const card = await this.reader.card(id);
    if (card === undefined) throw customerMissing();
    return card;
  }
}
