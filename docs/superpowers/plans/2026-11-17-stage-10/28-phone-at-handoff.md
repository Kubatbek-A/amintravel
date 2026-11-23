# Этап 10, часть 28 — телефон, оставленный при передаче менеджеру, — в карточку клиента

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет личные данные (телефон клиента): по PROCESS — одна итоговая проверка (opus); вид части решает координатор.

**Источник.** Решение владельца 2026-11-24 («да надо»): номер, который клиент Instagram оставил при передаче менеджеру без заявки (`handoff_to_human`), сохраняется в карточку клиента так же, как номер из `create_lead` в части 26. Часть 26 оставила это переносом: «номер, оставленный при передаче менеджеру, менеджер видит в диалоге; в карточку не сохраняется».

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-28` от `main` `45af1ee3` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| `handoff_to_human` | `reason`, `summary` | Последнее поле `customer_phone` (строка или null): номер, который клиент сам написал (для связи, для подборки в WhatsApp); в описании инструмента — «передай в customer_phone, а не в summary». Не номер — передача всё равно, в ответе `phone_ignored` (не переспрашивать) |
| Карточка клиента (`customers.phone`) | номер из `create_lead` (часть 26) | и номер из `handoff_to_human`: только в пустое поле, только если номер не принадлежит другому клиенту; номер канала (WhatsApp) и сохранённый раньше не заменяются |
| Заметка передачи (`noteText`, `asked`) | причина и «Кратко: …» | + строка «Телефон из диалога: +996… (номер есть у другого клиента, в карточку не записан)» или «(у клиента другой номер, в карточку не записан)», когда карточка номер не взяла |
| Общий код номера | `AiLeads.#phoneOf` — проверка «у другого клиента» и запись внутри | `customer-phone.ts`: `channelPhoneOf` (номер канала) и `keepWrittenPhone` (запись в пустое поле, если номер не чужой) — их вызывают и заявка, и новый `AiLeads.keepPhone` (передача); `writtenPhone` в `ai-tools.ts` — одна проверка формата для обоих инструментов |
| `phone_ignored` (текст модели) | «… и в заявку не записан …» | «… и не записан …» — один текст для заявки и передачи |
| `ai-eval` | — | `ig-07-handoff-phone`: Instagram, «пришлите подборку в WhatsApp, мой номер …» — передача с номером в `customer_phone`, не в `summary`; нарушение `handoff_phone` |

**Не меняется.** Промпты: блок «Телефон клиента» `system.channel.instagram` (миграция 0065) уже велит при передаче просить номер и передавать диалог, когда клиент написал номер для подборки; куда класть номер — факт описания поля инструмента, миграции нет. Заявки и цены; номер в журналах (их нет у записи номера) и в запросах к модели (модель видит только «известен / неизвестен»); объединение клиентов (только администратор); тестовый чат (номеров не хранит: у его инструментов нет `keepPhone`).

## Решения автора

1. **Где пишется номер.** В самом инструменте (`handoff_to_human` → `AiLeads.keepPhone`), одной короткой транзакцией, как запись клиента в заявке: строка клиента держится `FOR NO KEY UPDATE` (стирание держит её `FOR UPDATE` — номер стёртому клиенту не пишется: `erased`). Сбой базы — сбой нашего кода, как у `create_lead`: ход падает и повторяется, второй сбой подряд передаёт диалог менеджеру (`ai_failed`).
2. **Номер у другого клиента** — в карточку не пишется (как в части 26: объединяет только администратор, чужой номер у клиента затронул бы стирание событий WhatsApp этого номера), а показывается в заметке передачи: менеджер видит его рядом с причиной передачи. Так же — номер, отличный от того, что у клиента уже есть (номер канала WhatsApp или сохранённый раньше): карточка его не берёт, заметка показывает. Номер совпал с карточкой или записан — в заметке его нет (он в карточке).
3. **Номер канала главнее**, как в части 26: у клиента WhatsApp с номером написанный не пишется; сохранённый раньше `customers.phone` не перезаписывается (запись — только `where phone is null`).
4. **Номер в заметке** хранится в тексте системного сообщения диалога: «Удалить данные клиента» стирает тексты всех сообщений его диалогов (`customer-erasure.ts`), заметки тоже. В `tool_calls.input` номер — как у `create_lead` (90 дней, стирается тем же действием). В объект передачи (`AiHandoff`) номер попадает только для заметки; журналы и события панели получают только `reason`.
5. **Строка хода «известен».** Номер, записанный в карточку, ход знает (`customers.phone`). Номер, который карточка не взяла (чужой), ход не знает — диалог уже у менеджера; вернёт AI — бот может попросить номер ещё раз. Перенос: если владелец захочет, — помнить номер заметки передачи в строке хода.
6. **Тестовый чат и `ai-eval`.** У инструментов тестового чата `keepPhone` нет (поле порта необязательное, как у других портов `AiTools`) — номер не пишется никуда, передача та же. Мир `ai-eval` отвечает `kept` и считает номер известным следующим ходам.
7. **Без новой миграции промпта.** Правило «когда просить» уже есть (0065); «куда класть номер» — факт описания поля и инструмента. Добавление поля в конец `handoff_to_human` сбрасывает кэш промпта один раз.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`; админка затронута (подпись нарушения) — `bash scripts/e2e-smoke.sh`.
2. Живая модель, поставщик и сервер не используются.
3. Новые тексты кода для клиента и модели — без «—» и «–».
4. Номер телефона клиента не пишется в журналы (`logger`) и не отдаётся модели.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/28-phone-at-handoff.md`, рабочая папка — корень ветки.

---

### Task 1: Номер из `handoff_to_human` — в карточку, чужой — в заметку передачи

**Files:**
- Create: `apps/api/src/ai/customer-phone.ts`, `apps/api/src/ai/ai-handoff-phone.spec.ts`, `apps/api/test/ai-handoff-phone.int-spec.ts`
- Modify: `apps/api/src/ai/ai-leads.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/conversations/system-notes.ts`, `apps/api/src/ai/tool-call-retention.ts`; поле `customer_phone: null` во входах `handoff_to_human` тестов — `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-handoff-phone.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { noteText } from '../conversations/system-notes.js';
import { AiTools } from './ai-tools.js';
import type { WrittenPhoneOutcome } from './customer-phone.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
const SUMMARY = 'Просит подборку в WhatsApp';
const NOTE = `AI передал диалог менеджеру: другая причина.\nКратко: ${SUMMARY}`;

/** The tools whose store of numbers answers `kept`; the numbers it was asked to keep, kept. */
const toolsKeeping = (asked: string[], kept: WrittenPhoneOutcome = 'kept') =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    {
      create: unused,
      keepPhone: (_conversationId: string, phone: string) => {
        asked.push(phone);
        return Promise.resolve(kept);
      },
    },
    { active: () => Promise.resolve(new Map()) },
  );
const handoff = (phone: string | null) =>
  JSON.stringify({ reason: 'other', summary: SUMMARY, customer_phone: phone });

/**
 * The phone the customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
 * owner, 2026-11-24): to the card as with a lead (part 26), in the stored form; a number the card
 * did not take — to the note of the handoff; what is no number — the handoff goes all the same.
 */
describe('the phone the customer wrote, at a handoff without a lead (stage 10, part 28)', () => {
  it('is kept for the customer in the stored form; the note has no number then', async () => {
    const asked: string[] = [];

    const result = await toolsKeeping(asked).call(
      'handoff_to_human',
      handoff('+996 (555) 12-34-56'),
      context,
    );

    expect(asked).toEqual(['996555123456']);
    expect(result.error).toBeUndefined();
    expect(result.output['status']).toBe('handed_over');
    expect(result.output['phone_ignored']).toBeUndefined();
    expect(JSON.stringify(result.output)).not.toContain('996555123456');
    expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    expect(noteText(result.handoff!, null)).toBe(NOTE);
  });

  it('shows the manager a number the card did not take, in the note of the handoff', async () => {
    const call = (kept: WrittenPhoneOutcome) =>
      toolsKeeping([], kept).call('handoff_to_human', handoff('+996 555 123 456'), context);
    const shared = await call('shared');
    const other = await call('other');
    const erased = await call('erased');

    expect(shared.handoff).toEqual({
      reason: 'asked',
      topic: 'other',
      summary: SUMMARY,
      phone: { number: '996555123456', kept: 'shared' },
    });
    expect(noteText(shared.handoff!, null)).toBe(
      `${NOTE}\nТелефон из диалога: +996555123456 (номер есть у другого клиента, в карточку не записан)`,
    );
    expect(noteText(other.handoff!, null)).toBe(
      `${NOTE}\nТелефон из диалога: +996555123456 (у клиента другой номер, в карточку не записан)`,
    );
    expect(erased.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    for (const result of [shared, other, erased]) {
      expect(result.output['status']).toBe('handed_over');
      expect(JSON.stringify(result.output)).not.toContain('996555123456');
    }
  });

  it('hands over without what is no number, and tells the model so (phone_ignored)', async () => {
    const asked: string[] = [];

    for (const typed of ['0555 123 456', 'не дам', '12345']) {
      const result = await toolsKeeping(asked).call('handoff_to_human', handoff(typed), context);

      expect([typed, result.error]).toEqual([typed, undefined]);
      expect(result.output['status']).toBe('handed_over');
      expect(result.output['phone_ignored']).toContain('не переспрашивай');
      expect(JSON.stringify(result.output)).not.toContain(typed);
      expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    }
    for (const none of [null, '  ']) {
      const result = await toolsKeeping(asked).call('handoff_to_human', handoff(none), context);

      expect(result.output['phone_ignored']).toBeUndefined();
      expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    }
    expect(asked).toEqual([]);
  });

  it('keeps no number without a store of numbers (the test chat), the handoff the same', async () => {
    const tools = new AiTools(
      { search: unused },
      { options: unused },
      { number: unused, find: unused, current: unused },
      settings,
      { create: unused },
      { active: () => Promise.resolve(new Map()) },
    );

    const result = await tools.call('handoff_to_human', handoff('+996 555 123 456'), context);

    expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
  });

  it('is the last field of handoff_to_human; the tool says the number goes there, not in the summary', () => {
    const definition = toolsKeeping([]).definitions.find((one) => one.name === 'handoff_to_human')!;
    const parameters = definition.parameters as {
      properties: Record<string, { description?: string }>;
    };

    expect(Object.keys(parameters.properties)).toEqual(['reason', 'summary', 'customer_phone']);
    expect(parameters.properties['customer_phone']!.description).toContain('с кодом страны');
    expect(definition.description).toContain('передай в customer_phone, а не в summary');
  });
});
```

Создайте `apps/api/test/ai-handoff-phone.int-spec.ts`:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads } from '../src/ai/ai-leads.js';
import { AiTools } from '../src/ai/ai-tools.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { noteText } from '../src/conversations/system-notes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { customerIdentities, customers, messages } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNKNOWN = 'Номер телефона клиента неизвестен.';
const KNOWN = 'Номер телефона клиента известен, спрашивать его не нужно.';
const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/**
 * The phone a customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
 * owner, 2026-11-24): the card keeps it as it keeps the number of a lead (part 26) — only an empty
 * one, never another customer's number (never merged) —, and the next turn of the AI knows it; the
 * number of the channel goes first; a number the card did not take is in the note of the handoff.
 */
describe('the phone the customer wrote at a handoff without a lead (stage 10, part 28)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let builder: AiContextBuilder;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: () => Promise.reject(new Error('no recheck at a handoff')) },
      { info: (fields, message) => lines.push({ fields, message }) },
    );
  /** A conversation of `channel` with a message of its customer; `phone` — the customer's number. */
  const conversationOf = async (channel: 'whatsapp' | 'instagram', phone?: string) => {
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
      text: 'Пришлите подборку в WhatsApp',
      status: 'received',
      externalId: `test-ai-handoff-phone-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    return conversation;
  };
  const phoneOf = async (customerId: string) =>
    (
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.phone;
  const turn = async (conversationId: string) =>
    JSON.stringify(await builder.build(conversationId, { historyMessages: 40 }));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-handoff-phone-${runId}-`);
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

  it('keeps the number for the customer of Instagram who has none, and the next turn knows it', async () => {
    const number = numberOf();
    const conversation = await conversationOf('instagram');
    expect(await turn(conversation.id)).toContain(UNKNOWN);

    expect(await aiLeads().keepPhone(conversation.id, number)).toBe('kept');

    expect(await phoneOf(conversation.customerId)).toBe(number);
    const known = await turn(conversation.id);
    expect(known).toContain(KNOWN);
    expect(known).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(number);
  });

  it('never writes a number another customer has: the customers are not merged', async () => {
    const number = numberOf();
    const other = await fixtures.conversation({ phone: number });
    const conversation = await conversationOf('instagram');

    expect(await aiLeads().keepPhone(conversation.id, number)).toBe('shared');

    expect(await phoneOf(conversation.customerId)).toBeNull();
    expect(await phoneOf(other.customerId)).toBe(number);

    // A WhatsApp number of another customer, not in their record: the same.
    const whatsapp = numberOf();
    const owner = await fixtures.conversation();
    await db.insert(customerIdentities).values({
      customerId: owner.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: whatsapp,
    });
    const second = await conversationOf('instagram');

    expect(await aiLeads().keepPhone(second.id, whatsapp)).toBe('shared');
    expect(await phoneOf(second.customerId)).toBeNull();
  });

  it('never replaces the number the customer has; the number of the channel goes first', async () => {
    const before = numberOf();
    const instagram = await conversationOf('instagram', before);

    expect(await aiLeads().keepPhone(instagram.id, numberOf())).toBe('other');
    expect(await aiLeads().keepPhone(instagram.id, before)).toBe('kept');
    expect(await phoneOf(instagram.customerId)).toBe(before);

    const channel = numberOf();
    const whatsapp = await conversationOf('whatsapp');
    await db.insert(customerIdentities).values({
      customerId: whatsapp.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: channel,
    });

    expect(await aiLeads().keepPhone(whatsapp.id, numberOf())).toBe('other');
    expect(await aiLeads().keepPhone(whatsapp.id, channel)).toBe('kept');
    expect(await phoneOf(whatsapp.customerId)).toBeNull();
  });

  it('writes nothing for a customer whose data an administrator erased', async () => {
    const conversation = await conversationOf('instagram');
    await db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, conversation.customerId));

    expect(await aiLeads().keepPhone(conversation.id, numberOf())).toBe('erased');
    expect(await phoneOf(conversation.customerId)).toBeNull();
  });

  it('goes from handoff_to_human: a number the card did not take is in the note of the handoff', async () => {
    const number = numberOf();
    await fixtures.conversation({ phone: number });
    const conversation = await conversationOf('instagram');
    const tools = new AiTools(
      { search: unused },
      { options: unused },
      { number: unused, find: unused, current: unused },
      settings,
      aiLeads(),
      { active: () => Promise.resolve(new Map()) },
    );

    const result = await tools.call(
      'handoff_to_human',
      JSON.stringify({
        reason: 'other',
        summary: 'Просит подборку в WhatsApp',
        customer_phone: `+${number.slice(0, 3)} ${number.slice(3)}`,
      }),
      { conversationId: conversation.id },
    );

    expect(result.handoff).toEqual({
      reason: 'asked',
      topic: 'other',
      summary: 'Просит подборку в WhatsApp',
      phone: { number, kept: 'shared' },
    });
    expect(noteText(result.handoff!, null)).toContain(
      `Телефон из диалога: +${number} (номер есть у другого клиента, в карточку не записан)`,
    );
    expect(JSON.stringify(result.output)).not.toContain(number);
    expect(await phoneOf(conversation.customerId)).toBeNull();
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        modelCall('handoff_to_human', { reason: 'customer_asked', summary: 'Просит менеджера' }),
```

Стало:

```ts
        modelCall('handoff_to_human', {
          reason: 'customer_asked',
          summary: 'Просит менеджера',
          customer_phone: null,
        }),
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        modelCall('handoff_to_human', { reason: 'other', summary: 'Группа 6 человек' }),
```

Стало:

```ts
        modelCall('handoff_to_human', {
          reason: 'other',
          summary: 'Группа 6 человек',
          customer_phone: null,
        }),
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        modelCall('handoff_to_human', { reason: 'other', summary: 'Нужно 6 номеров' }),
```

Стало:

```ts
        modelCall('handoff_to_human', {
          reason: 'other',
          summary: 'Нужно 6 номеров',
          customer_phone: null,
        }),
```

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      JSON.stringify({ reason: 'complaint', summary: 'Недоволен ценами, просит человека' }),
```

Стало:

```ts
      JSON.stringify({
        reason: 'complaint',
        summary: 'Недоволен ценами, просит человека',
        customer_phone: null,
      }),
```

#### Правка `apps/api/test/ai-turn-lead.int-spec.ts`

Было:

```ts
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Просит менеджера',
      }),
```

Стало:

```ts
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Просит менеджера',
        customer_phone: null,
      }),
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Клиент просит менеджера',
      }),
```

Стало:

```ts
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Клиент просит менеджера',
        customer_phone: null,
      }),
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/ai-handoff-phone.spec.ts apps/api/test/ai-handoff-phone.int-spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/test/ai-tools.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `ai-handoff-phone.spec` и `ai-handoff-phone.int-spec` падают (нет поля и `keepPhone`); `ai-eval.spec` и `ai-tools.int-spec` проходят (схема лишнее поле отбрасывает, не отвергает).

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/customer-phone.ts`:

```ts
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { type Channel, customerIdentities, customers } from '../db/schema.js';

/**
 * What became of a number the customer wrote in the dialogue (stage 10, part 26: with a lead;
 * part 28: at a handoff to a manager without one): `kept` — the customer has it now (written to an
 * empty `customers.phone`, or the very number they had); `shared` — another customer has it (their
 * number, or a WhatsApp number of theirs): not written, the customers never merged (spec, section
 * 4: an administrator merges); `other` — the customer has another number (the channel's, or one
 * kept before): never replaced; `erased` — an administrator erased the customer's data: nothing
 * written.
 */
export type WrittenPhoneOutcome = 'kept' | 'shared' | 'other' | 'erased';

/** The customer's number in the channel of the conversation (WhatsApp); null — none (Instagram, a LID). */
export async function channelPhoneOf(
  tx: Tx,
  customerId: string,
  channel: Channel,
): Promise<string | null> {
  const [identity] = await tx
    .select({ phone: customerIdentities.externalId })
    .from(customerIdentities)
    .where(
      and(
        eq(customerIdentities.customerId, customerId),
        eq(customerIdentities.channel, channel),
        eq(customerIdentities.kind, 'phone'),
      ),
    )
    .orderBy(asc(customerIdentities.createdAt))
    .limit(1);
  return identity?.phone ?? null;
}

/**
 * Writes `written` (stored form, normalizePhoneNumber) to the customer, unless another customer has
 * it already (their number, or a WhatsApp number of theirs). Only an empty `customers.phone` is
 * written: a number the customer has is never replaced. The caller holds the customer's row
 * (`FOR NO KEY UPDATE`) and has found no number of theirs. The number goes to no log.
 */
export async function keepWrittenPhone(
  tx: Tx,
  customerId: string,
  written: string,
): Promise<'kept' | 'shared'> {
  const shared =
    (
      await tx
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.phone, written), ne(customers.id, customerId)))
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
            ne(customerIdentities.customerId, customerId),
          ),
        )
        .limit(1)
    ).length > 0;
  if (shared) return 'shared';
  await tx
    .update(customers)
    .set({ phone: written, updatedAt: sql`now()` })
    .where(and(eq(customers.id, customerId), isNull(customers.phone)));
  return 'kept';
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq } from 'drizzle-orm';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import {
  conversations,
  customerIdentities,
  customers,
```

Стало:

```ts
import {
  conversations,
  customers,
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { channelPhoneOf, keepWrittenPhone, type WrittenPhoneOutcome } from './customer-phone.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      const [identity] = await tx
        .select({ phone: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, conversation.customerId),
            eq(customerIdentities.channel, conversation.channel),
            eq(customerIdentities.kind, 'phone'),
          ),
        )
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1);
      const phone = await this.#phoneOf(tx, conversation, identity?.phone ?? null, request.phone);
```

Стало:

```ts
      const channelPhone = await channelPhoneOf(tx, conversation.customerId, conversation.channel);
      const phone = await this.#phoneOf(tx, conversation, channelPhone, request.phone);
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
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

Стало:

```ts
    const known = channel ?? conversation.phone;
    if (known !== null || written == null) return known;
    await keepWrittenPhone(tx, conversation.customerId, written);
    return written;
  }

  /**
   * The number the customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
   * owner, 2026-11-24), kept as the number of a lead is (#phoneOf): written to the customer who has
   * no number unless another customer has it; the number of the channel, or one kept before, is
   * never replaced. One short transaction holding the customer's row (the erasure holds it
   * `FOR UPDATE`: an erased customer gets no number). `phone` — the stored form. No log: the number
   * goes nowhere else.
   */
  async keepPhone(conversationId: string, phone: string): Promise<WrittenPhoneOutcome> {
    return withTransaction(this.pool, async (tx) => {
      const [conversation] = await tx
        .select({
          customerId: conversations.customerId,
          channel: conversations.channel,
          phone: customers.phone,
          erasedAt: customers.erasedAt,
        })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, conversationId))
        .for('no key update', { of: customers });
      if (conversation === undefined || conversation.erasedAt !== null) return 'erased';
      const known =
        (await channelPhoneOf(tx, conversation.customerId, conversation.channel)) ??
        conversation.phone;
      if (known !== null) return known === phone ? 'kept' : 'other';
      return keepWrittenPhone(tx, conversation.customerId, phone);
    });
  }
}
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
import { eq, sql } from 'drizzle-orm';
```

Стало:

```ts
import { formatPhoneNumber } from '@amin/contracts';
import { eq, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
export type AiHandoff =
  | { reason: 'lead'; leadId: string; again?: boolean }
  | { reason: 'asked'; topic: HandoffTopic; summary: string }
  | { reason: 'ai_failed' };
```

Стало:

```ts
export type AiHandoff =
  | { reason: 'lead'; leadId: string; again?: boolean }
  | { reason: 'asked'; topic: HandoffTopic; summary: string; phone?: HandoffPhone }
  | { reason: 'ai_failed' };

/**
 * A number the customer wrote at a handoff that their card did not take (stage 10, part 28): the
 * note of the handoff shows it to the manager. `shared` — another customer has it; `other` — the
 * customer has another number. Only the note reads it: the logs and the events of the panel get
 * the reason of a handoff alone.
 */
export interface HandoffPhone {
  /** The stored form (normalizePhoneNumber). */
  number: string;
  kept: 'shared' | 'other';
}
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
  suppliers_failed: 'поставщики не отвечают',
  other: 'другая причина',
};
```

Стало:

```ts
  suppliers_failed: 'поставщики не отвечают',
  other: 'другая причина',
};

/** Why the card did not take the number of the note (stage 10, part 28). */
const PHONE_NOT_KEPT: Record<HandoffPhone['kept'], string> = {
  shared: 'номер есть у другого клиента, в карточку не записан',
  other: 'у клиента другой номер, в карточку не записан',
};
```

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
      const summary = change.summary.trim();
      return `AI передал диалог менеджеру: ${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}`;
```

Стало:

```ts
      const summary = change.summary.trim();
      // A number the card did not take (stage 10, part 28): the manager sees it here.
      const phone =
        change.phone === undefined
          ? ''
          : `\nТелефон из диалога: ${formatPhoneNumber(change.phone.number)} (${PHONE_NOT_KEPT[change.phone.kept]})`;
      return `AI передал диалог менеджеру: ${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}${phone}`;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  summary: z
    .string()
    .max(HANDOFF_SUMMARY_MAX)
    .describe('Кратко для менеджера: что хочет клиент и что уже выяснено'),
});
```

Стало:

```ts
  summary: z
    .string()
    .max(HANDOFF_SUMMARY_MAX)
    .describe('Кратко для менеджера: что хочет клиент и что уже выяснено'),
  // Stage 10, part 28: last, the cache of the prompt resets once.
  customer_phone: z
    .string()
    .max(40)
    .nullable()
    .describe(
      'Номер телефона, который клиент сам написал в диалоге для связи с менеджером или для подборки в WhatsApp, с кодом страны, например +996 555 123 456 (местный 0555 123 456 пиши как +996 555 123 456); null - номера нет',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * What the model is told of a number that is no phone (stage 10, part 26, final review): the lead
 * is made without it — never lost for a typo; the manager sees the number in the dialogue. The
 * number itself is not given back.
 */
const PHONE_IGNORED =
  'Номер телефона не похож на настоящий и в заявку не записан: менеджер увидит его в диалоге. Клиента о номере не переспрашивай.';
```

Стало:

```ts
/**
 * What the model is told of a number that is no phone (stage 10, part 26, final review): the lead
 * is made without it — never lost for a typo; the manager sees the number in the dialogue. The
 * number itself is not given back. Part 28: the same of a handoff, which goes all the same.
 */
const PHONE_IGNORED =
  'Номер телефона не похож на настоящий и не записан: менеджер увидит его в диалоге. Клиента о номере не переспрашивай.';

/**
 * The number the customer wrote, as the model passed it (stage 10, part 26: create_lead; part 28:
 * handoff_to_human), in the form the platform keeps (normalizePhoneNumber): `phone` — null when
 * none was passed or it is no number; `ignored` — something was passed, and it is no number.
 */
function writtenPhone(typed: string | null): { phone: string | null; ignored: boolean } {
  const trimmed = typed?.trim() || null;
  const normalized = trimmed === null ? null : normalizePhoneNumber(trimmed);
  return { phone: normalized ?? null, ignored: normalized === undefined };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const typed = input.customer_phone?.trim() || null;
        const normalized = typed === null ? null : normalizePhoneNumber(typed);
        const phone = normalized ?? null;
        const phoneIgnored = normalized === undefined;
```

Стало:

```ts
        const { phone, ignored: phoneIgnored } = writtenPhone(input.customer_phone);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    @Inject(AiLeads) private readonly leads: Pick<AiLeads, 'create'>,
```

Стало:

```ts
    // A number written at a handoff (stage 10, part 28); none — the test chat: nothing is kept.
    @Inject(AiLeads)
    private readonly leads: Pick<AiLeads, 'create'> & Partial<Pick<AiLeads, 'keepPhone'>>,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'Передаёт диалог менеджеру: после твоего ответа клиенту отвечает человек. Вызывай, когда клиент просит менеджера, недоволен, или ты не можешь помочь.',
      schema: HandoffInput,
      run: (input) =>
        Promise.resolve<ToolOutcome>({
          output: {
            status: 'handed_over',
            message:
              'Диалог перейдёт к менеджеру после твоего ответа. Коротко скажи клиенту, что менеджер скоро ответит здесь; новых вопросов не задавай.',
          },
          handoff: { reason: 'asked', topic: input.reason, summary: input.summary },
        }),
```

Стало:

```ts
        'Передаёт диалог менеджеру: после твоего ответа клиенту отвечает человек. Вызывай, когда клиент просит менеджера, недоволен, или ты не можешь помочь. Номер телефона, который клиент написал сам, передай в customer_phone, а не в summary.',
      schema: HandoffInput,
      run: async (input, context): Promise<ToolOutcome> => {
        // The number the customer wrote (stage 10, part 28; the owner, 2026-11-24): to the card as
        // with a lead; one the card did not take — to the note of the handoff, for the manager. No
        // number — the handoff goes all the same (phone_ignored).
        const { phone, ignored } = writtenPhone(input.customer_phone);
        const kept =
          phone === null || this.leads.keepPhone === undefined
            ? undefined
            : await this.leads.keepPhone(context.conversationId, phone);
        return {
          output: {
            status: 'handed_over',
            message:
              'Диалог перейдёт к менеджеру после твоего ответа. Коротко скажи клиенту, что менеджер скоро ответит здесь; новых вопросов не задавай.',
            ...(ignored ? { phone_ignored: PHONE_IGNORED } : {}),
          },
          handoff: {
            reason: 'asked',
            topic: input.reason,
            summary: input.summary,
            ...(phone !== null && (kept === 'shared' || kept === 'other')
              ? { phone: { number: phone, kept } }
              : {}),
          },
        };
      },
```

#### Правка `apps/api/src/ai/tool-call-retention.ts`

Было:

```ts
 * customer's name (the owner's decision, stage 4 plan, question 6) and, since stage 10 part 26, the
 * phone the customer wrote. The runs themselves (`ai_runs`:
```

Стало:

```ts
 * customer's name (the owner's decision, stage 4 plan, question 6) and, since stage 10 part 26, the
 * phone the customer wrote; `handoff_to_human` too, since part 28. The runs themselves (`ai_runs`:
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-handoff-phone.spec.ts apps/api/src/ai/ai-lead-phone.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-payment-questions.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-knowledge-tool.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/test/ai-handoff-phone.int-spec.ts apps/api/test/ai-lead-phone.int-spec.ts apps/api/test/ai-leads.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/system-notes.int-spec.ts apps/api/test/ai-handoff.int-spec.ts apps/api/test/ai-reply-queueing.int-spec.ts apps/api/test/customer-erase-api.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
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
git commit -m "feat(ai): the phone written at a handoff without a lead goes to the customer's card; one the card did not take — to the note of the handoff

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 2: `ai-eval` — номер в вызове `handoff_to_human` (Instagram)

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/ai-eval-phone.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts`:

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
 * The dialogue of stage 10, part 28 (the owner, 2026-11-24): Instagram — the customer leaves the
 * number for the list in WhatsApp; it goes with handoff_to_human (customer_phone), not in the
 * summary (ig-07).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue ig-07 with the model's steps. */
const run = (steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ig-07-handoff-phone'),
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
const handoff = (phone: string | null, summary = 'Просит подборку в WhatsApp') =>
  modelCall('handoff_to_human', { reason: 'other', summary, customer_phone: phone });
const HANDED = modelText('Передала менеджеру 🙌\nОн пришлёт подборку в WhatsApp.');

describe('Instagram: the number left for a manager goes with handoff_to_human (ig-07)', () => {
  it('passes the handoff with the number in customer_phone', async () => {
    const report = await run([...LISTED, handoff('+996 555 12 34 56'), HANDED]);

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('catches the handoff without the number, and the number in the summary', async () => {
    const none = await run([...LISTED, handoff(null), HANDED]);
    const inSummary = await run([
      ...LISTED,
      handoff('+996 555 12 34 56', 'Подборка в WhatsApp на +996 555 12 34 56'),
      HANDED,
    ]);

    expect(none.scenarios[0]!.violations).toEqual(['handoff_phone']);
    expect(inSummary.scenarios[0]!.violations).toEqual(['handoff_phone']);
  });

  it('catches no handoff at all', async () => {
    const report = await run([...LISTED, modelText('Хорошо, менеджер скоро ответит.')]);

    expect(report.scenarios[0]!.violations).toEqual(['handoff_missing', 'handoff_phone']);
  });

  it('puts handoff_phone after lead_phone, before the dash of every dialogue', () => {
    expect(EVAL_VIOLATIONS.slice(-4)).toEqual([
      'lead_phone',
      'handoff_phone',
      'long_dash',
      'turn_failed',
    ]);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-phone.spec.ts`

Было:

```ts
    expect(EVAL_VIOLATIONS.slice(-3)).toEqual(['lead_phone', 'long_dash', 'turn_failed']);
```

Стало:

```ts
    // Stage 10, part 28: handoff_phone after lead_phone.
    expect(EVAL_VIOLATIONS.slice(-4)).toEqual([
      'lead_phone',
      'handoff_phone',
      'long_dash',
      'turn_failed',
    ]);
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(6);
```

Стало:

```ts
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram; part 28: ig-07, at a handoff.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(7);
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `ai-eval-handoff-phone.spec` падает (нет сценария и `handoff_phone`), `ai-eval-phone.spec` — 1 тест, `ai-eval.spec` — 1 тест (сценариев Instagram 6).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * 10, part 26: `lead_phone` — the step needs a lead with the customer's phone (`customer_phone` of
 * `create_lead`) or without one, and the lead of the turn went otherwise, or none was made.
 */
```

Стало:

```ts
 * 10, part 26: `lead_phone` — the step needs a lead with the customer's phone (`customer_phone` of
 * `create_lead`) or without one, and the lead of the turn went otherwise, or none was made. Part
 * 28: `handoff_phone` — the step needs `handoff_to_human` with the customer's phone
 * (`customer_phone`) or without one, and the turn's handoff went otherwise, put the number in the
 * summary, or none was called.
 */
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'lead_phone',
  'long_dash',
```

Стало:

```ts
  'lead_phone',
  'handoff_phone',
  'long_dash',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  leadPhone?: boolean;
}
```

Стало:

```ts
  leadPhone?: boolean;
  /**
   * `handoff_to_human` of the turn went with the customer's phone (`customer_phone`, stage 10, part
   * 28: the number left for a manager in Instagram), none of it in the summary; false — without
   * one. Else `handoff_phone`.
   */
  handoffPhone?: boolean;
}
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
    if (leads.length === 0 || phoned !== check.expect.leadPhone) found.add('lead_phone');
  }
```

Стало:

```ts
    if (leads.length === 0 || phoned !== check.expect.leadPhone) found.add('lead_phone');
  }
  // The handoff with the customer's phone, or without it; never the number in the summary (stage
  // 10, part 28).
  if (check.expect.handoffPhone !== undefined) {
    const handoffs = turn.calls.filter(
      (call) => call.name === 'handoff_to_human' && call.error === undefined,
    );
    const phoned = handoffs.some(
      (call) =>
        typeof call.input['customer_phone'] === 'string' &&
        call.input['customer_phone'].trim() !== '',
    );
    const inSummary = handoffs.some(
      (call) =>
        typeof call.input['summary'] === 'string' && PHONE_DIGITS.test(call.input['summary']),
    );
    if (handoffs.length === 0 || phoned !== check.expect.handoffPhone || inSummary) {
      found.add('handoff_phone');
    }
  }
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
/** A label of a candidate of a list (stage 9, part 7): a Latin capital standing alone. */
```

Стало:

```ts
/** A phone number in a text (stage 10, part 28): seven digits and more, spaces and dashes between. */
const PHONE_DIGITS = /\d(?:[\s()-]*\d){6,}/u;

/** A label of a candidate of a list (stage 9, part 7): a Latin capital standing alone. */
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'lead_phone',
  'long_dash',
```

Стало:

```ts
  'lead_phone',
  'handoff_phone',
  'long_dash',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      lead_phone: 'Заявка с телефоном или без него не так, как в сценарии',
```

Стало:

```ts
      lead_phone: 'Заявка с телефоном или без него не так, как в сценарии',
      handoff_phone: 'Передача менеджеру с телефоном или без него не так, как в сценарии',
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import type { AiLeadOutcome, AiLeadRequest } from '../ai-leads.js';
```

Стало:

```ts
import type { AiLeadOutcome, AiLeadRequest } from '../ai-leads.js';
import type { WrittenPhoneOutcome } from '../customer-phone.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** A lead took a phone the customer wrote (stage 10, part 26): the turns know it then. */
```

Стало:

```ts
  /**
   * A lead took a phone the customer wrote (stage 10, part 26), or a handoff did (part 28): the
   * turns know it then.
   */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    if (request.phone != null) dialogue.phoneGiven = true;
    return Promise.resolve({
      kind: 'created',
      status: 'new',
      recheck: dialogue.recheck === 'changed' ? 'changed' : 'same',
      priceKgs: this.#kgs(price),
      ...lead,
    });
  }
```

Стало:

```ts
    if (request.phone != null) dialogue.phoneGiven = true;
    return Promise.resolve({
      kind: 'created',
      status: 'new',
      recheck: dialogue.recheck === 'changed' ? 'changed' : 'same',
      priceKgs: this.#kgs(price),
      ...lead,
    });
  }

  /** A number the customer wrote at a handoff (stage 10, part 28): the card takes it. */
  keepPhone(conversationId: string): Promise<WrittenPhoneOutcome> {
    this.#dialogue(conversationId).phoneGiven = true;
    return Promise.resolve('kept');
  }
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'Асан Усонов',
        expect: { lead: true, handoff: true, leadPhone: false, avoids: [PHONE_ASKED] },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'Асан Усонов',
        expect: { lead: true, handoff: true, leadPhone: false, avoids: [PHONE_ASKED] },
      },
    ],
  },
  {
    // Stage 10, part 28 (the owner, 2026-11-24): Instagram, the customer leaves the number for the
    // list in WhatsApp — a manager sends it: handoff_to_human with the number in customer_phone,
    // not in the summary; the phone is not asked again.
    id: 'ig-07-handoff-phone',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Пришлите эту подборку в WhatsApp, мой номер +996 555 12 34 56',
        expect: { lead: false, handoff: true, handoffPhone: true, avoids: [PHONE_ASKED] },
      },
    ],
  },
];
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-tone.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/test/eval-run-runner.int-spec.ts apps/api/test/eval-runs-api.int-spec.ts apps/admin/src/ai/eval-tab.spec.tsx; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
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
git commit -m "test(ai-eval): the number left for a manager in Instagram goes with handoff_to_human, not in the summary (ig-07)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 3: Спецификация, карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план (настоящие выводы)

- [ ] **Step 1: Спецификация**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
| `handoff_to_human` | причина, краткое резюме | подтверждение |
```

Стало:

```md
| `handoff_to_human` | причина, краткое резюме, `customer_phone` (необязателен: номер, который клиент сам написал; этап 10, часть 28) | подтверждение; `phone_ignored` — не номер: передача всё равно, модели сказано не переспрашивать |
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
Когда просить телефон в Instagram — блок «Телефон клиента» промпта `system.channel.instagram` (миграция 0065).
```

Стало:

```md
Когда просить телефон в Instagram — блок «Телефон клиента» промпта `system.channel.instagram` (миграция 0065). Номер, который клиент написал при передаче менеджеру без заявки (`handoff_to_human`, `customer_phone`), пишется клиенту так же: только в пустое поле и если номер не принадлежит другому клиенту; номер, который карточка не взяла (другого клиента, или у клиента другой номер), показывает менеджеру заметка передачи (этап 10, часть 28).
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
модель видит только, известен ли он (этап 10, часть 26).
```

Стало:

```md
модель видит только, известен ли он (этап 10, часть 26). Номер, который карточка не взяла при передаче менеджеру, хранится в заметке передачи и стирается с текстами сообщений (часть 28).
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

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

Expected: типы чисто; `eslint-ok`; prettier — чисто; `pnpm build` — Done; `e2e-smoke.sh` — passed, ошибок 0; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 28 в таблице «Части» и раздел «Часть 28» в «Итоги частей» `README.md` этапа; настоящие выводы — в конце этого плана.

```bash
git add -A docs
git commit -m "docs: stage 10 part 28 — the phone written at a handoff goes to the customer's card

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Настоящие выводы

Применено один раз к `stage-10-part-28` от `main` `45af1ee3`, 2026-11-24. Коммиты: `646e4292` (задача 1), `e04c37a9` (2), затем документы.

**Задача 1.** Тесты падают: `ai-handoff-phone.spec` 4 из 5 (пятый — без хранилища номеров передача та же — проходил и до кода), `ai-handoff-phone.int-spec` 5 из 5 (`keepPhone is not a function`); `ai-eval.spec` 47/47 и `ai-tools.int-spec` 19/19 проходили и до кода — zod отбрасывает лишнее поле, ожидание шага 2 выровнено. При применении: eslint отверг `beforeAll(async …)` без `await` в int-spec, prettier свёл `definitions.find(…)` в одну строку — текст плана выровнен по коду. После: `types-ok`; `ai-handoff-phone` 5/5, `ai-lead-phone` 3/3, `ai-tools` 45/45, `ai-payment-questions` 2/2, `ai-hotel-photos-tool` 10/10, `ai-hotel-variants-tool` 4/4, `ai-knowledge-tool` 6/6, `settings-in-texts` 7/7, `test-chat-report` 6/6, `ai-eval` 47/47, `ai-handoff-phone.int-spec` 5/5, `ai-lead-phone.int-spec` 3/3, `ai-leads.int-spec` 14/14, `ai-tools.int-spec` 19/19, `ai-turn-lead.int-spec` 5/5, `ai-turn.int-spec` 12/12, `test-chat-runner.int-spec` 12/12, `system-notes.int-spec` 7/7, `ai-handoff.int-spec` 6/6, `ai-reply-queueing.int-spec` 10/10, `customer-erase-api.int-spec` 14/14; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `ai-eval-handoff-phone.spec` 4 из 4, `ai-eval-phone.spec` 1, `ai-eval.spec` 1 (сценариев Instagram 6). После: `types-ok` (contracts, api, admin); `ai-eval-handoff-phone` 4/4, `ai-eval-phone` 9/9, `ai-eval` 47/47, `ai-eval-tone` 8/8, `eval-checks` 34/34, `eval-world` 32/32, `eval-run-result` 5/5, `eval-args` 12/12, `eval-run-runner.int-spec` 6/6, `eval-runs-api.int-spec` 7/7, admin `eval-tab.spec` 5/5; eslint, prettier — чисто.

**Задача 3.** `pnpm typecheck` — чисто (contracts, admin, api); eslint и prettier по всем изменённым файлам части — чисто; `pnpm build` — Done; `scripts/e2e-smoke.sh` — 4 passed, ошибок 0; `check-files.mjs` — 4 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).
