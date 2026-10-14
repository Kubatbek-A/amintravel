import {
  type KnowledgeArticle,
  KnowledgeArticleSchema,
  type KnowledgeArticleUpdate,
  type KnowledgeLanguage,
  type KnowledgeListResponse,
  KnowledgeListResponseSchema,
  type KnowledgeSearchResponse,
  KnowledgeSearchResponseSchema,
  type KnowledgeVersion,
  KnowledgeVersionSchema,
  type KnowledgeVersionsResponse,
  KnowledgeVersionsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The knowledge base of the «AI» section (stage 5, part 3; the API is part 2's): administrators
 * only. The list and the history come page by page without the texts; an edit names the version it
 * began from; «Проверить поиск» gets exactly what the tool `search_knowledge_base` gives the AI.
 */

/**
 * Which articles the list shows: words of a title or a tag (trimmed; empty — any), a language,
 * switched on or off (null — any).
 */
export interface KnowledgeFilter {
  q: string;
  language: KnowledgeLanguage | null;
  active: boolean | null;
}

/** An article as an administrator writes it: a new one, or an edit without its version. */
export type KnowledgeArticleInput = Omit<KnowledgeArticleUpdate, 'baseVersion'>;

/** A question of «Проверить поиск»: as a customer would ask it, in the customer's language. */
export interface KnowledgeQuestion {
  q: string;
  language: KnowledgeLanguage;
}

const articlePath = (id: string) => `/knowledge/${encodeURIComponent(id)}`;

/** `?a=1&b=2` of the values given, or nothing when none is. */
function queryString(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.set(name, value);
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

/** A page of the articles, newest first; `before`: the previous page's `nextBefore`. */
export function listKnowledgeArticles(
  filter: KnowledgeFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<KnowledgeListResponse> {
  const query = queryString({
    q: filter.q === '' ? undefined : filter.q,
    language: filter.language ?? undefined,
    active: filter.active === null ? undefined : String(filter.active),
    before,
  });
  return apiRequest(`/knowledge${query}`, { schema: KnowledgeListResponseSchema, signal });
}

/** One article with its text, as it is now. */
export function getKnowledgeArticle(id: string, signal?: AbortSignal): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), { schema: KnowledgeArticleSchema, signal });
}

/** A new article, its version 1. */
export function createKnowledgeArticle(article: KnowledgeArticleInput): Promise<KnowledgeArticle> {
  return apiRequest('/knowledge', {
    method: 'POST',
    body: article,
    schema: KnowledgeArticleSchema,
  });
}

/**
 * The article as `article` says, begun from `baseVersion`: the next version, or — the same text —
 * the article as it is. Refused (409, KnowledgeErrorCode.changed) when it has another version by
 * now: another administrator saved it or went back to an earlier one.
 */
export function updateKnowledgeArticle(
  id: string,
  article: KnowledgeArticleInput,
  baseVersion: number,
): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), {
    method: 'PUT',
    body: { ...article, baseVersion },
    schema: KnowledgeArticleSchema,
  });
}

/** Switches the article off: the AI no longer finds it, its versions stay. */
export function disableKnowledgeArticle(id: string): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), { method: 'DELETE', schema: KnowledgeArticleSchema });
}

/** A page of the versions of an article, newest first; `before`: the previous `nextBefore`. */
export function listKnowledgeVersions(
  id: string,
  before: number | undefined,
  signal?: AbortSignal,
): Promise<KnowledgeVersionsResponse> {
  const query = queryString({ before: before === undefined ? undefined : String(before) });
  return apiRequest(`${articlePath(id)}/versions${query}`, {
    schema: KnowledgeVersionsResponseSchema,
    signal,
  });
}

/** One version of an article with its text. */
export function getKnowledgeVersion(
  id: string,
  version: number,
  signal?: AbortSignal,
): Promise<KnowledgeVersion> {
  return apiRequest(`${articlePath(id)}/versions/${version}`, {
    schema: KnowledgeVersionSchema,
    signal,
  });
}

/** Going back: a copy of `version` becomes the article's next version. */
export function activateKnowledgeVersion(id: string, version: number): Promise<KnowledgeArticle> {
  return apiRequest(`${articlePath(id)}/activate`, {
    method: 'POST',
    body: { version },
    schema: KnowledgeArticleSchema,
  });
}

/** What the AI would get for `question`: the very answer of `search_knowledge_base`. */
export function searchKnowledge(
  question: KnowledgeQuestion,
  signal?: AbortSignal,
): Promise<KnowledgeSearchResponse> {
  const query = queryString({ q: question.q, language: question.language });
  return apiRequest(`/knowledge/search${query}`, { schema: KnowledgeSearchResponseSchema, signal });
}
