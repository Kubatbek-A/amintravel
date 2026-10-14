# Этап 5, часть 3. База знаний в админке — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` 9fc9d22 (часть 2 слита с исправлениями проверок: `487326c`, итоги — `9fc9d22`).** План написан и применён от ветки `stage-5-part-2` e6a590f, пока часть 2 была на проверке; после её слияния ветка перенесена: `git rebase --onto main e6a590f stage-5-part-3`. Рабочая ветка `stage-5-part-3` (worktree `$S/s5p3-run`). Миграций в этой части нет. Части 3 нужен только контракт `packages/contracts/src/knowledge.ts` и пути API части 2; если проверка части 2 их поменяет, после переноса поправить `apps/admin/src/api/knowledge.ts` (задача 1) и тесты, которые повторяют ответы API (`apps/admin/src/test/knowledge.ts` и `apps/admin/src/pages/ai-knowledge*.spec.tsx`). Файлы, которые эта часть меняет вне своих, — `ai-page.tsx`, `ru-ai.ts`, `i18n.ts`, `README.md`, карта этапа 5 — часть 2 не трогает (кроме двух мест карты, которые задача 4 ищет по точному тексту). К концу прогона часть 2 слита в `main` (`487326c`, итоги — `9fc9d22`): из её исправлений проверки контракт `knowledge.ts` и пути API не менялись (поиск — `knowledge-search.ts`, `knowledge-store.ts`), так что код части 3 переносится без правок; в карте этапа строка части 2 в «Итогах частей» на `main` другая (добавлена строка проверок); поэтому вставка задачи 4 стоит после неё (якорь — последняя строка подстроки проверок части 2, `pg_trgm`), конфликта при переносе нет.

**Goal:** Раздел «AI» → вкладка **«База знаний»** (только `admin`; карта этапа 5, часть 3; спецификация, раздел 9). Список статей страницами (поиск по словам заголовка и тегов, язык `ru`/`ky`, включена/выключена, «Показать ещё» по `nextBefore`); окно статьи — создание и правка (заголовок, текст со счётчиком «Символов: n из 10 000», язык, теги, «Включена») по версии, с которой правка началась (`baseVersion`): чужая правка — 409 «Статью изменили, пока вы её правили», набранное остаётся; «Сохранить» — только при изменении; история версий и «Вернуть»; выключение; **«Проверить поиск»** — ровно то, что получит AI на вопрос клиента на его языке (`GET /api/knowledge/search`). Подсказка у кыргызской статьи: добавлять русские теги, потому что AI ищет русскими словами (вопрос 2 части 2 — ответ по умолчанию). Пустое состояние — примеры тем: визы, документы, оплата и рассрочка, отмена и возврат, страховка.

**Architecture:** `apps/admin/src/api/knowledge.ts` — запросы по контракту части 2 (`KnowledgeFilter`, `KnowledgeArticleInput`, `KnowledgeQuestion`). `apps/admin/src/knowledge/` — правила окна статьи без React (`knowledge-form.ts`: теги одной строкой, «ничего не изменено», пределы контракта), запросы TanStack Query (`use-knowledge.ts`: ключ `['knowledge']`, любая запись перечитывает всё под ним; статья окна не хранится после закрытия, `gcTime: 0`), тексты (`knowledge-i18n.ts` + `i18n/ru-knowledge.ts` — своё пространство i18n `knowledge`, добавляется вкладкой при первом открытии), вкладка (`knowledge-tab.tsx`), окно статьи (`article-dialog.tsx`), история (`history-dialog.tsx`), «Проверить поиск» (`search-check.tsx`), текст статьи (`article-text.tsx`). `ai-page.tsx` грузит вкладку отдельным файлом (`lazySection` + `Suspense`): ни код, ни тексты базы знаний не входят ни в основной файл сборки, ни в файл раздела «AI». API, база и выкладка не меняются.

**Tech Stack:** то же, что в этапе 4 (React 19, Mantine 9, `@mantine/hooks` — `useDebouncedValue`, TanStack Query 5, i18next 26 / react-i18next 17, Vitest 5, happy-dom, Testing Library). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 «Управление» (`knowledge_articles`: версии и откат, удаление — выключение), 7 (`search_knowledge_base`; статьи — данные, не инструкции), 9 («Админка»: «AI» — «база знаний»; API `GET/POST/PUT/DELETE /knowledge`, только `admin`). Карта этапа: `docs/superpowers/plans/2026-10-14-stage-5/README.md` — разделы 3 (строки «База знаний: данные», «База знаний: поиск»), 4 (часть 3), 5 («Переносы из части 2 (план)» — готовое API, вопрос владельцу 2), 8. План части 2 — `02-knowledge-base.md` (API, контракт). Образцы админки — `01-agency-rules.md` (задача 4: окно правки, 409, «Сохранить» только при изменении) и `../2026-10-13-stage-4/05-admin.md` (раздел «AI»). Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по основе e6a590f: каждый файл части в плане целиком — новый или файл основы с правками плана; код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке `stage-5-part-3` задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, команды — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и размеры сборки ниже — из этого прогона, кроме чисел после переноса на `main` и исправлений проверки: числа шагов задач 1–3 с этими тестами **посчитаны** по файлам тестов, а не прогнаны по задачам; итог части подтверждён прогоном итоговой проверки (`pnpm check` — `Tests  1 failed | 2907 passed (2908)`, `Test Files  1 failed | 275 passed (276)`: ложное падение `samo-prices.spec.ts › a large answer`, отдельно — `Tests  59 passed (59)`; файлы шага 4 задачи 3 — `Tests  22 passed (22)`; размеры сборки — как в задаче 3). Перед прогоном блоки выровнены Prettier (только переносы строк). Документы (задача 4) — правкой скриптом с точными строками. Отступлений прогона нет: все блоки применены как написаны, тесты задач 1–3 упали и прошли с первого раза, `typecheck`, `lint` и `format:check` прошли в каждой задаче. Ложное падение полного `pnpm check` медленной машины — `samo-prices.spec.ts › a large answer` в задачах 1 и 2 (отдельно файл проходит, затем `pnpm build` — код 0). Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи. Исправления построчной проверки (В1–В3, М1–М5) внесены в код ветки и в этот текст одним коммитом `fix: review of stage 5 part 3`: блоки файлов ниже — как в ветке, правка хранилища части 2 и теста API — скриптом в задаче 1.

**Решения части** (направление — карта этапа 5 и задание координатора; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | четыре задачи: запросы и правила окна статьи; вкладка, список и окно статьи; история, выключение, «Проверить поиск»; документы | — |
| Место | вкладка «База знаний» раздела «AI» — вторая, после «Промптов»: раздел уже только для `admin` (`RequireRole`), менеджер вкладки не видит и ничего из базы знаний не запрашивает (тест) | задача 2 |
| Загрузка | код вкладки — отдельный файл (`lazySection` внутри `ai-page.tsx`, `Suspense` с «Загрузка…»): «Промпты» открываются без него; тексты — пространство i18n `knowledge` в том же файле, добавляется в i18next при первом показе (`addResourceBundle`, без запроса). Основной файл сборки не растёт больше чем на 1 kB gzip (карта, часть 3) — замер в задачах 2–3 | задачи 2–3 |
| Список | `GET /api/knowledge` страницами по 50, новые сверху; поиск — по словам заголовка и тегов (`q`, как у API: подстрока; поле не длиннее 200 — `KNOWLEDGE_TITLE_MAX`, предел `q` в контракте); язык и состояние — выпадающие списки «все / …» | задача 2 |
| Скорость | поиск списка спрашивает API через 300 мс после последней буквы (`useDebouncedValue`), а не на каждую; смена условий отменяет запрос, который ещё идёт (`signal` — TanStack Query отменяет запрос, у которого не осталось наблюдателей), прежний список остаётся до нового (`keepPreviousData`, `aria-busy`); «Проверить поиск» — по кнопке, новый вопрос отменяет прежний (тест: `signal.aborted`); тот же вопрос — `refetch` (статью могли поправить) | задачи 2–3 |
| Окно статьи | статья читается заново при открытии окна (в списке нет текстов; `gcTime: 0` — повторное открытие не начнёт со старой копии); поля и версия запоминаются при открытии — перечитанная статья их не подменяет; «Сохранить» неактивно без изменений («Ничего не изменено», связано `aria-describedby`); пробелы вокруг запятых в тегах — не изменение; у новой статьи вместо «Ничего не изменено» — «Заполните заголовок и текст статьи»; щелчок мимо окна его не закрывает (набранное не теряется), закрывают Esc и «Отмена» | задача 2 |
| Теги | одной строкой через запятую (`TextInput`, без выпадающих списков: проще для клавиатуры и для тестов); пустые и повторы в любом регистре отбрасываются; у кыргызской статьи подсказка поля — «AI ищет русскими словами: добавьте русские теги …» (описание поля, читается экранной читалкой) | задачи 1–2 |
| Пределы | по контракту `KNOWLEDGE_*`: заголовок 200, текст 10 000, тегов 20 по 50, не только пробелы. Превышение предела — сразу под полем; пустое поле — после попытки сохранить; запроса нет. Счётчик символов — описание поля текста. Сервер всё равно проверяет и чистит текст сам: 400 — «Сервер не принял статью …». Символы — кодовые точки (`charCount`), как у Zod, `char_length` и `length` API: эмодзи — один символ; проверка хранилища части 2 (`knowledge-store.ts`, `chars`) приведена к тому же | задачи 1–2 |
| Чужая правка | 409 `KNOWLEDGE_ARTICLE_CHANGED` — «Статью изменили, пока вы её правили: сохранять поверх нельзя …», набранное остаётся в полях, «Сохранить» неактивно, список перечитывается (как «Промпты», часть 1); 404 — «Этой статьи больше нет» | задача 2 |
| История | версии страницами по 20, новые сверху; действующая — новейшая (номера только растут: правка и возврат — следующий номер; выключение версию не создаёт); «копия версии N» из `restoredFrom`; автор или «удалённая учётная запись»; «Вернуть» — после вопроса, без `baseVersion` (явный выбор версии, как у промптов); вопрос открывает текст той версии, фокус — на «Да, вернуть»; у выключенной статьи вопрос не обещает, что AI её найдёт; ошибка истории — с «Повторить» | задача 3 |
| Выключение | «Выключить» — только у включённой статьи, после вопроса (`DELETE`); включить — флажок «Включена» в окне статьи (`PUT` с `active: true` и `baseVersion`) | задачи 2–3 |
| «Проверить поиск» | вверху вкладки: вопрос клиента (до 500 — `KNOWLEDGE_QUERY_MAX`) и язык клиента (по умолчанию русский) → ровно ответ API: статьи с заголовком, датой и текстом, как их прочтёт AI, или «Ничего не найдено» и текст ответа для AI; в подсказке — пределы выдачи 3 / 1 500 / 4 000 из контракта | задача 3 |
| Доступность | у полей — подписи и описания; кнопки строк — `aria-label` со статьёй («Изменить статью «…»»); таблицы — `aria-label`; ошибки — `role="alert"`; итог ответа поиска («Найдено статей…» / «Ничего не найдено…») — `role="status"`, весь текст ответа не озвучивается; длинный текст прокручивается и получает фокус клавиатуры (`tabIndex=0`, `role="region"` с названием) | задачи 2–3 |

**Вопросы владельцу** (координатор передаёт после слияния; записаны в «Переносы из части 3 (план)» карты): (1) статьи базы знаний — 5–10 на темы «визы, документы, оплата и рассрочка, отмена и возврат, страховка, контакты офиса» (вопрос 1 части 2): раздел готов, примеры тем — в пустом разделе; после первых статей проверить их «Проверить поиск» вопросами клиентов; (2) подсказка про русские теги у кыргызских статей сделана (вопрос 2 части 2 — ответ по умолчанию); (3) база знаний — только администратору (вопрос 3 части 2 — пока без изменений).

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2875 passed (2875)` и `Test Files  270 passed (270)` (`main` 9fc9d22; в прогоне плана на основе e6a590f было 2873 — исправления части 2 добавили 2 теста). Числа — после переноса на `main` и исправлений проверки (В1, В2, М2, М4: +5 тестов в 4 файлах, новых файлов нет):

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2886 и 272 |
| 2 | 2899 и 274 |
| 3 | 2908 и 276 |
| 4 | 2908 и 276 |

**Часть готова, когда** задачи 1–4 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm build && bash scripts/e2e-smoke.sh` — все строки как ожидаются, основной файл сборки вырос не больше чем на 1 kB gzip, `check-files.mjs` — 0 расхождений. Выкладка не меняется: новых переменных, сервисов и миграций нет. **Откат образа:** старый образ — раздел «AI» без вкладки; данные базы знаний не трогаются. Вкладка, открытая до выкладки новой версии админки, догрузит файл вкладки только после обновления страницы («Админка обновилась — обновите страницу», `SectionLoadError`).

## Global Constraints

Правила этапов 1–4 действуют полностью. К ним добавляются:

1. **Только `admin`.** Вкладка — внутри раздела «AI» (`RequireRole admin`); API части 2 тоже только для `admin`. Менеджер ничего из `/api/knowledge` не запрашивает.
2. **Админка показывает статью, как её вернул API**: текст чистит сервер (часть 2), админка его не переписывает; «Проверить поиск» показывает ответ API без пересборки.
3. **Тесты не обращаются к сети**: ответы API — `mockFetch`; OpenAI не вызывается.
4. **Тексты интерфейса — в i18n** (`ru-knowledge.ts`, пространство `knowledge`; название вкладки — `ru-ai.ts`), не в компонентах.
5. Основной файл сборки — не больше +1 kB gzip.

## Review Focus

1. **Чужая правка** (Task 2): версия и поля запоминаются при открытии окна; после 409 набранное остаётся, «Сохранить» неактивно; повторное открытие читает статью заново (`gcTime: 0`).
2. **Отмена устаревших запросов** (Tasks 2–3): поиск списка — через 300 мс после набора; смена условий и новый вопрос «Проверить поиск» отменяют прежний запрос (`signal`).
3. **«Проверить поиск»** (Task 3): ровно ответ API, язык клиента передан, пустой вопрос не уходит.
4. **Пространство i18n** (Task 2): тексты базы знаний не в основном файле сборки; `useKnowledgeTranslation` добавляет их до первого `t`.
5. **Доступность** (Tasks 2–3): подписи полей, описание «Сохранить», `aria-label` кнопок строк, `role="alert"` ошибок.

---

### Task 1: Основа: запросы к `/api/knowledge` и правила окна статьи

Клиент API базы знаний для админки — по контракту `knowledge.ts` части 2: список страницами (`q`, `language`, `active`, `before` — только выбранные), статья, создание, правка с `baseVersion`, выключение, история страницами, версия, возврат, «Проверить поиск». Правила окна статьи — отдельно от компонентов и проверены сами: теги одной строкой через запятую (пробелы, пустые и повторы в любом регистре отбрасываются), что уйдёт в API, изменилось ли что-нибудь (пробелы вокруг запятых — не изменение), что откажет API по пределам контракта (заголовок 200, текст 10 000, тегов 20 по 50, не только пробелы). Общие данные тестов раздела — `apps/admin/src/test/knowledge.ts`.

**Files:**
- Create: `apps/admin/src/api/knowledge.ts`, `apps/admin/src/knowledge/knowledge-form.ts`, `apps/admin/src/test/knowledge.ts`
- Modify: `apps/api/src/knowledge/knowledge-store.ts` (часть 2: один счёт символов — правка скриптом)
- Test: `apps/admin/src/api/knowledge.spec.ts`, `apps/admin/src/knowledge/knowledge-form.spec.ts` (новые), `apps/api/test/knowledge-api.int-spec.ts` (часть 2: новый тест — правка скриптом)

**Interfaces:**
- Consumes: `@amin/contracts` — схемы и пределы `knowledge.ts`, `KnowledgeErrorCode` (часть 2); `apiRequest` (`api/client.ts`); `signedIn`, `AT` (`test/conversations.ts`), `renderApp`, `MANAGER` (`test/render-app.tsx`).
- Produces: `KnowledgeFilter`, `KnowledgeArticleInput`, `KnowledgeQuestion`; `listKnowledgeArticles(filter, before, signal)`, `getKnowledgeArticle`, `createKnowledgeArticle(article)`, `updateKnowledgeArticle(id, article, baseVersion)`, `disableKnowledgeArticle(id)`, `listKnowledgeVersions(id, before, signal)`, `getKnowledgeVersion(id, version, signal)`, `activateKnowledgeVersion(id, version)`, `searchKnowledge(question, signal)`; `ArticleForm`, `NEW_ARTICLE`, `languageOf`, `charCount`, `formOf`, `parseTags`, `articleInput`, `sameArticle`, `ArticleProblems`, `articleProblems`; данные тестов `summary`, `article`, `versionOf`, `knowledgeAdmin`, `openKnowledge`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/test/knowledge.ts`:

```ts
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
```

Создайте `apps/admin/src/api/knowledge.spec.ts`:

```ts
import { KnowledgeErrorCode } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { ARTICLE_ID, article, OTHER_ARTICLE_ID, summary, versionOf } from '../test/knowledge.js';
import {
  activateKnowledgeVersion,
  disableKnowledgeArticle,
  listKnowledgeArticles,
  listKnowledgeVersions,
  searchKnowledge,
  updateKnowledgeArticle,
} from './knowledge.js';

const INPUT = {
  title: 'Виза в Шенген',
  content: 'Оформляем за 15 дней.',
  language: 'ru' as const,
  tags: ['виза'],
  active: true,
};

/** The requests of the knowledge base (stage 5, part 3), as the API of part 2 takes them. */
describe('the knowledge base API of the admin panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for the articles with only the filters chosen', async () => {
    const api = mockFetch();
    api.on('GET', '/knowledge', { status: 200, body: { articles: [summary()], nextBefore: null } });

    await listKnowledgeArticles({ q: '', language: null, active: null }, undefined);
    await listKnowledgeArticles(
      { q: 'виза шенген', language: 'ky', active: false },
      OTHER_ARTICLE_ID,
    );

    const [first, second] = api.calls();
    expect(first).toMatchObject({ route: 'GET /api/knowledge', search: '' });
    expect(Object.fromEntries(new URLSearchParams(second!.search))).toEqual({
      q: 'виза шенген',
      language: 'ky',
      active: 'false',
      before: OTHER_ARTICLE_ID,
    });
  });

  it('sends an edit with the version it began from, a way back with the version chosen, and switches off', async () => {
    const api = mockFetch();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ version: 4 }) });
    api.on('POST', `/knowledge/${ARTICLE_ID}/activate`, { status: 200, body: article() });
    api.on('DELETE', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ active: false }) });

    await expect(updateKnowledgeArticle(ARTICLE_ID, INPUT, 3)).resolves.toMatchObject({
      version: 4,
    });
    await activateKnowledgeVersion(ARTICLE_ID, 1);
    await disableKnowledgeArticle(ARTICLE_ID);

    expect(api.calls().map(({ route, body }) => ({ route, body }))).toEqual([
      { route: `PUT /api/knowledge/${ARTICLE_ID}`, body: { ...INPUT, baseVersion: 3 } },
      { route: `POST /api/knowledge/${ARTICLE_ID}/activate`, body: { version: 1 } },
      { route: `DELETE /api/knowledge/${ARTICLE_ID}`, body: undefined },
    ]);
  });

  it('turns an edit another administrator overtook into the error the dialog names', async () => {
    const api = mockFetch();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, {
      status: 409,
      body: { statusCode: 409, code: KnowledgeErrorCode.changed, message: 'Changed' },
    });

    await expect(updateKnowledgeArticle(ARTICLE_ID, INPUT, 3)).rejects.toMatchObject({
      status: 409,
      code: KnowledgeErrorCode.changed,
    });
  });

  it('asks the search the question as typed in the customer’s language, and the history page by page', async () => {
    const api = mockFetch();
    api.on('GET', '/knowledge/search', {
      status: 200,
      body: { status: 'not_found', articles: [], message: 'В базе знаний ответа нет.' },
    });
    api.on('GET', `/knowledge/${ARTICLE_ID}/versions`, {
      status: 200,
      body: { versions: [versionOf(20)], nextBefore: null },
    });

    await expect(
      searchKnowledge({ q: 'нужна ли виза & сколько?', language: 'ky' }),
    ).resolves.toMatchObject({ status: 'not_found' });
    await listKnowledgeVersions(ARTICLE_ID, 21);

    const [search, versions] = api.calls();
    expect(Object.fromEntries(new URLSearchParams(search!.search))).toEqual({
      q: 'нужна ли виза & сколько?',
      language: 'ky',
    });
    expect(versions).toMatchObject({
      route: `GET /api/knowledge/${ARTICLE_ID}/versions`,
      search: '?before=21',
    });
  });
});
```

Создайте `apps/admin/src/knowledge/knowledge-form.spec.ts`:

```ts
import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { article } from '../test/knowledge.js';
import {
  articleInput,
  articleProblems,
  charCount,
  formOf,
  languageOf,
  NEW_ARTICLE,
  parseTags,
  sameArticle,
} from './knowledge-form.js';

/** The rules of the article dialog of the knowledge base (stage 5, part 3). */
describe('the article form of the knowledge base', () => {
  it('reads the tags from one line: trimmed, without empty ones and repeats in any case', () => {
    expect(parseTags('виза,  Шенген , ,ВИЗА, шенген')).toEqual(['виза', 'Шенген']);
    expect(parseTags('   ')).toEqual([]);
  });

  it('gives the API the article as typed, the tags as a list', () => {
    const form = formOf(article({ active: false }));

    expect(form.tags).toBe('виза, шенген');
    expect(articleInput({ ...form, tags: 'оплата,рассрочка ' })).toEqual({
      title: 'Виза в Шенген',
      content: 'Шенгенскую визу оформляем за 15 дней.',
      language: 'ru',
      tags: ['оплата', 'рассрочка'],
      active: false,
    });
  });

  it('counts a change of any field, but not spaces around the commas of the tags', () => {
    const start = formOf(article());

    expect(sameArticle({ ...start, tags: ' виза ,шенген,' }, start)).toBe(true);
    for (const change of [
      { title: 'Виза' },
      { content: 'Другой текст.' },
      { language: 'ky' as const },
      { tags: 'шенген, виза' },
      { active: false },
    ]) {
      expect(sameArticle({ ...start, ...change }, start)).toBe(false);
    }
  });

  it('refuses what the API would refuse: an empty title or text, the limits of the contract', () => {
    const tooMany = Array.from({ length: KNOWLEDGE_TAGS_MAX + 1 }, (_, i) => `тег${i}`).join(',');

    expect(articleProblems(formOf(article()))).toEqual({});
    expect(articleProblems(NEW_ARTICLE)).toEqual({ title: 'required', content: 'required' });
    expect(articleProblems({ ...NEW_ARTICLE, title: '  ', content: '\n' })).toEqual({
      title: 'required',
      content: 'required',
    });
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т'.repeat(KNOWLEDGE_TITLE_MAX + 1),
        content: 'т'.repeat(KNOWLEDGE_CONTENT_MAX + 1),
        tags: tooMany,
      }),
    ).toEqual({ title: 'tooLong', content: 'tooLong', tags: 'tooMany' });
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т'.repeat(KNOWLEDGE_TITLE_MAX),
        content: 'т'.repeat(KNOWLEDGE_CONTENT_MAX),
        tags: `виза, ${'т'.repeat(KNOWLEDGE_TAG_MAX + 1)}`,
      }),
    ).toEqual({ tags: 'tooLong' });
  });

  it('counts an emoji as one character, as the contract and `length` of the API do', () => {
    expect(charCount('Оплата 💳')).toBe(8);
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: '💳'.repeat(KNOWLEDGE_TITLE_MAX),
        content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX),
        tags: '💳'.repeat(KNOWLEDGE_TAG_MAX),
      }),
    ).toEqual({});
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т',
        content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX + 1),
      }),
    ).toEqual({ content: 'tooLong' });
  });

  it('takes a language of the select, and Russian for anything else', () => {
    expect(languageOf('ky')).toBe('ky');
    expect(languageOf('en')).toBe('ru');
  });
});
```

Добавьте в тесты API части 2 последний тест — окно и API считают символы одинаково (эмодзи — один: так считают Zod, `char_length` и `length` в списке и истории), а хранилище части 2 до этой части считало единицы UTF-16 и отказывало в тексте, который контракт принимает:

```bash
node --input-type=module - <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'apps/api/test/knowledge-api.int-spec.ts';
const text = readFileSync(path, 'utf8');
const end = '  });\n});\n';
if (!text.endsWith(end)) throw new Error(`${path}: unexpected end`);
const added = `
  it('counts an emoji as one character, as the contract and the table do', async () => {
    const full = await create({
      title: '💳'.repeat(KNOWLEDGE_TITLE_MAX),
      content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX),
      language: 'ru',
    });

    expect(full.length).toBe(KNOWLEDGE_CONTENT_MAX);
    const tooLong = await call('POST', '/knowledge', {
      body: { ...VISA, content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX + 1) },
    });
    expect(tooLong.statusCode).toBe(400);
  });
`;
writeFileSync(path, text.slice(0, -'});\n'.length) + added + '});\n');
console.log('test added');
JS
```

Expected: `test added`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/api/knowledge.spec.ts apps/admin/src/knowledge/knowledge-form.spec.ts apps/api/test/knowledge-api.int-spec.ts`

Expected: FAIL. Оба файла админки — `Failed to resolve import "./knowledge-form.js" from "apps/admin/src/knowledge/knowledge-form.spec.ts". Does the file exist?` (и `"./knowledge.js"` у `knowledge.spec.ts`): модулей ещё нет; новый тест API — `expected 400 to be 201` (хранилище считает эмодзи за два символа, а контракт и таблица — за один): `Test Files  3 failed (3)`, `Tests  1 failed | 8 passed (9)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/knowledge.ts`:

```ts
import {
  type KnowledgeArticle,
  KnowledgeArticleSchema,
  type KnowledgeArticleUpdate,
  type KnowledgeLanguage,
  type KnowledgeListResponse,
  KnowledgeListResponseSchema,
  type KnowledgeSearchResponse,
  KnowledgeSearchResponseSchema,
  type KnowledgeVersion,
  KnowledgeVersionSchema,
  type KnowledgeVersionsResponse,
  KnowledgeVersionsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The knowledge base of the «AI» section (stage 5, part 3; the API is part 2's): administrators
 * only. The list and the history come page by page without the texts; an edit names the version it
 * began from; «Проверить поиск» gets exactly what the tool `search_knowledge_base` gives the AI.
 */

/**
 * Which articles the list shows: words of a title or a tag (trimmed; empty — any), a language,
 * switched on or off (null — any).
 */
export interface KnowledgeFilter {
  q: string;
  language: KnowledgeLanguage | null;
  active: boolean | null;
}

/** An article as an administrator writes it: a new one, or an edit without its version. */
export type KnowledgeArticleInput = Omit<KnowledgeArticleUpdate, 'baseVersion'>;

/** A question of «Проверить поиск»: as a customer would ask it, in the customer's language. */
export interface KnowledgeQuestion {
  q: string;
  language: KnowledgeLanguage;
}

const articlePath = (id: string) => `/knowledge/${encodeURIComponent(id)}`;

/** `?a=1&b=2` of the values given, or nothing when none is. */
function queryString(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.set(name, value);
  }
  const text = query.toString();
  return text === '' ? '' : `?${text}`;
}

/** A page of the articles, newest first; `before`: the previous page's `nextBefore`. */
export function listKnowledgeArticles(
  filter: KnowledgeFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<KnowledgeListResponse> {
  const query = queryString({
    q: filter.q === '' ? undefined : filter.q,
    language: filter.language ?? undefined,
    active: filter.active === null ? undefined : String(filter.active),
    before,
  });
  return apiRequest(`/knowledge${query}`, { schema: KnowledgeListResponseSchema, signal });
}

/** One article with its text, as it is now. */
export function getKnowledgeArticle(id: string, signal?: AbortSignal): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), { schema: KnowledgeArticleSchema, signal });
}

/** A new article, its version 1. */
export function createKnowledgeArticle(article: KnowledgeArticleInput): Promise<KnowledgeArticle> {
  return apiRequest('/knowledge', {
    method: 'POST',
    body: article,
    schema: KnowledgeArticleSchema,
  });
}

/**
 * The article as `article` says, begun from `baseVersion`: the next version, or — the same text —
 * the article as it is. Refused (409, KnowledgeErrorCode.changed) when it has another version by
 * now: another administrator saved it or went back to an earlier one.
 */
export function updateKnowledgeArticle(
  id: string,
  article: KnowledgeArticleInput,
  baseVersion: number,
): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), {
    method: 'PUT',
    body: { ...article, baseVersion },
    schema: KnowledgeArticleSchema,
  });
}

/** Switches the article off: the AI no longer finds it, its versions stay. */
export function disableKnowledgeArticle(id: string): Promise<KnowledgeArticle> {
  return apiRequest(articlePath(id), { method: 'DELETE', schema: KnowledgeArticleSchema });
}

/** A page of the versions of an article, newest first; `before`: the previous `nextBefore`. */
export function listKnowledgeVersions(
  id: string,
  before: number | undefined,
  signal?: AbortSignal,
): Promise<KnowledgeVersionsResponse> {
  const query = queryString({ before: before === undefined ? undefined : String(before) });
  return apiRequest(`${articlePath(id)}/versions${query}`, {
    schema: KnowledgeVersionsResponseSchema,
    signal,
  });
}

/** One version of an article with its text. */
export function getKnowledgeVersion(
  id: string,
  version: number,
  signal?: AbortSignal,
): Promise<KnowledgeVersion> {
  return apiRequest(`${articlePath(id)}/versions/${version}`, {
    schema: KnowledgeVersionSchema,
    signal,
  });
}

/** Going back: a copy of `version` becomes the article's next version. */
export function activateKnowledgeVersion(id: string, version: number): Promise<KnowledgeArticle> {
  return apiRequest(`${articlePath(id)}/activate`, {
    method: 'POST',
    body: { version },
    schema: KnowledgeArticleSchema,
  });
}

/** What the AI would get for `question`: the very answer of `search_knowledge_base`. */
export function searchKnowledge(
  question: KnowledgeQuestion,
  signal?: AbortSignal,
): Promise<KnowledgeSearchResponse> {
  const query = queryString({ q: question.q, language: question.language });
  return apiRequest(`/knowledge/search${query}`, { schema: KnowledgeSearchResponseSchema, signal });
}
```

Создайте `apps/admin/src/knowledge/knowledge-form.ts`:

```ts
import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticle,
  type KnowledgeLanguage,
} from '@amin/contracts';
import type { KnowledgeArticleInput } from '../api/knowledge.js';

/*
 * The article dialog of the knowledge base (stage 5, part 3) as rules: what was typed, what the API
 * gets of it, whether it changes anything, and what the limits of the contract refuse. The API
 * cleans the text itself; the dialog shows an article as the API returned it.
 */

/** The fields of the dialog as typed: the tags in one line, with commas. */
export interface ArticleForm {
  title: string;
  content: string;
  language: KnowledgeLanguage;
  tags: string;
  active: boolean;
}

/** A new article: in Russian, without tags, switched on. */
export const NEW_ARTICLE: ArticleForm = {
  title: '',
  content: '',
  language: 'ru',
  tags: '',
  active: true,
};

/** A language of a select; anything else — Russian. */
export const languageOf = (value: string): KnowledgeLanguage =>
  KNOWLEDGE_LANGUAGES.find((language) => language === value) ?? 'ru';

/**
 * Characters as the contract (Zod), the table (`char_length`) and `length` of the API count them:
 * code points, an emoji is one.
 */
export const charCount = (text: string): number => Array.from(text).length;

/** The fields of an article as the dialog opens it. */
export function formOf(article: KnowledgeArticle): ArticleForm {
  return {
    title: article.title,
    content: article.content,
    language: article.language,
    tags: article.tags.join(', '),
    active: article.active,
  };
}

/** `виза,  Шенген , ,ВИЗА` → `['виза', 'Шенген']`: trimmed, empty ones and repeats (any case) dropped. */
export function parseTags(line: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of line.split(',')) {
    const tag = part.trim();
    const key = tag.toLocaleLowerCase('ru');
    if (tag === '' || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/** What the API gets of the fields. */
export function articleInput(form: ArticleForm): KnowledgeArticleInput {
  return {
    title: form.title,
    content: form.content,
    language: form.language,
    tags: parseTags(form.tags),
    active: form.active,
  };
}

/**
 * Whether a save would change nothing: the same title, text, language and state, the same tags in
 * the same order — spaces around the commas do not count.
 */
export function sameArticle(a: ArticleForm, b: ArticleForm): boolean {
  const left = articleInput(a);
  const right = articleInput(b);
  return (
    left.title === right.title &&
    left.content === right.content &&
    left.language === right.language &&
    left.active === right.active &&
    left.tags.length === right.tags.length &&
    left.tags.every((tag, index) => tag === right.tags[index])
  );
}

/** What the API would refuse, by field. */
export interface ArticleProblems {
  title?: 'required' | 'tooLong';
  content?: 'required' | 'tooLong';
  tags?: 'tooMany' | 'tooLong';
}

/** The limits of the contract (`KNOWLEDGE_*`) and «not only spaces», as the API checks them. */
export function articleProblems(form: ArticleForm): ArticleProblems {
  const problems: ArticleProblems = {};
  if (form.title.trim() === '') problems.title = 'required';
  else if (charCount(form.title) > KNOWLEDGE_TITLE_MAX) problems.title = 'tooLong';
  if (form.content.trim() === '') problems.content = 'required';
  else if (charCount(form.content) > KNOWLEDGE_CONTENT_MAX) problems.content = 'tooLong';
  const tags = parseTags(form.tags);
  if (tags.length > KNOWLEDGE_TAGS_MAX) problems.tags = 'tooMany';
  else if (tags.some((tag) => charCount(tag) > KNOWLEDGE_TAG_MAX)) problems.tags = 'tooLong';
  return problems;
}
```

Приведите проверку хранилища части 2 к тому же счёту (до этого она считала единицы UTF-16 и была строже контракта и таблицы):

```bash
node --input-type=module - <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

/** Each edit: the text found exactly once, and what it becomes. Nothing is written on a miss. */
const edit = (path, edits) => {
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of edits) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${path}: ${count} places for «${from.slice(0, 60)}»`);
    text = text.replace(from, () => to);
  }
  return () => writeFileSync(path, text);
};

edit('apps/api/src/knowledge/knowledge-store.ts', [
  [
    '/** The text of an article cleaned (knowledge-text.ts) and checked against the limits. */',
    `/** Characters as the contract (Zod) and the table (\`char_length\`) count them: an emoji is one. */
const chars = (text: string): number => Array.from(text).length;

/** The text of an article cleaned (knowledge-text.ts) and checked against the limits. */`,
  ],
  ['text.title.length > KNOWLEDGE_TITLE_MAX', 'chars(text.title) > KNOWLEDGE_TITLE_MAX'],
  ['text.content.length > KNOWLEDGE_CONTENT_MAX', 'chars(text.content) > KNOWLEDGE_CONTENT_MAX'],
  [
    'text.tags.some((tag) => tag.length > KNOWLEDGE_TAG_MAX)',
    'text.tags.some((tag) => chars(tag) > KNOWLEDGE_TAG_MAX)',
  ],
])();
console.log('store updated');
JS
```

Expected: `store updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/api/knowledge.spec.ts apps/admin/src/knowledge/knowledge-form.spec.ts apps/api/test/knowledge-api.int-spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  19 passed (19)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  272 passed (272)` и `Tests  2886 passed (2886)`. В прогоне плана (до переноса и исправлений проверки) — одно ложное падение `samo-prices.spec.ts › a large answer` (`1 failed | 2881 passed (2882)`, известно по частям 1–2); отдельно — `Tests  59 passed (59)`, затем `pnpm build` — код 0 (основной файл админки не менялся: `index-….js 431.56 kB │ gzip: 131.37 kB`).

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/api/knowledge.ts apps/admin/src/api/knowledge.spec.ts apps/admin/src/knowledge/knowledge-form.ts apps/admin/src/knowledge/knowledge-form.spec.ts apps/admin/src/test/knowledge.ts apps/api/src/knowledge/knowledge-store.ts apps/api/test/knowledge-api.int-spec.ts
git commit -m "feat(admin): the requests of the knowledge base and the rules of its article dialog — tags in one line, no save without a change, the limits of the contract" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 2: Вкладка «База знаний»: список, поиск по заголовку и тегам, фильтры, пустое состояние; окно статьи

Раздел «AI» получает вкладку «База знаний» (после «Промптов»). Её код и тексты загружаются, когда вкладку открыли впервые: файл вкладки отдельный (`lazySection`), тексты — пространство i18n `knowledge`, которое вкладка добавляет сама (основной файл сборки их не несёт). Список — страницами по `nextBefore` («Показать ещё»), новые сверху: заголовок и теги, язык, символов, когда изменена, включена ли. Поиск по словам заголовка и тегов спрашивает API, когда набор остановился (300 мс), а не на каждую букву; смена условий отменяет запрос, который ещё идёт (`signal`), прежний список остаётся на экране до нового. Без статей — пустое состояние с примерами тем (визы, документы, оплата и рассрочка, отмена и возврат, страховка) и кнопкой «Написать первую статью». Окно статьи: заголовок, язык, теги через запятую (у кыргызской статьи подсказка — добавить русские теги, потому что AI ищет русскими словами), текст со счётчиком «Символов: n из 10 000», «Включена». Статья читается заново при открытии окна; текст и версия запоминаются при открытии; «Сохранить» неактивно без изменений («Ничего не изменено»); пределы контракта — до запроса; 409 — «Статью изменили, пока вы её правили …», набранное остаётся, список перечитывается.

**Files:**
- Create: `apps/admin/src/i18n/ru-knowledge.ts`, `apps/admin/src/knowledge/knowledge-i18n.ts`, `apps/admin/src/knowledge/use-knowledge.ts`, `apps/admin/src/knowledge/article-dialog.tsx`, `apps/admin/src/knowledge/knowledge-tab.tsx`
- Modify: `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/i18n/i18n.ts` (весь файл каждого)
- Test: `apps/admin/src/pages/ai-knowledge.spec.tsx`, `apps/admin/src/pages/ai-knowledge-edit.spec.tsx` (новые)

**Interfaces:**
- Consumes: задача 1 — `api/knowledge.ts`, `knowledge-form.ts`, `test/knowledge.ts`; `lazySection` (`layout/section-boundary.tsx`); `errorMessage`; `useDebouncedValue` (`@mantine/hooks`).
- Produces: `KNOWLEDGE_NS`, `useKnowledgeTranslation()` → `{ t, common }`; `KNOWLEDGE_KEY`, `useKnowledgeArticles(filter)`, `useKnowledgeArticle(id)`, `ArticleSave`, `useSaveKnowledgeArticle()`, `useDisableKnowledgeArticle()`, `useKnowledgeVersions(id)`, `useKnowledgeVersion(id, version)`, `useActivateKnowledgeVersion(id)`, `useKnowledgeSearch(question)`; `ArticleDialog({ id, onClose })`; `KnowledgeTab`, `QUERY_DEBOUNCE_MS`. Тексты задачи 3 (`versions.*`, `check.*`, `disableDialog.*`) — уже в `ru-knowledge.ts`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/ai-knowledge.spec.tsx`:

```tsx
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
    const { user } = renderApp('/ai');
    await screen.findByText(/Инструкции для AI собираются/);
    expect(lists(api)).toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: 'База знаний' }));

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
    renderApp('/ai');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'База знаний' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/knowledge'))).toBe(false);
  });
});
```

Создайте `apps/admin/src/pages/ai-knowledge-edit.spec.tsx`:

```tsx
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
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/ai-knowledge.spec.tsx apps/admin/src/pages/ai-knowledge-edit.spec.tsx`

Expected: FAIL. Одиннадцать тестов — `Unable to find role="tab" and name "База знаний"` (вкладки ещё нет); проходит только `is not there for a manager…` (раздел и так только для `admin`); `Test Files  2 failed (2)`, `Tests  12 failed | 1 passed (13)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/i18n/ru-knowledge.ts`:

```ts
/**
 * The texts of the knowledge base in the «AI» section (stage 5, part 3). An i18n namespace of its
 * own, `knowledge`: the tab adds it when it first opens (knowledge/knowledge-i18n.ts), so these
 * texts come with the tab's file, not with the main one.
 */
export const knowledge = {
  intro:
    'Справка агентства для AI: визы, документы, оплата и всё, о чём клиенты спрашивают, кроме самих туров. AI ищет здесь по словам вопроса клиента и отвечает по найденным статьям. Цены туров сюда не пишите: AI называет только цены из поиска туров. Правка создаёт новую версию статьи, прежние остаются в истории.',
  cancel: 'Отмена',
  more: 'Показать ещё',
  languages: { ru: 'Русский', ky: 'Кыргызский' },
  filters: {
    query: 'Найти статью',
    queryHint: 'По словам заголовка и тегов',
    language: 'Язык',
    anyLanguage: 'Все языки',
    state: 'Состояние',
    anyState: 'Все',
    on: 'Включённые',
    off: 'Выключенные',
  },
  create: 'Новая статья',
  table: 'Статьи базы знаний',
  title: 'Заголовок',
  language: 'Язык',
  characters: 'Символов',
  updated: 'Изменена',
  state: 'Состояние',
  actions: 'Действия',
  active: 'Включена',
  inactive: 'Выключена',
  tags: 'Теги: {{tags}}',
  edit: 'Изменить',
  editArticle: 'Изменить статью «{{title}}»',
  history: 'История',
  historyOf: 'История статьи «{{title}}»',
  disable: 'Выключить',
  disableArticle: 'Выключить статью «{{title}}»',
  nothingFound: 'Таких статей нет. Измените условия поиска.',
  empty: {
    title: 'Статей пока нет',
    text: 'Начните с того, о чём клиенты спрашивают чаще всего. Одна статья — одна тема; пишите так, как ответили бы клиенту сами. Например:',
    topics: {
      visa: 'Визы: в какие страны нужна виза гражданам Кыргызстана, сроки оформления, помогаете ли вы с ней.',
      documents: 'Документы: что взять в поездку, срок загранпаспорта, согласие на выезд ребёнка.',
      payment: 'Оплата и рассрочка: как и когда платить, сколько предоплата, есть ли рассрочка.',
      cancel: 'Отмена и возврат: что будет с деньгами, если клиент отменит или перенесёт поездку.',
      insurance: 'Страховка: входит ли она в тур, что покрывает, как оформить дополнительную.',
    },
    first: 'Написать первую статью',
  },
  form: {
    newTitle: 'Новая статья',
    editTitle: 'Изменить статью',
    hint: 'Сохранение создаёт новую версию статьи, и AI сразу находит её по новому тексту. Прежний текст останется в истории.',
    title: 'Заголовок',
    titleHint: 'Короткая тема: «Виза в Шенген», «Рассрочка».',
    language: 'Язык статьи',
    languageHint: 'Статьи на языке клиента AI получает первыми.',
    tags: 'Теги',
    tagsHint:
      'Через запятую: слова, по которым AI найдёт статью, например «виза, шенген, документы».',
    tagsHintKy:
      'Через запятую. AI ищет русскими словами: добавьте к кыргызской статье русские теги — «виза, оплата, документы», иначе её найдут только по кыргызским словам.',
    content: 'Текст статьи',
    length: 'Символов: {{length}} из {{max}}',
    active: 'Включена: AI находит эту статью',
    unchanged: 'Ничего не изменено',
    empty: 'Заполните заголовок и текст статьи',
    save: 'Сохранить',
    invalid: {
      titleRequired: 'Введите заголовок',
      titleTooLong: 'Не длиннее {{max}} символов',
      contentRequired: 'Введите текст статьи',
      contentTooLong: 'Не длиннее {{max}} символов: сократите текст или разделите статью на две',
      tooManyTags: 'Не больше {{max}} тегов',
      tagTooLong: 'Каждый тег — не длиннее {{max}} символов',
    },
    changed:
      'Статью изменили, пока вы её правили: сохранять поверх нельзя. Скопируйте свой текст, закройте окно и откройте статью снова — там будет её нынешняя версия.',
    rejected: 'Сервер не принял статью: проверьте заголовок, текст и теги.',
    notFound: 'Этой статьи больше нет. Закройте окно — список обновится.',
  },
  disableDialog: {
    title: 'Выключить статью?',
    text: 'AI перестанет находить «{{title}}». Статья и её версии останутся; включить её снова можно в окне правки.',
    confirm: 'Да, выключить',
  },
  versions: {
    heading: 'История: {{title}}',
    table: 'Версии статьи',
    version: 'Версия',
    copyOf: 'копия версии {{version}}',
    when: 'Когда',
    who: 'Кто',
    removedAccount: 'удалённая учётная запись',
    current: 'Действует',
    show: 'Показать',
    showVersion: 'Показать версию {{version}}',
    restore: 'Вернуть',
    restoreVersion: 'Вернуть версию {{version}}',
    confirmTitle: 'Вернуть версию {{version}}?',
    confirmText:
      'Её копия станет новой версией статьи, и AI сразу начнёт находить статью по этому тексту. Нынешняя версия останется в истории.',
    confirmTextOff:
      'Её копия станет новой версией статьи. Статья выключена: AI найдёт её, когда её включат в окне правки. Нынешняя версия останется в истории.',
    confirm: 'Да, вернуть',
    versionText: 'Версия {{version}}',
    noTags: 'Тегов нет',
  },
  check: {
    title: 'Проверить поиск',
    intro:
      'Введите вопрос так, как его задал бы клиент, и увидите ровно то, что получит AI: не больше {{results}} статей, у каждой до {{article}} символов текста, всего до {{total}}. Выключенные статьи не находятся.',
    query: 'Вопрос клиента',
    queryHint: 'AI ищет русскими словами: «нужна ли виза в Турцию», «можно ли в рассрочку».',
    language: 'Язык клиента',
    languageHint: 'Статьи на этом языке идут первыми.',
    run: 'Проверить',
    required: 'Введите вопрос',
    tooLong: 'Не длиннее {{max}} символов',
    found: 'Найдено статей: {{n}}. AI получит их так:',
    notFound: 'Ничего не найдено. AI получит такой ответ:',
    answer: 'Ответ для AI',
    updated: 'Изменена {{date}}',
    articleText: 'Текст статьи «{{title}}» для AI',
  },
} as const;
```

Замените содержимое `apps/admin/src/i18n/i18n.ts` целиком на:

```ts
import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { knowledge } from './ru-knowledge.js';
import { ru } from './ru.js';

export const DEFAULT_LANGUAGE = 'ru';

/** A ready i18next instance with the bundled languages; no network request, no detection. */
export function createI18n(): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    resources: { ru: { translation: ru } },
    // React escapes on its own; i18next escaping would double it.
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

declare module 'i18next' {
  interface CustomTypeOptions {
    /**
     * `translation` is bundled; `knowledge` (the knowledge base, stage 5, part 3) is added by its
     * tab when it first opens (knowledge/knowledge-i18n.ts), so its texts stay out of the main file.
     */
    resources: { translation: typeof ru; knowledge: typeof knowledge };
  }
}
```

Создайте `apps/admin/src/knowledge/knowledge-i18n.ts`:

```ts
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { knowledge } from '../i18n/ru-knowledge.js';

/** The i18n namespace of the knowledge base: its texts come with the tab's file (stage 5, part 3). */
export const KNOWLEDGE_NS = 'knowledge';

/**
 * The texts of the knowledge base (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the tab renders: no request, the texts are
 * in this file's chunk.
 */
export function useKnowledgeTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, KNOWLEDGE_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, KNOWLEDGE_NS, knowledge);
  }
  const { t } = useTranslation(KNOWLEDGE_NS);
  return { t, common };
}
```

Создайте `apps/admin/src/knowledge/use-knowledge.ts`:

```ts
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
```

Создайте `apps/admin/src/knowledge/article-dialog.tsx`:

```tsx
import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  KnowledgeErrorCode,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import {
  type ArticleForm,
  articleInput,
  articleProblems,
  charCount,
  formOf,
  languageOf,
  NEW_ARTICLE,
  sameArticle,
} from './knowledge-form.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeArticle, useSaveKnowledgeArticle } from './use-knowledge.js';

const count = (value: number) => formatDecimal(value, 0);

/** The text of a failed read or save: another administrator's change and a gone article named. */
function articleErrorMessage(error: unknown, t: TFunction<'knowledge'>, common: TFunction): string {
  if (isApiRequestError(error, KnowledgeErrorCode.changed)) return t('form.changed');
  if (isApiRequestError(error, KnowledgeErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/** An article edited: its id and the version the dialog opened at. */
interface Edit {
  id: string;
  baseVersion: number;
}

/**
 * The fields of an article. What it started from and the version are kept as the dialog opened
 * (as for the prompts, stage 5, part 1): an article read again meanwhile changes neither — a change
 * another administrator made is refused by the API (409), not written over. An unchanged article
 * is not offered for saving; a missing field is named once a save was tried, a limit passed at once.
 */
function ArticleFields({
  start,
  edit,
  onClose,
}: {
  start: ArticleForm;
  edit: Edit | null;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const save = useSaveKnowledgeArticle();
  const [opened] = useState(() => ({ start, edit }));
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const unchangedId = useId();
  const unchanged = sameArticle(form, opened.start);
  const problems = articleProblems(form);
  const shown = (problem: string | undefined) =>
    problem !== undefined && (tried || problem !== 'required');
  const change = <K extends keyof ArticleForm>(field: K, value: ArticleForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const titleError = !shown(problems.title)
    ? undefined
    : problems.title === 'required'
      ? t('form.invalid.titleRequired')
      : t('form.invalid.titleTooLong', { max: count(KNOWLEDGE_TITLE_MAX) });
  const contentError = !shown(problems.content)
    ? undefined
    : problems.content === 'required'
      ? t('form.invalid.contentRequired')
      : t('form.invalid.contentTooLong', { max: count(KNOWLEDGE_CONTENT_MAX) });
  const tagsError =
    problems.tags === undefined
      ? undefined
      : problems.tags === 'tooMany'
        ? t('form.invalid.tooManyTags', { max: KNOWLEDGE_TAGS_MAX })
        : t('form.invalid.tagTooLong', { max: KNOWLEDGE_TAG_MAX });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (unchanged) return;
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const article = articleInput(form);
    save.mutate(
      opened.edit === null
        ? { id: null, article }
        : { id: opened.edit.id, article, baseVersion: opened.edit.baseVersion },
      { onSuccess: onClose },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack>
        <Text size="sm" c="dimmed">
          {t('form.hint')}
        </Text>
        <TextInput
          label={t('form.title')}
          description={t('form.titleHint')}
          value={form.title}
          onChange={(event) => change('title', event.currentTarget.value)}
          error={titleError}
          data-autofocus
        />
        <NativeSelect
          label={t('form.language')}
          description={t('form.languageHint')}
          value={form.language}
          data={KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) }))}
          onChange={(event) => change('language', languageOf(event.currentTarget.value))}
        />
        <TextInput
          label={t('form.tags')}
          description={form.language === 'ky' ? t('form.tagsHintKy') : t('form.tagsHint')}
          value={form.tags}
          onChange={(event) => change('tags', event.currentTarget.value)}
          error={tagsError}
        />
        <Textarea
          label={t('form.content')}
          description={t('form.length', {
            length: count(charCount(form.content)),
            max: count(KNOWLEDGE_CONTENT_MAX),
          })}
          // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
          rows={14}
          value={form.content}
          onChange={(event) => change('content', event.currentTarget.value)}
          error={contentError}
        />
        <Checkbox
          label={t('form.active')}
          checked={form.active}
          onChange={(event) => change('active', event.currentTarget.checked)}
        />
        {save.error && (
          <Alert color="red" role="alert">
            {articleErrorMessage(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          {unchanged && (
            <Text id={unchangedId} size="sm" c="dimmed">
              {opened.edit === null ? t('form.empty') : t('form.unchanged')}
            </Text>
          )}
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            loading={save.isPending}
            disabled={unchanged || isApiRequestError(save.error, KnowledgeErrorCode.changed)}
            aria-describedby={unchanged ? unchangedId : undefined}
          >
            {t('form.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/**
 * The dialog of an article (stage 5, part 3): a new one (`id` null), or one read afresh when the
 * dialog opens — the list has no texts, and the version the edit begins from is the one read now.
 */
export function ArticleDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, common } = useKnowledgeTranslation();
  const article = useKnowledgeArticle(id);
  let body: ReactNode;
  if (id === null) {
    body = <ArticleFields start={NEW_ARTICLE} edit={null} onClose={onClose} />;
  } else if (article.data !== undefined) {
    body = (
      <ArticleFields
        start={formOf(article.data)}
        edit={{ id, baseVersion: article.data.version }}
        onClose={onClose}
      />
    );
  } else if (article.isError) {
    body = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {articleErrorMessage(article.error, t, common)}
        </Alert>
        <Button onClick={() => void article.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    body = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  return (
    <Modal
      opened
      onClose={onClose}
      title={id === null ? t('form.newTitle') : t('form.editTitle')}
      size="xl"
      // A click beside the dialog must not lose a text typed in it: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      {body}
    </Modal>
  );
}
```

Создайте `apps/admin/src/knowledge/knowledge-tab.tsx`:

```tsx
import {
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticleSummary,
  type KnowledgeLanguage,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  NativeSelect,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeFilter } from '../api/knowledge.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { ArticleDialog } from './article-dialog.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeArticles } from './use-knowledge.js';

/** What customers ask an agency besides tours: the topics an empty knowledge base suggests. */
const TOPICS = ['visa', 'documents', 'payment', 'cancel', 'insurance'] as const;
const ANY = 'any';
const STATES = [ANY, 'on', 'off'] as const;
type StateFilter = (typeof STATES)[number];
/** The list asks again this long after the last key of its search, not on every key. */
export const QUERY_DEBOUNCE_MS = 300;

/** No article yet: what to begin with, and the way to the first one. */
function EmptyBase({ onCreate }: { onCreate: () => void }) {
  const { t } = useKnowledgeTranslation();
  return (
    <Paper withBorder p="md" component="section" aria-label={t('empty.title')}>
      <Stack gap="xs" align="flex-start">
        <Title order={3}>{t('empty.title')}</Title>
        <Text size="sm">{t('empty.text')}</Text>
        <List size="sm" spacing={4}>
          {TOPICS.map((topic) => (
            <List.Item key={topic}>{t(`empty.topics.${topic}`)}</List.Item>
          ))}
        </List>
        <Button onClick={onCreate}>{t('empty.first')}</Button>
      </Stack>
    </Paper>
  );
}

/** One article of the list: title and tags, language, length, last change, state; its actions. */
function ArticleRow({ article, onEdit }: { article: KnowledgeArticleSummary; onEdit: () => void }) {
  const { t } = useKnowledgeTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text size="sm" fw={500}>
          {article.title}
        </Text>
        {article.tags.length > 0 && (
          <Text size="xs" c="dimmed">
            {t('tags', { tags: article.tags.join(', ') })}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{t(`languages.${article.language}`)}</Table.Td>
      <Table.Td>{formatDecimal(article.length, 0)}</Table.Td>
      <Table.Td>{formatDateTime(article.updatedAt)}</Table.Td>
      <Table.Td>
        <Badge variant="light" color={article.active ? 'green' : 'gray'}>
          {article.active ? t('active') : t('inactive')}
        </Badge>
      </Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('editArticle', { title: article.title })}
            onClick={onEdit}
          >
            {t('edit')}
          </Button>
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The knowledge base of the AI (spec, sections 4 «Управление», 7 and 9; stage 5, part 3),
 * administrators only: the articles page by page, newest first, found by the words of a title or a
 * tag, by language and by state; an article written or edited in its dialog.
 */
export function KnowledgeTab() {
  const { t, common } = useKnowledgeTranslation();
  const [query, setQuery] = useState('');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const [language, setLanguage] = useState<KnowledgeLanguage | null>(null);
  const [state, setState] = useState<StateFilter>(ANY);
  // undefined: no dialog; null: a new article; an id: that article.
  const [editing, setEditing] = useState<string | null>();
  const filter: KnowledgeFilter = {
    q: words,
    language,
    active: state === ANY ? null : state === 'on',
  };
  const articles = useKnowledgeArticles(filter);

  let list: ReactNode;
  if (articles.data === undefined && !articles.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (articles.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(articles.error, common)}
        </Alert>
        <Button onClick={() => void articles.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = articles.data.pages.flatMap((page) => page.articles);
    const filtered = words !== '' || language !== null || state !== ANY;
    if (rows.length === 0 && !filtered) {
      list = <EmptyBase onCreate={() => setEditing(null)} />;
    } else if (rows.length === 0) {
      list = <Text c="dimmed">{t('nothingFound')}</Text>;
    } else {
      list = (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={760} w="100%">
            <Table striped aria-label={t('table')} aria-busy={articles.isPlaceholderData}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('title')}</Table.Th>
                  <Table.Th>{t('language')}</Table.Th>
                  <Table.Th>{t('characters')}</Table.Th>
                  <Table.Th>{t('updated')}</Table.Th>
                  <Table.Th>{t('state')}</Table.Th>
                  <Table.Th>{t('actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((article) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    onEdit={() => setEditing(article.id)}
                  />
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {articles.hasNextPage && (
            <Button
              variant="default"
              loading={articles.isFetchingNextPage}
              onClick={() => void articles.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
    }
  }

  return (
    <Stack>
      <Text c="dimmed">{t('intro')}</Text>
      <Group align="flex-end" wrap="wrap">
        <TextInput
          label={t('filters.query')}
          description={t('filters.queryHint')}
          value={query}
          maxLength={KNOWLEDGE_TITLE_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          w={280}
        />
        <NativeSelect
          label={t('filters.language')}
          value={language ?? ANY}
          data={[
            { value: ANY, label: t('filters.anyLanguage') },
            ...KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) })),
          ]}
          onChange={(event) =>
            setLanguage(
              KNOWLEDGE_LANGUAGES.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          label={t('filters.state')}
          value={state}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) =>
            setState(STATES.find((item) => item === event.currentTarget.value) ?? ANY)
          }
        />
        <Button onClick={() => setEditing(null)}>{t('create')}</Button>
      </Group>
      {list}
      {editing !== undefined && (
        <ArticleDialog id={editing} onClose={() => setEditing(undefined)} />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/ai-page.tsx` целиком на:

```tsx
import { Center, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../ai/models-tab.js';
import { PromptsTab } from '../ai/prompts-tab.js';
import { UsageTab } from '../ai/usage-tab.js';
import { lazySection } from '../layout/section-boundary.js';

/** The knowledge base (stage 5, part 3): its code and its texts load when its tab first opens. */
const KnowledgeTab = lazySection(() =>
  import('../knowledge/knowledge-tab.js').then((module) => module.KnowledgeTab),
);

type Tab = 'prompts' | 'knowledge' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'knowledge', 'models', 'usage'];

/**
 * The «AI» section (spec, section 9; stage 4, part 5), administrators only: the prompts with their
 * versions, the knowledge base of the agency (stage 5, part 3), the model with its prices and the
 * settings of the AI, and what it costs. Loaded on first visit (app.tsx): its code is not in the
 * main bundle; each tab loads its data when opened.
 */
export function AiPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('prompts');
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('ai.title')}</Title>
        <Text c="dimmed">{t('ai.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((item) => item === value) ?? 'prompts')}
        keepMounted={false}
      >
        <Tabs.List>
          {TABS.map((item) => (
            <Tabs.Tab key={item} value={item}>
              {t(`ai.tabs.${item}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="prompts" pt="md">
          <PromptsTab />
        </Tabs.Panel>
        <Tabs.Panel value="knowledge" pt="md">
          <Suspense
            fallback={
              <Center py="md">
                <Loader aria-label={t('app.loading')} />
              </Center>
            }
          >
            <KnowledgeTab />
          </Suspense>
        </Tabs.Panel>
        <Tabs.Panel value="models" pt="md">
          <ModelsTab />
        </Tabs.Panel>
        <Tabs.Panel value="usage" pt="md">
          <UsageTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/i18n/ru-ai.ts` целиком на:

```ts
/**
 * The texts of the «AI» section (stage 4, part 5), joined into `ru` as `ai`. The texts of its
 * knowledge base are a namespace of their own (`ru-knowledge.ts`, stage 5, part 3).
 */
export const ai = {
  title: 'AI',
  intro:
    'Промпты AI с версиями и откатом, база знаний агентства, модель и её цены, настройки и расход. Правила цены, заявок и безопасности задаются кодом и здесь не меняются.',
  cancel: 'Отмена',
  more: 'Показать ещё',
  tabs: {
    prompts: 'Промпты',
    knowledge: 'База знаний',
    models: 'Модель и настройки',
    usage: 'Расход',
  },
  prompts: {
    intro:
      'Инструкции для AI собираются из частей ниже. Сведения о вашей турфирме и её правила пишите в «Правила агентства»; остальные части задают тон, порядок подбора и служебные сообщения. Правка создаёт новую версию и сразу делает её действующей; AI начинает читать её не позже чем через 30 секунд. Любую прежнюю версию можно вернуть из истории. Правила цены, заявок и безопасности задаются кодом и сильнее любого текста здесь.',
    // By the key of a prompt (PROMPT_KEYS, @amin/contracts): what to write in it.
    keys: {
      'system.agency': {
        label: 'Правила агентства',
        hint: 'Пишите обычным текстом, как объяснили бы новому сотруднику: название и адрес офиса, часы работы, услуги кроме туров (визы, страховка, билеты), как принимаете оплату и предоплату, есть ли рассрочка, чего AI не должен обещать. Лучше уложиться в 4 000 символов. Цены туров сюда не пишите: AI называет только цены из поиска. Идёт в каждый запрос к модели.',
      },
      'system.role': {
        label: 'Роль и тон',
        hint: 'Кто такой AI и как он пишет: обращение на «вы», длина ответа, эмодзи, язык ответа. Меняйте, если нужен другой тон. Идёт в каждый запрос к модели.',
      },
      'system.sales': {
        label: 'Правила продаж',
        hint: 'Порядок подбора: какие вопросы задавать и в каком порядке, как показывать варианты, когда передавать диалог менеджеру. Идёт в каждый запрос.',
      },
      'system.channel.whatsapp': {
        label: 'Правила WhatsApp',
        hint: 'Как оформлять сообщения в WhatsApp: длина, *жирный*, списки. Обычно менять не нужно. Идёт в каждый запрос.',
      },
      'service.greeting': {
        label: 'Приветствие',
        hint: 'С чего AI начинает первый ответ в диалоге: кто пишет и зачем нужны данные клиента.',
      },
      'service.handoff': {
        label: 'Сообщение о передаче менеджеру',
        hint: 'Готовый текст, который клиент получает дословно, когда AI дважды не смог ответить и диалог переходит менеджеру.',
      },
      'service.after_lead': {
        label: 'После заявки',
        hint: 'Что AI подтверждает клиенту, когда заявка создана. Срок ответа менеджера сюда не пишите: AI берёт его из настройки «Срок ответа после заявки».',
      },
    },
    key: 'Ключ: {{key}}',
    activeLine: 'Версия {{version}} · {{date}} · {{who}}',
    activeText: 'Действующий текст: {{label}}',
    noActive: 'Действующей версии нет.',
    byMigration: 'первая версия',
    edit: 'Изменить',
    history: 'История версий ({{count}})',
    editTitle: 'Изменить: {{label}}',
    editHint:
      'Сохранение создаёт новую версию и сразу делает её действующей. Прежний текст останется в истории.',
    text: 'Текст',
    length: 'Символов: {{length}} из {{max}}',
    invalid: 'Введите текст: от 1 до {{max}} символов, не только пробелы',
    save: 'Сохранить новую версию',
    unchanged: 'Текст не изменён',
    changed:
      'Текст изменили, пока вы его правили: сохранять поверх нельзя. Скопируйте свой текст, закройте окно и откройте его снова — там будет действующая версия.',
    historyTitle: 'История: {{label}}',
    historyTable: 'Версии промпта',
    version: 'Версия',
    when: 'Когда',
    who: 'Кто',
    characters: 'Символов',
    actions: 'Действия',
    activeBadge: 'Действует',
    show: 'Показать',
    showVersion: 'Показать версию {{version}}',
    activate: 'Вернуть',
    activateVersion: 'Сделать действующей версию {{version}}',
    confirmTitle: 'Сделать действующей версию {{version}}?',
    confirmText:
      'AI начнёт читать этот текст не позже чем через 30 секунд. Нынешняя версия останется в истории.',
    confirm: 'Да, сделать действующей',
    versionText: 'Текст версии {{version}}',
  },
  models: {
    title: 'Модели',
    intro:
      'Модели, которые разрешены кодом, и их цены в долларах за 1 млн токенов. Новая модель добавляется обновлением. Модель и уровень рассуждения выбираются в настройках ниже.',
    table: 'Модели и цены',
    model: 'Модель',
    input: 'Вход',
    cachedInput: 'Вход из кеша',
    cacheWrite: 'Запись в кеш',
    output: 'Выход',
    efforts: 'Уровни рассуждения',
    inUse: 'Используется',
    default: 'По умолчанию',
  },
  settings: {
    title: 'Настройки AI',
    intro:
      'Те же настройки, что в разделе «Настройки», группы «AI» и «Темп ответа»; каждое изменение попадает в их журнал.',
    table: 'Настройки AI и темпа ответа',
  },
  usage: {
    todayTitle: 'Сегодня, {{date}}',
    enabled: 'AI включён',
    disabled: 'AI выключен',
    spent: 'Потрачено {{spent}} из {{budget}}',
    budgetBar: 'Доля дневного предела',
    model: 'Модель: {{model}}, рассуждение: {{effort}}',
    budgetSpent: 'Дневной предел исчерпан: AI не отвечает до полуночи по Бишкеку.',
    waiting:
      'Ждут менеджера, потому что AI не начал ход: без ключа модели — {{noKey}}, из-за предела — {{budget}}.',
    daysTitle: 'По дням',
    total: 'С {{from}} по {{to}}: {{total}}',
    empty: 'За эти дни AI ничего не потратил.',
    table: 'Расход по дням',
    date: 'День',
    modelColumn: 'Модель',
    runs: 'Проходов',
    input: 'Вход, токенов',
    cacheRead: 'Из кеша',
    cacheWrite: 'В кеш',
    output: 'Выход',
    cost: 'Стоимость',
  },
} as const;
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/ai-knowledge.spec.tsx apps/admin/src/pages/ai-knowledge-edit.spec.tsx apps/admin/src/pages/ai-page.spec.tsx apps/admin/src/pages/ai-prompts.spec.tsx`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  22 passed (22)` (с прежними `ai-page.spec.tsx` и `ai-prompts.spec.tsx`: вкладка «Промпты» по-прежнему первая).

- [ ] **Step 5: Прогнать все проверки, сборку и проверку админки**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; `Test Files  274 passed (274)` и `Tests  2899 passed (2899)`; сборка админки: `index-….js 431.68 kB │ gzip: 131.43 kB` (до части — `431.56 kB │ gzip: 131.37 kB`, +0,06 kB gzip), `ai-page-….js 16.82 kB │ gzip: 4.74 kB` (было `15.80 kB │ gzip: 4.37 kB`), отдельный `knowledge-tab-….js 18.58 kB │ gzip: 6.83 kB`; `e2e-smoke.sh`: `migrate: "applied":31`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`. В прогоне плана (до переноса и исправлений проверки) — ложное падение `samo-prices.spec.ts › a large answer` (`1 failed | 2893 passed (2894)`); отдельно — `Tests  59 passed (59)`, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/i18n/ru-knowledge.ts apps/admin/src/i18n/i18n.ts apps/admin/src/i18n/ru-ai.ts apps/admin/src/knowledge/knowledge-i18n.ts apps/admin/src/knowledge/use-knowledge.ts apps/admin/src/knowledge/article-dialog.tsx apps/admin/src/knowledge/knowledge-tab.tsx apps/admin/src/pages/ai-page.tsx apps/admin/src/pages/ai-knowledge.spec.tsx apps/admin/src/pages/ai-knowledge-edit.spec.tsx
git commit -m "feat(admin): the knowledge base tab — the articles by title and tags, a language, a state, page by page; an article written or edited from its version, no save without a change, Russian tags asked for a Kyrgyz one" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 3: История версий и «Вернуть», выключение, «Проверить поиск»

«История» статьи — версии страницами, новые сверху; новейшая — действующая («Действует»: каждая правка и каждый возврат — следующий номер); версия-копия подписана «копия версии N»; автор — имя или «удалённая учётная запись»; «Показать» — текст версии с заголовком, языком и тегами; «Вернуть» — после вопроса, копия версии становится новой (сверки `baseVersion` нет — явный выбор версии, как у промптов), история и список перечитываются. «Выключить» — только у включённой статьи, после вопроса (`DELETE`); включить снова — в окне статьи. «Проверить поиск» вверху вкладки: вопрос клиента и язык клиента → ровно ответ `GET /api/knowledge/search` (статьи с заголовком, датой и текстом, как их получит AI, или «ничего не найдено» с текстом ответа для AI); новый вопрос, пока прежний ещё идёт, отменяет прежний запрос; тот же вопрос — спрашивается заново.

**Files:**
- Create: `apps/admin/src/knowledge/article-text.tsx`, `apps/admin/src/knowledge/history-dialog.tsx`, `apps/admin/src/knowledge/search-check.tsx`
- Modify: `apps/admin/src/knowledge/knowledge-tab.tsx` (весь файл)
- Test: `apps/admin/src/pages/ai-knowledge-history.spec.tsx`, `apps/admin/src/pages/ai-knowledge-search.spec.tsx` (новые)

**Interfaces:**
- Consumes: задача 2 — `useKnowledgeVersions`, `useKnowledgeVersion`, `useActivateKnowledgeVersion`, `useDisableKnowledgeArticle`, `useKnowledgeSearch`, `useKnowledgeTranslation`, тексты `versions.*`, `check.*`, `disableDialog.*`; задача 1 — `languageOf`, `KnowledgeQuestion`.
- Produces: `ArticleText({ content, label })`, `HistoryDialog({ article, onClose })`, `SearchCheck()`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/ai-knowledge-history.spec.tsx`:

```tsx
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
```

Создайте `apps/admin/src/pages/ai-knowledge-search.spec.tsx`:

```tsx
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
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/ai-knowledge-history.spec.tsx apps/admin/src/pages/ai-knowledge-search.spec.tsx`

Expected: FAIL. `Unable to find role="button" and name "История статьи «Виза в Шенген»"` (четыре теста), `… "Выключить статью «Виза в Шенген»"` и `Unable to find role="region" and name "Проверить поиск"` (четыре теста); `Test Files  2 failed (2)`, `Tests  9 failed (9)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/knowledge/article-text.tsx`:

```tsx
import { Text } from '@mantine/core';

/**
 * The text of an article as it is: line breaks kept, a long one scrolls — and, scrolling, takes
 * the keyboard's focus, so it can be read without a mouse.
 */
export function ArticleText({ content, label }: { content: string; label: string }) {
  return (
    <Text
      component="pre"
      role="region"
      aria-label={label}
      tabIndex={0}
      size="sm"
      mah={320}
      p="xs"
      bg="var(--mantine-color-default-hover)"
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        overflowY: 'auto',
        fontFamily: 'inherit',
        margin: 0,
      }}
    >
      {content}
    </Text>
  );
}
```

Создайте `apps/admin/src/knowledge/history-dialog.tsx`:

```tsx
import type { KnowledgeArticleSummary, KnowledgeVersionSummary } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { ArticleText } from './article-text.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import {
  useActivateKnowledgeVersion,
  useKnowledgeVersion,
  useKnowledgeVersions,
} from './use-knowledge.js';

/** One version of the history: its text on request, and the way back to it. */
function VersionRow({
  version,
  current,
  onShow,
  onRestore,
}: {
  version: KnowledgeVersionSummary;
  current: boolean;
  onShow: () => void;
  onRestore: () => void;
}) {
  const { t } = useKnowledgeTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        {version.version}
        {version.restoredFrom !== null && (
          <Text span size="xs" c="dimmed">
            {` (${t('versions.copyOf', { version: version.restoredFrom })})`}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{formatDateTime(version.createdAt)}</Table.Td>
      <Table.Td>{version.createdBy ?? t('versions.removedAccount')}</Table.Td>
      <Table.Td>{version.title}</Table.Td>
      <Table.Td>{formatDecimal(version.length, 0)}</Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          {current && (
            <Badge variant="light" color="green">
              {t('versions.current')}
            </Badge>
          )}
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('versions.showVersion', { version: version.version })}
            onClick={onShow}
          >
            {t('versions.show')}
          </Button>
          {!current && (
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label={t('versions.restoreVersion', { version: version.version })}
              onClick={onRestore}
            >
              {t('versions.restore')}
            </Button>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The versions of an article, newest first (stage 5, part 3): read one, go back to an earlier one —
 * its copy becomes the next version, after a question. Every edit and every way back is the next
 * number, so the newest version is the current one.
 */
export function HistoryDialog({
  article,
  onClose,
}: {
  article: KnowledgeArticleSummary;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const versions = useKnowledgeVersions(article.id);
  const restore = useActivateKnowledgeVersion(article.id);
  const [shown, setShown] = useState<number>();
  const [confirm, setConfirm] = useState<number>();
  const text = useKnowledgeVersion(article.id, shown);

  let list: ReactNode;
  if (versions.data === undefined && !versions.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (versions.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(versions.error, common)}
        </Alert>
        <Button onClick={() => void versions.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const all = versions.data.pages.flatMap((page) => page.versions);
    const current = all[0]?.version;
    list = (
      <Stack align="flex-start">
        <Table.ScrollContainer minWidth={640} w="100%">
          <Table striped aria-label={t('versions.table')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('versions.version')}</Table.Th>
                <Table.Th>{t('versions.when')}</Table.Th>
                <Table.Th>{t('versions.who')}</Table.Th>
                <Table.Th>{t('title')}</Table.Th>
                <Table.Th>{t('characters')}</Table.Th>
                <Table.Th>{t('actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {all.map((version) => (
                <VersionRow
                  key={version.version}
                  version={version}
                  current={version.version === current}
                  onShow={() => setShown(version.version)}
                  onRestore={() => {
                    setConfirm(version.version);
                    setShown(version.version);
                  }}
                />
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {versions.hasNextPage && (
          <Button
            variant="default"
            loading={versions.isFetchingNextPage}
            onClick={() => void versions.fetchNextPage()}
          >
            {t('more')}
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('versions.heading', { title: article.title })}
      size="xl"
    >
      <Stack>
        {confirm !== undefined && (
          <Alert color="yellow" title={t('versions.confirmTitle', { version: confirm })}>
            <Stack gap="xs">
              <Text size="sm">
                {article.active ? t('versions.confirmText') : t('versions.confirmTextOff')}
              </Text>
              {restore.error && (
                <Text size="sm" c="red" role="alert">
                  {errorMessage(restore.error, common)}
                </Text>
              )}
              <Group gap="xs">
                <Button
                  size="xs"
                  // The question is above the list: focus (and the screen) goes to it.
                  autoFocus
                  loading={restore.isPending}
                  onClick={() =>
                    restore.mutate(confirm, { onSuccess: () => setConfirm(undefined) })
                  }
                >
                  {t('versions.confirm')}
                </Button>
                <Button size="xs" variant="default" onClick={() => setConfirm(undefined)}>
                  {t('cancel')}
                </Button>
              </Group>
            </Stack>
          </Alert>
        )}
        {list}
        {shown !== undefined && (
          <Stack gap={4}>
            <Title order={4}>{t('versions.versionText', { version: shown })}</Title>
            {text.data === undefined ? (
              text.isError ? (
                <Alert color="red" role="alert">
                  {errorMessage(text.error, common)}
                </Alert>
              ) : (
                <Loader size="sm" aria-label={common('app.loading')} />
              )
            ) : (
              <>
                <Text fw={500}>{text.data.title}</Text>
                <Text size="xs" c="dimmed">
                  {`${t(`languages.${text.data.language}`)} · ${
                    text.data.tags.length > 0
                      ? t('tags', { tags: text.data.tags.join(', ') })
                      : t('versions.noTags')
                  }`}
                </Text>
                <ArticleText
                  content={text.data.content}
                  label={t('versions.versionText', { version: shown })}
                />
              </>
            )}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
```

Создайте `apps/admin/src/knowledge/search-check.tsx`:

```tsx
import {
  KNOWLEDGE_ARTICLE_CHARS,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_QUERY_MAX,
  KNOWLEDGE_RESULTS_CHARS,
  KNOWLEDGE_RESULTS_MAX,
  type KnowledgeLanguage,
  type KnowledgeSearchResponse,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Loader,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { type FormEvent, type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeQuestion } from '../api/knowledge.js';
import { formatDay, formatDecimal } from '../format.js';
import { ArticleText } from './article-text.js';
import { charCount, languageOf } from './knowledge-form.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeSearch } from './use-knowledge.js';

/** The answer of the search as the AI gets it: the articles, or what to do when there are none. */
function Answer({ answer }: { answer: KnowledgeSearchResponse }) {
  const { t } = useKnowledgeTranslation();
  if (answer.status === 'not_found') {
    return (
      <Stack gap={4}>
        <Text role="status">{t('check.notFound')}</Text>
        <ArticleText content={answer.message ?? ''} label={t('check.answer')} />
      </Stack>
    );
  }
  return (
    <Stack gap="xs">
      <Text role="status">{t('check.found', { n: answer.articles.length })}</Text>
      {answer.articles.map((article) => (
        <Paper key={article.id} withBorder p="sm" component="article" aria-label={article.title}>
          <Stack gap={4}>
            <Text fw={600}>{article.title}</Text>
            <Text size="xs" c="dimmed">
              {t('check.updated', { date: formatDay(article.updated) })}
            </Text>
            <ArticleText
              content={article.content}
              label={t('check.articleText', { title: article.title })}
            />
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

/**
 * «Проверить поиск» (stage 5, part 3): a question as a customer would ask it, in the customer's
 * language, and exactly what the tool `search_knowledge_base` would give the AI for it — at most
 * KNOWLEDGE_RESULTS_MAX articles, cut as the AI reads them. A question asked while another is in
 * flight drops the earlier request; the same question again asks again (an article may have
 * changed).
 */
export function SearchCheck() {
  const { t, common } = useKnowledgeTranslation();
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<KnowledgeLanguage>('ru');
  const [problem, setProblem] = useState<'required' | 'tooLong'>();
  const [question, setQuestion] = useState<KnowledgeQuestion | null>(null);
  const search = useKnowledgeSearch(question);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const q = text.trim();
    if (q === '') {
      setProblem('required');
      return;
    }
    if (charCount(q) > KNOWLEDGE_QUERY_MAX) {
      setProblem('tooLong');
      return;
    }
    if (question !== null && question.q === q && question.language === language) {
      void search.refetch();
      return;
    }
    setQuestion({ q, language });
  };

  let answer: ReactNode = null;
  if (question !== null) {
    if (search.isError) {
      answer = (
        <Alert color="red" role="alert">
          {errorMessage(search.error, common)}
        </Alert>
      );
    } else if (search.data === undefined) {
      answer = <Loader size="sm" aria-label={common('app.loading')} />;
    } else {
      answer = <Answer answer={search.data} />;
    }
  }

  return (
    <Paper withBorder p="md" component="section" aria-label={t('check.title')}>
      <Stack gap="sm">
        <Title order={3}>{t('check.title')}</Title>
        <Text size="sm" c="dimmed">
          {t('check.intro', {
            results: KNOWLEDGE_RESULTS_MAX,
            article: formatDecimal(KNOWLEDGE_ARTICLE_CHARS, 0),
            total: formatDecimal(KNOWLEDGE_RESULTS_CHARS, 0),
          })}
        </Text>
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="xs" align="flex-start">
            <Group align="flex-start" wrap="wrap" w="100%">
              <TextInput
                flex={1}
                miw={240}
                label={t('check.query')}
                description={t('check.queryHint')}
                value={text}
                onChange={(event) => {
                  setText(event.currentTarget.value);
                  setProblem(undefined);
                }}
                error={
                  problem === undefined
                    ? undefined
                    : problem === 'required'
                      ? t('check.required')
                      : t('check.tooLong', { max: formatDecimal(KNOWLEDGE_QUERY_MAX, 0) })
                }
              />
              <NativeSelect
                label={t('check.language')}
                description={t('check.languageHint')}
                value={language}
                data={KNOWLEDGE_LANGUAGES.map((value) => ({
                  value,
                  label: t(`languages.${value}`),
                }))}
                onChange={(event) => setLanguage(languageOf(event.currentTarget.value))}
              />
            </Group>
            {/* Not disabled while a question is in flight: another may be asked, dropping it. */}
            <Button type="submit" variant="default">
              {t('check.run')}
            </Button>
          </Stack>
        </form>
        <div>{answer}</div>
      </Stack>
    </Paper>
  );
}
```

Замените содержимое `apps/admin/src/knowledge/knowledge-tab.tsx` целиком на:

```tsx
import {
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticleSummary,
  type KnowledgeLanguage,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeFilter } from '../api/knowledge.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { ArticleDialog } from './article-dialog.js';
import { HistoryDialog } from './history-dialog.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { SearchCheck } from './search-check.js';
import { useDisableKnowledgeArticle, useKnowledgeArticles } from './use-knowledge.js';

/** What customers ask an agency besides tours: the topics an empty knowledge base suggests. */
const TOPICS = ['visa', 'documents', 'payment', 'cancel', 'insurance'] as const;
const ANY = 'any';
const STATES = [ANY, 'on', 'off'] as const;
type StateFilter = (typeof STATES)[number];
/** The list asks again this long after the last key of its search, not on every key. */
export const QUERY_DEBOUNCE_MS = 300;

/** No article yet: what to begin with, and the way to the first one. */
function EmptyBase({ onCreate }: { onCreate: () => void }) {
  const { t } = useKnowledgeTranslation();
  return (
    <Paper withBorder p="md" component="section" aria-label={t('empty.title')}>
      <Stack gap="xs" align="flex-start">
        <Title order={3}>{t('empty.title')}</Title>
        <Text size="sm">{t('empty.text')}</Text>
        <List size="sm" spacing={4}>
          {TOPICS.map((topic) => (
            <List.Item key={topic}>{t(`empty.topics.${topic}`)}</List.Item>
          ))}
        </List>
        <Button onClick={onCreate}>{t('empty.first')}</Button>
      </Stack>
    </Paper>
  );
}

/** One article of the list: title and tags, language, length, last change, state; its actions. */
function ArticleRow({
  article,
  onEdit,
  onHistory,
  onDisable,
}: {
  article: KnowledgeArticleSummary;
  onEdit: () => void;
  onHistory: () => void;
  onDisable: () => void;
}) {
  const { t } = useKnowledgeTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text size="sm" fw={500}>
          {article.title}
        </Text>
        {article.tags.length > 0 && (
          <Text size="xs" c="dimmed">
            {t('tags', { tags: article.tags.join(', ') })}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{t(`languages.${article.language}`)}</Table.Td>
      <Table.Td>{formatDecimal(article.length, 0)}</Table.Td>
      <Table.Td>{formatDateTime(article.updatedAt)}</Table.Td>
      <Table.Td>
        <Badge variant="light" color={article.active ? 'green' : 'gray'}>
          {article.active ? t('active') : t('inactive')}
        </Badge>
      </Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('editArticle', { title: article.title })}
            onClick={onEdit}
          >
            {t('edit')}
          </Button>
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('historyOf', { title: article.title })}
            onClick={onHistory}
          >
            {t('history')}
          </Button>
          {article.active && (
            <Button
              size="compact-xs"
              variant="subtle"
              color="red"
              aria-label={t('disableArticle', { title: article.title })}
              onClick={onDisable}
            >
              {t('disable')}
            </Button>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/** Switching an article off, after a question: the AI no longer finds it, its versions stay. */
function DisableDialog({
  article,
  onClose,
}: {
  article: KnowledgeArticleSummary;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const disable = useDisableKnowledgeArticle();
  return (
    <Modal opened onClose={onClose} title={t('disableDialog.title')}>
      <Stack>
        <Text size="sm">{t('disableDialog.text', { title: article.title })}</Text>
        {disable.error && (
          <Alert color="red" role="alert">
            {errorMessage(disable.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={disable.isPending}
            onClick={() => disable.mutate(article.id, { onSuccess: onClose })}
          >
            {t('disableDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The dialog open over the list, if any. */
type Dialog =
  | { kind: 'edit'; id: string | null }
  | { kind: 'history'; article: KnowledgeArticleSummary }
  | { kind: 'disable'; article: KnowledgeArticleSummary };

/**
 * The knowledge base of the AI (spec, sections 4 «Управление», 7 and 9; stage 5, part 3),
 * administrators only: the articles page by page, newest first, found by the words of a title or a
 * tag, by language and by state; an article written or edited in its dialog, its history and the
 * way back, switching it off; «Проверить поиск» — what the AI would get for a question.
 */
export function KnowledgeTab() {
  const { t, common } = useKnowledgeTranslation();
  const [query, setQuery] = useState('');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const [language, setLanguage] = useState<KnowledgeLanguage | null>(null);
  const [state, setState] = useState<StateFilter>(ANY);
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => setDialog(undefined);
  const filter: KnowledgeFilter = {
    q: words,
    language,
    active: state === ANY ? null : state === 'on',
  };
  const articles = useKnowledgeArticles(filter);

  let list: ReactNode;
  if (articles.data === undefined && !articles.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (articles.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(articles.error, common)}
        </Alert>
        <Button onClick={() => void articles.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = articles.data.pages.flatMap((page) => page.articles);
    const filtered = words !== '' || language !== null || state !== ANY;
    if (rows.length === 0 && !filtered) {
      list = <EmptyBase onCreate={() => setDialog({ kind: 'edit', id: null })} />;
    } else if (rows.length === 0) {
      list = <Text c="dimmed">{t('nothingFound')}</Text>;
    } else {
      list = (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={760} w="100%">
            <Table striped aria-label={t('table')} aria-busy={articles.isPlaceholderData}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('title')}</Table.Th>
                  <Table.Th>{t('language')}</Table.Th>
                  <Table.Th>{t('characters')}</Table.Th>
                  <Table.Th>{t('updated')}</Table.Th>
                  <Table.Th>{t('state')}</Table.Th>
                  <Table.Th>{t('actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((article) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    onEdit={() => setDialog({ kind: 'edit', id: article.id })}
                    onHistory={() => setDialog({ kind: 'history', article })}
                    onDisable={() => setDialog({ kind: 'disable', article })}
                  />
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {articles.hasNextPage && (
            <Button
              variant="default"
              loading={articles.isFetchingNextPage}
              onClick={() => void articles.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
    }
  }

  return (
    <Stack>
      <Text c="dimmed">{t('intro')}</Text>
      <SearchCheck />
      <Group align="flex-end" wrap="wrap">
        <TextInput
          label={t('filters.query')}
          description={t('filters.queryHint')}
          value={query}
          maxLength={KNOWLEDGE_TITLE_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          w={280}
        />
        <NativeSelect
          label={t('filters.language')}
          value={language ?? ANY}
          data={[
            { value: ANY, label: t('filters.anyLanguage') },
            ...KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) })),
          ]}
          onChange={(event) =>
            setLanguage(
              KNOWLEDGE_LANGUAGES.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          label={t('filters.state')}
          value={state}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) =>
            setState(STATES.find((item) => item === event.currentTarget.value) ?? ANY)
          }
        />
        <Button onClick={() => setDialog({ kind: 'edit', id: null })}>{t('create')}</Button>
      </Group>
      {list}
      {dialog?.kind === 'edit' && <ArticleDialog id={dialog.id} onClose={close} />}
      {dialog?.kind === 'history' && <HistoryDialog article={dialog.article} onClose={close} />}
      {dialog?.kind === 'disable' && <DisableDialog article={dialog.article} onClose={close} />}
    </Stack>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/ai-knowledge-history.spec.tsx apps/admin/src/pages/ai-knowledge-search.spec.tsx apps/admin/src/pages/ai-knowledge.spec.tsx apps/admin/src/pages/ai-knowledge-edit.spec.tsx`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  22 passed (22)`.

- [ ] **Step 5: Прогнать все проверки, сборку и проверку админки**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; `Test Files  276 passed (276)` и `Tests  2908 passed (2908)` (в итоговой проверке — одно ложное падение `samo-prices.spec.ts › a large answer`, отдельно файл — `Tests  59 passed (59)`); сборка админки: `index-….js 431.63 kB │ gzip: 131.39 kB` (+0,02 kB gzip к основе), `ai-page-….js 16.82 kB │ gzip: 4.78 kB`, `knowledge-tab-….js 27.15 kB │ gzip: 8.61 kB`; `e2e-smoke.sh`: `migrate: "applied":31`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/knowledge/article-text.tsx apps/admin/src/knowledge/history-dialog.tsx apps/admin/src/knowledge/search-check.tsx apps/admin/src/knowledge/knowledge-tab.tsx apps/admin/src/pages/ai-knowledge-history.spec.tsx apps/admin/src/pages/ai-knowledge-search.spec.tsx
git commit -m "feat(admin): the history of an article and the way back, switching an article off, and «Проверить поиск» — exactly what the AI would get, an earlier question in flight dropped" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 4: Документы

Корневой README — раздел «Админка» (строка раздела «AI»: вкладка «База знаний»); карта этапа 5 — строка части 3 в таблице частей, «Переносы из части 3 (план)» и «Итоги частей»; этот план — в папку этапа (копия с числами прогона; исправления проверок вносятся в него вместе с кодом). Спецификация не меняется: раздел 9 уже называет «базу знаний» в «AI» и `GET/POST/PUT/DELETE /knowledge`.

**Files:**
- Create: `docs/superpowers/plans/2026-10-14-stage-5/03-knowledge-admin.md` (этот план, копией)
- Modify: `README.md`, `docs/superpowers/plans/2026-10-14-stage-5/README.md` (правка скриптом)

**Interfaces:** нет (документы).

- [ ] **Step 1: Обновить документы**

Run:

```bash
node --input-type=module - <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

/** Each edit: the text found exactly once, and what it becomes. Nothing is written on a miss. */
const edit = (path, edits) => {
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of edits) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${path}: ${count} places for «${from.slice(0, 60)}»`);
    text = text.replace(from, () => to);
  }
  return () => writeFileSync(path, text);
};

const writes = [
  edit('README.md', [
    [
      'история версий с возвратом прежней), модели с ценами и настройки групп «AI» и «Темп ответа»',
      'история версий с возвратом прежней), база знаний (этап 5, часть 3; `apps/admin/src/knowledge/`, своё пространство текстов i18n `knowledge`, файл вкладки грузится при первом открытии: статьи страницами с поиском по заголовку и тегам, языком и состоянием; окно статьи — заголовок, язык, теги через запятую, текст со счётчиком, «Включена»; «Сохранить» только при изменении, правка поверх чужой — «Статью изменили, пока вы её правили»; у кыргызской статьи — подсказка добавить русские теги; история версий с возвратом, выключение; «Проверить поиск» — ровно то, что получит AI на вопрос клиента), модели с ценами и настройки групп «AI» и «Темп ответа»',
    ],
  ]),
  edit('docs/superpowers/plans/2026-10-14-stage-5/README.md', [
    ['| нет | M, 4–5 задач |', '| нет | M, 4–5 задач (план — 4: с документами) |'],
    [
      '\n## 6. Учесть из этапов 1–4',
      `
### Переносы из части 3 (план)

Решения части 3 (план \`03-knowledge-admin.md\`), которые касаются следующих частей, и что оставлено.

- **Часть 7.** Живая проверка: статьи владельца (или черновики) проверить «Проверить поиск» в «AI» → «База знаний» теми вопросами, что задают клиенты, на \`ru\` и \`ky\` — промахи («Ничего не найдено» при статье на эту тему) записать в «Итоги» как повод для тегов или эмбеддингов (карта, раздел 3).
- **Тексты разделов.** Тексты базы знаний — своё пространство i18n \`knowledge\`, которое вкладка добавляет при первом открытии (\`knowledge/knowledge-i18n.ts\`); остальные тексты раздела «AI» (\`ru-ai.ts\`) и «Заявок» (\`ru-leads.ts\`) по-прежнему в основном файле (перенос части 6 этапа 4 «тексты разделов — отдельными пространствами») — тем же приёмом, когда понадобится уменьшить основной файл.
- **Оставлено:** «Вернуть» в истории статьи сверки \`baseVersion\` не делает (как у промптов); включить статью — только из окна статьи (флажок «Включена»), отдельной кнопки в строке нет; поиск списка — подстрока заголовка и тегов, как у API (без форм слов: формы слов — у «Проверить поиск»); в «Проверить поиск» нет показа, какой способ нашёл статью (слова, триграммы) — API его не отдаёт; менеджеры базу знаний не видят (вопрос 3 части 2); вопрос «Вернуть» у «Промптов» (\`ai/prompts-tab.tsx\`) — без фокуса, приём — \`autoFocus\` на «Да, вернуть», как в истории статьи; поле поиска списка: \`maxLength={KNOWLEDGE_TITLE_MAX}\` браузер считает в UTF-16 — строже контракта на эмодзи (для поиска по заголовку безразлично); окно статьи после 409 — только «скопируйте и откройте снова» (как у промптов), слияния текста нет.

**Вопросы владельцу** (координатор передаёт после слияния): (1) статьи базы знаний — 5–10 на темы «визы, документы, оплата и рассрочка, отмена и возврат, страховка, контакты офиса» (вопрос 1 части 2): раздел готов, примеры тем показаны в пустом разделе; после первых статей — проверить их «Проверить поиск» вопросами клиентов; (2) подсказка «к кыргызской статье добавляйте русские теги» сделана в окне статьи (вопрос 2 части 2 — ответ по умолчанию; если нужно иначе — сказать); (3) база знаний пока только у администратора (вопрос 3 части 2).

## 6. Учесть из этапов 1–4`,
    ],
    [
      '`pg_trgm` 1.6 есть в образе сервера, роль `amin` — владелец базы.\n',
      `\`pg_trgm\` 1.6 есть в образе сервера, роль \`amin\` — владелец базы.
- **Часть 3** — план \`03-knowledge-admin.md\` (4 задачи: запросы и правила окна статьи; вкладка «База знаний» со списком и окном статьи; история с возвратом, выключение и «Проверить поиск»; документы). Основа — ветка \`stage-5-part-2\` e6a590f, перенесена на \`main\` 9fc9d22 (\`git rebase --onto main e6a590f stage-5-part-3\`). Миграций нет. Тесты: 2875 → 2908 (270 → 276 файлов) после переноса и исправлений проверки (на основе — 2873 → 2901). Основной файл сборки админки: 131,37 → 131,39 kB gzip (+0,02); вкладка — отдельный файл 8,61 kB gzip. \`e2e-smoke.sh\` — 4 passed, \`error lines: 0\`; \`check-files\` — 0 расхождений.
`,
    ],
  ]),
];
for (const write of writes) write();
console.log('docs updated');
JS
```

Expected: `docs updated`.

Скопируйте этот план в `docs/superpowers/plans/2026-10-14-stage-5/03-knowledge-admin.md`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  276 passed (276)` и `Tests  2908 passed (2908)` (документы тестов не меняют).

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-14-stage-5/README.md docs/superpowers/plans/2026-10-14-stage-5/03-knowledge-admin.md
git commit -m "docs(stage-5): part 3 plan, the knowledge base tab in the README, the carry-overs and the questions" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
