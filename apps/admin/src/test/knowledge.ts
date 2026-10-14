import type {
  KnowledgeArticle,
  KnowledgeArticleSummary,
  KnowledgeVersionSummary,
} from '@amin/contracts';
import { screen } from '@testing-library/react';
import { AT, signedIn } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';
import { MANAGER, renderApp } from './render-app.js';

/*
 * What the tests of the knowledge base share (stage 5, part 3): articles and versions as the API
 * gives them, an administrator in the «AI» section, the tab of the knowledge base open.
 */

export const ARTICLE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a01';
export const OTHER_ARTICLE_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a02';

export const summary = (
  overrides: Partial<KnowledgeArticleSummary> = {},
): KnowledgeArticleSummary => ({
  id: ARTICLE_ID,
  active: true,
  language: 'ru',
  tags: ['виза', 'шенген'],
  title: 'Виза в Шенген',
  version: 3,
  length: 37,
  updatedAt: AT,
  ...overrides,
});

export const article = (overrides: Partial<KnowledgeArticle> = {}): KnowledgeArticle => ({
  ...summary(),
  content: 'Шенгенскую визу оформляем за 15 дней.',
  createdAt: AT,
  ...overrides,
});

export const versionOf = (
  version: number,
  overrides: Partial<KnowledgeVersionSummary> = {},
): KnowledgeVersionSummary => ({
  version,
  language: 'ru',
  tags: ['виза'],
  title: 'Виза в Шенген',
  length: 37,
  restoredFrom: null,
  createdAt: AT,
  createdBy: 'Анна',
  ...overrides,
});

/** An administrator in the «AI» section; the list of the knowledge base answers with `articles`. */
export function knowledgeAdmin(articles: KnowledgeArticleSummary[] = [summary()]): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', { status: 200, body: { prompts: [] } });
  api.on('GET', '/usage/today', {
    status: 200,
    body: {
      date: '2026-10-14',
      enabled: true,
      model: 'gpt-6-luna',
      effort: 'low',
      spentUsd: 0,
      dailyBudgetUsd: 5,
      budgetSpent: false,
      waiting: { noKey: 0, budget: 0 },
    },
  });
  api.on('GET', '/knowledge', { status: 200, body: { articles, nextBefore: null } });
  return api;
}

/** The panel at «AI» with the tab of the knowledge base open. */
export async function openKnowledge() {
  const view = renderApp('/ai');
  await view.user.click(await screen.findByRole('tab', { name: 'База знаний' }));
  return view;
}
