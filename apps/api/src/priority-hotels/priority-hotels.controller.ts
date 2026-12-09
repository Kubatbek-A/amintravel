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
import { BookingReadingStates } from './booking-reading-states.js';
import { HotelPhotosStore } from './hotel-photos-store.js';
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
 * The agency's list of hotels of the «AI» section (stage 10, part 1): administrators change it, as
 * the knowledge base; the managers read it too (stage 10, part 61: they upload the photos of its
 * hotels). Deleting removes the row and the files of its photos; switching off is an edit
 * (`active: false`).
 */
@Controller('priority-hotels')
export class PriorityHotelsController {
  constructor(
    private readonly store: PriorityHotelsStore,
    private readonly photos: HotelPhotosStore,
    private readonly reading: BookingReadingStates,
  ) {}

  /**
   * A page of the list, each hotel with the state of its reading of Booking.com (stage 10, part 82:
   * BookingReadingStates — one pass for the whole list, kept a minute), filtered by it when asked.
   */
  @Get()
  async list(
    @Query(new ZodValidationPipe(PriorityHotelListQuerySchema)) query: PriorityHotelListQuery,
  ): Promise<PriorityHotelListResponse> {
    const states = await this.reading.of();
    const only =
      query.reading === undefined
        ? undefined
        : [...states].filter(([, one]) => one.state === query.reading).map(([id]) => id);
    const page = await this.store.list(query, only);
    return {
      ...page,
      hotels: page.hotels.map((hotel) => ({ ...hotel, reading: states.get(hotel.id) ?? null })),
    };
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<PriorityHotel> {
    const hotel = await this.store.get(id);
    if (hotel === undefined) throw missing();
    return hotel;
  }

  @Post()
  @Roles('admin')
  create(
    @Body(new ZodValidationPipe(PriorityHotelInputSchema)) body: PriorityHotelInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PriorityHotel> {
    return refusedAsHttp(this.store.create(auth.manager, body));
  }

  @Put(':id')
  @Roles('admin')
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
  @Roles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    const files = await this.photos.keysOf(id);
    if (!(await refusedAsHttp(this.store.remove(auth.manager, id)))) throw missing();
    await this.photos.removeFiles(files);
  }
}
