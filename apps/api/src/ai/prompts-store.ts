import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { PROMPT_CONTENT_MAX, type PromptKey, type PromptRow, prompts } from '../db/schema.js';

/**
 * How long a process reuses the active prompts it read (like the settings: up to 30 seconds). An
 * edit in the «AI» section (web) reaches the worker's next turn within this time; the process that
 * made it forgets what it read at once.
 */
export const PROMPTS_CACHE_MS = 30_000;

/** The active version of one prompt: what a turn builds its request from. */
export interface ActivePrompt {
  version: number;
  content: string;
}

/** The active version of every prompt that has one, by key. */
export type ActivePrompts = ReadonlyMap<PromptKey, ActivePrompt>;

/** A version too long or empty: the edit is refused before anything is written. */
export class PromptContentError extends Error {
  override readonly name = 'PromptContentError';
}

/**
 * The active version of the key is not the one an edit started from (another administrator saved
 * a version or went back to one meanwhile): the edit is refused, nothing is written.
 */
export class PromptConflictError extends Error {
  override readonly name = 'PromptConflictError';
}

/** What an edit of the «AI» section did: a new active version, or none for an unchanged text. */
export interface PromptEdit {
  /** The new version, or the active one when the text was the same. */
  row: PromptRow;
  added: boolean;
}

/**
 * The versions of the prompts (`prompts`). Reading: the active version of every key, one query,
 * kept PROMPTS_CACHE_MS. Writing: an edit adds the next version of its key and makes it the active
 * one; going back makes an earlier version active. Each write is one short transaction under a
 * transaction-level advisory lock of its key, so two edits of a key at once get versions one after
 * the other and exactly one active version (the partial unique index `prompts_key_active_key`
 * would refuse a second one anyway). Who may write is the caller's business: the «AI» section
 * writes in its own transaction under the access lock of the administrators (`editIn`,
 * `activateIn`; PromptsAdmin, part 5): its edit adds no version for an unchanged text and is
 * refused when another one came first (stage 5, part 1).
 */
@Injectable()
export class PromptsStore {
  #cached: ActivePrompts | undefined;
  /** When #cached was read (performance.now()). */
  #readAt = 0;
  /** Bumped by every write of this process: a read that started before it is not kept. */
  #generation = 0;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * The active version of every prompt; from the cache when it is fresh. When the database does not
   * answer, the versions read before (however old) — a turn goes on with them; with none read yet,
   * the failure.
   */
  async active(): Promise<ActivePrompts> {
    if (this.#cached !== undefined && performance.now() - this.#readAt < PROMPTS_CACHE_MS) {
      return this.#cached;
    }
    const generation = this.#generation;
    const startedAt = performance.now();
    let rows: { key: PromptKey; version: number; content: string }[];
    try {
      rows = await this.db
        .select({ key: prompts.key, version: prompts.version, content: prompts.content })
        .from(prompts)
        .where(eq(prompts.active, true));
    } catch (error) {
      // The database did not answer: the versions read before stay in force, as the settings do.
      if (this.#cached !== undefined) return this.#cached;
      throw error;
    }
    const read: ActivePrompts = new Map(
      rows.map((row) => [row.key, { version: row.version, content: row.content }]),
    );
    if (generation === this.#generation) {
      this.#cached = read;
      this.#readAt = startedAt;
    }
    return read;
  }

  /** Every version of a key, newest first. */
  async versions(key: PromptKey): Promise<PromptRow[]> {
    return this.db
      .select()
      .from(prompts)
      .where(eq(prompts.key, key))
      .orderBy(desc(prompts.version));
  }

  /**
   * Adds the next version of `key` with `content` and makes it the active one. `createdBy` — the
   * administrator who wrote it. Throws PromptContentError for a text that is empty (only spaces)
   * or longer than PROMPT_CONTENT_MAX.
   */
  async addVersion(key: PromptKey, content: string, createdBy: string | null): Promise<PromptRow> {
    const row = await withTransaction(this.pool, (tx) =>
      this.addVersionIn(tx, key, content, createdBy),
    );
    this.invalidate();
    return row;
  }

  /**
   * `addVersion` in the caller's transaction (the «AI» section's, under the access lock of the
   * administrators, part 5). The caller calls `invalidate` once it commits.
   */
  async addVersionIn(
    tx: Tx,
    key: PromptKey,
    content: string,
    createdBy: string | null,
  ): Promise<PromptRow> {
    checkContent(content);
    await lockKey(tx, key);
    return this.#addNext(tx, key, content, createdBy);
  }

  /**
   * An administrator's edit, in the caller's transaction (stage 5, part 1): `baseVersion` — the
   * active version the edit started from (null: the key had none; undefined: not checked). Throws
   * PromptConflictError when the active version is another one, PromptContentError for a text
   * `addVersion` refuses. A text the same as the active one's adds no version: the active row comes
   * back with `added` false. The caller calls `invalidate` once it commits a new version.
   */
  async editIn(
    tx: Tx,
    key: PromptKey,
    content: string,
    createdBy: string | null,
    baseVersion: number | null | undefined,
  ): Promise<PromptEdit> {
    checkContent(content);
    await lockKey(tx, key);
    const [active] = await tx
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, key), eq(prompts.active, true)));
    if (baseVersion !== undefined && (active?.version ?? null) !== baseVersion) {
      throw new PromptConflictError(`The active version of ${key} is not ${baseVersion}`);
    }
    if (active !== undefined && active.content === content) return { row: active, added: false };
    return { row: await this.#addNext(tx, key, content, createdBy), added: true };
  }

  /** The next version of `key`, made the active one; the key is locked by the caller. */
  async #addNext(
    tx: Tx,
    key: PromptKey,
    content: string,
    createdBy: string | null,
  ): Promise<PromptRow> {
    const [last] = await tx
      .select({ version: max(prompts.version) })
      .from(prompts)
      .where(eq(prompts.key, key));
    await tx
      .update(prompts)
      .set({ active: false })
      .where(and(eq(prompts.key, key), eq(prompts.active, true)));
    const [added] = await tx
      .insert(prompts)
      .values({ key, version: (last?.version ?? 0) + 1, content, active: true, createdBy })
      .returning();
    return added!;
  }

  /**
   * Makes `version` of `key` the active one (going back to an earlier text). Returns it, or
   * undefined when the key has no such version (nothing changes then).
   */
  async activate(key: PromptKey, version: number): Promise<PromptRow | undefined> {
    const row = await withTransaction(this.pool, (tx) => this.activateIn(tx, key, version));
    this.invalidate();
    return row;
  }

  /** `activate` in the caller's transaction; the caller calls `invalidate` once it commits. */
  async activateIn(tx: Tx, key: PromptKey, version: number): Promise<PromptRow | undefined> {
    await lockKey(tx, key);
    const [wanted] = await tx
      .select({ id: prompts.id })
      .from(prompts)
      .where(and(eq(prompts.key, key), eq(prompts.version, version)));
    if (wanted === undefined) return undefined;
    await tx
      .update(prompts)
      .set({ active: false })
      .where(and(eq(prompts.key, key), eq(prompts.active, true)));
    const [activated] = await tx
      .update(prompts)
      .set({ active: true })
      .where(eq(prompts.id, wanted.id))
      .returning();
    return activated;
  }

  /**
   * Makes what was read stale: the next `active` reads again. What was read is still given while
   * the database does not answer.
   */
  invalidate(): void {
    this.#generation += 1;
    this.#readAt = Number.NEGATIVE_INFINITY;
  }
}

/** Refuses a text that is empty (only spaces) or longer than PROMPT_CONTENT_MAX. */
function checkContent(content: string): void {
  if (content.trim() === '' || content.length > PROMPT_CONTENT_MAX) {
    throw new PromptContentError(
      `A prompt is 1 to ${PROMPT_CONTENT_MAX} characters, not only spaces`,
    );
  }
}

/** Serializes the writes of one key until the end of the transaction. */
async function lockKey(tx: Tx, key: PromptKey): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('amin.prompts'), hashtext(${key}))`);
}
