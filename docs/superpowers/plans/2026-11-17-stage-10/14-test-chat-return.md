# Этап 10, часть 14 — тестовый чат как WhatsApp; ход AI при «Вернуть AI»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть простая (тестовый инструмент и назначение хода; список отелей, цены и заявки не меняются) — проверяющих нет.

**Источник.** `.claude/tasks/task.md` (по `main` `d1dcdbe0`): «Задача 9» (пункты 1–5; пункт 6 — владелец после выкладки), «Задача 4» (пункты 1–4), «Решения владельца» № 6: «пусть тест чат работает также как и в вотсапе».

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-14` от `main` `d1dcdbe0` (новые файлы — `apply-step.mjs`, правки — блоками `diff` этого текста), коммит на задачу; выводы — в итогах части карты этапа.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Поиск тестового чата | Своя обёртка передаёт `pageSize`, `hotel`, `candidates`, `forAi`; `direction`, `destination`, `newYear`, `cheaper` теряются; методов `datePrices`, `departuresTo`, `emptyLook`, `countriesOfPlace`, `searchOffers` нет | `searchWithoutConversation`: каждый метод из `AI_SEARCH_METHODS` (тот же список, что у `AiTools`), параметры — как есть, без одного `conversationId` |
| Прочие зависимости инструментов | `linkSearch`, `destinations`, `priority` — пустые заглушки; `links` и `contents` — урезанный тип | Те же, что у настоящего хода (`AiTurnModule`): `HotelLinkSearch`, `DestinationCalendar`, `PriorityHotels`; `links`, `contents` — полностью |
| Отличия от настоящего хода | Разбросаны | Одна функция `testChatTools` (`test-chat-tools.ts`): поиск и варианты отеля — без диалога; показанные предложения и заявки — мира теста (заявка не создаётся, как и было); у каждого отличия — комментарий с причиной |
| «Вернуть AI» | Только режим | Последнее сообщение диалога (не заметка системы, не удалённое, не отменённое) — клиента и не старше `whatsapp.maxReplyAgeMinutes` (Instagram — `instagram.maxReplyAgeMinutes`): ход назначается тем же `AiTurnSchedule.schedule`, что при новом сообщении; ход уже назначен или идёт — нет; прочие условия (AI включён, номер разрешён, бюджет, ключ) проверяет задание хода, как всегда |
| Админка | — | Под кнопками заголовка при «Вернуть AI» — строка: «Если вернуть AI, он сразу ответит на последние сообщения клиента.» или «Если вернуть AI, сразу он не ответит — только на следующее сообщение клиента.» (поле `aiAnswersOnReturn` карточки диалога) |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, тесты админки одним прогоном, `pnpm build`.
2. Живая модель и сервер не используются. Миграций нет.
3. Промпт и описания инструментов не меняются.
4. Настоящий ход (WhatsApp, Instagram) не меняется: прежние тесты инструментов проходят без правки ожиданий.

---

### Task 1: Тестовый чат — те же поиск и инструменты, что настоящий ход

**Files:**
- Create: `apps/api/src/ai/test-chat/test-chat-tools.ts`, `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тест (падает: модуля нет)**

Создайте `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { NO_DESTINATIONS } from '../../destinations/destination-calendar.js';
import { NO_LINK_SEARCH } from '../../hotels/hotel-link-search.js';
import { NO_HOTEL_LINKS } from '../../hotels/hotel-links.js';
import { NO_KNOWLEDGE } from '../../knowledge/knowledge-search.js';
import { NO_PRIORITY_HOTELS } from '../../priority-hotels/priority-hotels.js';
import { NO_HOTEL_DETAILS } from '../../search/hotel-details.js';
import { NO_HOTEL_FINDER } from '../../search/hotel-finder.js';
import { NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
import { NO_OFFER_CONTENTS } from '../../search/offer-contents.js';
import { type StoredOffer, toOfferSummary } from '../../search/search-store.js';
import type {
  AiSearchResponse,
  AiSearchResults,
  SearchOptions,
} from '../../search/search.service.js';
import { AI_SEARCH_METHODS, AiTools } from '../ai-tools.js';
import type { ShownOffer } from '../conversation-offers.js';
import {
  searchWithoutConversation,
  type TestChatToolWorld,
  testChatTools,
  type TurnSearch,
  type TurnToolDeps,
} from './test-chat-tools.js';

/*
 * The test chat works as WhatsApp does (stage 10, part 14; the owner, 2026-11-19): its tools are
 * a customer's turn's, but for the conversation — none of the customer (testChatTools).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12';

const offer = (id: string, hotel: string, resort: string): StoredOffer => ({
  id,
  searchId: 's1',
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: resort,
  resortName: resort,
  stars: 5,
  category: '5*',
  room: 'Standard',
  meal: 'BB',
  checkIn: '2026-12-26',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1500,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'ОАЭ из Бишкека' },
  hotelKey: `sup:${hotel}`,
  createdAt: new Date('2026-11-19T00:00:00.000Z'),
});

/** The search of the owner's case (19.11.2026 19:30): «а есть на новый год?» after Абу-Даби. */
const NEW_YEAR = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-12-24',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Абу-Даби',
  new_year: true,
  direction: 'Abu Dhabi',
  cheaper: true,
  rooms: null,
};

/** The six directions of the UAE the search found (the answer of 19:30 and 19:38). */
const UAE = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ras Al Khaimah', 'Fujairah', 'Ajman'];
const ABU_DHABI = offer('a1', 'Abu Dhabi Hotel', 'Abu Dhabi');

const results = (offers: StoredOffer[]): AiSearchResults => ({
  kind: 'results',
  searchId: 's1',
  partial: false,
  cached: false,
  searchedAt: '2026-11-19T00:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers: offers.map((one) => toOfferSummary(one)),
});

/**
 * The search of the suppliers as SearchService answers the AI: the directions to choose from when
 * the AI names none (aiScope: neither `direction` nor `destination`), else the list of the one named.
 */
const scoped = (_query: SearchQuery, options: SearchOptions): AiSearchResponse =>
  (options.direction ?? options.destination ?? null) === null
    ? {
        ...results([]),
        total: UAE.length,
        directions: UAE.map((name) => ({
          name,
          otherNames: [],
          hotels: 1,
          price: 1500,
          currency: 'USD',
          priceKgs: null,
          tours: [],
          departureTimes: [],
        })),
      }
    : results([ABU_DHABI]);

/** Every method the tools ask, recording what the search is asked. */
function recording(answer: (query: SearchQuery, options: SearchOptions) => AiSearchResponse) {
  const asked: { query: SearchQuery; options: SearchOptions }[] = [];
  const search: TurnSearch = {
    search: (query, options = {}) => {
      asked.push({ query, options });
      return Promise.resolve(answer(query, options));
    },
    datePrices: () => Promise.resolve([]),
    departuresTo: () => Promise.resolve([]),
    aiList: (_searchId, offers) => Promise.resolve([...offers]),
    countriesOfPlace: () => Promise.resolve([]),
    emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
    searchOffers: () => Promise.resolve([]),
  };
  return { search, asked };
}

/** The offers shown and the leads: the conversation's for the turn, the test's for the test chat. */
function worldOf(offers: readonly StoredOffer[]): TestChatToolWorld {
  let numbered: readonly string[] = [];
  return {
    number: (_id, ids) => {
      numbered = ids;
      return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
    },
    find: unused,
    current: () =>
      Promise.resolve(
        numbered.map((id, at): ShownOffer => ({
          ...offers.find((one) => one.id === id)!,
          number: at + 1,
          list: 1,
          index: at + 1,
          current: true,
        })),
      ),
    create: unused,
  };
}

/** What AiTurnModule gives AiTools, but the offers shown and the leads. */
const depsOf = (search: TurnSearch): TurnToolDeps => ({
  search,
  options: { options: unused },
  settings,
  prompts: { active: unused },
  knowledge: NO_KNOWLEDGE,
  hotels: NO_HOTEL_DETAILS,
  links: NO_HOTEL_LINKS,
  variants: NO_HOTEL_VARIANTS,
  linkSearch: NO_LINK_SEARCH,
  destinations: NO_DESTINATIONS,
  hotelFinder: NO_HOTEL_FINDER,
  contents: NO_OFFER_CONTENTS,
  priority: NO_PRIORITY_HOTELS,
});

/** The tools of a customer's turn over these: every argument, as the injection gives them. */
const turnTools = (deps: TurnToolDeps, world: TestChatToolWorld) =>
  new AiTools(
    deps.search,
    deps.options,
    world,
    deps.settings,
    world,
    deps.prompts,
    deps.knowledge,
    deps.hotels,
    deps.links,
    deps.variants,
    deps.linkSearch,
    deps.destinations,
    deps.hotelFinder,
    deps.contents,
    deps.priority,
  );

/** The properties of the tools that hold what they are made of (not their definitions). */
const madeOf = (tools: AiTools): Record<string, unknown> =>
  Object.fromEntries(Object.entries(tools).filter(([key]) => key !== 'definitions'));

describe('the tools of the test chat are those of a customer turn (stage 10, part 14)', () => {
  it('passes on every method of the search the tools ask — and the tools ask no other', () => {
    const { search } = recording(scoped);
    expect(Object.keys(searchWithoutConversation(search)).sort()).toEqual(
      [...AI_SEARCH_METHODS].sort(),
    );
    // A method the tools start asking is in the list, so the test chat passes it on too.
    const source = readFileSync(new URL('../ai-tools.ts', import.meta.url), 'utf8');
    const asked = new Set([...source.matchAll(/this\.search\.(\w+)/gu)].map((match) => match[1]));
    expect([...asked].sort()).toEqual([...AI_SEARCH_METHODS].sort());
  });

  it('is made of what the turn is made of: the same services, but the search and the variants without the conversation and the offers shown and the leads of the test', () => {
    const deps = depsOf(recording(scoped).search);
    const world = worldOf([]);
    const turn = madeOf(turnTools(deps, world));
    const chat = madeOf(testChatTools(deps, world));
    // An argument the tools get one day and the test chat does not pass — another set of names.
    expect(Object.keys(chat).sort()).toEqual([...Object.keys(deps), 'shown', 'leads'].sort());
    expect(Object.keys(chat).sort()).toEqual(Object.keys(turn).sort());
    for (const [key, value] of Object.entries(turn)) {
      if (key === 'search' || key === 'variants') expect(chat[key]).not.toBe(value);
      else expect(chat[key]).toBe(value);
    }
  });

  it('asks the search with what the turn asks it, but the conversation — direction, New Year, cheaper, and each room', async () => {
    const rooms = {
      ...NEW_YEAR,
      cheaper: false,
      adults: 3,
      rooms: [
        { adults: 2, children_ages: [] },
        { adults: 1, children_ages: [] },
      ],
    };
    const asks = async (make: typeof turnTools | typeof testChatTools) => {
      const { search, asked } = recording(() => ({ kind: 'unavailable', reason: 'no_suppliers' }));
      const tools = make(depsOf(search), worldOf([]));
      for (const input of [NEW_YEAR, rooms]) {
        await tools.call('search_tours', JSON.stringify(input), { conversationId: CONVERSATION });
      }
      return asked;
    };
    const turn = await asks(turnTools);
    const chat = await asks(testChatTools);

    expect(turn.map((one) => one.options.conversationId)).toEqual([
      CONVERSATION,
      CONVERSATION,
      CONVERSATION,
    ]);
    expect(turn[0]!.options).toMatchObject({
      direction: 'Abu Dhabi',
      destination: 'Абу-Даби',
      newYear: true,
      cheaper: true,
    });
    expect(turn.slice(1).map((one) => one.query.adults)).toEqual([2, 1]);
    expect(chat).toEqual(
      turn.map(({ query, options }) => {
        const rest = { ...options };
        delete rest.conversationId;
        return { query, options: rest };
      }),
    );
  });

  it('lists Абу-Даби for «а есть на новый год?» after Абу-Даби, not the directions of the UAE (19.11.2026 19:30)', async () => {
    const { search } = recording(scoped);
    const tools = testChatTools(depsOf(search), worldOf([ABU_DHABI]));

    const result = await tools.call('search_tours', JSON.stringify(NEW_YEAR), {
      conversationId: CONVERSATION,
    });

    expect(result.output['status']).toBe('found');
    expect(result.output['offers']).toMatchObject([{ offer: '№1', hotel: 'Abu Dhabi Hotel' }]);
    expect(result.list?.text).toContain('Abu Dhabi Hotel');
  });
});
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/test-chat/test-chat-tools.spec.ts`
Expected: FAIL — `Cannot find module './test-chat-tools.js'`.

- [ ] **Step 2: Список методов поиска у `AiTools`, сборка инструментов тестового чата**

В `apps/api/src/ai/ai-tools.ts` перед комментарием к `export interface ToolContext` (`/**` над ним; в блоке ниже — сокращённо) — список методов поиска, и тип аргумента `search` конструктора — из него:

```diff
+/**
+ * The methods of the search the tools ask (stage 10, part 14): a customer's turn gets SearchService
+ * with each of them; the test chat passes each on without the conversation
+ * (searchWithoutConversation), and its test holds this list to what the tools ask.
+ */
+export const AI_SEARCH_METHODS = [
+  'search',
+  'datePrices',
+  'departuresTo',
+  'aiList',
+  'countriesOfPlace',
+  'emptyLook',
+  'searchOffers',
+] as const satisfies readonly (keyof SearchService)[];
+export type AiSearchMethod = (typeof AI_SEARCH_METHODS)[number];
+
 export interface ToolContext {
```

```diff
     @Inject(SearchService)
     private readonly search: Pick<SearchService, 'search'> &
-      Partial<
-        Pick<
-          SearchService,
-          | 'datePrices'
-          | 'departuresTo'
-          | 'aiList'
-          | 'countriesOfPlace'
-          | 'emptyLook'
-          | 'searchOffers'
-        >
-      >,
+      Partial<Pick<SearchService, Exclude<AiSearchMethod, 'search'>>>,
```

Создайте `apps/api/src/ai/test-chat/test-chat-tools.ts`:

```ts
import type { SearchService } from '../../search/search.service.js';
import { type AiSearchMethod, AiTools } from '../ai-tools.js';

type ToolArgs = ConstructorParameters<typeof AiTools>;

/** The search as a customer's turn has it (SearchService): every method the tools ask. */
export type TurnSearch = Pick<SearchService, AiSearchMethod>;

/**
 * What the tools of a customer's turn are made of — AiTurnModule gives AiTools these by injection —
 * but the offers shown and the leads, which are a conversation's. The names are AiTools' own (its
 * properties), which the test of the test chat compares with the tools'.
 */
export interface TurnToolDeps {
  search: TurnSearch;
  options: ToolArgs[1];
  settings: ToolArgs[3];
  prompts: ToolArgs[5];
  knowledge: NonNullable<ToolArgs[6]>;
  hotels: NonNullable<ToolArgs[7]>;
  links: NonNullable<ToolArgs[8]>;
  variants: NonNullable<ToolArgs[9]>;
  linkSearch: NonNullable<ToolArgs[10]>;
  destinations: NonNullable<ToolArgs[11]>;
  hotelFinder: NonNullable<ToolArgs[12]>;
  contents: NonNullable<ToolArgs[13]>;
  priority: NonNullable<ToolArgs[14]>;
}

/** The world of the test (TestChatWorld): the offers it showed, and the leads it only describes. */
export type TestChatToolWorld = ToolArgs[2] & ToolArgs[4];

/** The options as given, without the conversation. */
function withoutConversation<T extends { conversationId?: string }>(
  options: T,
): Omit<T, 'conversationId'> {
  const rest = { ...options };
  delete rest.conversationId;
  return rest;
}

/**
 * The search of a customer's turn for the test chat (stage 10, part 14): every method, everything
 * passed on as the tools give it, but `conversationId` — the test's turn is no conversation
 * (`searches.conversation_id` is a conversation's); its searches and lists are stored without one.
 */
export function searchWithoutConversation(search: TurnSearch): TurnSearch {
  return {
    search: (query, options = {}) => search.search(query, withoutConversation(options)),
    datePrices: (searchId) => search.datePrices(searchId),
    departuresTo: (country) => search.departuresTo(country),
    aiList: (searchId, offers, options) =>
      search.aiList(searchId, offers, withoutConversation(options)),
    countriesOfPlace: (place) => search.countriesOfPlace(place),
    emptyLook: (query, searched, place) => search.emptyLook(query, searched, place),
    searchOffers: (searchId, limit, scope) => search.searchOffers(searchId, limit, scope),
  };
}

/**
 * The tools of the test chat (stage 6, part 5b; stage 10, part 14: «пусть тест чат работает так
 * же, как и в вотсапе»): AiTools made of what a customer's turn is made of, with these differences
 * only — each for there being no conversation of a customer.
 */
export function testChatTools(deps: TurnToolDeps, world: TestChatToolWorld): AiTools {
  return new AiTools(
    // The searches are stored without a conversation: the turn's id is not one.
    searchWithoutConversation(deps.search),
    deps.options,
    // The offers shown are the test's, numbered in its row (`ai_test_turns.shown`), not a
    // conversation's.
    world,
    deps.settings,
    // No lead is made: `create_lead` is simulated, the report tells what the AI would hand over.
    world,
    deps.prompts,
    deps.knowledge,
    deps.hotels,
    deps.links,
    // The search of the variants of a hotel is stored without a conversation too.
    {
      variantsOf: (offerId, options = {}) =>
        deps.variants.variantsOf(offerId, withoutConversation(options)),
    },
    deps.linkSearch,
    deps.destinations,
    deps.hotelFinder,
    deps.contents,
    deps.priority,
  );
}
```

В `apps/api/src/ai/test-chat/test-chat-runner.ts` — зависимости инструментов те же, что у `AiTools` (поиск со всеми методами, `links` и `contents` целиком, `HotelLinkSearch`, `DestinationCalendar`, `PriorityHotels`), инструменты — `testChatTools`:

```diff
 import { aiModel, DEFAULT_AI_MODEL, effortFor, type TestChatReport } from '@amin/contracts';
 import { Inject, Injectable, Optional } from '@nestjs/common';
 import { and, eq } from 'drizzle-orm';
 import { InjectPinoLogger } from 'nestjs-pino';
 import type { Db } from '../../db/client.js';
 import { InjectDb } from '../../db/database.module.js';
 import { aiTestTurns } from '../../db/schema.js';
+import { DestinationCalendar, NO_DESTINATIONS } from '../../destinations/destination-calendar.js';
+import { HotelLinkSearch, NO_LINK_SEARCH } from '../../hotels/hotel-link-search.js';
 import { KnowledgeSearch } from '../../knowledge/knowledge-search.js';
+import { NO_PRIORITY_HOTELS, PriorityHotels } from '../../priority-hotels/priority-hotels.js';
 import { PRIVACY_PAGE_URL } from '../../privacy/privacy-link.js';
 import { HotelLinks } from '../../hotels/hotel-links.js';
 import { HotelDetails } from '../../search/hotel-details.js';
 import { HotelFinder, NO_HOTEL_FINDER } from '../../search/hotel-finder.js';
 import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
 import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';
 import { SearchOptionsService } from '../../search/search-options.js';
-import type { StoredOffer } from '../../search/search-store.js';
-import { type SearchOptions, SearchService } from '../../search/search.service.js';
+import { SearchService } from '../../search/search.service.js';
 import { SettingsService } from '../../settings/settings.service.js';
 import type { CustomerLanguage } from '../ai-context.js';
 import { stopList } from '../../destinations/stopped-destinations.js';
 import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
-import { AiTools } from '../ai-tools.js';
 import { AiTurn, AiTurnError, type AiTurnLogger, type AiTurnReply } from '../ai-turn.js';
 import { spentSince } from '../daily-spend.js';
 import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
 import { PromptsStore } from '../prompts-store.js';
 import { handoffView, reportOf } from './test-chat-report.js';
 import { TestChatRunLog } from './test-chat-run-log.js';
+import { testChatTools, type TurnSearch, type TurnToolDeps } from './test-chat-tools.js';
 import { TestChatWorld } from './test-chat-world.js';
```

```diff
  * The job `ai.test-turn` (stage 6, part 5b): one turn of the test chat of the «AI» section, in the
  * worker. The row of `ai_test_turns` is taken (`queued` → `running`; another status — the job is a
  * repeat and does nothing), the world of the test is made of its request (TestChatWorld), and the
- * worker's own turn runs over it with the worker's own tools — the same AiTurn and AiTools, the
- * model, the search of the suppliers (without a conversation), the lists of the search, the
- * knowledge base, the descriptions of the hotels, the prompts and the settings the AI answers
- * customers with. The daily limit is checked before the turn, as a customer's take does; the pass is
+ * worker's own turn runs over it with the worker's own tools — the same AiTurn and AiTools, made
+ * of what a customer's turn is made of (stage 10, part 14: testChatTools — only the conversation
+ * differs). The daily limit is checked before the turn, as a customer's take does; the pass is
  * recorded as a test (TestChatRunLog). Then the reply, the report and the offers shown go into the
```

```diff
   constructor(
     @InjectDb() private readonly db: Db,
-    @Inject(SearchService)
-    private readonly search: Pick<SearchService, 'search'> & Partial<Pick<SearchService, 'aiList'>>,
+    @Inject(SearchService) private readonly search: TurnSearch,
     @Inject(SearchOptionsService) private readonly options: Pick<SearchOptionsService, 'options'>,
     @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
     @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
     @Inject(KnowledgeSearch) private readonly knowledge: Pick<KnowledgeSearch, 'find'>,
     @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,
-    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linkFor'>,
+    @Inject(HotelLinks) private readonly links: TurnToolDeps['links'],
     @Inject(MODEL_CLIENT) private readonly model: ModelClient,
```

```diff
     /** What an offer is made of for `get_offer_details` (stage 9, part 5): the worker's own. */
     @Inject(OfferContents)
-    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,
+    private readonly contents: TurnToolDeps['contents'] = NO_OFFER_CONTENTS,
+    /** The search of the pages of the hotels a list waits for (stage 6, part 5h): the worker's own. */
+    @Inject(HotelLinkSearch)
+    private readonly linkSearch: TurnToolDeps['linkSearch'] = NO_LINK_SEARCH,
+    /** What the directions sell, for `suggest_destinations` (stage 6, part 5k): the worker's own. */
+    @Inject(DestinationCalendar)
+    private readonly destinations: TurnToolDeps['destinations'] = NO_DESTINATIONS,
+    /** The agency's word on a hotel (stage 10, part 1: `agency_advice`): the worker's own. */
+    @Inject(PriorityHotels)
+    private readonly priority: TurnToolDeps['priority'] = NO_PRIORITY_HOTELS,
   ) {}
```

```diff
-    // The real search, without a conversation (`searches.conversation_id` is a conversation's).
-    // The list the model chooses is stored as a search without a conversation too (stage 9, part 7).
-    const aiList = this.search.aiList?.bind(this.search);
-    const search: Pick<SearchService, 'search'> & Partial<Pick<SearchService, 'aiList'>> = {
-      search: (query, options?: SearchOptions) =>
-        this.search.search(query, {
-          ...(options?.pageSize === undefined ? {} : { pageSize: options.pageSize }),
-          ...(options?.hotel === undefined ? {} : { hotel: options.hotel }),
-          ...(options?.candidates === true && aiList !== undefined ? { candidates: true } : {}),
-          forAi: true,
-        }),
-      ...(aiList === undefined
-        ? {}
-        : {
-            aiList: (searchId: string, offers: readonly StoredOffer[], options: { own: boolean }) =>
-              aiList(searchId, offers, { own: options.own }),
-          }),
-    };
-    // The real variants of a hotel, without a conversation too (stage 6, part 5e).
-    const variants: Pick<HotelVariants, 'variantsOf'> = {
-      variantsOf: (offerId) => this.variants.variantsOf(offerId, {}),
-    };
-    const tools = new AiTools(
-      search,
-      this.options,
-      world,
-      this.settings,
-      world,
-      this.prompts,
-      this.knowledge,
-      this.hotels,
-      this.links,
-      variants,
-      undefined,
-      undefined,
-      this.hotelFinder,
-      this.contents,
-    );
+    // The tools of a customer's turn (stage 10, part 14): what differs is in testChatTools.
+    const tools = testChatTools(
+      {
+        search: this.search,
+        options: this.options,
+        settings: this.settings,
+        prompts: this.prompts,
+        knowledge: this.knowledge,
+        hotels: this.hotels,
+        links: this.links,
+        variants: this.variants,
+        linkSearch: this.linkSearch,
+        destinations: this.destinations,
+        hotelFinder: this.hotelFinder,
+        contents: this.contents,
+        priority: this.priority,
+      },
+      world,
+    );
```

В `apps/api/test/test-chat-runner.int-spec.ts` поиск теста — со всеми методами (`TurnSearch`):

```diff
 import { removeOldTestChatTurns } from '../src/ai/test-chat/test-chat-retention.js';
 import { TestChatRunner } from '../src/ai/test-chat/test-chat-runner.js';
+import type { TurnSearch } from '../src/ai/test-chat/test-chat-tools.js';
```

```diff
-import type { SearchOptions, SearchService } from '../src/search/search.service.js';
+import type { SearchOptions } from '../src/search/search.service.js';
```

```diff
-  const fakeSearch: Pick<SearchService, 'search'> = {
+  const fakeSearch: TurnSearch = {
     search: (_query, options = {}) => {
```

```diff
         total: shownOffers.length,
         offers: shownOffers.map((offer) => toOfferSummary(offer)),
       });
     },
+    // The rest of what the tools ask (stage 10, part 14): nothing of them in these tests.
+    datePrices: () => Promise.resolve([]),
+    departuresTo: () => Promise.resolve([]),
+    aiList: (_searchId, listed) => Promise.resolve([...listed]),
+    countriesOfPlace: () => Promise.resolve([]),
+    emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
+    searchOffers: () => Promise.resolve([]),
   };
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/test-chat/test-chat-tools.spec.ts`
Expected: PASS (4).

- [ ] **Step 3: Проверить и закоммитить**

Run: `pnpm --filter @amin/api typecheck`; по одному `src/ai/test-chat/test-chat-tools.spec.ts`, `src/ai/ai-tools.spec.ts`, `src/ai/ai-rooms-tool.spec.ts`, `test/test-chat-runner.int-spec.ts`, `test/ai-turn-module.int-spec.ts`.
Expected: без ошибок; все прошли (числа — в итогах части).

---

### Task 2: «Вернуть AI» — ход AI на неотвеченное сообщение клиента

**Files:**
- Modify: `apps/api/src/conversations/ai-turn-schedule.ts`, `apps/api/src/conversations/conversation-modes.ts`, `apps/api/src/conversations/conversations.module.ts`, `apps/api/test/ai-turn-schedule.int-spec.ts`

- [ ] **Step 1: Тесты (падают: `ConversationModes` второго аргумента не берёт, ход не назначается)**

В `apps/api/test/ai-turn-schedule.int-spec.ts`:

```diff
 import { MessageChanges } from '../src/conversations/message-changes.js';
+import { ConversationModes } from '../src/conversations/conversation-modes.js';
 import { createDb, createPool, type Db } from '../src/db/client.js';
```

В конец `describe` (перед последней `});` файла):

```ts
  /**
   * «Вернуть AI» (stage 10, part 14): the conversation a manager held goes back to the AI with the
   * customer's messages of that time unanswered — the turn is due as for a new message.
   */
  describe('a conversation given back to the AI', () => {
    /** The customer's message, then a manager takes the conversation: nothing due, no job. */
    const held = async (phone: string, text = 'а на фукуок после 4 января') => {
      const { conversationId } = await record(storeFor(phone), fromNumber(phone, { text }));
      await turnTaken(conversationId);
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      return conversationId;
    };
    const giveBack = (conversationId: string, values: TestSettings = ON) =>
      new ConversationModes(pool, scheduleWith(values)).returnToAi(conversationId);

    it('makes the turn due for the customer’s message that came while a manager held it, once', async () => {
      const conversationId = await held(numberOf());

      expect(await giveBack(conversationId)).toBe('changed');

      const conversation = await conversationOf(conversationId);
      expect(conversation.mode).toBe('ai');
      expect(conversation.aiDueAt).not.toBeNull();
      expect(await jobsOf(conversationId)).toHaveLength(1);
      // Due already: a second return (the mode as it is) moves nothing.
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      expect(await giveBack(conversationId)).toBe('changed');
      expect((await conversationOf(conversationId)).aiDueAt).toEqual(conversation.aiDueAt);
      expect(await jobsOf(conversationId)).toHaveLength(1);
    });

    it('makes no turn when the manager answered last', async () => {
      const conversationId = await held(numberOf());
      await db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        type: 'text',
        text: 'Сейчас посмотрю',
        status: 'sent',
        externalId: `test-turn-schedule-${randomUUID()}`,
        occurredAt: new Date(Date.now() + 1_000),
      });

      expect(await giveBack(conversationId)).toBe('changed');

      expect((await conversationOf(conversationId)).aiDueAt).toBeNull();
      expect(await jobsOf(conversationId)).toEqual([]);
    });

    it('makes no turn for a message older than the AI answers, nor while the AI is off', async () => {
      const old = await held(numberOf());
      await db
        .update(messages)
        .set({ occurredAt: new Date(Date.now() - 31 * 60_000) })
        .where(eq(messages.conversationId, old));
      const off = await held(numberOf());

      expect(await giveBack(old, { ...ON, 'whatsapp.maxReplyAgeMinutes': 30 })).toBe('changed');
      expect(await giveBack(off, { 'ai.enabled': false })).toBe('changed');

      for (const id of [old, off]) {
        expect((await conversationOf(id)).aiDueAt).toBeNull();
        expect(await jobsOf(id)).toEqual([]);
      }
    });
  });
```

Run: `pnpm --filter @amin/api exec vitest run test/ai-turn-schedule.int-spec.ts`
Expected: FAIL — ход не назначен (`aiDueAt` — null, заданий нет).

- [ ] **Step 2: Назначение хода при возврате**

В `apps/api/src/conversations/ai-turn-schedule.ts`:

```diff
 import { Inject, Injectable } from '@nestjs/common';
-import { and, eq, isNull, notInArray, sql } from 'drizzle-orm';
+import { and, desc, eq, isNull, ne, notInArray, sql } from 'drizzle-orm';
 import type pg from 'pg';
 import { type Tx, withTransaction } from '../db/client.js';
 import { DATABASE_POOL } from '../db/database.module.js';
-import { conversations, messages } from '../db/schema.js';
+import {
+  aiTurns,
+  type Channel,
+  conversations,
+  type MessageAuthor,
+  messages,
+} from '../db/schema.js';
```

```diff
   seriesMaxSeconds: number;
 }
 
+/** What a return of a conversation to the AI needs (stage 10, part 14), read before its transaction. */
+export interface ReturnConditions {
+  pace: TurnPace;
+  /** `whatsapp.maxReplyAgeMinutes`. */
+  maxReplyAgeMinutes: number;
+  /** `instagram.maxReplyAgeMinutes`. */
+  instagramMaxReplyAgeMinutes: number;
+}
+
+/**
+ * The messages of a conversation that count as said in it: no note of the system, nothing deleted,
+ * nothing that never went (cancelled or failed).
+ */
+export const SAID = and(
+  ne(messages.author, 'system'),
+  isNull(messages.deletedAt),
+  notInArray(messages.status, ['cancelled', 'failed']),
+);
+
+/**
+ * Whether the AI answers at once when the conversation is given back to it (stage 10, part 14):
+ * the AI is on, the last message said in it (SAID) is the customer's and not older than the AI
+ * still answers in its channel — as the turn's own check (AiTurns: `late`).
+ */
+export function answersOnReturn(
+  last: { author: MessageAuthor; occurredAt: Date } | undefined,
+  channel: Channel,
+  conditions: ReturnConditions | null,
+  now: Date,
+): boolean {
+  if (conditions === null || last?.author !== 'customer') return false;
+  const maxAge =
+    channel === 'instagram'
+      ? conditions.instagramMaxReplyAgeMinutes
+      : conditions.maxReplyAgeMinutes;
+  return now.getTime() <= last.occurredAt.getTime() + maxAge * 60_000;
+}
+
 /**
  * When the AI's turn of a conversation is due (spec, section 7, step 1; stage 4, part 4). The
```

```diff
  * An edit of a message the AI already answered (spec, section 8) sets it the same way, in a short
  * transaction of its own after the edit; an edit before the answer is read by the turn that comes.
+ * So does a manager's return of the conversation to the AI with the customer's message unanswered
+ * (stage 10, part 14: afterReturn).
  */
```

После `pace()`:

```diff
     return enabled ? { silenceSeconds, seriesMaxSeconds } : null;
   }
 
+  /** What a return to the AI needs, as the settings give it now; null while the AI is off. */
+  async returnConditions(): Promise<ReturnConditions | null> {
+    const [pace, maxReplyAgeMinutes, instagramMaxReplyAgeMinutes] = await Promise.all([
+      this.pace(),
+      this.settings.get('whatsapp.maxReplyAgeMinutes'),
+      this.settings.get('instagram.maxReplyAgeMinutes'),
+    ]);
+    return pace === null ? null : { pace, maxReplyAgeMinutes, instagramMaxReplyAgeMinutes };
+  }
+
+  /**
+   * A manager gave the conversation back to the AI (stage 10, part 14: returnToAi), in the caller's
+   * transaction after its row is locked: the turn is due as for the customer's new message
+   * (schedule) when the AI answers at once (answersOnReturn) — unless a turn is due already or
+   * runs. The job checks the rest as for any turn (AiTurns: the allow-list, the budget, the key).
+   * The due time, or null.
+   */
+  async afterReturn(
+    tx: Tx,
+    conversationId: string,
+    conditions: ReturnConditions,
+    now = new Date(),
+  ): Promise<Date | null> {
+    const [conversation] = await tx
+      .select({ channel: conversations.channel, dueAt: conversations.aiDueAt })
+      .from(conversations)
+      .where(eq(conversations.id, conversationId));
+    if (conversation === undefined || conversation.dueAt !== null) return null;
+    const [running] = await tx
+      .select({ id: aiTurns.id })
+      .from(aiTurns)
+      .where(
+        and(
+          eq(aiTurns.conversationId, conversationId),
+          eq(aiTurns.status, 'running'),
+          sql`${aiTurns.leaseUntil} > now()`,
+        ),
+      )
+      .limit(1);
+    if (running !== undefined) return null;
+    const [last] = await tx
+      .select({ author: messages.author, occurredAt: messages.occurredAt })
+      .from(messages)
+      .where(and(eq(messages.conversationId, conversationId), SAID))
+      .orderBy(desc(messages.occurredAt), desc(messages.id))
+      .limit(1);
+    if (!answersOnReturn(last, conversation.channel, conditions, now)) return null;
+    return this.schedule(tx, conversationId, conditions.pace);
+  }
+
   /**
    * Sets when the turn is due and queues its job, in the caller's transaction (after the
```

В `apps/api/src/conversations/conversation-modes.ts`:

```diff
-import { Inject, Injectable } from '@nestjs/common';
+import { Inject, Injectable, Optional } from '@nestjs/common';
 import { and, eq, isNull, notInArray, type SQL, sql } from 'drizzle-orm';
 import type pg from 'pg';
 import { type Tx, withTransaction } from '../db/client.js';
 import { DATABASE_POOL } from '../db/database.module.js';
 import { type ConversationMode, conversations, leads, messages } from '../db/schema.js';
+import { AiTurnSchedule } from './ai-turn-schedule.js';
 import { withoutCustomerData } from './data-error.js';
```

```diff
 export class ConversationModes {
-  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}
+  constructor(
+    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
+    /** The AI's turn on a return (stage 10, part 14); none — the mode only. */
+    @Optional()
+    @Inject(AiTurnSchedule)
+    private readonly turns?: Pick<AiTurnSchedule, 'returnConditions' | 'afterReturn'>,
+  ) {}
```

```diff
-  /** The AI answers the conversation again, its failures in a row forgotten; nobody is assigned. `managerId` — who gave it back. */
+  /**
+   * The AI answers the conversation again, its failures in a row forgotten; nobody is assigned.
+   * `managerId` — who gave it back. Stage 10, part 14: the customer's message that came meanwhile
+   * is answered — the turn is due as for a new one (AiTurnSchedule.afterReturn).
+   */
   async returnToAi(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
+    // The settings before the transaction: not a second connection of the pool while it is held.
+    const conditions = (await this.turns?.returnConditions()) ?? null;
     return withoutCustomerData('change a conversation', () =>
       withTransaction(this.pool, async (tx) => {
         const { outcome, before } = await this.#change(tx, conversationId, {
@@
         if (before === 'human') {
           await addModeNote(tx, conversationId, { reason: 'returned', managerId });
         }
+        if (outcome === 'changed' && conditions !== null) {
+          await this.turns?.afterReturn(tx, conversationId, conditions);
+        }
         return outcome;
```

В `apps/api/src/conversations/conversations.module.ts` — `AiTurnSchedule` наружу (его читает карточка диалога, задача 3):

```diff
-  exports: [ContactPolicy, ConversationsStore, MessageChanges, ConversationModes],
+  exports: [ContactPolicy, AiTurnSchedule, ConversationsStore, MessageChanges, ConversationModes],
```

Run: `pnpm --filter @amin/api exec vitest run test/ai-turn-schedule.int-spec.ts`
Expected: PASS.

- [ ] **Step 3: Проверить и закоммитить**

Run: `pnpm --filter @amin/api typecheck`; по одному `test/ai-turn-schedule.int-spec.ts`, `test/conversation-modes.int-spec.ts`, `test/conversation-attention.int-spec.ts`, `test/system-notes.int-spec.ts`.
Expected: без ошибок; все прошли.

---

### Task 3: Карточка диалога — ответит ли AI сразу; подсказка под «Вернуть AI»

**Files:**
- Modify: `packages/contracts/src/conversations.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/test/conversations-api.int-spec.ts`, `apps/admin/src/conversations/conversation-thread.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/test/conversations.ts`, `apps/admin/src/pages/conversations-page.spec.tsx`

- [ ] **Step 1: Тест админки (падает: подсказки нет)**

В `apps/admin/src/test/conversations.ts` — поле по умолчанию:

```diff
   listed: true,
+  aiAnswersOnReturn: false,
   ...overrides,
```

В `apps/admin/src/pages/conversations-page.spec.tsx` после теста `takes the conversation, gives it back to the AI and closes it`:

```ts
  it('says under «Вернуть AI» whether the AI answers at once (stage 10, part 14)', async () => {
    const api = signedIn();
    const held = { mode: 'human' as const, assignedManager: { id: STAFF.id, name: 'Анна' } };
    withConversation(api, conversation({ ...held, aiAnswersOnReturn: true }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByText('Если вернуть AI, он сразу ответит на последние сообщения клиента.'),
    ).toBeInTheDocument();
  });

  it('says the AI waits for the customer’s next message when it would not answer at once', async () => {
    const api = signedIn();
    const held = { mode: 'human' as const, assignedManager: { id: STAFF.id, name: 'Анна' } };
    withConversation(api, conversation(held), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByText(
        'Если вернуть AI, сразу он не ответит — только на следующее сообщение клиента.',
      ),
    ).toBeInTheDocument();
  });
```

Run: `pnpm --filter @amin/admin exec vitest run src/pages/conversations-page.spec.tsx`
Expected: FAIL — 2 failed (строки нет).

- [ ] **Step 2: Поле карточки, чтение, подсказка**

В `packages/contracts/src/conversations.ts`:

```diff
    * off the list keeps its stored conversation, and gets nothing more).
    */
   listed: z.boolean(),
+  /**
+   * Given back to the AI now, it answers at once (stage 10, part 14): the AI is on, the contact
+   * listed, the last message said is the customer's and not older than the AI answers. Read for a
+   * conversation a manager holds; false for the AI's own.
+   */
+  aiAnswersOnReturn: z.boolean(),
 });
```

В `apps/api/src/conversations/conversations-reader.ts`:

```diff
-import { Injectable } from '@nestjs/common';
+import { Inject, Injectable, Optional } from '@nestjs/common';
```

```diff
+import { AiTurnSchedule, answersOnReturn, SAID } from './ai-turn-schedule.js';
 import { ContactPolicy, type ContactIdentity } from './contact-policy.js';
```

```diff
   constructor(
     @InjectDb() private readonly db: Db,
     private readonly policy: ContactPolicy,
+    /** Whether the AI answers a return at once (stage 10, part 14); none — never. */
+    @Optional()
+    @Inject(AiTurnSchedule)
+    private readonly turns?: Pick<AiTurnSchedule, 'returnConditions'>,
   ) {}
```

В `#views` — последнее сказанное сообщение диалогов, которые держит менеджер, и условия возврата (тело `Promise.all` — с новым отступом prettier):

```diff
   async #views(rows: readonly SummaryRow[]): Promise<ConversationSummary[]> {
     if (rows.length === 0) return [];
     const ids = rows.map((row) => row.id);
-    const [latest, identities] = await withoutCustomerData('read the conversations', () =>
-      Promise.all([
-        this.db
-          .selectDistinctOn([messages.conversationId], {
-            conversationId: messages.conversationId,
-            author: messages.author,
-            type: messages.type,
-            text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
-            deletedAt: messages.deletedAt,
-          })
-          .from(messages)
-          .where(inArray(messages.conversationId, ids))
-          .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
-        this.db
-          .select({
-            customerId: customerIdentities.customerId,
-            channel: customerIdentities.channel,
-            kind: customerIdentities.kind,
-            externalId: customerIdentities.externalId,
-          })
-          .from(customerIdentities)
-          .where(
-            and(
-              inArray(
-                customerIdentities.customerId,
-                rows.map((row) => row.customerId),
+    // Whether a return answers at once (stage 10, part 14): of the conversations a manager holds.
+    const held = rows.filter((row) => row.mode === 'human').map((row) => row.id);
+    const [latest, identities, said, conditions] = await withoutCustomerData(
+      'read the conversations',
+      () =>
+        Promise.all([
+          this.db
+            .selectDistinctOn([messages.conversationId], {
+              conversationId: messages.conversationId,
+              author: messages.author,
+              type: messages.type,
+              text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
+              deletedAt: messages.deletedAt,
+            })
+            .from(messages)
+            .where(inArray(messages.conversationId, ids))
+            .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
+          this.db
+            .select({
+              customerId: customerIdentities.customerId,
+              channel: customerIdentities.channel,
+              kind: customerIdentities.kind,
+              externalId: customerIdentities.externalId,
+            })
+            .from(customerIdentities)
+            .where(
+              and(
+                inArray(
+                  customerIdentities.customerId,
+                  rows.map((row) => row.customerId),
+                ),
+                inArray(customerIdentities.channel, [...new Set(rows.map((row) => row.channel))]),
               ),
-              inArray(customerIdentities.channel, [...new Set(rows.map((row) => row.channel))]),
             ),
-          ),
-      ]),
+          held.length === 0
+            ? Promise.resolve([])
+            : this.db
+                .selectDistinctOn([messages.conversationId], {
+                  conversationId: messages.conversationId,
+                  author: messages.author,
+                  occurredAt: messages.occurredAt,
+                })
+                .from(messages)
+                .where(and(inArray(messages.conversationId, held), SAID))
+                .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
+          this.turns?.returnConditions() ?? Promise.resolve(null),
+        ]),
     );
     // The contacts of each channel, by the rule of their channel (a customer is named per channel).
     const contacts = new Map<Channel, Map<string, ContactIdentity[]>>();
```

```diff
+    const now = new Date();
     return rows.map((row) => {
       const message = latest.find((entry) => entry.conversationId === row.id);
+      const listedNow = listed.has(`${row.channel}:${row.customerId}`);
       return {
```

```diff
-        listed: listed.has(`${row.channel}:${row.customerId}`),
+        listed: listedNow,
+        aiAnswersOnReturn:
+          row.mode === 'human' &&
+          listedNow &&
+          answersOnReturn(
+            said.find((entry) => entry.conversationId === row.id),
+            row.channel,
+            conditions,
+            now,
+          ),
       };
```

В `apps/api/test/conversations-api.int-spec.ts` — ожидание карточки целиком (диалог AI — `false`):

```diff
-    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
+    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
+      aiAnswersOnReturn: false,
```

В `apps/admin/src/i18n/ru.ts` после `actions`:

```diff
         close: 'Закрыть диалог',
         read: 'Отметить прочитанным',
       },
+      // Under «Вернуть AI» (stage 10, part 14): ConversationSummary.aiAnswersOnReturn.
+      returnHint: {
+        now: 'Если вернуть AI, он сразу ответит на последние сообщения клиента.',
+        later: 'Если вернуть AI, сразу он не ответит — только на следующее сообщение клиента.',
+      },
     },
```

В `apps/admin/src/conversations/conversation-thread.tsx` — строка под кнопками заголовка:

```diff
       <Box pt={6} style={{ flex: '0 0 auto' }}>
+        {actions.includes('return-to-ai') && (
+          <Text size="xs" c="dimmed" ta="right" mb={6}>
+            {t(
+              current.aiAnswersOnReturn
+                ? 'conversations.conversation.returnHint.now'
+                : 'conversations.conversation.returnHint.later',
+            )}
+          </Text>
+        )}
         {action.error && action.variables !== 'read' && (
```

Run: `pnpm --filter @amin/admin exec vitest run src/pages/conversations-page.spec.tsx`
Expected: PASS.

- [ ] **Step 3: Проверить и закоммитить**

Run: `pnpm typecheck` (все пакеты); все тесты админки одним прогоном; по одному `test/conversations-api.int-spec.ts`, `test/ai-turn-schedule.int-spec.ts`.
Expected: без ошибок; все прошли.

---

### Task 4: Карта этапа

- [ ] **Step 1: Строка части и итоги** — строка 14 в «Части», итоги части в «Итоги частей» `README.md`.
