import {
  type AiModelListResponse,
  AiModelListResponseSchema,
  type AiToday,
  AiTodaySchema,
  type PromptKey,
  type PromptListResponse,
  PromptListResponseSchema,
  type PromptVersion,
  PromptVersionSchema,
  type PromptVersionsResponse,
  PromptVersionsResponseSchema,
  type UsageResponse,
  UsageResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The «AI» section (stage 4, part 5): administrators only — the prompts with their versions, the
 * models with their prices, and what the AI costs.
 */

export function listPrompts(signal?: AbortSignal): Promise<PromptListResponse> {
  return apiRequest('/prompts', { schema: PromptListResponseSchema, signal });
}

/** A page of the versions of a key, newest first; `before`: the previous `nextBefore`. */
export function listPromptVersions(
  key: PromptKey,
  before: number | undefined,
  signal?: AbortSignal,
): Promise<PromptVersionsResponse> {
  const query = before === undefined ? '' : `?before=${before}`;
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions${query}`, {
    schema: PromptVersionsResponseSchema,
    signal,
  });
}

export function getPromptVersion(
  key: PromptKey,
  version: number,
  signal?: AbortSignal,
): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions/${version}`, {
    schema: PromptVersionSchema,
    signal,
  });
}

/**
 * A new version of the prompt, made the active one at once; `baseVersion` — the active version the
 * edit started from (null: none). Refused (409, PromptsErrorCode.changed) when another
 * administrator changed the prompt meanwhile; an unchanged text answers with the active version.
 */
export function addPromptVersion(
  key: PromptKey,
  content: string,
  baseVersion: number | null,
): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions`, {
    method: 'POST',
    body: { content, baseVersion },
    schema: PromptVersionSchema,
  });
}

/** Going back: an earlier version becomes the active one. */
export function activatePromptVersion(key: PromptKey, version: number): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/activate`, {
    method: 'POST',
    body: { version },
    schema: PromptVersionSchema,
  });
}

export function listModels(signal?: AbortSignal): Promise<AiModelListResponse> {
  return apiRequest('/models', { schema: AiModelListResponseSchema, signal });
}

/** The costs of the last 30 days by day and model. */
/** The costs of the days from `range.from` to `range.to`; without a range — the server's 30. */
export function getUsage(
  signal?: AbortSignal,
  range?: { from: string; to: string },
): Promise<UsageResponse> {
  const query = range === undefined ? '' : `?from=${range.from}&to=${range.to}`;
  return apiRequest(`/usage${query}`, { schema: UsageResponseSchema, signal });
}

/** Today against the daily limit, and the conversations the AI left waiting. */
export function getAiToday(signal?: AbortSignal): Promise<AiToday> {
  return apiRequest('/usage/today', { schema: AiTodaySchema, signal });
}
