import {
  type CustomerEraseRequest,
  CustomerEraseRequestSchema,
  type CustomerEraseResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { CustomerErasure } from './customer-erasure.js';

/**
 * `POST /api/customers/:id/erase` (stage 6, part 4): «Удалить данные клиента» — an administrator's
 * alone, confirmed by the word CUSTOMER_ERASE_WORD in the body; it cannot be undone. 200 with when
 * the data was erased (a repeat answers the first time), 404 for no such customer, 403 for a
 * manager (or an administrator switched off meanwhile).
 */
@Controller('customers')
@Roles('admin')
export class CustomerEraseController {
  constructor(private readonly erasure: CustomerErasure) {}

  @Post(':id/erase')
  @HttpCode(200)
  async erase(
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Body(new ZodValidationPipe(CustomerEraseRequestSchema)) _confirmed: CustomerEraseRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerEraseResponse> {
    let erased: { erasedAt: Date } | undefined;
    try {
      erased = await this.erasure.erase(auth.manager.id, id);
    } catch (error) {
      if (error instanceof ActorNotAdminError) throw new ForbiddenException(error.message);
      throw error;
    }
    if (erased === undefined) throw new NotFoundException('No such customer');
    return { erasedAt: erased.erasedAt.toISOString() };
  }
}
