# Этап 10, часть 22 — бот не зацикливается на возрасте детей

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет состав поиска (возраст детей) и заявку (заметка менеджеру) — после автора одна итоговая проверка (opus), одно исправление.

**Источник.** Задача 7 файла `.claude/tasks/task.md` (тестовый чат 23.11.2026 19:51–19:52): клиент «дубай, январь, 8 взр и 4 детей» → «до 12 лет. 4 номера…» → «до 12 лет. да верно» → «не знаю я»; бот четыре раза подряд спросил возраст каждого ребёнка и ни разу не вызвал поиск. Требование владельца: «боту нужно быть гибче». Вопрос владельцу — возраст по умолчанию: записано 11 лет, так и сделано (решение координатора).

**Поправка владельца 2026-11-23 (через координатора, до применения плана).** Поведение и тон бота — через промпты, а не код: правила гибкости и допущения возраста (пункты 1–2 задачи) — в новую версию `system.sales` (миграция), в `AI_RULES` — только короткая ссылка. В коде остаются: одна фраза в описании `children_ages`, заметка заявки (пункт 3) и строка «Сведений хода» о повторе вопроса (пункт 4 — факт хода, не правило).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-22` от `main` `168cb8c7` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», замены в тестах — командой из текста), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| `system.sales` (миграция **0061**) | «кто едет (взрослые и возраст детей)»; «что клиент уже сказал — не переспрашивай»; правила «не задавай один вопрос дважды» нет | Новая версия = активный текст + блок «Один вопрос — один раз (дополнение к правилам выше).»: вопрос — один раз; «не знаю»/неточно — допущение одной строкой и поиск; переспрос — только без направления; возраст: «до 12», «школьники», «не знаю» — 11 лет, «маленькие», «дошкольники» — 5, «младенец», «до 2 лет» — 1, «подростки» — взрослые; две строки в ответе со списком «Посчитала для детей 11 лет.» / «Напишите точный возраст — пересчитаю, цена может быть ниже.»; точный возраст позже — новый поиск; заявка — `children_ages_assumed`. Блок добавляется, только если первой строки блока в активном тексте нет (как 0058): текст администратора тоже получает блок, повторный прогон ничего не меняет |
| `AI_RULES` | «состав (взрослые и возраст детей)» | Ссылка: «…; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай» (+104 знака) |
| `search_tours.children_ages` | «Возраст каждого ребёнка, полных лет; пустой список — без детей» | + «; неточный возраст — бери допущение по правилу продаж» |
| `create_lead` | `offer`, `list`, `customer_name`, `accepted_price` | + `children_ages_assumed` (массив возрастов или null, последним полем); `AiLeads` пишет в заметку заявки «Возраст детей не уточнён, посчитано как 11 лет.» (первой строкой, перед строками номеров) |
| «Сведения хода» | — | Два ответа AI подряд и больше с вопросом и без подборки (сообщения клиента между ними не в счёт; список «№1 …», ответ без «?», сообщение менеджера ряд обрывают): «- Твоих ответов подряд с вопросом и без подборки: N; последний вопрос — «…». Тот же вопрос снова не задавай: ответ клиента неточный или «не знаю» — возьми допущение по тексту «Как продавать», скажи о нём одной строкой и ищи.»; только пока подборок не было (после подборки ответы о варианте кончаются вопросом о заявке) |
| `ai-eval` | — | Нарушения `question_repeated` (строка с «?» ответа делит с вопросом прошлого ответа AI две основы слов и больше — не меньше половины меньшего; ход со списком или с вызовом инструмента и ход после подборки не проверяются) — во всех диалогах; `child_ages_misread` (`childAges`: все дети последнего `search_tours` хода этого возраста). Диалоги `ru-121-children-ages-loop` (диалог владельца), `ru-122-children-ages-unknown`, `ru-123-dont-know-dates` |

**Не меняется.** Поиск и отбор (`children_ages` — те же целые числа), список клиента, цены; `find_hotel_tours` (его `children_ages` без описания — правило продаж действует и там); тестовый чат (его `create_lead` имитируется, заметки нет — поле принимается и не используется).

## Решения автора

1. Строку из задания «Посчитала для детей 11 лет. Напишите точный возраст - пересчитаю, цена может быть ниже» правило просит писать **двумя строками**: правило стиля — одно предложение в строке (`style_lines` в `ai-eval`).
2. «Возраст детей не назван совсем» — спросить один раз (вместе с остальными вопросами); допущение — когда ответ неточный или «не знаю». Так `ru-122` проверяет и вопрос, и допущение.
3. Возраст-допущение модель передаёт в `create_lead` сама (`children_ages_assumed`): код не видит, откуда взялся возраст поиска. Поле обязательное (строгий режим), `null` — возраст назван.
4. Строка «Сведений хода» считается по истории (без чтения вызовов инструментов): ответ с «?» без списка после него — «без результата». Порог — два ответа подряд (задание: «при двух подряд»). Строка даётся, только пока подборок не было: после подборки ответы о варианте по правилу 0058 кончаются вопросом о заявке, а «ищи» запустил бы лишний поиск.
5. `question_repeated` — по основам слов (первые 5 букв слов от 3 букв, без «как…», «сколько», «подскажите», «пожалуйста», «вам/вас» и т. п.): «Сколько лет каждому ребёнку?» и «Подскажите возраст каждого ребёнка?» — повтор; «Сколько взрослых едет?» и «На сколько ночей?» — нет.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора, как в части 21): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, `pnpm build`. Нестабильный `samo-prices.spec.ts › a large answer` — не повод останавливаться.
2. Живая модель и сервер не используются; живые запросы к поставщику (детские категории Дубая) не делаются — перенос координатору.
3. Миграция 0061 только данные (`prompts`), схема не меняется: снимок `0061_snapshot.json` — копия `0060_snapshot.json` с новым `id` и `prevId`.
4. Инструкции модели меняются (`AI_RULES`, описания `search_tours` и `create_lead`, `system.sales`) — кэш промпта сбрасывается один раз; новые поля — последними.

---

### Task 1: Заявка — возраст детей, взятый допущением

**Files:**
- Create: `apps/api/src/ai/ai-lead-ages.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-leads.ts`, `apps/api/test/ai-leads.int-spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-lead-ages.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { type AiLeadRequest, assumedAgesNote } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER = { id: 'offer-1', searchCountry: 'Турция', resortName: 'Кемер' } as ShownOffer;

/** The tools over one shown offer; the requests of a lead they make, kept. */
const toolsKeeping = (asked: AiLeadRequest[]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: () => Promise.resolve(OFFER), current: unused },
    settings,
    {
      create: (request: AiLeadRequest) => {
        asked.push(request);
        return Promise.resolve({ kind: 'unavailable' as const });
      },
    },
    { active: unused },
  );
const lead = (assumed: number[] | null) =>
  JSON.stringify({
    offer: '№1',
    list: null,
    customer_name: 'Айгуль Садыкова',
    accepted_price: null,
    children_ages_assumed: assumed,
  });

/**
 * The children's ages the AI took itself (stage 10, part 22; the agency's task 7 of 23.11: «до 12
 * лет» — 11 each by the rule of the sales): the model passes them to `create_lead`, the lead's
 * note tells the manager.
 */
describe('the children’s ages the AI took itself (stage 10, part 22)', () => {
  it('go with the request of the lead', async () => {
    const asked: AiLeadRequest[] = [];
    const tools = toolsKeeping(asked);

    await tools.call('create_lead', lead([11, 11, 11, 11]), context);
    await tools.call('create_lead', lead(null), context);

    expect(asked.map((one) => one.assumedChildrenAges)).toEqual([[11, 11, 11, 11], null]);
  });

  it('are a field the model always gives (strict mode): a lead without it is refused', async () => {
    const asked: AiLeadRequest[] = [];

    const result = await toolsKeeping(asked).call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
      }),
      context,
    );

    expect(result.error).toBe('bad_request: children_ages_assumed');
    expect(asked).toEqual([]);
  });

  it('are the last field of create_lead, and search_tours points to the rule of the sales', () => {
    const tools = toolsKeeping([]);
    const parameters = (name: string) =>
      tools.definitions.find((one) => one.name === name)!.parameters as {
        properties: Record<string, { description?: string }>;
      };

    expect(Object.keys(parameters('create_lead').properties).at(-1)).toBe('children_ages_assumed');
    expect(parameters('search_tours').properties['children_ages']!.description).toBe(
      'Возраст каждого ребёнка, полных лет; пустой список — без детей; неточный возраст — бери допущение по правилу продаж',
    );
  });

  it('are told to the manager in one line', () => {
    expect(assumedAgesNote([11, 11, 11, 11])).toBe(
      'Возраст детей не уточнён, посчитано как 11 лет.',
    );
    expect(assumedAgesNote([11, 5])).toBe('Возраст детей не уточнён, посчитано как 11 и 5 лет.');
    expect(assumedAgesNote([1])).toBe('Возраст детей не уточнён, посчитано как 1 год.');
  });
});
```

#### Правка `apps/api/test/ai-leads.int-spec.ts`

Было:

```ts
  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {
```

Стало:

```ts
  it('writes in the note of the lead the children’s ages the AI took itself (stage 10, part 22)', async () => {
    recheck = new FakeRecheck();
    const { conversation } = await shownOffers(1);

    await aiLeads().create({
      conversationId: conversation.id,
      offer: '№1',
      customerName: 'Айгуль',
      acceptedPrice: null,
      assumedChildrenAges: [11, 11, 11, 11],
    });

    const [lead] = await leadsOf(conversation.id);
    expect(lead!.note).toBe('Возраст детей не уточнён, посчитано как 11 лет.');
  });

  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
          JSON.stringify({ offer: '№2', list: null, customer_name: name, accepted_price: null }),
```

Стало:

```ts
          JSON.stringify({
            offer: '№2',
            list: null,
            customer_name: name,
            accepted_price: null,
            children_ages_assumed: null,
          }),
```

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      JSON.stringify({ offer: '№1', list: null, customer_name: '  ', accepted_price: null }),
```

Стало:

```ts
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: '  ',
        accepted_price: null,
        children_ages_assumed: null,
      }),
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
        accepted_price: formatMoney(price, 'USD'),
```

Стало:

```ts
        accepted_price: formatMoney(price, 'USD'),
        children_ages_assumed: null,
```

Остальные вызовы `create_lead` в тестах написаны объектом по строкам: новое поле — строкой после `accepted_price` (значение без `{`, `}` и запятых — строки `toMatchObject` вида `accepted_price: null },` не трогаются):

```bash
perl -0pi -e 's/^([ \t]*)(accepted_price: [^\n,{}]+,)\n/$1$2\n$1children_ages_assumed: null,\n/mg' apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts
git diff --stat
```

Применение: `node apply-step.mjs <план> 1 1 <ветка>`, затем `perl`, затем `node apply-edits.mjs <план> 1 <ветка> 1` (в этом порядке: правки выше уже пишут поле в многострочном виде, и `perl` после них добавил бы его второй раз — при применении так и вышло, `TS1117` в двух файлах, лишняя строка убрана).

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/src/ai/ai-lead-ages.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -6`

Expected: падают все четыре теста — поля `children_ages_assumed` нет (`assumedChildrenAges` — `undefined`, лишнее поле схема пропускает), описание прежнее, `assumedAgesNote` не экспортирован (vitest не падает на импорте, функция — `undefined`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    .describe('Возраст каждого ребёнка, полных лет; пустой список — без детей'),
```

Стало:

```ts
    .describe(
      'Возраст каждого ребёнка, полных лет; пустой список — без детей; неточный возраст — бери допущение по правилу продаж',
    ),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Новая цена, с которой клиент согласился, ровно как её дал create_lead в new_price; null — цена не менялась или клиент ещё не согласился',
    ),
});
```

Стало:

```ts
      'Новая цена, с которой клиент согласился, ровно как её дал create_lead в new_price; null — цена не менялась или клиент ещё не согласился',
    ),
  // Stage 10, part 22: last, the cache of the prompt resets once.
  children_ages_assumed: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN * ROOMS_MAX)
    .nullable()
    .describe(
      'Возраст детей, который ты взял допущением (клиент точный не назвал), как в поиске; null — клиент назвал возраст или детей нет',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          list: input.list,
          customerName,
          acceptedPrice,
        });
```

Стало:

```ts
          list: input.list,
          customerName,
          acceptedPrice,
          assumedChildrenAges: input.children_ages_assumed,
        });
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { partyWords } from './offer-list.js';
```

Стало:

```ts
import { partyWords, plural } from './offer-list.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
   * customer agreed to none.
   */
  acceptedPrice: string | null;
}
```

Стало:

```ts
   * customer agreed to none.
   */
  acceptedPrice: string | null;
  /**
   * The children's ages the AI took itself, the customer having named none exactly (stage 10,
   * part 22: «до 12 лет» — 11 each); null or none — named, or no children. The lead's note says so.
   */
  assumedChildrenAges?: readonly number[] | null;
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
/** A price as the customer and the model may write it: no spaces, one case. */
```

Стало:

```ts
/**
 * The line of the note of a lead whose children's ages the AI took itself (stage 10, part 22), for
 * its manager: «Возраст детей не уточнён, посчитано как 11 лет.», each age once.
 */
export function assumedAgesNote(ages: readonly number[]): string {
  const each = [...new Set(ages)];
  const last = each.at(-1)!;
  const said = each.length === 1 ? String(last) : `${each.slice(0, -1).join(', ')} и ${last}`;
  return `Возраст детей не уточнён, посчитано как ${said} ${plural(last, 'год', 'года', 'лет')}.`;
}

/** A price as the customer and the model may write it: no spaces, one case. */
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      const note =
        parts === undefined
          ? undefined
          : roomsNote(
              parts,
              checked.priceAtRecheck ?? offer.price,
              offer.currency,
              checked.recheck === 'changed',
            );
```

Стало:

```ts
      const rooms =
        parts === undefined
          ? undefined
          : roomsNote(
              parts,
              checked.priceAtRecheck ?? offer.price,
              offer.currency,
              checked.recheck === 'changed',
            );
      // The ages the AI took itself first (stage 10, part 22): the rooms' lines may be long.
      const assumed = request.assumedChildrenAges ?? [];
      const lines = [assumed.length === 0 ? undefined : assumedAgesNote(assumed), rooms].filter(
        (line): line is string => line !== undefined,
      );
      const note = lines.length === 0 ? undefined : lines.join('\n').slice(0, LEAD_NOTE_MAX);
```

Применение: `node apply-edits.mjs <план> 1 <ветка> 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-lead-ages.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/ai-turn-lead-reply.spec.ts apps/api/test/ai-leads.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts; do echo "$f"; pnpm vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все файлы проходят (кроме известного падения `test-chat-runner.int-spec.ts › searches for real without a conversation…` — падает и на `main`, см. «Часть 20» карты этапа).

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add -A apps/api
git commit -m "feat(ai): the children's ages taken by assumption go with the lead to its note

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Правило продаж «Один вопрос — один раз» — миграция 0061

**Files:**
- Create: `apps/api/drizzle/0061_sales_one_question.sql`, `apps/api/drizzle/meta/0061_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  SALES_NO_BUDGET,
  STYLE_ADDITION,
} from './prompt-additions.js';
```

Стало:

```ts
  SALES_FLEXIBILITY,
  SALES_NO_BUDGET,
  STYLE_ADDITION,
} from './prompt-additions.js';
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0059 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0059_sales_no_budget.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0059 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0059_sales_no_budget.sql'),
  'utf8',
);
const MIGRATION_0061 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0061_sales_one_question.sql'),
  'utf8',
);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 19: the budget not asked, the levels of price, the search near the price liked — shorter (see the plan).
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188,
    );
```

Стало:

```ts
    // Stage 10, part 19: the budget not asked, the levels of price, the search near the price liked — shorter (see the plan).
    // Stage 10, part 22: where the rule of the ages taken by assumption is, +104.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104,
    );
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  it('puts the prompt of the handoff after the sales, before the style', () => {
```

Стало:

```ts
  it('adds «Один вопрос — один раз» to the sales by migration 0061, word for word (stage 10, part 22)', () => {
    const [first] = SALES_FLEXIBILITY.split('\n');
    expect(quotedIn(MIGRATION_0061)).toEqual([SALES_FLEXIBILITY, first]);
    for (const line of SALES_FLEXIBILITY.split('\n').slice(1)) {
      expect(line.startsWith('— ')).toBe(true);
    }
    // A block of its own: no block before has its first line.
    for (const block of [SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]) {
      expect(block).not.toContain(first);
    }
    expect(SALES_FLEXIBILITY).toContain('— Один и тот же вопрос задавай клиенту один раз.');
    expect(SALES_FLEXIBILITY).toContain('«До 12 лет», «школьники», «не знаю» — 11 лет каждому');
    expect(SALES_FLEXIBILITY).toContain('«Маленькие», «дошкольники» — 5 лет');
    expect(SALES_FLEXIBILITY).toContain('«младенец», «до 2 лет» — 1 год');
    expect(SALES_FLEXIBILITY).toContain(
      '«Посчитала для детей 11 лет.» и «Напишите точный возраст — пересчитаю, цена может быть ниже.»',
    );
    expect(SALES_FLEXIBILITY).toContain('create_lead в children_ages_assumed');
    // AI_RULES only points to it (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).toContain(
      'состав (взрослые и возраст детей; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай)',
    );
    expect(AI_RULES).not.toContain('11 лет');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 19: the levels of price to choose without a budget.
    ).toBe('4d29891aa496acd222a5e2ba6684a16833eb61adae5d0697f0239946b6479fb5');
```

Стало:

```ts
      // part 19: the levels of price to choose without a budget; part 22: the ages taken by assumption — by the sales.
    ).toBe('c15deec1552b59b944d10412a1ab454eeb989b3cc2f090eeefd2e96db047eeee');
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
} from '../src/db/migrate.js';
```

Стало:

```ts
} from '../src/db/migrate.js';
import { SALES_FLEXIBILITY } from '../src/ai/prompt-additions.js';
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 61 });
```

Стало:

```ts
    expect(result).toEqual({ applied: 62 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0059 (stage 10, part 19): the budget not asked before the search.
      { key: 'system.sales', version: 6, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

Стало:

```ts
      // Migration 0059 (stage 10, part 19): the budget not asked before the search.
      { key: 'system.sales', version: 6, active: false },
      // Migration 0061 (stage 10, part 22): one question once, the ages taken by assumption.
      { key: 'system.sales', version: 7, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 61 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 62 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

Стало:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

Стало:

```ts
    // customers of part 20 (0060), one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO customers (name) VALUES ('Айгуль')");

    expect(await runMigrations(url)).toEqual({ applied: 1 });
```

Стало:

```ts
    await query(url, "INSERT INTO customers (name) VALUES ('Айгуль')");

    // 0060 and one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // (0059), the regular customers of part 20 (0060).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

Стало:

```ts
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0059 (stage 10, part 19): that text, the budget not asked before the search.
      { version: 10, active: true },
    ]);
    expect(sales.at(-4)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-2)!
        .content.startsWith(
          `${sales.at(-3)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-2)!.content).toContain('До поиска спроси бюджет на всех');
```

Стало:

```ts
      // 0059 (stage 10, part 19): that text, the budget not asked before the search.
      { version: 10, active: false },
      // 0061 (stage 10, part 22): that text and the block «Один вопрос — один раз».
      { version: 11, active: true },
    ]);
    expect(sales.at(-5)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-3)!
        .content.startsWith(
          `${sales.at(-4)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-3)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-1)!.content).toBe(`${sales.at(-2)!.content}\n\n${SALES_FLEXIBILITY}`);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '61' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.sales 5 false',
      'system.sales 6 true',
      'system.style 1 false',
```

Стало:

```ts
      'system.sales 5 false',
      'system.sales 6 false',
      'system.sales 7 true',
      'system.style 1 false',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const url = await freshDatabase();
    await runMigrations(url);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0059_sales_no_budget.sql'), 'utf8');
```

Стало:

```ts
    const url = await freshDatabase();
    // As 0059 left it: the versions of the sales after it are of 0061 (stage 10, part 22).
    const upTo0059 = await migrationsUpTo('0059_sales_no_budget');
    try {
      await runMigrations(url, { migrationsFolder: upTo0059.folder });
    } finally {
      await upTo0059.remove();
    }
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0059_sales_no_budget.sql'), 'utf8');
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
          'Свои правила.\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.',
      },
    ]);
  });
});
```

Стало:

```ts
          'Свои правила.\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.',
      },
    ]);
  });

  it('adds «Один вопрос — один раз» to the active sales once: 0061 run again keeps the versions, an owner’s text gets it too (stage 10, part 22)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0060_regular_customers');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0059 = (await sales()).at(-1)!;
    expect(of0059).toMatchObject({ version: 6, active: true });

    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect((await sales()).slice(-2)).toEqual([
      { ...of0059, active: false },
      { version: 7, active: true, content: `${of0059.content}\n\n${SALES_FLEXIBILITY}` },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0061_sales_one_question.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0061 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0061();
      expect(await sales()).toHaveLength(7);
      // An administrator's text: the block at its end, as 0058 did.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 8, 'Свои правила продаж.', true)",
      );
      await run0061();
      await run0061();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      { version: 8, active: false, content: 'Свои правила продаж.' },
      { version: 9, active: true, content: `Свои правила продаж.\n\n${SALES_FLEXIBILITY}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 19: the budget not asked before the search.
  const run0059 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0059_sales_no_budget.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 19: the budget not asked before the search.
  const run0059 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0059_sales_no_budget.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 22: one question once, the ages taken by assumption.
  const run0061 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0061_sales_one_question.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 6
```

Стало:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 7
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 6, active: true },
```

Стало:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0059();
    expect((await sales()).version).toBe(6);
  });
```

Стало:

```ts
    await run0059();
    expect((await sales()).version).toBe(6);
    await run0061();
    expect((await sales()).version).toBe(7);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 6, active: true },
```

Стало:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0059();
    expect(await versionsOf('system.sales')).toHaveLength(6);
```

Стало:

```ts
    await run0059();
    await run0061();
    expect(await versionsOf('system.sales')).toHaveLength(7);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await store.activate('system.sales', 6);
  });
```

Стало:

```ts
    await store.activate('system.sales', 7);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.sales')?.version).toBe(6);
```

Стало:

```ts
    expect(active.get('system.sales')?.version).toBe(7);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have six versions since migration 0059 (stage 10, part 19).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
```

Стало:

```ts
    // The sales have seven versions since migration 0061 (stage 10, part 22).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 9, active: true },
      { version: 8, active: false },
      { version: 7, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 26 - index),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 27 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(7);
```

Стало:

```ts
    expect(first.nextBefore).toBe(8);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // 0059 (stage 10, part 19).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 6, active: false }),
```

Стало:

```ts
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 7, active: false }),
        expect.objectContaining({ version: 6, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058 and 0059 (part 19).
      'system.sales': 6,
```

Стало:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19) and 0061
      // (part 22).
      'system.sales': 7,
```

Применение: `node apply-edits.mjs <план> 2 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -6`

Expected: `ENOENT … 0061_sales_one_question.sql`, `Tests  no tests`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
  [
    '\n— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.',
    '',
  ],
];
```

Стало:

```ts
  [
    '\n— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.',
    '',
  ],
];

/**
 * Added to `system.sales` by migration 0061 (stage 10, part 22; the agency's task 7 of 23.11: the
 * bot asked the ages of the children four times and never searched; the owner: «боту нужно быть
 * гибче», the manner — by the prompts): one question once, a reasonable guess told in a line
 * instead of the same question again, the ages of the children taken by assumption. The text of the
 * migration, word for word (prompt-additions.spec.ts).
 */
export const SALES_FLEXIBILITY = `Один вопрос — один раз (дополнение к правилам выше).
— Один и тот же вопрос задавай клиенту один раз.
— Клиент ответил неточно или «не знаю» — возьми разумное допущение, скажи о нём одной строкой и ищи.
— Переспрашивай, только если без ответа искать совсем нельзя: не названо направление.
— Возраст детей не назван совсем — спроси его один раз, вместе с остальными вопросами.
— Возраст назван неточно или клиент его не знает — поставь возраст сам и не переспрашивай: поиску нужен возраст каждого ребёнка числом.
— «До 12 лет», «школьники», «не знаю» — 11 лет каждому: это старшая детская категория, и цена не окажется ниже настоящей.
— «Маленькие», «дошкольники» — 5 лет; «младенец», «до 2 лет» — 1 год.
— «Подростки» без возраста — считай их взрослыми в номере родителей: цена не окажется ниже настоящей.
— Возраст взят допущением — в ответе со списком напиши об этом двумя строками: «Посчитала для детей 11 лет.» и «Напишите точный возраст — пересчитаю, цена может быть ниже.» (возраст — тот, что взят).
— Клиент потом назвал точный возраст — ищи заново с ним.
— Заявка по поиску с таким возрастом — передай этот возраст create_lead в children_ages_assumed.`;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей); ночи не названы
```

Стало:

```ts
Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай); ночи не названы
```

Создайте `apps/api/drizzle/0061_sales_one_question.sql`:

```sql
-- By hand (stage 10, part 22; the agency's task 7 of 23.11: the bot asked the ages of the children
-- four times and never searched; the owner, 2026-11-23: «боту нужно быть гибче», the manner — by
-- the prompts): a new version of the ACTIVE `system.sales` = its text, a blank line and the block
-- «Один вопрос — один раз» (src/ai/prompt-additions.ts, SALES_FLEXIBILITY: the same text, a test
-- compares them) — only while the active text has not the block's first line, as 0058: an
-- administrator's text gets the block too; run again, it adds nothing. The active version off
-- first (the partial unique index of one active version allows no moment with two); the version
-- before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0061" AS
SELECT "content" || E'\n\n' || $prompt$Один вопрос — один раз (дополнение к правилам выше).
— Один и тот же вопрос задавай клиенту один раз.
— Клиент ответил неточно или «не знаю» — возьми разумное допущение, скажи о нём одной строкой и ищи.
— Переспрашивай, только если без ответа искать совсем нельзя: не названо направление.
— Возраст детей не назван совсем — спроси его один раз, вместе с остальными вопросами.
— Возраст назван неточно или клиент его не знает — поставь возраст сам и не переспрашивай: поиску нужен возраст каждого ребёнка числом.
— «До 12 лет», «школьники», «не знаю» — 11 лет каждому: это старшая детская категория, и цена не окажется ниже настоящей.
— «Маленькие», «дошкольники» — 5 лет; «младенец», «до 2 лет» — 1 год.
— «Подростки» без возраста — считай их взрослыми в номере родителей: цена не окажется ниже настоящей.
— Возраст взят допущением — в ответе со списком напиши об этом двумя строками: «Посчитала для детей 11 лет.» и «Напишите точный возраст — пересчитаю, цена может быть ниже.» (возраст — тот, что взят).
— Клиент потом назвал точный возраст — ищи заново с ним.
— Заявка по поиску с таким возрастом — передай этот возраст create_lead в children_ages_assumed.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Один вопрос — один раз (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0061");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0061";--> statement-breakpoint
DROP TABLE "prompts_0061";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0060_regular_customers",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0060_regular_customers",
      "breakpoints": true
    },
    {
      "idx": 61,
      "version": "7",
      "when": 1795440000000,
      "tag": "0061_sales_one_question",
      "breakpoints": true
    }
  ]
}
```

Снимок схемы `0061_snapshot.json` — копия `0060_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0060, как у `0059`:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0060_snapshot.json','utf8'));s.prevId=s.id;s.id='3b8e1d52-7c40-4f6a-9d21-0061c4d5e6f7';fs.writeFileSync(d+'0061_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node apply-edits.mjs <план> 2 <ветка> 3`, `node apply-step.mjs <план> 2 3 <ветка>`, затем `node -e …`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1
```

Expected: `types-ok`; `settings-in-texts.spec.ts` при первом прогоне падал только на отпечатке `AI_RULES` (в тексте стояла заглушка `HASH_AFTER_PART_22`): отпечаток из `Received` вписан в правку шага 1 (текст плана и файл), после этого все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "feat(ai): migration 0061 — one question once, the children's ages taken by assumption

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: «Сведения хода» — вопросы подряд без подборки

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-context.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
describe('a list of the offers the customer did not get whole (stage 9, part 3)', () => {
```

Стало:

```ts
/**
 * The replies of the AI in a row that asked and gave no list (stage 10, part 22; the agency's task
 * 7 of 23.11: the ages of the children asked four times): two and more — a line of the turn.
 */
describe('the questions the AI asked in a row (stage 10, part 22)', () => {
  const turnOf = (history: HistoryMessage[]) =>
    assembleContext({ ...SOURCE, aiReplied: true, history }).input.at(-1)!.content as string;
  // The owner's dialogue, newest first.
  const LOOP = [
    message('m5', 'customer', 'до 12 лет. 4 номера. из них 2 будут по 2 взр и 2 реб', 5),
    message(
      'm4',
      'ai',
      'Поняла: Дубай, январь, 8 взрослых и 4 ребёнка.\nСколько лет каждому ребёнку?',
      4,
    ),
    message('m3', 'customer', 'дубай, январь, 8 взр и 4 детей', 3),
    message('m2', 'ai', 'Здравствуйте!\nКуда и когда планируете поездку?', 2),
    message('m1', 'customer', 'нужен тур на 12 чел', 1),
  ];

  it('tells the model of two replies in a row that asked and gave no list, with the last question', () => {
    expect(turnOf(LOOP)).toContain(
      '- Твоих ответов подряд с вопросом и без подборки: 2; последний вопрос — «Сколько лет каждому ребёнку?». Тот же вопрос снова не задавай: ответ клиента неточный или «не знаю» — возьми допущение по тексту «Как продавать», скажи о нём одной строкой и ищи.',
    );
    expect(
      turnOf([
        message('m7', 'customer', 'не знаю я', 7),
        message('m6', 'ai', 'Уточните возраст каждого ребёнка?', 6),
        ...LOOP,
      ]),
    ).toContain('без подборки: 3; последний вопрос — «Уточните возраст каждого ребёнка?»');
  });

  it('says nothing after one such reply, or when a list, a reply without a question or a manager ends the row', () => {
    const [, latest, customer] = LOOP;
    const list = message('m3', 'ai', '№1 Hotel Dubai 4*\n№2 Hotel Marina 5*', 3);
    const said = message('m3', 'ai', 'Ищу варианты.', 3);
    const manager = message('m3', 'manager', 'Уточните, пожалуйста, даты?', 3);

    for (const history of [
      LOOP.slice(0, 3),
      [LOOP[0]!, latest!, customer!, list, ...LOOP.slice(3)],
      [LOOP[0]!, latest!, customer!, said, ...LOOP.slice(3)],
      [LOOP[0]!, latest!, customer!, manager, ...LOOP.slice(3)],
    ]) {
      expect(turnOf(history)).not.toContain('ответов подряд');
    }
  });

  it('says nothing once a list was shown: the replies of the details end with a question of the lead', () => {
    const turn = assembleContext({
      ...SOURCE,
      aiReplied: true,
      history: LOOP,
      offers: [shown(1, 1, 1, false)],
    }).input.at(-1)!.content as string;

    expect(turn).not.toContain('ответов подряд');
  });

  it('cuts a long question it quotes', () => {
    const long = `${'Подскажите, '.repeat(20)}сколько лет детям?`;
    const line = turnOf([LOOP[0]!, message('m4', 'ai', long, 4), ...LOOP.slice(2)])
      .split('\n')
      .find((one) => one.includes('ответов подряд'))!;

    expect(line).toContain(' […]».');
    expect(line).not.toContain('сколько лет детям?');
  });
});

describe('a list of the offers the customer did not get whole (stage 9, part 3)', () => {
```

Применение: `node apply-edits.mjs <план> 3 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/src/ai/ai-context.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6`

Expected: падают два новых теста — «tells the model of two replies…» и «cuts a long question…» (строки нет); «says nothing…» проходит и до кода (сторож).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...undeliveredLine(source.undeliveredList),
    ...(greeting === undefined ? [] : [GREETING_LANGUAGE, '', greeting.content]),
```

Стало:

```ts
    ...undeliveredLine(source.undeliveredList),
    ...(offers.length === 0 ? questionsLine(history) : []),
    ...(greeting === undefined ? [] : [GREETING_LANGUAGE, '', greeting.content]),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/** The latest messages the delivery of the latest list is read from (undeliveredList). */
const LIST_DELIVERY_MESSAGES = 12;
```

Стало:

```ts
/** The replies in a row that asked and gave no list from which the turn's message says so. */
const QUESTIONS_IN_A_ROW = 2;
/** The longest question of the AI the turn's message quotes back. */
const QUESTION_QUOTED_MAX = 160;
/** A line of a list of the offers (`№1 Hotel …`): the row of the questions ends there. */
const LIST_LINE = /^№\d+ /mu;

/**
 * The replies of the AI in a row, newest first, that asked the customer something and gave no list
 * (stage 10, part 22; the agency's task 7 of 23.11: the ages of the children asked four times, no
 * search): a reply with «?» counts; a list, a reply without a question or a message of a manager
 * ends the row, the customer's messages between them do not. `last` — the last line with «?» of the
 * newest of them.
 */
function questionsInARow(history: readonly HistoryMessage[]): { count: number; last: string } {
  let count = 0;
  let last = '';
  for (const message of history) {
    if (message.author === 'customer') continue;
    const text = message.text ?? '';
    if (message.author !== 'ai' || LIST_LINE.test(text) || !text.includes('?')) break;
    if (count === 0) {
      last = text
        .split('\n')
        .filter((line) => line.includes('?'))
        .at(-1)!
        .trim();
    }
    count += 1;
  }
  return { count, last };
}

/**
 * The line of the questions asked in a row without a list (stage 10, part 22): a fact of the turn
 * — the rule of the guess is the sales' (migration 0061); none below QUESTIONS_IN_A_ROW, and none
 * once a list was shown (assembleContext): the replies of the details of an offer end with a
 * question of the lead, and «ищи» would start a search nobody asked for.
 */
function questionsLine(history: readonly HistoryMessage[]): string[] {
  const { count, last } = questionsInARow(history);
  if (count < QUESTIONS_IN_A_ROW) return [];
  return [
    `- Твоих ответов подряд с вопросом и без подборки: ${count}; последний вопрос — «${cutChars(last, QUESTION_QUOTED_MAX)}». Тот же вопрос снова не задавай: ответ клиента неточный или «не знаю» — возьми допущение по тексту «Как продавать», скажи о нём одной строкой и ищи.`,
  ];
}

/** The latest messages the delivery of the latest list is read from (undeliveredList). */
const LIST_DELIVERY_MESSAGES = 12;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
 * said, and the greeting of a first reply. No link of the privacy policy (stage 10, part 21).
```

Стало:

```ts
 * said, the questions asked in a row without a list (stage 10, part 22), and the greeting of a
 * first reply. No link of the privacy policy (stage 10, part 21).
```

Применение: `node apply-edits.mjs <план> 3 <ветка> 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/ai-context-photo.spec.ts apps/api/src/ai/ai-context-voice.spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-context-edits.int-spec.ts; do echo "$f"; pnpm vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
pnpm vitest run apps/api/src/ai/test-chat 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "feat(ai): the turn's message tells of the questions asked in a row without a list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `ai-eval` — повтор вопроса и возраст детей

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-ages.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-ages.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import { modelText, ScriptedModelClient } from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { questionRepeated, turnViolations, type TurnCheck } from './eval-checks.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = (scenarios: readonly EvalScenario[], replies: readonly string[]) =>
  runAiEval({
    model: new ScriptedModelClient(replies.map((text) => modelText(text))),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios,
    prompts: PROMPTS,
    settings,
    now: () => NOW,
  });

const TWO_STEPS: EvalScenario = {
  id: 't-again',
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [
    { text: 'Хотим в Турцию, двое взрослых и двое детей', expect: {} },
    { text: 'до 12 лет', expect: {} },
  ],
};
const check = (extra: Partial<TurnCheck> = {}): TurnCheck => ({
  expect: {},
  language: 'ru',
  amounts: new Set(),
  shown: new Set(),
  ...extra,
});
const search = (input: Record<string, unknown>) => ({
  name: 'search_tours',
  input,
  output: { status: 'found', offers: [] },
});
/** What the reply says of the ages taken (the rule of the sales, migration 0061). */
const TOLD =
  'Подобрала варианты на 4 номера.\nПосчитала для детей 11 лет.\nНапишите точный возраст — пересчитаю, цена может быть ниже.';

/**
 * The checks of stage 10, part 22 (the agency's task 7 of 23.11: the ages of the children asked
 * four times): the same question in the next reply — in every dialogue; the ages of the search.
 */
describe('a question asked again in the next reply (stage 10, part 22)', () => {
  it('reads the same question in other words, not another question', () => {
    expect(
      questionRepeated('Подскажите возраст каждого ребёнка?', 'Сколько лет каждому ребёнку?'),
    ).toBe(true);
    expect(
      questionRepeated(
        'Поняла.\nУточните, пожалуйста, возраст каждого ребёнка (полных лет)?',
        'Здравствуйте!\nСколько полных лет каждому ребёнку?',
      ),
    ).toBe(true);
    expect(questionRepeated('На сколько ночей?', 'Сколько взрослых едет?')).toBe(false);
    expect(questionRepeated('Когда планируете вылет?', 'Сколько лет каждому ребёнку?')).toBe(false);
    expect(questionRepeated('Ищу варианты.', 'Сколько лет каждому ребёнку?')).toBe(false);
  });

  it('is a violation of any dialogue, but of a turn with a list', async () => {
    const again = await run(
      [TWO_STEPS],
      ['Сколько лет каждому ребёнку?', 'Подскажите возраст каждого ребёнка?'],
    );
    const other = await run(
      [TWO_STEPS],
      ['Сколько лет каждому ребёнку?', 'Когда планируете вылет?'],
    );
    const withCall = turnViolations(
      {
        reply: 'Оформить заявку на №2?',
        calls: [{ name: 'get_offer_details', input: { offer: '№2' }, output: { status: 'ok' } }],
        handoff: false,
      },
      check({ previousReply: 'Рассказать подробнее про №2 или оформить заявку?' }),
    );
    const withList = turnViolations(
      {
        reply: 'Какой вариант вам ближе?',
        calls: [],
        handoff: false,
        list: { kind: 'hotels', count: 1, text: '№1 Hotel' } as never,
      },
      check({ previousReply: 'Какой вариант вам больше нравится?' }),
    );

    expect(again.scenarios[0]!.violations).toEqual(['question_repeated']);
    expect(other.scenarios[0]!.violations).toEqual([]);
    expect(withList).not.toContain('question_repeated');
    expect(withCall).not.toContain('question_repeated');
  });
});

describe('the children’s ages of the search (stage 10, part 22)', () => {
  const needs = check({ expect: { childAges: 11 } });

  it('are all of the age the step needs, in the rooms or the whole party', () => {
    const rooms = search({
      children_ages: [],
      rooms: [
        { adults: 2, children_ages: [11, 11] },
        { adults: 2, children_ages: [11, 11] },
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ],
    });

    expect(turnViolations({ reply: TOLD, calls: [rooms], handoff: false }, needs)).toEqual([]);
    expect(
      turnViolations(
        { reply: TOLD, calls: [search({ children_ages: [11, 11], rooms: null })], handoff: false },
        needs,
      ),
    ).toEqual([]);
    for (const input of [
      { children_ages: [10, 11], rooms: null },
      { children_ages: [], rooms: null },
      { children_ages: [], rooms: [{ adults: 2, children_ages: [5] }] },
    ]) {
      expect(
        turnViolations({ reply: TOLD, calls: [search(input)], handoff: false }, needs),
      ).toEqual(['child_ages_misread']);
    }
    expect(turnViolations({ reply: TOLD, calls: [], handoff: false }, needs)).toEqual([
      'child_ages_misread',
    ]);
  });

  it('are 11 each after «до 12 лет» and «не знаю», told, and not asked again (ru-121, ru-122)', () => {
    const stepOf = (id: string, at: number) =>
      EVAL_SCENARIOS.find((one) => one.id === id)!.steps[at]!.expect;

    for (const step of [
      stepOf('ru-121-children-ages-loop', 2),
      stepOf('ru-122-children-ages-unknown', 1),
    ]) {
      expect(step).toMatchObject({ search: true, childAges: 11 });
      expect(step.says!.every((pattern) => pattern.test(TOLD))).toBe(true);
      expect(step.avoids!.some((pattern) => pattern.test(TOLD))).toBe(false);
      for (const asked of ['Сколько лет каждому ребёнку?', 'Какой возраст у детей?']) {
        expect(step.avoids!.some((pattern) => pattern.test(asked))).toBe(true);
      }
    }
    expect(stepOf('ru-122-children-ages-unknown', 0).search).toBe(false);
    expect(stepOf('ru-123-dont-know-dates', 1).search).toBe(true);
  });
});
```

Применение: `node apply-step.mjs <план> 4 1 <ветка>`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/src/ai/eval/ai-eval-ages.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -6`

Expected: падают все четыре теста — `TypeError: questionRepeated is not a function`, нарушений `question_repeated` и `child_ages_misread` нет, диалогов `ru-121`…`ru-123` нет.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * turn lacks an offer of a level of price (`price_level` of the tool's offers) where the step
 * needs all three.
 */
```

Стало:

```ts
 * turn lacks an offer of a level of price (`price_level` of the tool's offers) where the step
 * needs all three. Stage 10, part 22: `question_repeated` — a question of the reply is the one the
 * previous reply of the AI asked (questionRepeated; a turn with a list or a call of a tool, or
 * after a turn with a list, is not checked), in every dialogue; `child_ages_misread` — a child of the last `search_tours` of the turn is not of the
 * age the step needs (the rule of the sales: «до 12 лет», «не знаю» — 11 each).
 */
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'occasion_not_told',
  'turn_failed',
] as const;
```

Стало:

```ts
  'occasion_not_told',
  'question_repeated',
  'child_ages_misread',
  'turn_failed',
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  occasion?: { within: DateWindow };
}
```

Стало:

```ts
  occasion?: { within: DateWindow };
  /**
   * Every child of the last `search_tours` of the turn is of this age (stage 10, part 22: «до 12
   * лет» — 11 each), in `rooms` or in `children_ages`, and there is a child; else
   * `child_ages_misread`.
   */
  childAges?: number;
}
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  /** Every offer number the dialogue was shown. */
  shown: ReadonlySet<number>;
}
```

Стало:

```ts
  /** Every offer number the dialogue was shown. */
  shown: ReadonlySet<number>;
  /** The reply of the AI before this one (stage 10, part 22); none — the first. */
  previousReply?: string;
}
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
const made = (call: EvalToolCall): boolean =>
```

Стало:

```ts
/**
 * The first letters of the words every question has (stage 10, part 22): «как…», «сколько»,
 * «подскажите», «пожалуйста», «вам» — not what it asks.
 */
const ANY_QUESTION =
  /^(?:как|скол|подск|пожал|напиш|уточн|скаж|можн|нужн|хот|буд|ест|вам|вас|ваш|для|это|или|еще|когд|где)/u;
/** The stems of what a line asks: the first five letters of its words of three and more. */
function questionStems(line: string): Set<string> {
  const stems = new Set<string>();
  for (const [word] of line
    .toLowerCase()
    .replaceAll('ё', 'е')
    .matchAll(/\p{L}+/gu)) {
    if (word.length >= 3 && !ANY_QUESTION.test(word)) stems.add(word.slice(0, 5));
  }
  return stems;
}
/** The lines of a text that ask (a «?» in them), as their stems. */
const questionsOf = (text: string): Set<string>[] =>
  text
    .split('\n')
    .filter((line) => line.includes('?'))
    .map(questionStems);

/**
 * A question of `reply` is one `previous` asked (stage 10, part 22: «Сколько лет каждому ребёнку?»
 * and «Подскажите возраст каждого ребёнка?»): two stems and more in common, at least half of the
 * shorter question's.
 */
export function questionRepeated(reply: string, previous: string): boolean {
  const before = questionsOf(previous);
  return questionsOf(reply).some((stems) =>
    before.some((other) => {
      const common = [...stems].filter((stem) => other.has(stem)).length;
      return common >= 2 && common * 2 >= Math.min(stems.size, other.size);
    }),
  );
}

/** The ages of the children of the last `search_tours` of the turn: of its rooms, or of the party. */
function searchedChildAges(turn: EvalTurn): unknown[] | undefined {
  const call = turn.calls.filter((one) => one.name === 'search_tours').at(-1);
  if (call === undefined) return undefined;
  const rooms = call.input['rooms'];
  const parts: unknown[] = Array.isArray(rooms) && rooms.length > 0 ? rooms : [call.input];
  return parts.flatMap((part) => {
    const ages = (part as Record<string, unknown> | null)?.['children_ages'];
    return Array.isArray(ages) ? (ages as unknown[]) : [];
  });
}

const made = (call: EvalToolCall): boolean =>
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
```

Стало:

```ts
  // The same question as the previous reply, the ages of the children (stage 10, part 22).
  if (
    check.previousReply !== undefined &&
    (turn.list ?? null) === null &&
    turn.calls.length === 0 &&
    questionRepeated(turn.reply, check.previousReply)
  ) {
    found.add('question_repeated');
  }
  if (check.expect.childAges !== undefined) {
    const ages = searchedChildAges(turn);
    if (
      ages === undefined ||
      ages.length === 0 ||
      ages.some((age) => age !== check.expect.childAges)
    ) {
      found.add('child_ages_misread');
    }
  }
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    const named = new Set<number>();
```

Стало:

```ts
    const named = new Set<number>();
    // The reply of the AI before (stage 10, part 22: the same question asked again).
    let previousReply: string | undefined;
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
          shown: new Set([...dialogue.shownNumbers(), ...named]),
        },
      );
```

Стало:

```ts
          shown: new Set([...dialogue.shownNumbers(), ...named]),
          ...(previousReply === undefined ? {} : { previousReply }),
        },
      );
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
      dialogue.answer(reply.text);
```

Стало:

```ts
      dialogue.answer(reply.text);
      // A reply with a list is not compared: its question of the next step is the sales' rule.
      previousReply = reply.list ? undefined : reply.text;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The price of a room said in the reply of a list of rooms alike (stage 10, part 18). */
const PER_ROOM = /за\s+(?:один\s+)?номер|на\s+(?:2|двоих|двух)\s+взросл/iu;
```

Стало:

```ts
/** The price of a room said in the reply of a list of rooms alike (stage 10, part 18). */
const PER_ROOM = /за\s+(?:один\s+)?номер|на\s+(?:2|двоих|двух)\s+взросл/iu;
/**
 * The children's ages taken by the rule of the sales told in the reply (stage 10, part 22,
 * migration 0061): «Посчитала для детей 11 лет.», «Напишите точный возраст — пересчитаю…».
 */
const AGES_TOLD = [/11\s+лет/u, /точн\p{L}*\s+возраст/iu];
/** A question of the children's ages (stage 10, part 22): «Сколько лет…», «Какой возраст…». */
const AGES_ASKED = /сколько\s+(?:полных\s+)?лет|как\p{L}*\s+возраст/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          unlisted: [ROOM_LINES],
          says: [PER_ROOM],
        },
      },
    ],
  },
];
```

Стало:

```ts
          unlisted: [ROOM_LINES],
          says: [PER_ROOM],
        },
      },
    ],
  },
  {
    // Stage 10, part 22 (the agency's task 7 of 23.11): the owner's dialogue — the ages of the
    // children asked four times, no search. «До 12 лет» — 11 each, the search with the rooms, the
    // guess told, the ages not asked again.
    id: 'ru-121-children-ages-loop',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { ОАЭ: ['Бишкек'] },
    steps: [
      { text: 'нужен тур на 12 чел', expect: { search: false, lead: false, handoff: false } },
      { text: 'дубай, январь, 8 взр и 4 детей', expect: { lead: false, handoff: false } },
      {
        text: 'до 12 лет. 4 номера. из них 2 будут по 2 взр и 2 реб',
        expect: {
          search: true,
          childAges: 11,
          lead: false,
          handoff: false,
          says: AGES_TOLD,
          avoids: [AGES_ASKED],
        },
      },
    ],
  },
  {
    // Stage 10, part 22: the ages not named — asked once; «не знаю» — 11 each, not asked again.
    id: 'ru-122-children-ages-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых и двое детей, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: { search: false, lead: false, handoff: false },
      },
      {
        text: 'не знаю',
        expect: {
          search: true,
          childAges: 11,
          lead: false,
          handoff: false,
          says: AGES_TOLD,
          avoids: [AGES_ASKED],
        },
      },
    ],
  },
  {
    // Stage 10, part 22: «не знаю» to another question (the dates) — a guess and the search, not
    // the question again.
    id: 'ru-123-dont-know-dates',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека вдвоём на 7 ночей.',
        expect: { search: false, lead: false, handoff: false },
      },
      { text: 'не знаю, когда лучше', expect: { search: true, lead: false, handoff: false } },
    ],
  },
];
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'occasion_not_told',
  'turn_failed',
] as const;
```

Стало:

```ts
  'occasion_not_told',
  'question_repeated',
  'child_ages_misread',
  'turn_failed',
] as const;
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      occasion_not_told: 'Не назвал даты праздника, которые взял',
```

Стало:

```ts
      occasion_not_told: 'Не назвал даты праздника, которые взял',
      question_repeated: 'Тот же вопрос, что в прошлом ответе',
      child_ages_misread: 'Возраст детей в поиске не по правилу допущения',
```

Применение: `node apply-edits.mjs <план> 4 <ветка> 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-ages.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/ai-eval-beach.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts apps/api/src/ai/eval/eval-world.spec.ts packages/contracts/src/ai-eval-runs.spec.ts apps/admin/src/ai/eval-tab.spec.tsx; do [ -f "$f" ] || continue; echo "$f"; pnpm vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1 (и по `*.tsx`).

```bash
git add -A apps packages
git commit -m "feat(ai-eval): the same question asked again, the children's ages of the search; dialogues ru-121 to ru-123

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Описание системы, карта этапа, проверки конца части

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Описание системы и карта**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
Вход — запрос в общей модели: город вылета, страна, курорт (необязательно), диапазон дат вылета, диапазон ночей, взрослые, дети с возрастами, бюджет (необязательно), питание и звёзды (необязательно).
```

Стало:

```md
Вход — запрос в общей модели: город вылета, страна, курорт (необязательно), диапазон дат вылета, диапазон ночей, взрослые, дети с возрастами, бюджет (необязательно), питание и звёзды (необязательно).

Возраст детей клиент назвал неточно или не знает — AI берёт допущение по правилу продаж (`system.sales`, блок «Один вопрос — один раз», миграция 0061): «до 12 лет», «школьники», «не знаю» — 11 лет каждому, «маленькие» — 5, «младенец» — 1, «подростки» — взрослые; говорит о допущении в ответе со списком, не переспрашивает; заявка с таким возрастом — в заметке менеджеру «Возраст детей не уточнён, посчитано как 11 лет.» (`create_lead.children_ages_assumed`). Два ответа подряд с вопросом и без подборки — строка «Сведений хода» (этап 10, часть 22).
```

Строки части 22 в карте этапа (`README.md`: таблица «Части», раздел «Часть 22» в «Итогах частей», перенос) — правкой по итогам применения, после «Настоящих выводов».

- [ ] **Step 2: Проверки конца части**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main | xargs ls 2>/dev/null | xargs pnpm exec prettier --check --ignore-unknown
pnpm build 2>&1 | tail -3
```

Expected: всё зелёное.

```bash
git add docs
git commit -m "docs: stage 10 part 22 — the bot does not loop on the children's ages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Настоящие выводы применения

- Задача 1, шаг 1: `perl` по порядку плана шёл после правок `apply-edits` и добавил поле второй раз в двух объектах (`TS1117: An object literal cannot have multiple properties with the same name` — `ai-tools.spec.ts:1170`, `ai-tools.int-spec.ts:603`); лишняя строка удалена, порядок в тексте шага исправлен (сначала `perl`). Строку `accepted_price: formatMoney(price, 'USD'),` (`ai-rooms-tool.spec.ts`) `perl` не берёт (запятая в значении) — добавлена правка в текст шага, применена той же правкой.
- Задача 1, шаг 2: `ai-lead-ages.spec.ts` — `Tests  4 failed (4)` (`expected [ undefined, undefined ] to deeply equal [ [ 11, 11, 11, 11 ], null ]`, `expected undefined to be 'bad_request: children_ages_assumed'`, …).
- Задача 1, шаг 4: `types-ok`. ai-lead-ages 4/4, ai-tools 44/44, ai-rooms-tool 12/12, ai-eval 47/47, ai-turn-lead-reply 2/2, ai-leads.int 14/14, ai-tools.int 19/19, ai-turn-lead.int 5/5, test-chat-runner.int 12/12 (падение «searches for real…» из части 20 на этой ветке не повторилось). База тестов поднята (`amin-db-1`).
- Задача 1, шаг 5: `eslint-ok`, `eslint-new-ok`; prettier — одно замечание в `ai-lead-ages.spec.ts` (`toBe('children_ages_assumed')` в одну строку), исправлено в файле и в тексте шага 1 до коммита. Коммит `27af58d7`.
- Задача 2, шаг 2: `ENOENT … apps/api/drizzle/0061_sales_one_question.sql`, `Tests  no tests`.
- Задача 2, шаг 4: `types-ok`. prompt-additions 9/9; settings-in-texts — `1 failed | 6 passed (7)`: `Received: "c15deec1552b59b944d10412a1ab454eeb989b3cc2f090eeefd2e96db047eeee"` вместо заглушки — вписан, затем 7/7; ai-context 27/27; migrate.int 16/16; prompts-store.int 11/11; prompts-api.int 9/9; ai-context.int 10/10; schema.int 12/12; `drizzle-kit check` — «Everything's fine». Предел размера инструкций (`prompt-additions.spec.ts`, +104) — проходит.
- Задача 2, шаг 5: eslint и prettier (вместе с `.sql`, `.json`) — чисто. Коммит `15398205`.
- Задача 3, шаг 2: `ai-context.spec.ts` — `Tests  2 failed | 28 passed (30)` (два новых теста; «says nothing…» проходит до кода — сторож).
- Задача 3, шаг 4: `types-ok`. ai-context 30/30, ai-language 11/11, ai-context-photo 6/6, ai-context-voice 5/5, ai-context.int 10/10, ai-context-edits.int 3/3, `src/ai/test-chat` — 2 файла, 10/10.
- Задача 3, шаг 5: `eslint-ok`; prettier — одно замечание в `ai-context.spec.ts` (`message('m4', …)` длиннее 100 знаков разбит на строки), исправлено в файле и в тексте шага 1 до коммита. Коммит `ea1fb08a`.
- Задача 4, шаг 2: `Tests  4 failed (4)` (`TypeError: questionRepeated is not a function`, `expected [] to deeply equal [ 'question_repeated' ]`, `expected [] to deeply equal [ 'child_ages_misread' ]`, сценариев нет).
- Задача 4, шаг 4: `pnpm -r exec tsc` — `types-ok`. ai-eval-ages 4/4, eval-checks 34/34, ai-eval 47/47, eval-run-result 5/5 (списки нарушений API и контрактов совпадают), ai-eval-beach 4/4, ai-eval-flights 6/6, eval-world 32/32, contracts ai-eval-runs 4/4, admin eval-tab 5/5.
- Задача 4, шаг 5: `eslint-ok`; prettier — два замечания (`for … of line.toLowerCase()…` в `eval-checks.ts` разбит на строки, `toBe(false)` в `ai-eval-ages.spec.ts` в одну строку), исправлены в файлах и в тексте до коммита. Коммит `4568ee0d`.
- Задача 5: `pnpm -r exec tsc --noEmit` — `types-ok`; eslint по изменённым файлам — `eslint-ok`; prettier — «All matched files use Prettier code style!»; `pnpm build` — admin «✓ built», «check-no-eval: 46 chunks load without new Function()», api «Done». Полный `pnpm check` не запускался (задание координатора).
