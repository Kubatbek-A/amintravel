import {
  AuthErrorCode,
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  type CurrentManager,
  type LoginRequest,
  LoginRequestSchema,
  type LoginResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import type { AuthContext } from './auth-context.js';
import { AllowPasswordChangeRequired, CurrentAuth, Public } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { toCurrentManager } from './current-manager.js';
import { LOGIN_WINDOW_MS } from './login-attempts.service.js';
import { clearSessionCookie, setSessionCookie } from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Sign in: on success the session token goes into the cookie and the manager into the body. */
  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponse> {
    const result = await this.auth.login(body.username, body.password, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    if (result.outcome === 'locked') {
      reply.header('retry-after', String(LOGIN_WINDOW_MS / 1000));
      throw new HttpException('Too many failed sign-in attempts', HttpStatus.TOO_MANY_REQUESTS, {
        errorCode: AuthErrorCode.tooManyAttempts,
      });
    }
    if (result.outcome === 'invalid-credentials') {
      throw new HttpException('Invalid username or password', HttpStatus.UNAUTHORIZED, {
        errorCode: AuthErrorCode.invalidCredentials,
      });
    }
    setSessionCookie(reply, this.config, result.token, result.session.expiresAt);
    return { manager: toCurrentManager(result.manager) };
  }

  /** Sign out: ends this session (other sessions of the manager stay) and drops the cookie. */
  @Post('logout')
  @AllowPasswordChangeRequired()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.logout(auth.session);
    clearSessionCookie(reply, this.config);
  }

  /** Replaces the password; the only route (with `me` and `logout`) open while a change is required. */
  @Post('password')
  @AllowPasswordChangeRequired()
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    const result = await this.auth.changePassword(
      auth,
      body.currentPassword,
      body.newPassword,
      request.ip,
    );
    if (result === 'locked') {
      reply.header('retry-after', String(LOGIN_WINDOW_MS / 1000));
      throw new HttpException('Too many failed attempts', HttpStatus.TOO_MANY_REQUESTS, {
        errorCode: AuthErrorCode.tooManyAttempts,
      });
    }
    if (result === 'invalid-current-password') {
      throw new HttpException('Current password is wrong', HttpStatus.FORBIDDEN, {
        errorCode: AuthErrorCode.invalidCurrentPassword,
      });
    }
    if (result === 'unchanged') {
      throw new HttpException(
        'New password must differ from the current one',
        HttpStatus.BAD_REQUEST,
        {
          errorCode: AuthErrorCode.passwordUnchanged,
        },
      );
    }
  }

  /** Who am I: the admin panel calls it on load to restore the signed-in state. */
  @Get('me')
  @AllowPasswordChangeRequired()
  me(@CurrentAuth() auth: AuthContext): CurrentManager {
    return toCurrentManager(auth.manager);
  }
}
