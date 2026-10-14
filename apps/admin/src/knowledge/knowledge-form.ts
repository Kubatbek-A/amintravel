import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticle,
  type KnowledgeLanguage,
} from '@amin/contracts';
import type { KnowledgeArticleInput } from '../api/knowledge.js';

/*
 * The article dialog of the knowledge base (stage 5, part 3) as rules: what was typed, what the API
 * gets of it, whether it changes anything, and what the limits of the contract refuse. The API
 * cleans the text itself; the dialog shows an article as the API returned it.
 */

/** The fields of the dialog as typed: the tags in one line, with commas. */
export interface ArticleForm {
  title: string;
  content: string;
  language: KnowledgeLanguage;
  tags: string;
  active: boolean;
}

/** A new article: in Russian, without tags, switched on. */
export const NEW_ARTICLE: ArticleForm = {
  title: '',
  content: '',
  language: 'ru',
  tags: '',
  active: true,
};

/** A language of a select; anything else — Russian. */
export const languageOf = (value: string): KnowledgeLanguage =>
  KNOWLEDGE_LANGUAGES.find((language) => language === value) ?? 'ru';

/**
 * Characters as the contract (Zod), the table (`char_length`) and `length` of the API count them:
 * code points, an emoji is one.
 */
export const charCount = (text: string): number => Array.from(text).length;

/** The fields of an article as the dialog opens it. */
export function formOf(article: KnowledgeArticle): ArticleForm {
  return {
    title: article.title,
    content: article.content,
    language: article.language,
    tags: article.tags.join(', '),
    active: article.active,
  };
}

/** `виза,  Шенген , ,ВИЗА` → `['виза', 'Шенген']`: trimmed, empty ones and repeats (any case) dropped. */
export function parseTags(line: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of line.split(',')) {
    const tag = part.trim();
    const key = tag.toLocaleLowerCase('ru');
    if (tag === '' || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/** What the API gets of the fields. */
export function articleInput(form: ArticleForm): KnowledgeArticleInput {
  return {
    title: form.title,
    content: form.content,
    language: form.language,
    tags: parseTags(form.tags),
    active: form.active,
  };
}

/**
 * Whether a save would change nothing: the same title, text, language and state, the same tags in
 * the same order — spaces around the commas do not count.
 */
export function sameArticle(a: ArticleForm, b: ArticleForm): boolean {
  const left = articleInput(a);
  const right = articleInput(b);
  return (
    left.title === right.title &&
    left.content === right.content &&
    left.language === right.language &&
    left.active === right.active &&
    left.tags.length === right.tags.length &&
    left.tags.every((tag, index) => tag === right.tags[index])
  );
}

/** What the API would refuse, by field. */
export interface ArticleProblems {
  title?: 'required' | 'tooLong';
  content?: 'required' | 'tooLong';
  tags?: 'tooMany' | 'tooLong';
}

/** The limits of the contract (`KNOWLEDGE_*`) and «not only spaces», as the API checks them. */
export function articleProblems(form: ArticleForm): ArticleProblems {
  const problems: ArticleProblems = {};
  if (form.title.trim() === '') problems.title = 'required';
  else if (charCount(form.title) > KNOWLEDGE_TITLE_MAX) problems.title = 'tooLong';
  if (form.content.trim() === '') problems.content = 'required';
  else if (charCount(form.content) > KNOWLEDGE_CONTENT_MAX) problems.content = 'tooLong';
  const tags = parseTags(form.tags);
  if (tags.length > KNOWLEDGE_TAGS_MAX) problems.tags = 'tooMany';
  else if (tags.some((tag) => charCount(tag) > KNOWLEDGE_TAG_MAX)) problems.tags = 'tooLong';
  return problems;
}
