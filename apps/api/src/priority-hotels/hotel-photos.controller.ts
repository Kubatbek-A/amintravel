import { once } from 'node:events';
import {
  type HotelPhoto,
  type HotelPhotoChange,
  HotelPhotoChangeSchema,
  type HotelPhotoCoverage,
  HotelPhotoErrorCode,
  type HotelPhotoListResponse,
  type HotelPhotoOrder,
  HotelPhotoOrderSchema,
  type HotelPhotoUpload,
  HotelPhotoUploadSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Public, Roles } from '../auth/auth.decorators.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  HotelPhotoChainError,
  HotelPhotoFileError,
  HotelPhotoMissingError,
  HotelPhotoNoStorageError,
  HotelPhotoOrderError,
  HotelPhotosFullError,
  HotelPhotosStore,
} from './hotel-photos-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing row. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  const refusal = (message: string, status: HttpStatus, errorCode: string) =>
    new HttpException(message, status, { errorCode });
  if (error instanceof HotelPhotoMissingError) {
    return refusal('No such photo', HttpStatus.NOT_FOUND, HotelPhotoErrorCode.notFound);
  }
  if (error instanceof HotelPhotosFullError) {
    return refusal('The hotel has its photos', HttpStatus.CONFLICT, HotelPhotoErrorCode.tooMany);
  }
  if (error instanceof HotelPhotoFileError) {
    return refusal(
      'Not a JPEG within the limits',
      HttpStatus.BAD_REQUEST,
      HotelPhotoErrorCode.badFile,
    );
  }
  if (error instanceof HotelPhotoChainError) {
    return refusal('A chain has no photos', HttpStatus.CONFLICT, HotelPhotoErrorCode.chain);
  }
  if (error instanceof HotelPhotoNoStorageError) {
    return refusal(
      'The server keeps no files',
      HttpStatus.SERVICE_UNAVAILABLE,
      HotelPhotoErrorCode.noStorage,
    );
  }
  if (error instanceof HotelPhotoOrderError) {
    return refusal('Every photo once', HttpStatus.BAD_REQUEST, HotelPhotoErrorCode.badOrder);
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
 * The agency's own photos of the hotels of «Отели турфирмы» (stage 10, part 61; task 12, item 3):
 * the managers and the administrators list, upload, caption, order and delete them; how many hotels
 * shown in 30 days have photos — the administrators («Расход» of the «AI» section, item 5).
 */
@Controller()
export class HotelPhotosController {
  constructor(
    private readonly photos: HotelPhotosStore,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  @Get('priority-hotels/:id/photos')
  async list(@Param('id', idPipe) id: string): Promise<HotelPhotoListResponse> {
    const photos = await this.photos.list(id);
    if (photos === undefined) throw toHttpError(new HotelPhotoMissingError());
    return { photos };
  }

  @Post('priority-hotels/:id/photos')
  add(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(HotelPhotoUploadSchema)) body: HotelPhotoUpload,
    @CurrentAuth() auth: AuthContext,
  ): Promise<HotelPhoto> {
    return refusedAsHttp(
      this.photos.add(auth.manager, id, {
        kind: body.kind,
        caption: body.caption ?? null,
        bytes: Buffer.from(body.data, 'base64'),
      }),
    );
  }

  @Put('priority-hotels/:id/photos/order')
  async order(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(HotelPhotoOrderSchema)) body: HotelPhotoOrder,
    @CurrentAuth() auth: AuthContext,
  ): Promise<HotelPhotoListResponse> {
    return { photos: await refusedAsHttp(this.photos.order(auth.manager, id, body.ids)) };
  }

  @Put('priority-hotels/:id/photos/:photoId')
  change(
    @Param('id', idPipe) id: string,
    @Param('photoId', idPipe) photoId: string,
    @Body(new ZodValidationPipe(HotelPhotoChangeSchema)) body: HotelPhotoChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<HotelPhoto> {
    return refusedAsHttp(
      this.photos.change(auth.manager, id, photoId, {
        kind: body.kind,
        caption: body.caption ?? null,
      }),
    );
  }

  @Delete('priority-hotels/:id/photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', idPipe) id: string,
    @Param('photoId', idPipe) photoId: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    return refusedAsHttp(this.photos.remove(auth.manager, id, photoId));
  }

  /** Task 12, item 5: one figure of «Расход». */
  @Get('hotel-photos/coverage')
  @Roles('admin')
  coverage(): Promise<HotelPhotoCoverage> {
    return this.photos.coverage();
  }

  /**
   * `GET /api/hotel-photos/:id`: the JPEG of a photo, without a session — WhatsApp's gateway and
   * Instagram fetch the photos the bot sends at this address (`https://<DOMAIN>/api/hotel-photos/…`).
   * A photo of a hotel is no one's data; its id is a random UUID. Only a JPEG is ever served, never
   * sniffed (`nosniff`), runs nothing (`sandbox`).
   */
  @Get('hotel-photos/:id')
  @Public()
  async file(
    @Param('id', idPipe) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const key = await this.photos.fileOf(id);
    if (key === undefined || this.storage === null) throw new NotFoundException('No such photo');
    const stream = this.storage.read(key);
    try {
      await once(stream, 'readable');
    } catch {
      stream.destroy();
      throw new NotFoundException('No such photo');
    }
    reply
      .header('content-type', 'image/jpeg')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'public, max-age=86400')
      .header('content-disposition', 'inline');
    return new StreamableFile(stream);
  }
}
