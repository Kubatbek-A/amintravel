import {
  type PriorityHotel,
  PriorityHotelErrorCode,
  type PriorityHotelInput,
  PriorityHotelInputSchema,
  type PriorityHotelListQuery,
  PriorityHotelListQuerySchema,
  type PriorityHotelListResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import {
  PriorityHotelContentError,
  PriorityHotelExistsError,
  PriorityHotelsStore,
} from './priority-hotels-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing row. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () =>
  new HttpException('No such agency hotel', HttpStatus.NOT_FOUND, {
    errorCode: PriorityHotelErrorCode.notFound,
  });

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof PriorityHotelContentError) {
    return new BadRequestException('A name and a country are needed');
  }
  if (error instanceof PriorityHotelExistsError) {
    return new HttpException('The country has a hotel of this name', HttpStatus.CONFLICT, {
      errorCode: PriorityHotelErrorCode.exists,
    });
  }
  return error;
}

async function refusedAsHttp<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw toHttpError(error);
  }
}

/**
 * The agency's list of hotels of the «AI» section (stage 10, part 1): administrators only, as the
 * knowledge base. Deleting removes the row; switching off is an edit (`active: false`).
 */
@Controller('priority-hotels')
@Roles('admin')
export class PriorityHotelsController {
  constructor(private readonly store: PriorityHotelsStore) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(PriorityHotelListQuerySchema)) query: PriorityHotelListQuery,
  ): Promise<PriorityHotelListResponse> {
    return this.store.list(query);
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<PriorityHotel> {
    const hotel = await this.store.get(id);
    if (hotel === undefined) throw missing();
    return hotel;
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(PriorityHotelInputSchema)) body: PriorityHotelInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PriorityHotel> {
    return refusedAsHttp(this.store.create(auth.manager, body));
  }

  @Put(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(PriorityHotelInputSchema)) body: PriorityHotelInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PriorityHotel> {
    const hotel = await refusedAsHttp(this.store.update(auth.manager, id, body));
    if (hotel === undefined) throw missing();
    return hotel;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await refusedAsHttp(this.store.remove(auth.manager, id)))) throw missing();
  }
}
