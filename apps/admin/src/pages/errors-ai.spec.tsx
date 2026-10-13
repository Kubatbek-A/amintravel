import type { AiFailure } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, CURSOR, ID, signedIn } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const failure = (overrides: Partial<AiFailure> = {}): AiFailure => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
  kind: 'run',
  conversationId: ID,
  customerName: 'Айгуль',
  model: 'gpt-6-luna',
  tool: null,
  code: 'model_unavailable',
  occurredAt: AT,
  ...overrides,
});

/** The failures of the AI in the «Ошибки» section (stage 4, part 5). */
describe('the failures of the AI in the «Ошибки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the failed passes and the errors of the tools, newest first, page by page', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/errors/summary', {
      status: 200,
      body: { suppliers: [], jobs: { total: 0, sources: [] } },
    });
    api.on('GET', '/errors/ai', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('before') === CURSOR
          ? {
              failures: [
                failure({
                  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
                  kind: 'tool',
                  model: null,
                  tool: 'search_tours',
                  code: 'supplier_unavailable',
                  customerName: null,
                }),
              ],
              nextBefore: null,
            }
          : { failures: [failure()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'AI' }));

    const table = await screen.findByRole('table', { name: 'Сбои AI' });
    const run = within(table).getByRole('row', { name: /model_unavailable/ });
    expect(within(run).getByText('Ход AI, модель gpt-6-luna')).toBeInTheDocument();
    expect(within(run).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/conversations/${ID}`,
    );
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    const tool = await within(table).findByRole('row', { name: /supplier_unavailable/ });
    expect(within(tool).getByText('Инструмент search_tours')).toBeInTheDocument();
    expect(within(tool).getByRole('link', { name: 'Открыть диалог' })).toBeInTheDocument();
  });
});
