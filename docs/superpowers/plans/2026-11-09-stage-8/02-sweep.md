# Этап 8, часть 2. Движение по фактам: `deal.sweep`, настройки `crm.*`, чистая функция «факты → стадия» — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа — `main` `62d9273` (часть 1 слита и выложена; Instagram идёт через Zernio).** Рабочая ветка `stage-8-part-2`. **Миграции нет.** Текст написан по `stage-8-part-1` (`97ea36d`), до слияния части 1; затем сверен с `git diff 97ea36d main`: логику части изменения не задевают (условие `has_live` в переносе, тесты, правки Instagram); изменился только хеш карты в шаге 1. Перед слиянием ветка перенесена на `main` `62d9273` с каналом Instagram через Zernio: задача смотрит на `conversations.channel` (там остаётся `instagram`) и не читает идентичности, поэтому вид `zernio:<id>` её не задевает.

**Goal:** Раз в минуту задача `deal.sweep` привязывает заявки к сделкам, открывает новые сделки и двигает открытые по фактам, которые AI, каналы и менеджеры и так пишут в базу. В пути ответа AI записей нет. Администратор меняет пороги группы `crm` без выкладки.

**Architecture:** `apps/api/src/deals/deal-facts.ts` — чистые функции без обращений к базе: факты → стадия, «Вернуть AI», диалог сделки, куда/даты/сумма, `facts_since` новой сделки. `apps/api/src/deals/deal-sweep.service.ts` (`DealSweep`) — три шага раздела 5.1: заявки без сделки, новые сделки, открытые сделки с изменениями; кандидаты — запросы с отбором уже в SQL (не занимают предел прогона), каждая строка — своя короткая транзакция, ошибка одной строки пишется кодом и id. `deal.sweep` — очередь как `system.watch`: `exclusive`, ключ одиночки, без повторов, 60 с. Файлов пути AI, `message-sender`, `outgoing-messages`, `conversations-store` часть не меняет; `SEND_LEASE_MS` только импортируется.

**Tech Stack:** TypeScript 6, Drizzle ORM 0.45, PostgreSQL 18, pg-boss, Vitest 5, zod. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 4.3, 5, 12, 14, 15, 17 (К1–К3); карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 2 раздела 4, раздел 3г.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Решения части** (спецификация их не задаёт):

| Что | Значение | Почему |
| --- | --- | --- |
| Факты, выбор сделки в шаге 3 | По **всем** диалогам клиента, не только по `deals.conversation_id` | Объединённый клиент (часть 9) пишет во второй диалог; обычному клиенту это ничего не стоит. Диалог сделки при этом переключается по разделу 5.5 |
| Время факта | Самый ранний факт этого вида позже `facts_since` | «Когда стадия достигнута»; поздние факты того же вида время не сдвигают |
| Заявка привязана к существующей сделке | `synced_at = null` у сделки | Шаг 1 может сработать через час после заявки (предел прогона), когда запас шага 3 уже кончился: иначе стадия и сумма не поднялись бы |
| Куда и даты из поиска | Только вызовы новее `facts_since` | Поиск прошлой поездки не должен заполнить новую сделку |
| Успешный поиск | `tool_calls.status = 'ok'` и `output.status` — `found` или `nothing_found` | `unknown_name` — страна не распознана, входные поля ненадёжны |
| Правило 3 раздела 4.3 (поиск после закрытия) | Любой статус вызова | Человек пришёл за поездкой, даже если поставщик не ответил |
| Заявка отменена до привязки | Всё равно новая сделка на `lead` | Раздел 4.3: «заявка без открытой сделки всегда получает новую сделку»; менеджер закроет |
| `booked` и дальше при «Вернуть AI» | `stage_source` остаётся `manager` | Раздел 5.4: на этих стадиях задача стадию не трогает ни при каком источнике |
| События истории за `details` | Задача их не пишет | Каждый поиск дал бы строку истории; менеджерские правки — часть 4 |
| `deal_events.manager_id` у `assigned` от задачи | Ответственный | Карточке нужно имя, а `actor` остаётся `auto` |
| Клиент читается `FOR KEY SHARE` и в шаге 3 | Да | Раздел 11: сделка с заявкой остаётся открытой у стёртого, задача её трогать не должна. Не `FOR SHARE`: ответ AI блокирует диалог и затем пишет строку клиента, вставка сделки берёт ключ диалога — взаимоблокировка. `customers.source` пишется отдельным запросом после фиксации |
| Порядок блокировок | Клиент → сделка → заявка | Как в карте, раздел 6 |
| Диапазоны настроек | `crm.newDealQuietDays` 0–365, `crm.stuckDaysEarly` 1–60, `crm.stuckDaysLate` 1–60, `crm.paymentWarnDays` 0–30 | Значения по умолчанию — раздел 15 |
| Группа `crm` в разделе «Настройки» | Последней | Порядок спецификация не задаёт |
| Задача в тестах | Обработчик есть всегда; работает только с `NODE_ENV !== 'test'` или `dealSweep: true` у `WorkerModule` | См. ниже: иначе обработчик в чужом тестовом файле создал бы сделки на его данных |
| Предел прогона | 500 единиц работы на все три шага вместе | Раздел 5.1: «45 с и 500 сделок» |

**Отступления при применении:** в задаче 4 добавлена строка `'deal.sweep'` в ожидаемый список `worker-queue.int-spec.ts` (упала в полном прогоне); вывод замера — в файл по пути из `DEAL_SWEEP_MEASURE`, а не в консоль (Vitest не показал `console.log`); условие одного теста задачи 3 сужено (см. её шаг 4).

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0, `check-files.mjs` — 0 расхождений, замер задачи 5 ≤ 200 мс и записан здесь.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются.
2. В журнал и события — только id, коды и числа; `describeError`, а не текст ошибки.
3. Стёртые клиенты сделок не получают, заявки их не привязываются, открытая сделка с заявкой не трогается (К2, раздел 11.1).
4. На `booked` и дальше, на закрытых сделках и при `stage_source = 'manager'` стадия не меняется.

## Review Focus

1. **Гонка со стиранием и ходом AI** (задача 3): клиент `FOR KEY SHARE` до сделки; стёртые не трогаются; `source` пишется вне транзакции сделки.
2. **Запас и `synced_at`** (задача 3): `status = 'sent'` без обновления диалога подхватывается следующим прогоном; сделка выходит из окна.
3. **`facts_since`**: каждый случай раздела 4.3; новая сделка не поднимается старыми фактами и не застревает сразу.
4. **Задача в тестах** (задача 4): обработчик в тестовых worker-приложениях не должен работать по общей базе — `NODE_ENV` и опция.
5. **Скорость** (задача 5): запросы-кандидаты без `OFFSET` и на индексах; лимит общий на шаги.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  3764`, `Test Files  403` (первый полный прогон этой части, минус её 4 новых теста; отдельно основа не прогонялась):

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3768` (`3766 passed`, `2 failed` — по времени под нагрузкой: `manager-actions.spec.tsx › opens an account and shows its password once` — ленивая страница не успела, три прогона отдельно по `12 passed`; известное `samo-prices.spec.ts › a large answer`, отдельно `60 passed`), `Test Files  403`; сборка отдельно — готово |
| 2 | `Tests  3800` (`3799 passed`, `1 failed` — известное ложное `samo-prices.spec.ts › a large answer`, в задаче 1 отдельно `60 passed`), `Test Files  404` |
| 3 | `Tests  3846` (`3834 passed`, `12 failed`), `Test Files  405`: 11 падений — панель, тайм-ауты 5 с и «не нашёл элемент» под нагрузкой машины (`load` 16; повторный прогон всего проекта `admin` дал другой набор из 4; с `--maxWorkers=2` — `Test Files  60 passed (60)`, `Tests  411 passed (411)`), этой задачей панель не тронута; 12-е — известное `samo-prices.spec.ts › a large answer`, отдельно `60 passed` |
| 4 | `Tests  3850` (`3839 passed`, `11 failed`), `Test Files  407`: `worker-queue.int-spec.ts › starts the queue…` — настоящая, в ожидаемом списке очередей не было `deal.sweep`, строка добавлена (шаг 1), файл отдельно — проходит; 9 панели — тайм-ауты под нагрузкой (`load` 5–6); `samo-prices` — известное. Полный прогон с этой строкой — после задачи 5 |
| 5 | `Tests  3851` (`3846 passed`, `5 failed`), `Test Files  408`: 4 панели — под нагрузкой (`manager-actions`, 2 в `search-page`, `settings-page`; весь проект `admin` с `--maxWorkers=2` прошёл, см. ниже), `samo-prices` — известное; `pnpm build` — готово отдельно; замер — 21–23 мс; `git diff main` по путям AI — 0 строк |
| После проверки (M1) | `pnpm check`: типы, линтер и формат прошли, тесты — код 1: `Tests  3853` (`3848 passed`, `5 failed`), `Test Files  408`: `samo-prices.spec.ts › a large answer` и `search-page.spec.tsx › reads further pages of the offers` — из списка нестабильных; `setting-storage.spec.tsx › names the fields…`, `conversation-extracts.spec.tsx › shows the transcript…`, `conversation-trace.spec.tsx › opens the trace…` — вне списка, панель, тайм-аут 5 с и «не нашёл элемент» (`load` 7–8). Отдельно: эти три файла `9 passed`, `samo-prices` `60 passed`; `search-page` отдельно не завершён (прогон остановлен по указанию владельца). Зелёного полного прогона нет; шаг сборки внутри `check` не выполнялся |
| Итоговая проверка (`c6c0b51`, на `main` `62d9273`) | `pnpm check` — код 1: типы, линтер и формат прошли, `Tests  3865` (`3857 passed`, `8 failed`), `Test Files  410` (`4 failed`, `406 passed`): 7 в панели — под нагрузкой (`search-budget` 1, `settings-ai` 2, `settings-page` 4; тайм-ауты 5 с и «не нашёл элемент»), `samo-prices › a large answer` — известное, 398,5 мс при границе 250. Весь проект `admin` с `--maxWorkers=2` — `Test Files  60 passed`, `Tests  411 passed (411)`; `samo-prices` отдельно — `60 passed (60)`; `pnpm build` — код 0; `bash scripts/e2e-smoke.sh` — код 0, `4 passed`. Зелёного полного прогона нет; сборка внутри `check` не выполнялась, поэтому прогнана отдельно. После этого правки итоговой проверки (тест стирания, лишнее поле `channel`, документы) полным прогоном не проверялись: только `deal-sweep.int-spec.ts`, типы, линтер и формат изменённых файлов |

---
### Task 1: Настройки группы `crm`

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
017d2febde514086a98cb67cd9825d4d3ac14851 packages/contracts/src/settings.ts
714c99ab9dbd4470f79a1cd3986a73dd28fbd3b6 packages/contracts/src/settings.spec.ts
4c5cf2ccafd433c417397a23430e39bfa89d703a apps/admin/src/i18n/ru.ts
5518ad40aa4d9e5a225291eeae8209ff9bcdc01c apps/api/src/queue/queues.ts
dd899085496975d391ab685c2f7e52b53d228d74 apps/api/src/worker/worker.module.ts
f75cd772eec9012b238d4436ed17ac5a09abef24 apps/api/src/system/system-readings.ts
dc2b497aa6793e38053e1f4967380a4e3b0b1979 apps/api/test/worker-release-check.int-spec.ts
8cd07a1e59cd4f0a8ffb81d66156ed6f23f2b5b2 docs/superpowers/specs/2026-10-05-travel-platform-design.md
4a4cf74d0693cd54f89ebff200ca197a5b1800e8 docs/superpowers/plans/2026-11-09-stage-8/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('packages/contracts/src/settings.spec.ts')
text = p.read_text()
pairs = [
    (
        "      'storage',\n    ]);\n",
        "      'storage',\n      'crm',\n    ]);\n",
    ),
    (
        "      'storage.privacyOperator': { name: '', address: '', contact: '' },\n    });\n",
        """      'storage.privacyOperator': { name: '', address: '', contact: '' },
      'crm.newDealQuietDays': 7,
      'crm.stuckDaysEarly': 5,
      'crm.stuckDaysLate': 2,
      'crm.paymentWarnDays': 2,
    });
""",
    ),
    (
        """        fields: ['name', 'address', 'contact'],
        maxLength: 300,
      },
""",
        """        fields: ['name', 'address', 'contact'],
        maxLength: 300,
      },
      'crm.newDealQuietDays': { kind: 'integer', min: 0, max: 365, unit: 'days' },
      'crm.stuckDaysEarly': { kind: 'integer', min: 1, max: 60, unit: 'days' },
      'crm.stuckDaysLate': { kind: 'integer', min: 1, max: 60, unit: 'days' },
      'crm.paymentWarnDays': { kind: 'integer', min: 0, max: 30, unit: 'days' },
""",
    ),
]
for old, new in pairs:
    if text.count(old) != 1:
        raise SystemExit(f'{text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('settings.spec.ts updated')
PY
```

Expected: `settings.spec.ts updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  3 failed | 92 passed (95)`: значения, группы и поля ввода настроек `crm`.

- [ ] **Step 4: Настройки и тексты панели**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.ts', [
    (
        "  'storage',\n] as const;\n",
        "  'storage',\n  'crm',\n] as const;\n",
    ),
    (
        "  'storage.privacyOperator': privacyOperatorSetting('storage'),\n",
        """  'storage.privacyOperator': privacyOperatorSetting('storage'),
  /*
   * The CRM (stage 8; the spec of the CRM, section 15): the thresholds of the funnel. Read by the
   * job `deal.sweep` (part 2) and the queue «Сегодня» (part 7).
   */
  /** A customer who wrote later than this after their deal closed gets a new one; 0 — any later message. */
  'crm.newDealQuietDays': integerSetting('crm', { min: 0, max: 365, unit: 'days' }, 7),
  /** Without a move this long a deal before a lead is stuck. */
  'crm.stuckDaysEarly': integerSetting('crm', { min: 1, max: 60, unit: 'days' }, 5),
  /** Without a move this long a deal at `lead` or `booked` is stuck. */
  'crm.stuckDaysLate': integerSetting('crm', { min: 1, max: 60, unit: 'days' }, 2),
  /** A booking whose payment is due within this many days is in «Сегодня»; 0 — only on the day. */
  'crm.paymentWarnDays': integerSetting('crm', { min: 0, max: 30, unit: 'days' }, 2),
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        "      storage: 'Хранение и приватность',\n",
        "      storage: 'Хранение и приватность',\n      crm: 'CRM',\n",
    ),
    (
        """Пустое название — «турфирма», пустой адрес не пишется, пустой контакт — этот номер WhatsApp.',
        },
      },
""",
        """Пустое название — «турфирма», пустой адрес не пишется, пустой контакт — этот номер WhatsApp.',
        },
      },
      crm: {
        newDealQuietDays: {
          label: 'Тихий срок после закрытия сделки',
          hint: 'Клиент, написавший позже этого срока после закрытия сделки, получает новую сделку. В пределах срока новая появляется, только если AI снова искал туры или оформлял заявку. 0 — новая сделка при любом следующем сообщении.',
        },
        stuckDaysEarly: {
          label: 'Застряла до заявки',
          hint: 'Сколько дней без движения сделка до заявки считается застрявшей и попадает в «Сегодня».',
        },
        stuckDaysLate: {
          label: 'Застряла на заявке и брони',
          hint: 'Сколько дней без движения сделка на стадиях «Заявка» и «Бронь» считается застрявшей и попадает в «Сегодня».',
        },
        paymentWarnDays: {
          label: 'Предупреждение о сроке оплаты',
          hint: 'За сколько дней до срока оплаты бронь попадает в «Сегодня». Без срока — бронь старше этого числа дней. 0 — только в день срока.',
        },
      },
""",
    ),
])
print('settings updated')
PY
```

Expected: `settings updated`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-text.spec.ts`

Expected: PASS — `Test Files  2 passed (2)`, `Tests  159 passed (159)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/admin/src/i18n/ru.ts docs/superpowers/plans/2026-11-09-stage-8/02-sweep.md
git commit -m "feat(crm): the settings of the group crm: the quiet days, the stuck thresholds, the payment warning

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Чистая функция «факты → стадия»

**Files:**
- Create: `apps/api/src/deals/deal-facts.ts`, `apps/api/src/deals/deal-facts.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/deals/deal-facts.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  autoMove,
  type DealDetails,
  type DealFacts,
  detailsOf,
  factsSinceOfNew,
  latestConversation,
  movedAtOf,
  readSearch,
  stageBackToAuto,
  stageFromFacts,
} from './deal-facts.js';

const SINCE = new Date('2026-11-01T00:00:00Z');
const at = (minutes: number) => new Date(SINCE.getTime() + minutes * 60_000);
const NONE: DealFacts = {
  customerMessageAt: null,
  replyAt: null,
  offersShownAt: null,
  offerChosenAt: null,
  leadAt: null,
};
const auto = { stage: 'new_contact', stageSource: 'auto', factsSince: SINCE } as const;

describe('the stage of the facts (the spec of the CRM, section 5.2)', () => {
  it.each([
    ['customerMessageAt', 'new_contact', 'customer_message'],
    ['replyAt', 'discovery', 'ai_or_manager_reply'],
    ['offersShownAt', 'offers_shown', 'offers_shown'],
    ['offerChosenAt', 'tour_chosen', 'offer_chosen'],
    ['leadAt', 'lead', 'lead_created'],
  ] as const)('%s gives %s', (field, stage, fact) => {
    expect(stageFromFacts({ ...NONE, [field]: at(5) }, SINCE)).toEqual({
      stage,
      at: at(5),
      fact,
    });
  });

  it('takes the furthest stage, with the time of its own fact', () => {
    expect(
      stageFromFacts(
        { ...NONE, customerMessageAt: at(9), replyAt: at(1), offersShownAt: at(3) },
        SINCE,
      ),
    ).toEqual({ stage: 'offers_shown', at: at(3), fact: 'offers_shown' });
  });

  it('gives nothing without facts', () => {
    expect(stageFromFacts(NONE, SINCE)).toBeNull();
  });

  it('ignores a fact at or before facts_since', () => {
    expect(stageFromFacts({ ...NONE, replyAt: SINCE, leadAt: at(-1) }, SINCE)).toBeNull();
  });
});

describe('moving a deal', () => {
  it('moves forward only', () => {
    expect(
      autoMove({ ...auto, stage: 'discovery' }, { ...NONE, customerMessageAt: at(5) }),
    ).toBeNull();
    expect(autoMove({ ...auto, stage: 'discovery' }, { ...NONE, replyAt: at(5) })).toBeNull();
    expect(autoMove(auto, { ...NONE, replyAt: at(5) })).toMatchObject({ stage: 'discovery' });
  });

  it('never moves a deal to the stage it is at, nor past `lead`', () => {
    expect(autoMove({ ...auto, stage: 'lead' }, { ...NONE, leadAt: at(5) })).toBeNull();
    expect(autoMove(auto, { ...NONE, leadAt: at(5) })).toMatchObject({ stage: 'lead' });
  });

  it.each(['booked', 'paid', 'in_trip', 'returned', 'lost'] as const)(
    'leaves %s alone, whatever the facts',
    (stage) => {
      expect(autoMove({ ...auto, stage }, { ...NONE, leadAt: at(5) })).toBeNull();
    },
  );

  it('leaves a stage of a manager alone', () => {
    expect(autoMove({ ...auto, stageSource: 'manager' }, { ...NONE, leadAt: at(5) })).toBeNull();
  });

  it('dates a move no earlier than the deal', () => {
    expect(movedAtOf(at(1), at(5))).toEqual(at(5));
    expect(movedAtOf(at(9), at(5))).toEqual(at(9));
  });
});

describe('«Вернуть AI» (section 5.4)', () => {
  const manager = { stage: 'discovery', stageSource: 'manager', factsSince: SINCE } as const;

  it('gives the stage back when the conversation went to the AI after the manager acted', () => {
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: at(1) })).toBe(true);
  });

  it('does not when the AI was on already, or the conversation is the manager’s', () => {
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: at(-1) })).toBe(false);
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: null })).toBe(false);
    expect(stageBackToAuto(manager, { mode: 'human', modeChangedAt: at(1) })).toBe(false);
  });

  it('does not touch a deal at `booked` or later, or one already automatic', () => {
    expect(
      stageBackToAuto({ ...manager, stage: 'booked' }, { mode: 'ai', modeChangedAt: at(1) }),
    ).toBe(false);
    expect(
      stageBackToAuto({ ...manager, stageSource: 'auto' }, { mode: 'ai', modeChangedAt: at(1) }),
    ).toBe(false);
  });
});

describe('the conversation of a deal (section 5.5)', () => {
  const row = (id: string, minutes: number | null) => ({
    id,
    lastCustomerMessageAt: minutes === null ? null : at(minutes),
  });

  it('is the one the customer wrote to last', () => {
    expect(latestConversation([row('a', 1), row('b', 3)], 'a')?.id).toBe('b');
  });

  it('stays when none is newer, or nobody wrote', () => {
    expect(latestConversation([row('a', 3), row('b', 3)], 'b')?.id).toBe('b');
    expect(latestConversation([row('a', null), row('b', null)], 'b')?.id).toBe('b');
  });

  it('is undefined for no rows', () => {
    expect(latestConversation([], 'a')).toBeUndefined();
  });
});

describe('the place, the dates and the sum (section 5.3)', () => {
  const empty: DealDetails = {
    destination: null,
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
  };
  const search = {
    destination: 'Хайнань',
    tripFrom: '2026-12-01',
    tripTo: '2026-12-31',
  };

  it('reads the destination as named, else the country, in Cyrillic only', () => {
    expect(readSearch({ destination: 'Хайнань', country: 'Китай' }).destination).toBe('Хайнань');
    expect(readSearch({ destination: null, country: 'Турция' }).destination).toBe('Турция');
    expect(readSearch({ destination: 'Hainan', country: 'China' }).destination).toBeNull();
    expect(readSearch({}).destination).toBeNull();
  });

  it('reads a window of dates only when both ends are dates', () => {
    expect(readSearch({ check_in_from: '2026-12-01', check_in_to: '2026-12-31' })).toMatchObject({
      tripFrom: '2026-12-01',
      tripTo: '2026-12-31',
    });
    expect(readSearch({ check_in_from: '2026-12-01' })).toMatchObject({
      tripFrom: null,
      tripTo: null,
    });
    expect(readSearch({ check_in_from: 'tomorrow', check_in_to: '2026-12-31' })).toMatchObject({
      tripFrom: null,
    });
  });

  it('takes the search when there is no lead', () => {
    expect(detailsOf(empty, search, null)).toEqual({ ...empty, ...search });
  });

  it('keeps what a search does not name', () => {
    expect(
      detailsOf({ ...empty, destination: 'Кемер' }, { ...search, destination: null }, null),
    ).toMatchObject({ destination: 'Кемер', tripFrom: '2026-12-01' });
  });

  it('prefers the main lead for the dates and the sum, and keeps the place it had', () => {
    const lead = {
      checkIn: '2026-11-28',
      nights: 7,
      resortName: ' Анталья ',
      price: 1_500,
      currency: 'USD',
    };

    expect(detailsOf(empty, search, lead)).toEqual({
      destination: 'Анталья',
      tripFrom: '2026-11-28',
      tripTo: '2026-12-05',
      amount: 1_500,
      currency: 'USD',
    });
    expect(detailsOf({ ...empty, destination: 'Хайнань' }, search, lead)).toMatchObject({
      destination: 'Хайнань',
    });
  });
});

describe('facts_since of a new deal (section 4.3)', () => {
  it('is the closing of the previous deal, when there was one', () => {
    expect(factsSinceOfNew(at(1), at(2), at(3), at(4))).toEqual(at(1));
  });

  it('else the earliest message the job sees', () => {
    expect(factsSinceOfNew(null, at(2), at(3), at(4))).toEqual(at(2));
  });

  it('else the lead that made it', () => {
    expect(factsSinceOfNew(null, null, at(3), at(4))).toEqual(at(3));
  });

  it('else now', () => {
    expect(factsSinceOfNew(null, null, null, at(4))).toEqual(at(4));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/deals/deal-facts.spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  no tests`: нет модуля `./deal-facts.js`.

- [ ] **Step 3: Функции**

Создайте `apps/api/src/deals/deal-facts.ts`:

```ts
import {
  DEAL_STAGES,
  type DealEventFact,
  type DealStage,
  type DealStageSource,
} from '@amin/contracts';

/*
 * What the job `deal.sweep` makes of the facts (the spec of the CRM, sections 4.3, 5.2–5.5): pure
 * functions, no database. The job reads the facts and writes what these say.
 */

/** The earliest fact of each kind later than `facts_since`; null — none. */
export interface DealFacts {
  customerMessageAt: Date | null;
  replyAt: Date | null;
  offersShownAt: Date | null;
  offerChosenAt: Date | null;
  leadAt: Date | null;
}

export interface FactOfStage {
  stage: DealStage;
  at: Date;
  fact: DealEventFact;
}

/** From the furthest stage the job can set; `booked` and later are a manager's. */
const LADDER: readonly {
  stage: DealStage;
  fact: DealEventFact;
  read: (facts: DealFacts) => Date | null;
}[] = [
  { stage: 'lead', fact: 'lead_created', read: (facts) => facts.leadAt },
  { stage: 'tour_chosen', fact: 'offer_chosen', read: (facts) => facts.offerChosenAt },
  { stage: 'offers_shown', fact: 'offers_shown', read: (facts) => facts.offersShownAt },
  { stage: 'discovery', fact: 'ai_or_manager_reply', read: (facts) => facts.replyAt },
  { stage: 'new_contact', fact: 'customer_message', read: (facts) => facts.customerMessageAt },
];

/** The place of a stage on the way of a deal; -1 for `lost`, outside of it. */
const rank = (stage: DealStage): number => (DEAL_STAGES as readonly DealStage[]).indexOf(stage);
const BOOKED = rank('booked');

/** The furthest stage the facts give (section 5.2); a fact at or before `factsSince` counts for nothing. */
export function stageFromFacts(facts: DealFacts, factsSince: Date): FactOfStage | null {
  for (const step of LADDER) {
    const at = step.read(facts);
    if (at !== null && at.getTime() > factsSince.getTime()) {
      return { stage: step.stage, at, fact: step.fact };
    }
  }
  return null;
}

/**
 * The move the facts make, if any: the job moves a deal only forward, only by its own stages, and
 * never one a manager holds, at `booked` or later, or closed (section 5.4).
 */
export function autoMove(
  deal: { stage: DealStage; stageSource: DealStageSource; factsSince: Date },
  facts: DealFacts,
): FactOfStage | null {
  const current = rank(deal.stage);
  if (deal.stageSource !== 'auto' || current < 0 || current >= BOOKED) return null;
  const target = stageFromFacts(facts, deal.factsSince);
  return target !== null && rank(target.stage) > current ? target : null;
}

/** When a move by a fact happened: never before the deal itself (section 4.2). */
export function movedAtOf(factAt: Date, createdAt: Date): Date {
  return factAt.getTime() > createdAt.getTime() ? factAt : createdAt;
}

/**
 * «Вернуть AI» (section 5.4): the conversation went to the AI after the manager last set the stage.
 * Only a manager moves a conversation to `ai`. Not at `booked` or later: the job leaves those alone.
 */
export function stageBackToAuto(
  deal: { stage: DealStage; stageSource: DealStageSource; factsSince: Date },
  conversation: { mode: 'ai' | 'human'; modeChangedAt: Date | null },
): boolean {
  const current = rank(deal.stage);
  return (
    deal.stageSource === 'manager' &&
    current >= 0 &&
    current < BOOKED &&
    conversation.mode === 'ai' &&
    conversation.modeChangedAt !== null &&
    conversation.modeChangedAt.getTime() > deal.factsSince.getTime()
  );
}

/**
 * The conversation of a deal (section 5.5): the one the customer wrote to last; the current one on
 * a tie and when nobody wrote.
 */
export function latestConversation<T extends { id: string; lastCustomerMessageAt: Date | null }>(
  rows: readonly T[],
  currentId: string,
): T | undefined {
  const time = (row: T) => row.lastCustomerMessageAt?.getTime() ?? -Infinity;
  let best = rows.find((row) => row.id === currentId) ?? rows[0];
  for (const row of rows) {
    if (best !== undefined && time(row) > time(best)) best = row;
  }
  return best;
}

export interface SearchDetails {
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
}

/** As `listPlace` of the tools has it: a name in Cyrillic, never free text of the customer. */
const CYRILLIC_PLACE = /^\p{Script=Cyrillic}[\p{Script=Cyrillic}\s-]{0,39}$/u;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function russianPlace(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return CYRILLIC_PLACE.test(text) ? text : null;
}

function isoDate(value: unknown): string | null {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

/** The place and the window of dates of a `search_tours` call, from its stored input (section 5.3). */
export function readSearch(input: Record<string, unknown>): SearchDetails {
  const from = isoDate(input['check_in_from']);
  const to = isoDate(input['check_in_to']);
  const whole = from !== null && to !== null;
  return {
    destination: russianPlace(input['destination']) ?? russianPlace(input['country']),
    tripFrom: whole ? from : null,
    tripTo: whole ? to : null,
  };
}

export interface DealDetails {
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
  amount: number | null;
  currency: string | null;
}

export interface MainLead {
  checkIn: string;
  nights: number;
  resortName: string;
  price: number;
  currency: string;
}

/** The longest `deals.destination`. */
const DESTINATION_MAX = 100;

function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * What the deal should say (section 5.3): the main lead gives the dates and the sum, and the place
 * if there is none yet; without a lead, the last search gives the place and the dates.
 */
export function detailsOf(
  current: DealDetails,
  search: SearchDetails | null,
  main: MainLead | null,
): DealDetails {
  if (main !== null) {
    const resort = main.resortName.trim().slice(0, DESTINATION_MAX);
    return {
      destination: current.destination ?? (resort === '' ? null : resort),
      tripFrom: main.checkIn,
      tripTo: addDays(main.checkIn, main.nights),
      amount: main.price,
      currency: main.currency,
    };
  }
  if (search === null) return current;
  return {
    ...current,
    destination: search.destination ?? current.destination,
    tripFrom: search.tripFrom ?? current.tripFrom,
    tripTo: search.tripTo ?? current.tripTo,
  };
}

/** `facts_since` of a deal the job creates (section 4.3, К3); `now` only as a last resort. */
export function factsSinceOfNew(
  previousClosedAt: Date | null,
  earliestMessageAt: Date | null,
  leadAt: Date | null,
  now: Date,
): Date {
  return previousClosedAt ?? earliestMessageAt ?? leadAt ?? now;
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/deals/deal-facts.spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  32 passed (32)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals docs/superpowers/plans/2026-11-09-stage-8/02-sweep.md
git commit -m "feat(crm): the pure rules of deal.sweep: facts to a stage, the manager's stage, the details of a deal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Задача `DealSweep` над настоящей базой

**Files:**
- Create: `apps/api/src/deals/deal-sweep.service.ts`, `apps/api/test/deal-sweep.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/deal-sweep.int-spec.ts`:

```ts
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  aiRuns,
  conversationOffers,
  conversations,
  customers,
  dealEvents,
  deals,
  leads,
  messages,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { type TestSettings, settingsStub } from './support/worker-test-module.js';

const NOW = new Date();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const after = (ms: number) => new Date(NOW.getTime() + ms);

type Conversation = typeof conversations.$inferSelect;

/**
 * The job `deal.sweep` (stage 8, part 2) over a database of its own: a run reads every conversation
 * and deal there is, so it must not see the rows of other test files.
 */
describe('deal.sweep', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let sweep: DealSweep;
  let leadFixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let supplierId: string;
  let offerNumber = 0;
  const logged: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => logged.push({ ...fields, msg }),
    info: () => undefined,
  } as unknown as PinoLogger;

  const sweepWith = (settings: TestSettings) =>
    new DealSweep(db, pool, settingsStub(settings), logger);

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    sweep = sweepWith({});
    leadFixtures = new LeadFixtures(db, 'sweep-');
    ai = new AiRunFixtures(db);
    const [supplier] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    supplierId = supplier!.id;
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  beforeEach(async () => {
    logged.length = 0;
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  const conversation = async (
    values: Partial<typeof conversations.$inferInsert> = {},
  ): Promise<Conversation> => {
    let { customerId } = values;
    if (customerId === undefined) {
      const [customer] = await db
        .insert(customers)
        .values({ name: null })
        .returning({ id: customers.id });
      customerId = customer!.id;
    }
    const [row] = await db
      .insert(conversations)
      .values({ channel: 'whatsapp', mode: 'ai', ...values, customerId })
      .returning();
    return row!;
  };
  const customerMessage = async (of: Conversation, at: Date) => {
    await db.insert(messages).values({
      conversationId: of.id,
      channel: of.channel,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Хочу в Турцию',
      status: 'received',
      occurredAt: at,
    });
    await db
      .update(conversations)
      .set({ lastMessageAt: at, lastCustomerMessageAt: at })
      .where(eq(conversations.id, of.id));
  };
  const reply = (
    of: Conversation,
    at: Date,
    status: 'sent' | 'queued' | 'failed' = 'sent',
    author: 'ai' | 'manager' = 'ai',
  ) =>
    db.insert(messages).values({
      conversationId: of.id,
      channel: of.channel,
      direction: 'out',
      author,
      type: 'text',
      text: 'Ответ',
      status,
      occurredAt: at,
    });
  const showOffer = async (of: Conversation, at: Date) => {
    const [offerId] = await leadFixtures.offers(supplierId);
    offerNumber += 1;
    await db
      .insert(conversationOffers)
      .values({ conversationId: of.id, number: offerNumber, offerId: offerId!, shownAt: at });
  };
  const toolCall = async (
    of: Conversation,
    at: Date,
    values: Partial<typeof toolCalls.$inferInsert>,
  ) => {
    const turn = await ai.turn(of.id);
    const run = await ai.run(turn, of.id, { createdAt: at });
    await ai.toolCall(run, { createdAt: at, ...values });
  };
  const deal = async (of: Conversation, values: Partial<typeof deals.$inferInsert> = {}) => {
    const [row] = await db
      .insert(deals)
      .values({
        customerId: of.customerId,
        conversationId: of.id,
        stage: 'new_contact',
        factsSince: ago(30 * DAY),
        stageChangedAt: ago(30 * DAY),
        touchedAt: ago(30 * DAY),
        createdAt: ago(30 * DAY),
        ...values,
      })
      .returning();
    return row!;
  };
  const closedDeal = (of: Conversation, closedAt: Date) =>
    deal(of, {
      stage: 'lost',
      lostReason: 'other',
      lostFromStage: 'lead',
      closedAt,
      stageChangedAt: closedAt,
    });
  const lead = async (of: Conversation, values: Partial<typeof leads.$inferInsert> = {}) => {
    const [offerId] = await leadFixtures.offers(supplierId);
    return leadFixtures.lead(of, offerId!, values);
  };
  const dealRow = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
  const dealOf = async (of: Conversation) =>
    (await db.select().from(deals).where(eq(deals.customerId, of.customerId))).at(-1);
  const historyOf = (id: string) =>
    db.select().from(dealEvents).where(eq(dealEvents.dealId, id)).orderBy(dealEvents.at);

  describe('a new deal (section 4.3)', () => {
    it('opens one for a first message, from the earliest message the job sees', async () => {
      const of = await conversation();
      await customerMessage(of, ago(40 * DAY));
      await customerMessage(of, ago(2 * DAY));
      await customerMessage(of, ago(DAY));

      const outcome = await sweep.run({ at: NOW });

      const row = await dealOf(of);
      expect(outcome.created).toBe(1);
      expect(row).toMatchObject({
        stage: 'new_contact',
        stageSource: 'auto',
        conversationId: of.id,
        previousDealId: null,
        factsSince: ago(2 * DAY),
        createdAt: NOW,
        stageChangedAt: NOW,
      });
      expect(await historyOf(row!.id)).toMatchObject([
        {
          kind: 'created',
          actor: 'auto',
          toStage: 'new_contact',
          fact: 'customer_message',
          at: NOW,
        },
      ]);
    });

    it('gives a preexisting contact a deal, raised by none of its older facts', async () => {
      const of = await conversation({ preexisting: true });
      await reply(of, ago(10 * DAY));
      await showOffer(of, ago(9 * DAY));
      await customerMessage(of, ago(2 * DAY));

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ stage: 'new_contact', factsSince: ago(2 * DAY) });
    });

    it('does not stay stuck: a fact after the first message moves it at its creation time', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      await reply(of, ago(30 * MINUTE));

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ stage: 'discovery', stageChangedAt: NOW });
    });

    it('marks a customer of Instagram, when the source is empty', async () => {
      const of = await conversation({ channel: 'instagram' });
      await customerMessage(of, ago(HOUR));

      await sweep.run({ at: NOW });

      const [row] = await db.select().from(customers).where(eq(customers.id, of.customerId));
      expect(row?.source).toBe('instagram');
    });

    it('opens no deal for a message within the quiet days of a closed one', async () => {
      const of = await conversation();
      await closedDeal(of, ago(3 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweep.run({ at: NOW })).created).toBe(0);
    });

    it('opens one after the quiet days, facts from the closing, linked to the previous', async () => {
      const of = await conversation();
      const previous = await closedDeal(of, ago(10 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweep.run({ at: NOW })).created).toBe(1);

      const row = await dealOf(of);
      expect(row).toMatchObject({
        stage: 'new_contact',
        previousDealId: previous.id,
        factsSince: ago(10 * DAY),
      });
    });

    it('reads the quiet days from the settings', async () => {
      const of = await conversation();
      await closedDeal(of, ago(3 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweepWith({ 'crm.newDealQuietDays': 1 }).run({ at: NOW })).created).toBe(1);
    });

    it('opens one within the quiet days when the AI searched after the closing', async () => {
      const of = await conversation();
      await closedDeal(of, ago(DAY));
      await customerMessage(of, ago(HOUR));
      await toolCall(of, ago(30 * MINUTE), { name: 'suggest_destinations' });

      expect((await sweep.run({ at: NOW })).created).toBe(1);
      expect(await dealOf(of)).toMatchObject({ factsSince: ago(DAY) });
    });

    it('does not count a search before the closing', async () => {
      const of = await conversation();
      await toolCall(of, ago(2 * DAY), { name: 'search_tours' });
      await closedDeal(of, ago(DAY));
      await customerMessage(of, ago(HOUR));

      expect((await sweep.run({ at: NOW })).created).toBe(0);
    });

    it('opens none for an erased customer, and none for a test chat', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      await db
        .update(customers)
        .set({ erasedAt: ago(MINUTE) })
        .where(eq(customers.id, of.customerId));
      const [run] = await db
        .insert(aiRuns)
        .values({
          model: 'gpt-6-luna',
          effort: 'low',
          source: 'test_chat',
          status: 'replied',
          finishedAt: NOW,
          durationMs: 1_000,
        })
        .returning({ id: aiRuns.id });
      await ai.toolCall(run!.id, { name: 'search_tours' });

      const outcome = await sweep.run({ at: NOW });

      expect(outcome).toMatchObject({ created: 0, leads: 0, read: 0, failed: 0 });
      expect(await db.select().from(deals)).toEqual([]);
    });
  });

  describe('a lead without a deal (step 1)', () => {
    it('links to the open deal, even a manager’s, leaving its stage', async () => {
      const of = await conversation();
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(HOUR),
      });
      const id = await lead(of, { createdAt: ago(30 * MINUTE) });

      const outcome = await sweep.run({ at: NOW });

      expect(outcome.leads).toBe(1);
      const [row] = await db.select().from(leads).where(eq(leads.id, id));
      expect(row?.dealId).toBe(open.id);
      expect(await dealRow(open.id)).toMatchObject({ stage: 'discovery', stageSource: 'manager' });
    });

    it('opens a deal at `lead`, from the earliest message', async () => {
      const of = await conversation();
      await customerMessage(of, ago(2 * HOUR));
      await lead(of, { createdAt: ago(30 * MINUTE) });

      const outcome = await sweep.run({ at: NOW });

      const row = await dealOf(of);
      expect(outcome).toMatchObject({ created: 1, leads: 1 });
      expect(row).toMatchObject({ stage: 'lead', factsSince: ago(2 * HOUR), stageChangedAt: NOW });
      expect((await historyOf(row!.id))[0]).toMatchObject({
        kind: 'created',
        fact: 'lead_created',
      });
    });

    it('opens one from the lead itself when no message is in the window', async () => {
      const of = await conversation();
      await lead(of, { createdAt: ago(30 * MINUTE) });

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ factsSince: ago(30 * MINUTE) });
    });

    it('opens a new one after a closed deal, within the quiet days too', async () => {
      const of = await conversation();
      const previous = await closedDeal(of, ago(DAY));
      await lead(of, { createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({
        stage: 'lead',
        previousDealId: previous.id,
        factsSince: ago(DAY),
      });
    });

    it('leaves the lead of an erased customer, not counting it against the limit', async () => {
      const erased = await conversation();
      await lead(erased, { createdAt: ago(2 * HOUR) });
      await db
        .update(customers)
        .set({ erasedAt: ago(HOUR) })
        .where(eq(customers.id, erased.customerId));
      const live = await conversation();
      const id = await lead(live, { createdAt: ago(HOUR) });

      const outcome = await sweep.run({ at: NOW, limit: 1 });

      expect(outcome.leads).toBe(1);
      const [row] = await db.select().from(leads).where(eq(leads.id, id));
      expect(row?.dealId).not.toBeNull();
      const [other] = await db.select().from(leads).where(eq(leads.customerId, erased.customerId));
      expect(other?.dealId).toBeNull();
      expect(await dealOf(erased)).toBeUndefined();
    });
  });

  describe('the stage of an open deal (section 5.2)', () => {
    it('moves by every fact, with the time of the fact in the history', async () => {
      const of = await conversation();
      const open = await deal(of);

      await reply(of, ago(5 * HOUR));
      await sweep.run({ at: NOW });
      expect(await dealRow(open.id)).toMatchObject({
        stage: 'discovery',
        stageChangedAt: ago(5 * HOUR),
      });

      await showOffer(of, ago(4 * HOUR));
      await sweep.run({ at: after(MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({ stage: 'offers_shown' });

      await toolCall(of, ago(3 * HOUR), { name: 'get_offer_details' });
      await sweep.run({ at: after(2 * MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({ stage: 'tour_chosen' });

      await lead(of, { createdAt: ago(2 * HOUR) });
      await sweep.run({ at: after(3 * MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({
        stage: 'lead',
        stageChangedAt: ago(2 * HOUR),
      });
      expect(await historyOf(open.id)).toMatchObject([
        {
          kind: 'stage',
          at: ago(5 * HOUR),
          fromStage: 'new_contact',
          toStage: 'discovery',
          fact: 'ai_or_manager_reply',
          actor: 'auto',
        },
        { kind: 'stage', at: ago(4 * HOUR), toStage: 'offers_shown', fact: 'offers_shown' },
        { kind: 'stage', at: ago(3 * HOUR), toStage: 'tour_chosen', fact: 'offer_chosen' },
        { kind: 'stage', at: ago(2 * HOUR), toStage: 'lead', fact: 'lead_created' },
      ]);
    });

    it.each([
      ['sent', true],
      ['queued', false],
      ['failed', false],
    ] as const)('counts a reply %s: %s', async (status, moved) => {
      const of = await conversation();
      const open = await deal(of);
      await reply(of, ago(HOUR), status);

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe(moved ? 'discovery' : 'new_contact');
    });

    it('counts a manager’s reply (from the phone it has no manager id)', async () => {
      const of = await conversation();
      const open = await deal(of);
      await reply(of, ago(HOUR), 'sent', 'manager');

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('discovery');
    });

    it.each([
      ['get_offer_details', 'ok', { status: 'found' }, true],
      ['get_offer_details', 'error', { error: 'x' }, false],
      ['create_lead', 'ok', { status: 'price_changed' }, true],
      ['create_lead', 'ok', { status: 'unavailable' }, true],
      ['create_lead', 'ok', { status: 'created' }, false],
    ] as const)('takes %s %s %j as a chosen tour: %s', async (name, status, output, chosen) => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(HOUR), { name, status, output });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe(chosen ? 'tour_chosen' : 'new_contact');
    });

    it('takes no fact older than facts_since', async () => {
      const of = await conversation();
      const open = await deal(of, { factsSince: ago(HOUR) });
      await reply(of, ago(2 * HOUR));

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('new_contact');
    });

    it('never moves a deal at `booked` or later, automatic or not', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'booked', factsSince: ago(2 * HOUR) });
      await lead(of, { createdAt: ago(HOUR), dealId: open.id });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('booked');
    });

    it('never reads a closed deal', async () => {
      const of = await conversation();
      const closed = await closedDeal(of, ago(DAY));

      await sweep.run({ at: NOW });

      expect((await dealRow(closed.id)).syncedAt).toBeNull();
    });
  });

  describe('the manager is above the AI (section 5.4)', () => {
    it('leaves a manager’s stage alone, whatever the facts', async () => {
      const of = await conversation();
      const open = await deal(of, {
        stage: 'offers_shown',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });
      await lead(of, { createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        stage: 'offers_shown',
        stageSource: 'manager',
      });
    });

    it('«Вернуть AI» gives the stage back; a fact before the manager does not move it', async () => {
      const of = await conversation({ mode: 'ai', modeChangedAt: ago(HOUR) });
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });
      await showOffer(of, ago(3 * HOUR));

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({ stage: 'discovery', stageSource: 'auto' });

      await showOffer(of, ago(30 * MINUTE));
      await sweep.run({ at: after(MINUTE) });

      expect((await dealRow(open.id)).stage).toBe('offers_shown');
    });

    it('keeps the stage while the AI was on already before the manager set it', async () => {
      const of = await conversation({ mode: 'ai', modeChangedAt: ago(3 * HOUR) });
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stageSource).toBe('manager');
    });
  });

  describe('the reading window (section 5.1, К1)', () => {
    it('catches a message that became `sent` after a run without touching the conversation', async () => {
      const T = new Date();
      const of = await conversation();
      await customerMessage(of, new Date(T.getTime() - 2 * MINUTE));
      await sweep.run({ at: T });
      const open = (await dealOf(of))!;

      await reply(of, new Date(T.getTime() - MINUTE), 'queued');
      await sweep.run({ at: new Date(T.getTime() + 10_000) });
      expect((await dealRow(open.id)).stage).toBe('new_contact');

      await db.update(messages).set({ status: 'sent' }).where(eq(messages.status, 'queued'));
      const outcome = await sweep.run({ at: new Date(T.getTime() + 70_000) });

      expect(outcome.moved).toBe(1);
      expect((await dealRow(open.id)).stage).toBe('discovery');
    });

    it('writes synced_at at every read and lets the deal leave the window', async () => {
      const T = new Date();
      const of = await conversation();
      const open = await deal(of);

      expect((await sweep.run({ at: T })).read).toBe(1);
      expect((await dealRow(open.id)).syncedAt).toEqual(T);

      const second = new Date(T.getTime() + 200_000);
      expect((await sweep.run({ at: second })).read).toBe(1);
      expect((await dealRow(open.id)).syncedAt).toEqual(second);

      const third = new Date(T.getTime() + 600_000);
      expect((await sweep.run({ at: third })).read).toBe(0);
      expect((await dealRow(open.id)).syncedAt).toEqual(second);
    });

    it('reads a deal again as soon as its lead is linked', async () => {
      const T = new Date();
      const of = await conversation();
      const open = await deal(of, { syncedAt: new Date(T.getTime() + 600_000) });
      await lead(of, { createdAt: new Date(T.getTime() - HOUR) });

      const outcome = await sweep.run({ at: new Date(T.getTime() + 601_000) });

      expect(outcome).toMatchObject({ leads: 1, read: 1, moved: 1 });
      expect((await dealRow(open.id)).stage).toBe('lead');
    });
  });

  describe('the place, the dates and the sum (section 5.3)', () => {
    it('takes them from the last search of the deal', async () => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(2 * HOUR), {
        name: 'search_tours',
        input: {
          country: 'Китай',
          destination: 'Хайнань',
          check_in_from: '2026-12-01',
          check_in_to: '2026-12-31',
        },
      });
      await toolCall(of, ago(HOUR), {
        name: 'search_tours',
        input: {
          country: 'Турция',
          destination: null,
          check_in_from: '2027-01-05',
          check_in_to: '2027-01-15',
        },
      });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        destination: 'Турция',
        tripFrom: '2027-01-05',
        tripTo: '2027-01-15',
      });
    });

    it('never writes a place that is not Cyrillic, and takes no failed search', async () => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(2 * HOUR), {
        name: 'search_tours',
        input: { country: 'Турция' },
        status: 'error',
        output: { error: 'x' },
      });
      await toolCall(of, ago(HOUR), {
        name: 'search_tours',
        input: { country: 'Turkey', destination: 'Antalya' },
      });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).destination).toBeNull();
    });

    it('takes no search older than facts_since', async () => {
      const of = await conversation();
      const open = await deal(of, { factsSince: ago(HOUR) });
      await toolCall(of, ago(2 * HOUR), { name: 'search_tours', input: { country: 'Турция' } });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).destination).toBeNull();
    });

    it('fills them from the main lead, the paid one over a newer one', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'lead' });
      await lead(of, {
        dealId: open.id,
        status: 'paid',
        priceAtRecheck: 1_500,
        createdAt: ago(2 * HOUR),
      });
      await lead(of, { dealId: open.id, priceAtRecheck: 900, createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        amount: 1_500,
        currency: 'USD',
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
        destination: 'Кемер',
      });
    });

    it('writes none of it after a manager changed them', async () => {
      const of = await conversation();
      const open = await deal(of, { detailsByManager: true, destination: 'Сочи' });
      await lead(of, { dealId: open.id, createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        destination: 'Сочи',
        amount: null,
        tripFrom: null,
      });
    });
  });

  describe('the assignee and the conversation of a deal (section 5.5)', () => {
    const manager = async () => {
      const { rows } = await db.execute<{ id: string }>(
        sql`INSERT INTO managers (email, name, password_hash, role)
            VALUES (${`${crypto.randomUUID()}@example.test`}, 'Менеджер', 'x', 'manager') RETURNING id`,
      );
      return rows[0]!.id;
    };

    it('takes the manager of the conversation, with an event', async () => {
      const managerId = await manager();
      const of = await conversation({ assignedManagerId: managerId });
      const open = await deal(of);

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).assignedManagerId).toBe(managerId);
      expect(await historyOf(open.id)).toMatchObject([
        { kind: 'assigned', actor: 'auto', managerId },
      ]);
    });

    it('never replaces an assignee', async () => {
      const managerId = await manager();
      const other = await manager();
      const of = await conversation({ assignedManagerId: managerId });
      const open = await deal(of, { assignedManagerId: other });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).assignedManagerId).toBe(other);
    });

    it('follows the customer to the conversation written to last, and its facts', async () => {
      const first = await conversation();
      const open = await deal(first);
      const second = await conversation({ customerId: first.customerId, channel: 'instagram' });
      await customerMessage(first, ago(2 * HOUR));
      await customerMessage(second, ago(HOUR));
      await reply(second, ago(30 * MINUTE));

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        conversationId: second.id,
        stage: 'discovery',
      });
    });
  });

  describe('failures and limits', () => {
    it('a failed deal stops nothing, is logged by code and id, and is read again', async () => {
      const bad = await conversation();
      const badDeal = await deal(bad);
      await reply(bad, ago(HOUR));
      const good = await conversation();
      const goodDeal = await deal(good);
      await reply(good, ago(HOUR));
      await pool.query(`
        CREATE FUNCTION sweep_fail_one() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.deal_id = '${badDeal.id}' THEN RAISE EXCEPTION 'text of the customer'; END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER sweep_fail_one BEFORE INSERT ON deal_events
          FOR EACH ROW EXECUTE FUNCTION sweep_fail_one();
      `);

      const outcome = await sweep.run({ at: NOW });
      await pool.query(`
        DROP TRIGGER sweep_fail_one ON deal_events;
        DROP FUNCTION sweep_fail_one;
      `);

      expect(outcome).toMatchObject({ failed: 1 });
      expect((await dealRow(goodDeal.id)).stage).toBe('discovery');
      expect(await dealRow(badDeal.id)).toMatchObject({ stage: 'new_contact', syncedAt: null });
      expect(logged).toMatchObject([{ step: 'read', id: badDeal.id }]);
      expect(JSON.stringify(logged)).not.toContain('text of the customer');
    });

    it('never touches a deal of an erased customer', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'lead' });
      await lead(of, { dealId: open.id, createdAt: ago(HOUR) });
      await reply(of, ago(HOUR));
      await db
        .update(customers)
        .set({ erasedAt: ago(MINUTE) })
        .where(eq(customers.id, of.customerId));

      const outcome = await sweep.run({ at: NOW });

      expect(outcome.read).toBe(0);
      expect(await dealRow(open.id)).toMatchObject({ syncedAt: null, amount: null });
    });

    it('stops at the limit, and when the job is taken away', async () => {
      const first = await conversation();
      await customerMessage(first, ago(HOUR));
      const second = await conversation();
      await customerMessage(second, ago(HOUR));

      expect(await sweep.run({ at: NOW, limit: 1 })).toMatchObject({ created: 1, stopped: true });
      expect(await sweep.run({ at: NOW, signal: AbortSignal.abort() })).toMatchObject({
        created: 0,
        stopped: true,
      });
    });

    it('gives counts only', async () => {
      expect(await sweep.run({ at: NOW })).toEqual({
        leads: 0,
        created: 0,
        read: 0,
        moved: 0,
        failed: 0,
        stopped: false,
      });
    });

    const oneQueryWaits = () =>
      vi.waitFor(
        async () => {
          const { rows } = await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(rows[0]!.n).toBe(1);
        },
        { timeout: 5_000, interval: 20 },
      );

    it('does not deadlock with a reply of the AI: its conversation locked, then the customer written', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      const turn = await pool.connect();
      try {
        await turn.query('BEGIN');
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [of.id]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', ['ru', of.customerId]);
        await turn.query('COMMIT');
        expect(await run).toMatchObject({ created: 1, failed: 0 });
      } finally {
        turn.release();
      }
    });

    it('does not deadlock with a message being stored: the customer written, then its conversation locked', async () => {
      const of = await conversation({ channel: 'instagram' });
      await customerMessage(of, ago(HOUR));
      const intake = await pool.connect();
      try {
        await intake.query('BEGIN');
        await intake.query('UPDATE customers SET name = $1 WHERE id = $2', ['Имя', of.customerId]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await intake.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [of.id]);
        await intake.query('COMMIT');
        expect(await run).toMatchObject({ created: 1, failed: 0 });
      } finally {
        intake.release();
      }
      const [row] = await db.select().from(customers).where(eq(customers.id, of.customerId));
      expect(row?.source).toBe('instagram');
    });

    it('waits for an erasure under way and opens nothing for its customer', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      const erasure = await pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [of.customerId]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          of.customerId,
        ]);
        await erasure.query('COMMIT');
        expect(await run).toMatchObject({ created: 0, failed: 0 });
      } finally {
        erasure.release();
      }
      const { rowCount } = await pool.query('SELECT 1 FROM deals WHERE customer_id = $1', [
        of.customerId,
      ]);
      expect(rowCount).toBe(0);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/deal-sweep.int-spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  no tests`: нет модуля `../src/deals/deal-sweep.service.js`.

- [ ] **Step 3: Задача**

Создайте `apps/api/src/deals/deal-sweep.service.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, isNull, ne, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { SEND_LEASE_MS } from '../channels/message-sender.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  conversations,
  customers,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  leads,
  messages,
  offers,
} from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  autoMove,
  type DealDetails,
  type DealFacts,
  detailsOf,
  factsSinceOfNew,
  latestConversation,
  type MainLead,
  movedAtOf,
  readSearch,
  stageBackToAuto,
} from './deal-facts.js';

/**
 * How far back a read looks (section 5.1, К1): a message becomes `sent` after its lease, without
 * touching the conversation, so a run during a send would miss that fact for good.
 */
export const DEAL_SWEEP_LOOKBACK_MS = SEND_LEASE_MS + 120_000;
/** A conversation with a message of the customer this recent may open a deal (section 4.3). */
export const DEAL_SWEEP_NEW_WINDOW_DAYS = 7;
/** Units of work in a run, over the three steps; the rest come in the next minute. */
export const DEAL_SWEEP_LIMIT = 500;
export const DEAL_SWEEP_MAX_MS = 45_000;
const DAY_MS = 86_400_000;

const epochMs = (value: SQL) => sql`floor(extract(epoch from ${value}) * 1000)::float8`;
const dateOf = (ms: number | null): Date | null => (ms === null ? null : new Date(ms));

/** The leads no deal holds; the erased customers' are left out of the query, and of the limit (К2). */
export function leadsWithoutDeal(limit: number): SQL {
  return sql`select l.id, l.customer_id as "customerId", l.conversation_id as "conversationId",
      ${epochMs(sql`l.created_at`)} as "createdAtMs", v.channel
    from leads l
    join customers c on c.id = l.customer_id
    join conversations v on v.id = l.conversation_id
    where l.deal_id is null and c.erased_at is null
    order by l.created_at, l.id
    limit ${limit}`;
}

/**
 * The conversations that open a deal now (section 4.3). `last_message_at` is here for its index: it
 * is never earlier than the customer's latest message.
 */
export function conversationsForNewDeal(cutoff: Date, quietDays: number, limit: number): SQL {
  const since = cutoff.toISOString();
  return sql`select "conversationId", "customerId", channel from (
      select distinct on (v.customer_id) v.id as "conversationId", v.customer_id as "customerId",
        v.channel, v.last_customer_message_at as written_at
      from conversations v
      join customers c on c.id = v.customer_id
      left join lateral (
        select d.id, d.closed_at from deals d where d.customer_id = v.customer_id
        order by d.closed_at desc nulls last limit 1
      ) prev on true
      where v.last_message_at > ${since}::timestamptz
        and v.last_customer_message_at > ${since}::timestamptz
        and c.erased_at is null
        and not exists (
          select 1 from deals o where o.customer_id = v.customer_id
            and o.stage not in ('returned', 'lost')
        )
        and (
          prev.id is null
          or v.last_customer_message_at > prev.closed_at + make_interval(days => ${quietDays}::int)
          or exists (
            select 1 from ai_runs r join tool_calls t on t.ai_run_id = r.id
            where r.conversation_id = v.id and t.created_at > prev.closed_at
              and t.name in ('search_tours', 'suggest_destinations', 'create_lead')
          )
        )
      order by v.customer_id, v.last_customer_message_at desc, v.id
    ) picked
    order by written_at, "conversationId"
    limit ${limit}`;
}

/** The open deals of not erased customers where a conversation changed within the lookback. */
export function openDealsChanged(limit: number): SQL {
  return sql`select d.id, d.customer_id as "customerId"
    from deals d
    join customers c on c.id = d.customer_id
    where d.stage not in ('returned', 'lost')
      and c.erased_at is null
      and (
        d.synced_at is null
        or exists (
          select 1 from conversations v
          where v.customer_id = d.customer_id
            and v.updated_at > d.synced_at - make_interval(secs => ${DEAL_SWEEP_LOOKBACK_MS / 1_000}::double precision)
        )
      )
    order by d.synced_at nulls first, d.id
    limit ${limit}`;
}

/** The earliest fact of each kind later than `facts_since`, over every conversation of the customer. */
function factsOfDeal(dealId: string): SQL {
  const conversationOf = sql`v.customer_id = d.customer_id`;
  return sql`select
      (select ${epochMs(sql`min(m.occurred_at)`)} from messages m
        join conversations v on v.id = m.conversation_id
        where ${conversationOf} and m.author = 'customer' and m.occurred_at > d.facts_since
      ) as "customerMessageMs",
      (select ${epochMs(sql`min(m.occurred_at)`)} from messages m
        join conversations v on v.id = m.conversation_id
        where ${conversationOf} and m.author in ('ai', 'manager')
          and m.status in ('sent', 'delivered', 'read') and m.occurred_at > d.facts_since
      ) as "replyMs",
      (select ${epochMs(sql`min(o.shown_at)`)} from conversation_offers o
        join conversations v on v.id = o.conversation_id
        where ${conversationOf} and o.shown_at > d.facts_since
      ) as "offersShownMs",
      (select ${epochMs(sql`min(t.created_at)`)} from tool_calls t
        join ai_runs r on r.id = t.ai_run_id
        join conversations v on v.id = r.conversation_id
        where ${conversationOf} and t.created_at > d.facts_since
          and (
            (t.name = 'get_offer_details' and t.status = 'ok')
            or (t.name = 'create_lead' and t.status = 'ok'
                and t.output ->> 'status' in ('price_changed', 'unavailable'))
          )
      ) as "offerChosenMs",
      (select ${epochMs(sql`min(l.created_at)`)} from leads l
        where l.customer_id = d.customer_id and l.created_at > d.facts_since
      ) as "leadMs",
      (select t.input from tool_calls t
        join ai_runs r on r.id = t.ai_run_id
        join conversations v on v.id = r.conversation_id
        where ${conversationOf} and t.name = 'search_tours' and t.status = 'ok'
          and t.output ->> 'status' in ('found', 'nothing_found')
          and t.created_at > d.facts_since
        order by t.created_at desc, t.id desc limit 1
      ) as "lastSearch"
    from deals d where d.id = ${dealId}`;
}

type LeadRow = {
  id: string;
  customerId: string;
  conversationId: string;
  createdAtMs: number;
  channel: string;
};
type ConversationRow = { conversationId: string; customerId: string; channel: string };
type DealRow = { id: string; customerId: string };
type FactsRow = {
  customerMessageMs: number | null;
  replyMs: number | null;
  offersShownMs: number | null;
  offerChosenMs: number | null;
  leadMs: number | null;
  lastSearch: Record<string, unknown> | null;
};

export interface SweepOptions {
  /** The moment of the run, for a test; otherwise the clock at each piece of work. */
  at?: Date;
  /** Aborted when the job is taken away (its time is up). */
  signal?: AbortSignal | undefined;
  /** Units of work; DEAL_SWEEP_LIMIT by default. */
  limit?: number;
}

/** What one run did: counts only (the output of the job). */
export interface SweepOutcome {
  /** Leads linked to a deal. */
  leads: number;
  /** New deals. */
  created: number;
  /** Open deals read. */
  read: number;
  /** Stage changes. */
  moved: number;
  /** Pieces of work that failed (each logged by code and id). */
  failed: number;
  /** Ran out of the limit or the time: the rest come in the next minute. */
  stopped: boolean;
}

/**
 * `deal.sweep` (stage 8, part 2; the spec of the CRM, section 5.1), once a minute: what AI, the
 * channels and the managers already wrote becomes the stages of the deals, with no write on the
 * way of a reply. Three steps — the leads without a deal, the new deals, the open deals where a
 * conversation changed — one short transaction per row: a row that fails is one line of the log
 * and the others go on. The order of the locks: customer, deal, lead (the map, section 6).
 */
@Injectable()
export class DealSweep {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(DealSweep.name) private readonly logger: PinoLogger,
  ) {}

  async run(options: SweepOptions = {}): Promise<SweepOutcome> {
    const started = performance.now();
    const now = () => options.at ?? new Date();
    const outcome: SweepOutcome = {
      leads: 0,
      created: 0,
      read: 0,
      moved: 0,
      failed: 0,
      stopped: false,
    };
    let left = options.limit ?? DEAL_SWEEP_LIMIT;
    const canGoOn = (): boolean => {
      if (
        left > 0 &&
        options.signal?.aborted !== true &&
        performance.now() - started < DEAL_SWEEP_MAX_MS
      ) {
        return true;
      }
      outcome.stopped = true;
      return false;
    };
    /** Runs `work` for each row, each failure a line of the log with the step and the id. */
    const forEach = async <T>(
      rows: readonly T[],
      step: 'lead' | 'new' | 'read',
      idOf: (row: T) => string,
      work: (row: T) => Promise<void>,
    ) => {
      for (const row of rows) {
        if (!canGoOn()) return;
        left -= 1;
        try {
          await work(row);
        } catch (error) {
          outcome.failed += 1;
          this.logger.warn(
            { step, id: idOf(row), reason: describeError(error) },
            'deal.sweep could not handle a row',
          );
        }
      }
    };

    const quietDays = await this.settings.get('crm.newDealQuietDays');
    if (canGoOn()) {
      const { rows } = await this.#read<LeadRow>(leadsWithoutDeal(left));
      await forEach(
        rows,
        'lead',
        (lead) => lead.id,
        async (lead) => {
          const created = await this.#linkLead(lead, now());
          outcome.leads += created === 'none' ? 0 : 1;
          outcome.created += created === 'created' ? 1 : 0;
        },
      );
    }
    if (canGoOn()) {
      const cutoff = new Date(now().getTime() - DEAL_SWEEP_NEW_WINDOW_DAYS * DAY_MS);
      const { rows } = await this.#read<ConversationRow>(
        conversationsForNewDeal(cutoff, quietDays, left),
      );
      await forEach(
        rows,
        'new',
        (row) => row.conversationId,
        async (row) => {
          if (await this.#openFromMessage(row, cutoff, now())) outcome.created += 1;
        },
      );
    }
    if (canGoOn()) {
      const { rows } = await this.#read<DealRow>(openDealsChanged(left));
      await forEach(
        rows,
        'read',
        (deal) => deal.id,
        async (deal) => {
          outcome.read += 1;
          if (await this.#readDeal(deal, now())) outcome.moved += 1;
        },
      );
    }
    return outcome;
  }

  #read<T extends Record<string, unknown>>(query: SQL) {
    return withoutCustomerData('read the rows of deal.sweep', () => this.db.execute<T>(query));
  }

  /**
   * The customer, `FOR KEY SHARE` so an erasure (`FOR UPDATE`) is waited for and seen; undefined
   * when erased or gone. Not `FOR SHARE`: a reply of the AI locks its conversation and then writes
   * this row, and the insert of a deal takes the conversation's key: that is a deadlock.
   */
  async #customer(tx: Tx, customerId: string) {
    const [customer] = await tx
      .select({ erasedAt: customers.erasedAt })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('key share');
    return customer === undefined || customer.erasedAt !== null ? undefined : customer;
  }

  async #openDeal(tx: Tx, customerId: string): Promise<string | undefined> {
    const [open] = await tx
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .for('update');
    return open?.id;
  }

  /**
   * A new deal (section 4.3): `facts_since` by the kinds of К3; the unique index of the open deals
   * makes a rival insert one of the two. Undefined when a deal was opened meanwhile.
   */
  async #create(
    tx: Tx,
    values: {
      customerId: string;
      conversationId: string;
      stage: 'new_contact' | 'lead';
      fact: 'customer_message' | 'lead_created';
      leadAt: Date | null;
      cutoff: Date;
      at: Date;
    },
  ): Promise<string | undefined> {
    const [previous] = await tx
      .select({ id: deals.id, closedAt: deals.closedAt })
      .from(deals)
      .where(eq(deals.customerId, values.customerId))
      .orderBy(sql`${deals.closedAt} desc nulls last`)
      .limit(1);
    const [first] = await tx
      .select({ occurredAt: messages.occurredAt })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, values.conversationId),
          eq(messages.author, 'customer'),
          sql`${messages.occurredAt} > ${values.cutoff.toISOString()}::timestamptz`,
        ),
      )
      .orderBy(asc(messages.occurredAt))
      .limit(1);
    const [created] = await tx
      .insert(deals)
      .values({
        customerId: values.customerId,
        conversationId: values.conversationId,
        previousDealId: previous?.id ?? null,
        stage: values.stage,
        stageSource: 'auto',
        stageChangedAt: values.at,
        factsSince: factsSinceOfNew(
          previous?.closedAt ?? null,
          first?.occurredAt ?? null,
          values.leadAt,
          values.at,
        ),
        touchedAt: values.at,
        createdAt: values.at,
      })
      .onConflictDoNothing()
      .returning({ id: deals.id });
    if (created === undefined) return undefined;
    await tx.insert(dealEvents).values({
      dealId: created.id,
      at: values.at,
      kind: 'created',
      actor: 'auto',
      toStage: values.stage,
      fact: values.fact,
    });
    return created.id;
  }

  /** Step 1: links the lead; `created` when that opened a deal, `none` when the customer is gone. */
  async #linkLead(lead: LeadRow, at: Date): Promise<'linked' | 'created' | 'none'> {
    const linked = await withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, lead.customerId)) === undefined) return 'none';
      let dealId = await this.#openDeal(tx, lead.customerId);
      let outcome: 'linked' | 'created' = 'linked';
      if (dealId === undefined) {
        dealId = await this.#create(tx, {
          customerId: lead.customerId,
          conversationId: lead.conversationId,
          stage: 'lead',
          fact: 'lead_created',
          leadAt: new Date(lead.createdAtMs),
          cutoff: new Date(at.getTime() - DEAL_SWEEP_NEW_WINDOW_DAYS * DAY_MS),
          at,
        });
        if (dealId === undefined) {
          dealId = await this.#openDeal(tx, lead.customerId);
          if (dealId === undefined) return 'none';
        } else {
          outcome = 'created';
        }
      }
      await tx
        .update(leads)
        .set({ dealId })
        .where(and(eq(leads.id, lead.id), isNull(leads.dealId)));
      // Read again by step 3: the lead may come long after its conversation last changed.
      await tx.update(deals).set({ syncedAt: null }).where(eq(deals.id, dealId));
      return outcome;
    });
    if (linked === 'created') await this.#noteInstagram(lead.channel, lead.customerId);
    return linked;
  }

  /** Step 2: a deal for a customer who wrote; false when one was opened meanwhile. */
  async #openFromMessage(row: ConversationRow, cutoff: Date, at: Date): Promise<boolean> {
    const opened = await withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, row.customerId)) === undefined) return false;
      if ((await this.#openDeal(tx, row.customerId)) !== undefined) return false;
      const created = await this.#create(tx, {
        customerId: row.customerId,
        conversationId: row.conversationId,
        stage: 'new_contact',
        fact: 'customer_message',
        leadAt: null,
        cutoff,
        at,
      });
      return created !== undefined;
    });
    if (opened) await this.#noteInstagram(row.channel, row.customerId);
    return opened;
  }

  /**
   * The source of a customer of Instagram, when empty (section 4.2): a statement of its own after
   * the deal's commit, so the row of the customer is never written while this job holds another.
   */
  async #noteInstagram(channel: string, customerId: string): Promise<void> {
    if (channel !== 'instagram') return;
    await this.db
      .update(customers)
      .set({ source: 'instagram' })
      .where(
        and(eq(customers.id, customerId), isNull(customers.source), isNull(customers.erasedAt)),
      );
  }

  /** Step 3: everything the facts say about one open deal. True when its stage moved. */
  #readDeal(row: DealRow, at: Date): Promise<boolean> {
    return withTransaction(this.pool, async (tx) => {
      if ((await this.#customer(tx, row.customerId)) === undefined) return false;
      const [deal] = await tx
        .select()
        .from(deals)
        .where(and(eq(deals.id, row.id), DEAL_IS_OPEN))
        .for('update');
      if (deal === undefined) return false;

      const { rows: factRows } = await tx.execute<FactsRow>(factsOfDeal(deal.id));
      const fact = factRows[0];
      const facts: DealFacts = {
        customerMessageAt: dateOf(fact?.customerMessageMs ?? null),
        replyAt: dateOf(fact?.replyMs ?? null),
        offersShownAt: dateOf(fact?.offersShownMs ?? null),
        offerChosenAt: dateOf(fact?.offerChosenMs ?? null),
        leadAt: dateOf(fact?.leadMs ?? null),
      };

      const change: Partial<typeof deals.$inferInsert> = { syncedAt: at };
      const events: (typeof dealEvents.$inferInsert)[] = [];

      const conversationRows = await tx
        .select({
          id: conversations.id,
          mode: conversations.mode,
          modeChangedAt: conversations.modeChangedAt,
          assignedManagerId: conversations.assignedManagerId,
          lastCustomerMessageAt: conversations.lastCustomerMessageAt,
        })
        .from(conversations)
        .where(eq(conversations.customerId, deal.customerId));
      const conversation = latestConversation(conversationRows, deal.conversationId);
      if (conversation !== undefined && conversation.id !== deal.conversationId) {
        change.conversationId = conversation.id;
      }

      let stageSource = deal.stageSource;
      if (conversation !== undefined && stageBackToAuto(deal, conversation)) {
        stageSource = 'auto';
        change.stageSource = 'auto';
      }

      const move = autoMove({ ...deal, stageSource }, facts);
      if (move !== null) {
        const movedAt = movedAtOf(move.at, deal.createdAt);
        change.stage = move.stage;
        change.stageChangedAt = movedAt;
        events.push({
          dealId: deal.id,
          at: movedAt,
          kind: 'stage',
          actor: 'auto',
          fromStage: deal.stage,
          toStage: move.stage,
          fact: move.fact,
        });
      }

      if (
        deal.assignedManagerId === null &&
        conversation !== undefined &&
        conversation.assignedManagerId !== null
      ) {
        change.assignedManagerId = conversation.assignedManagerId;
        events.push({
          dealId: deal.id,
          at,
          kind: 'assigned',
          actor: 'auto',
          managerId: conversation.assignedManagerId,
        });
      }

      if (!deal.detailsByManager) {
        const lastSearch = fact?.lastSearch ?? null;
        const search = lastSearch === null ? null : readSearch(lastSearch);
        const current: DealDetails = {
          destination: deal.destination,
          tripFrom: deal.tripFrom,
          tripTo: deal.tripTo,
          amount: deal.amount,
          currency: deal.currency,
        };
        const details = detailsOf(current, search, await this.#mainLead(tx, deal.id));
        if (details.destination !== current.destination) change.destination = details.destination;
        if (details.tripFrom !== current.tripFrom) change.tripFrom = details.tripFrom;
        if (details.tripTo !== current.tripTo) change.tripTo = details.tripTo;
        if (details.amount !== current.amount || details.currency !== current.currency) {
          change.amount = details.amount;
          change.currency = details.currency;
        }
      }

      await tx.update(deals).set(change).where(eq(deals.id, deal.id));
      if (events.length > 0) await tx.insert(dealEvents).values(events);
      return move !== null;
    });
  }

  /** The newest paid lead of the deal, else the newest not cancelled (section 4.1). */
  async #mainLead(tx: Tx, dealId: string): Promise<MainLead | null> {
    const [lead] = await tx
      .select({
        priceAtRecheck: leads.priceAtRecheck,
        priceAtSearch: leads.priceAtSearch,
        currency: leads.currency,
        checkIn: offers.checkIn,
        nights: offers.nights,
        resortName: offers.resortName,
      })
      .from(leads)
      .innerJoin(offers, eq(offers.id, leads.offerId))
      .where(and(eq(leads.dealId, dealId), ne(leads.status, 'cancelled')))
      .orderBy(
        sql`case ${leads.status} when 'paid' then 0 else 1 end`,
        desc(leads.createdAt),
        desc(leads.id),
      )
      .limit(1);
    if (lead === undefined) return null;
    return {
      checkIn: lead.checkIn,
      nights: lead.nights,
      resortName: lead.resortName,
      price: lead.priceAtRecheck ?? lead.priceAtSearch,
      currency: lead.currency,
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/deal-sweep.int-spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  48 passed (48)`. (При применении один тест падал из-за самого теста: `status = 'sent'` ставился и входящему сообщению, проверка `messages_direction_status_check`; условие сужено до `status = 'queued'`. Код задачи менять не пришлось.)

Настоящие выводы правки проверки (два теста взаимоблокировки, раздел «failures and limits»; состояние `FOR SHARE`, `source` в транзакции сделки — как в первом применении). Шаг 3 вносился в два приёма, чтобы каждый тест упал по своей причине:

- До правки, весь файл: `Test Files  1 failed (1)`, `Tests  1 failed | 47 passed (48)`, `× does not deadlock with a reply of the AI: its conversation locked, then the customer written` — `expected { leads: +0, created: +0, …(4) } to match object { created: 1, failed: +0 }`, в журнале теста `reason: "Error 40P01"`, шаг `new`. Второй тест на этом состоянии проходит: он сторожит перенос `source`.
- Только `.for('key share')`, `source` ещё в транзакции, `-t "does not deadlock"`: `Test Files  1 failed (1)`, `Tests  1 failed | 1 passed | 46 skipped (48)`, `× does not deadlock with a message being stored: the customer written, then its conversation locked` — `failed: 1`, `reason: "Error 40P01"`, зеркальная взаимоблокировка; первый тест уже проходит.
- С переносом `source` в `#noteInstagram`: `Test Files  1 passed (1)`, `Tests  48 passed (48)`.
- Итоговая проверка добавила тест `waits for an erasure under way and opens nothing for its customer`: он проходит сразу, код задачи не меняется (сторожит другую сторону `FOR KEY SHARE` — ожидание стирания). Весь файл: `Test Files  1 passed (1)`, `Tests  49 passed (49)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/deals apps/api/test/deal-sweep.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/02-sweep.md
git commit -m "feat(crm): deal.sweep links the leads, opens the deals and moves them by the facts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Очередь, расписание, обработчик, `queue_stuck`

**Files:**
- Create: `apps/api/src/queue/deal-sweep-queue.spec.ts`, `apps/api/test/deal-sweep-job.int-spec.ts`
- Modify: `apps/api/src/queue/queues.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/src/system/system-readings.ts`, `apps/api/test/worker-release-check.int-spec.ts`, `apps/api/test/worker-queue.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/queue/deal-sweep-queue.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { WATCHED_QUEUES } from '../system/system-readings.js';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  DEAL_SWEEP_CRON,
  DEAL_SWEEP_KEY,
  DEAL_SWEEP_QUEUE,
  dealSweepQueue,
  QUEUE_DEFAULTS,
} from './queues.js';

/** The queue of the funnel (stage 8, part 2). */
describe('the queue deal.sweep', () => {
  it('runs one at a time, every minute, without retries, a minute at most', () => {
    expect(dealSweepQueue.name).toBe('deal.sweep');
    expect(dealSweepQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_QUEUES).toContain(dealSweepQueue);
    expect(APP_SCHEDULES).toContainEqual({
      queue: DEAL_SWEEP_QUEUE,
      cron: DEAL_SWEEP_CRON,
      key: DEAL_SWEEP_KEY,
    });
    expect(DEAL_SWEEP_CRON).toBe('* * * * *');
  });

  it('is watched by the alert queue_stuck', () => {
    expect(WATCHED_QUEUES).toContain(DEAL_SWEEP_QUEUE);
  });
});
```

Создайте `apps/api/test/deal-sweep-job.int-spec.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { DEAL_SWEEP_QUEUE, dealSweepQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * The worker runs deal.sweep (stage 8, part 2): the handler is registered, the schedule is written
 * every minute, and a job makes the deals. A database of its own: a sweep reads everything there is.
 */
describe('the job deal.sweep in the worker', () => {
  const capture = createLogCapture();
  let admin: pg.Client;
  let app: INestApplicationContext;
  let databaseName: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: database.url,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      dealSweep: true,
      systemWatch: { pingKey: undefined, publicUrl: undefined },
    });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('registers the handler and writes the schedule of every minute', async () => {
    const registered = capture
      .entries()
      .find((entry) => entry['msg'] === 'job handlers registered');
    expect(registered?.['queues']).toContain(DEAL_SWEEP_QUEUE);
    const { rows } = await admin.query<{ cron: string }>(
      `SELECT cron FROM pgboss.schedule WHERE name = $1`,
      [DEAL_SWEEP_QUEUE],
    );
    expect(rows).toEqual([{ cron: '* * * * *' }]);
  });

  it('runs a job: a conversation with a message gets a deal; counts are the output', async () => {
    const { rows: customer } = await admin.query<{ id: string }>(
      `INSERT INTO customers DEFAULT VALUES RETURNING id`,
    );
    const { rows: conversation } = await admin.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode, last_message_at, last_customer_message_at)
       VALUES ($1, 'whatsapp', 'ai', now(), now()) RETURNING id`,
      [customer[0]!.id],
    );
    await admin.query(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, status, occurred_at)
       VALUES ($1, 'whatsapp', 'in', 'customer', 'text', 'received', now())`,
      [conversation[0]!.id],
    );

    const queue = app.get(QueueService);
    const id = await queue.enqueue(dealSweepQueue, {});
    expect(id).not.toBeNull();

    let job = await queue.findJob(dealSweepQueue, id!);
    for (let tries = 0; tries < 60 && job?.state !== 'completed'; tries += 1) {
      await sleep(250);
      job = await queue.findJob(dealSweepQueue, id!);
    }

    expect(job?.state).toBe('completed');
    expect(Object.keys(job?.output ?? {}).sort()).toEqual([
      'created',
      'failed',
      'leads',
      'moved',
      'read',
      'stopped',
    ]);
    const { rows } = await admin.query('SELECT stage FROM deals WHERE conversation_id = $1', [
      conversation[0]!.id,
    ]);
    expect(rows).toEqual([{ stage: 'new_contact' }]);
  });
});
```

Затем тест режима проверки:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/worker-release-check.int-spec.ts')
text = p.read_text()
old = "    expect(lines[0]!['queues']).toContain('system.watch');\n"
new = """    expect(lines[0]!['queues']).toContain('system.watch');
    // The stages of the deals too (stage 8, part 2).
    expect(lines[0]!['queues']).toContain('deal.sweep');
"""
if text.count(old) != 1:
    raise SystemExit('worker-release-check.int-spec.ts: anchor')
p.write_text(text.replace(old, new))
print('release check test updated')

p = Path('apps/api/test/worker-queue.int-spec.ts')
text = p.read_text()
old = "        'system.watch',\n"
new = "        'system.watch',\n        'deal.sweep',\n"
if text.count(old) != 1:
    raise SystemExit('worker-queue.int-spec.ts: anchor')
p.write_text(text.replace(old, new))
print('worker queue test updated')
PY
```

Expected: `release check test updated`, `worker queue test updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/queue/deal-sweep-queue.spec.ts apps/api/test/deal-sweep-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  5 failed | 3 passed (8)`: очереди и обработчика `deal.sweep` ещё нет (`deal-sweep-queue.spec.ts` — 2, `deal-sweep-job.int-spec.ts` — 2, `worker-release-check.int-spec.ts` — 1).

- [ ] **Step 3: Очередь, обработчик, тревога**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/queue/queues.ts', [
    (
        """/**
 * Every queue the application uses, created""",
        """/**
 * `deal.sweep` (stage 8, part 2; the spec of the CRM, section 5.1): what AI, the channels and the
 * managers wrote becomes the stages of the deals, once a minute. One waits or runs at a time
 * (`exclusive`, DEAL_SWEEP_KEY); no retry — the next minute is the retry, the job catches up by the
 * facts; a minute at most (it stops itself at 45 s and 500 pieces of work).
 */
export const DEAL_SWEEP_QUEUE = 'deal.sweep';
export const DEAL_SWEEP_CRON = '* * * * *';
/** The `singletonKey` of every job of the queue. */
export const DEAL_SWEEP_KEY = 'deals';
export const dealSweepQueue = defineQueue<Record<string, never>>(DEAL_SWEEP_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * Every queue the application uses, created""",
    ),
    (
        "  systemWatchQueue,\n  hotelSyncQueue,\n",
        "  systemWatchQueue,\n  dealSweepQueue,\n  hotelSyncQueue,\n",
    ),
    (
        "  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },\n",
        """  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },
  { queue: DEAL_SWEEP_QUEUE, cron: DEAL_SWEEP_CRON, key: DEAL_SWEEP_KEY },
""",
    ),
])
edit('apps/api/src/worker/worker.module.ts', [
    (
        "import { DatabaseModule } from '../db/database.module.js';\n",
        "import { DatabaseModule } from '../db/database.module.js';\nimport { DealSweep } from '../deals/deal-sweep.service.js';\n",
    ),
    (
        "  cleanupQueue,\n  conversationRefreshQueue,\n  destinationSyncQueue,\n",
        "  cleanupQueue,\n  conversationRefreshQueue,\n  dealSweepQueue,\n  destinationSyncQueue,\n",
    ),
    (
        """  /** What the alerts of the platform watch, over the configuration's: tests' own addresses. */
  systemWatch?: Partial<SystemWatchOptions>;
}
""",
        """  /** What the alerts of the platform watch, over the configuration's: tests' own addresses. */
  systemWatch?: Partial<SystemWatchOptions>;
  /**
   * Whether the job `deal.sweep` does its work. By default everywhere but in tests: every worker
   * test file shares one database, and a sweep would open deals on its rows and hold them against
   * its cleanup. The test of the job itself has a database of its own and turns it on.
   */
  dealSweep?: boolean;
}
""",
    ),
    (
        """  hotels: HotelJobs,
  destinations: DestinationCalendar,
): JobHandler[] {
""",
        """  hotels: HotelJobs,
  destinations: DestinationCalendar,
  sweep: DealSweep,
  sweepEnabled: boolean,
): JobHandler[] {
""",
    ),
    (
        """    jobHandler(systemWatchQueue, () => system.run()),
""",
        """    jobHandler(systemWatchQueue, () => system.run()),
    // The stages of the deals (stage 8, part 2); the counts of the run are the job's output.
    jobHandler(dealSweepQueue, (job) =>
      sweepEnabled ? sweep.run({ signal: job.signal }) : Promise.resolve({ skipped: true }),
    ),
""",
    ),
    (
        """        SystemWatch,
        HotelSync,
""",
        """        SystemWatch,
        DealSweep,
        HotelSync,
""",
    ),
    (
        """            HotelJobs,
            DestinationCalendar,
          ],
""",
        """            HotelJobs,
            DestinationCalendar,
            DealSweep,
          ],
""",
    ),
    (
        """            hotels: HotelJobs,
            destinations: DestinationCalendar,
          ): JobHandler[] => [
""",
        """            hotels: HotelJobs,
            destinations: DestinationCalendar,
            sweep: DealSweep,
          ): JobHandler[] => [
""",
    ),
    (
        """              hotels,
              destinations,
            ),
""",
        """              hotels,
              destinations,
              sweep,
              options.dealSweep ?? config.NODE_ENV !== 'test',
            ),
""",
    ),
])
edit('apps/api/src/system/system-readings.ts', [
    (
        "  AI_REPLY_QUEUE,\n  DEAD_LETTER_QUEUE,\n",
        "  AI_REPLY_QUEUE,\n  DEAD_LETTER_QUEUE,\n  DEAL_SWEEP_QUEUE,\n",
    ),
    (
        "  MEDIA_DESCRIBE_QUEUE,\n] as const;\n",
        "  MEDIA_DESCRIBE_QUEUE,\n  DEAL_SWEEP_QUEUE,\n] as const;\n",
    ),
])
print('queue, worker, alert updated')
PY
```

Expected: `queue, worker, alert updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/queue/deal-sweep-queue.spec.ts apps/api/test/deal-sweep-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  8 passed (8)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/queue apps/api/src/worker/worker.module.ts apps/api/src/system/system-readings.ts apps/api/test/deal-sweep-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts apps/api/test/worker-queue.int-spec.ts docs/superpowers/plans/2026-11-09-stage-8/02-sweep.md
git commit -m "feat(crm): deal.sweep in the worker: the queue, the schedule of every minute, the alert queue_stuck

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Замер, документация, итоговая сверка

**Files:**
- Create: `apps/api/test/deal-sweep-speed.int-spec.ts`
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Тест и замер скорости**

Создайте `apps/api/test/deal-sweep-speed.int-spec.ts`:

```ts
import { appendFileSync, writeFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { suppliers } from '../src/db/schema.js';
import {
  conversationsForNewDeal,
  DealSweep,
  DEAL_SWEEP_NEW_WINDOW_DAYS,
  leadsWithoutDeal,
  openDealsChanged,
} from '../src/deals/deal-sweep.service.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { settingsStub } from './support/worker-test-module.js';

/** Where the plans and the time of a measurement go; unset — no measurement. */
const MEASURE_FILE = process.env['DEAL_SWEEP_MEASURE'];
/** A sanity bound for the suite on a busy machine; the target of section 12 is checked alone. */
const SUITE_BOUND_MS = 2_000;
const TARGET_MS = 200;

/**
 * The run without changes, on the volume of section 12 of the spec of the CRM: 20 000 deals, 5 000
 * of them open, every one read within the lookback and nothing changed; 200 customers who wrote
 * within the quiet days of a closed deal; 300 leads of erased customers. `DEAL_SWEEP_MEASURE=<file>`
 * writes the plans there and holds the run to the target of 200 ms.
 */
describe('the speed of deal.sweep', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    const [offerId] = await new LeadFixtures(db, 'speed-').offers(supplier!.id);
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TEMP TABLE seed AS
        SELECT i, uuidv7() AS customer_id, uuidv7() AS conversation_id FROM generate_series(1, 20500) i;
        INSERT INTO customers (id, erased_at)
          SELECT customer_id, CASE WHEN i > 20200 THEN now() - interval '1 day' END FROM seed;
        INSERT INTO conversations
          (id, customer_id, channel, mode, created_at, updated_at, last_message_at, last_customer_message_at)
        SELECT conversation_id, customer_id, 'whatsapp', 'ai', now() - interval '60 days',
          now() - interval '1 day',
          CASE WHEN i BETWEEN 5001 AND 5200 THEN now() - interval '1 hour' ELSE now() - interval '8 days' END,
          CASE WHEN i BETWEEN 5001 AND 5200 THEN now() - interval '1 hour' ELSE now() - interval '8 days' END
        FROM seed;
        INSERT INTO deals
          (customer_id, conversation_id, stage, stage_changed_at, facts_since, synced_at, created_at,
           lost_reason, lost_from_stage, closed_at)
        SELECT customer_id, conversation_id,
          CASE WHEN i <= 5000 THEN 'lead' ELSE 'lost' END,
          now() - interval '2 days', now() - interval '60 days',
          CASE WHEN i <= 5000 THEN now() - interval '30 seconds' END,
          now() - interval '60 days',
          CASE WHEN i <= 5000 THEN NULL ELSE 'other' END,
          CASE WHEN i <= 5000 THEN NULL ELSE 'lead' END,
          CASE
            WHEN i <= 5000 THEN NULL
            WHEN i <= 5200 THEN now() - interval '2 days'
            ELSE now() - interval '20 days'
          END
        FROM seed WHERE i <= 20000;
      `);
      await client.query(
        `INSERT INTO leads
           (conversation_id, customer_id, offer_id, source, status, price_at_search, recheck_status,
            currency, customer_name)
         SELECT conversation_id, customer_id, $1, 'ai', 'new', 1, 'unconfirmed', 'USD', '—'
         FROM seed WHERE i > 20200`,
        [offerId],
      );
      await client.query('ANALYZE');
    } finally {
      client.release();
    }
  }, 120_000);

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('reads nothing and is quick when nothing changed', async () => {
    const sweep = new DealSweep(db, pool, settingsStub({}), logger);
    const started = performance.now();
    const outcome = await sweep.run();
    const ms = performance.now() - started;

    expect(outcome).toEqual({
      leads: 0,
      created: 0,
      read: 0,
      moved: 0,
      failed: 0,
      stopped: false,
    });

    if (MEASURE_FILE !== undefined) {
      writeFileSync(MEASURE_FILE, `DEAL_SWEEP_MS ${ms.toFixed(1)}\n`);
      const cutoff = new Date(Date.now() - DEAL_SWEEP_NEW_WINDOW_DAYS * 86_400_000);
      for (const [name, query] of [
        ['leads without a deal', leadsWithoutDeal(500)],
        ['conversations for a new deal', conversationsForNewDeal(cutoff, 7, 500)],
        ['open deals changed', openDealsChanged(500)],
      ] as const) {
        const { rows } = await db.execute<{ 'QUERY PLAN': string }>(
          sql`EXPLAIN (ANALYZE, BUFFERS) ${query}`,
        );
        appendFileSync(
          MEASURE_FILE,
          `\n--- ${name}\n${rows.map((row) => row['QUERY PLAN']).join('\n')}\n`,
        );
      }
      expect(ms).toBeLessThanOrEqual(TARGET_MS);
    } else {
      expect(ms).toBeLessThanOrEqual(SUITE_BOUND_MS);
    }
  }, 60_000);
});
```

Run: `DEAL_SWEEP_MEASURE=<файл> pnpm vitest run apps/api/test/deal-sweep-speed.int-spec.ts`

Expected: PASS, в файле `DEAL_SWEEP_MS` — не больше 200. **Настоящий замер (20 000 сделок, 5 000 открытых, запас 180 с), три прогона подряд: 21,1, 21,3 и 23,3 мс** при цели 200 мс. `EXPLAIN (ANALYZE, BUFFERS)` последнего: заявки без сделки — `Execution Time: 4.137 ms` (Hash Join по `customers`; без частичного индекса при 300 заявках планировщик предпочёл Seq Scan); диалоги для новых сделок — `1.389 ms` (`conversations_status_last_message_at_idx` — индекс по `last_message_at`, `deals_customer_id_idx`, `deals_open_customer_key`); открытые с изменениями — `9.670 ms` (`deals_open_customer_key`, `conversations_customer_id_channel_key`, 15 112 буферов).

Run: `pnpm vitest run apps/api/test/deal-sweep-speed.int-spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  1 passed (1)`.

- [ ] **Step 2: Правки документов**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| Бизнес | часы работы менеджеров, курс сома и его источник, текст сообщения после заявки |\n",
        """| Бизнес | часы работы менеджеров, курс сома и его источник, текст сообщения после заявки |
| CRM (этап 8) | тихий срок после закрытия сделки (`crm.newDealQuietDays`, 7 дней), пороги застревания (`crm.stuckDaysEarly` 5 и `crm.stuckDaysLate` 2 дня), предупреждение о сроке оплаты (`crm.paymentWarnDays`, 2 дня) |
""",
    ),
    (
        "| `system.watch` | раз в минуту (этап 6): тревоги платформы и пинги внешнего сторожа | — |\n",
        """| `system.watch` | раз в минуту (этап 6): тревоги платформы и пинги внешнего сторожа | — |
| `deal.sweep` | раз в минуту (этап 8): привязывает заявки к сделкам, открывает новые сделки и двигает открытые по фактам (спецификация CRM, раздел 5); не больше 45 с и 500 единиц работы за прогон | — (следующая минута догоняет всё по фактам) |
""",
    ),
    (
        "| Менеджер и AI отвечают одновременно |",
        """| `deal.sweep` не работает | AI, приём и отправка не затронуты; стадии и новые сделки встают, «клиент ждёт» читается из диалогов; тревога `queue_stuck`; запуск снова догоняет всё по фактам |
| Менеджер и AI отвечают одновременно |""",
    ),
    (
        "; Sentry не подключается (тексты ошибок и стеки ушли бы третьей стороне).\n",
        "; Sentry не подключается (тексты ошибок и стеки ушли бы третьей стороне). Тревога `queue_stuck` следит и за очередью `deal.sweep` (этап 8).\n",
    ),
])
edit('docs/superpowers/plans/2026-11-09-stage-8/README.md', [
    (
        "| Часть 1 | Панель получает `deal.*` и `customer.updated`, но пока ничего не перечитывает (`use-realtime.ts`) | Части 5–8 |\n",
        """| Часть 1 | Панель получает `deal.*` и `customer.updated`, но пока ничего не перечитывает (`use-realtime.ts`) | Части 5–8 |
| Часть 2 | Шаг 3 читает сделку только при изменении её диалогов: смена статуса заявки менеджером диалог не трогает — сумму, даты и основную заявку пересчитывает сама транзакция менеджера (раздел 5.6) | Часть 4 |
| Часть 2 | Настройки `crm.stuckDays*`, `crm.paymentWarnDays` уже есть, пока никем не читаются | Часть 7 |
| Часть 2 | Объединение должно ставить `synced_at = null` оставшейся сделке (перенесённые заявки и диалоги) | Часть 9 |
| Часть 2 | Транзакция, которая держит клиента и затем ссылается на диалог (`POST /deals`), берёт клиента `FOR KEY SHARE`, а не `FOR SHARE`, и не пишет строку клиента: ответ AI идёт в обратном порядке (диалог → клиент), иначе взаимоблокировка. Строки выше про заметки и комментарии («клиент `FOR SHARE`») — то же: брать `FOR KEY SHARE` | Части 4, 8 |
| Часть 2 | `PATCH /leads`: после блокировки заявки перечитать `deal_id`; если сделка появилась (её привязала задача) — откат и повтор с блокировкой сделки первой | Часть 4 |
| Часть 2 | Снятый вручную ответственный вернётся из диалога при следующем чтении задачи (раздел 5.5): снимать вместе с диалогом или записать как принятое | Часть 4 |
| Часть 2 | Смена диалога сделки в задаче берёт диалог (`FOR KEY SHARE`, внешний ключ) уже после блокировки сделки. Путь, который блокирует диалог `FOR UPDATE` и затем сделку, без исключительной блокировки клиента, встанет с ней во взаимоблокировку у объединённого клиента: брать сделку раньше диалога или обновлять диалог обычным `UPDATE`, без `SELECT … FOR UPDATE` | Части 4, 9 |
""",
    ),
])
edit('docs/superpowers/specs/2026-11-09-crm-funnel-design.md', [
    (
        "клиент читается `FOR SHARE`, как в `AiLeads.#store`, чтобы не пересечься со стиранием (раздел 11).",
        "клиент читается `FOR KEY SHARE`, чтобы дождаться стирания (раздел 11) и не мешать ответу AI, который блокирует диалог и затем пишет строку клиента; `customers.source` пишется отдельным запросом после фиксации.",
    ),
    (
        "Стадия — максимум по фактам с `время > facts_since`. Двигает только вперёд.",
        "Стадия — максимум по фактам с `время > facts_since`. Двигает только вперёд. Факты берутся по всем диалогам клиента: сделка одна на клиента (раздел 4.1).",
    ),
])
print('docs updated')
PY
```

Expected: `docs updated`.

- [ ] **Step 3: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`.

- [ ] **Step 4: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0.

- [ ] **Step 5: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/02-sweep.md .`

Expected: `7 files, 0 problem(s)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/test/deal-sweep-speed.int-spec.ts docs
git commit -m "docs(crm): deal.sweep in the main spec, the measurement of the run without changes, carry-overs of part 2

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
