import {
  type ExcursionDatesInput,
  ExcursionDatesInputSchema,
  type ExcursionTour,
  ExcursionTourErrorCode,
  type ExcursionTourInput,
  ExcursionTourInputSchema,
  type ExcursionToursResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  ExcursionTourContentError,
  ExcursionTourDatesError,
  ExcursionTourExistsError,
  ExcursionToursStore,
} from './excursion-tours-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing row. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () =>
  new HttpException('No such excursion tour', HttpStatus.NOT_FOUND, {
    errorCode: ExcursionTourErrorCode.notFound,
  });

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ExcursionTourContentError) {
    return new BadRequestException('A name, a country, a route and a city are needed');
  }
  if (error instanceof ExcursionTourExistsError) {
    return new HttpException('The country has a tour of this name', HttpStatus.CONFLICT, {
      errorCode: ExcursionTourErrorCode.exists,
    });
  }
  if (error instanceof ExcursionTourDatesError) {
    return new HttpException('Too many dates', HttpStatus.BAD_REQUEST, {
      errorCode: ExcursionTourErrorCode.tooManyDates,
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
 * The agency's excursion tours of the «AI» section (stage 10, part 97): the managers keep them (the
 * owner: the section the managers run), so any signed-in manager reads and writes — no
 * `@Roles('admin')`. Deleting removes the tour with its dates; switching off is an edit.
 */
@Controller('excursion-tours')
export class ExcursionToursController {
  constructor(private readonly store: ExcursionToursStore) {}

  @Get()
  list(): Promise<ExcursionToursResponse> {
    return this.store.list();
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<ExcursionTour> {
    const tour = await this.store.get(id);
    if (tour === undefined) throw missing();
    return tour;
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(ExcursionTourInputSchema)) body: ExcursionTourInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return refusedAsHttp(this.store.create(auth.manager, body));
  }

  @Put(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ExcursionTourInputSchema)) body: ExcursionTourInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await refusedAsHttp(this.store.update(auth.manager, id, body));
    if (tour === undefined) throw missing();
    return tour;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await this.store.remove(auth.manager, id))) throw missing();
  }

  @Put(':id/dates')
  async setDates(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ExcursionDatesInputSchema)) body: ExcursionDatesInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await refusedAsHttp(this.store.setDates(auth.manager, id, body));
    if (tour === undefined) throw missing();
    return tour;
  }

  @Delete(':id/dates/:day')
  async removeDate(
    @Param('id', idPipe) id: string,
    // A day of a date of the tour: not a date — a malformed request (400).
    @Param('day', new ZodValidationPipe(z.iso.date())) day: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await this.store.removeDate(auth.manager, id, day);
    if (tour === undefined) throw missing();
    return tour;
  }
}
