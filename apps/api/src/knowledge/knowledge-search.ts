import {
  KNOWLEDGE_ARTICLE_CHARS,
  KNOWLEDGE_RESULTS_CHARS,
  KNOWLEDGE_RESULTS_MAX,
  type KnowledgeLanguage,
  type KnowledgeSearchResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { searchWords } from './knowledge-text.js';

/** Words shorter than this are not compared by trigrams: too many short words look alike. */
export const SIMILAR_WORD_MIN = 4;
/**
 * The least share of the best rank an article found by the words keeps (stage 5, part 6b): with
 * «нужна ли виза в турцию?» the article on the visa ranks 2.17 and the one on payment, found by
 * «нужно оплатить», 0.20 (0.09 of it) — two articles that both answer rank within twice of each
 * other («оплата визы»: 0.59 and 1.19). Not for the trigrams: their likeness is 0.6–1 anyway.
 */
export const KNOWLEDGE_RANK_SHARE = 1 / 3;
/** The least room worth giving one more article: with less left, the answer ends. */
const ARTICLE_MIN_CHARS = 200;
/** What ends a text cut short. */
const CUT_MARK = ' […]';
/** How far back from the limit a cut looks for a space to end on. */
const CUT_SPACE_WITHIN = 100;

/** What the model is told when the knowledge base has no answer. */
export const KNOWLEDGE_NOT_FOUND =
  'В базе знаний ответа нет. Если ответ есть в get_hotel_info или get_offer_details этого хода — отвечай по ним и менеджеру не передавай. Если его нет нигде — не придумывай: вызови handoff_to_human и скажи клиенту, что это уточнит менеджер.';

/** An article the search found: its text cut to what the AI gets. */
export interface KnowledgeHit {
  id: string;
  title: string;
  content: string;
  language: KnowledgeLanguage;
  /** When the article last changed: a date in Bishkek, `YYYY-MM-DD`. */
  updated: string;
}

/**
 * What a search found: `text` — by the full-text search, `similar` — by the trigrams of a title
 * or a tag (nothing was found by the words), null — nothing.
 */
export interface KnowledgeFound {
  method: 'text' | 'similar' | null;
  articles: KnowledgeHit[];
}

/** A row of knowledgeQuery (`place` — its order — is read too, and not kept). */
interface HitRow extends Record<string, unknown>, KnowledgeHit {
  method: 'text' | 'similar';
}

/** No knowledge base: for a test of the tools without one (`ai-eval` has EvalKnowledge). */
export const NO_KNOWLEDGE: Pick<KnowledgeSearch, 'find'> = {
  find: () => Promise.resolve({ method: null, articles: [] }),
};

/**
 * The one query of a search for `words` (searchWords: letters and digits only, so nothing of the
 * syntax of a text-search query gets in): `by_text` — the active articles matching any of the words
 * by the Russian dictionary (stemmed) or as they are (`simple`: only the words the Russian
 * dictionary keeps — a stop word such as «как» or «для» would match nearly every article), the
 * customer's `language` first, then by `ts_rank_cd`, then the newest, none ranked below
 * KNOWLEDGE_RANK_SHARE of the best of them (`ranked`: the rank counted once); `by_trigrams` — only when
 * `by_text` is empty, the active articles whose title or tags are like a word of four letters or
 * longer (`pg_trgm`, the word similarity threshold). At most KNOWLEDGE_RESULTS_MAX of each; the
 * text cut to one character more than the AI gets (whether it was cut). Both by GIN indexes.
 */
export function knowledgeQuery(words: readonly string[], language: KnowledgeLanguage | null): SQL {
  const terms = words.join(' | ');
  const similar = words.filter((word) => word.length >= SIMILAR_WORD_MIN);
  // Booleans, not integer constants: `ORDER BY 0` would name a column of the select.
  const preferred = language === null ? sql`false` : sql`(a.language = ${language})`;
  const likeAny =
    similar.length === 0
      ? sql`false`
      : sql.join(
          similar.map((word) => sql`a.keywords %> ${word}::text`),
          sql` OR `,
        );
  const likeness =
    similar.length === 0
      ? sql`0.0`
      : sql`greatest(${sql.join(
          similar.map((word) => sql`word_similarity(${word}::text, a.keywords)`),
          sql`, `,
        )})`;
  const columns = (method: 'text' | 'similar') =>
    sql`a.id, a.title, left(a.content, ${KNOWLEDGE_ARTICLE_CHARS + 1}) AS content, a.language,
      to_char(a.updated_at AT TIME ZONE 'Asia/Bishkek', 'YYYY-MM-DD') AS updated,
      ${method}::text AS method`;
  return sql`
    WITH words(word) AS (
      VALUES ${sql.join(
        words.map((word) => sql`(${word}::text)`),
        sql`, `,
      )}
    ),
    q AS (
      SELECT to_tsquery('russian'::regconfig, ${terms}::text)
        || coalesce(
          to_tsquery(
            'simple'::regconfig,
            (SELECT string_agg(word, ' | ') FROM words
              WHERE to_tsvector('russian'::regconfig, word) <> ''::tsvector)
          ),
          ''::tsquery
        ) AS query
    ),
    ranked AS (
      SELECT a.id, a.title, a.content, a.language, a.updated_at,
        ts_rank_cd(a.search, q.query, 1) AS rank
      FROM knowledge_articles a CROSS JOIN q
      WHERE a.active AND a.search @@ q.query
    ),
    by_text AS (
      SELECT ${columns('text')},
        row_number() OVER (
          ORDER BY ${preferred} DESC, a.rank DESC, a.updated_at DESC, a.id
        ) AS place
      FROM ranked a
      WHERE a.rank >= (SELECT max(rank) FROM ranked) * ${KNOWLEDGE_RANK_SHARE}::real
      ORDER BY place
      LIMIT ${KNOWLEDGE_RESULTS_MAX}
    ),
    by_trigrams AS (
      SELECT ${columns('similar')},
        row_number() OVER (
          ORDER BY ${preferred} DESC, ${likeness} DESC, a.updated_at DESC, a.id
        ) AS place
      FROM knowledge_articles a
      WHERE a.active AND NOT EXISTS (SELECT 1 FROM by_text) AND (${likeAny})
      ORDER BY place
      LIMIT ${KNOWLEDGE_RESULTS_MAX}
    )
    SELECT id, title, content, language, updated, method, place FROM by_text
    UNION ALL
    SELECT id, title, content, language, updated, method, place FROM by_trigrams
    ORDER BY place`;
}

/**
 * `text` cut to `room` characters, the mark included: at a space when one is near the end, never
 * inside an emoji.
 */
function cut(text: string, room: number): string {
  let kept = text.slice(0, room - CUT_MARK.length);
  // A cut between the halves of a surrogate pair (an emoji) would leave half a character.
  if (/[\uD800-\uDBFF]$/.test(kept)) kept = kept.slice(0, -1);
  const space = kept.search(/\s\S*$/);
  const end = space > kept.length - CUT_SPACE_WITHIN ? space : kept.length;
  return `${kept.slice(0, end).trimEnd()}${CUT_MARK}`;
}

/**
 * What the AI gets of the articles found, in their order: at most KNOWLEDGE_RESULTS_MAX, the text
 * of each to KNOWLEDGE_ARTICLE_CHARS, the titles and texts of all to KNOWLEDGE_RESULTS_CHARS; an
 * article with less than ARTICLE_MIN_CHARS of room left ends the answer.
 */
export function fitArticles(hits: readonly KnowledgeHit[]): KnowledgeHit[] {
  const fitted: KnowledgeHit[] = [];
  let left = KNOWLEDGE_RESULTS_CHARS;
  for (const hit of hits.slice(0, KNOWLEDGE_RESULTS_MAX)) {
    const room = Math.min(KNOWLEDGE_ARTICLE_CHARS, left - hit.title.length);
    if (room < ARTICLE_MIN_CHARS) break;
    const content = hit.content.length <= room ? hit.content : cut(hit.content, room);
    fitted.push({ ...hit, content });
    left -= hit.title.length + content.length;
  }
  return fitted;
}

/**
 * The answer of the tool `search_knowledge_base` to the model, and of «Проверить поиск» of the
 * section (the same): the articles as data — id, title, text, date; not their language, the way
 * they were found or who wrote them — or `not_found` with what to do then.
 */
export function knowledgeAnswer(found: KnowledgeFound): KnowledgeSearchResponse {
  if (found.articles.length === 0) {
    return { status: 'not_found', articles: [], message: KNOWLEDGE_NOT_FOUND };
  }
  return {
    status: 'found',
    articles: found.articles.map(({ id, title, content, updated }) => ({
      id,
      title,
      content,
      updated,
    })),
  };
}

/**
 * The search of the knowledge base (spec, section 7: the tool `search_knowledge_base`; stage 5,
 * part 2): one query to PostgreSQL (knowledgeQuery), then the limits of the answer (fitArticles).
 * Nothing of the question or the articles is logged. Another way to search (embeddings, the map of
 * stage 5, section 3) would be another `find` behind the same interface.
 */
@Injectable()
export class KnowledgeSearch {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The active articles for `query`, the customer's `language` first. */
  async find(
    query: string,
    options: { language?: KnowledgeLanguage | null } = {},
  ): Promise<KnowledgeFound> {
    const words = searchWords(query);
    if (words.length === 0) return { method: null, articles: [] };
    const { rows } = await this.db.execute<HitRow>(knowledgeQuery(words, options.language ?? null));
    return {
      method: rows[0]?.method ?? null,
      articles: fitArticles(
        rows.map(({ id, title, content, language, updated }) => ({
          id,
          title,
          content,
          language,
          updated,
        })),
      ),
    };
  }
}
