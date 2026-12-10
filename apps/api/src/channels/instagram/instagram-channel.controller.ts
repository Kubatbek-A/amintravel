import {
  ChannelsErrorCode,
  type InstagramChannel,
  type InstagramChannelChange,
  InstagramChannelChangeSchema,
  type InstagramConnect,
  type InstagramReturnRequest,
  InstagramReturnRequestSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthContext } from '../../auth/auth-context.js';
import { CurrentAuth, Roles } from '../../auth/auth.decorators.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../../managers/manager-accounts.service.js';
import {
  ConnectMarkError,
  ConnectRefusedError,
  InstagramAlreadyConnectedError,
  InstagramChannelAdmin,
  InstagramNoAccountError,
  InstagramNotConfiguredError,
  InstagramUnavailableError,
} from './instagram-channel-admin.js';

/** The refusals of the section in the API's error shape, with codes the panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  const conflict = (code: string) =>
    new HttpException((error as Error).message, HttpStatus.CONFLICT, { errorCode: code });
  if (error instanceof InstagramNotConfiguredError)
    return conflict(ChannelsErrorCode.notConfigured);
  if (error instanceof InstagramNoAccountError) return conflict(ChannelsErrorCode.noAccount);
  if (error instanceof InstagramAlreadyConnectedError) {
    return conflict(ChannelsErrorCode.alreadyConnected);
  }
  if (error instanceof ConnectMarkError) return conflict(ChannelsErrorCode.connectExpired);
  if (error instanceof ConnectRefusedError) return conflict(ChannelsErrorCode.connectRefused);
  if (error instanceof InstagramUnavailableError) {
    // A 4xx, so its code reaches the panel; the message names Zernio's operation and status only.
    return new HttpException(error.message, HttpStatus.FAILED_DEPENDENCY, {
      errorCode: ChannelsErrorCode.unavailable,
    });
  }
  return error;
}

/** The site the request came from, as SameOriginGuard compares it (proxy headers included). */
function originOf(request: FastifyRequest): string {
  return `${request.protocol}://${request.host}`;
}

/** «Каналы» → Instagram (stage 10, part 29): administrators only, as WhatsApp's routes. */
@Controller('channels/instagram')
@Roles('admin')
export class InstagramChannelController {
  constructor(private readonly instagram: InstagramChannelAdmin) {}

  @Get()
  state(): Promise<InstagramChannel> {
    return this.instagram.state();
  }

  /** The address of Zernio's page of consent to go to: `authUrl`; null — connected at once. */
  @Post('connect')
  @HttpCode(HttpStatus.OK)
  connect(
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
  ): Promise<InstagramConnect> {
    return this.#run(() => this.instagram.connect(auth.manager, originOf(request), false));
  }

  /** The same for the connected account, to connect it again (`reconnectAccountId`). */
  @Post('reconnect')
  @HttpCode(HttpStatus.OK)
  reconnect(
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
  ): Promise<InstagramConnect> {
    return this.#run(() => this.instagram.connect(auth.manager, originOf(request), true));
  }

  /** Back from Zernio's page: the mark and what Zernio added to the address of the return. */
  @Post('return')
  @HttpCode(HttpStatus.OK)
  finish(
    @Body(new ZodValidationPipe(InstagramReturnRequestSchema)) body: InstagramReturnRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.finish(auth.manager, body));
  }

  @Post('disconnect')
  @HttpCode(HttpStatus.OK)
  disconnect(@CurrentAuth() auth: AuthContext): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.disconnect(auth.manager));
  }

  /** «AI отвечает в Instagram» (stage 10, part 85). */
  @Patch()
  change(
    @Body(new ZodValidationPipe(InstagramChannelChangeSchema)) change: InstagramChannelChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.change(auth.manager, change));
  }

  async #run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
