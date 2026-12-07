import {
  type CreateManagerRequest,
  CreateManagerRequestSchema,
  type CreateManagerResponse,
  type Manager as ManagerView,
  type ManagerListResponse,
  ManagersErrorCode,
  type ResetPasswordResponse,
  type UpdateManagerRequest,
  UpdateManagerRequestSchema,
  type UpdateManagerResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import type { Manager } from '../db/schema.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  ActorNotAdminError,
  CustomersToUnknownError,
  HoldsCustomersError,
  ManagerAccountsService,
  ManagerNotFoundError,
  OwnAccessChangeError,
  OwnPasswordResetError,
} from './manager-accounts.service.js';
import { ManagersService, ManagerUsernameTakenError } from './managers.service.js';

/**
 * An id that is not a UUID is a malformed request (400), not a missing account. Lower-cased:
 * the database stores UUIDs in lower case, and the own-account rules compare ids.
 */
const ManagerIdSchema = z.uuid().transform((id) => id.toLowerCase());

/** What the section shows of an account. Never the password hash. */
export function toManagerView(manager: Manager): ManagerView {
  return {
    id: manager.id,
    username: manager.username,
    name: manager.name,
    role: manager.role,
    active: manager.active,
    mustChangePassword: manager.mustChangePassword,
    createdAt: manager.createdAt.toISOString(),
  };
}

/** The service's refusals as API errors with a code the admin panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ManagerUsernameTakenError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ManagersErrorCode.usernameTaken,
    });
  }
  if (error instanceof ManagerNotFoundError) {
    return new HttpException(error.message, HttpStatus.NOT_FOUND, {
      errorCode: ManagersErrorCode.notFound,
    });
  }
  if (error instanceof OwnAccessChangeError) {
    return new HttpException(error.message, HttpStatus.FORBIDDEN, {
      errorCode: ManagersErrorCode.ownAccess,
    });
  }
  if (error instanceof OwnPasswordResetError) {
    return new HttpException(error.message, HttpStatus.FORBIDDEN, {
      errorCode: ManagersErrorCode.ownPassword,
    });
  }
  if (error instanceof HoldsCustomersError) {
    return new HttpException(error.message, HttpStatus.CONFLICT, {
      errorCode: ManagersErrorCode.holdsCustomers,
    });
  }
  if (error instanceof CustomersToUnknownError) {
    return new HttpException(error.message, HttpStatus.UNPROCESSABLE_ENTITY, {
      errorCode: ManagersErrorCode.customersToUnknown,
    });
  }
  // The same answer the role guard gives: the admin panel then asks who is signed in.
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  return error;
}

/** The «Менеджеры» section: administrators only. */
@Controller('managers')
@Roles('admin')
export class ManagersController {
  constructor(
    private readonly managers: ManagersService,
    private readonly accounts: ManagerAccountsService,
  ) {}

  @Get()
  async list(): Promise<ManagerListResponse> {
    const managers = await this.managers.list();
    return { managers: managers.map(toManagerView) };
  }

  /** Opens an account; the generated password is in the response and nowhere else. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodValidationPipe(CreateManagerRequestSchema)) body: CreateManagerRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CreateManagerResponse> {
    try {
      const { manager, temporaryPassword } = await this.accounts.create(auth.manager, body);
      return { manager: toManagerView(manager), temporaryPassword };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Renames (the name or the username), changes the role, switches on or off. */
  @Patch(':id')
  async update(
    @Param('id', new ZodValidationPipe(ManagerIdSchema)) id: string,
    @Body(new ZodValidationPipe(UpdateManagerRequestSchema)) body: UpdateManagerRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<UpdateManagerResponse> {
    try {
      const manager = await this.accounts.update(auth.manager, id, body);
      return { manager: toManagerView(manager) };
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Issues a new password; the manager's sessions end and the password must be replaced. */
  @Post(':id/password-reset')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Param('id', new ZodValidationPipe(ManagerIdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ResetPasswordResponse> {
    try {
      return await this.accounts.resetPassword(auth.manager, id);
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
