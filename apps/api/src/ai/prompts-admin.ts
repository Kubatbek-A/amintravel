import {
  PROMPT_KEYS,
  PROMPT_VERSIONS_PAGE_SIZE,
  type PromptKey,
  type PromptListResponse,
  type PromptVersion,
  type PromptVersionsResponse,
  type PromptVersionSummary,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Manager, managers, type PromptRow, prompts } from '../db/schema.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { PromptContentError, PromptsStore } from './prompts-store.js';

/** The columns of a version the section lists, with the name of the administrator who wrote it. */
const SUMMARY = {
  version: prompts.version,
  active: prompts.active,
  length: sql<number>`char_length(${prompts.content})`.mapWith(Number),
  createdAt: prompts.createdAt,
  createdBy: managers.name,
};

function summaryOf(row: {
  version: number;
  active: boolean;
  length: number;
  createdAt: Date;
  createdBy: string | null;
}): PromptVersionSummary {
  return {
    version: row.version,
    active: row.active,
    length: row.length,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function versionOf(row: PromptRow, createdBy: string | null): PromptVersion {
  return {
    key: row.key,
    content: row.content,
    ...summaryOf({ ...row, length: row.content.length, createdBy }),
  };
}

/**
 * What an administrator does with the prompts in the «AI» section (spec, section 9; stage 4, part
 * 5). Reading: every key with its active version (a few rows: the partial unique index of the
 * active ones), the history of a key page by page without the texts (the carry of part 1: a text
 * may be 20 000 characters), one version with its text. Writing: a new version, or an earlier one
 * made active again — each in one transaction under the access lock of the administrators
 * (underAdminAccessLock: one who has just lost the role cannot finish), then the cache of the
 * prompts of this process is dropped; the worker reads the new text within PROMPTS_CACHE_MS. The
 * version records who wrote it; every change and every refusal is logged with the ids, the key
 * and the version — never the text.
 */
@Injectable()
export class PromptsAdmin {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly store: PromptsStore,
    @InjectPinoLogger(PromptsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every key, in the order of PROMPT_KEYS, with its active version and its number of versions. */
  async list(): Promise<PromptListResponse> {
    const [active, counts] = await Promise.all([
      this.db
        .select({ row: prompts, createdBy: managers.name })
        .from(prompts)
        .leftJoin(managers, eq(managers.id, prompts.createdBy))
        .where(eq(prompts.active, true)),
      this.db.select({ key: prompts.key, versions: count() }).from(prompts).groupBy(prompts.key),
    ]);
    return {
      prompts: PROMPT_KEYS.map((key) => {
        const found = active.find((item) => item.row.key === key);
        return {
          key,
          active: found === undefined ? null : versionOf(found.row, found.createdBy),
          versions: counts.find((item) => item.key === key)?.versions ?? 0,
        };
      }),
    };
  }

  /** A page of the versions of `key`, newest first, below `before`. */
  async versions(key: PromptKey, before?: number): Promise<PromptVersionsResponse> {
    const rows = await this.db
      .select(SUMMARY)
      .from(prompts)
      .leftJoin(managers, eq(managers.id, prompts.createdBy))
      .where(
        and(eq(prompts.key, key), before === undefined ? undefined : lt(prompts.version, before)),
      )
      .orderBy(desc(prompts.version))
      // One more than a page: whether an older page exists, without counting.
      .limit(PROMPT_VERSIONS_PAGE_SIZE + 1);
    const page = rows.slice(0, PROMPT_VERSIONS_PAGE_SIZE);
    return {
      versions: page.map(summaryOf),
      nextBefore: rows.length > PROMPT_VERSIONS_PAGE_SIZE ? (page.at(-1)?.version ?? null) : null,
    };
  }

  /** One version with its text; undefined when the key has no such version. */
  async version(key: PromptKey, version: number): Promise<PromptVersion | undefined> {
    const [found] = await this.db
      .select({ row: prompts, createdBy: managers.name })
      .from(prompts)
      .leftJoin(managers, eq(managers.id, prompts.createdBy))
      .where(and(eq(prompts.key, key), eq(prompts.version, version)));
    return found === undefined ? undefined : versionOf(found.row, found.createdBy);
  }

  /** A new version of `key`, written by `actor`, made the active one. */
  async addVersion(actor: Manager, key: PromptKey, content: string): Promise<PromptVersion> {
    let row: PromptRow;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, (tx) =>
        this.store.addVersionIn(tx, key, content, actor.id),
      );
    } catch (error) {
      this.#refused(actor, key, error);
      throw error;
    }
    this.store.invalidate();
    this.logger.info(
      { actorId: actor.id, key, version: row.version, length: row.content.length },
      'prompt version added',
    );
    return versionOf(row, actor.name);
  }

  /** Makes `version` of `key` the active one; undefined when there is no such version. */
  async activate(
    actor: Manager,
    key: PromptKey,
    version: number,
  ): Promise<PromptVersion | undefined> {
    let row: PromptRow | undefined;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, (tx) =>
        this.store.activateIn(tx, key, version),
      );
    } catch (error) {
      this.#refused(actor, key, error);
      throw error;
    }
    if (row === undefined) {
      this.logger.warn({ actorId: actor.id, key, version }, 'prompt version not found');
      return undefined;
    }
    this.store.invalidate();
    this.logger.info({ actorId: actor.id, key, version }, 'prompt version activated');
    return this.version(key, version);
  }

  #refused(actor: Manager, key: PromptKey, error: unknown): void {
    if (error instanceof ActorNotAdminError || error instanceof PromptContentError) {
      this.logger.warn({ actorId: actor.id, key, reason: error.name }, 'prompt change refused');
    }
  }
}
