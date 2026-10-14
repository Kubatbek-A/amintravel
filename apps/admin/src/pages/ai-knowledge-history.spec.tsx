import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock } from '../test/fetch-mock.js';
import {
  ARTICLE_ID,
  article,
  knowledgeAdmin,
  OTHER_ARTICLE_ID,
  openKnowledge,
  summary,
  versionOf,
} from '../test/knowledge.js';

const VERSIONS = `GET /api/knowledge/${ARTICLE_ID}/versions`;
const reads = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route).length;

/** Three versions of the article: the third a copy of the first, the second by a removed account. */
function withHistory(api: FetchMock): void {
  api.on('GET', `/knowledge/${ARTICLE_ID}/versions`, {
    status: 200,
    body: {
      versions: [
        versionOf(3, { restoredFrom: 1 }),
        versionOf(2, { createdBy: null, title: 'Шенген: виза', tags: [] }),
        versionOf(1),
      ],
      nextBefore: null,
    },
  });
}

/** The history dialog of an article open. */
async function openHistory(api: FetchMock) {
  withHistory(api);
  const view = await openKnowledge();
  await view.user.click(
    await screen.findByRole('button', { name: 'История статьи «Виза в Шенген»' }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'История: Виза в Шенген' });
  return { ...view, dialog };
}

/** The history, the way back and switching off of an article (stage 5, part 3). */
describe('the history of an article of the knowledge base', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the versions, the current one first, a copy named as such, and shows the text of one', async () => {
    const api = knowledgeAdmin();
    api.on('GET', `/knowledge/${ARTICLE_ID}/versions/2`, {
      status: 200,
      body: {
        ...versionOf(2, { createdBy: null, title: 'Шенген: виза', tags: [] }),
        content: 'Визу оформляем за 10 дней.',
      },
    });
    const { user, dialog } = await openHistory(api);

    const table = await within(dialog).findByRole('table', { name: 'Версии статьи' });
    const [, third, second, first] = within(table).getAllByRole('row');
    expect(third).toHaveTextContent('3 (копия версии 1)');
    expect(within(third!).getByText('Действует')).toBeInTheDocument();
    expect(
      within(third!).queryByRole('button', { name: 'Вернуть версию 3' }),
    ).not.toBeInTheDocument();
    expect(second).toHaveTextContent('удалённая учётная запись');
    expect(within(first!).getByRole('button', { name: 'Вернуть версию 1' })).toBeInTheDocument();

    await user.click(within(second!).getByRole('button', { name: 'Показать версию 2' }));

    expect(await within(dialog).findByRole('region', { name: 'Версия 2' })).toHaveTextContent(
      'Визу оформляем за 10 дней.',
    );
    expect(within(dialog).getByText('Русский · Тегов нет')).toBeInTheDocument();
  });

  it('goes back to a version after asking, and reads the history again', async () => {
    const api = knowledgeAdmin();
    api.on('GET', `/knowledge/${ARTICLE_ID}/versions/1`, {
      status: 200,
      body: { ...versionOf(1), content: 'Визу оформляем за 20 дней.' },
    });
    api.on('POST', `/knowledge/${ARTICLE_ID}/activate`, {
      status: 200,
      body: article({ version: 4 }),
    });
    const { user, dialog } = await openHistory(api);

    await user.click(await within(dialog).findByRole('button', { name: 'Вернуть версию 1' }));
    expect(within(dialog).getByText(/Её копия станет новой версией статьи/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Да, вернуть' })).toHaveFocus();
    expect(await within(dialog).findByRole('heading', { name: 'Версия 1' })).toBeInTheDocument();
    const before = reads(api, VERSIONS);
    await user.click(within(dialog).getByRole('button', { name: 'Да, вернуть' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api/knowledge/${ARTICLE_ID}/activate`)
          ?.body,
      ).toEqual({ version: 1 }),
    );
    await waitFor(() => expect(reads(api, VERSIONS)).toBeGreaterThan(before));
    await waitFor(() =>
      expect(within(dialog).queryByText(/Её копия станет/)).not.toBeInTheDocument(),
    );
  });

  it('does not promise that the AI finds a switched-off article after going back', async () => {
    const api = knowledgeAdmin([summary({ active: false })]);
    const { user, dialog } = await openHistory(api);

    await user.click(await within(dialog).findByRole('button', { name: 'Вернуть версию 1' }));

    expect(
      within(dialog).getByText(/Статья выключена: AI найдёт её, когда её включат/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/AI сразу начнёт находить/)).not.toBeInTheDocument();
  });

  it('says the history did not load and asks again', async () => {
    const api = knowledgeAdmin();
    api.on('GET', `/knowledge/${ARTICLE_ID}/versions`, {
      status: 503,
      body: { statusCode: 503, code: 'SERVICE_UNAVAILABLE', message: 'Down' },
    });
    const { user } = await openKnowledge();
    await user.click(await screen.findByRole('button', { name: 'История статьи «Виза в Шенген»' }));
    const dialog = await screen.findByRole('dialog', { name: 'История: Виза в Шенген' });
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    withHistory(api);

    await user.click(within(dialog).getByRole('button', { name: 'Повторить' }));

    expect(await within(dialog).findByRole('table', { name: 'Версии статьи' })).toBeInTheDocument();
  });

  it('switches a switched-on article off after asking', async () => {
    const api = knowledgeAdmin([
      summary(),
      summary({ id: OTHER_ARTICLE_ID, title: 'Старая виза', active: false }),
    ]);
    api.on('DELETE', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ active: false }) });
    const { user } = await openKnowledge();
    const disable = await screen.findByRole('button', {
      name: 'Выключить статью «Виза в Шенген»',
    });
    expect(
      screen.queryByRole('button', { name: 'Выключить статью «Старая виза»' }),
    ).not.toBeInTheDocument();
    const before = reads(api, 'GET /api/knowledge');

    await user.click(disable);
    const dialog = await screen.findByRole('dialog', { name: 'Выключить статью?' });
    expect(dialog).toHaveTextContent('AI перестанет находить «Виза в Шенген»');
    await user.click(within(dialog).getByRole('button', { name: 'Да, выключить' }));

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === `DELETE /api/knowledge/${ARTICLE_ID}`)).toBe(
        true,
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(reads(api, 'GET /api/knowledge')).toBeGreaterThan(before));
  });
});
