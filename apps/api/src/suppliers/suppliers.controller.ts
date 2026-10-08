import {
  type SupplierListResponse,
  SuppliersErrorCode,
  type SyncSupplierResponse,
  type UpdateSupplierRequest,
  UpdateSupplierRequestSchema,
  type UpdateSupplierResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import {
  SupplierNotConfiguredError,
  SupplierNotFoundError,
  SuppliersAdmin,
} from './suppliers-admin.service.js';

/** An id that is not a UUID is a malformed request (400), not a missing supplier. */
const SupplierIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** The service's refusals as API errors with a code the admin panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof SupplierNotFoundError) {
    return new HttpException(error.message, HttpStatus.NOT_FOUND, {
      errorCode: SuppliersErrorCode.notFound,
    });
  }
  if (error instanceof SupplierNotConfiguredError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: SuppliersErrorCode.notConfigured,
    });
  }
  // The same answer the role guard gives: the admin panel then asks who is signed in.
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Поставщики» section: administrators only (spec, section 9). */
@Controller('suppliers')
@Roles('admin')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersAdmin) {}

  @Get()
  list(): Promise<SupplierListResponse> {
    return this.suppliers.list();
  }

  /** Switches the supplier on or off, sets or clears its commission. */
  @Patch(':id')
  async update(
    @Param('id', new ZodValidationPipe(SupplierIdSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateSupplierRequestSchema)) body: UpdateSupplierRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<UpdateSupplierResponse> {
    try {
      return { supplier: await this.suppliers.update(auth.manager, id, body) };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Asks for a sync of the supplier's catalog («Обновить каталог»). */
  @Post(':id/sync')
  @HttpCode(HttpStatus.OK)
  async sync(
    @Param('id', new ZodValidationPipe(SupplierIdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SyncSupplierResponse> {
    try {
      return await this.suppliers.requestSync(auth.manager, id);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
