import {
  type ActivateKnowledgeVersion,
  ActivateKnowledgeVersionSchema,
  KNOWLEDGE_VERSION_MAX,
  type KnowledgeArticle,
  type KnowledgeArticleUpdate,
  KnowledgeArticleUpdateSchema,
  KnowledgeErrorCode,
  type KnowledgeListQuery,
  KnowledgeListQuerySchema,
  type KnowledgeListResponse,
  type KnowledgeSearchQuery,
  KnowledgeSearchQuerySchema,
  type KnowledgeSearchResponse,
  type KnowledgeVersion,
  type KnowledgeVersionsQuery,
  KnowledgeVersionsQuerySchema,
  type KnowledgeVersionsResponse,
  type NewKnowledgeArticle,
  NewKnowledgeArticleSchema,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { KnowledgeSearch, knowledgeAnswer } from './knowledge-search.js';
import {
  KnowledgeConflictError,
  KnowledgeContentError,
  KnowledgeStore,
  type KnowledgeWrite,
} from './knowledge-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing article. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));
const versionPipe = new ZodValidationPipe(
  z.coerce.number().int().min(1).max(KNOWLEDGE_VERSION_MAX),
);

const missing = () =>
  new HttpException('No such article or version', HttpStatus.NOT_FOUND, {
    errorCode: KnowledgeErrorCode.notFound,
  });

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  // The same answer the role guard gives: the admin panel then asks who is signed in.
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof KnowledgeContentError) return new BadRequestException(error.message);
  if (error instanceof KnowledgeConflictError) {
    return new HttpException('The article was changed while you edited it', HttpStatus.CONFLICT, {
      errorCode: KnowledgeErrorCode.changed,
    });
  }
  return error;
}

/** The article a write left, or 404 when there was none to write. */
async function written(work: Promise<KnowledgeWrite | undefined>): Promise<KnowledgeArticle> {
  let result: KnowledgeWrite | undefined;
  try {
    result = await work;
  } catch (error) {
    throw toHttpError(error);
  }
  if (result === undefined) throw missing();
  return result.article;
}

/**
 * The knowledge base of the «AI» section (spec, section 9: `GET/POST/PUT/DELETE /knowledge`; stage
 * 5, part 2): administrators only, like the prompts — only they write the articles (spec, section
 * 7), and the section that reads them is theirs (part 3). The list and the history come page by
 * page without the texts; `search` answers exactly what the tool `search_knowledge_base` would give
 * the AI for a question. Removing an article switches it off: its versions stay.
 */
@Controller('knowledge')
@Roles('admin')
export class KnowledgeController {
  constructor(
    private readonly store: KnowledgeStore,
    private readonly search: KnowledgeSearch,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(KnowledgeListQuerySchema)) query: KnowledgeListQuery,
  ): Promise<KnowledgeListResponse> {
    return this.store.list(query);
  }

  /** What the AI would get for `q` (the section's «Проверить поиск»). */
  @Get('search')
  async find(
    @Query(new ZodValidationPipe(KnowledgeSearchQuerySchema)) query: KnowledgeSearchQuery,
  ): Promise<KnowledgeSearchResponse> {
    return knowledgeAnswer(await this.search.find(query.q, { language: query.language ?? null }));
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<KnowledgeArticle> {
    const article = await this.store.get(id);
    if (article === undefined) throw missing();
    return article;
  }

  /** A new article, version 1: answers with it. */
  @Post()
  async create(
    @Body(new ZodValidationPipe(NewKnowledgeArticleSchema)) body: NewKnowledgeArticle,
    @CurrentAuth() auth: AuthContext,
  ): Promise<KnowledgeArticle> {
    try {
      return await this.store.create(auth.manager, body);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** The article as the body says, begun from `baseVersion`: answers with it as it is now. */
  @Put(':id')
  update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(KnowledgeArticleUpdateSchema)) body: KnowledgeArticleUpdate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<KnowledgeArticle> {
    const { baseVersion, ...input } = body;
    return written(this.store.update(auth.manager, id, input, baseVersion));
  }

  /** Switches the article off: the AI no longer finds it. Answers with it. */
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  disable(
    @Param('id', idPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<KnowledgeArticle> {
    return written(this.store.disable(auth.manager, id));
  }

  @Get(':id/versions')
  async versions(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(KnowledgeVersionsQuerySchema)) query: KnowledgeVersionsQuery,
  ): Promise<KnowledgeVersionsResponse> {
    const page = await this.store.versions(id, query.before);
    if (page === undefined) throw missing();
    return page;
  }

  @Get(':id/versions/:version')
  async version(
    @Param('id', idPipe) id: string,
    @Param('version', versionPipe) version: number,
  ): Promise<KnowledgeVersion> {
    const found = await this.store.version(id, version);
    if (found === undefined) throw missing();
    return found;
  }

  /** Going back: a copy of `version` becomes the next version. Answers with the article. */
  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  activate(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ActivateKnowledgeVersionSchema)) body: ActivateKnowledgeVersion,
    @CurrentAuth() auth: AuthContext,
  ): Promise<KnowledgeArticle> {
    return written(this.store.activate(auth.manager, id, body.version));
  }
}
