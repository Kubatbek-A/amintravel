import {
  type ExcursionDatesInput,
  ExcursionDatesInputSchema,
  type ExcursionPosterInput,
  ExcursionPosterInputSchema,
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
  Query,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  ExcursionFileMissingError,
  ExcursionFileTooLargeError,
  ExcursionFileTypeError,
  ExcursionNoStorageError,
  ExcursionPhotosLimitError,
  ExcursionPosterMissingError,
  ExcursionPosterOverlapError,
  ExcursionPostersLimitError,
  ExcursionPostersStore,
  type ExcursionUpload,
} from './excursion-posters-store.js';
import {
  ExcursionTourContentError,
  ExcursionTourDatesError,
  ExcursionTourExistsError,
  ExcursionToursStore,
} from './excursion-tours-store.js';

/** The name of a file uploaded (`?name=`), as the browser gave it; none — none. */
const namePipe = new ZodValidationPipe(z.string().max(500).optional());

/** The body of an upload: the bytes of the file (the parser of `upload` routes); else none. */
function uploadOf(body: unknown, name: string | undefined): ExcursionUpload {
  if (!Buffer.isBuffer(body)) throw new ExcursionFileTypeError();
  return { bytes: body, name: name ?? null };
}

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
  // Stage 10, part 99: the posters and the files.
  const refusal = (message: string, status: HttpStatus, errorCode: string) =>
    new HttpException(message, status, { errorCode });
  if (error instanceof ExcursionPosterMissingError) {
    return refusal('No such poster', HttpStatus.NOT_FOUND, ExcursionTourErrorCode.posterNotFound);
  }
  if (error instanceof ExcursionPosterOverlapError) {
    return refusal(error.message, HttpStatus.CONFLICT, ExcursionTourErrorCode.posterOverlap);
  }
  if (error instanceof ExcursionPostersLimitError) {
    return refusal(
      'Too many posters',
      HttpStatus.BAD_REQUEST,
      ExcursionTourErrorCode.tooManyPosters,
    );
  }
  if (error instanceof ExcursionPhotosLimitError) {
    return refusal('Too many photos', HttpStatus.BAD_REQUEST, ExcursionTourErrorCode.tooManyPhotos);
  }
  if (error instanceof ExcursionFileTypeError) {
    return refusal(
      'Not a JPEG, PNG or WebP photo, or not a PDF',
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      ExcursionTourErrorCode.fileType,
    );
  }
  if (error instanceof ExcursionFileTooLargeError) {
    return refusal(
      'The file is too large',
      HttpStatus.PAYLOAD_TOO_LARGE,
      ExcursionTourErrorCode.fileTooLarge,
    );
  }
  if (error instanceof ExcursionFileMissingError) {
    return refusal('No such file', HttpStatus.NOT_FOUND, ExcursionTourErrorCode.fileNotFound);
  }
  if (error instanceof ExcursionNoStorageError) {
    return refusal(
      'The server keeps no files',
      HttpStatus.SERVICE_UNAVAILABLE,
      ExcursionTourErrorCode.noStorage,
    );
  }
  return error;
}

/** A tour, or 404 when there is none. */
function found(tour: ExcursionTour | undefined): ExcursionTour {
  if (tour === undefined) throw missing();
  return tour;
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
  constructor(
    private readonly store: ExcursionToursStore,
    // Stage 10, part 99: the posters, their photos and the PDF of the program.
    private readonly posters: ExcursionPostersStore,
  ) {}

  @Post(':id/posters')
  async addPoster(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ExcursionPosterInputSchema)) body: ExcursionPosterInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(await refusedAsHttp(this.posters.addPoster(auth.manager, id, body)));
  }

  @Put(':id/posters/:posterId')
  async updatePoster(
    @Param('id', idPipe) id: string,
    @Param('posterId', idPipe) posterId: string,
    @Body(new ZodValidationPipe(ExcursionPosterInputSchema)) body: ExcursionPosterInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(await refusedAsHttp(this.posters.updatePoster(auth.manager, id, posterId, body)));
  }

  @Delete(':id/posters/:posterId')
  async removePoster(
    @Param('id', idPipe) id: string,
    @Param('posterId', idPipe) posterId: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(await refusedAsHttp(this.posters.removePoster(auth.manager, id, posterId)));
  }

  /** A photo of a poster: the body is the file (image/jpeg, image/png, image/webp). */
  @Post(':id/posters/:posterId/photos')
  @RouteConfig({ upload: true })
  async addPhoto(
    @Param('id', idPipe) id: string,
    @Param('posterId', idPipe) posterId: string,
    @Query('name', namePipe) name: string | undefined,
    @Body() body: unknown,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(
      await refusedAsHttp(
        Promise.resolve().then(() =>
          this.posters.addPhoto(auth.manager, id, posterId, uploadOf(body, name)),
        ),
      ),
    );
  }

  /** The PDF of the program: the body is the file (application/pdf); replaces the one before. */
  @Put(':id/program')
  @RouteConfig({ upload: true })
  async setProgram(
    @Param('id', idPipe) id: string,
    @Query('name', namePipe) name: string | undefined,
    @Body() body: unknown,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(
      await refusedAsHttp(
        Promise.resolve().then(() =>
          this.posters.setProgram(auth.manager, id, uploadOf(body, name)),
        ),
      ),
    );
  }

  @Delete(':id/files/:fileId')
  async removeFile(
    @Param('id', idPipe) id: string,
    @Param('fileId', idPipe) fileId: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return found(await refusedAsHttp(this.posters.removeFile(auth.manager, id, fileId)));
  }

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
