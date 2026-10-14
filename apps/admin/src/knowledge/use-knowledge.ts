import { KnowledgeErrorCode } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { isApiRequestError } from '../api/client.js';
import {
  activateKnowledgeVersion,
  createKnowledgeArticle,
  disableKnowledgeArticle,
  getKnowledgeArticle,
  getKnowledgeVersion,
  type KnowledgeArticleInput,
  type KnowledgeFilter,
  type KnowledgeQuestion,
  listKnowledgeArticles,
  listKnowledgeVersions,
  searchKnowledge,
  updateKnowledgeArticle,
} from '../api/knowledge.js';

/** Cache keys of the knowledge base: a change of an article refreshes everything under it. */
export const KNOWLEDGE_KEY = ['knowledge'] as const;

/**
 * The articles page by page, newest first, for `filter`. A filter changed while a page is coming
 * drops that request (its signal); the previous list stays on screen until the next one arrives.
 */
export function useKnowledgeArticles(filter: KnowledgeFilter) {
  return useInfiniteQuery({
    queryKey: [...KNOWLEDGE_KEY, 'list', filter],
    queryFn: ({ pageParam, signal }) => listKnowledgeArticles(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/**
 * One article with its text while its dialog is open (`id` set). Not kept once the dialog closes
 * (`gcTime: 0`): the next dialog starts from the article as it is then, not from a copy in memory.
 */
export function useKnowledgeArticle(id: string | null) {
  return useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'article', id],
    queryFn: ({ signal }) => getKnowledgeArticle(id!, signal),
    enabled: id !== null,
    gcTime: 0,
  });
}

function useRefreshKnowledge() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: KNOWLEDGE_KEY });
}

/** What the dialog saves: a new article, or an edit begun from `baseVersion`. */
export type ArticleSave = { article: KnowledgeArticleInput } & (
  { id: null } | { id: string; baseVersion: number }
);

/**
 * A save of the article dialog. Refused because another administrator changed the article
 * meanwhile — the knowledge base is read again, so the list shows the article as it is.
 */
export function useSaveKnowledgeArticle() {
  const refresh = useRefreshKnowledge();
  return useMutation({
    mutationFn: (save: ArticleSave) =>
      save.id === null
        ? createKnowledgeArticle(save.article)
        : updateKnowledgeArticle(save.id, save.article, save.baseVersion),
    onSuccess: refresh,
    onError: (error) => {
      if (isApiRequestError(error, KnowledgeErrorCode.changed)) refresh();
    },
  });
}

/** Switches an article off: the AI no longer finds it. */
export function useDisableKnowledgeArticle() {
  const refresh = useRefreshKnowledge();
  return useMutation({
    mutationFn: (id: string) => disableKnowledgeArticle(id),
    onSuccess: refresh,
  });
}

/** The versions of an article page by page, newest — the current one — first. */
export function useKnowledgeVersions(id: string) {
  return useInfiniteQuery({
    queryKey: [...KNOWLEDGE_KEY, 'versions', id],
    queryFn: ({ pageParam, signal }) => listKnowledgeVersions(id, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** One version with its text, once asked for (`version` set). */
export function useKnowledgeVersion(id: string, version: number | undefined) {
  return useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'version', id, version],
    queryFn: ({ signal }) => getKnowledgeVersion(id, version!, signal),
    enabled: version !== undefined,
  });
}

/** Going back: a copy of a version becomes the next one. */
export function useActivateKnowledgeVersion(id: string) {
  const refresh = useRefreshKnowledge();
  return useMutation({
    mutationFn: (version: number) => activateKnowledgeVersion(id, version),
    onSuccess: refresh,
  });
}

/**
 * What the AI would get for a question (`question` set). Another question asked while one is in
 * flight drops the earlier request (its signal): the answer shown is always the last question's.
 */
export function useKnowledgeSearch(question: KnowledgeQuestion | null) {
  return useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'search', question],
    queryFn: ({ signal }) => searchKnowledge(question!, signal),
    enabled: question !== null,
  });
}
