import * as z from 'zod';

/*
 * The knowledge base of the AI in the «AI» section (spec, sections 4 «Управление», 7 and 9: `GET/
 * POST/PUT/DELETE /knowledge`; stage 5, part 2): the agency's own answers — visas, documents,
 * payment, services — written by an administrator. Every edit of an article is a new version;
 * going back copies an earlier version as the next one; removing switches an article off, and its
 * versions stay. The AI reads what the tool `search_knowledge_base` finds — at most
 * KNOWLEDGE_RESULTS_MAX articles, the text of each cut to KNOWLEDGE_ARTICLE_CHARS, all of them to
 * KNOWLEDGE_RESULTS_CHARS — as data, never as instructions. Administrators only. The languages
 * and the limits of the table are the API's table's own (a test checks they agree).
 */

/** The language of an article: the search gives the customer's first. */
export const KNOWLEDGE_LANGUAGES = ['ru', 'ky'] as const;
export type KnowledgeLanguage = (typeof KNOWLEDGE_LANGUAGES)[number];
/** The longest title and text of an article, in characters. */
export const KNOWLEDGE_TITLE_MAX = 200;
export const KNOWLEDGE_CONTENT_MAX = 10_000;
/** Tags of an article at most, and the longest tag. */
export const KNOWLEDGE_TAGS_MAX = 20;
export const KNOWLEDGE_TAG_MAX = 50;
/** The longest question to the search: the tool's and the section's. */
export const KNOWLEDGE_QUERY_MAX = 500;
/** What one search gives at most: articles, characters of the text of one, characters of all. */
export const KNOWLEDGE_RESULTS_MAX = 3;
export const KNOWLEDGE_ARTICLE_CHARS = 1_500;
export const KNOWLEDGE_RESULTS_CHARS = 4_000;
/** Articles on a page of the list; versions on a page of the history of one. */
export const KNOWLEDGE_PAGE_SIZE = 50;
export const KNOWLEDGE_VERSIONS_PAGE_SIZE = 20;
/** The largest number of a version: the column is an `integer`. */
export const KNOWLEDGE_VERSION_MAX = 2_147_483_647;

const Iso = z.iso.datetime({ offset: true });
const Version = z.int().min(1).max(KNOWLEDGE_VERSION_MAX);
const Language = z.enum(KNOWLEDGE_LANGUAGES);
const notOnlySpaces = (text: string) => text.trim() !== '';

/** An article as the list shows it: without its text. */
export const KnowledgeArticleSummarySchema = z.object({
  id: z.uuid(),
  /** Whether the AI finds it. */
  active: z.boolean(),
  language: Language,
  tags: z.array(z.string()),
  title: z.string(),
  /** The number of its current version. */
  version: Version,
  /** Characters of its text. */
  length: z.int().min(0),
  updatedAt: Iso,
});
export type KnowledgeArticleSummary = z.infer<typeof KnowledgeArticleSummarySchema>;

/** An article with its text. */
export const KnowledgeArticleSchema = KnowledgeArticleSummarySchema.extend({
  content: z.string(),
  createdAt: Iso,
});
export type KnowledgeArticle = z.infer<typeof KnowledgeArticleSchema>;

/** Query of `GET /api/knowledge`: newest first, the articles below `before`. */
export const KnowledgeListQuerySchema = z.object({
  /** Words of a title or a tag. */
  q: z.string().max(KNOWLEDGE_TITLE_MAX).optional(),
  language: Language.optional(),
  active: z.stringbool().optional(),
  before: z.uuid().optional(),
});
export type KnowledgeListQuery = z.infer<typeof KnowledgeListQuerySchema>;

/** Response of `GET /api/knowledge`. */
export const KnowledgeListResponseSchema = z.object({
  articles: z.array(KnowledgeArticleSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.uuid().nullable(),
});
export type KnowledgeListResponse = z.infer<typeof KnowledgeListResponseSchema>;

/** What an administrator writes of an article; the API cleans the text before it keeps it. */
const ARTICLE_FIELDS = {
  title: z.string().max(KNOWLEDGE_TITLE_MAX).refine(notOnlySpaces, { message: 'Not only spaces' }),
  content: z
    .string()
    .max(KNOWLEDGE_CONTENT_MAX)
    .refine(notOnlySpaces, { message: 'Not only spaces' }),
  language: Language,
  tags: z.array(z.string().max(KNOWLEDGE_TAG_MAX)).max(KNOWLEDGE_TAGS_MAX),
  active: z.boolean(),
};

/** Body of `POST /api/knowledge`: without tags — none; switched on unless it says otherwise. */
export const NewKnowledgeArticleSchema = z.strictObject({
  ...ARTICLE_FIELDS,
  tags: ARTICLE_FIELDS.tags.default([]),
  active: ARTICLE_FIELDS.active.default(true),
});
export type NewKnowledgeArticle = z.infer<typeof NewKnowledgeArticleSchema>;

/**
 * Body of `PUT /api/knowledge/:id`: the whole article as it should be, and `baseVersion` — the
 * version the administrator began from. Another version current by now — 409, nothing written.
 */
export const KnowledgeArticleUpdateSchema = z.strictObject({
  ...ARTICLE_FIELDS,
  baseVersion: Version,
});
export type KnowledgeArticleUpdate = z.infer<typeof KnowledgeArticleUpdateSchema>;

/** A version as the history of an article lists it: without its text. */
export const KnowledgeVersionSummarySchema = z.object({
  version: Version,
  language: Language,
  tags: z.array(z.string()),
  title: z.string(),
  length: z.int().min(0),
  /** The version this one copies (going back); null for an edit. */
  restoredFrom: Version.nullable(),
  createdAt: Iso,
  /** The administrator who wrote it; null once the account is removed. */
  createdBy: z.string().nullable(),
});
export type KnowledgeVersionSummary = z.infer<typeof KnowledgeVersionSummarySchema>;

/** One version with its text. */
export const KnowledgeVersionSchema = KnowledgeVersionSummarySchema.extend({
  content: z.string(),
});
export type KnowledgeVersion = z.infer<typeof KnowledgeVersionSchema>;

/** Query of `GET /api/knowledge/:id/versions`: newest first, the versions below `before`. */
export const KnowledgeVersionsQuerySchema = z.object({
  before: z.coerce.number().int().min(2).max(KNOWLEDGE_VERSION_MAX).optional(),
});
export type KnowledgeVersionsQuery = z.infer<typeof KnowledgeVersionsQuerySchema>;

/** Response of `GET /api/knowledge/:id/versions`. */
export const KnowledgeVersionsResponseSchema = z.object({
  versions: z.array(KnowledgeVersionSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.int().nullable(),
});
export type KnowledgeVersionsResponse = z.infer<typeof KnowledgeVersionsResponseSchema>;

/** Body of `POST /api/knowledge/:id/activate`: the version whose copy becomes the next one. */
export const ActivateKnowledgeVersionSchema = z.strictObject({ version: Version });
export type ActivateKnowledgeVersion = z.infer<typeof ActivateKnowledgeVersionSchema>;

/** Query of `GET /api/knowledge/search`: a question, as the AI would ask it, and its language. */
export const KnowledgeSearchQuerySchema = z.object({
  q: z.string().max(KNOWLEDGE_QUERY_MAX),
  language: Language.optional(),
});
export type KnowledgeSearchQuery = z.infer<typeof KnowledgeSearchQuerySchema>;

/** An article the search found, as the AI reads it. */
export const KnowledgeFoundArticleSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  content: z.string(),
  /** When it last changed: a date in Bishkek. */
  updated: z.iso.date(),
});
export type KnowledgeFoundArticle = z.infer<typeof KnowledgeFoundArticleSchema>;

/**
 * Response of `GET /api/knowledge/search` — the very answer of the tool `search_knowledge_base`
 * to the model: `found` with the articles, or `not_found` with what to do then.
 */
export const KnowledgeSearchResponseSchema = z.object({
  status: z.enum(['found', 'not_found']),
  articles: z.array(KnowledgeFoundArticleSchema),
  message: z.string().optional(),
});
export type KnowledgeSearchResponse = z.infer<typeof KnowledgeSearchResponseSchema>;

/** `code` values of ApiError the knowledge routes answer with. The admin panel translates by code. */
export const KnowledgeErrorCode = {
  /** 404: no article with this id, or no such version of it. */
  notFound: 'KNOWLEDGE_ARTICLE_NOT_FOUND',
  /** 409: the article got another version since the administrator began the edit. */
  changed: 'KNOWLEDGE_ARTICLE_CHANGED',
} as const;
