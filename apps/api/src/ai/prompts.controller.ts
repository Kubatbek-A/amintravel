import {
  type ActivatePrompt,
  ActivatePromptSchema,
  type NewPromptVersion,
  NewPromptVersionSchema,
  PROMPT_KEYS,
  PROMPT_VERSION_MAX,
  type PromptKey,
  type PromptListResponse,
  type PromptVersion,
  type PromptVersionsQuery,
  PromptVersionsQuerySchema,
  type PromptVersionsResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptContentError } from './prompts-store.js';

/** A key the code does not have is a missing prompt (404), like a missing version. */
function knownKey(key: string): PromptKey {
  const found = PROMPT_KEYS.find((candidate) => candidate === key);
  if (found === undefined) throw new NotFoundException('No such prompt');
  return found;
}

const versionPipe = new ZodValidationPipe(z.coerce.number().int().min(1).max(PROMPT_VERSION_MAX));

/** The same answer the role guard gives; a text the store refuses is a malformed request. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof PromptContentError) return new BadRequestException(error.message);
  return error;
}

/**
 * The prompts of the «AI» section (spec, section 9: `GET /prompts`, `POST /prompts/:key/versions`,
 * `POST /prompts/:key/activate`; stage 4, part 5): administrators only, like the models and the
 * settings of the AI. The history of a key comes page by page without the texts; one version is
 * read with its text.
 */
@Controller('prompts')
@Roles('admin')
export class PromptsController {
  constructor(private readonly prompts: PromptsAdmin) {}

  @Get()
  list(): Promise<PromptListResponse> {
    return this.prompts.list();
  }

  @Get(':key/versions')
  versions(
    @Param('key') key: string,
    @Query(new ZodValidationPipe(PromptVersionsQuerySchema)) query: PromptVersionsQuery,
  ): Promise<PromptVersionsResponse> {
    return this.prompts.versions(knownKey(key), query.before);
  }

  @Get(':key/versions/:version')
  async version(
    @Param('key') key: string,
    @Param('version', versionPipe) version: number,
  ): Promise<PromptVersion> {
    const found = await this.prompts.version(knownKey(key), version);
    if (found === undefined) throw new NotFoundException('No such version');
    return found;
  }

  /** A new version, made the active one at once: answers with it. */
  @Post(':key/versions')
  async add(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(NewPromptVersionSchema)) body: NewPromptVersion,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PromptVersion> {
    const known = knownKey(key);
    try {
      return await this.prompts.addVersion(auth.manager, known, body.content);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Going back: an earlier version becomes the active one. Answers with it. */
  @Post(':key/activate')
  @HttpCode(HttpStatus.OK)
  async activate(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(ActivatePromptSchema)) body: ActivatePrompt,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PromptVersion> {
    const known = knownKey(key);
    let activated: PromptVersion | undefined;
    try {
      activated = await this.prompts.activate(auth.manager, known, body.version);
    } catch (error) {
      throw toHttpError(error);
    }
    if (activated === undefined) throw new NotFoundException('No such version');
    return activated;
  }
}
