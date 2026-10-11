import { once } from 'node:events';
import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import * as z from 'zod';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { attachments } from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { withoutCustomerData } from './data-error.js';

/**
 * Images the panel shows in place (`inline`); nothing else ever is. SVG is not among them: it is a
 * document that can carry scripts.
 */
const INLINE_IMAGES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
/** Kinds a browser plays or opens itself, served as they are but only as a download. */
const KNOWN_FILES: ReadonlySet<string> = new Set([
  'audio/ogg',
  'audio/mpeg',
  'audio/mp4',
  'audio/aac',
  'audio/amr',
  'video/mp4',
  'video/3gpp',
  'application/pdf',
]);

/**
 * How a file is served, from the type the channel named (stage 3, part 2 «Переносы»: never the
 * type of the event or of the gateway as it came): an image of the list in place, a known kind as
 * a download, anything else as bytes to download.
 */
export function servedAs(mimeType: string | null): { type: string; inline: boolean } {
  const base = mimeType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (INLINE_IMAGES.has(base)) return { type: base, inline: true };
  if (KNOWN_FILES.has(base)) return { type: base, inline: false };
  return { type: 'application/octet-stream', inline: false };
}

/** The name a download is saved under: the channel's own, without what a header cannot carry. */
export function downloadName(fileName: string | null, id: string): string {
  const cleaned = (fileName ?? '')
    .replace(/[\p{Cc}\p{Cf}"\\/]/gu, '')
    .trim()
    .slice(0, 150);
  return cleaned === '' ? `file-${id}` : cleaned;
}

/** The name as an RFC 5987 value: what encodeURIComponent leaves, but `'()*` too, escaped. */
function extValue(name: string): string {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * `GET /api/attachments/:id`: the file of a message, for every signed-in manager (the «Диалоги»
 * section shows images in place and offers the rest as downloads). Only a stored file; the type is
 * chosen from lists (servedAs), never sniffed by the browser (`nosniff`), and a page opened from a
 * file runs nothing (`sandbox`).
 */
@Controller('attachments')
export class AttachmentsController {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  @Get(':id')
  async download(
    // An id that is not a UUID is a malformed request (400), not a missing file.
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const [file] = await withoutCustomerData('read an attachment', () =>
      this.db
        .select({
          status: attachments.status,
          storageKey: attachments.storageKey,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
        })
        .from(attachments)
        .where(eq(attachments.id, id)),
    );
    if (
      file === undefined ||
      file.status !== 'stored' ||
      file.storageKey === null ||
      this.storage === null
    ) {
      throw new NotFoundException('No such file');
    }
    const stream = this.storage.read(file.storageKey);
    try {
      // A file the storage no longer has is a 404, not a response cut short.
      await once(stream, 'readable');
    } catch {
      stream.destroy();
      throw new NotFoundException('No such file');
    }
    const { type, inline } = servedAs(file.mimeType);
    const name = downloadName(file.fileName, id);
    reply
      .header('content-type', type)
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'private, no-store')
      .header(
        'content-disposition',
        inline
          ? 'inline'
          : `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${extValue(name)}`,
      );
    return new StreamableFile(stream);
  }
}
