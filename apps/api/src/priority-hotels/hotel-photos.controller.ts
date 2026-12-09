import { once } from 'node:events';
import {
  type HotelPhoto,
  type HotelPhotoChange,
  HotelPhotoChangeSchema,
  type HotelPhotoCoverage,
  HotelPhotoErrorCode,
  type HotelPhotoLinksRun,
  type HotelPhotoListResponse,
  type HotelPhotoOrder,
  HotelPhotoOrderSchema,
  type HotelPhotoReading,
  type HotelPhotoReadingRun,
  type HotelRoomListResponse,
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
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Public, Roles } from '../auth/auth.decorators.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { BookingPhotoReading } from './booking-photo-reading.js';
import {
  HotelPhotoChainError,
  HotelPhotoKindError,
  HotelPhotoMissingError,
  HotelPhotoNoStorageError,
  HotelPhotoOrderError,
  HotelPhotoRoomError,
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
  if (error instanceof HotelPhotoKindError) {
    return refusal(
      'A photo of a room shows a room',
      HttpStatus.BAD_REQUEST,
      HotelPhotoErrorCode.badKind,
    );
  }
  if (error instanceof HotelPhotoRoomError) {
    return refusal('No such type of room', HttpStatus.BAD_REQUEST, HotelPhotoErrorCode.badRoom);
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
 * The photos kept of the hotels of «Отели турфирмы» (stage 10, part 61; part 69 — of Booking.com
 * too): the managers and the administrators list, caption, hide, order and delete them; how many hotels shown in 30 days have photos
 * — the administrators («Расход» of the «AI» section). No one uploads a photo (the owner,
 * 2026-12-08, part 65): there is no route that takes a file.
 */
@Controller()
export class HotelPhotosController {
  constructor(
    private readonly photos: HotelPhotosStore,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly reading: BookingPhotoReading,
    @InjectPinoLogger(HotelPhotosController.name) private readonly logger: PinoLogger,
  ) {}

  @Get('priority-hotels/:id/photos')
  async list(@Param('id', idPipe) id: string): Promise<HotelPhotoListResponse> {
    const photos = await this.photos.list(id);
    if (photos === undefined) throw toHttpError(new HotelPhotoMissingError());
    return { photos };
  }

  /**
   * Stage 10, part 72 (task 12, item 25): the types of rooms of the hotel as its page at Booking.com
   * shows them — what they hold, the area, the beds, the categories — for the card of the hotel.
   */
  @Get('priority-hotels/:id/rooms')
  async rooms(@Param('id', idPipe) id: string): Promise<HotelRoomListResponse> {
    const rooms = await this.photos.rooms(id);
    if (rooms === undefined) throw toHttpError(new HotelPhotoMissingError());
    return { rooms };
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
        ...(body.hidden === undefined ? {} : { hidden: body.hidden }),
        ...(body.roomId === undefined ? {} : { roomId: body.roomId?.toLowerCase() ?? null }),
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
   * Stage 10, part 70 (task 12, item 28): the reading of the pages of Booking.com — on or off, the
   * hotels read and due, the folder, the last nights with their numbers. Declared before `:id`.
   */
  @Get('hotel-photos/reading')
  @Roles('admin')
  readingReport(): Promise<HotelPhotoReading> {
    return this.reading.report();
  }

  /**
   * Stage 10, part 72: «Прочитать сейчас» — a reading of the pages of Booking.com put in the queue
   * at once; `already` while one waits or runs (the queue takes one at a time), `off` with the
   * reading switched off.
   */
  @Post('hotel-photos/reading/run')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async readNow(@CurrentAuth() auth: AuthContext): Promise<HotelPhotoReadingRun> {
    const run = await this.reading.run();
    this.logger.info({ actorId: auth.manager.id, status: run.status }, 'booking reading asked');
    return run;
  }

  /**
   * Stage 10, part 76 (the owner, 2026-12-08: «Сделай все сразу»): «Найти ссылки Booking» — the
   * searches of the pages at Booking.com of the hotels of the list without one put in the queue
   * (`hotels.bookingDailyLimit` at most), the reading of the pages an hour later; the numbers of the
   * hotels. Declared before `:id`.
   */
  @Post('hotel-photos/reading/links')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async findLinks(@CurrentAuth() auth: AuthContext): Promise<HotelPhotoLinksRun> {
    const run = await this.reading.findLinks();
    this.logger.info(
      { actorId: auth.manager.id, status: run.status, queued: run.queued, reading: run.reading },
      'booking link searches asked',
    );
    return run;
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
