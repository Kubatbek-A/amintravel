import { type PromptKey, PromptsErrorCode } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { isApiRequestError } from '../api/client.js';
import {
  activatePromptVersion,
  addPromptVersion,
  getAiToday,
  getPromptVersion,
  getUsage,
  listModels,
  listPrompts,
  listPromptVersions,
} from '../api/ai.js';

/** Cache keys of the «AI» section; a change of a prompt refreshes everything under PROMPTS_KEY. */
export const PROMPTS_KEY = ['prompts'] as const;
export const MODELS_KEY = ['models'] as const;
export const USAGE_KEY = ['usage'] as const;
/** Today of the AI: the section and the alert of the frame read it. */
export const AI_TODAY_KEY = ['usage', 'today'] as const;
/** The alert of the frame looks again this often; the live updates refresh it sooner. */
export const AI_TODAY_POLL_MS = 5 * 60_000;

export function usePrompts() {
  return useQuery({ queryKey: PROMPTS_KEY, queryFn: ({ signal }) => listPrompts(signal) });
}

/** The versions of a key page by page, newest first, while `enabled` (its history is open). */
export function usePromptVersions(key: PromptKey, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...PROMPTS_KEY, key, 'versions'],
    queryFn: ({ pageParam, signal }) => listPromptVersions(key, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    enabled,
  });
}

/** One version with its text, once asked for (`version` set). */
export function usePromptVersion(key: PromptKey, version: number | undefined) {
  return useQuery({
    queryKey: [...PROMPTS_KEY, key, 'version', version],
    queryFn: ({ signal }) => getPromptVersion(key, version!, signal),
    enabled: version !== undefined,
  });
}

function useRefreshPrompts() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: PROMPTS_KEY });
}

/**
 * A new version of a prompt from the text an edit started at `baseVersion`. Refused because another
 * administrator changed the prompt meanwhile — the prompts are read again, so the section shows the
 * text in force.
 */
export function useAddPromptVersion(key: PromptKey) {
  const refresh = useRefreshPrompts();
  return useMutation({
    mutationFn: ({ content, baseVersion }: { content: string; baseVersion: number | null }) =>
      addPromptVersion(key, content, baseVersion),
    onSuccess: refresh,
    onError: (error) => {
      if (isApiRequestError(error, PromptsErrorCode.changed)) refresh();
    },
  });
}

export function useActivatePromptVersion(key: PromptKey) {
  const refresh = useRefreshPrompts();
  return useMutation({
    mutationFn: (version: number) => activatePromptVersion(key, version),
    onSuccess: refresh,
  });
}

export function useModels() {
  return useQuery({
    queryKey: MODELS_KEY,
    queryFn: ({ signal }) => listModels(signal),
    // The list is code: it changes with a release only.
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** The days of Bishkek (UTC+6), the last `days` of them, today's included. */
export function lastDays(days: number, now = Date.now()): { from: string; to: string } {
  const BISHKEK_MS = 6 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const today = now + BISHKEK_MS;
  return {
    from: new Date(today - (days - 1) * DAY_MS).toISOString().slice(0, 10),
    to: new Date(today).toISOString().slice(0, 10),
  };
}

/** The costs by day: the server's last 30 days, or the last `days` (stage 9, part 2). */
export function useUsage(days?: number) {
  return useQuery({
    queryKey: [...USAGE_KEY, 'days', days ?? 'default'],
    queryFn: ({ signal }) => getUsage(signal, days === undefined ? undefined : lastDays(days)),
    placeholderData: keepPreviousData,
  });
}

/** Today of the AI, for an administrator (`enabled`): read now and then while a page is open. */
export function useAiToday(enabled: boolean) {
  return useQuery({
    queryKey: AI_TODAY_KEY,
    queryFn: ({ signal }) => getAiToday(signal),
    enabled,
    refetchInterval: AI_TODAY_POLL_MS,
  });
}
