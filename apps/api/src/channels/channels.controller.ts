import {
  ChannelsErrorCode,
  type WhatsAppAccountChange,
  WhatsAppAccountChangeSchema,
  type WhatsAppAccountId,
  WhatsAppAccountIdSchema,
  type WhatsAppChannel,
  type WhatsAppChannels,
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
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { LostMessages } from './whatsapp/lost-messages.js';
import {
  NoQrError,
  NumberClosedError,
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
  if (error instanceof NumberClosedError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ChannelsErrorCode.numberClosed,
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

/** The number of the agency in the address (stage 10, part 54): 1 or 2, anything else is none. */
function accountOf(param: string): WhatsAppAccountId {
  const parsed = WhatsAppAccountIdSchema.safeParse(Number(param));
  if (!parsed.success) throw new NotFoundException('No such number of WhatsApp');
  return parsed.data;
}

/**
 * The «Каналы» section: administrators only. The addresses without a number are the first
 * number's, as before stage 10, part 54; `accounts/:account/…` — either number.
 */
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

  /** Both numbers (stage 10, part 54). */
  @Get('accounts')
  accounts(): Promise<WhatsAppChannels> {
    return this.whatsapp.list();
  }

  @Get('accounts/:account/qr')
  async accountQr(@Param('account') account: string): Promise<WhatsAppQr> {
    try {
      return await this.whatsapp.qr(accountOf(account));
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** A new name of the number, or «AI отвечает на этом номере». */
  @Patch('accounts/:account')
  async change(
    @Param('account') account: string,
    @Body(new ZodValidationPipe(WhatsAppAccountChangeSchema)) change: WhatsAppAccountChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    try {
      return await this.whatsapp.change(auth.manager, accountOf(account), change);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  @Post('accounts/:account/start')
  @HttpCode(HttpStatus.OK)
  accountStart(
    @Param('account') account: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'start', accountOf(account));
  }

  @Post('accounts/:account/restart')
  @HttpCode(HttpStatus.OK)
  accountRestart(
    @Param('account') account: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'restart', accountOf(account));
  }

  @Post('accounts/:account/logout')
  @HttpCode(HttpStatus.OK)
  accountLogout(
    @Param('account') account: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'logout', accountOf(account));
  }

  @Post('accounts/:account/erase')
  @HttpCode(HttpStatus.OK)
  accountErase(
    @Param('account') account: string,
    @Body(new ZodValidationPipe(WhatsAppEraseRequestSchema)) _confirmed: WhatsAppEraseRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'erase', accountOf(account));
  }

  async #act(
    auth: AuthContext,
    action: SessionAction,
    account: WhatsAppAccountId = 1,
  ): Promise<WhatsAppChannel> {
    try {
      return await this.whatsapp.act(auth.manager, action, account);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
