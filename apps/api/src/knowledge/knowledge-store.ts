import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_PAGE_SIZE,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  KNOWLEDGE_VERSIONS_PAGE_SIZE,
  type KnowledgeArticle,
  type KnowledgeArticleSummary,
  type KnowledgeLanguage,
  type KnowledgeListQuery,
  type KnowledgeListResponse,
  type KnowledgeVersion,
  type KnowledgeVersionsResponse,
  type KnowledgeVersionSummary,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { Db, Tx } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  knowledgeArticles,
  knowledgeArticleVersions,
  type Manager,
  managers,
} from '../db/schema.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { cleanContent, cleanLine, cleanTags, fold } from './knowledge-text.js';

/** What an administrator writes of an article. */
export interface KnowledgeArticleInput {
  title: string;
  content: string;
  language: KnowledgeLanguage;
  tags: readonly string[];
  active: boolean;
}

/** A text empty once cleaned, or too long, or too many tags: refused before anything is written. */
export class KnowledgeContentError extends Error {
  override readonly name = 'KnowledgeContentError';
}

/** The article got another version since the administrator began the edit: nothing is written. */
export class KnowledgeConflictError extends Error {
  override readonly name = 'KnowledgeConflictError';
}

/**
 * What a write did: `created`; `edited` — the next version; `restored` — a copy of an earlier one
 * as the next; `switched` — only switched on or off, no version; `unchanged` — nothing.
 */
export type KnowledgeChange = 'created' | 'edited' | 'restored' | 'switched' | 'unchanged';

/** An article as a write left it, and what the write did. */
export interface KnowledgeWrite {
  article: KnowledgeArticle;
  change: KnowledgeChange;
}

/** The text of an article as it is kept. */
interface ArticleText {
  title: string;
  content: string;
  language: KnowledgeLanguage;
  tags: string[];
}

/** The columns of an article the store reads: all but those of the search. */
const ARTICLE = {
  id: knowledgeArticles.id,
  active: knowledgeArticles.active,
  language: knowledgeArticles.language,
  tags: knowledgeArticles.tags,
  title: knowledgeArticles.title,
  content: knowledgeArticles.content,
  version: knowledgeArticles.version,
  createdAt: knowledgeArticles.createdAt,
  updatedAt: knowledgeArticles.updatedAt,
};
type ArticleRow = {
  [K in keyof typeof ARTICLE]: (typeof knowledgeArticles.$inferSelect)[K];
};

/** The columns of an article the list shows. */
const SUMMARY = {
  id: knowledgeArticles.id,
  active: knowledgeArticles.active,
  language: knowledgeArticles.language,
  tags: knowledgeArticles.tags,
  title: knowledgeArticles.title,
  version: knowledgeArticles.version,
  length: sql<number>`char_length(${knowledgeArticles.content})`.mapWith(Number),
  updatedAt: knowledgeArticles.updatedAt,
};

/** The columns of a version the history lists, with the name of the administrator who wrote it. */
const VERSION_SUMMARY = {
  version: knowledgeArticleVersions.version,
  language: knowledgeArticleVersions.language,
  tags: knowledgeArticleVersions.tags,
  title: knowledgeArticleVersions.title,
  length: sql<number>`char_length(${knowledgeArticleVersions.content})`.mapWith(Number),
  restoredFrom: knowledgeArticleVersions.restoredFrom,
  createdAt: knowledgeArticleVersions.createdAt,
  createdBy: managers.name,
};

function articleOf(row: ArticleRow): KnowledgeArticle {
  return {
    id: row.id,
    active: row.active,
    language: row.language,
    tags: row.tags,
    title: row.title,
    content: row.content,
    version: row.version,
    length: Array.from(row.content).length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function summaryOf(row: {
  id: string;
  active: boolean;
  language: KnowledgeLanguage;
  tags: string[];
  title: string;
  version: number;
  length: number;
  updatedAt: Date;
}): KnowledgeArticleSummary {
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

function versionSummaryOf(row: {
  version: number;
  language: KnowledgeLanguage;
  tags: string[];
  title: string;
  length: number;
  restoredFrom: number | null;
  createdAt: Date;
  createdBy: string | null;
}): KnowledgeVersionSummary {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

/** Characters as the contract (Zod) and the table (`char_length`) count them: an emoji is one. */
const chars = (text: string): number => Array.from(text).length;

/** The text of an article cleaned (knowledge-text.ts) and checked against the limits. */
function cleaned(input: KnowledgeArticleInput): ArticleText {
  const text = {
    title: cleanLine(input.title),
    content: cleanContent(input.content),
    language: input.language,
    tags: cleanTags(input.tags),
  };
  if (
    text.title === '' ||
    chars(text.title) > KNOWLEDGE_TITLE_MAX ||
    text.content === '' ||
    chars(text.content) > KNOWLEDGE_CONTENT_MAX ||
    text.tags.length > KNOWLEDGE_TAGS_MAX ||
    text.tags.some((tag) => chars(tag) > KNOWLEDGE_TAG_MAX)
  ) {
    throw new KnowledgeContentError(
      `An article is a title of 1 to ${KNOWLEDGE_TITLE_MAX} characters, a text of 1 to ${KNOWLEDGE_CONTENT_MAX} and at most ${KNOWLEDGE_TAGS_MAX} tags of ${KNOWLEDGE_TAG_MAX}, once cleaned`,
    );
  }
  return text;
}

const sameText = (row: ArticleText, text: ArticleText): boolean =>
  row.title === text.title &&
  row.content === text.content &&
  row.language === text.language &&
  row.tags.join('\n') === text.tags.join('\n');

/** `%` and `_` of a filter as themselves (`ilike` escapes with a backslash). */
const likeEscaped = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/**
 * The columns of the search of an article (knowledge_articles, Task 1), from its text: `search` —
 * the title and the tags (weight A) and the text (B) by the Russian dictionary, the same as they
 * are (`simple`: A and C); `keywords` — the title and the tags. Both folded (lower case, `ё` as
 * `е`), like the words of a question. Written in the statement that writes the text.
 */
export function searchColumns(text: Pick<ArticleText, 'title' | 'content' | 'tags'>) {
  const head = fold([text.title, ...text.tags].join(' '));
  const body = fold(text.content);
  return {
    search: sql<string>`setweight(to_tsvector('russian'::regconfig, ${head}::text), 'A') || setweight(to_tsvector('russian'::regconfig, ${body}::text), 'B') || setweight(to_tsvector('simple'::regconfig, ${head}::text), 'A') || setweight(to_tsvector('simple'::regconfig, ${body}::text), 'C')`,
    keywords: head,
  };
}

/** Locks the article for the rest of the transaction and reads it; undefined when there is none. */
async function lockArticle(tx: Tx, id: string): Promise<ArticleRow | undefined> {
  const [row] = await tx
    .select(ARTICLE)
    .from(knowledgeArticles)
    .where(eq(knowledgeArticles.id, id))
    .for('update');
  return row;
}

/**
 * The articles of the knowledge base (spec, section 4 «Управление»; stage 5, part 2), as the «AI»
 * section reads and writes them. Reading: the list newest first by pages without the texts
 * (filtered by words of a title or a tag through the trigram index, by language and state), one
 * article, the history of one by pages without the texts, one version with its text. Writing —
 * each in one short transaction under the access lock of the administrators
 * (underAdminAccessLock: one who has just lost the role cannot finish), the article's row locked:
 * create (version 1); edit (the next version and its copy into the article, with the columns of the
 * search written anew — or, for the same text, no version: only switched on or off, or nothing; a
 * `baseVersion` no longer current is a conflict, nothing written); go back (a copy of an earlier
 * version as the next, `restored_from`); switch off (the versions stay). The text is cleaned first
 * (knowledge-text.ts). Every change and every refusal is logged with the ids, the version and the
 * length — never a title, a text or a tag.
 */
@Injectable()
export class KnowledgeStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(KnowledgeStore.name) private readonly logger: PinoLogger,
  ) {}

  /** A page of the articles, newest first, below `before`. */
  async list(query: KnowledgeListQuery): Promise<KnowledgeListResponse> {
    const words = query.q === undefined ? '' : fold(cleanLine(query.q));
    const rows = await this.db
      .select(SUMMARY)
      .from(knowledgeArticles)
      .where(
        and(
          words === '' ? undefined : ilike(knowledgeArticles.keywords, `%${likeEscaped(words)}%`),
          query.language === undefined ? undefined : eq(knowledgeArticles.language, query.language),
          query.active === undefined ? undefined : eq(knowledgeArticles.active, query.active),
          query.before === undefined ? undefined : lt(knowledgeArticles.id, query.before),
        ),
      )
      .orderBy(desc(knowledgeArticles.id))
      // One more than a page: whether an older page exists, without counting.
      .limit(KNOWLEDGE_PAGE_SIZE + 1);
    const page = rows.slice(0, KNOWLEDGE_PAGE_SIZE);
    return {
      articles: page.map(summaryOf),
      nextBefore: rows.length > KNOWLEDGE_PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /** One article with its text; undefined when there is none. */
  async get(id: string): Promise<KnowledgeArticle | undefined> {
    const [row] = await this.db
      .select(ARTICLE)
      .from(knowledgeArticles)
      .where(eq(knowledgeArticles.id, id));
    return row === undefined ? undefined : articleOf(row);
  }

  /**
   * A page of the versions of an article, newest first, below `before`; undefined when there is no
   * such article (every article has its version 1, and `before` is 2 at least: an empty page
   * means no article).
   */
  async versions(id: string, before?: number): Promise<KnowledgeVersionsResponse | undefined> {
    const rows = await this.db
      .select(VERSION_SUMMARY)
      .from(knowledgeArticleVersions)
      .leftJoin(managers, eq(managers.id, knowledgeArticleVersions.createdBy))
      .where(
        and(
          eq(knowledgeArticleVersions.articleId, id),
          before === undefined ? undefined : lt(knowledgeArticleVersions.version, before),
        ),
      )
      .orderBy(desc(knowledgeArticleVersions.version))
      .limit(KNOWLEDGE_VERSIONS_PAGE_SIZE + 1);
    if (rows.length === 0) return undefined;
    const page = rows.slice(0, KNOWLEDGE_VERSIONS_PAGE_SIZE);
    return {
      versions: page.map(versionSummaryOf),
      nextBefore:
        rows.length > KNOWLEDGE_VERSIONS_PAGE_SIZE ? (page.at(-1)?.version ?? null) : null,
    };
  }

  /** One version of an article with its text; undefined when there is none. */
  async version(id: string, version: number): Promise<KnowledgeVersion | undefined> {
    const [row] = await this.db
      .select({ ...VERSION_SUMMARY, content: knowledgeArticleVersions.content })
      .from(knowledgeArticleVersions)
      .leftJoin(managers, eq(managers.id, knowledgeArticleVersions.createdBy))
      .where(
        and(
          eq(knowledgeArticleVersions.articleId, id),
          eq(knowledgeArticleVersions.version, version),
        ),
      );
    return row === undefined ? undefined : { ...versionSummaryOf(row), content: row.content };
  }

  /** A new article with its version 1, written by `actor`. */
  async create(actor: Manager, input: KnowledgeArticleInput): Promise<KnowledgeArticle> {
    const row = await this.#write(actor, undefined, async (tx) => {
      const text = cleaned(input);
      const [article] = await tx
        .insert(knowledgeArticles)
        .values({ ...text, active: input.active, version: 1, ...searchColumns(text) })
        .returning(ARTICLE);
      await tx
        .insert(knowledgeArticleVersions)
        .values({ articleId: article!.id, version: 1, ...text, createdBy: actor.id });
      return article!;
    });
    this.logger.info(
      { actorId: actor.id, articleId: row.id, version: 1, length: row.content.length },
      'knowledge article created',
    );
    return articleOf(row);
  }

  /**
   * The article as `input` says, begun from `baseVersion`: the next version when the title, the
   * text, the language or the tags changed; otherwise only `active`, or nothing. Undefined when
   * there is no such article; KnowledgeConflictError when another version is current by now.
   */
  async update(
    actor: Manager,
    id: string,
    input: KnowledgeArticleInput,
    baseVersion: number,
  ): Promise<KnowledgeWrite | undefined> {
    const written = await this.#write(actor, id, async (tx) => {
      const text = cleaned(input);
      const current = await lockArticle(tx, id);
      if (current === undefined) return undefined;
      if (current.version !== baseVersion) {
        throw new KnowledgeConflictError(
          `The article is at version ${current.version}, not ${baseVersion}`,
        );
      }
      if (sameText(current, text)) {
        if (current.active === input.active) return { row: current, change: 'unchanged' as const };
        const [switched] = await tx
          .update(knowledgeArticles)
          .set({ active: input.active })
          .where(eq(knowledgeArticles.id, id))
          .returning(ARTICLE);
        return { row: switched!, change: 'switched' as const };
      }
      const version = current.version + 1;
      await tx
        .insert(knowledgeArticleVersions)
        .values({ articleId: id, version, ...text, createdBy: actor.id });
      const [edited] = await tx
        .update(knowledgeArticles)
        .set({ ...text, active: input.active, version, ...searchColumns(text) })
        .where(eq(knowledgeArticles.id, id))
        .returning(ARTICLE);
      return { row: edited!, change: 'edited' as const };
    });
    if (written === undefined) return undefined;
    this.#logged(actor, written.row, written.change);
    return { article: articleOf(written.row), change: written.change };
  }

  /**
   * Going back: a copy of `version` becomes the next version, the article's current one. The
   * current version itself changes nothing. Undefined when there is no such article or version.
   */
  async activate(actor: Manager, id: string, version: number): Promise<KnowledgeWrite | undefined> {
    const written = await this.#write(actor, id, async (tx) => {
      const current = await lockArticle(tx, id);
      if (current === undefined) return undefined;
      const [wanted] = await tx
        .select({
          title: knowledgeArticleVersions.title,
          content: knowledgeArticleVersions.content,
          language: knowledgeArticleVersions.language,
          tags: knowledgeArticleVersions.tags,
        })
        .from(knowledgeArticleVersions)
        .where(
          and(
            eq(knowledgeArticleVersions.articleId, id),
            eq(knowledgeArticleVersions.version, version),
          ),
        );
      if (wanted === undefined) return undefined;
      if (version === current.version) return { row: current, change: 'unchanged' as const };
      const next = current.version + 1;
      await tx.insert(knowledgeArticleVersions).values({
        articleId: id,
        version: next,
        ...wanted,
        restoredFrom: version,
        createdBy: actor.id,
      });
      const [restored] = await tx
        .update(knowledgeArticles)
        .set({ ...wanted, version: next, ...searchColumns(wanted) })
        .where(eq(knowledgeArticles.id, id))
        .returning(ARTICLE);
      return { row: restored!, change: 'restored' as const };
    });
    if (written === undefined) return undefined;
    this.#logged(actor, written.row, written.change, version);
    return { article: articleOf(written.row), change: written.change };
  }

  /** Switches the article off: the AI no longer finds it, its versions stay. */
  async disable(actor: Manager, id: string): Promise<KnowledgeWrite | undefined> {
    const written = await this.#write(actor, id, async (tx) => {
      const current = await lockArticle(tx, id);
      if (current === undefined) return undefined;
      if (!current.active) return { row: current, change: 'unchanged' as const };
      const [switched] = await tx
        .update(knowledgeArticles)
        .set({ active: false })
        .where(eq(knowledgeArticles.id, id))
        .returning(ARTICLE);
      return { row: switched!, change: 'switched' as const };
    });
    if (written === undefined) return undefined;
    this.#logged(actor, written.row, written.change);
    return { article: articleOf(written.row), change: written.change };
  }

  /** `work` under the access lock of the administrators; a refusal is logged and rethrown. */
  async #write<T>(actor: Manager, articleId: string | undefined, work: (tx: Tx) => Promise<T>) {
    try {
      return await underAdminAccessLock(this.pool, actor.id, work);
    } catch (error) {
      if (
        error instanceof ActorNotAdminError ||
        error instanceof KnowledgeContentError ||
        error instanceof KnowledgeConflictError
      ) {
        this.logger.warn(
          { actorId: actor.id, articleId: articleId ?? null, reason: error.name },
          'knowledge change refused',
        );
      }
      throw error;
    }
  }

  #logged(actor: Manager, row: ArticleRow, change: KnowledgeChange, from?: number): void {
    const ids = { actorId: actor.id, articleId: row.id };
    switch (change) {
      case 'edited':
        this.logger.info(
          { ...ids, version: row.version, length: row.content.length, active: row.active },
          'knowledge article edited',
        );
        return;
      case 'restored':
        this.logger.info(
          { ...ids, version: row.version, restoredFrom: from, length: row.content.length },
          'knowledge article restored',
        );
        return;
      case 'switched':
        this.logger.info({ ...ids, active: row.active }, 'knowledge article switched');
        return;
      case 'unchanged':
      case 'created':
        this.logger.info({ ...ids, version: row.version }, `knowledge article ${change}`);
        return;
    }
  }
}
