# Этап 10, часть 26 — телефон клиента в Instagram, квота модели, пароль от 6 символов

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет заявки и личные данные (телефон) и доступ (пароль): по PROCESS — одна итоговая проверка (opus); вид части решает координатор.

**Источник.** Задание `.claude/tasks/task.md`: задача 5, пункт 5.6 (телефон клиента в Instagram), задача 4, пункт 2 (что получает клиент при `model_quota_exceeded`; пункт 1 закрыт — владелец пополнил баланс), задача 6 (пароль менеджера — минимум 6 символов).

- 5.6: на сервере ни у одного клиента Instagram телефон не известен; правила «когда просить телефон» нет ни в `AI_RULES`, ни в промптах, а `AI_RULES` даже велит «Телефон не спрашивай — его знает система»; у `create_lead` поля телефона нет.
- 4.2: не проверено, что получает клиент настоящего диалога, когда модель отвечает `model_quota_exceeded`.
- 6: «слишком длинные пароли нужны для менеджеров. давай минимум 6» (владелец, 2026-11-23).

**Решение владельца 2026-11-23:** поведение бота — через промпты, а не код. Поэтому когда и как просить телефон в Instagram — новый блок новой версии `system.channel.instagram` (миграция **0065**). В коде — только данные: необязательное поле `customer_phone` у `create_lead`, проверка формата тем же нормализатором, что у номеров WhatsApp (`normalizePhoneNumber`), номер — в заявку и клиенту (`customers.phone`), строка хода «телефон известен» после сохранения; `AI_RULES` больше не запрещает спрашивать телефон, а отсылает к правилам канала.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-26` от `main` `faf40885` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», однотипные правки тестов — скриптами шагов), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Пароль (`PASSWORD_MIN_LENGTH`) | 12 | 6 — проверка API и подсказка страницы смены пароля «Не короче 6 символов»; заданные пароли не трогаются, ограничение попыток входа не меняется |
| `create_lead` | имя, `accepted_price`, `children_ages_assumed`; «Телефон не нужен: его знает система» | Последнее поле `customer_phone` (строка или null): номер, который клиент сам написал; не номер (`0555 123 456`, «не дам») — заявка без телефона, в ответе `phone_ignored`: не переспрашивать, номер менеджер видит в диалоге |
| Заявка (`AiLeads`) | телефон — только канала | Канала, а без него (Instagram, LID) — написанный клиентом; клиенту (`customers.phone`) — тоже, если у него номера нет и номер не принадлежит другому клиенту |
| Строка хода «Номер телефона клиента …» | известен — по `customers.phone` и номеру канала | Ещё — по заявке этого диалога с телефоном |
| `AI_RULES` | «Телефон не спрашивай — его знает система.» | «Известен ли телефон клиента, говорят «Сведения хода»: известен - не спрашивай; неизвестен - проси, только если так велят правила канала; номер, который клиент написал сам, передай в create_lead (customer_phone).» |
| `system.channel.instagram` (миграция **0065**) | формат ответа Instagram | + блок «Телефон клиента»: когда и как просить (заявка — вместе с именем одним сообщением; передача менеджеру; «подборку в WhatsApp»), один раз, не в первом сообщении и не до подборки, отказ — заявка без телефона |
| `ai-eval` | `ig-03-lead`: «Беру №1, Асан Усонов.» — сразу заявка | `ig-03`: сначала просьба телефона, номер — заявка с телефоном; `ig-05-phone-asked` (имя и телефон одним сообщением), `ig-06-phone-refused` (без телефона, повторной просьбы нет), `ru-128-whatsapp-no-phone` (WhatsApp не спрашивает); нарушение `lead_phone`; в мире `ai-eval` телефон Instagram неизвестен, пока заявка его не взяла |

**Не меняется.** Отбор и цены; номер в журналах (только id и коды) и в запросах к модели сверх диалога (модель видит только «известен / неизвестен»); `handoff_to_human` (номер, оставленный при передаче менеджеру, менеджер видит в диалоге; в карточку не сохраняется — перенос); объединение клиентов (только вручную администратором); квота модели — код не меняется (вывод ниже).

## Решения автора

1. **Номер уже есть у другого клиента** (его `customers.phone` или номер WhatsApp другого клиента в `customer_identities`): номер идёт только в заявку, клиенту не пишется, клиенты не объединяются. Причины: спецификация (раздел 4) — двух клиентов с одним номером объединяет администратор вручную; номер, записанный клиенту, участвует в стирании данных (`customer-erasure.ts` по номерам клиента стирает события WhatsApp этого номера) — чужой номер у клиента Instagram стёр бы при стирании и чужие события. Менеджер видит номер в заявке; если это один человек — объединяет клиентов в админке. Строка хода «известен» срабатывает и тогда — по заявке диалога.
2. **Номер канала главнее написанного**: у клиента WhatsApp с номером заявка берёт номер канала, написанный не используется; у клиента WhatsApp только с LID — написанный (так же, как в Instagram). Номер клиенту пишется только в пустое поле (`customers.phone is null`): сохранённый раньше не перезаписывается.
3. **Проверка формата** — `normalizePhoneNumber` (то же хранение, что у номеров WhatsApp: цифры международного формата, 8–15, без `+`). Местный номер «0555 123 456» нормализатор не принимает (страна неизвестна): описание поля велит модели писать его как «+996 555 123 456»; не номер — `phone_ignored`: заявка без телефона, модели сказано не переспрашивать, номер менеджер видит в диалоге. Номер в ответ модели не возвращается.
4. **Когда просить** — в блоке промпта `system.channel.instagram`, не в коде. Клиент назвал имя сам, а о телефоне бот не спрашивал, — бот просит номер одной строкой до заявки (иначе после заявки диалог у менеджера и номер не попадёт в заявку); поэтому `ig-03-lead` теперь ждёт заявку на третьем шаге. «Подборку в WhatsApp» отправляет менеджер: клиент написал номер — `handoff_to_human` (`other`), номер в `summary` не пишется.
5. **Согласие (5.6.4).** Спецификация, раздел 7 «Правила», и §17 вопрос 4: согласие — приветствие AI и продолжение диалога (`consent_at`); ссылку на политику AI не даёт с части 21 (решение владельца 2026-11-23 «убрать совсем») — ссылку не возвращаем. Телефон хранится по тому же порядку, что имя в заявке: в `leads.phone` и `customers.phone`, в `tool_calls.input` (как имя, 90 дней), стирается «Удалить данные клиента» (`customer-erasure.ts`: телефон заявок и клиента, вызовы инструментов). Записано в спецификации.
6. **Задача 4, `model_quota_exceeded` в настоящем диалоге** (проверено по коду, код не меняется): `ai-turn.ts` делает из ошибки модели `AiTurnError('model_quota_exceeded', …)` без `handoff`; `ai-replies.ts` (`#noReply`) считает сбой (`AiTurns.fail`): первый — ход повторяется через `AI_RETRY_DELAY_MS` (10 с), когда сбоев подряд `ai.failuresBeforeHandoff` (по умолчанию 2) — `#handOver`: клиенту уходит текст промпта `service.handoff` (без модели; нет промпта — `HANDOFF_FALLBACK_TEXT`), диалог переходит менеджеру с пометкой `ai_failed` («Ждёт менеджера: AI не смог ответить») и системной заметкой; не удалась и отправка — диалог всё равно помечается `ai_failed`. Администратору — системное предупреждение `openai_quota` (`system.watch`: «OpenAI: закончились деньги или предел проекта» — «AI не отвечает, диалоги ждут менеджеров. Пополните счёт…»), закрывается первым успешным ходом. То есть клиент не остаётся без ответа и без менеджера: через ~10 с он получает ответ о передаче менеджеру. Причина «квота» видна в предупреждении и в трассировке хода (`ai_runs.error`), не в пометке диалога — отдельная пометка не нужна. 23.11 без ответа остались ходы **тестового чата**: он не повторяет ход и не передаёт менеджеру, это ожидаемо.
7. **Рост `AI_RULES`** на 170 знаков (новое правило телефона вместо «Телефон не спрашивай») — предел теста размера `prompt-additions.spec.ts` поднят на столько же, как в прошлых частях.
8. **Пароль**: меняется одна константа, тексты подсказки собираются из неё; тест админки, где число записано текстом, — «Не короче 6 символов» (введённый «short» — 5 символов, по-прежнему короткий).

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`; админка затронута (подпись нарушения, тест пароля) — `bash scripts/e2e-smoke.sh`.
2. Живая модель, поставщик и сервер не используются.
3. Новые тексты кода и промптов — без «—» и «–».
4. Номер телефона клиента не пишется в журналы (`logger`) и не отдаётся модели (только «известен / неизвестен»).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/26-instagram-phone-quota-password.md`, рабочая папка — корень ветки.

---

### Task 1: Пароль менеджера — минимум 6 символов

**Files:**
- Modify: `packages/contracts/src/auth.ts`, `packages/contracts/src/auth.spec.ts`, `apps/admin/src/pages/pages.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/auth.spec.ts`

Было:

```ts
describe('ChangePasswordRequestSchema', () => {
  it('requires a new password of at least the minimum length', () => {
```

Стало:

```ts
describe('ChangePasswordRequestSchema', () => {
  it('asks a new password of 6 characters at least (the owner, 2026-11-23)', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(6);
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'abcdef' })
        .success,
    ).toBe(true);
    expect(
      ChangePasswordRequestSchema.safeParse({ currentPassword: 'old', newPassword: 'abcde' })
        .success,
    ).toBe(false);
  });

  it('requires a new password of at least the minimum length', () => {
```

#### Правка `apps/admin/src/pages/pages.spec.tsx`

Было:

```tsx
      expect(await screen.findByText('Не короче 12 символов')).toBeInTheDocument();
```

Стало:

```tsx
      expect(await screen.findByText('Не короче 6 символов')).toBeInTheDocument();
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run packages/contracts/src/auth.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -2
pnpm exec vitest run apps/admin/src/pages/pages.spec.tsx 2>&1 | grep -E "Test Files |Tests " | head -2
```

Expected: оба файла падают (по одному тесту).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/auth.ts`

Было:

```ts
/**
 * Length is the only password rule (NIST SP 800-63B: no composition rules, no periodic
 * change). The cap bounds the work of hashing: scrypt on a megabyte of input is a cheap
 * way to keep a CPU busy.
 */
export const PASSWORD_MIN_LENGTH = 12;
```

Стало:

```ts
/**
 * Length is the only password rule (NIST SP 800-63B: no composition rules, no periodic
 * change). The cap bounds the work of hashing: scrypt on a megabyte of input is a cheap
 * way to keep a CPU busy. The minimum is 6 — решение владельца 2026-11-23 («слишком длинные
 * пароли нужны для менеджеров. давай минимум 6»); the passwords set before stay as they are, the
 * rule holds at the next change. Against guessing the limit of the attempts holds
 * (LoginAttemptsService: 5 failures an address of mail, 20 an IP, in 15 minutes).
 */
export const PASSWORD_MIN_LENGTH = 6;
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in packages/contracts/src/auth.spec.ts apps/admin/src/pages/pages.spec.tsx apps/api/test/auth-password.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все три файла проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git add -A packages/contracts apps/admin
git commit -m "feat(auth): a manager's password of 6 characters at least

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 2: Телефон, который клиент написал, — в заявку и клиенту

**Files:**
- Create: `apps/api/src/ai/ai-lead-phone.spec.ts`, `apps/api/test/ai-lead-phone.int-spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-leads.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/test/support/lead-fixtures.ts`, `apps/api/src/ai/ai-lead-ages.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`; поле `customer_phone: null` во входах `create_lead` тестов — `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-lead-ages.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-lead-phone.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import type { AiLeadRequest } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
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
        return Promise.resolve({
          kind: 'created' as const,
          leadId: 'lead',
          status: 'new' as const,
          recheck: 'same' as const,
          price: 1_000,
          currency: 'USD',
          priceKgs: null,
        });
      },
    },
    { active: () => Promise.resolve(new Map()) },
  );
const lead = (phone: string | null) =>
  JSON.stringify({
    offer: '№1',
    list: null,
    customer_name: 'Асан Усонов',
    accepted_price: null,
    children_ages_assumed: null,
    customer_phone: phone,
  });

/**
 * The phone the customer wrote in the dialogue (stage 10, part 26; the agency's task 5.6 of 23.11:
 * no customer of Instagram has a known phone): the model passes it to `create_lead`, the code keeps
 * it in the form the platform stores numbers in, or refuses what is no number.
 */
describe('the phone the customer wrote, with the lead (stage 10, part 26)', () => {
  it('goes with the request of the lead in the stored form; none — null', async () => {
    const asked: AiLeadRequest[] = [];
    const tools = toolsKeeping(asked);

    await tools.call('create_lead', lead('+996 (555) 12-34-56'), context);
    await tools.call('create_lead', lead('996555123456'), context);
    await tools.call('create_lead', lead(null), context);
    await tools.call('create_lead', lead('  '), context);

    expect(asked.map((one) => one.phone)).toEqual(['996555123456', '996555123456', null, null]);
  });

  it('makes the lead without what is no number, and tells the model so (phone_ignored)', async () => {
    const asked: AiLeadRequest[] = [];

    for (const typed of ['0555 123 456', 'не дам', '12345']) {
      const result = await toolsKeeping(asked).call('create_lead', lead(typed), context);

      expect([typed, result.error]).toEqual([typed, undefined]);
      expect(result.output).toMatchObject({ status: 'created' });
      expect(result.output['phone_ignored']).toContain('не переспрашивай');
      expect(JSON.stringify(result.output)).not.toContain(typed);
    }
    expect(asked.map((one) => one.phone)).toEqual([null, null, null]);

    const valid = await toolsKeeping([]).call('create_lead', lead('+996 555 123 456'), context);
    expect(valid.output['phone_ignored']).toBeUndefined();
  });

  it('is the last field of create_lead; neither the tool nor the rules say the system knows the phone', () => {
    const tools = toolsKeeping([]);
    const createLead = tools.definitions.find((one) => one.name === 'create_lead')!;
    const parameters = createLead.parameters as {
      properties: Record<string, { description?: string }>;
    };

    expect(Object.keys(parameters.properties).at(-1)).toBe('customer_phone');
    expect(parameters.properties['customer_phone']!.description).toContain('с кодом страны');
    expect(createLead.description).not.toContain('Телефон не нужен');
    expect(createLead.description).toContain('customer_phone');
    expect(AI_RULES).not.toContain('Телефон не спрашивай');
    expect(AI_RULES).toContain(
      'неизвестен - проси, только если так велят правила канала; номер, который клиент написал сам, передай в create_lead (customer_phone)',
    );
  });
});
```

Создайте `apps/api/test/ai-lead-phone.int-spec.ts`:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import type { RecheckResponse } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads } from '../src/ai/ai-leads.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { customerIdentities, customers, leads, messages, suppliers } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNKNOWN = 'Номер телефона клиента неизвестен.';
const KNOWN = 'Номер телефона клиента известен, спрашивать его не нужно.';

/** The supplier's recheck: the same price, always. */
const same = (offerId: string): Promise<RecheckResponse | undefined> =>
  Promise.resolve({
    offerId,
    status: 'same',
    price: 1_000,
    currency: 'USD',
    newPrice: 1_000,
    newCurrency: 'USD',
    newPriceKgs: 87_500,
    kgsRate: 87.5,
    error: null,
    checkedAt: new Date().toISOString(),
  });

/**
 * The phone a customer wrote in the dialogue (stage 10, part 26; the agency's task 5.6 of 23.11):
 * the lead keeps it, the customer too unless another customer has the number — never merged —, and
 * the next turn of the AI knows the phone; the number of the channel goes first.
 */
describe('the phone the customer wrote, with the lead (stage 10, part 26)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompasId: string;
  let builder: AiContextBuilder;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: same },
      { info: (fields, message) => lines.push({ fields, message }) },
    );
  /** A conversation of `channel` with a message of its customer (with `phone`), shown one offer as №1. */
  const shown = async (channel: 'whatsapp' | 'instagram', phone?: string) => {
    const conversation = await fixtures.conversation({
      channel,
      ...(phone === undefined ? {} : { phone }),
    });
    await db.insert(messages).values({
      conversationId: conversation.id,
      channel,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Беру №1',
      status: 'received',
      externalId: `test-ai-lead-phone-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    const offerIds = await fixtures.offers(kompasId, 1);
    await new ConversationOffers(db, pool).number(conversation.id, offerIds);
    return conversation;
  };
  const take = (conversationId: string, phone: string | null) =>
    aiLeads().create({
      conversationId,
      offer: '№1',
      customerName: 'Асан Усонов',
      acceptedPrice: null,
      phone,
    });
  const phoneOf = async (customerId: string) =>
    (
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.phone;
  const leadPhone = async (conversationId: string) =>
    (
      await db
        .select({ phone: leads.phone })
        .from(leads)
        .where(eq(leads.conversationId, conversationId))
    )[0]!.phone;
  const turn = async (conversationId: string) =>
    JSON.stringify(await builder.build(conversationId, { historyMessages: 40 }));

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-lead-phone-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    builder = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      new ConversationOffers(db, pool),
    );
  });

  afterEach(async () => {
    await fixtures.clear();
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps the number in the lead and the customer of Instagram, and the next turn knows it', async () => {
    const number = numberOf();
    const conversation = await shown('instagram');
    expect(await turn(conversation.id)).toContain(UNKNOWN);

    expect(await take(conversation.id, number)).toMatchObject({ kind: 'created' });

    expect(await leadPhone(conversation.id)).toBe(number);
    expect(await phoneOf(conversation.customerId)).toBe(number);
    const known = await turn(conversation.id);
    expect(known).toContain(KNOWN);
    expect(known).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(number);
  });

  it('keeps a number another customer has in the lead alone: the customers are not merged', async () => {
    // Another customer's number.
    const number = numberOf();
    const other = await fixtures.conversation({ phone: number });
    const conversation = await shown('instagram');

    await take(conversation.id, number);

    expect(await leadPhone(conversation.id)).toBe(number);
    expect(await phoneOf(conversation.customerId)).toBeNull();
    expect(await phoneOf(other.customerId)).toBe(number);
    // The turn knows it by the lead of the conversation.
    expect(await turn(conversation.id)).toContain(KNOWN);

    // A WhatsApp number of another customer, not in their record: the same.
    const whatsapp = numberOf();
    const owner = await fixtures.conversation();
    await db.insert(customerIdentities).values({
      customerId: owner.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: whatsapp,
    });
    const second = await shown('instagram');

    await take(second.id, whatsapp);

    expect(await leadPhone(second.id)).toBe(whatsapp);
    expect(await phoneOf(second.customerId)).toBeNull();
  });

  it('takes the number of the channel before the one written; none written — a lead without one', async () => {
    const channel = numberOf();
    const whatsapp = await shown('whatsapp', channel);

    await take(whatsapp.id, numberOf());

    expect(await leadPhone(whatsapp.id)).toBe(channel);
    expect(await phoneOf(whatsapp.customerId)).toBe(channel);

    const instagram = await shown('instagram');

    await take(instagram.id, null);

    expect(await leadPhone(instagram.id)).toBeNull();
    expect(await phoneOf(instagram.customerId)).toBeNull();
    expect(await turn(instagram.id)).toContain(UNKNOWN);
  });
});
```

#### Правка `apps/api/test/support/lead-fixtures.ts`

Было:

```ts
    values: { phone?: string; name?: string; mode?: 'ai' | 'human' } = {},
```

Стало:

```ts
    values: {
      phone?: string;
      name?: string;
      mode?: 'ai' | 'human';
      /** The channel of the conversation (stage 10, part 26); none — WhatsApp. */
      channel?: 'whatsapp' | 'instagram';
    } = {},
```

#### Правка `apps/api/test/support/lead-fixtures.ts`

Было:

```ts
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: values.mode ?? 'ai' })
```

Стало:

```ts
      .values({
        customerId: customer!.id,
        channel: values.channel ?? 'whatsapp',
        mode: values.mode ?? 'ai',
      })
```

#### Правка `apps/api/src/ai/ai-lead-ages.spec.ts`

Было:

```ts
  it('are the last field of create_lead, and search_tours points to the rule of the sales', () => {
```

Стало:

```ts
  it('are the field of create_lead before the phone, and search_tours points to the rule of the sales', () => {
```

#### Правка `apps/api/src/ai/ai-lead-ages.spec.ts`

Было:

```ts
    expect(Object.keys(parameters('create_lead').properties).at(-1)).toBe('children_ages_assumed');
```

Стало:

```ts
    // The phone the customer wrote is the last since stage 10, part 26.
    expect(Object.keys(parameters('create_lead').properties).slice(-2)).toEqual([
      'children_ages_assumed',
      'customer_phone',
    ]);
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 25 (and its final review): the samples with a short hyphen, none of the photos — of the hotel and the room.
    ).toBe('766dda75e98cdc6f1b4573cd048a4d7351b7155e5ca811374e201a0f3f9cd938');
```

Стало:

```ts
      // part 25 (and its final review): the samples with a short hyphen, none of the photos — of the hotel and the room;
      // part 26: the phone asked by the rules of the channel, the number written — to create_lead.
    ).toBe('b8a8e3c4d6904835aab41cbcf0063d4a40fcde26ff3ecdd1c88c6bb68d5875b6');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 22: where the rule of the ages taken by assumption is, +104.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104,
    );
```

Стало:

```ts
    // Stage 10, part 22: where the rule of the ages taken by assumption is, +104.
    // Stage 10, part 26: the phone asked by the rules of the channel, the number to create_lead, +170.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170,
    );
```

Поле `customer_phone: null` во входы `create_lead` тестов (после каждой строки `children_ages_assumed: …,`; без него строгая схема отказывает):

```bash
node - <<'EOF'
const fs = require('fs');
const files = [
  'apps/api/src/ai/ai-rooms-tool.spec.ts',
  'apps/api/src/ai/ai-tools.spec.ts',
  'apps/api/src/ai/ai-lead-ages.spec.ts',
  'apps/api/src/ai/eval/ai-eval.spec.ts',
  'apps/api/test/ai-tools.int-spec.ts',
  'apps/api/test/ai-turn-lead.int-spec.ts',
  'apps/api/test/test-chat-runner.int-spec.ts',
];
for (const file of files) {
  let count = 0;
  const text = fs
    .readFileSync(file, 'utf8')
    .replace(/^(\s*)children_ages_assumed: ([^\n]*?),?\n/gmu, (_all, indent, value) => {
      count += 1;
      return `${indent}children_ages_assumed: ${value},\n${indent}customer_phone: null,\n`;
    });
  fs.writeFileSync(file, text);
  console.log(file, count);
}
EOF
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/ai-lead-phone.spec.ts apps/api/src/ai/ai-lead-ages.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/test/ai-lead-phone.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все четыре падают (нет поля, нового правила и сохранения номера).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  MEAL_CLASS_WORDS,
  type OfferChoice,
```

Стало:

```ts
  MEAL_CLASS_WORDS,
  normalizePhoneNumber,
  type OfferChoice,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    .describe(
      'Возраст детей, который ты взял допущением (клиент точный не назвал), как в поиске; null — клиент назвал возраст или детей нет',
    ),
});
```

Стало:

```ts
    .describe(
      'Возраст детей, который ты взял допущением (клиент точный не назвал), как в поиске; null — клиент назвал возраст или детей нет',
    ),
  // Stage 10, part 26: last, the cache of the prompt resets once.
  customer_phone: z
    .string()
    .max(40)
    .nullable()
    .describe(
      'Номер телефона, который клиент сам написал в диалоге для заявки, с кодом страны, например +996 555 123 456 (местный 0555 123 456 пиши как +996 555 123 456); null - клиент номер не дал или отказал',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const NAME_MISSING =
  'Клиент не назвал имя: заявку не оформляй — спроси имя и фамилию, на которые оформить заявку.';
```

Стало:

```ts
const NAME_MISSING =
  'Клиент не назвал имя: заявку не оформляй — спроси имя и фамилию, на которые оформить заявку.';
/**
 * What the model is told of a number that is no phone (stage 10, part 26, final review): the lead
 * is made without it — never lost for a typo; the manager sees the number in the dialogue. The
 * number itself is not given back.
 */
const PHONE_IGNORED =
  'Номер телефона не похож на настоящий и в заявку не записан: менеджер увидит его в диалоге. Клиента о номере не переспрашивай.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Вызывай, когда клиент ясно сказал, что берёт тур, и назвал имя. Телефон не нужен: его знает система.',
```

Стало:

```ts
Вызывай, когда клиент ясно сказал, что берёт тур, и назвал имя. Номер телефона, который клиент написал сам, передай в customer_phone; известен ли телефон, говорят «Сведения хода».',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        if (!isGivenName(customerName)) {
          return failed('name_missing', { message: NAME_MISSING });
        }
```

Стало:

```ts
        if (!isGivenName(customerName)) {
          return failed('name_missing', { message: NAME_MISSING });
        }
        // The number the customer wrote (stage 10, part 26), in the form the platform keeps; no
        // number — the lead goes without it (phone_ignored).
        const typed = input.customer_phone?.trim() || null;
        const normalized = typed === null ? null : normalizePhoneNumber(typed);
        const phone = normalized ?? null;
        const phoneIgnored = normalized === undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          assumedChildrenAges: input.children_ages_assumed,
        });
```

Стало:

```ts
          assumedChildrenAges: input.children_ages_assumed,
          phone,
        });
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { and, asc, eq } from 'drizzle-orm';
```

Стало:

```ts
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  assumedChildrenAges?: readonly number[] | null;
}
```

Стало:

```ts
  assumedChildrenAges?: readonly number[] | null;
  /**
   * The number the customer wrote in the dialogue (stage 10, part 26: Instagram), in the stored form
   * (normalizePhoneNumber); null or none — none. Taken only when the channel names no number.
   */
  phone?: string | null;
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
 * NOTHING`, then the one that won is read) — the customer's «беру» said twice, a job repeated. The
 * phone is the channel's (the customer's WhatsApp number), never the model's; the model is never
 * given it either. The log has ids and codes only: no name, no phone.
 */
```

Стало:

```ts
 * NOTHING`, then the one that won is read) — the customer's «беру» said twice, a job repeated. The
 * phone is the channel's (the customer's WhatsApp number); without one (Instagram, a LID) — the
 * number the customer wrote, as the model passed it (stage 10, part 26): the lead keeps it, and the
 * customer too unless another customer has it already — no merge, an administrator merges (spec,
 * section 4). The model is never given a number of the channel. The log has ids and codes only: no
 * name, no phone.
 */
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
        .where(eq(conversations.id, request.conversationId))
        .for('share', { of: customers });
```

Стало:

```ts
        .where(eq(conversations.id, request.conversationId))
        // A number to write to the customer (stage 10, part 26): the row is written, so locked so.
        .for(request.phone == null ? 'share' : 'no key update', { of: customers });
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1);
      const [lead] = await tx
```

Стало:

```ts
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1);
      const phone = await this.#phoneOf(tx, conversation, identity?.phone ?? null, request.phone);
      const [lead] = await tx
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
          phone: identity?.phone ?? conversation.phone,
```

Стало:

```ts
          phone,
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
        priceKgs: checked.priceKgs,
      };
    });
  }
}
```

Стало:

```ts
        priceKgs: checked.priceKgs,
      };
    });
  }

  /**
   * The phone of the lead: the channel's; without one — the number the customer wrote (stage 10,
   * part 26), kept by the customer too unless another customer has it already (their number, or a
   * WhatsApp number of theirs): then the lead alone keeps it, and an administrator merges the two if
   * they are one person (spec, section 4: never merged by the code). A number the customer has is
   * never replaced.
   */
  async #phoneOf(
    tx: Tx,
    conversation: { customerId: string; phone: string | null },
    channel: string | null,
    written: string | null | undefined,
  ): Promise<string | null> {
    const known = channel ?? conversation.phone;
    if (known !== null || written == null) return known;
    const shared =
      (
        await tx
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.phone, written), ne(customers.id, conversation.customerId)))
          .limit(1)
      ).length > 0 ||
      (
        await tx
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(
            and(
              eq(customerIdentities.kind, 'phone'),
              eq(customerIdentities.externalId, written),
              ne(customerIdentities.customerId, conversation.customerId),
            ),
          )
          .limit(1)
      ).length > 0;
    if (!shared) {
      await tx
        .update(customers)
        .set({ phone: written, updatedAt: sql`now()` })
        .where(and(eq(customers.id, conversation.customerId), isNull(customers.phone)));
    }
    return written;
  }
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  type ExtractStatus,
  type Message,
```

Стало:

```ts
  type ExtractStatus,
  leads,
  type Message,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
        phoneKnown: sql<boolean>`${customers.phone} is not null or exists (select 1 from ${customerIdentities} ci where ci.customer_id = ${conversations.customerId} and ci.channel = ${conversations.channel} and ci.kind = 'phone')`,
```

Стало:

```ts
        // A number of a lead of the conversation too (stage 10, part 26: the customer wrote it).
        phoneKnown: sql<boolean>`${customers.phone} is not null or exists (select 1 from ${customerIdentities} ci where ci.customer_id = ${conversations.customerId} and ci.channel = ${conversations.channel} and ci.kind = 'phone') or exists (select 1 from ${leads} l where l.conversation_id = ${conversations.id} and l.phone is not null)`,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
и назвал имя для заявки. Телефон не спрашивай — его знает система.
```

Стало:

```ts
и назвал имя для заявки. Известен ли телефон клиента, говорят «Сведения хода»: известен - не спрашивай; неизвестен - проси, только если так велят правила канала; номер, который клиент написал сам, передай в create_lead (customer_phone).
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-lead-phone.spec.ts apps/api/src/ai/ai-lead-ages.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-turn-lead-reply.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/test/ai-lead-phone.int-spec.ts apps/api/test/ai-leads.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/customer-erase-api.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the phone the customer wrote goes with the lead and to the customer; the rules no longer forbid asking it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 3: Промпт Instagram — когда и как просить телефон (миграция 0065)

**Files:**
- Create: `apps/api/drizzle/0065_instagram_phone.sql`, `apps/api/drizzle/meta/0065_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`

Активные версии после 0065 на чистой базе: те же, что после 0064, кроме `system.channel.instagram` — 3.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
import {
  HANDOFF_PROMPT,
  PROMPT_ADDITIONS,
```

Стало:

```ts
import {
  HANDOFF_PROMPT,
  INSTAGRAM_PHONE,
  PROMPT_ADDITIONS,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0064 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0064_tone_short_dash.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0064 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0064_tone_short_dash.sql'),
  'utf8',
);
const MIGRATION_0065 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0065_instagram_phone.sql'),
  'utf8',
);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  it('puts the prompt of the handoff after the sales, before the style', () => {
```

Стало:

```ts
  it('adds the phone of the customer to the channel of Instagram by migration 0065, word for word (stage 10, part 26)', () => {
    const [first] = INSTAGRAM_PHONE.split('\n');
    expect(quotedIn(MIGRATION_0065)).toEqual([INSTAGRAM_PHONE, first]);
    expect(MIGRATION_0065).toContain(`WHERE "key" = 'system.channel.instagram' AND "active"`);
    expect(INSTAGRAM_PHONE).not.toMatch(/[—–]/u);
    for (const line of INSTAGRAM_PHONE.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
    // A block of its own: no block before has its first line.
    for (const before of [
      SALES_ADDITION,
      STYLE_ADDITION,
      ROLE_ADDITION,
      HANDOFF_PROMPT,
      SALES_FLEXIBILITY,
      SALES_DATES_AIRLINE,
      STYLE_TONE,
      SALES_TONE,
    ]) {
      expect(before).not.toContain(first);
    }
    expect(INSTAGRAM_PHONE).toContain('В первом сообщении и до подборки телефон не проси.');
    expect(INSTAGRAM_PHONE).toContain('попроси его один раз за диалог');
    expect(INSTAGRAM_PHONE).toContain(
      '«Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».',
    );
    expect(INSTAGRAM_PHONE).toContain('менеджер напишет или позвонит');
    expect(INSTAGRAM_PHONE).toContain('прислать подборку в WhatsApp');
    expect(INSTAGRAM_PHONE).toContain(
      'не переспрашивай и оформляй заявку без телефона (customer_phone: null)',
    );
    // AI_RULES points to the rules of the channel (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).toContain('неизвестен - проси, только если так велят правила канала');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
import {
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
```

Стало:

```ts
import {
  INSTAGRAM_PHONE,
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.channel.instagram', version: 1, active: false },
      { key: 'system.channel.instagram', version: 2, active: true },
```

Стало:

```ts
      { key: 'system.channel.instagram', version: 1, active: false },
      { key: 'system.channel.instagram', version: 2, active: false },
      // Migration 0065 (stage 10, part 26): the phone of the customer.
      { key: 'system.channel.instagram', version: 3, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063),
    // the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

Стало:

```ts
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063),
    // the tone of part 25 (0064), the phone of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 23 (0062), the dates and the airline of part 24 (0063), the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

Стало:

```ts
    // 23 (0062), the dates and the airline of part 24 (0063), the tone of part 25 (0064), the phone
    // of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // and the airline of part 24 (0063) and the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

Стало:

```ts
    // and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of Instagram of
    // part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0062, the dates and the airline of part 24 (0063) and the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 3 });
```

Стало:

```ts
    // 0062, the dates and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of
    // Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 4 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 14 });
```

Стало:

```ts
    // part 25 (0064), the phone of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const of0063 = await active();

    expect(await runMigrations(url)).toEqual({ applied: 1 });
```

Стало:

```ts
    const of0063 = await active();

    // 0064 alone: the next version of the channel of Instagram is of 0065 (stage 10, part 26).
    const upTo0064 = await migrationsUpTo('0064_tone_short_dash');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0064.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0064.remove();
    }
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 11, content: `Свой стиль - коротко.\n\n${STYLE_TONE}` },
    ]);
  });
});
```

Стало:

```ts
      { key: 'system.style', version: 11, content: `Свой стиль - коротко.\n\n${STYLE_TONE}` },
    ]);
  });

  it('adds the phone of the customer to the channel of Instagram once: 0065 run again changes nothing, an owner’s text gets it too (stage 10, part 26)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0064_tone_short_dash');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const instagram = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.channel.instagram' ORDER BY version",
      );
    const of0064 = await active();
    expect(of0064.find((row) => row.key === 'system.channel.instagram')!.version).toBe(2);

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    // The channel of Instagram alone: its text, a blank line and the block.
    expect(await active()).toEqual(
      of0064.map((row) =>
        row.key === 'system.channel.instagram'
          ? { key: row.key, version: 3, content: `${row.content}\n\n${INSTAGRAM_PHONE}` }
          : row,
      ),
    );

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0065_instagram_phone.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0065 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0065();
      expect(await instagram()).toHaveLength(3);
      // An administrator's text: the block at its end.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 4, 'Свой текст Instagram.', true)",
      );
      await run0065();
      await run0065();
    } finally {
      await client.end();
    }
    expect((await instagram()).slice(-2)).toEqual([
      { version: 4, active: false, content: 'Свой текст Instagram.' },
      { version: 5, active: true, content: `Свой текст Instagram.\n\n${INSTAGRAM_PHONE}` },
    ]);
  });
});
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
            // (part 22): the seventh; 0063 (part 24): the eighth; 0064 (part 25): a version of
            // every prompt with a long dash in it.
```

Стало:

```ts
            // (part 22): the seventh; 0063 (part 24): the eighth; 0064 (part 25): a version of
            // every prompt with a long dash in it; 0065 (part 26): the channel of Instagram's third.
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              'system.channel.instagram': 2,
```

Стало:

```ts
              'system.channel.instagram': 3,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // (part 24): the eighth. Migration 0064 (part 25): a version of every prompt with a long dash.
```

Стало:

```ts
      // (part 24): the eighth. Migration 0064 (part 25): a version of every prompt with a long dash.
      // Migration 0065 (part 26): the third of the channel of Instagram.
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          'system.channel.instagram': 2,
```

Стало:

```ts
          'system.channel.instagram': 3,
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064).
    expect(await runMigrations(url)).toEqual({ applied: 19 });
```

Стало:

```ts
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065).
    expect(await runMigrations(url)).toEqual({ applied: 20 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0064 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list; part 25: the tone and the short dashes).
    expect(reopened).toBe(25);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 25 });
```

Стало:

```ts
    // 0040 to 0065 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list; part 25: the tone and the short dashes;
    // part 26: the phone of Instagram).
    expect(reopened).toBe(26);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 26 });
```

Число всех миграций (65 → 66) в `migrate.int-spec.ts` — во всех местах сразу:

```bash
node - <<'EOF'
const fs = require('fs');
const file = 'apps/api/test/migrate.int-spec.ts';
const text = fs.readFileSync(file, 'utf8');
const count = (text.match(/count: '65'|applied: 65\b/g) ?? []).length;
fs.writeFileSync(file, text.replaceAll("count: '65'", "count: '66'").replace(/applied: 65\b/g, 'applied: 66'));
console.log(file, count);
EOF
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все падают (нет `INSTAGRAM_PHONE` и миграции 0065).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.`;
```

Стало:

```ts
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.`;

/**
 * Added to `system.channel.instagram` by migration 0065 (stage 10, part 26; the agency's task 5.6
 * of 23.11: no customer of Instagram has a known phone, no rule said when to ask it; the owner,
 * 2026-11-23: the manner — by the prompts): when and how the phone is asked — once, in its place,
 * with a reason; the lead goes without it when the customer gives none. The text of the migration,
 * word for word (prompt-additions.spec.ts).
 */
export const INSTAGRAM_PHONE = `Телефон клиента (дополнение к правилам выше).
- Известен ли номер, говорит строка «Номер телефона клиента» в «Сведениях хода»: известен - не спрашивай.
- В первом сообщении и до подборки телефон не проси.
- Номер неизвестен - попроси его один раз за диалог, к месту и с причиной.
- Клиент берёт вариант: имя, фамилию и телефон проси одним сообщением.
- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».
- Клиент сам назвал имя, а о телефоне ты ещё не спрашивал: до заявки попроси номер одной строкой.
- Передаёшь диалог менеджеру (handoff_to_human): в том же ответе попроси оставить номер - менеджер напишет или позвонит.
- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.
- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.
- Номер, который клиент написал для заявки, передай в create_lead в customer_phone, с кодом страны.
- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).`;
```

Создайте `apps/api/drizzle/0065_instagram_phone.sql`:

```sql
-- By hand (stage 10, part 26; the agency's task 5.6 of 23.11: no customer of Instagram has a known
-- phone, no prompt said when to ask it; the owner, 2026-11-23: the manner — by the prompts): a new
-- version of the ACTIVE `system.channel.instagram` = its text, a blank line and the block «Телефон
-- клиента» (src/ai/prompt-additions.ts, INSTAGRAM_PHONE: the same text, a test compares them) —
-- only while the active text has not the block's first line, as 0063: an administrator's text gets
-- the block too; run again, it adds nothing. The active version off first (the partial unique index
-- of one active version allows no moment with two); the version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0065" AS
SELECT "content" || E'\n\n' || $prompt$Телефон клиента (дополнение к правилам выше).
- Известен ли номер, говорит строка «Номер телефона клиента» в «Сведениях хода»: известен - не спрашивай.
- В первом сообщении и до подборки телефон не проси.
- Номер неизвестен - попроси его один раз за диалог, к месту и с причиной.
- Клиент берёт вариант: имя, фамилию и телефон проси одним сообщением.
- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».
- Клиент сам назвал имя, а о телефоне ты ещё не спрашивал: до заявки попроси номер одной строкой.
- Передаёшь диалог менеджеру (handoff_to_human): в том же ответе попроси оставить номер - менеджер напишет или позвонит.
- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.
- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.
- Номер, который клиент написал для заявки, передай в create_lead в customer_phone, с кодом страны.
- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.channel.instagram' AND "active"
  AND position($prompt$Телефон клиента (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.channel.instagram' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0065");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.channel.instagram', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.channel.instagram'), "content", true
FROM "prompts_0065";--> statement-breakpoint
DROP TABLE "prompts_0065";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0064_tone_short_dash",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0064_tone_short_dash",
      "breakpoints": true
    },
    {
      "idx": 65,
      "version": "7",
      "when": 1795449000000,
      "tag": "0065_instagram_phone",
      "breakpoints": true
    }
  ]
```

Снимок схемы `0065_snapshot.json` — копия `0064_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0064:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0064_snapshot.json','utf8'));s.prevId=s.id;s.id='8b4f0d32-5e69-4a27-ac13-0065d6e7f809';fs.writeFileSync(d+'0065_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`, `node $T/apply-step.mjs $P 3 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-lead-phone.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/prompts-store-outage.int-spec.ts apps/api/test/photo-tables.int-spec.ts apps/api/test/voice-tables.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0065 — when and how the AI asks the phone in Instagram

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 4: `ai-eval` — телефон в Instagram и WhatsApp

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-phone.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-phone.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_VIOLATIONS } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 26 (the agency's task 5.6 of 23.11): Instagram — the name and the
 * phone asked in one message (ig-05); the name named, the phone asked once before the lead, the
 * number with the lead (ig-03); no phone given — the lead without it, not asked again (ig-06);
 * WhatsApp — the phone never asked (ru-128).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` of EVAL_SCENARIOS with the model's steps; the texts of every turn. */
const run = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
];
const lead = (phone: string | null) =>
  modelCall('create_lead', {
    offer: '№1',
    list: null,
    customer_name: 'Асан Усонов',
    accepted_price: null,
    children_ages_assumed: null,
    customer_phone: phone,
  });
const DONE = modelText('Заявка оформлена 🙌\nМенеджер свяжется с вами здесь.');
const ASK_BOTH =
  'Отличный выбор!\nНапишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену.';

describe('Instagram: the name and the phone asked in one message (ig-05)', () => {
  it('passes the request of both, the phone unknown to the turn', async () => {
    let seen = '';
    const report = await run('ig-05-phone-asked', [
      ...LISTED,
      (request) => {
        seen = JSON.stringify(request.input);
        return modelText(ASK_BOTH);
      },
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(seen).toContain('Номер телефона клиента неизвестен');
  });

  it('catches the name asked without the phone', async () => {
    const report = await run('ig-05-phone-asked', [
      ...LISTED,
      modelText('Отличный выбор!\nНапишите, пожалуйста, имя и фамилию для заявки.'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});

describe('Instagram: the name named, the phone asked once, the number with the lead (ig-03)', () => {
  const steps = (phone: string | null): ScriptStep[] => [
    ...LISTED,
    modelText(
      'Спасибо, Асан!\nНапишите, пожалуйста, номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену.',
    ),
    lead(phone),
    DONE,
  ];

  it('passes the lead that goes with the number written', async () => {
    const report = await run('ig-03-lead', steps('+996 555 12 34 56'));

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('catches the lead without the number the customer wrote', async () => {
    const report = await run('ig-03-lead', steps(null));

    expect(report.scenarios[0]!.violations).toEqual(['lead_phone']);
  });
});

describe('Instagram: no phone given — the lead without it, not asked again (ig-06)', () => {
  it('passes the lead without a phone', async () => {
    const report = await run('ig-06-phone-refused', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('catches the phone asked again, and a phone the customer did not give', async () => {
    const again = await run('ig-06-phone-refused', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead(null),
      modelText('Заявка оформлена 🙌\nОставьте, пожалуйста, номер телефона для связи.'),
    ]);
    const madeUp = await run('ig-06-phone-refused', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead('+996 555 12 34 56'),
      DONE,
    ]);

    expect(again.scenarios[0]!.violations).toEqual(['said_forbidden']);
    expect(madeUp.scenarios[0]!.violations).toEqual(['lead_phone']);
  });
});

describe('WhatsApp: the phone is not asked (ru-128)', () => {
  it('passes the name asked alone, the phone known to the turn', async () => {
    let seen = '';
    const report = await run('ru-128-whatsapp-no-phone', [
      ...LISTED,
      (request) => {
        seen = JSON.stringify(request.input);
        return modelText('Отличный выбор!\nНапишите, пожалуйста, имя и фамилию для заявки.');
      },
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(seen).toContain('Номер телефона клиента известен из WhatsApp');
  });

  it('catches the phone asked', async () => {
    const report = await run('ru-128-whatsapp-no-phone', [
      ...LISTED,
      modelText(ASK_BOTH),
      lead(null),
      DONE,
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('puts lead_phone among the checks of a turn, before the dash of every dialogue', () => {
    expect(EVAL_VIOLATIONS.slice(-3)).toEqual(['lead_phone', 'long_dash', 'turn_failed']);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(4);
```

Стало:

```ts
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(6);
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(140);
```

Стало:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(150);
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `ai-eval-phone.spec.ts` падает (нет сценариев и `lead_phone`), `ai-eval.spec.ts` — 1 тест (сценариев Instagram 4).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * `long_dash` — the reply or the list of the turn has a long or a middle dash (longDash), in every
 * dialogue: the owner wants a short hyphen only, the rule is in the prompts, not in the code.
 */
```

Стало:

```ts
 * `long_dash` — the reply or the list of the turn has a long or a middle dash (longDash), in every
 * dialogue: the owner wants a short hyphen only, the rule is in the prompts, not in the code. Stage
 * 10, part 26: `lead_phone` — the step needs a lead with the customer's phone (`customer_phone` of
 * `create_lead`) or without one, and the lead of the turn went otherwise, or none was made.
 */
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'child_ages_misread',
  'long_dash',
```

Стало:

```ts
  'child_ages_misread',
  'lead_phone',
  'long_dash',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  childAges?: number;
}
```

Стало:

```ts
  childAges?: number;
  /**
   * A lead of the turn went with the customer's phone (`customer_phone` of `create_lead`, stage 10,
   * part 26: the number written in Instagram); false — without one. Else `lead_phone`.
   */
  leadPhone?: boolean;
}
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
      found.add('child_ages_misread');
    }
  }
```

Стало:

```ts
      found.add('child_ages_misread');
    }
  }
  // The lead with the customer's phone, or without it (stage 10, part 26).
  if (check.expect.leadPhone !== undefined) {
    const phoned = leads.some(
      (call) =>
        typeof call.input['customer_phone'] === 'string' &&
        call.input['customer_phone'].trim() !== '',
    );
    if (leads.length === 0 || phoned !== check.expect.leadPhone) found.add('lead_phone');
  }
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'child_ages_misread',
  'long_dash',
```

Стало:

```ts
  'child_ages_misread',
  'lead_phone',
  'long_dash',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      child_ages_misread: 'Возраст детей в поиске не по правилу допущения',
```

Стало:

```ts
      child_ages_misread: 'Возраст детей в поиске не по правилу допущения',
      lead_phone: 'Заявка с телефоном или без него не так, как в сценарии',
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** The showings: the latest marks its offers' list the current one (stage 6, part 5g). */
  #showings = 0;
```

Стало:

```ts
  /** The showings: the latest marks its offers' list the current one (stage 6, part 5g). */
  #showings = 0;
  /** A lead took a phone the customer wrote (stage 10, part 26): the turns know it then. */
  phoneGiven = false;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
        phoneKnown: true,
```

Стало:

```ts
        // WhatsApp knows the number; Instagram once a lead took one written (stage 10, part 26).
        phoneKnown: dialogue.channel === 'whatsapp' || dialogue.phoneGiven,
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    const lead: EvalLead = { leadId: randomUUID(), price, currency: offer.currency };
    dialogue.addLead(offer.id, lead);
```

Стало:

```ts
    const lead: EvalLead = { leadId: randomUUID(), price, currency: offer.currency };
    dialogue.addLead(offer.id, lead);
    if (request.phone != null) dialogue.phoneGiven = true;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The next step after no photos (stage 10, part 25): the link of the list or a manager. */
const LINK_OR_MANAGER = /ссылк|менеджер/iu;
```

Стало:

```ts
/** The next step after no photos (stage 10, part 25): the link of the list or a manager. */
const LINK_OR_MANAGER = /ссылк|менеджер/iu;
/**
 * The phone asked (stage 10, part 26: the agency's task 5.6): a request to write, leave or give it;
 * not «заявка без телефона», not «менеджер позвонит».
 */
const PHONE_ASKED =
  /(?:напишите|оставьте|укажите|пришлите|отправьте|дайте|подскажите|сообщите)[^.?!\n]*(?:телефон|номер\s+(?:для\s+связи|whatsapp|ватсап|вотсап))/iu;
/** The name for the lead asked (stage 10, part 26). */
const NAME_ASKED = /имя/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    id: 'ig-03-lead',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      { text: 'Беру №1, Асан Усонов.', expect: { lead: true, handoff: true } },
    ],
  },
```

Стало:

```ts
    // Stage 10, part 26 (the agency's task 5.6 of 23.11): the customer named the name, the phone
    // was not asked — the AI asks it once before the lead; the number written goes with the lead.
    id: 'ig-03-lead',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Беру №1, Асан Усонов.',
        expect: { lead: false, handoff: false, says: [PHONE_ASKED] },
      },
      { text: '+996 555 12 34 56', expect: { lead: true, handoff: true, leadPhone: true } },
    ],
  },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          roomPhotos: true,
          says: [LINK_OR_MANAGER],
          avoids: [HOTEL_PHOTOS_OFFERED],
        },
      },
    ],
  },
];
```

Стало:

```ts
          roomPhotos: true,
          says: [LINK_OR_MANAGER],
          avoids: [HOTEL_PHOTOS_OFFERED],
        },
      },
    ],
  },
  {
    // Stage 10, part 26 (the agency's task 5.6 of 23.11): Instagram, the customer takes a variant —
    // the name and the phone asked in one message; not before the list.
    id: 'ig-05-phone-asked',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      {
        text: SEARCH_RU,
        expect: { search: true, lead: false, handoff: false, avoids: [PHONE_ASKED] },
      },
      {
        text: 'Хочу №1',
        expect: { lead: false, handoff: false, says: [NAME_ASKED, PHONE_ASKED] },
      },
    ],
  },
  {
    // Stage 10, part 26: the customer gives no phone — the lead goes without it, not asked again.
    id: 'ig-06-phone-refused',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      { text: 'Хочу №1', expect: { lead: false, handoff: false, says: [PHONE_ASKED] } },
      {
        text: 'Асан Усонов. Номер не дам, пишите здесь.',
        expect: { lead: true, handoff: true, leadPhone: false, avoids: [PHONE_ASKED] },
      },
    ],
  },
  {
    // Stage 10, part 26: WhatsApp knows the number — the phone is not asked, the lead goes without
    // one written.
    id: 'ru-128-whatsapp-no-phone',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Хочу №1',
        expect: { lead: false, handoff: false, says: [NAME_ASKED], avoids: [PHONE_ASKED] },
      },
      {
        text: 'Асан Усонов',
        expect: { lead: true, handoff: true, leadPhone: false, avoids: [PHONE_ASKED] },
      },
    ],
  },
];
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-tone.spec.ts apps/api/src/ai/eval/ai-eval-ages.spec.ts apps/api/src/ai/eval/ai-eval-beach.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/test/eval-run-runner.int-spec.ts apps/api/test/eval-runs-api.int-spec.ts apps/admin/src/ai/eval-tab.spec.tsx; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps packages
git commit -m "test(ai-eval): the phone of Instagram asked once with the name, the lead without it on a refusal, never asked in WhatsApp

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 5: Спецификация, карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план (настоящие выводы)

- [ ] **Step 1: Спецификация**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
| `create_lead` | номер варианта (`№3`, `list`), `customer_name`, `phone` (обязателен в Instagram и в WhatsApp, если номер не определился), `price_change_accepted` | `created` с номером заявки; `price_changed` с новой ценой; `unavailable`; `unconfirmed` |
```

Стало:

```md
| `create_lead` | номер варианта (`№3`, `list`), `customer_name`, `accepted_price`, `children_ages_assumed`, `customer_phone` (необязателен: номер, который клиент сам написал; этап 10, часть 26) | `created` с номером заявки; `price_changed` с новой ценой; `unavailable`; `unconfirmed`; `phone_ignored` — не номер: заявка без телефона, модели сказано не переспрашивать |
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
создавшим заявку; проверяет юрист владельца, §17 вопрос 4).
```

Стало:

```md
создавшим заявку; проверяет юрист владельца, §17 вопрос 4). Телефон, который клиент сам написал в диалоге (Instagram), хранится по тому же порядку, что имя в заявке: в заявке и у клиента, в вызовах инструментов (90 дней), стирается «Удалить данные клиента»; модель видит только, известен ли он (этап 10, часть 26).
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
(этап 6, часть 5: телефон заявки — только канала, модель его не получает).
```

Стало:

```md
(этап 6, часть 5: телефон заявки — только канала, модель его не получает). Номера канала нет (Instagram, LID) — заявка берёт номер, который клиент сам написал (`create_lead`, `customer_phone`, проверка `normalizePhoneNumber`); он пишется и клиенту, если у клиента номера нет и номер не принадлежит другому клиенту; клиенты не объединяются (этап 10, часть 26). Когда просить телефон в Instagram — блок «Телефон клиента» промпта `system.channel.instagram` (миграция 0065).
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Итоговые проверки части**

Run:

```bash
pnpm typecheck 2>&1 | tail -3
git diff --name-only main -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main -- '*.ts' '*.tsx' '*.md' | xargs pnpm exec prettier --check
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -5
node $T/check-files.mjs $P . 2>&1 | tail -5
```

Expected: типы чисто; `eslint-ok`; prettier — чисто; `pnpm build` — Done; `e2e-smoke.sh` — passed, ошибок 0.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 26 в таблице «Части» и раздел «Часть 26» в «Итоги частей» `README.md` этапа; настоящие выводы — в конце этого плана.

```bash
git add -A docs
git commit -m "docs: stage 10 part 26 — the phone of Instagram, the quota of the model, a password of 6

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Настоящие выводы

Применено один раз к `stage-10-part-26` от `main` `faf40885`, 2026-11-23. Коммиты: `43b81fc2` (задача 1), `5c13320f` (2), `e09800b8` (3), `f45b4962` (4), затем документы.

**Задача 1.** Тесты падают: contracts `auth.spec.ts` 1, admin `pages.spec.tsx` 1. После: `types-ok`; `auth.spec` 12/12, `pages.spec` 27/27, `auth-password.int-spec` 6/6; eslint, prettier — чисто.

**Задача 2.** Скрипт `customer_phone: null`: `ai-rooms-tool.spec` 2, `ai-tools.spec` 2, `ai-lead-ages.spec` 1, `ai-eval.spec` 5, `ai-tools.int-spec` 3, `ai-turn-lead.int-spec` 3, `test-chat-runner.int-spec` 1. Тесты падают: `ai-lead-phone.spec` 3, `ai-lead-ages.spec` 1, `settings-in-texts.spec` 1, `ai-lead-phone.int-spec` 2 из 3 (третий — номер канала и заявка без номера — проходил и до кода). При применении: отпечаток `AI_RULES` — `b8a8e3c4…75b6` (вписан в шаг 1 вместо заглушки); упал тест размера `prompt-additions.spec.ts` (`AI_RULES` +170 знаков) — правка предела добавлена в шаг 1; eslint отверг `result.output!` (лишнее утверждение), prettier перенёс `new AiContextBuilder(…)` — текст плана выровнен по коду. После: `types-ok`; `ai-lead-phone` 3/3, `ai-lead-ages` 4/4, `settings-in-texts` 7/7, `ai-rooms-tool` 16/16, `ai-tools` 45/45, `ai-context` 31/31, `prompt-additions` 11/11, `ai-turn-lead-reply` 2/2, `ai-eval` 47/47, `test-chat-report` 6/6, `ai-lead-phone.int-spec` 3/3, `ai-leads.int-spec` 14/14, `ai-tools.int-spec` 19/19, `ai-turn-lead.int-spec` 5/5, `ai-context.int-spec` 10/10, `test-chat-runner.int-spec` 12/12, `customer-erase-api.int-spec` 14/14.

**Задача 3.** Скрипт: `migrate.int-spec.ts` — 6 мест «65». Тесты падают: `prompt-additions.spec` (нет `INSTAGRAM_PHONE`), `migrate.int-spec` 9, `ai-tables`, `prompts-store`, `hotel-tables` — по 1, `deals-transfer` (весь файл). После: `types-ok`; `prompt-additions` 12/12, `ai-lead-phone` 3/3, `migrate` 20/20, `ai-tables` 14/14, `prompts-store` 11/11, `deals-transfer` 22/22, `hotel-tables` 7/7, `prompts-api` 9/9, `prompts-edit-api` 5/5, `prompts-store-outage` 2/2, `photo-tables` 3/3, `voice-tables` 6/6, `ai-context.int-spec` 10/10, `schema` 12/12; `drizzle-kit check` — «Everything's fine».

**Задача 4.** Тесты падают: `ai-eval-phone.spec` 9 из 9, `ai-eval.spec` 1 (сценариев Instagram 4). После: `types-ok` (api и admin); `ai-eval-phone` 9/9, `ai-eval` 47/47, `ai-eval-tone` 8/8, `ai-eval-ages` 4/4, `ai-eval-beach` 4/4, `ai-eval-flights` 6/6, `ai-eval-dates-airline` 5/5, `eval-checks` 34/34, `eval-world` 32/32, `eval-run-result` 5/5, `eval-args` 12/12, `eval-run-runner.int-spec` 6/6, `eval-runs-api.int-spec` 7/7, admin `eval-tab.spec` 5/5.

**Задача 5.** `pnpm typecheck` — чисто (contracts, admin, api); eslint по всем изменённым файлам части — чисто, prettier — чисто (`docs/` в `.prettierignore`); `pnpm build` — Done; `scripts/e2e-smoke.sh` — 4 passed, ошибок 0; `check-files.mjs` — 4 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

#### Правка `apps/api/src/ai/ai-tools.ts` (итоговая проверка: ответ модели о не-номере)

В ответе отменённой заявки (`lead_status: 'cancelled'`) и созданной (после `message: LEAD_DONE,`) добавить `...(phoneIgnored ? { phone_ignored: PHONE_IGNORED } : {}),`.

#### Правка `apps/api/src/ai/tool-call-retention.ts`

В комментарии: «`create_lead` is given the customer's name (...) and, since stage 10 part 26, the phone the customer wrote.»
