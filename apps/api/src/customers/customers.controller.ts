import {
  type CustomerCard,
  type CustomerCreate,
  type CustomerCreateResponse,
  CustomerCreateSchema,
  CustomerErrorCode,
  type CustomerHolderChange,
  CustomerHolderChangeSchema,
  type CustomerHolderResponse,
  type CustomersQuery,
  CustomersQuerySchema,
  type CustomersResponse,
  type CustomerUpdate,
  CustomerUpdateSchema,
  type DealNoteCreate,
  DealNoteCreateSchema,
  type DealNoteView,
  type NotCustomerMark,
  NotCustomerMarkSchema,
  type UnheldCustomersResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { dealRefusal } from '../deals/deal-refusals.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomerHolders } from './customer-holders.js';
import { CustomersList } from './customers-list.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';
import { NotCustomers } from './not-customers.js';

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
    private readonly customers: CustomersList,
    private readonly holders: CustomerHolders,
    private readonly notCustomers: NotCustomers,
    @InjectPinoLogger(CustomersController.name) private readonly logger: PinoLogger,
  ) {}

  /** The «Клиенты» section (stage 10, part 46): the latest contact first, with the filters. */
  @Get()
  list(
    @Query(new ZodValidationPipe(CustomersQuerySchema)) query: CustomersQuery,
  ): Promise<CustomersResponse> {
    return this.customers.list(query);
  }

  /**
   * A customer by hand (stage 10, part 46): 201 with the new one, or 200 with the customer who has
   * this number or Instagram username already. The log names the outcome and which contacts were
   * given — never a name, a number or a username.
   */
  @Post()
  async create(
    @Body(new ZodValidationPipe(CustomerCreateSchema)) body: CustomerCreate,
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<CustomerCreateResponse> {
    const outcome = await this.store.create(body, auth.manager.id);
    this.logger.info(
      {
        customerId: outcome.id,
        managerId: auth.manager.id,
        created: outcome.created,
        matchedBy: outcome.created ? undefined : outcome.matchedBy,
        phone: body.phone !== undefined,
        instagram: body.instagram !== undefined,
        tags: body.tags?.length,
      },
      outcome.created ? 'customer added' : 'customer found instead of added',
    );
    const customer = await this.customers.one(outcome.id);
    if (customer === undefined) throw customerMissing();
    void reply.status(outcome.created ? HttpStatus.CREATED : HttpStatus.OK);
    return {
      created: outcome.created,
      matchedBy: outcome.created ? null : outcome.matchedBy,
      customer,
    };
  }

  /**
   * «Без ответственного» (stage 10, part 57; task 10, item 5): the customers nobody holds who wait
   * for a manager, oldest first, with the counts for the menu and «Сегодня».
   */
  @Get('unheld')
  unheld(): Promise<UnheldCustomersResponse> {
    return this.holders.unheld();
  }

  /**
   * «Ответственный» (stage 10, part 57; task 10, items 3 and 5): the holder of the customer — from
   * any section; «Взять себе» is the manager themselves with the holder they saw (`expected`). The
   * log names the ids and the outcome.
   */
  @Put(':id/manager')
  async changeHolder(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(CustomerHolderChangeSchema)) body: CustomerHolderChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerHolderResponse> {
    const done = await this.holders.change(id, body, auth.manager.id);
    if (done.outcome === 'missing') throw customerMissing();
    if (!('holder' in done)) {
      throw new HttpException('No such active manager', HttpStatus.UNPROCESSABLE_ENTITY, {
        errorCode: CustomerErrorCode.managerUnknown,
      });
    }
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        holderId: done.holder?.id ?? null,
        outcome: done.outcome,
      },
      'customer holder changed',
    );
    return { outcome: done.outcome, holder: done.holder };
  }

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
    if (outcome === 'phone_taken' || outcome === 'instagram_taken') {
      throw new HttpException('Another customer has this number or username', HttpStatus.CONFLICT, {
        errorCode: CustomerErrorCode.contactTaken,
      });
    }
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        outcome,
        // Which fields were given, never their values.
        fields: Object.keys(change).filter(
          (key) => change[key as keyof CustomerUpdate] !== undefined,
        ),
        tags: change.tags?.length,
        phones: change.phones?.length,
        aiOff: change.aiOff,
        archived: change.archived,
      },
      'customer changed',
    );
    return this.#read(id);
  }

  /**
   * «Не клиент» (stage 10, part 106): the kind and a manager's words; the open deal closes, a
   * booking or money refuses the mark (409). Answers with the card. The log names the ids, the kind,
   * whether words were given and the outcome — never the words.
   */
  @Put(':id/not-customer')
  async markNotCustomer(
    @Param('id', customerIdPipe) id: string,
    @Body(new ZodValidationPipe(NotCustomerMarkSchema)) body: NotCustomerMark,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.notCustomers.mark(id, body, auth.manager.id);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    if (outcome === 'booked') {
      throw new HttpException('The contact has a booking or money', HttpStatus.CONFLICT, {
        errorCode: CustomerErrorCode.notCustomerBooked,
      });
    }
    this.logger.info(
      {
        customerId: id,
        managerId: auth.manager.id,
        kind: body.kind,
        note: body.note !== undefined,
        outcome,
      },
      'customer marked not a customer',
    );
    return this.#read(id);
  }

  /** «Это клиент» (stage 10, part 106): the mark goes; the deals it closed stay closed. */
  @Delete(':id/not-customer')
  async unmarkNotCustomer(
    @Param('id', customerIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerCard> {
    const outcome = await this.notCustomers.unmark(id, auth.manager.id);
    if (outcome === 'missing') throw customerMissing();
    if (outcome === 'customer_erased') throw dealRefusal('customer_erased');
    this.logger.info(
      { customerId: id, managerId: auth.manager.id, outcome },
      'customer is a customer again',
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
