import { KNOWLEDGE_CONTENT_MAX, KNOWLEDGE_TAGS_MAX, KnowledgeErrorCode } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock } from '../test/fetch-mock.js';
import { ARTICLE_ID, article, knowledgeAdmin, openKnowledge, summary } from '../test/knowledge.js';

const lists = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/knowledge').length;
const sent = (api: FetchMock, route: string) =>
  api.calls().find((call) => call.route === route)?.body;

/** An administrator opens the dialog of an article: a new one, or the article as it is now. */
async function openArticle(api: FetchMock, current = article()) {
  api.on('GET', `/knowledge/${ARTICLE_ID}`, { status: 200, body: current });
  const view = await openKnowledge();
  await view.user.click(
    await screen.findByRole('button', { name: `Изменить статью «${current.title}»` }),
  );
  const dialog = await screen.findByRole('dialog', { name: 'Изменить статью' });
  const content = await within(dialog).findByRole('textbox', { name: 'Текст статьи' });
  return {
    ...view,
    dialog,
    content,
    save: within(dialog).getByRole('button', { name: 'Сохранить' }),
  };
}

/** The article dialog of the knowledge base (stage 5, part 3). */
describe('the article dialog of the knowledge base', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes a new article: counts the characters and sends what was typed', async () => {
    const api = knowledgeAdmin([]);
    api.on('POST', '/knowledge', { status: 201, body: article({ version: 1 }) });
    const { user } = await openKnowledge();

    await user.click(await screen.findByRole('button', { name: 'Новая статья' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая статья' });
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    const content = within(dialog).getByRole('textbox', { name: 'Текст статьи' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription('Заполните заголовок и текст статьи');
    expect(content).toHaveAccessibleDescription(/^Символов: 0 из 10\s000$/);

    await user.type(within(dialog).getByRole('textbox', { name: 'Заголовок' }), 'Рассрочка');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Теги' }),
      'оплата, рассрочка, Оплата',
    );
    await user.type(content, 'Рассрочка на 3 месяца.');
    expect(content).toHaveAccessibleDescription(/^Символов: 22 из 10\s000$/);
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() =>
      expect(sent(api, 'POST /api/knowledge')).toEqual({
        title: 'Рассрочка',
        content: 'Рассрочка на 3 месяца.',
        language: 'ru',
        tags: ['оплата', 'рассрочка'],
        active: true,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(lists(api)).toBeGreaterThan(1));
  });

  it('names what is missing or too long and sends nothing', async () => {
    const api = knowledgeAdmin([]);
    const { user } = await openKnowledge();
    await user.click(await screen.findByRole('button', { name: 'Новая статья' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая статья' });
    const content = within(dialog).getByRole('textbox', { name: 'Текст статьи' });
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });

    await user.type(content, 'Текст');
    expect(within(dialog).queryByText('Введите заголовок')).not.toBeInTheDocument();
    await user.click(save);
    expect(within(dialog).getByText('Введите заголовок')).toBeInTheDocument();

    await user.click(content);
    await user.paste('т'.repeat(KNOWLEDGE_CONTENT_MAX));
    expect(within(dialog).getByText(/^Не длиннее 10\s000 символов/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('textbox', { name: 'Теги' }));
    await user.paste(Array.from({ length: KNOWLEDGE_TAGS_MAX + 1 }, (_, i) => `т${i}`).join(','));
    expect(within(dialog).getByText('Не больше 20 тегов')).toBeInTheDocument();
    await user.click(save);

    expect(api.calls().some((call) => call.route === 'POST /api/knowledge')).toBe(false);
  });

  it('opens an article as it is now and saves a change of it from its version', async () => {
    const api = knowledgeAdmin();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ version: 4 }) });
    const { user, dialog, content, save } = await openArticle(api);

    expect(content).toHaveValue('Шенгенскую визу оформляем за 15 дней.');
    expect(within(dialog).getByRole('textbox', { name: 'Заголовок' })).toHaveValue('Виза в Шенген');
    expect(within(dialog).getByRole('textbox', { name: 'Теги' })).toHaveValue('виза, шенген');
    expect(
      within(dialog).getByRole('checkbox', { name: 'Включена: AI находит эту статью' }),
    ).toBeChecked();
    expect(save).toBeDisabled();

    await user.type(content, ' Срочно — за 5 дней.');
    await user.click(save);

    await waitFor(() =>
      expect(sent(api, `PUT /api/knowledge/${ARTICLE_ID}`)).toEqual({
        title: 'Виза в Шенген',
        content: 'Шенгенскую визу оформляем за 15 дней. Срочно — за 5 дней.',
        language: 'ru',
        tags: ['виза', 'шенген'],
        active: true,
        baseVersion: 3,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says another administrator changed the article, keeps what was typed and reads the list again', async () => {
    const api = knowledgeAdmin();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, {
      status: 409,
      body: { statusCode: 409, code: KnowledgeErrorCode.changed, message: 'Changed' },
    });
    const { user, dialog, content, save } = await openArticle(api);
    const before = lists(api);

    await user.type(content, ' Срочно.');
    await user.click(save);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Статью изменили, пока вы её правили',
    );
    expect(save).toBeDisabled();
    expect(content).toHaveValue('Шенгенскую визу оформляем за 15 дней. Срочно.');
    await waitFor(() => expect(lists(api)).toBeGreaterThan(before));
  });

  it('keeps the dialog and what was typed when a click lands beside it', async () => {
    const api = knowledgeAdmin();
    const { user, dialog, content } = await openArticle(api);
    await user.type(content, ' Срочно.');

    await user.click(document.querySelector('.mantine-Modal-overlay')!);

    expect(dialog).toBeInTheDocument();
    expect(content).toHaveValue('Шенгенскую визу оформляем за 15 дней. Срочно.');
  });

  it('asks for Russian tags on an article in Kyrgyz', async () => {
    knowledgeAdmin([]);
    const { user } = await openKnowledge();
    await user.click(await screen.findByRole('button', { name: 'Новая статья' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая статья' });
    const tags = within(dialog).getByRole('textbox', { name: 'Теги' });
    expect(tags).toHaveAccessibleDescription(/^Через запятую: слова/);

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Язык статьи' }), 'ky');

    expect(tags).toHaveAccessibleDescription(/AI ищет русскими словами: добавьте .* русские теги/);
  });

  it('switches an article back on from its dialog', async () => {
    const api = knowledgeAdmin([summary({ active: false })]);
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article() });
    const { user, dialog, save } = await openArticle(api, article({ active: false }));
    const active = within(dialog).getByRole('checkbox', {
      name: 'Включена: AI находит эту статью',
    });
    expect(active).not.toBeChecked();

    await user.click(active);
    await user.click(save);

    await waitFor(() =>
      expect(sent(api, `PUT /api/knowledge/${ARTICLE_ID}`)).toMatchObject({
        active: true,
        baseVersion: 3,
      }),
    );
  });
});
