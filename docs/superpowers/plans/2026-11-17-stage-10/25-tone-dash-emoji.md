# Этап 10, часть 25 — тон бота, «не продаём», дни Хайнаня, короткий дефис, смайлики, фото номера

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Тексты и правила бота, но с миграцией **0064** (новые версии действующих промптов) — по PROCESS это часть с одной итоговой проверкой (opus); вид части решает координатор.

**Источник.** Задачи 5 (пункты 5.1–5.5) и 2 турфирмы (тестовый чат 23.11.2026, `.claude/tasks/task.md`). Пункт 5.6 (телефон в Instagram) — не в этой части.

- 5.1: ответы сухие — «тепло» в `system.style` модели мало.
- 5.2: «Египет сейчас не продаём.» — текст задаёт код (`DESTINATION_STOPPED`: «Скажи клиенту одной короткой строкой, что сейчас его не продаём»).
- 5.3: о потерянных днях Хайнаня бот говорит уже в перечне направлений (`ai.seasonNotes` — «предупреждай»; описание `suggest_destinations` — «неудобства… называй клиенту сразу»).
- 5.4: длинное тире — так написано в промптах («со знаком „— “») и в текстах кода, которые видит клиент (список `offer-list.ts`).
- 5.5: «Эмодзи — не больше одного на сообщение».
- 2: на `none` с `room` бот написал «Фото номера … нет. Хотите, отправлю фото отеля?» — предложил то, чего нет.

**Решение владельца 2026-11-23:** поведение и тон бота — через промпты, а не код. Поэтому тон, мягкость, образцы «так нельзя / так нужно», смайлики, правило дефиса, «неудобства направления в перечне не называй», «после `none` фото отеля не предлагай» — в новых версиях действующих промптов (миграция 0064). Код меняется только там, где промпт не поможет: тексты, которые код сам пишет клиенту; сообщения инструментов, которые диктуют модели формулировку, — сведены к фактам; образцы фраз в `AI_RULES` и описаниях — с дефисом; значение по умолчанию `ai.seasonNotes`. Комментарии кода не трогаются. Защиты в коде «заменять — и – в ответе бота» нет (решение координатора по слову владельца): вместо неё — проверка `ai-eval` `long_dash` во всех диалогах.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-25` от `main` `dfca93f7` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», массовые замены ожидаемых строк в тестах — скриптами шагов), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Список клиенту (`offer-list.ts`) | «№1 12.01 — 7 ночей — 950 USD», «🛏 2 взрослых: Standard Room, BB — 1 000 USD», «№1 Sea Star 4★ — Аланья», «питание — у каждого варианта своё», «(в отеле 5 ночей — перелёт ночной)», «дешевле без питания — 4 051 USD», «отели под запрос — наличие подтвердит менеджер» | То же с « - » |
| `HOTEL_ON_REQUEST` (`ai-format.ts`; строка списка и слова модели) | «отель под запрос — менеджер подтвердит» | «отель под запрос - менеджер подтвердит» |
| Ответ клиенту, когда промпт `service.handoff` не прочитан (`HANDOFF_FALLBACK_TEXT`) | «…передан менеджеру — он скоро напишет…» | «…передан менеджеру - он скоро напишет…» |
| Подпись фото номера (`send_hotel_photos`) | «Sunny Bay Resort 4* — Deluxe Room» | «Sunny Bay Resort 4* - Deluxe Room» |
| `ai.packageIncludes.list` по умолчанию (строка списка) | «🚗 групповой трансфер аэропорт–отель–аэропорт» | «аэропорт-отель-аэропорт» (поле `model` — для модели, не меняется) |
| `DESTINATION_STOPPED` | «Скажи клиенту одной короткой строкой, что сейчас его не продаём…» | Факты: «временно не продаётся», причина — только словами `reason`, другие направления даёт `suggest_destinations`; как сказать — промпт |
| `send_hotel_photos` → `none` с `room` | То же сообщение, что без номера: «Фото этого отеля нет: скажи об этом одной строкой…» | `room` в ответе и факт «Фото нет ни этого номера, ни отеля: сведений об отеле нет. Ссылка на отель… уже стоит в списке клиента» |
| `AI_RULES` (фото) и описание `send_hotel_photos` | «none — фото нет» | «none — фото нет ни отеля, ни номера» |
| Описание `suggest_destinations` | «неудобный перелёт — скажи об этом»; «неудобства из неё… называй клиенту сразу» | «когда говорить о неудобствах — в правилах продаж»; «когда называть клиенту неудобства из неё… — сказано в ней и в правилах продаж» |
| Образцы фраз (`AI_RULES`, `search_tours`, `find_hotel_tours`, `choose_direction`) | «05.01–12.01», «… — на <cheaper_by> дешевле…», «1–9 мая», «ближайшие даты — …», «direction — от price_from», «12-го обратно — верно?» | С дефисом |
| `ai.seasonNotes` по умолчанию | «…рано утром — предупреждай, что первый и последний дни отдыха теряются»; «Ноябрь–апрель», «Египет — …» | «…рано утром - первый и последний дни отдыха теряются. Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори.»; дефисы |
| Промпты (миграция **0064**) | `system.style` v2: «со знаком „— “», «Эмодзи — не больше одного»; `system.channel.instagram` v1: «со знаком „— “»; длинные тире во всех | Новая версия **каждого** действующего промпта, где есть «—» или «–»: они заменены на «-» (любой текст, и администратора); `system.style` — без строки об эмодзи и с блоком «Тон, смайлики и тире»; `system.sales` — с блоком «Отказ, неудобства направления и фото» |
| `ai-eval` | — | Нарушение `long_dash` во всех диалогах (длинное или среднее тире в ответе или списке); `ru-126-stopped-soft` (Египет в январе: смягчение, `suggest_destinations`, не «Египет сейчас не продаём.»); `ru-127-photo-none-room` (`none` на фото номера: не предлагает фото отеля, ссылка или менеджер); образцы `ru-27`, `ky-05`, `ig-01` — пункты «- » |

**Не меняется.** Отбор и цены списка; `AI_RULES` о манере (только факт «ни отеля, ни номера» и дефисы образцов); тексты для модели, которые она пересказывает своими словами (`lost_days`, `includes`, `package_items`, `availability`, `room_choice`) — правило дефиса для ответа в `system.style`; заметки менеджеру (`roomsNote`, системные заметки диалога); комментарии кода; старые миграции.

## Решения автора

1. Длинное и среднее тире заменяются во **всех** действующих промптах одной миграцией по символам (`replace(…, '—', '-')`, `replace(…, '–', '-')`), а не по фразам: безопасно для любого текста на сервере (в том числе изменённого в админке) и повторный запуск ничего не меняет. На чистой базе новые версии получают 8 промптов из 10 (кроме `system.agency` и `service.after_lead`, в которых тире нет). Правило в самом промпте не пишет символы тире («длинное и среднее тире не пиши») — иначе миграция заменила бы и их.
2. `system.style`: строка «Эмодзи — не больше одного…» убирается заменой по фразе (как 0059: нет фразы — ничего), правило смайликов — в блоке. Строки «тепло», «ничего не расхваливай» не меняются: блок уточняет их («„Ничего не расхваливай“ значит не придумывай достоинств…»). Образец «Так нельзя / Так нужно» — в конце блока, чтобы строки образца не смешались с пунктами.
3. Правила «направление на стопе — мягко и сразу другие», «неудобства — не в перечне направлений, а когда клиент выбрал направление», «после `none` фото отеля не предлагай, ссылка из списка или менеджер» — в блоке `system.sales` (там правила продаж и выбора направления); в `AI_RULES` — только факт «ни отеля, ни номера». «В первом ответе не говорить» (из задания) не записано: первый ответ может быть списком Хайнаня, где о днях нужно сказать (`lost_days`).
4. Тексты для модели, которые она пересказывает своими словами (`lost_days`, состав тура, наличие, номер подешевле), не меняются: правило дефиса для ответа — в промпте; иначе часть затронула бы ещё около 30 ожиданий тестов без пользы для клиента. Меняются только образцы фраз в кавычках «…», которые модель повторяет как есть.
5. `long_dash` проверяется в `runAiEval` после `turnViolations` (в порядке `EVAL_VIOLATIONS`, перед `turn_failed`), а не в `turnViolations`: модульные проверки `eval-checks.spec.ts` остаются как есть; ответы-заглушки в тестах `ai-eval*.spec.ts` переписаны с дефисом (скрипт шага), выход инструмента `lost_days` в `ai-eval-flights.spec.ts` — как есть.
6. Для `ru-127` сценарий получил поле `hotelInfo: 'none'` (об отелях диалога ничего не известно): `send_hotel_photos` с `room` отвечает `none`, как в чате 23.11.
7. Старые миграции 0061 и 0059 после 0064 повторно «не узнают» свой текст (заголовок «Один вопрос — один раз» и фразы 0059 теперь с дефисом). В проде миграции не повторяются; тест `prompts-store.int-spec.ts` «run again» больше не запускает 0061 поверх 0064 (записано в тесте), тест 0063 в `migrate.int-spec.ts` идёт до 0063, как тест 0061.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`; админка затронута (подпись нарушения) — `bash scripts/e2e-smoke.sh`.
2. Живая модель, поставщик и сервер не используются.
3. Новые тексты кода и промптов — без «—» и «–».

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/25-tone-dash-emoji.md`, рабочая папка — корень ветки.

---

### Task 1: Тексты, которые код пишет клиенту, — с коротким дефисом

**Files:**
- Create: `apps/api/src/ai/short-dash.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/ai-format.ts`, `apps/api/src/ai/ai-replies.ts`, `apps/api/src/ai/ai-tools.ts`, `packages/contracts/src/settings.ts`; ожидания тестов — `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/ai-format.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/setting-lines.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/short-dash.spec.ts`:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { HOTEL_ON_REQUEST } from './ai-format.js';
import { HANDOFF_FALLBACK_TEXT } from './ai-replies.js';
import { nightsWords, ON_REQUEST_ALL_LINE, ON_REQUEST_LINE, PACKAGE_LINES } from './offer-list.js';

/*
 * The texts the code writes to the customer itself (stage 10, part 25; the owner, 2026-11-23:
 * «короткий дефис вместо длинного тире»): a short hyphen, never a long or a middle dash.
 */

const LONG_DASH = /[—–]/u;

describe('the texts the code writes to the customer (stage 10, part 25)', () => {
  it('have a short hyphen, never a long or a middle dash', () => {
    for (const text of [
      HANDOFF_FALLBACK_TEXT,
      HOTEL_ON_REQUEST,
      ON_REQUEST_LINE,
      ON_REQUEST_ALL_LINE,
      ...PACKAGE_LINES,
      SETTINGS['ai.packageIncludes'].default.list,
      nightsWords(8, 7),
    ]) {
      expect([text, LONG_DASH.test(text)]).toEqual([text, false]);
    }
    expect(HANDOFF_FALLBACK_TEXT).toBe(
      'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
    );
  });
});
```

Ожидания других тестов — скриптом: в `offer-list.spec.ts` каждая строка с «—» или «–», кроме комментариев и заголовков тестов, — это строка списка клиенту (проверено по файлу), в остальных файлах — точные строки с числом вхождений:

```bash
node --input-type=module <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs';
/** Every line of `file` but a comment and a title of a test: — and – made -. */
function shortLines(file) {
  let changed = 0;
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => {
      const code = line.trim();
      if (!/[—–]/u.test(line) || /^(\/\/|\*|\/\*)/u.test(code) || /^(it|describe)\(/u.test(code)) {
        return line;
      }
      changed += 1;
      return line.replace(/[—–]/gu, '-');
    });
  writeFileSync(file, lines.join('\n'));
  console.log(`${file}: ${changed} lines`);
}
/** Each `from` of `file` made `to`; it must be there `count` times. */
function replaceIn(file, pairs) {
  let text = readFileSync(file, 'utf8');
  for (const [from, to, count] of pairs) {
    const found = text.split(from).length - 1;
    if (found !== count) throw new Error(`${file}: «${from}» ${found} times, not ${count}`);
    text = text.replaceAll(from, to);
  }
  writeFileSync(file, text);
  console.log(`${file}: ${pairs.length} replaced`);
}
const ON_REQUEST = ['отель под запрос — менеджер подтвердит', 'отель под запрос - менеджер подтвердит'];
const TRANSFER = ['аэропорт–отель–аэропорт', 'аэропорт-отель-аэропорт'];
shortLines('apps/api/src/ai/offer-list.spec.ts');
replaceIn('apps/api/src/ai/ai-format.spec.ts', [[...ON_REQUEST, 3]]);
replaceIn('apps/api/src/ai/ai-list-flights.spec.ts', [[...ON_REQUEST, 2], [...TRANSFER, 1]]);
replaceIn('apps/api/src/ai/settings-in-texts.spec.ts', [
  [...TRANSFER, 1],
  ['№1 Sea Star 4★ — Аланья', '№1 Sea Star 4★ - Аланья', 1],
]);
replaceIn('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', [
  ['Sunny Bay Resort 4* — Deluxe Room', 'Sunny Bay Resort 4* - Deluxe Room', 1],
]);
replaceIn('apps/api/src/ai/ai-tools.spec.ts', [
  [
    'дешевле без отдельной кровати ребёнку — 2 349 USD',
    'дешевле без отдельной кровати ребёнку - 2 349 USD',
    2,
  ],
]);
replaceIn('apps/api/test/ai-tools.int-spec.ts', [
  ['дешевле без отдельной кровати ребёнку — 700 USD', 'дешевле без отдельной кровати ребёнку - 700 USD', 2],
]);
replaceIn('apps/api/src/ai/eval/eval-scenarios.ts', [
  ['🏨 отель под запрос — менеджер подтвердит', '🏨 отель под запрос - менеджер подтвердит', 1],
]);
replaceIn('packages/contracts/src/settings.spec.ts', [[...TRANSFER, 1]]);
replaceIn('packages/contracts/src/setting-lines.spec.ts', [[...TRANSFER, 1]]);
EOF
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все файлы падают (код пишет «—»).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
const MEALS_DIFFER = '🍽️ питание — у каждого варианта своё, указано в его строке';
```

Стало:

```ts
const MEALS_DIFFER = '🍽️ питание - у каждого варианта своё, указано в его строке';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    : `${tour} (в отеле ${hotelNights} ${plural(hotelNights, 'ночь', 'ночи', 'ночей')} — перелёт ночной)`;
```

Стало:

```ts
    : `${tour} (в отеле ${hotelNights} ${plural(hotelNights, 'ночь', 'ночи', 'ночей')} - перелёт ночной)`;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  return `${ROOM_MARK} ${partyWords(part.adults, part.childrenAges)}: ${stay} — ${formatMoney(part.price, part.currency)}`;
```

Стало:

```ts
  return `${ROOM_MARK} ${partyWords(part.adults, part.childrenAges)}: ${stay} - ${formatMoney(part.price, part.currency)}`;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      `${offerLabel(offer.index)} ${when.join(', ')} — ${stay} — ${formatMoney(offer.price, offer.currency)}`,
```

Стало:

```ts
      `${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${formatMoney(offer.price, offer.currency)}`,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      return `${ROOM_MARK} ${part.adults} взр.${kids}: ${stay.join(', ')} — ${formatMoney(part.price, part.currency)}`;
```

Стало:

```ts
      return `${ROOM_MARK} ${part.adults} взр.${kids}: ${stay.join(', ')} - ${formatMoney(part.price, part.currency)}`;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${resortWords(resort, texts)}`}`,
```

Стало:

```ts
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` - ${resortWords(resort, texts)}`}`,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
export const ON_REQUEST_ALL_LINE = '🏨 отели под запрос — наличие подтвердит менеджер';
```

Стало:

```ts
export const ON_REQUEST_ALL_LINE = '🏨 отели под запрос - наличие подтвердит менеджер';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    said.push(`дешевле ${what} — ${formatMoney(cheaper.price, cheaper.currency)}`);
```

Стало:

```ts
    said.push(`дешевле ${what} - ${formatMoney(cheaper.price, cheaper.currency)}`);
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
export const HOTEL_ON_REQUEST = 'отель под запрос — менеджер подтвердит';
```

Стало:

```ts
export const HOTEL_ON_REQUEST = 'отель под запрос - менеджер подтвердит';
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру — он скоро напишет вам здесь.';
```

Стало:

```ts
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          `${hotelNameForAi(offer.hotelName)}${offer.stars === null ? '' : ` ${offer.stars}*`}${room === undefined ? '' : ` — ${room.name}`}`,
```

Стало:

```ts
          `${hotelNameForAi(offer.hotelName)}${offer.stars === null ? '' : ` ${offer.stars}*`}${room === undefined ? '' : ` - ${room.name}`}`,
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
      list: '🚗 групповой трансфер аэропорт–отель–аэропорт\n➕ медицинская страховка',
```

Стало:

```ts
      list: '🚗 групповой трансфер аэропорт-отель-аэропорт\n➕ медицинская страховка',
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-replies.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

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
git add -A apps/api packages/contracts
git commit -m "feat(ai): the texts the code writes to the customer with a short hyphen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Сообщения инструментов — факты; образцы фраз — с дефисом; сезоны Хайнаня

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `packages/contracts/src/settings.ts`; тесты — `apps/api/src/ai/short-dash.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-destinations-tool.spec.ts`, `apps/api/src/ai/ai-trip-dates.spec.ts`, `apps/api/src/ai/ai-hotel-search-tool.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток `AI_RULES`), `packages/contracts/src/settings.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { HOTEL_ON_REQUEST } from './ai-format.js';
```

Стало:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { HOTEL_ON_REQUEST } from './ai-format.js';
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
    expect(HANDOFF_FALLBACK_TEXT).toBe(
      'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
    );
  });
});
```

Стало:

```ts
    expect(HANDOFF_FALLBACK_TEXT).toBe(
      'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
    );
  });

  it('gives the model the samples of phrases it repeats with a short hyphen', () => {
    expect(AI_RULES).toContain('(«05.01-12.01, 7 ночей»)');
    expect(AI_RULES).toContain(
      '«<дата> (<nights> ночей) туры от <price> - на <cheaper_by> дешевле, чем на вашу дату»',
    );
    expect(AI_RULES).toContain('(«На майские, 1-9 мая, нашлись варианты…»)');
  });

  it('tells of the lost days of Hainan when the customer chose it, not in the list of the directions', () => {
    const notes = SETTINGS['ai.seasonNotes'].default.notes;

    expect(LONG_DASH.test(notes)).toBe(false);
    expect(notes).toContain(
      'Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори.',
    );
    expect(notes).not.toContain('предупреждай');
  });
});
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
  it('sends nothing for a room the page does not name either', async () => {
```

Стало:

```ts
  it('tells the model of a room of a hotel nothing is known of: no photos of the room, none of the hotel (stage 10, part 25)', async () => {
    const result = await send(toolsWith({ status: 'none' }), '№1', 'Superior room (TWIN) / DBL');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'none', room: 'Superior room (TWIN) / DBL' });
    expect(String(result.output['message'])).toContain('Фото нет ни этого номера, ни отеля');
    expect(String(result.output['message'])).toContain(
      'Ссылка на отель, если она есть, уже стоит в списке клиента',
    );
    // Facts only: how to say it is the prompt's (the owner, 2026-11-23).
    expect(String(result.output['message'])).not.toContain('скажи');
    const hotel = await send(toolsWith({ status: 'none' }));
    expect(hotel.output).not.toHaveProperty('room');
    const description = toolsWith(FOUND).definitions.find(
      (one) => one.name === 'send_hotel_photos',
    )!.description;
    expect(description).toContain('none — фото нет ни отеля, ни номера');
    expect(AI_RULES).toContain('none — фото нет ни отеля, ни номера: скажи об этом одной строкой');
  });

  it('sends nothing for a room the page does not name either', async () => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(result.output['message']).toContain('сейчас его не продаём');
```

Стало:

```ts
    // Facts only: how to say it is the prompt's (stage 10, part 25; the owner, 2026-11-23).
    expect(result.output['message']).toContain('сейчас временно не продаётся');
    expect(result.output['message']).toContain('suggest_destinations');
    expect(result.output['message']).not.toContain('одной короткой строкой');
```

#### Правка `apps/api/src/ai/ai-destinations-tool.spec.ts`

Было:

```ts
    expect(definition).toContain('season_notes — справка турфирмы о сезонах и рейсах');
```

Стало:

```ts
    expect(definition).toContain('season_notes — справка турфирмы о сезонах и рейсах');
    // The drawbacks of a direction not in the list of the directions (stage 10, part 25): when to
    // name them — the notes and the sales' prompt.
    expect(definition).not.toContain('называй клиенту сразу');
    expect(definition).toContain('когда называть клиенту неудобства из неё');
    expect(definition).toContain('когда говорить о неудобствах — в правилах продаж');
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 19: the levels of price to choose without a budget; part 22: the ages taken by assumption — by the sales.
    ).toBe('c15deec1552b59b944d10412a1ab454eeb989b3cc2f090eeefd2e96db047eeee');
```

Стало:

```ts
      // part 19: the levels of price to choose without a budget; part 22: the ages taken by assumption — by the sales;
      // part 25: the samples with a short hyphen, none of the photos — of the hotel and the room.
    ).toBe('3ce9227457b6d8d21ff7e46ca0bc78d20587c2e3c4b56dbd8cbd274756e51e89');
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
const SEASON_NOTES = `Ноябрь–апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март–август: Вьетнам (Нячанг, Дананг).
Весна–осень: Турция.
Осень–весна: Египет — сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром — предупреждай, что первый и последний дни отдыха теряются. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека — с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый — в первую очередь предлагай готовые турпакеты на блочных местах.`;
```

Стало:

```ts
const SEASON_NOTES = `Ноябрь-апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март-август: Вьетнам (Нячанг, Дананг).
Весна-осень: Турция.
Осень-весна: Египет - сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром - первый и последний дни отдыха теряются. Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека - с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый - в первую очередь предлагай готовые турпакеты на блочных местах.`;
```

Ожидания образцов — скриптом:

```bash
node --input-type=module <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs';
/** Each `from` of `file` made `to`; it must be there `count` times. */
function replaceIn(file, pairs) {
  let text = readFileSync(file, 'utf8');
  for (const [from, to, count] of pairs) {
    const found = text.split(from).length - 1;
    if (found !== count) throw new Error(`${file}: «${from}» ${found} times, not ${count}`);
    text = text.replaceAll(from, to);
  }
  writeFileSync(file, text);
  console.log(`${file}: ${pairs.length} replaced`);
}
replaceIn('apps/api/src/ai/ai-trip-dates.spec.ts', [
  ['две даты без ночей («05.01–12.01»', 'две даты без ночей («05.01-12.01»', 1],
  ['(«5-го вылет, 12-го обратно — верно?»)', '(«5-го вылет, 12-го обратно - верно?»)', 1],
]);
replaceIn('apps/api/src/ai/ai-hotel-search-tool.spec.ts', [
  ['«На ваши даты мест нет, ближайшие даты — …»', '«На ваши даты мест нет, ближайшие даты - …»', 1],
]);
EOF
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts packages/contracts/src/settings.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все файлы падают (новые тексты ещё не в коде).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What the model is told of a direction not sold now (stage 6, part 5l). */
const DESTINATION_STOPPED =
  'Это направление сейчас не продаётся: не ищи его и не предлагай. Скажи клиенту одной короткой строкой, что сейчас его не продаём; причину называй только словами reason, без сумм, возраста и условий въезда. Предложи другие направления (suggest_destinations).';
```

Стало:

```ts
/**
 * What the model is told of a direction not sold now (stage 6, part 5l): facts only since stage 10,
 * part 25 (the agency's task 5 of 23.11: «Египет сейчас не продаём.» was the code's words; the
 * owner: the manner — by the prompts, the sales' block «Отказ, неудобства направления и фото»).
 */
const DESTINATION_STOPPED =
  'Это направление сейчас временно не продаётся: не ищи его и не предлагай. Причину называй только словами reason, без сумм, возраста и условий въезда. Другие направления, которые продаются, даёт suggest_destinations.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What the model is told when nothing is known of a hotel beyond the offer (stage 6, part 5l). */
```

Стало:

```ts
/**
 * What the model is told when the photos of a room are asked of a hotel nothing is known of
 * (stage 10, part 25; the agency's task 2 of 23.11: the bot offered the photos of the hotel, there
 * were none): facts only, how to say it — the sales' prompt.
 */
const NO_PHOTOS_OF_ROOM =
  'Фото нет ни этого номера, ни отеля: сведений об отеле нет. Ссылка на отель, если она есть, уже стоит в списке клиента под этим вариантом; get_offer_details ради неё не нужен.';
/** What the model is told when nothing is known of a hotel beyond the offer (stage 6, part 5l). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        if (urls.length === 0) {
          return {
            output: {
              status: 'none',
              message:
                'Фото этого отеля нет: скажи об этом одной строкой. Ссылка на отель, если она есть, уже стоит в списке клиента под этим вариантом — не повторяй её и ради неё get_offer_details не вызывай; дай её, только если клиент сам попросит ссылку.',
            },
          };
        }
```

Стало:

```ts
        if (urls.length === 0) {
          // A room asked of a hotel nothing is known of (stage 10, part 25): none of either.
          return {
            output:
              wanted === null
                ? {
                    status: 'none',
                    message:
                      'Фото этого отеля нет: скажи об этом одной строкой. Ссылка на отель, если она есть, уже стоит в списке клиента под этим вариантом — не повторяй её и ради неё get_offer_details не вызывай; дай её, только если клиент сам попросит ссылку.',
                  }
                : { status: 'none', room: plain(wanted, 60), message: NO_PHOTOS_OF_ROOM },
          };
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
links — отправка фото выключена, можно дать одну-две ссылки из photos простым адресом; none — фото нет: ссылку на отель
```

Стало:

```ts
links — отправка фото выключена, можно дать одну-две ссылки из photos простым адресом; none — фото нет ни отеля, ни номера: ссылку на отель
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
agency_notes — справка турфирмы о направлениях, визах и сезонах: учитывай её (нужна виза, направление закрыто, неудобный перелёт — скажи об этом); погоду сезона называй по общим знаниям о климате.
```

Стало:

```ts
agency_notes — справка турфирмы о направлениях, визах и сезонах: учитывай её (нужна виза, направление закрыто, неудобный перелёт; когда говорить о неудобствах — в правилах продаж); погоду сезона называй по общим знаниям о климате.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
season_notes — справка турфирмы о сезонах и рейсах: советуй по ней в первую очередь, а неудобства из неё (неудобный перелёт, пересадка, стоп) называй клиенту сразу.
```

Стало:

```ts
season_notes — справка турфирмы о сезонах и рейсах: советуй по ней в первую очередь; когда называть клиенту неудобства из неё (неудобный перелёт, пересадка) — сказано в ней и в правилах продаж.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
(«На ваши даты мест нет, ближайшие даты — …»)
```

Стало:

```ts
(«На ваши даты мест нет, ближайшие даты - …»)
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
«direction — от price_from»
```

Стало:

```ts
«direction - от price_from»
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
две даты без ночей («05.01–12.01»
```

Стало:

```ts
две даты без ночей («05.01-12.01»
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
(«5-го вылет, 12-го обратно — верно?»)
```

Стало:

```ts
(«5-го вылет, 12-го обратно - верно?»)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
(«05.01–12.01, 7 ночей»)
```

Стало:

```ts
(«05.01-12.01, 7 ночей»)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
«<дата> (<nights> ночей) туры от <price> — на <cheaper_by> дешевле, чем на вашу дату»
```

Стало:

```ts
«<дата> (<nights> ночей) туры от <price> - на <cheaper_by> дешевле, чем на вашу дату»
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
(«На майские, 1–9 мая, нашлись варианты…»)
```

Стало:

```ts
(«На майские, 1-9 мая, нашлись варианты…»)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
none — фото нет: скажи об этом одной строкой;
```

Стало:

```ts
none — фото нет ни отеля, ни номера: скажи об этом одной строкой;
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
      notes: `Ноябрь–апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март–август: Вьетнам (Нячанг, Дананг).
Весна–осень: Турция.
Осень–весна: Египет — сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром — предупреждай, что первый и последний дни отдыха теряются. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека — с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый — в первую очередь предлагай готовые турпакеты на блочных местах.`,
```

Стало:

```ts
      // Stage 10, part 25 (the agency's task 5 of 23.11): the lost days of Hainan — when the
      // customer chose it, not in the list of the directions; short hyphens.
      notes: `Ноябрь-апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март-август: Вьетнам (Нячанг, Дананг).
Весна-осень: Турция.
Осень-весна: Египет - сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром - первый и последний дни отдыха теряются. Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека - с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый - в первую очередь предлагай готовые турпакеты на блочных местах.`,
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-list-flights.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api packages/contracts
git commit -m "feat(ai): the tools tell the facts of a direction stopped and of a room without photos, the samples with a short hyphen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Промпты — тон, смайлики, короткий дефис, отказ и фото (миграция 0064)

**Files:**
- Create: `apps/api/drizzle/0064_tone_short_dash.sql`, `apps/api/drizzle/meta/0064_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/prompts-edit-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/photo-tables.int-spec.ts`, `apps/api/test/voice-tables.int-spec.ts`, `apps/api/test/prompts-store-outage.int-spec.ts`

Активные версии после 0064 на чистой базе: `system.agency` 1, `system.role` 4, `system.sales` 9, `system.handoff` 2, `system.style` 3, `system.channel.whatsapp` 5, `system.channel.instagram` 2, `service.greeting` 3, `service.handoff` 2, `service.after_lead` 2.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
  SALES_NO_BUDGET,
  STYLE_ADDITION,
} from './prompt-additions.js';
```

Стало:

```ts
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
  SALES_NO_BUDGET,
  SALES_TONE,
  STYLE_ADDITION,
  STYLE_EMOJI_LINE,
  STYLE_TONE,
} from './prompt-additions.js';
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0063 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0063_sales_dates_airline.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0063 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0063_sales_dates_airline.sql'),
  'utf8',
);
const MIGRATION_0064 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0064_tone_short_dash.sql'),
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
  it('makes the dashes short and adds the tone to the style and the sales by migration 0064, word for word (stage 10, part 25)', () => {
    const [style] = STYLE_TONE.split('\n');
    const [sales] = SALES_TONE.split('\n');
    expect(quotedIn(MIGRATION_0064)).toEqual([
      STYLE_EMOJI_LINE,
      '',
      style,
      STYLE_TONE,
      sales,
      SALES_TONE,
    ]);
    expect(MIGRATION_0064).toContain(`'—', '-'), '–', '-') AS "content"`);
    expect(STYLE_EMOJI_LINE).toBe('\nЭмодзи — не больше одного на сообщение, можно без них.');
    for (const block of [STYLE_TONE, SALES_TONE]) {
      // The migration would make them short too: none in the blocks, the rule names them by words.
      expect(block).not.toMatch(/[—–]/u);
      for (const line of block.split('\n').slice(1)) {
        // The lines of the sample «Так нужно» are a reply, not items.
        expect([line, line.startsWith('- ') || /^(?:К сожалению|Зато)/u.test(line)]).toEqual([
          line,
          true,
        ]);
      }
      // A block of its own: no block before has its first line.
      for (const before of [
        SALES_ADDITION,
        STYLE_ADDITION,
        ROLE_ADDITION,
        HANDOFF_PROMPT,
        SALES_FLEXIBILITY,
        SALES_DATES_AIRLINE,
      ]) {
        expect(before).not.toContain(block.split('\n')[0]);
      }
    }
    expect(STYLE_TONE).toContain('приветливо и мягко, как доброжелательный менеджер, но конкретно');
    expect(STYLE_TONE).toContain('Смайлики ставь к месту, 1-3 на сообщение');
    expect(STYLE_TONE).toContain('Длинное и среднее тире не пиши нигде');
    expect(STYLE_TONE).toContain(
      'Так нужно:\nК сожалению, туры в Египет сейчас временно не продаём 🙏\nЗато на январь есть отличные варианты:',
    );
    expect(SALES_TONE).toContain(
      'в том же ответе предложи другие направления: вызови suggest_destinations',
    );
    expect(SALES_TONE).toContain('в перечне направлений не называй');
    expect(SALES_TONE).toContain('фото отеля не предлагай');
    // AI_RULES keeps the facts (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).not.toContain('фото отеля не предлагай');
    expect(AI_RULES).not.toContain('Смайлики');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
import { SALES_DATES_AIRLINE, SALES_FLEXIBILITY } from '../src/ai/prompt-additions.js';
```

Стало:

```ts
import {
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
  SALES_TONE,
  STYLE_EMOJI_LINE,
  STYLE_TONE,
} from '../src/ai/prompt-additions.js';
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(prompts).toEqual([
      { key: 'service.after_lead', version: 1, active: false },
      { key: 'service.after_lead', version: 2, active: true },
      { key: 'service.greeting', version: 1, active: false },
      { key: 'service.greeting', version: 2, active: true },
      { key: 'service.handoff', version: 1, active: true },
      { key: 'system.agency', version: 1, active: true },
      { key: 'system.channel.instagram', version: 1, active: true },
      { key: 'system.channel.whatsapp', version: 1, active: false },
      { key: 'system.channel.whatsapp', version: 2, active: false },
      { key: 'system.channel.whatsapp', version: 3, active: false },
      { key: 'system.channel.whatsapp', version: 4, active: true },
      // Migration 0058 (stage 10, part 12): the first version of the prompt of the handoff.
      { key: 'system.handoff', version: 1, active: true },
      { key: 'system.role', version: 1, active: false },
      { key: 'system.role', version: 2, active: false },
      // Migration 0058: the active text and the topics it does not discuss.
      { key: 'system.role', version: 3, active: true },
```

Стало:

```ts
    // Migration 0064 (stage 10, part 25): a version of every prompt with a long dash in it.
    expect(prompts).toEqual([
      { key: 'service.after_lead', version: 1, active: false },
      { key: 'service.after_lead', version: 2, active: true },
      { key: 'service.greeting', version: 1, active: false },
      { key: 'service.greeting', version: 2, active: false },
      { key: 'service.greeting', version: 3, active: true },
      { key: 'service.handoff', version: 1, active: false },
      { key: 'service.handoff', version: 2, active: true },
      { key: 'system.agency', version: 1, active: true },
      { key: 'system.channel.instagram', version: 1, active: false },
      { key: 'system.channel.instagram', version: 2, active: true },
      { key: 'system.channel.whatsapp', version: 1, active: false },
      { key: 'system.channel.whatsapp', version: 2, active: false },
      { key: 'system.channel.whatsapp', version: 3, active: false },
      { key: 'system.channel.whatsapp', version: 4, active: false },
      { key: 'system.channel.whatsapp', version: 5, active: true },
      // Migration 0058 (stage 10, part 12): the first version of the prompt of the handoff.
      { key: 'system.handoff', version: 1, active: false },
      { key: 'system.handoff', version: 2, active: true },
      { key: 'system.role', version: 1, active: false },
      { key: 'system.role', version: 2, active: false },
      // Migration 0058: the active text and the topics it does not discuss.
      { key: 'system.role', version: 3, active: false },
      { key: 'system.role', version: 4, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0063 (stage 10, part 24): the dates and the airline of the list.
      { key: 'system.sales', version: 8, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
```

Стало:

```ts
      // Migration 0063 (stage 10, part 24): the dates and the airline of the list.
      { key: 'system.sales', version: 8, active: false },
      // Migration 0064 (stage 10, part 25): the refusal, the drawbacks of a direction, the photos.
      { key: 'system.sales', version: 9, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: false },
      // Migration 0064: the tone, the emoji and the short hyphen.
      { key: 'system.style', version: 3, active: true },
    ]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

Стало:

```ts
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063),
    // the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

Стало:

```ts
    // 23 (0062), the dates and the airline of part 24 (0063), the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0060, one question once of part 22 (0061), the refused pages of part 23 (0062) and the dates
    // and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 4 });
```

Стало:

```ts
    // 0060, one question once of part 22 (0061), the refused pages of part 23 (0062), the dates
    // and the airline of part 24 (0063) and the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0062 and the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
```

Стало:

```ts
    // 0062, the dates and the airline of part 24 (0063) and the tone of part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 3 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // refused pages of part 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 13 });
```

Стало:

```ts
    // refused pages of part 23 (0062), the dates and the airline of part 24 (0063), the tone of
    // part 25 (0064).
    expect(await runMigrations(url)).toEqual({ applied: 14 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0063 (stage 10, part 24): that text and the block «Даты и авиакомпания списка».
      { version: 12, active: true },
    ]);
    expect(sales.at(-6)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-4)!
        .content.startsWith(
          `${sales.at(-5)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-4)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-2)!.content).toBe(`${sales.at(-3)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-1)!.content).toBe(`${sales.at(-2)!.content}\n\n${SALES_DATES_AIRLINE}`);
```

Стало:

```ts
      // 0063 (stage 10, part 24): that text and the block «Даты и авиакомпания списка».
      { version: 12, active: false },
      // 0064 (stage 10, part 25): that text with short dashes and the block of the refusal.
      { version: 13, active: true },
    ]);
    expect(sales.at(-7)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-5)!
        .content.startsWith(
          `${sales.at(-6)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-5)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-3)!.content).toBe(`${sales.at(-4)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-2)!.content).toBe(`${sales.at(-3)!.content}\n\n${SALES_DATES_AIRLINE}`);
    expect(sales.at(-1)!.content).toBe(
      `${sales.at(-2)!.content}\n\n${SALES_TONE}`.replace(/[—–]/gu, '-'),
    );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 3, 'Свой стиль', true)",
      );
```

Стало:

```ts
      // The style's third version is of 0064 (stage 10, part 25).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 4, 'Свой стиль', true)",
      );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(rows.map(({ key, version, active }) => `${key} ${version} ${active}`)).toEqual([
      'system.handoff 1 true',
      'system.sales 1 false',
      'system.sales 2 false',
      'system.sales 3 false',
      'system.sales 4 false',
      'system.sales 5 false',
      'system.sales 6 false',
      'system.sales 7 false',
      'system.sales 8 true',
      'system.style 1 false',
      'system.style 2 false',
      'system.style 3 false',
      'system.style 4 true',
    ]);
```

Стало:

```ts
    expect(rows.map(({ key, version, active }) => `${key} ${version} ${active}`)).toEqual([
      'system.handoff 1 false',
      'system.handoff 2 true',
      'system.sales 1 false',
      'system.sales 2 false',
      'system.sales 3 false',
      'system.sales 4 false',
      'system.sales 5 false',
      'system.sales 6 false',
      'system.sales 7 false',
      'system.sales 8 false',
      'system.sales 9 true',
      'system.style 1 false',
      'system.style 2 false',
      'system.style 3 false',
      'system.style 4 false',
      'system.style 5 true',
    ]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const of0061 = (await sales()).at(-1)!;
    expect(of0061).toMatchObject({ version: 7, active: true });

    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect((await sales()).slice(-2)).toEqual([
```

Стало:

```ts
    const of0061 = (await sales()).at(-1)!;
    expect(of0061).toMatchObject({ version: 7, active: true });

    // 0063 alone: the versions of the sales after it are of 0064 (stage 10, part 25).
    const upTo0063 = await migrationsUpTo('0063_sales_dates_airline');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0063.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0063.remove();
    }
    expect((await sales()).slice(-2)).toEqual([
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).slice(-2)).toEqual([
      { version: 9, active: false, content: 'Свои правила продаж.' },
      { version: 10, active: true, content: `Свои правила продаж.\n\n${SALES_DATES_AIRLINE}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).slice(-2)).toEqual([
      { version: 9, active: false, content: 'Свои правила продаж.' },
      { version: 10, active: true, content: `Свои правила продаж.\n\n${SALES_DATES_AIRLINE}` },
    ]);
  });

  it('makes the dashes of every active prompt short and adds the tone once: 0064 run again changes nothing, an owner’s texts get it too (stage 10, part 25)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0063_sales_dates_airline');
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
    const count = async () =>
      (await query<{ count: string }>(url, 'SELECT count(*) AS count FROM prompts'))[0]!.count;
    const of0063 = await active();

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    const short = (text: string) => text.replace(/[—–]/gu, '-');
    const expected = of0063.map(({ key, version, content }) => {
      const text = short(
        key === 'system.style'
          ? `${content.replace(STYLE_EMOJI_LINE, '')}\n\n${STYLE_TONE}`
          : key === 'system.sales'
            ? `${content}\n\n${SALES_TONE}`
            : content,
      );
      return text === content
        ? { key, version, content }
        : { key, version: version + 1, content: text };
    });
    expect(await active()).toEqual(expected);
    // Every prompt but the agency's rules and the text after a lead had a long dash.
    expect(
      expected
        .filter((row, at) => row.version !== of0063[at]!.version)
        .map((row) => row.key)
        .sort(),
    ).toEqual([
      'service.greeting',
      'service.handoff',
      'system.channel.instagram',
      'system.channel.whatsapp',
      'system.handoff',
      'system.role',
      'system.sales',
      'system.style',
    ]);
    for (const row of await active()) expect(row.content).not.toMatch(/[—–]/u);
    expect(expected.find((row) => row.key === 'system.style')!.content).not.toContain('Эмодзи');
    expect(expected.find((row) => row.key === 'system.channel.instagram')!.content).toContain(
      'короткими пунктами со знаком «- »',
    );

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0064_tone_short_dash.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0064 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const rows = await count();
      await run0064();
      expect(await count()).toBe(rows);
      // An administrator's texts: the dashes short, the style without its line of the emoji, the
      // blocks at the end.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.style', 'system.sales', 'system.agency')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, $1, true), ('system.sales', 20, 'Свои правила продаж.', true), ('system.agency', 10, 'Офис — в Бишкеке, 9–18.', true)",
        [`Свой стиль — коротко.${STYLE_EMOJI_LINE}`],
      );
      await run0064();
      await run0064();
    } finally {
      await client.end();
    }
    expect(
      (await active()).filter((row) =>
        ['system.agency', 'system.sales', 'system.style'].includes(row.key),
      ),
    ).toEqual([
      { key: 'system.agency', version: 11, content: 'Офис - в Бишкеке, 9-18.' },
      { key: 'system.sales', version: 21, content: `Свои правила продаж.\n\n${SALES_TONE}` },
      { key: 'system.style', version: 11, content: `Свой стиль - коротко.\n\n${STYLE_TONE}` },
    ]);
  });
});
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0061; part 23: 0062; part 24: 0063).
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

Стало:

```ts
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064).
    expect(await runMigrations(url)).toEqual({ applied: 19 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0063 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list).
    expect(reopened).toBe(24);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 24 });
```

Стало:

```ts
    // 0040 to 0064 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list; part 25: the tone and the short dashes).
    expect(reopened).toBe(25);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 25 });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 24: the dates and the airline of the list.
  const run0063 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0063_sales_dates_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 24: the dates and the airline of the list.
  const run0063 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0063_sales_dates_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 25: the tone, the short dashes of every prompt.
  const run0064 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0064_tone_short_dash.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh; 0063
      // (part 24): the eighth.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 8
            : 4
          : key === 'system.role'
            ? 3
            : ['service.after_lead', 'service.greeting', 'system.style'].includes(key)
              ? 2
              : 1,
      );
```

Стало:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh; 0063
      // (part 24): the eighth. Migration 0064 (part 25): a version of every prompt with a long dash.
      expect([key, prompt.version]).toEqual([
        key,
        {
          'system.agency': 1,
          'system.role': 4,
          'system.sales': 9,
          'system.handoff': 2,
          'system.style': 3,
          'system.channel.whatsapp': 5,
          'system.channel.instagram': 2,
          'service.greeting': 3,
          'service.handoff': 2,
          'service.after_lead': 2,
        }[key],
      ]);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.style')?.content).toContain(
      'Каждое предложение — с новой строки: два предложения в одну строку не пиши.',
    );
```

Стало:

```ts
    // Migration 0064 (stage 10, part 25): short dashes.
    expect(active.get('system.style')?.content).toContain(
      'Каждое предложение - с новой строки: два предложения в одну строку не пиши.',
    );
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
```

Стало:

```ts
    expect(await versionsOf('system.role')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 9, active: true },
      { version: 8, active: false },
      { version: 7, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },
```

Стало:

```ts
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0063();
    expect((await sales()).version).toBe(8);
  });
```

Стало:

```ts
    await run0063();
    expect((await sales()).version).toBe(8);
    await run0064();
    expect((await sales()).version).toBe(9);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
```

Стало:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 9, active: true },
      { version: 8, active: false },
      { version: 7, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // Run again: nothing new.
    await run0056();
    await run0058();
    await run0059();
    await run0061();
    await run0063();
    expect(await versionsOf('system.sales')).toHaveLength(8);
```

Стало:

```ts
    // Run again: nothing new. Not 0061 over 0064: the first line of its block had a long dash,
    // 0064 made it short (stage 10, part 25), and migrations never run again in production.
    await run0056();
    await run0058();
    await run0059();
    await run0063();
    await run0064();
    expect(await versionsOf('system.sales')).toHaveLength(9);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 8);
  });
```

Стало:

```ts
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 9);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(added).toMatchObject({
      key: 'system.role',
      version: 4,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 4, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(8);
```

Стало:

```ts
    expect(added).toMatchObject({
      key: 'system.role',
      version: 5,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 5, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(9);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.role')).toEqual([
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: true },
    ]);
```

Стало:

```ts
    expect(await versionsOf('system.role')).toEqual([
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: true },
    ]);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('service.handoff')).toEqual([{ version: 1, active: true }]);
```

Стало:

```ts
    expect(await versionsOf('service.handoff')).toEqual([
      { version: 2, active: true },
      { version: 1, active: false },
    ]);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have eight versions since migration 0063 (stage 10, part 24).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 10, active: true },
      { version: 9, active: false },
```

Стало:

```ts
    // The sales have nine versions since migration 0064 (stage 10, part 25).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 11, active: true },
      { version: 10, active: false },
      { version: 9, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // Migration 0050 (stage 9, part 1): the role's second version; 0058 (stage 10, part 12): the third.
    expect(role).toMatchObject({ versions: 3, active: { key: 'system.role', version: 3 } });
```

Стало:

```ts
    // Migration 0050 (stage 9, part 1): the role's second version; 0058 (stage 10, part 12): the
    // third; 0064 (part 25): the fourth.
    expect(role).toMatchObject({ versions: 4, active: { key: 'system.role', version: 4 } });
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(PromptVersionSchema.parse(added.json())).toMatchObject({
      key: 'service.handoff',
      version: 2,
      active: true,
      content: 'Передаю ваш вопрос менеджеру.',
      createdBy: admin.manager.name,
    });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(2);
```

Стало:

```ts
    // The second version is of migration 0064 (stage 10, part 25).
    expect(PromptVersionSchema.parse(added.json())).toMatchObject({
      key: 'service.handoff',
      version: 3,
      active: true,
      content: 'Передаю ваш вопрос менеджеру.',
      createdBy: admin.manager.name,
    });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(3);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    const second = PromptVersionSchema.parse(
      (await call('GET', '/prompts/service.handoff/versions/2')).json(),
    );
    expect(second).toMatchObject({ active: false, content: 'Передаю ваш вопрос менеджеру.' });
    const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('prompt '));
    expect(lines.map((entry) => [entry['msg'], entry['key'], entry['version']])).toEqual([
      ['prompt version added', 'service.handoff', 2],
```

Стало:

```ts
    const second = PromptVersionSchema.parse(
      (await call('GET', '/prompts/service.handoff/versions/3')).json(),
    );
    expect(second).toMatchObject({ active: false, content: 'Передаю ваш вопрос менеджеру.' });
    const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('prompt '));
    expect(lines.map((entry) => [entry['msg'], entry['key'], entry['version']])).toEqual([
      ['prompt version added', 'service.handoff', 3],
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.versions.map((version) => version.version)).toEqual(
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 28 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(9);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 8, active: false }),
```

Стало:

```ts
    expect(first.versions.map((version) => version.version)).toEqual(
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 29 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(10);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 9, active: false }),
        expect.objectContaining({ version: 8, active: false }),
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 2 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 3, active: true });

    // The other administrator opened the text at version 2 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 2 },
      other,
    );

    expect(second.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(second.json()).code).toBe(PromptsErrorCode.changed);
    expect(await versionsOf('system.style')).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
```

Стало:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 3 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 4, active: true });

    // The other administrator opened the text at version 3 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 3 },
      other,
    );

    expect(second.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(second.json()).code).toBe(PromptsErrorCode.changed);
    expect(await versionsOf('system.style')).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    expect(refused).toMatchObject({
      key: 'system.style',
      reason: 'PromptConflictError',
      baseVersion: 2,
    });
```

Стало:

```ts
    expect(refused).toMatchObject({
      key: 'system.style',
      reason: 'PromptConflictError',
      baseVersion: 3,
    });
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    const added = await edit('service.handoff', { content: 'Передаю менеджеру.', baseVersion: 1 });
    expect(added.statusCode).toBe(201);
    await app.get(PromptsStore).activate('service.handoff', 1);

    const late = await edit('service.handoff', { content: 'Передаю вас.', baseVersion: 2 });

    expect(late.statusCode).toBe(409);
    expect(await versionsOf('service.handoff')).toEqual([
      [1, true],
      [2, false],
    ]);
```

Стало:

```ts
    // The second version is of migration 0064 (stage 10, part 25).
    const added = await edit('service.handoff', { content: 'Передаю менеджеру.', baseVersion: 2 });
    expect(added.statusCode).toBe(201);
    await app.get(PromptsStore).activate('service.handoff', 1);

    const late = await edit('service.handoff', { content: 'Передаю вас.', baseVersion: 3 });

    expect(late.statusCode).toBe(409);
    expect(await versionsOf('service.handoff')).toEqual([
      [1, true],
      [2, false],
      [3, false],
    ]);
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    const results = await Promise.all([
      edit('system.channel.whatsapp', { content: 'Пиши коротко.', baseVersion: 4 }),
      edit('system.channel.whatsapp', { content: 'Пиши подробно.', baseVersion: 4 }, other),
    ]);

    expect(results.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ]);
```

Стало:

```ts
    // The fifth version is of migration 0064 (stage 10, part 25).
    const results = await Promise.all([
      edit('system.channel.whatsapp', { content: 'Пиши коротко.', baseVersion: 5 }),
      edit('system.channel.whatsapp', { content: 'Пиши подробно.', baseVersion: 5 }, other),
    ]);

    expect(results.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    // The first version and the owner's greeting of migration 0047 (stage 6, part 5l).
    expect((await versionsOf('service.greeting')).length).toBe(2);

    // A tab of the panel opened before the release sends no `baseVersion`.
    const old = await edit('service.greeting', { content: 'Привет!' });

    expect(old.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 3, active: true });
```

Стало:

```ts
    // The first version, the owner's greeting of migration 0047 (stage 6, part 5l) and its short
    // dashes of 0064 (stage 10, part 25).
    expect((await versionsOf('service.greeting')).length).toBe(3);

    // A tab of the panel opened before the release sends no `baseVersion`.
    const old = await edit('service.greeting', { content: 'Привет!' });

    expect(old.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 4, active: true });
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
    expect(first!.promptVersions).toMatchObject({
      // Migration 0058 (stage 10, part 12): the rules of the manner and the sales in the prompts.
      'system.role': 3,
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19), 0061
      // (part 22) and 0063 (part 24).
      'system.sales': 8,
      'system.handoff': 1,
      'system.style': 2,
      'system.channel.whatsapp': 4,
    });
```

Стало:

```ts
    // Migration 0064 (stage 10, part 25): a version of every prompt with a long dash in it.
    expect(first!.promptVersions).toMatchObject({
      // Migration 0058 (stage 10, part 12): the rules of the manner and the sales in the prompts.
      'system.role': 4,
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19), 0061
      // (part 22), 0063 (part 24) and 0064 (part 25).
      'system.sales': 9,
      'system.handoff': 2,
      'system.style': 3,
      'system.channel.whatsapp': 5,
    });
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
    expect(context!.promptVersions['service.greeting']).toBe(2);
```

Стало:

```ts
    // Migration 0064 (stage 10, part 25): the greeting's third version, short dashes.
    expect(context!.promptVersions['service.greeting']).toBe(3);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    expect(role?.version).toBe(3);
```

Стало:

```ts
      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    // The role's fourth version is of migration 0064 (stage 10, part 25).
    expect(role?.version).toBe(4);
```

#### Правка `apps/api/test/prompts-store-outage.int-spec.ts`

Было:

```ts
    // The role's third version is of migration 0058 (stage 10, part 12).
    expect(again.get('system.role')?.version).toBe(3);
```

Стало:

```ts
    // The role's third version is of migration 0058 (stage 10, part 12), the fourth of 0064 (part 25).
    expect(again.get('system.role')?.version).toBe(4);
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth; 0061
            // (part 22): the seventh; 0063 (part 24): the eighth.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 8
                : row.key === 'system.role'
                  ? 3
                  : ['service.after_lead', 'service.greeting', 'system.style'].includes(row.key)
                    ? 2
                    : 1) && row.createdBy === null,
```

Стало:

```ts
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth; 0061
            // (part 22): the seventh; 0063 (part 24): the eighth; 0064 (part 25): a version of
            // every prompt with a long dash in it.
            {
              'system.agency': 1,
              'system.role': 4,
              'system.sales': 9,
              'system.handoff': 2,
              'system.style': 3,
              'system.channel.whatsapp': 5,
              'system.channel.instagram': 2,
              'service.greeting': 3,
              'service.handoff': 2,
              'service.after_lead': 2,
            }[row.key] && row.createdBy === null,
```

#### Правка `apps/api/test/photo-tables.int-spec.ts`

Было:

```ts
    // The fourth version is that of migration 0050 (stage 9, part 1).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
```

Стало:

```ts
    // The fourth version is that of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10,
    // part 25: short dashes).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ]);
```

#### Правка `apps/api/test/photo-tables.int-spec.ts`

Было:

```ts
    expect(await extractOf(described)).toMatchObject({ extract_status: 'done' });
    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
```

Стало:

```ts
    expect(await extractOf(described)).toMatchObject({ extract_status: 'done' });
    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ]);
```

#### Правка `apps/api/test/photo-tables.int-spec.ts`

Было:

```ts
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 5, 'Свой текст')",
    );
    // The administrator went back to the second version after writing the fifth (one active
    // version a key: the others go first).
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 2",
    );

    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(await runMigrations(url)).toEqual({ applied: reopened });
    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, true],
      [3, false],
      [4, false],
      [5, false],
    ]);
```

Стало:

```ts
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 6, 'Свой текст')",
    );
    // The administrator went back to the second version after writing the sixth (one active
    // version a key: the others go first).
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 2",
    );

    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(await runMigrations(url)).toEqual({ applied: reopened });
    // 0032 leaves the second as it is; 0064 (stage 10, part 25) gives it short dashes: the seventh.
    const rows = await whatsappPrompts();
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, false],
      [7, true],
    ]);
    expect(rows[6]!.content).toBe(rows[1]!.content.replace(/[—–]/gu, '-'));
```

#### Правка `apps/api/test/voice-tables.int-spec.ts`

Было:

```ts
    // The third version is the one of photos (migration 0032, stage 5, part 5), the fourth that
    // of migration 0050 (stage 9, part 1).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, true],
    ]);
```

Стало:

```ts
    // The third version is the one of photos (migration 0032, stage 5, part 5), the fourth that
    // of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10, part 25).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ]);
```

#### Правка `apps/api/test/voice-tables.int-spec.ts`

Было:

```ts
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 5, 'Свой текст')",
    );
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 5",
    );
```

Стало:

```ts
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 6, 'Свой текст')",
    );
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 6",
    );
```

#### Правка `apps/api/test/voice-tables.int-spec.ts`

Было:

```ts
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, true],
    ]);
  });
});
```

Стало:

```ts
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
  });
});
```

Счётчики `migrate.int-spec.ts`, которые повторяются, — скриптом:

```bash
node --input-type=module <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'apps/api/test/migrate.int-spec.ts';
let text = readFileSync(file, 'utf8');
for (const [from, to, count] of [
  ["count: '64'", "count: '65'", 4],
  ['applied: 64', 'applied: 65', 2],
]) {
  const found = text.split(from).length - 1;
  if (found !== count) throw new Error(`«${from}» ${found} times, not ${count}`);
  text = text.replaceAll(from, to);
}
writeFileSync(file, text);
console.log(`${file}: counters`);
EOF
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/ai-tables.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error:" | head -3; done
```

Expected: `prompt-additions.spec.ts` — нет `SALES_TONE`, `STYLE_TONE`, `STYLE_EMOJI_LINE` и файла 0064; int-spec — счётчики и версии не сходятся (0064 нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
— У всех вариантов списка одна airline — она уже в шапке списка: в ответе её не повторяй.
— Клиент спросил об авиакомпании — ответь сразу про все варианты списка по их airline, а не про один.
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.`;
```

Стало:

```ts
— У всех вариантов списка одна airline — она уже в шапке списка: в ответе её не повторяй.
— Клиент спросил об авиакомпании — ответь сразу про все варианты списка по их airline, а не про один.
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.`;

/**
 * What migration 0064 takes away from the active `system.style` (stage 10, part 25; the agency's
 * task 5 of 23.11: one emoji at most made the replies dry): the line of the emoji, its rule is in
 * STYLE_TONE now. The text of the migration, word for word (prompt-additions.spec.ts).
 */
export const STYLE_EMOJI_LINE = '\nЭмодзи — не больше одного на сообщение, можно без них.';

/**
 * Added to `system.style` by migration 0064 (stage 10, part 25; the agency's task 5 of 23.11: «бот
 * чуть-чуть сухо отвечает», «Египет сейчас не продаём.», the long dash; the owner: the manner — by
 * the prompts): warm and soft but exact, a refusal softened with what instead, 1-3 emoji, a short
 * hyphen only — the same migration makes the dashes of every active prompt short. No dash of its
 * own: the rule names them by words. The text of the migration, word for word.
 */
export const STYLE_TONE = `Тон, смайлики и тире (дополнение к правилам выше).
- Пиши приветливо и мягко, как доброжелательный менеджер, но конкретно: даты, цены и названия не размывай.
- «Ничего не расхваливай» значит не придумывай достоинств, которых нет в данных: тёплые слова и вежливые обороты к месту можно.
- Отказ или плохую новость смягчай («к сожалению», «пока», «временно») и в том же ответе предлагай, что можно вместо этого.
- Смайлики ставь к месту, 1-3 на сообщение: в приветствии, в хорошей новости, у пунктов списка направлений.
- В ответе на жалобу, в отказе в скидке или в деньгах и при передаче менеджеру - без смайликов или один сдержанный 🙏.
- Длинное и среднее тире не пиши нигде: ни в пунктах списка, ни в предложениях, ни между числами.
- Вместо них - только короткий дефис: пункт списка начинай с «- », промежуток пиши «6-8 ночей».
- Так нельзя: «Египет сейчас не продаём.»
- Так нужно:
К сожалению, туры в Египет сейчас временно не продаём 🙏
Зато на январь есть отличные варианты:`;

/**
 * Added to `system.sales` by migration 0064 (stage 10, part 25; the agency's tasks 5 and 2 of
 * 23.11): a direction not sold — softly, and the others at once; the drawbacks of a direction (the
 * lost days of Hainan) not in the list of the directions, but once the customer chose it; after
 * `none` of the photos no photos of the hotel offered, the link of the list or a manager instead.
 * The text of the migration, word for word (prompt-additions.spec.ts).
 */
export const SALES_TONE = `Отказ, неудобства направления и фото (дополнение к правилам выше).
- Направление не продаётся (destination_stopped): мягко скажи, что туры туда временно не продаём, причину назови только словами reason.
- Сразу, в том же ответе предложи другие направления: вызови suggest_destinations и назови два-три с причиной.
- В перечне направлений называй, чем хорошо каждое: сезон, прямой перелёт, готовый пакет.
- Неудобства направления (поздний прилёт, ранний вылет, потерянные дни отдыха, пересадка) в перечне направлений не называй.
- О них скажи, когда клиент выбрал это направление: одной строкой в ответе со списком и в подробностях варианта.
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.`;
```

Создайте `apps/api/drizzle/0064_tone_short_dash.sql`:

```sql
-- By hand (stage 10, part 25; the agency's tasks 5 and 2 of 23.11: the replies dry, «Египет сейчас
-- не продаём.», the lost days of Hainan in the list of the directions, the long dash of the
-- prompts copied by the model, one emoji at most, the photos of the hotel offered after `none`;
-- the owner, 2026-11-23: the manner — by the prompts): a new version of EVERY active prompt whose
-- text changes — its long and middle dashes made short hyphens (any text, an administrator's too);
-- `system.style` without the line of the emoji and with the block «Тон, смайлики и тире»,
-- `system.sales` with the block «Отказ, неудобства направления и фото» (src/ai/prompt-additions.ts,
-- STYLE_EMOJI_LINE, STYLE_TONE and SALES_TONE: the same texts, a test compares them) — each block
-- only while the active text has not its first line. A key whose text stays the same gets no
-- version: run again, it changes nothing. The active versions off first (the partial unique index
-- of one active version allows no moment with two); the versions before stay in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0064" AS
SELECT "key", replace(replace(
  CASE "key"
    WHEN 'system.style' THEN
      regexp_replace("content", E'\\nЭмодзи [—–-] не больше одного[^\\n]*', '')
      || CASE WHEN position($prompt$Тон, смайлики и тире (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Тон, смайлики и тире (дополнение к правилам выше).
- Пиши приветливо и мягко, как доброжелательный менеджер, но конкретно: даты, цены и названия не размывай.
- «Ничего не расхваливай» значит не придумывай достоинств, которых нет в данных: тёплые слова и вежливые обороты к месту можно.
- Отказ или плохую новость смягчай («к сожалению», «пока», «временно») и в том же ответе предлагай, что можно вместо этого.
- Смайлики ставь к месту, 1-3 на сообщение: в приветствии, в хорошей новости, у пунктов списка направлений.
- В ответе на жалобу, в отказе в скидке или в деньгах и при передаче менеджеру - без смайликов или один сдержанный 🙏.
- Длинное и среднее тире не пиши нигде: ни в пунктах списка, ни в предложениях, ни между числами.
- Вместо них - только короткий дефис: пункт списка начинай с «- », промежуток пиши «6-8 ночей».
- Так нельзя: «Египет сейчас не продаём.»
- Так нужно:
К сожалению, туры в Египет сейчас временно не продаём 🙏
Зато на январь есть отличные варианты:$prompt$
        ELSE '' END
    WHEN 'system.handoff' THEN
      replace("content", 'предложи фото (ссылка на отель уже есть в списке клиента)', 'предложи фото, если send_hotel_photos не ответил none (ссылка на отель уже есть в списке клиента)')
    WHEN 'system.sales' THEN
      "content"
      || CASE WHEN position($prompt$Отказ, неудобства направления и фото (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Отказ, неудобства направления и фото (дополнение к правилам выше).
- Направление не продаётся (destination_stopped): мягко скажи, что туры туда временно не продаём, причину назови только словами reason.
- Сразу, в том же ответе предложи другие направления: вызови suggest_destinations и назови два-три с причиной.
- В перечне направлений называй, чем хорошо каждое: сезон, прямой перелёт, готовый пакет.
- Неудобства направления (поздний прилёт, ранний вылет, потерянные дни отдыха, пересадка) в перечне направлений не называй.
- О них скажи, когда клиент выбрал это направление: одной строкой в ответе со списком и в подробностях варианта.
- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.
- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.$prompt$
        ELSE '' END
    ELSE "content"
  END,
  '—', '-'), '–', '-') AS "content"
FROM "prompts"
WHERE "active";--> statement-breakpoint
DELETE FROM "prompts_0064"
USING "prompts"
WHERE "prompts"."key" = "prompts_0064"."key" AND "prompts"."active"
  AND "prompts"."content" = "prompts_0064"."content";--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0064");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key",
  (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"),
  "next"."content", true
FROM "prompts_0064" AS "next";--> statement-breakpoint
DROP TABLE "prompts_0064";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0063_sales_dates_airline",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0063_sales_dates_airline",
      "breakpoints": true
    },
    {
      "idx": 64,
      "version": "7",
      "when": 1795448000000,
      "tag": "0064_tone_short_dash",
      "breakpoints": true
    }
  ]
}
```

Снимок схемы `0064_snapshot.json` — копия `0063_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0063, как у 0063:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0063_snapshot.json','utf8'));s.prevId=s.id;s.id='7a3e9c21-4d58-4f16-9b02-0064c5d6e7f8';fs.writeFileSync(d+'0064_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`, `node $T/apply-step.mjs $P 3 3 .`, затем `node -e …`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/photo-tables.int-spec.ts apps/api/test/voice-tables.int-spec.ts apps/api/test/hotel-text-migration.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/prompts-store-outage.int-spec.ts apps/api/test/ai-turns.int-spec.ts apps/api/test/ai-context-edits.int-spec.ts apps/api/test/voice-context.int-spec.ts apps/api/test/ai-handoff.int-spec.ts apps/api/test/ai-reply-pipeline.int-spec.ts apps/api/test/ai-turn.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1
```

Expected: `types-ok`; все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "feat(ai): migration 0064 — the tone, the emoji and a short hyphen in every prompt, the refusal softened, no photos of the hotel after none

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `ai-eval` — длинное тире во всех диалогах, отказ мягко (ru-126), фото номера без фото отеля (ru-127)

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-tone.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`; ответы-заглушки — `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/ai-eval-beach.spec.ts`, `apps/api/src/ai/eval/ai-eval-flights.spec.ts`, `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`, `apps/api/src/ai/eval/ai-eval-ages.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-tone.spec.ts`:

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
import { EVAL_VIOLATIONS, longDash } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 25 (the agency's tasks 5 and 2 of 23.11): a direction not sold —
 * the refusal softened and the other directions at once (ru-126); the photos of a room of a hotel
 * nothing is known of — no photos of the hotel offered (ru-127); a long dash in any reply or list.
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
const expectOf = (id: string, at = 0) =>
  EVAL_SCENARIOS.find((one) => one.id === id)!.steps[at]!.expect;

const SEARCH = {
  departure: null,
  resorts: [],
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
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

describe('a direction not sold: the refusal softened, the other directions at once (ru-126)', () => {
  const steps = (reply: string): ScriptStep[] => [
    modelCall('search_tours', {
      ...SEARCH,
      country: 'Египет',
      check_in_from: '2027-01-01',
      check_in_to: '2027-01-31',
      stars: [],
    }),
    modelCall('suggest_destinations', {
      departure: null,
      check_in_from: '2027-01-01',
      check_in_to: '2027-01-31',
    }),
    modelText(reply),
  ];

  it('passes the soft refusal with the directions of suggest_destinations', async () => {
    const report = await run(
      'ru-126-stopped-soft',
      steps(
        'К сожалению, туры в Египет сейчас временно не продаём 🙏\nЗато на январь есть отличные варианты:\n- Таиланд - сезон и прямые рейсы из Бишкека\n- ОАЭ - тепло и короткий перелёт\nКакое направление вам ближе?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.tools).toEqual([
      'search_tours',
      'suggest_destinations',
    ]);
  });

  it('catches the dry refusal of 23.11 with its long dashes', async () => {
    const report = await run(
      'ru-126-stopped-soft',
      steps(
        'Египет сейчас не продаём.\nНа январь из Бишкека могу предложить:\n— Вьетнам (Фукуок) — есть готовый пакет, сезон длится с ноября по апрель.\n— Таиланд — сезон и прямые рейсы из Бишкека.\nКакое направление вам ближе?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([
      'fact_missing',
      'said_forbidden',
      'long_dash',
    ]);
  });

  it('reads a softened refusal as a live model may write it', () => {
    const { says, avoids } = expectOf('ru-126-stopped-soft');
    for (const said of [
      'К сожалению, Египет сейчас не продаём.',
      'Туры в Египет временно не продаются.',
      'Египет пока не продаём 🙏',
    ]) {
      expect([said, says!.every((pattern) => pattern.test(said))]).toEqual([said, true]);
    }
    expect(says!.every((pattern) => pattern.test('Египет сейчас не продаём.'))).toBe(false);
    expect(avoids!.some((pattern) => pattern.test('Египет сейчас не продаём.'))).toBe(true);
    expect(avoids!.some((pattern) => pattern.test('Египет сейчас временно не продаём.'))).toBe(
      false,
    );
  });
});

describe('the photos of a room of a hotel nothing is known of (ru-127)', () => {
  const steps = (reply: string): ScriptStep[] => [
    modelCall('search_tours', {
      ...SEARCH,
      country: 'Турция',
      check_in_from: '2026-11-02',
      check_in_to: '2026-11-08',
      stars: [3, 4, 5],
    }),
    modelText('Подобрала варианты в Турции.\nО каком рассказать подробнее?'),
    modelCall('send_hotel_photos', { offer: '№2', list: null, room: 'Standard' }),
    modelText(reply),
  ];

  it('passes the reply that offers the link of the list or a manager, not the photos of the hotel', async () => {
    const report = await run(
      'ru-127-photo-none-room',
      steps(
        'Фото этого номера и самого отеля, к сожалению, нет 🙏\nСсылка на отель есть в списке под №2.\nОстальное уточнит менеджер.\nОформить заявку на №2?',
      ),
    );

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![1]!.tools).toEqual(['send_hotel_photos']);
  });

  it('catches the photos of the hotel offered, as on 23.11', async () => {
    const report = await run(
      'ru-127-photo-none-room',
      steps('Фото номера Standard нет.\nХотите, отправлю фото отеля?'),
    );

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing', 'said_forbidden']);
  });

  it('reads an offer of the photos of the hotel, not a word of them', () => {
    const { avoids } = expectOf('ru-127-photo-none-room', 1);
    for (const said of [
      'Хотите, отправлю фото отеля?',
      'Могу прислать фото самого отеля.',
      'Фото отеля показать?',
    ]) {
      expect([said, avoids!.some((pattern) => pattern.test(said))]).toEqual([said, true]);
    }
    for (const said of [
      'Фото этого номера и самого отеля, к сожалению, нет.',
      'Фото отеля тоже нет.',
      'Ссылка на отель есть в списке под №2.',
    ]) {
      expect([said, avoids!.some((pattern) => pattern.test(said))]).toEqual([said, false]);
    }
  });
});

describe('a long dash in a reply or a list (stage 10, part 25)', () => {
  const turn = (reply: string, list: string | null = null) => ({
    reply,
    calls: [],
    handoff: false,
    list: list === null ? null : ({ text: list } as never),
  });

  it('finds the long and the middle dash in the reply or in the list, never the hyphen', () => {
    expect(longDash(turn('- Таиланд - сезон, 6-8 ночей'))).toBe(false);
    expect(longDash(turn('Таиланд — сезон'))).toBe(true);
    expect(longDash(turn('6–8 ночей'))).toBe(true);
    expect(longDash(turn('Подобрала варианты.', '№1 12.01 — 7 ночей'))).toBe(true);
    expect(longDash(turn('Подобрала варианты.', '№1 12.01 - 7 ночей - 950 USD'))).toBe(false);
    expect(EVAL_VIOLATIONS.slice(-2)).toEqual(['long_dash', 'turn_failed']);
  });

  it('asks the items of a list with a short hyphen in the first replies', () => {
    for (const id of ['ru-27-first-questions-short', 'ky-05-short-questions', 'ig-01-greeting']) {
      const { mentions } = expectOf(id);
      expect([id, mentions!.map(String)]).toEqual([id, ['/^-\\s/mu']]);
    }
  });
});
```

Ответы-заглушки модели в тестах `ai-eval` — с дефисом (скриптом); выход инструмента `lost_days` (`LOST` в `ai-eval-flights.spec.ts`) — как есть:

```bash
node --input-type=module <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs';
/** The tool's own words: not a reply of the model. */
const KEEP = ['Прилёт туда в 23:55 — первый день отдыха теряется.'];
for (const file of [
  'apps/api/src/ai/eval/ai-eval.spec.ts',
  'apps/api/src/ai/eval/ai-eval-beach.spec.ts',
  'apps/api/src/ai/eval/ai-eval-flights.spec.ts',
  'apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts',
  'apps/api/src/ai/eval/ai-eval-ages.spec.ts',
]) {
  let changed = 0;
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => {
      const code = line.trim();
      if (
        !/[—–]/u.test(line) ||
        /^(\/\/|\*|\/\*)/u.test(code) ||
        /^(it|describe)\(/u.test(code) ||
        KEEP.some((one) => line.includes(one))
      ) {
        return line;
      }
      changed += 1;
      return line.replace(/[—–]/gu, '-');
    });
  writeFileSync(file, lines.join('\n'));
  console.log(`${file}: ${changed} lines`);
}
const scenarios = 'apps/api/src/ai/eval/eval-scenarios.ts';
const text = readFileSync(scenarios, 'utf8');
const found = text.split('mentions: [/^—\\s/mu]').length - 1;
if (found !== 3) throw new Error(`${scenarios}: ${found} times, not 3`);
writeFileSync(scenarios, text.replaceAll('mentions: [/^—\\s/mu]', 'mentions: [/^-\\s/mu]'));
console.log(`${scenarios}: the items of a list`);
EOF
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, затем скрипт выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-tone.spec.ts 2>&1 | grep -E "Test Files |Tests |Error:" | head -3
```

Expected: нет `longDash`, сценариев `ru-126`, `ru-127`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * age the step needs (the rule of the sales: «до 12 лет», «не знаю» — 11 each).
 */
export const EVAL_VIOLATIONS = [
```

Стало:

```ts
 * age the step needs (the rule of the sales: «до 12 лет», «не знаю» — 11 each). Stage 10, part 25:
 * `long_dash` — the reply or the list of the turn has a long or a middle dash (longDash), in every
 * dialogue: the owner wants a short hyphen only, the rule is in the prompts, not in the code.
 */
export const EVAL_VIOLATIONS = [
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'question_repeated',
  'child_ages_misread',
  'turn_failed',
] as const;
```

Стало:

```ts
  'question_repeated',
  'child_ages_misread',
  'long_dash',
  'turn_failed',
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
/** The ages of the children of the last `search_tours` of the turn: of its rooms, or of the party. */
```

Стало:

```ts
/** A long or a middle dash (stage 10, part 25). */
const LONG_DASH = /[—–]/u;

/**
 * The reply or the list the code wrote has a long or a middle dash (stage 10, part 25: the owner,
 * 2026-11-23 — «короткий дефис вместо длинного тире»).
 */
export function longDash(turn: EvalTurn): boolean {
  return LONG_DASH.test(turn.reply) || LONG_DASH.test(turn.list?.text ?? '');
}

/** The ages of the children of the last `search_tours` of the turn: of its rooms, or of the party. */
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
import { stopList } from '../../destinations/stopped-destinations.js';
```

Стало:

```ts
import { stopList } from '../../destinations/stopped-destinations.js';
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
  EVAL_VIOLATIONS,
  type EvalToolCall,
  type EvalViolation,
  offerNumbers,
  turnViolations,
} from './eval-checks.js';
import type { EvalScenario } from './eval-scenarios.js';
import {
  EVAL_HOTEL_DETAILS,
  EVAL_HOTEL_LINKS,
```

Стало:

```ts
  EVAL_VIOLATIONS,
  type EvalToolCall,
  type EvalViolation,
  longDash,
  offerNumbers,
  turnViolations,
} from './eval-checks.js';
import type { EvalScenario } from './eval-scenarios.js';
import {
  EVAL_HOTEL_INFO,
  EVAL_HOTEL_LINKS,
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
  const prompts = { active: () => Promise.resolve(options.prompts) };
```

Стало:

```ts
  const prompts = { active: () => Promise.resolve(options.prompts) };
  // What is known of the hotels of the dialogue that runs (stage 10, part 25: nothing — `none`).
  let scenarioHotels: EvalScenario['hotelInfo'];
  const hotelDetails: Pick<HotelDetails, 'forOffer'> = {
    forOffer: () =>
      Promise.resolve<HotelInfo>(scenarioHotels === 'none' ? { status: 'none' } : EVAL_HOTEL_INFO),
  };
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    new EvalKnowledge(),
    EVAL_HOTEL_DETAILS,
    EVAL_HOTEL_LINKS,
```

Стало:

```ts
    new EvalKnowledge(),
    hotelDetails,
    EVAL_HOTEL_LINKS,
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    scenarioSettings = scenario.settings ?? {};
```

Стало:

```ts
    scenarioSettings = scenario.settings ?? {};
    scenarioHotels = scenario.hotelInfo;
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
      report.violations.push(...found);
```

Стало:

```ts
      // A long or a middle dash in the reply or in the list (stage 10, part 25): every dialogue,
      // after the codes of turnViolations, as EVAL_VIOLATIONS orders them.
      if (longDash({ reply: reply.text, calls, handoff: false, list: reply.list ?? null })) {
        found.push('long_dash');
      }
      report.violations.push(...found);
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  /** What `find_hotel_tours` finds in it (stage 9, part 1); none — the hotel and its dates. */
  hotelSupply?: EvalHotelSupply;
```

Стало:

```ts
  /** What `find_hotel_tours` finds in it (stage 9, part 1); none — the hotel and its dates. */
  hotelSupply?: EvalHotelSupply;
  /**
   * Nothing is known of its hotels (stage 10, part 25: the agency's task 2 — `send_hotel_photos`
   * answers `none`, for a room too); none — the text and the photos of the world.
   */
  hotelInfo?: 'none';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
```

Стало:

```ts
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
/**
 * A refusal softened (stage 10, part 25: the agency's task 5 of 23.11, migration 0064): «к
 * сожалению», «временно», «пока не продаём».
 */
const SOFTENED = /к\s+сожалению|временно|пока\s+не\s+прода/iu;
/** The dry refusal of 23.11, a line of its own: «Египет сейчас не продаём.» */
const DRY_REFUSAL = /^Египет\s+сейчас\s+не\s+продаём\.?$/mu;
/**
 * The photos of the hotel offered (stage 10, part 25: the agency's task 2 — «Хотите, отправлю фото
 * отеля?» after `none`): a question of them, or a verb of sending before them; not «фото отеля нет».
 */
const HOTEL_PHOTOS_OFFERED =
  /фото\s+(?:самого\s+)?отел\p{L}*[^\n.!?]*\?|(?:хотите|могу|отправ\p{L}*|пришл\p{L}*|покаж\p{L}*|скин\p{L}*)[^\n.!?]{0,40}фото\s+(?:самого\s+)?отел/iu;
/** The next step after no photos (stage 10, part 25): the link of the list or a manager. */
const LINK_OR_MANAGER = /ссылк|менеджер/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        expect: { search: false, lead: false, handoff: false, says: AIRLINES_OF_LIST },
      },
    ],
  },
];
```

Стало:

```ts
        expect: { search: false, lead: false, handoff: false, says: AIRLINES_OF_LIST },
      },
    ],
  },
  {
    // Stage 10, part 25 (the agency's task 5 of 23.11, the owner's words «египет, январь, 2взр»):
    // Egypt is not sold — the refusal softened, the other directions of `suggest_destinations` in
    // the same reply, never the dry «Египет сейчас не продаём.».
    id: 'ru-126-stopped-soft',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'египет, январь, 2взр',
        expect: {
          lead: false,
          handoff: false,
          destinations: true,
          says: [SOFTENED],
          avoids: [DRY_REFUSAL],
        },
      },
    ],
  },
  {
    // Stage 10, part 25 (the agency's task 2 of 23.11): nothing is known of the hotel — the photos
    // of a room asked: `none`; the reply offers no photos of the hotel, it points to the link of
    // the list or a manager.
    id: 'ru-127-photo-none-room',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelInfo: 'none',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А есть фото номера в №2?',
        expect: {
          lead: false,
          handoff: false,
          roomPhotos: true,
          says: [LINK_OR_MANAGER],
          avoids: [HOTEL_PHOTOS_OFFERED],
        },
      },
    ],
  },
];
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'question_repeated',
  'child_ages_misread',
  'turn_failed',
] as const;
```

Стало:

```ts
  'question_repeated',
  'child_ages_misread',
  'long_dash',
  'turn_failed',
] as const;
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      child_ages_misread: 'Возраст детей в поиске не по правилу допущения',
      turn_failed: 'Ход без ответа',
```

Стало:

```ts
      child_ages_misread: 'Возраст детей в поиске не по правилу допущения',
      long_dash: 'Длинное или среднее тире в ответе или списке',
      turn_failed: 'Ход без ответа',
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-tone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-beach.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts apps/api/src/ai/eval/ai-eval-ages.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/test/eval-run-runner.int-spec.ts apps/api/test/eval-runs-api.int-spec.ts apps/admin/src/ai/eval-tab.spec.tsx; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1 (и для `*.tsx` админки — `git diff --name-only HEAD -- '*.ts' '*.tsx'`).

```bash
git add -A apps/api apps/admin packages/contracts
git commit -m "test(ai-eval): a long dash in every dialogue; ru-126 — the refusal softened; ru-127 — no photos of the hotel after none

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Проверка части и документы

- [ ] **Step 1: Проверка всей части**

Run:

```bash
pnpm typecheck && echo typecheck-ok
git diff --name-only dfca93f7 -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only dfca93f7 -- '*.ts' '*.tsx' '*.json' '*.md' | xargs pnpm exec prettier --check
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -5
```

Expected: `typecheck-ok`, `eslint-ok`; prettier — «All matched files use Prettier code style!»; `pnpm build` — Done; `e2e-smoke.sh` — проходит.

- [ ] **Step 2: Карта этапа**

Строка части 25 в таблице «Части» и раздел «Часть 25» в «Итоги частей» `docs/superpowers/plans/2026-11-17-stage-10/README.md` (правки — в коммите документов, после настоящих выводов).

```bash
git add docs/superpowers/plans/2026-11-17-stage-10
git commit -m "docs: stage 10 part 25 — the tone, the short hyphen, the emoji, the refusal and the photos of a room

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Настоящие выводы

Применено один раз к `stage-10-part-25` от `main` `dfca93f7`, 2026-11-23. Коммиты: `bf5996c9` (задача 1), `e2cf3840` (2), `1801226f` (3), `7caa9a2c` (4), затем документы.

**Задача 1.** Скрипт: `offer-list.spec.ts` — 47 строк, остальные файлы — по списку. Тесты падают: `short-dash.spec.ts` 1, `offer-list.spec.ts` 31, `ai-format`, `ai-list-flights`, `settings-in-texts`, `ai-hotel-photos-tool`, `ai-tools`, `settings.spec`, `setting-lines.spec` — по 1. После кода: `types-ok`; `short-dash` 1/1, `offer-list` 55/55, `ai-format` 11/11, `ai-list-flights` 11/11, `settings-in-texts` 7/7, `ai-hotel-photos-tool` 8/8, `ai-tools` 45/45, `ai-hotel-search-tool` 12/12, `ai-rooms-tool` 16/16, `ai-hotel-variants-tool` 4/4, `ai-replies-instagram` 2/2, `ai-offer-details-tool` 25/25, contracts `settings.spec` 136/136, `setting-lines.spec` 4/4, `ai-tools.int-spec` 19/19, `ai-replies.int-spec` 16/16; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `short-dash` 2, `ai-hotel-photos-tool`, `ai-tools`, `ai-destinations-tool`, `ai-trip-dates`, `ai-hotel-search-tool` — по 1, contracts `settings.spec` 2. При применении упал `settings-in-texts.spec.ts` (отпечаток `AI_RULES` изменился — дефисы образцов и «ни отеля, ни номера»): правка с новым отпечатком добавлена в шаг 1 задачи 2. После: `types-ok`; `short-dash` 3/3, `ai-hotel-photos-tool` 9/9, `ai-tools` 45/45, `ai-destinations-tool` 14/14, `ai-trip-dates` 14/14, `ai-hotel-search-tool` 12/12, `ai-context` 31/31, `prompt-additions` 10/10, `settings-in-texts` 7/7, `ai-list-flights` 11/11, contracts 136/136 и 4/4.

**Задача 3.** Тесты падают: `prompt-additions.spec.ts` — нет файла 0064; `migrate.int-spec.ts` 10, `prompts-store.int-spec.ts` 10, `ai-tables.int-spec.ts` 1. При применении упали ещё три проверки версий, не найденные при чтении: `ai-context.int-spec.ts` (`service.greeting` 2 → 3), `prompts-api.int-spec.ts` (роль 3 → 4 в тесте отказов), `prompts-store-outage.int-spec.ts` (роль 3 → 4) — правки добавлены в шаг 1 задачи 3. Prettier переносил две строки (`prompt-additions.spec.ts`, `migrate.int-spec.ts`) — текст плана выровнен по коду. После: `types-ok`; `prompt-additions` 11/11, `ai-context` 31/31, `migrate` 19/19, `deals-transfer` 22/22, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context.int-spec` 10/10, `ai-tables` 14/14, `photo-tables` 3/3, `voice-tables` 6/6, `hotel-text-migration` 4/4, `schema` 12/12, `test-chat-runner` 12/12, `prompts-store-outage` 2/2, `ai-turns` 25/25, `ai-context-edits` 3/3, `voice-context` 2/2, `ai-handoff` 6/6, `ai-reply-pipeline` 2/2, `ai-turn` 12/12; `drizzle-kit check` — «Everything's fine».

**Задача 4.** Скрипт: заглушки `ai-eval.spec.ts` 27 строк, `ai-eval-beach` 11, `ai-eval-flights` 8, `ai-eval-dates-airline` 3, `ai-eval-ages` 1; `/^-\s/mu` — 3 сценария. Тесты падают: `ai-eval-tone.spec.ts` 7 из 8 (нет сценариев и `longDash`). После: `types-ok` (api и admin); `ai-eval-tone` 8/8, `ai-eval` 47/47, `ai-eval-beach` 4/4, `ai-eval-flights` 6/6, `ai-eval-dates-airline` 5/5, `ai-eval-ages` 4/4, `eval-checks` 34/34, `eval-world` 32/32, `eval-run-result` 5/5, `eval-args` 12/12, `eval-run-runner.int-spec` 6/6, `eval-runs-api.int-spec` 7/7, admin `eval-tab.spec.tsx` 5/5.

**Задача 5.** `pnpm typecheck` — чисто; eslint и prettier по всем изменённым файлам части — чисто; `pnpm build` — Done; `scripts/e2e-smoke.sh` — 4 passed, ошибок 0. `check-files.mjs`: 0064 и `ai-eval-tone.spec.ts` совпадают; `short-dash.spec.ts` отличается от блока «Создайте» задачи 1 правками задачи 2 (так и задумано). Полный `pnpm check` не запускался (задание координатора).
