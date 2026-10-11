import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { AnyOrigin, Public } from '../../auth/auth.decorators.js';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SHAPE_COMMAND_MAX_AGE_MS, ShapeCommandSchema } from './event-shapes-command.js';
import { EventShapes, type ShapeReport } from './event-shapes.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

/** The addresses of the machine itself: the command line runs inside the web container. */
const LOOPBACK: ReadonlySet<string> = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * `POST /api/webhooks/whatsapp/shapes` — the commands of the capture of shapes (EventShapes): `on`
 * with its minutes, `off`, `show`; the answer is the report. Only from the machine itself
 * (`node dist/waha-shapes.js` in the web container; any other address — 404: WAHA and Caddy come
 * from others), signed with the webhook key as WAHA signs a webhook (401 otherwise), and made within
 * the last minute (401 otherwise). From the internet the route does not exist (Caddy closes
 * `/api/webhooks/…`), and its requests are not logged (isChannelWebhook).
 */
@Controller('webhooks/whatsapp/shapes')
@Public()
@AnyOrigin()
export class EventShapesController {
  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly shapes: EventShapes,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @RouteConfig({ rawBody: true })
  command(@Req() request: FastifyRequest): ShapeReport {
    if (!LOOPBACK.has(request.socket.remoteAddress ?? '')) {
      throw new NotFoundException('Not found');
    }
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const header = (name: string) => {
      const value = request.headers[name];
      return Array.isArray(value) ? value[0] : value;
    };
    const key = this.config.WAHA_WEBHOOK_HMAC_KEY;
    if (
      key === undefined ||
      !hasValidWahaSignature(
        body,
        header(WAHA_HMAC_HEADER),
        header(WAHA_HMAC_ALGORITHM_HEADER),
        key,
      )
    ) {
      throw new UnauthorizedException('Invalid signature');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      throw new BadRequestException('Not a command');
    }
    const command = ShapeCommandSchema.safeParse(parsed);
    if (!command.success) throw new BadRequestException('Not a command');
    if (Math.abs(Date.now() - command.data.at) > SHAPE_COMMAND_MAX_AGE_MS) {
      throw new UnauthorizedException('A stale command');
    }
    if (command.data.command === 'on') this.shapes.start(command.data.minutes);
    if (command.data.command === 'off') this.shapes.stop();
    return this.shapes.report();
  }
}
