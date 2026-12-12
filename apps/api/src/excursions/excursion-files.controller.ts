import { once } from 'node:events';
import { Controller, Get, NotFoundException, Param, Res, StreamableFile } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import * as z from 'zod';
import { Public } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ExcursionPostersStore } from './excursion-posters-store.js';

/**
 * `GET /api/excursion-files/:id` (stage 10, part 99): a photo of a poster or the PDF of a program of
 * an excursion tour, without a session — WhatsApp's gateway fetches the files the bot sends at this
 * address (`https://<DOMAIN>/api/excursion-files/…`), as the photos of the hotels
 * (`/api/hotel-photos/…`); the panel shows them by it too. A file of a tour is the agency's offer,
 * no one's data; its id is a random UUID. Served as the kind it was read as at the upload, never
 * sniffed (`nosniff`), running nothing (`sandbox`); a PDF downloaded with its name (a browser
 * shows no PDF under `sandbox`).
 */
@Controller('excursion-files')
export class ExcursionFilesController {
  constructor(private readonly store: ExcursionPostersStore) {}

  @Get(':id')
  @Public()
  async file(
    // An id that is not a UUID is a malformed request (400), not a missing row.
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const file = await this.store.served(id);
    if (file === undefined) throw new NotFoundException('No such file');
    const stream = this.store.read(file.storageKey);
    try {
      await once(stream, 'readable');
    } catch {
      stream.destroy();
      throw new NotFoundException('No such file');
    }
    const name = encodeURIComponent(file.fileName);
    reply
      .header('content-type', file.mimeType)
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'public, max-age=86400')
      .header(
        'content-disposition',
        file.mimeType === 'application/pdf'
          ? `attachment; filename="program.pdf"; filename*=UTF-8''${name}`
          : 'inline',
      );
    return new StreamableFile(stream);
  }
}
