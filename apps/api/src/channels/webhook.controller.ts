import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AnyOrigin, Public } from '../auth/auth.decorators.js';
import { WebhookReceiver } from './webhook-receiver.js';

/**
 * `POST /api/webhooks/:channel` — where a channel delivers its events (WhatsApp: WAHA, over the
 * internal network; Instagram: Meta, from the internet through Caddy). `GET` is the check of the
 * address a channel makes before it delivers anything (Instagram: the challenge of Meta, stage 7). No session and no origin check: the signature over the body protects it,
 * checked before the body is parsed. Every signed delivery is answered 200 with the same body,
 * stored or dropped alike — a gateway repeats anything else, and the answer tells nothing of the
 * allow-list.
 */
@Controller('webhooks')
@Public()
@AnyOrigin()
export class WebhookController {
  constructor(private readonly receiver: WebhookReceiver) {}

  /**
   * The check of the address: the challenge as plain text when the word matches, 403 otherwise, 404
   * for a channel without such a check (or not configured). The query holds the word: the request
   * logger never writes this route (isChannelWebhook), nor does anything here.
   */
  @Get(':channel')
  handshake(
    @Param('channel') channel: string,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): string {
    const query = request.query as Record<string, unknown>;
    const outcome = this.receiver.handshake(channel, (name) => {
      const value = query[name];
      const first = Array.isArray(value) ? (value as unknown[])[0] : value;
      return typeof first === 'string' ? first : undefined;
    });
    if (outcome === 'unknown-channel') throw new NotFoundException('No such channel');
    if (outcome === 'forbidden') throw new ForbiddenException('Invalid verify token');
    // Set only for the challenge: an error goes out as the JSON of every error.
    reply.type('text/plain; charset=utf-8');
    return outcome.challenge;
  }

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
