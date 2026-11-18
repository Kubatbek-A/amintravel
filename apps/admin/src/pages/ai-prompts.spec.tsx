import { PROMPT_KEYS, type PromptSummary, PromptsErrorCode } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const prompt = (key: (typeof PROMPT_KEYS)[number]): PromptSummary => ({
  key,
  versions: 1,
  active: {
    key,
    version: 1,
    active: true,
    content: `Текст ${key}`,
    length: `Текст ${key}`.length,
    createdAt: AT,
    createdBy: null,
  },
});

/** An administrator in the «AI» section, with the prompts it reads. */
function admin(): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', {
    status: 200,
    body: { prompts: PROMPT_KEYS.map((key) => prompt(key)) },
  });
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
  return api;
}

/** The prompts of the «AI» section as the owner edits them (stage 5, part 1). */
describe('the prompts of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names every prompt plainly, numbered in the order of the request, the service texts apart', async () => {
    admin();
    renderApp('/ai/prompts');

    const agency = await screen.findByRole('region', { name: 'Правила агентства' });
    expect(
      screen.getAllByRole('region').map((region) => region.getAttribute('aria-label')),
    ).toEqual([
      // The agency's own rules first, so the owner finds them (stage 5, part 1); not numbered: in the
      // request they come after the six numbered parts (stage 10, part 12: the handoff the third).
      'Правила агентства',
      'Роль и тон',
      'Правила продаж',
      'Когда передавать менеджеру',
      'Стиль ответа',
      'Правила WhatsApp',
      'Правила Instagram',
      'Приветствие',
      'Сообщение о передаче менеджеру',
      'После заявки',
    ]);
    expect(within(agency).queryByText('7')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Правила Instagram' })).getByText('6'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Когда передавать менеджеру' })).getByText('3'),
    ).toBeInTheDocument();
    expect(within(agency).getAllByText('В каждом запросе').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Служебные тексты' })).toBeInTheDocument();
    expect(within(agency).getByText(/адрес офиса, часы работы/)).toBeInTheDocument();
    expect(within(agency).getByText(/Цены туров сюда не пишите/)).toBeInTheDocument();
    expect(within(agency).getByText('Ключ: system.agency')).toBeInTheDocument();
    expect(within(agency).getByText('Текст system.agency')).toBeInTheDocument();
    const role = screen.getByRole('region', { name: 'Роль и тон' });
    expect(within(role).getByText('Ключ: system.role')).toBeInTheDocument();
    expect(screen.getByText(/здесь не меняются/)).toBeInTheDocument();
  });

  it('offers to save a changed text only, and sends the version the edit started from', async () => {
    const api = admin();
    api.on('POST', '/prompts/system.agency/versions', {
      status: 201,
      body: { ...prompt('system.agency').active, version: 2, content: 'Офис в Бишкеке.' },
    });
    const { user } = renderApp('/ai');
    const agency = await screen.findByRole('region', { name: 'Правила агентства' });

    await user.click(within(agency).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить: Правила агентства' });
    const save = within(dialog).getByRole('button', { name: 'Сохранить новую версию' });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription('Текст не изменён');
    expect(within(dialog).getByText('Текст не изменён')).toBeInTheDocument();
    expect(within(dialog).getByText(/адрес офиса, часы работы/)).toBeInTheDocument();

    const text = within(dialog).getByRole('textbox', { name: 'Текст' });
    await user.clear(text);
    await user.type(text, 'Офис в Бишкеке.');
    expect(save).toBeEnabled();
    expect(within(dialog).queryByText('Текст не изменён')).not.toBeInTheDocument();
    await user.click(save);

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/prompts/system.agency/versions')?.body,
      ).toEqual({ content: 'Офис в Бишкеке.', baseVersion: 1 }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says another administrator changed the text, keeps what was typed and reads the prompts again', async () => {
    const api = admin();
    api.on('POST', '/prompts/system.agency/versions', {
      status: 409,
      body: { statusCode: 409, code: PromptsErrorCode.changed, message: 'Changed' },
    });
    const { user } = renderApp('/ai');
    const agency = await screen.findByRole('region', { name: 'Правила агентства' });
    const reads = () => api.calls().filter((call) => call.route === 'GET /api/prompts').length;
    const before = reads();

    await user.click(within(agency).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить: Правила агентства' });
    const text = within(dialog).getByRole('textbox', { name: 'Текст' });
    await user.type(text, ' Рассрочки нет.');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить новую версию' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Текст изменили, пока вы его правили',
    );
    expect(within(dialog).getByRole('button', { name: 'Сохранить новую версию' })).toBeDisabled();
    expect(text).toHaveValue('Текст system.agency Рассрочки нет.');
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });
});
