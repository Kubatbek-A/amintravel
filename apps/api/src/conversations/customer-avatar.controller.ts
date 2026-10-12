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
import { customers } from '../db/schema.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { withoutCustomerData } from './data-error.js';

/**
 * `GET /api/customers/:id/avatar`: the WhatsApp profile picture of a customer as our storage keeps
 * it (stage 3, live fixes: the panel never loads it from WhatsApp), for every signed-in manager. A
 * JPEG only (WhatsAppProfiles keeps nothing else), never sniffed, running nothing. The address the
 * panel gets carries the time of the picture (`?v=`), so a browser may keep it for a day.
 */
@Controller('customers')
export class CustomerAvatarController {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
  ) {}

  @Get(':id/avatar')
  async avatar(
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const [customer] = await withoutCustomerData('read a profile picture', () =>
      this.db
        .select({ avatarKey: customers.avatarKey })
        .from(customers)
        .where(eq(customers.id, id)),
    );
    if (customer === undefined || customer.avatarKey === null || this.storage === null) {
      throw new NotFoundException('No such picture');
    }
    const stream = this.storage.read(customer.avatarKey);
    try {
      // A file the storage no longer has is a 404, not a response cut short.
      await once(stream, 'readable');
    } catch {
      stream.destroy();
      throw new NotFoundException('No such picture');
    }
    reply
      .header('content-type', 'image/jpeg')
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "default-src 'none'; sandbox")
      .header('cache-control', 'private, max-age=86400');
    return new StreamableFile(stream);
  }
}
