import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { AnyOrigin, Public } from '../auth/auth.decorators.js';
import { WebhookReceiver } from './webhook-receiver.js';

/**
 * `POST /api/webhooks/:channel` — where a channel delivers its events (WhatsApp: WAHA, over the
 * internal network). No session and no origin check: the signature over the body protects it,
 * checked before the body is parsed. Every signed delivery is answered 200 with the same body,
 * stored or dropped alike — a gateway repeats anything else, and the answer tells nothing of the
 * allow-list.
 */
@Controller('webhooks')
@Public()
@AnyOrigin()
export class WebhookController {
  constructor(private readonly receiver: WebhookReceiver) {}

  @Post(':channel')
  @HttpCode(HttpStatus.OK)
  @RouteConfig({ rawBody: true })
  async receive(
    @Param('channel') channel: string,
    @Req() request: FastifyRequest,
  ): Promise<{ ok: true }> {
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const outcome = await this.receiver.receive(channel, {
      body,
      header: (name) => {
        const value = request.headers[name];
        return Array.isArray(value) ? value[0] : value;
      },
    });
    if (outcome === 'unknown-channel') throw new NotFoundException('No such channel');
    if (outcome === 'unauthorized') throw new UnauthorizedException('Invalid signature');
    return { ok: true };
  }
}
