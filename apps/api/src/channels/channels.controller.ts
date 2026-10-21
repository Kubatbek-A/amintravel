import {
  ChannelsErrorCode,
  type WhatsAppChannel,
  type WhatsAppEraseRequest,
  WhatsAppEraseRequestSchema,
  type WhatsAppLosses,
  type WhatsAppQr,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import {
  NoQrError,
  type SessionAction,
  WhatsAppNotConfiguredError,
  WhatsAppSessionAdmin,
  WhatsAppUnavailableError,
} from './whatsapp/whatsapp-session-admin.js';

/** The refusals of the section in the API's error shape, with codes the panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof WhatsAppNotConfiguredError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ChannelsErrorCode.notConfigured,
    });
  }
  if (error instanceof NoQrError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ChannelsErrorCode.noQr,
    });
  }
  if (error instanceof WhatsAppUnavailableError) {
    // A 4xx, so its code reaches the panel (a 5xx is answered as an internal error); the message
    // names WAHA's operation and status, never an address or the account.
    return new HttpException(error.message, HttpStatus.FAILED_DEPENDENCY, {
      errorCode: ChannelsErrorCode.unavailable,
    });
  }
  return error;
}

/** The «Каналы» section: administrators only. */
@Controller('channels/whatsapp')
@Roles('admin')
export class ChannelsController {
  constructor(
    private readonly whatsapp: WhatsAppSessionAdmin,
    private readonly lost: LostMessages,
  ) {}

  @Get()
  state(): Promise<WhatsAppChannel> {
    return this.whatsapp.state();
  }

  /** The messages of the listed chats lost within the last day (stage 3, part 4c): a count. */
  @Get('losses')
  async losses(): Promise<WhatsAppLosses> {
    return { lostMessages: await this.lost.countListed() };
  }

  @Get('qr')
  async qr(): Promise<WhatsAppQr> {
    try {
      return await this.whatsapp.qr();
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  start(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'start');
  }

  @Post('restart')
  @HttpCode(HttpStatus.OK)
  restart(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'restart');
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'logout');
  }

  /**
   * «Отвязать и стереть данные WAHA» (stage 6, part 5): confirmed by the word WHATSAPP_ERASE_WORD in
   * the body — WAHA's copy of the number's data on the server cannot be brought back.
   */
  @Post('erase')
  @HttpCode(HttpStatus.OK)
  erase(
    @Body(new ZodValidationPipe(WhatsAppEraseRequestSchema)) _confirmed: WhatsAppEraseRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'erase');
  }

  async #act(auth: AuthContext, action: SessionAction): Promise<WhatsAppChannel> {
    try {
      return await this.whatsapp.act(auth.manager, action);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
