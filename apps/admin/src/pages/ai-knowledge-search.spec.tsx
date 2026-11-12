import type { KnowledgeSearchResponse } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock, MockResponse } from '../test/fetch-mock.js';
import { ARTICLE_ID, knowledgeAdmin, openKnowledge } from '../test/knowledge.js';

const FOUND: KnowledgeSearchResponse = {
  status: 'found',
  articles: [
    {
      id: ARTICLE_ID,
      title: 'Виза в Шенген',
      content: 'Шенгенскую визу оформляем за 15 дней.',
      updated: '2026-10-14',
    },
  ],
};
const searches = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/knowledge/search');

/** The tab open, its «Проверить поиск» found. */
async function openCheck() {
  const view = await openKnowledge();
  const check = await screen.findByRole('region', { name: 'Проверить поиск' });
  // The block is folded until it is asked for (stage 9, part 2).
  await view.user.click(within(check).getByRole('button', { name: 'Проверить поиск' }));
  return {
    ...view,
    check,
    question: within(check).getByRole('textbox', { name: 'Вопрос клиента' }),
    run: within(check).getByRole('button', { name: 'Проверить' }),
  };
}

/** «Проверить поиск»: what the AI would get for a question (stage 5, part 3). */
describe('the search check of the knowledge base', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows exactly what the AI would get for a question, in the customer’s language', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge/search', { status: 200, body: FOUND });
    const { user, check, question, run } = await openCheck();

    await user.type(question, '  нужна ли виза в Испанию ');
    await user.selectOptions(within(check).getByRole('combobox', { name: 'Язык клиента' }), 'ky');
    await user.click(run);

    const found = await within(check).findByRole('article', { name: 'Виза в Шенген' });
    expect(within(check).getByRole('status')).toHaveTextContent(
      'Найдено статей: 1. AI получит их так:',
    );
    expect(within(found).getByText('Изменена 14 окт. 2026 г.')).toBeInTheDocument();
    expect(
      within(found).getByRole('region', { name: 'Текст статьи «Виза в Шенген» для AI' }),
    ).toHaveTextContent('Шенгенскую визу оформляем за 15 дней.');
    expect(Object.fromEntries(new URLSearchParams(searches(api)[0]!.search))).toEqual({
      q: 'нужна ли виза в Испанию',
      language: 'ky',
    });
  });

  it('says nothing was found, with the answer the AI gets', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge/search', {
      status: 200,
      body: {
        status: 'not_found',
        articles: [],
        message: 'В базе знаний ответа нет. Не придумывай ответ.',
      },
    });
    const { user, check, question, run } = await openCheck();

    await user.type(question, 'рассрочка');
    await user.click(run);

    expect(await within(check).findByRole('status')).toHaveTextContent(
      'Ничего не найдено. AI получит такой ответ:',
    );
    expect(within(check).getByRole('region', { name: 'Ответ для AI' })).toHaveTextContent(
      'В базе знаний ответа нет. Не придумывай ответ.',
    );
  });

  it('drops a question still in flight once another is asked', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge/search', (_init, url) =>
      url.searchParams.get('q') === 'виза'
        ? new Promise<MockResponse>(() => {})
        : { status: 200, body: FOUND },
    );
    const { user, check, question, run } = await openCheck();

    await user.type(question, 'виза');
    await user.click(run);
    await user.clear(question);
    await user.type(question, 'шенген');
    await user.click(run);

    expect(
      await within(check).findByRole('article', { name: 'Виза в Шенген' }),
    ).toBeInTheDocument();
    const [first, second] = searches(api);
    expect(first!.init.signal?.aborted).toBe(true);
    expect(second!.init.signal?.aborted).toBe(false);
  });

  it('asks for a question before searching', async () => {
    const api = knowledgeAdmin();
    const { user, check, run } = await openCheck();

    await user.click(run);

    expect(within(check).getByText('Введите вопрос')).toBeInTheDocument();
    expect(searches(api)).toHaveLength(0);
  });
});
