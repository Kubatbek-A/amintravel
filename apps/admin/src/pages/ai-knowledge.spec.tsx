import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signedIn, STAFF } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import {
  ARTICLE_ID,
  knowledgeAdmin,
  OTHER_ARTICLE_ID,
  openKnowledge,
  summary,
} from '../test/knowledge.js';
import { renderApp } from '../test/render-app.js';

const lists = (api: FetchMock) => api.calls().filter((call) => call.route === 'GET /api/knowledge');
const params = (search: string) => Object.fromEntries(new URLSearchParams(search));

/** The list of the knowledge base in the «AI» section (stage 5, part 3). */
describe('the knowledge base of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads nothing of it until its tab opens, then lists the articles with language, tags, length and state', async () => {
    const api = knowledgeAdmin([
      summary(),
      summary({
        id: OTHER_ARTICLE_ID,
        title: 'Виза кыргызча',
        language: 'ky',
        tags: [],
        active: false,
        length: 1234,
      }),
    ]);
    const { user } = renderApp('/ai/prompts');
    await screen.findByText(/Правила агентства — первыми/);
    expect(lists(api)).toHaveLength(0);

    await user.click(screen.getByRole('link', { name: 'База знаний' }));

    const table = await screen.findByRole('table', { name: 'Статьи базы знаний' });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent('Виза в Шенген');
    expect(within(first!).getByText('Теги: виза, шенген')).toBeInTheDocument();
    expect(first).toHaveTextContent('Русский');
    expect(within(first!).getByText('Включена')).toBeInTheDocument();
    expect(second).toHaveTextContent('Кыргызский');
    expect(second).toHaveTextContent('1 234');
    expect(within(second!).getByText('Выключена')).toBeInTheDocument();
    expect(screen.getByText(/Цены туров сюда не пишите/)).toBeInTheDocument();
    expect(lists(api).map((call) => call.search)).toEqual(['']);
  });

  it('asks again once the typing stops, and for a language and a state', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge', (_init, url) => ({
      status: 200,
      body: { articles: url.search === '' ? [summary()] : [], nextBefore: null },
    }));
    const { user } = await openKnowledge();
    await screen.findByRole('table', { name: 'Статьи базы знаний' });

    await user.type(screen.getByRole('textbox', { name: 'Найти статью' }), 'виза');

    expect(
      await screen.findByText('Таких статей нет. Измените условия поиска.'),
    ).toBeInTheDocument();
    expect(lists(api).map((call) => params(call.search))).toEqual([{}, { q: 'виза' }]);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Язык' }), 'ky');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Состояние' }), 'off');

    await waitFor(() =>
      expect(params(lists(api).at(-1)!.search)).toEqual({
        q: 'виза',
        language: 'ky',
        active: 'false',
      }),
    );
  });

  it('shows the next page below the first', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge', (_init, url) =>
      url.searchParams.get('before') === ARTICLE_ID
        ? {
            status: 200,
            body: {
              articles: [summary({ id: OTHER_ARTICLE_ID, title: 'Оплата в рассрочку' })],
              nextBefore: null,
            },
          }
        : { status: 200, body: { articles: [summary()], nextBefore: ARTICLE_ID } },
    );
    const { user } = await openKnowledge();

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    expect(await screen.findByText('Оплата в рассрочку')).toBeInTheDocument();
    expect(screen.getByText('Виза в Шенген')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('with no articles yet, suggests the topics to begin with', async () => {
    knowledgeAdmin([]);
    const { user } = await openKnowledge();

    const empty = await screen.findByRole('region', { name: 'Статей пока нет' });
    for (const topic of [
      /^Визы:/,
      /^Документы:/,
      /^Оплата и рассрочка:/,
      /^Отмена и возврат:/,
      /^Страховка:/,
    ]) {
      expect(within(empty).getByText(topic)).toBeInTheDocument();
    }
    await user.click(within(empty).getByRole('button', { name: 'Написать первую статью' }));

    expect(await screen.findByRole('dialog', { name: 'Новая статья' })).toBeInTheDocument();
  });

  it('says the list did not load and asks again', async () => {
    const api = knowledgeAdmin();
    api.on('GET', '/knowledge', {
      status: 503,
      body: { statusCode: 503, code: 'SERVICE_UNAVAILABLE', message: 'Down' },
    });
    const { user } = await openKnowledge();

    expect(await screen.findByText('Что-то пошло не так. Повторите попытку.')).toBeInTheDocument();
    api.on('GET', '/knowledge', { status: 200, body: { articles: [summary()], nextBefore: null } });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('table', { name: 'Статьи базы знаний' })).toBeInTheDocument();
  });

  it('is not there for a manager, and nothing of it is asked for', async () => {
    const api = signedIn(STAFF);
    renderApp('/ai/knowledge');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'База знаний' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/knowledge'))).toBe(false);
  });
});
