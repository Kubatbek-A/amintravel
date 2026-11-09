import {
  type DealFilterCreate,
  DealFilterCreateSchema,
  DealFilterErrorCode,
  type DealFiltersResponse,
  type DealFilterView,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DealFiltersStore } from './deal-filters-store.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

/** `GET`, `POST`, `DELETE /deal-filters` (stage 8, part 3): the manager's own saved filters. */
@Controller('deal-filters')
@Roles('manager', 'admin')
export class DealFiltersController {
  constructor(private readonly store: DealFiltersStore) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext): Promise<DealFiltersResponse> {
    return { filters: await this.store.list(auth.manager.id) };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(DealFilterCreateSchema)) body: DealFilterCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DealFilterView> {
    const saved = await this.store.create(auth.manager.id, body);
    if (saved === 'taken') {
      throw new HttpException('A filter of this name exists', HttpStatus.CONFLICT, {
        errorCode: DealFilterErrorCode.nameTaken,
      });
    }
    if (saved === 'limit') {
      throw new HttpException('Too many saved filters', HttpStatus.CONFLICT, {
        errorCode: DealFilterErrorCode.limitReached,
      });
    }
    return saved;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await this.store.remove(auth.manager.id, id))) {
      throw new HttpException('No such saved filter', HttpStatus.NOT_FOUND, {
        errorCode: DealFilterErrorCode.notFound,
      });
    }
  }
}
