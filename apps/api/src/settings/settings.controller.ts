import {
  isSettingKey,
  type SettingChangeResponse,
  type SettingKey,
  type SettingListResponse,
  SettingsErrorCode,
  type SettingsHistoryQuery,
  SettingsHistoryQuerySchema,
  type SettingsHistoryResponse,
  settingDefinition,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { SettingsAdmin } from './settings-admin.service.js';

/** The key of a known setting; anything else is a 404 with a code the admin panel translates. */
function knownKey(key: string): SettingKey {
  if (!isSettingKey(key)) {
    throw new HttpException('Setting not found', HttpStatus.NOT_FOUND, {
      errorCode: SettingsErrorCode.notFound,
    });
  }
  return key;
}

/** The same answer the role guard gives: the admin panel then asks who is signed in. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Настройки» section: administrators only. */
@Controller('settings')
@Roles('admin')
export class SettingsController {
  constructor(private readonly settings: SettingsAdmin) {}

  @Get()
  async list(): Promise<SettingListResponse> {
    return { settings: await this.settings.list() };
  }

  @Get('history')
  history(
    @Query(new ZodValidationPipe(SettingsHistoryQuerySchema)) query: SettingsHistoryQuery,
  ): Promise<SettingsHistoryResponse> {
    return this.settings.history(query);
  }

  /**
   * Stores a value. The body is checked against the setting's own schema, so the issues of a
   * refused value point into it (`["value", "USD"]`); an unknown key is a 404 whatever the body.
   */
  @Put(':key')
  async update(
    @Param('key') rawKey: string,
    @Body() body: unknown,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SettingChangeResponse> {
    const key = knownKey(rawKey);
    const { value } = new ZodValidationPipe(
      z.object({ value: settingDefinition(key).schema }),
    ).transform(body);
    try {
      return await this.settings.update(auth.manager, key, value);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Removes the stored value: the default is in force again. */
  @Delete(':key')
  async reset(
    @Param('key') rawKey: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SettingChangeResponse> {
    const key = knownKey(rawKey);
    try {
      return await this.settings.reset(auth.manager, key);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
