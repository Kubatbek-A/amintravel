# Этап 10, часть 104 — старые пометки диалогов, отвеченных с телефона до части 103: миграция с данными

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **миграция с данными** — шаг 1 → короткий шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Часть 103 сделала так, что ответ менеджера с телефона (WAHA `fromMe`, ветка `phone` у `ConversationsStore.#record`) снимает пометку «Ждёт менеджера» (`conversations.attention`, `attention_at`), как ответ из админки. В «Переносах» части 103 записано: у диалогов, где с телефона ответили **до** выкладки части 103, пометка осталась (бейдж и плашка «Диалогов»). Владелец 2026-12-15: «да убери» — разово убрать эти старые пометки.

**Откуда код.** Текст написан сразу с полным кодом по `main` `191603e0` (последняя часть в `main` — 103); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `191603e0`), задача за задачей скриптом частей 73–103 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу. Снимок drizzle и счётчики миграций в тестах — командами, приведёнными в плане (как в части 98).

## Что выяснено (код `main` `191603e0`)

- **Ветка ответа с телефона** (`apps/api/src/conversations/conversations-store.ts`, `#record(message, 'phone')`): одно `UPDATE conversations SET status = 'open', mode = 'human', mode_changed_at = <время сообщения>, last_message_at = greatest(…), attention = NULL, attention_at = NULL WHERE id = … AND (mode_changed_at IS NULL OR mode_changed_at < <время сообщения>)`. Очищает она только `attention` и `attention_at` (остальное — установка, а не очистка; до части 103 тот же оператор без двух этих полей — `git show 0611452a:…`). Пометку снимает **каждое** принятое сообщение с телефона, на время пометки код не смотрит; сообщение старше `mode_changed_at` (сверка принесла старое) не меняет ни режим, ни пометку. На статус код не смотрит (сообщение открывает закрытый диалог).
- **Сообщение с телефона в базе:** `messages.author = 'manager'`, `direction = 'out'`, **`manager_id IS NULL`** (в схеме: «The manager who wrote it in the panel; empty for one sent from the phone»), статус `sent`/`delivered`/`read`. Ответ из админки (`OutgoingMessages.queueReply`, `author: 'manager'`) всегда пишет `manager_id` (у удалённого менеджера становится `NULL` — `ON DELETE SET NULL`; такой ответ при отправке тоже снял пометку). Других записей `author = 'manager'` в коде нет (`dev-seed` — только локально). `deleted_at` — «клиент удалил»: к сообщениям менеджера не относится.
- **Принятое сообщение с телефона** ставит `mode_changed_at` равным своему времени; режим меняют ещё «Взять»/ответ из админки (`modeChangedAtFor`: время меняется, только если режим другой), «Вернуть AI» (очищает пометку), `handToManagers` (только из `ai`), удаление данных клиента (очищает пометку). Значит, сейчас у диалога `human`, последнее принятое сообщение с телефона которого не перебито сменой режима, `mode_changed_at` = время этого сообщения; если оно позже `attention_at`, код части 103 снял бы пометку.
- **Закрытие** (`ConversationModes.close`, удаление данных клиента) очищает пометку: закрытый диалог с пометкой и ответом с телефона после неё — почти невозможен; если есть — код части 103 снял бы её при ответе (статус не проверяется).
- **Триггеры `conversations`:** `conversations_set_updated_at` (0013, `BEFORE UPDATE`, двигает `updated_at` при изменении строки) и `conversations_notify_change` (0018, `AFTER UPDATE`: `pg_notify('amin_changes', {"type":"conversation.updated","conversationId":…})` на каждую изменённую строку, при фиксации транзакции). Открытые админки получат `conversation.updated` по каждому очищенному диалогу и перечитают его — то же, что при любом изменении. Других триггеров на `conversations` нет. Миграции идут одной транзакцией под замком `pg_advisory_lock`; `lock_timeout` 10 с задаёт `runMigrations` на сессию. Строк с пометкой мало (частичный индекс `conversations_attention_idx`), подзапрос к `messages` — по `conversation_id`.
- **Последняя миграция** — `0130_excursion_posters_partner` (`idx 120`, `when` `1797073320000` = 12.12.2026 11:02 UTC, снимок `a2d02b9f-af7d-414e-8ed3-d88914201292`).
- **Счётчики числа миграций** в интеграционных тестах (по коммиту 0130 `769c57ec`): `migrate.int-spec.ts` (121 — весь прогон, оба бегуна, четыре `count`; 67, 66, 61, 59, 70), `deals-transfer.int-spec.ts` (75), `hotel-tables.int-spec.ts` (81 — `reopened` и `applied`), `booking-photos-migration.int-spec.ts` (12 — три места), `two-whatsapp-numbers.int-spec.ts` (13), `excursion-tours-migration.int-spec.ts` (3 — три места), `excursion-posters-migration.int-spec.ts` (1 — три места). Остальные считают через `migrationsUpTo` или `toBeGreaterThanOrEqual`; `customer-holder.int-spec.ts` повторяет последнюю миграцию (`applied: 1` — остаётся).

## Решения автора (владелец их прочитает)

1. **Миграция `0131_phone_answered_marks`** — только данные, схема не меняется. Очищает `attention` и `attention_at` — ровно то, что очищает ветка `phone` части 103; режим, статус, времена, ответственный и сообщения не трогаются, ничего не удаляется.
2. **Условие — то, при котором код части 103 снял бы пометку:** диалог в режиме `human`, пометка есть, и есть сообщение менеджера с телефона или из приложения канала (`author = 'manager'`, `direction = 'out'`, `manager_id IS NULL`) позже пометки (`occurred_at > attention_at`), которое было решением менеджера своего момента — не старше смены режима (`mode_changed_at IS NULL OR occurred_at >= mode_changed_at`; сообщение старше код хранит, не меняя ни режим, ни пометку):

   ```sql
   UPDATE "conversations" AS "c"
   SET "attention" = NULL, "attention_at" = NULL
   WHERE "c"."attention" IS NOT NULL
     AND "c"."mode" = 'human'
     AND EXISTS (
       SELECT 1
       FROM "messages" AS "m"
       WHERE "m"."conversation_id" = "c"."id"
         AND "m"."author" = 'manager'
         AND "m"."direction" = 'out'
         AND "m"."manager_id" IS NULL
         AND "m"."occurred_at" > "c"."attention_at"
         AND ("c"."mode_changed_at" IS NULL OR "m"."occurred_at" >= "c"."mode_changed_at")
     );
   ```

3. **Режим `ai` не трогается** (сообщение с телефона переводит диалог в `human`; диалог AI с пометкой — у бота и в очереди). **Закрытые не исключаются:** код части 103 на статус не смотрит; закрытие само снимает пометку, так что таких строк практически нет. **Статус сообщения не проверяется:** у сообщений с телефона нет `failed`/`cancelled` (они уже ушли), а код снимал пометку при записи.
4. **Не снимается** (код части 103 тоже не снял бы): пометка, поставленная после последнего ответа с телефона; ответ с телефона, который сверка принесла старше смены режима; диалог, где «AI не отвечает на этом номере/в Instagram» перевёл диалог менеджерам в той же записи (`handToManagers` ставит `mode_changed_at = now()` позже времени сообщения — тогда и часть 103 пометку не снимает). Такие пометки по-прежнему снимают «Взять», «Вернуть AI», закрытие или ответ из админки.
5. **Повторный прогон** ничего не меняет: очищенные строки уже без пометки (`attention IS NOT NULL` ложно), `updated_at` не двигается.
6. **Живые обновления.** Отдельного события не нужно: триггер 0018 сообщает `conversation.updated` по каждой изменённой строке после фиксации миграции; сервер web при выкладке запускается после миграций, открытые админки перечитают диалоги при переподключении.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (свой каталог `/tmp/pg104`, порт 55504, от пользователя `postgres`; после проверок остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`.
2. Миграция 0131 — только `UPDATE conversations` двух столбцов; схема, код и сообщения не меняются. Живых запросов нет.
3. Тесты без `ORDER BY` по тексту и без одинаковых времён: строки читаются по `id` в словарь.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/104-clear-old-phone-marks.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Миграция 0131 — пометки диалогов, отвеченных с телефона; тест; счётчики миграций

**Files:**
- Create: `apps/api/test/phone-marks-migration.int-spec.ts`
- Create: `apps/api/drizzle/0131_phone_answered_marks.sql`, `apps/api/drizzle/meta/0131_snapshot.json` (копия `sed`)
- Modify: `apps/api/drizzle/meta/_journal.json` (запись `idx 121`)
- Modify (счётчики): `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/booking-photos-migration.int-spec.ts`, `apps/api/test/two-whatsapp-numbers.int-spec.ts`, `apps/api/test/excursion-tours-migration.int-spec.ts`, `apps/api/test/excursion-posters-migration.int-spec.ts`

- [ ] **Step 1: Тест миграции**

#### Файл `apps/api/test/phone-marks-migration.int-spec.ts`

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0131 (stage 10, part 104), in a database of its own that stands as before it: the mark
 * for a manager of a conversation a manager answered from the phone after it goes, as part 103
 * takes it away from the next answer from the phone on. A mark the phone did not answer stays: an
 * answer before the mark, a conversation of the AI, an answer from the panel, a message the
 * reconcile brought older than the change of the mode. A closed conversation answered after its
 * mark is cleared too: the code of part 103 does not look at the status. The mode, the status, the
 * times and the messages stay; run again, nothing changes.
 */

const HOUR_MS = 3_600_000;
const MARK = Date.parse('2026-12-10T09:00:00Z');
/** `hours` after the mark (before it when negative). */
const at = (hours: number) => new Date(MARK + hours * HOUR_MS);

interface Case {
  mode: 'ai' | 'human';
  status?: 'closed';
  attention: string;
  modeChangedAt: Date | null;
  /** The messages of a manager: from the phone (no manager), or from the panel. */
  answers: { at: Date; panel?: true }[];
}

const CASES = {
  // The phone's answer after the mark, the mode changed by it (its time).
  answered: {
    mode: 'human',
    attention: 'preexisting',
    modeChangedAt: at(1),
    answers: [{ at: at(1) }],
  },
  // Answered before the mark, the mark after it.
  before: {
    mode: 'human',
    attention: 'ai_failed',
    modeChangedAt: at(-1),
    answers: [{ at: at(-1) }],
  },
  // A conversation of the AI is never touched.
  ai: { mode: 'ai', attention: 'late_message', modeChangedAt: null, answers: [{ at: at(1) }] },
  // An answer from the panel took its mark away when it was sent: not the phone's.
  panel: {
    mode: 'human',
    attention: 'preexisting',
    modeChangedAt: null,
    answers: [{ at: at(1), panel: true }],
  },
  // The reconcile brought the phone's message after a manager took the conversation: older than
  // the mode, it changed nothing.
  older: { mode: 'human', attention: 'ai_failed', modeChangedAt: at(2), answers: [{ at: at(1) }] },
  // Closed after the answer: the code of part 103 took the mark away all the same.
  closed: {
    mode: 'human',
    status: 'closed',
    attention: 'channel_down',
    modeChangedAt: at(3),
    answers: [{ at: at(-2) }, { at: at(3) }],
  },
} satisfies Record<string, Case>;
type Name = keyof typeof CASES;

interface ConversationRow {
  id: string;
  mode: string;
  status: string;
  attention: string | null;
  attention_at: Date | null;
  mode_changed_at: Date | null;
  last_message_at: Date | null;
  updated_at: Date;
}

describe('migration 0131_phone_answered_marks', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let listener: pg.Client;
  const announced: { type?: string; conversationId?: string; marker?: string }[] = [];
  const ids = {} as Record<Name, string>;

  async function conversations(): Promise<Record<Name, ConversationRow>> {
    const { rows } = await client.query<ConversationRow>(
      `SELECT id, mode, status, attention, attention_at, mode_changed_at, last_message_at, updated_at
         FROM conversations WHERE id = ANY($1::uuid[])`,
      [Object.values(ids)],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return Object.fromEntries(
      (Object.keys(ids) as Name[]).map((name) => [name, byId.get(ids[name])!]),
    ) as Record<Name, ConversationRow>;
  }

  async function messages(): Promise<Record<string, unknown>[]> {
    const { rows } = await client.query<Record<string, unknown>>(
      `SELECT id, conversation_id, author, manager_id, status, text, occurred_at, updated_at
         FROM messages WHERE conversation_id = ANY($1::uuid[]) ORDER BY id`,
      [Object.values(ids)],
    );
    return rows;
  }

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0130_excursion_posters_partner');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: managers } = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role)
       VALUES ('marks-104', 'Айпери', 'scrypt$placeholder', 'manager') RETURNING id`,
    );
    for (const [name, one] of Object.entries(CASES) as [Name, Case][]) {
      const { rows: customers } = await client.query<{ id: string }>(
        'INSERT INTO customers DEFAULT VALUES RETURNING id',
      );
      const { rows: made } = await client.query<{ id: string }>(
        `INSERT INTO conversations
           (customer_id, channel, mode, status, mode_changed_at, attention, attention_at, last_message_at)
         VALUES ($1, 'whatsapp', $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          customers[0]!.id,
          one.mode,
          one.status ?? 'open',
          one.modeChangedAt,
          one.attention,
          at(0),
          at(3),
        ],
      );
      ids[name] = made[0]!.id;
      for (const answer of one.answers) {
        await client.query(
          `INSERT INTO messages
             (conversation_id, channel, direction, author, manager_id, type, text, status, occurred_at)
           VALUES ($1, 'whatsapp', 'out', 'manager', $2, 'text', 'Здравствуйте!', 'sent', $3)`,
          [made[0]!.id, answer.panel === true ? managers[0]!.id : null, answer.at],
        );
      }
    }
    listener = new pg.Client({ connectionString: database.url });
    await listener.connect();
    listener.on('notification', (notification) => {
      announced.push(JSON.parse(notification.payload ?? '{}') as (typeof announced)[number]);
    });
    await listener.query('LISTEN amin_changes');
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('takes away the marks answered from the phone after them, and only their marks', async () => {
    const before = await conversations();
    const written = await messages();

    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    const after = await conversations();
    for (const name of ['answered', 'closed'] as const) {
      expect(after[name]).toEqual({
        ...before[name],
        attention: null,
        attention_at: null,
        updated_at: expect.any(Date) as Date,
      });
    }
    for (const name of ['before', 'ai', 'panel', 'older'] as const) {
      expect(after[name]).toEqual(before[name]);
    }
    expect(after.closed.status).toBe('closed');
    expect(await messages()).toEqual(written);

    // The panels are told of the two conversations, as of any change of one.
    await client.query(`SELECT pg_notify('amin_changes', '{"marker":"done"}')`);
    await vi.waitFor(() => expect(announced).toContainEqual({ marker: 'done' }));
    expect(
      announced
        .filter((event) => event.type === 'conversation.updated')
        .map((event) => event.conversationId)
        .sort(),
    ).toEqual([ids.answered, ids.closed].sort());
  });

  it('changes nothing when run again', async () => {
    const before = await conversations();
    const written = await messages();

    expect(await reopenMigrationsFrom(client, '0131_phone_answered_marks')).toBe(1);
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    expect(await conversations()).toEqual(before);
    expect(await messages()).toEqual(written);
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project integration test/phone-marks-migration.int-spec.ts` (временный PostgreSQL 16, `TEST_DATABASE_ADMIN_URL`).
Expected: FAIL — миграции 0131 нет: `{ applied: 0 }` вместо `{ applied: 1 }`, `No migration 0131_phone_answered_marks`.

- [ ] **Step 3: Миграция, журнал, снимок**

#### Файл `apps/api/drizzle/0131_phone_answered_marks.sql`

```sql
-- By hand (stage 10, part 104 - the owner: «да убери»): the marks for a manager («Ждёт менеджера»:
-- `attention`, `attention_at`) of the conversations a manager answered from the phone before part
-- 103 was deployed go, as part 103 takes them away from the next answer from the phone on
-- (ConversationsStore, `recordFromPhone`). Exactly where the code of part 103 would have taken the
-- mark away: the conversation is the managers' (`human`), and a message a manager wrote from the
-- phone or the app of the channel (`author` manager, `manager_id` empty: one from the panel names
-- its manager, and took the mark away itself) came after the mark and was the manager's decision of
-- its moment - not older than the last change of the mode (`mode_changed_at`; an older one the code
-- stores and changes neither the mode nor the mark). A conversation of the AI is not touched; a
-- closed one is not left out: the code does not look at the status. Only the two columns the code
-- clears: the mode, the status, the times and the messages stay. Data only, no change of the
-- schema. The triggers of 0013 and 0018 move `updated_at` and announce `conversation.updated` of
-- each conversation changed. Run again, nothing changes.
UPDATE "conversations" AS "c"
SET "attention" = NULL, "attention_at" = NULL
WHERE "c"."attention" IS NOT NULL
  AND "c"."mode" = 'human'
  AND EXISTS (
    SELECT 1
    FROM "messages" AS "m"
    WHERE "m"."conversation_id" = "c"."id"
      AND "m"."author" = 'manager'
      AND "m"."direction" = 'out'
      AND "m"."manager_id" IS NULL
      AND "m"."occurred_at" > "c"."attention_at"
      AND ("c"."mode_changed_at" IS NULL OR "m"."occurred_at" >= "c"."mode_changed_at")
  );
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0130_excursion_posters_partner",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0130_excursion_posters_partner",
      "breakpoints": true
    },
    {
      "idx": 121,
      "version": "7",
      "when": 1797325200000,
      "tag": "0131_phone_answered_marks",
      "breakpoints": true
    }
  ]
}
```

`when` `1797325200000` — 15.12.2026 09:00 UTC: позже 0130 и не в будущем (тест `migrate.int-spec.ts` «dates the migrations in their order»).

Снимок `apps/api/drizzle/meta/0131_snapshot.json` — снимок 0130 (схема не меняется) с новым `id` и `prevId` = `id` снимка 0130; не `drizzle-kit generate` (он назвал бы файл по `idx` и записал бы чужой снимок):

```bash
sed -e '2s/"id": "a2d02b9f-af7d-414e-8ed3-d88914201292"/"id": "e2df1194-3355-41cd-82bf-6d2461a57cd6"/' \
    -e '3s/"prevId": "[^"]*"/"prevId": "a2d02b9f-af7d-414e-8ed3-d88914201292"/' \
    apps/api/drizzle/meta/0130_snapshot.json > apps/api/drizzle/meta/0131_snapshot.json
```

- [ ] **Step 4: Счётчики числа миграций**

Правки механические (0131 — ещё одна миграция): к перечню миграций в комментарии — 0131 части 104, число применённых +1. Скрипт из корня репозитория (`python3 bump104.py`; в репозиторий не кладётся); каждая замена проверяет, сколько раз встречается её текст:

```python
# Part 104: the counts of the migrations in the integration tests after migration 0131.
T = 'apps/api/test/'
EDITS = {
    'migrate.int-spec.ts': [
        ('part 99: 0129, 0130.', 'part 99: 0129, 0130; part 104: 0131.', 6),
        ('applied: 121', 'applied: 122', 2),
        ("count: '121'", "count: '122'", 4),
        ('applied: 67 }', 'applied: 68 }', 1),
        ('applied: 66 }', 'applied: 67 }', 1),
        ('applied: 61 }', 'applied: 62 }', 1),
        ('applied: 59 }', 'applied: 60 }', 1),
        ('applied: 70 }', 'applied: 71 }', 1),
    ],
    'deals-transfer.int-spec.ts': [
        ('part 99: 0129, 0130.', 'part 99: 0129, 0130; part 104: 0131.', 1),
        ('applied: 75 }', 'applied: 76 }', 1),
    ],
    'hotel-tables.int-spec.ts': [
        ('the posters of the tours (0129, 0130).',
         'the posters of the tours (0129, 0130); part 104: the old marks of the phone (0131).', 1),
        ('expect(reopened).toBe(81);', 'expect(reopened).toBe(82);', 1),
        ('applied: 81 }', 'applied: 82 }', 1),
    ],
    'booking-photos-migration.int-spec.ts': [
        ('0129 and 0130 of part 99 after it.', '0129 and 0130 of part 99, 0131 of part 104 after it.', 1),
        ('0129 and 0130 (part 99).', '0129 and 0130 (part 99), 0131 (part 104).', 1),
        ('applied: 12 }', 'applied: 13 }', 2),
        ('expect(reopened).toBe(12);', 'expect(reopened).toBe(13);', 1),
    ],
    'two-whatsapp-numbers.int-spec.ts': [
        ('0129, 0130, part 99).', '0129, 0130, part 99; 0131, part 104).', 1),
        ('applied: 13 }', 'applied: 14 }', 1),
    ],
    'excursion-tours-migration.int-spec.ts': [
        ('(stage 10, part 99: 0129, 0130).', '(stage 10, part 99: 0129, 0130; part 104: 0131).', 1),
        ('expect(reopened).toBe(3);', 'expect(reopened).toBe(4);', 1),
        ('applied: 3 }', 'applied: 4 }', 2),
        ('// 0128, and 0129 and 0130 of part 99.', '// 0128, 0129 and 0130 of part 99, 0131 of part 104.', 1),
    ],
    'excursion-posters-migration.int-spec.ts': [
        ("'0130_excursion_posters_partner')).toBe(1);",
         "'0130_excursion_posters_partner')).toBe(2);\n    // 0130 and 0131 of part 104.", 1),
        ('applied: 1 }', 'applied: 2 }', 2),
    ],
}
for name, edits in EDITS.items():
    path = T + name
    text = open(path, encoding='utf8').read()
    for was, now, times in edits:
        found = text.count(was)
        if found != times:
            raise SystemExit(f'{name}: {was!r} {found} times, not {times}')
        text = text.replace(was, now)
    open(path, 'w', encoding='utf8').write(text)
```

Числа после скрипта: `migrate.int-spec.ts` — 121 → 122 (весь прогон, оба бегуна, четыре `count`), 67 → 68, 66 → 67, 61 → 62, 59 → 60, 70 → 71; `deals-transfer` 75 → 76; `hotel-tables` 81 → 82 (`reopened` и `applied`); `booking-photos-migration` 12 → 13 (три места); `two-whatsapp-numbers` 13 → 14; `excursion-tours-migration` 3 → 4 (три места); `excursion-posters-migration` 1 → 2 (три места).

- [ ] **Step 5: Тесты проходят; миграция на временной базе**

Run (временный PostgreSQL 16 со стабом `uuidv7()`): интеграционные `test/phone-marks-migration.int-spec.ts`, `test/migrate.int-spec.ts`, `test/deals-transfer.int-spec.ts`, `test/hotel-tables.int-spec.ts`, `test/booking-photos-migration.int-spec.ts`, `test/two-whatsapp-numbers.int-spec.ts`, `test/excursion-tours-migration.int-spec.ts`, `test/excursion-posters-migration.int-spec.ts`, `test/customer-holder.int-spec.ts`, `test/conversation-attention.int-spec.ts`, `test/schema.int-spec.ts`; `cd apps/api && pnpm exec drizzle-kit check`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; eslint и prettier по изменённым файлам.
Expected: PASS; «Everything's fine».

Проверка вручную на том же PostgreSQL 16: база до 0130 с диалогами шести случаев теста, затем `psql -f 0131_phone_answered_marks.sql` дважды — `UPDATE 2`, затем `UPDATE 0`.

- [ ] **Step 6: Коммит** `feat: migration 0131 — the marks of the conversations answered from the phone before part 103 go; the counts of the migrations (stage 10, part 104)`

### Task 2: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 104, раздел «Часть 104», строка «Переносов» части 103)
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/104-clear-old-phone-marks.md` (выводы применения)

- [ ] **Step 1: Запись в README этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
«Стадия», подсказки «Нужно действие». Без миграции | `claude/determined-mendel-z48lat` |
```

Стало:

```markdown
«Стадия», подсказки «Нужно действие». Без миграции | `claude/determined-mendel-z48lat` |
| 104 | `104-clear-old-phone-marks.md` | Владелец 2026-12-15 о пометках, оставшихся у диалогов, где менеджер ответил с телефона до части 103: «да убери». Миграция **0131** `0131_phone_answered_marks` (только данные): `attention`, `attention_at` очищаются там, где их снял бы код части 103 — режим `human` и сообщение менеджера с телефона (`author` manager, `manager_id` пусто) позже пометки и не старше `mode_changed_at`; режим `ai`, ответ из админки, ответ до пометки, старое сообщение сверки — не трогаются; закрытые не исключаются (код на статус не смотрит). Сообщения не меняются; повтор ничего не меняет; триггер 0018 сообщает админкам `conversation.updated`. Вид: миграция с данными — шаг 1 → короткий шаг 4 | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
на телефоне «Что сделать» под именем. Журналы — без новых ошибок `read the queue of today`.

## Переносы
```

Стало:

```markdown
на телефоне «Что сделать» под именем. Журналы — без новых ошибок `read the queue of today`.

### Часть 104 — старые пометки диалогов, отвеченных с телефона до части 103 (миграция 0131)

- Ветка `claude/determined-mendel-z48lat` от `main` `191603e0`; запись `104-clear-old-phone-marks.md` (план с кодом, применён один раз). Вид: миграция с данными — шаг 1 → короткий шаг 4.
- Миграция **0131** `0131_phone_answered_marks` — одно `UPDATE conversations SET attention = NULL, attention_at = NULL` (то, что очищает ветка `phone` части 103, и только это) у диалогов `human` с пометкой, где есть сообщение менеджера с телефона или приложения канала (`author = 'manager'`, `direction = 'out'`, `manager_id IS NULL`) с `occurred_at > attention_at` и `occurred_at >= mode_changed_at` (или `mode_changed_at` пусто). Снимок — копия 0130 с новым `id`.
- Не снимается (часть 103 тоже не сняла бы): режим `ai`; пометка после последнего ответа с телефона; ответ из админки (он снял пометку сам); сообщение, которое сверка принесла старше смены режима; диалог, переведённый менеджерам выключателем «AI отвечает на этом номере/в Instagram» в той же записи. Закрытые не исключаются.
- Тесты: `phone-marks-migration.int-spec.ts` (шесть диалогов: снято у отвеченного с телефона после пометки и у закрытого; не тронуты — ответ до пометки, режим AI, ответ из админки, сообщение старше режима; сообщения те же; админкам — `conversation.updated` только двух; повтор — без изменений). Счётчики миграций — семь файлов.
- Проверено: см. «Выводы применения» записи.
- **Что проверить после выкладки.** Миграция 0131 применилась (журнал выкладки: `applied 1`); «Диалоги» → «Ждут менеджера» и бейджи: у диалогов, где менеджер отвечал с телефона, пометки нет. Сколько снято, можно узнать до выкладки тем же запросом с `SELECT count(*)` вместо `UPDATE` (только чтение).

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 103 | Пометки `attention` диалогов, где менеджер уже ответил с телефона до выкладки, остаются (бейдж и плашка в «Диалогах» и чате; в очередь и фильтр «Ждут менеджера» они не попадают — там режим AI) — снимаются «Взять», «Вернуть AI», закрытием или следующим ответом | Если мешают — разовая очистка (запрос) координатором |
```

Стало:

```markdown
| Часть 103 | Пометки `attention` диалогов, где менеджер уже ответил с телефона до выкладки, остаются (бейдж и плашка в «Диалогах» и чате; в очередь и фильтр «Ждут менеджера» они не попадают — там режим AI) — снимаются «Взять», «Вернуть AI», закрытием или следующим ответом | ~~Если мешают — разовая очистка (запрос) координатором~~ Закрыт частью 104 (владелец 2026-12-15 «да убери»: миграция 0131) |
```

- [ ] **Step 2: Выводы применения** — раздел «Выводы применения» ниже.
- [ ] **Step 3: Коммит** `docs: stage 10, part 104 — the old marks of the conversations answered from the phone go (migration 0131)`

---

## Выводы применения

- **Коммиты:** `cbc9bbff` миграция 0131, журнал, снимок, интеграционный тест, счётчики (задача 1) · затем этот документ (задача 2).
- **Задача 1, шаг 1:** первая редакция теста — prettier перенёс три строки (`answered`, `before`, параметры вставки диалога), eslint — два `no-unsafe-*` (`messages()` без типа строки, `expect.any(Date)` без `as Date`); исправлено в плане, блок «Файл» сверен с файлом.
- **Шаг 2 (тест падает)** на временном PostgreSQL 16 (свой кластер `/tmp/pg104`, порт 55504, от пользователя `postgres`, стаб `uuidv7()` по времени в `template1`): `AssertionError: expected { applied: +0 } to deeply equal { applied: 1 }` и `Error: No migration 0131_phone_answered_marks`, `Tests  2 failed (2)`.
- **Шаг 5:** `drizzle-kit check` — «Everything's fine». Интеграционные `phone-marks-migration`, `migrate`, `deals-transfer`, `hotel-tables`, `booking-photos-migration`, `two-whatsapp-numbers`, `excursion-tours-migration`, `excursion-posters-migration`, `customer-holder`, `conversation-attention`, `schema` — `Test Files  1 failed | 10 passed (11)`, `Tests  7 failed | 135 passed (142)`: семь падений `conversation-attention` — `database error 42P01` от `RETURNING old.mode` (возможность PostgreSQL 18, к части не относится); с местной подменой `modeBefore` подзапросом (в ветку не попала) `conversation-attention` и `conversation-modes` — `Tests  26 passed (26)`. Тест миграции: снято у `answered` и `closed`, не тронуты `before`, `ai`, `panel`, `older`; сообщения те же; `conversation.updated` — ровно два диалога; повтор — без изменений.
- **Вручную** (база со всеми миграциями — `{"applied":122}`, шесть диалогов теста через `psql`): `0131_phone_answered_marks.sql` первый раз — `UPDATE 2`, второй — `UPDATE 0`; пометки остались у `ai` (`late_message`), `before` и `older` (`ai_failed`), `panel` (`preexisting`).
- **Конец части:** `pnpm typecheck` — код 0; `pnpm lint` — код 0; `pnpm format:check` — «All matched files use Prettier code style!»; `pnpm test:unit` — `Test Files  502 passed (502)`, `Tests  5090 passed | 1 skipped (5091)`; `pnpm build` — код 0, `check-no-eval: 65 chunks load without new Function()`. Временный кластер остановлен и удалён.
- **Не проверено:** полный интеграционный прогон (CI, PostgreSQL 18); сколько диалогов очистит миграция на сервере (живых запросов не было — см. «Что проверить после выкладки» в README этапа); `e2e-smoke.sh` не запускался (админка не менялась).
