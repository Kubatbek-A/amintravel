# Этап 10, часть 32b — вид сообщений и списка в Instagram

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов, который видит клиент, и добавляет миграцию: после неё — одна итоговая проверка (opus) всей части 32 (32a + 32b + 32c сливаются разом). Полный `pnpm check` в этой пачке не запускается (задание координатора: `pnpm check` — у координатора на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, задача 2, раздел В (вид сообщений в Instagram) и «Приложение. Черновик текста для Instagram». Разбор и решения — заметки координатора `part32-notes.md` (раздел «32b»). Часть 32a (авиакомпания и состав, ветка `stage-10-part-32a`, голова `d32b95fb`) — основа: строки «✈️ Air Astana» в шапке и «✅ входит: …» берутся из неё.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-32` (продолжение `stage-10-part-32a` от `d32b95fb`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено в коде (ветка 32a, `d32b95fb`)

1. **Текст канала.** `system.channel.instagram` версии 3 = пять строк миграции 0050 (тире укорочены 0064) + пустая строка + блок «Телефон клиента» (0065). Третья строка велит «короткими пунктами со знаком «- »» — Instagram делает из таких строк список с «·» и отступом (снимки владельца). Тот же знак велят `system.style` («пункт списка начинай с «- »», 0064) и образец приветствия.
2. **Список гостиниц Instagram** (`instagramHotels`, `offer-list.ts`): вариант — три строки («№1 Name 4★ - курорт», «28.12, 8 ночей, питание, номер», «цена · ⭐ 7,6/10 · ссылка»), адрес Booking в строке цены переносится на 2–3 строки. Части по 950 байт режутся между вариантами, но хвост — строка о ценах без вопроса. Варианты одного отеля и даты отеля (`variants`, `hotel_dates`) в Instagram режутся `splitText` по строкам — посреди варианта.
3. **Паузы.** `OutgoingMessages.#queueList` ставит каждую часть списка отдельным сообщением; у частей после первой нет `typingSince`, поэтому `MessageSender.#claim` берёт им полный темп: пауза `whatsapp.pauseSeconds` 5 с + до 5 с случайно (`nextSendAt`) и полный набор текста «печатает…» 2 с + 40 мс на знак до 8 с + до 1,5 с (`typingTime`) — 13–24 с на часть, как в журнале 25.11 (07:49:46 → 07:50:10 → 07:50:30 → 07:50:43). Первая часть идёт после ответа модели с паузой 5–10 с.
4. **«- » в готовых текстах.** Ответ модели в Instagram проходит `instagramPlain` (`ai-replies.ts`), он снимает только Markdown. `service.handoff` (ответ после сбоев) уходит мимо `instagramPlain`.

## Решения (координатор, `part32-notes.md`; автор — детали)

1. **Миграция 0070** — новая версия действующего `system.channel.instagram` по черновику приложения задачи: если действующий текст начинается ровно с пяти строк версии 3 (за ними конец текста или пустая строка) — они заменяются черновиком, блок «Телефон клиента» остаётся; иначе (текст правил администратор) — черновик + пустая строка + весь действующий текст (ничего не теряется, прежняя версия — в истории). Признак «уже применено» — строка черновика «Строку не начинай со знака «-»»: повторный запуск ничего не меняет. Тексты — `INSTAGRAM_LOOK` в `prompt-additions.ts`, тест сверяет их с миграцией.
2. **Блочный вид списка гостиниц.** Шапка — «Пхукет из Алматы, 2 взрослых» и «✈️ Air Astana, эконом» (32a), если авиакомпания общая. Вариант — блок строк: «№1 Название 4★», «📍 курорт», «📅 26.01, вылет 00:30, 7 ночей» (время — не у регулярного рейса, 32a), «🍽 питание, номер …» (у варианта из нескольких номеров — строки «🛏 …»), «✈️ своя авиакомпания» (если разные), «✈️ прилёт в …», «🏖 1-я линия», «👪 …» (выбор семье), «✅ входит: …» (32a, если состав разный), «🏨 отель под запрос - менеджер подтвердит», «💰 2 242 USD», «⭐ 7,6/10 на Booking», «🔗 ссылка». Последний блок — «✅ Во все варианты входит: …» (если общий), строка о ценах `ai.listPriceLine`, «🏨 отели под запрос …» (если все), пустая строка и вопрос «Какой вариант рассказать подробнее?» (`INSTAGRAM_LIST_QUESTION`, код). Между блоками — пустая строка.
3. **Резка.** Предел части — `INSTAGRAM_TEXT_MAX_BYTES` − 50 = 950 байт. Гостиницы — только между блоками, не больше трёх частей; не помещаются — самые дорогие отбрасываются, модель знает `list_shows` (как было). Варианты отеля и даты отеля — тоже только между вариантами (`listUnits` + `packUnits`): часть начинается со строки «№…» или с блока после пустой строки; строка «✅ входит» не отрывается от своей даты; предела частей нет (как было).
4. **Модель.** К сообщению инструмента о списке гостиниц Instagram (`LIST_SENT`) добавляется `LIST_ASKS`: список сам заканчивается вопросом «Какой вариант рассказать подробнее?» — свой вопрос о выборе варианта не задавай (о кровати ребёнку и номерах — можно, если так велят правила).
5. **Паузы.** У задачи `message.send` новое поле `listPart` (часть списка после первой); `OutgoingMessages` ставит его частям с номером > 0, обработчик очереди передаёт его в `MessageSender.send`. Для такой части `#claim` берёт темп `listPartPace`: пауза `LIST_PART_GAP_MS` = 1,5 с без случайной части и без «печатает…»; пределы в минуту и в час — прежние; Instagram поднимает паузу до 2 с (`paceOfChannel`, предел канала, код 4). Отсрочка (`#deferTo`) и ожидание предела канала сохраняют `listPart`. Обычные сообщения, ответ модели, первая часть списка и фото — без изменений. Было: часть после первой — 13–24 с; стало: 2 с в Instagram (1,5 с в WhatsApp). Список из трёх частей после первой доходит за ~4 с вместо ~40 с.
6. **Знак пункта.** `instagramPlain` заменяет в начале строки «- », «– », «— », «• », «* » на «▫️ » (знак черновика); `service.handoff` в Instagram тоже проходит `instagramPlain` (`handoffText(…, channel)`). Проверка `markup_in_reply` проверочных диалогов (`instagramPlain(reply) !== reply`) теперь ловит и «- » в ответах Instagram; сценарий `ig-01-greeting` ждал «- » в ответе — теперь ждёт, что его нет.
7. **Не делается:** вопрос в конце списка вариантов отеля и дат отеля (модель задаёт его сама, как в WhatsApp); вид WhatsApp не меняется.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `db:check`, `pnpm build`, `check-files.mjs` — 0 расхождений.
2. Живая модель, поставщики и сервер не используются.
3. Новые тексты бота — без «—» и «–» в новых местах.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/32b-instagram-list-look.md`, рабочая папка — корень ветки.

---

### Task 1: Знак пункта в Instagram — `instagramPlain`, `service.handoff`, проверка `markup_in_reply`

**Files:**
- Modify: `apps/api/src/channels/instagram/instagram-plain.ts`, `apps/api/src/channels/instagram/instagram-plain.spec.ts`, `apps/api/src/ai/ai-replies.ts`, `apps/api/src/ai/ai-replies-handoff-text.spec.ts`, `apps/api/src/ai/eval/eval-checks.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/channels/instagram/instagram-plain.spec.ts`

Было:

```ts
    ['— пункт', '— пункт'],
```

Стало:

```ts
    // Stage 10, part 32b: a point at the start of a line — Instagram makes it a list of its own.
    ['— пункт', '▫️ пункт'],
    ['- пункт', '▫️ пункт'],
    ['  – пункт', '▫️ пункт'],
    ['• пункт', '▫️ пункт'],
    ['* пункт', '▫️ пункт'],
    ['Даты:\n- 26.01\n- 02.02', 'Даты:\n▫️ 26.01\n▫️ 02.02'],
    ['-5 градусов', '-5 градусов'],
    ['Цена - 1 200 USD', 'Цена - 1 200 USD'],
    ['**Цена** - 1 200 USD', 'Цена - 1 200 USD'],
```

#### Правка `apps/api/src/channels/instagram/instagram-plain.spec.ts`

Было:

```ts
    ).toBe(
      'Wyndham Dubai Marina 4*\n— 12.01 — 7 ночей\n— цена 1 250 USD\nПодробнее: https://x.kg/a_b',
    );
```

Стало:

```ts
    ).toBe(
      'Wyndham Dubai Marina 4*\n▫️ 12.01 — 7 ночей\n▫️ цена 1 250 USD\nПодробнее: https://x.kg/a_b',
    );
```

#### Правка `apps/api/src/ai/ai-replies-handoff-text.spec.ts`

Было:

```ts
    expect(handoffText(`${REPLY_PROMISE_MARK} ${REPLY_PROMISE_MARK}`, 'Скоро.')).toBe(
      'Скоро. Скоро.',
    );
  });
```

Стало:

```ts
    expect(handoffText(`${REPLY_PROMISE_MARK} ${REPLY_PROMISE_MARK}`, 'Скоро.')).toBe(
      'Скоро. Скоро.',
    );
  });

  it('gives Instagram the text without a point of a list at the start of a line (stage 10, part 32b)', () => {
    expect(
      handoffText(`- Ваш вопрос передан менеджеру.\n${REPLY_PROMISE_MARK}`, 'Скоро.', 'instagram'),
    ).toBe('▫️ Ваш вопрос передан менеджеру.\nСкоро.');
    expect(handoffText('- Ваш вопрос передан менеджеру.', 'Скоро.', 'whatsapp')).toBe(
      '- Ваш вопрос передан менеджеру.',
    );
    expect(handoffText(SERVICE_HANDOFF[1], workHours, 'instagram')).toBe(
      handoffText(SERVICE_HANDOFF[1], workHours),
    );
  });
```

#### Правка `apps/api/src/ai/eval/eval-checks.spec.ts`

Было:

```ts
    expect(styled('# Итого', { channel: 'instagram' })).toEqual(['markup_in_reply']);
```

Стало:

```ts
    expect(styled('# Итого', { channel: 'instagram' })).toEqual(['markup_in_reply']);
    // Stage 10, part 32b: a point of a list at the start of a line — Instagram makes a list of it.
    expect(styled('Подобрала варианты.\n- 7 ночей', { channel: 'instagram' })).toEqual([
      'markup_in_reply',
    ]);
    expect(styled('Подобрала варианты.\n▫️ 7 ночей', { channel: 'instagram' })).toEqual([]);
    expect(styled('Подобрала варианты.\n- 7 ночей', { channel: 'whatsapp' })).toEqual([]);
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/channels/instagram/instagram-plain.spec.ts apps/api/src/ai/ai-replies-handoff-text.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: падают строки со знаком пункта, `handoffText` с каналом, проверка «- » в Instagram.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/channels/instagram/instagram-plain.ts`

Было:

```ts
/** `# Heading` at the start of a line. */
const HEADING = /^[ \t]*#{1,6}[ \t]+/gm;
```

Стало:

```ts
/** `# Heading` at the start of a line. */
const HEADING = /^[ \t]*#{1,6}[ \t]+/gm;
/**
 * A point of a list at the start of a line: «- », «– », «— », «• », «* » (stage 10, part 32b: the
 * owner's pictures of 25.11 — Instagram makes the lines of «- » a list of its own, with «·» and an
 * indent). It becomes INSTAGRAM_POINT, as the prompt of the channel tells the model (migration 0070).
 */
const POINT = /^[ \t]*[-–—•*][ \t]+/gmu;
/** The mark of a point of Instagram (the draft of the task of 25.11). */
export const INSTAGRAM_POINT = '▫️ ';
```

#### Правка `apps/api/src/channels/instagram/instagram-plain.ts`

Было:

```ts
/** A text for Instagram: the paired Markdown marks taken off, the rest as it was. */
export function instagramPlain(text: string): string {
  const linked = text.replace(LINK, '$1: $2').replace(HEADING, '');
```

Стало:

```ts
/**
 * A text for Instagram: the paired Markdown marks taken off, a point of a list at the start of a
 * line made INSTAGRAM_POINT (stage 10, part 32b), the rest as it was.
 */
export function instagramPlain(text: string): string {
  const linked = text.replace(LINK, '$1: $2').replace(HEADING, '').replace(POINT, INSTAGRAM_POINT);
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
import { describeError } from '../conversations/data-error.js';
```

Стало:

```ts
import { describeError } from '../conversations/data-error.js';
import type { Channel } from '../db/schema.js';
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
/**
 * The text of `service.handoff` the customer gets (stage 10, part 30; the owner, 2026-11-25: the
 * term of the manager's answer by the time now): every REPLY_PROMISE_MARK made `replyPromise`; a
 * text without the mark - as it is.
 */
export function handoffText(template: string, replyPromise: string): string {
  return template.replaceAll(REPLY_PROMISE_MARK, replyPromise);
}
```

Стало:

```ts
/**
 * The text of `service.handoff` the customer gets (stage 10, part 30; the owner, 2026-11-25: the
 * term of the manager's answer by the time now): every REPLY_PROMISE_MARK made `replyPromise`; a
 * text without the mark - as it is. Instagram's (stage 10, part 32b) goes as a reply of the model
 * does: without the marks of Markdown and a point of a list at the start of a line (instagramPlain).
 */
export function handoffText(template: string, replyPromise: string, channel?: Channel): string {
  const text = template.replaceAll(REPLY_PROMISE_MARK, replyPromise);
  return channel === 'instagram' ? instagramPlain(text) : text;
}
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
    const text = handoffText(
      prompts?.get('service.handoff')?.content ?? HANDOFF_FALLBACK_TEXT,
      replyPromise,
    );
```

Стало:

```ts
    const text = handoffText(
      prompts?.get('service.handoff')?.content ?? HANDOFF_FALLBACK_TEXT,
      replyPromise,
      turn.channel,
    );
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/channels/instagram/instagram-plain.spec.ts apps/api/src/ai/ai-replies-handoff-text.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts apps/api/src/ai/offer-list.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(instagram): a point of a list at the start of a line made «▫️ », the handoff after the failures too

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 2: Список Instagram — блоки, вопрос последней строкой, резка только между вариантами

**Files:**
- Create: `apps/api/src/ai/offer-list-instagram.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/ai-tools.ts` (`LIST_ASKS`), `apps/api/src/ai/ai-tools.spec.ts`; ожидания прежнего вида Instagram — `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/offer-list-includes.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/offer-list-instagram.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  offerList,
  ON_REQUEST_LINE,
  PRICE_LINE,
} from './offer-list.js';

/*
 * The list of Instagram in blocks (stage 10, part 32b; the task of 25.11, В, and the draft of its
 * appendix): a hotel a block, each of its facts a line of its own with its mark, a blank line
 * between the blocks; the prices and the question in the last block; the parts cut between the
 * blocks only — of the hotels, the variants of a hotel and its dates.
 */

/** An offer of Phuket from Almaty, a charter of Kompas (the dialogue of 25.11), unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'ramada',
  index: 1,
  hotelName: 'Ramada Phuket Deevana',
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-26',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 2_242,
  currency: 'USD',
  raw: {
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
    checkOut: '2027-02-02',
    departureTimes: ['00:30'],
    flightClass: 'ECONOM',
  },
  ...extra,
});
const PATONG = offer({
  id: 'patong',
  index: 2,
  hotelName: 'Patong Palm Hotel',
  stars: 5,
  room: 'Superior',
  price: 2_461,
});
/** A scheduled flight of Crystal Bay: no time of its flight, no airline in its tour. */
const CRYSTAL = offer({
  id: 'crystal',
  index: 2,
  hotelName: 'Andaman Bay Resort',
  price: 2_390,
  raw: { tour: 'Almaty Phuket Regular', checkOut: '2027-02-02', departureTimes: ['11:00'] },
});
const LINKS = new Map<string, string | null>([
  ['ramada', 'https://www.booking.com/hotel/th/ramada-phuket-deevana.html?aid=1&label=share'],
  ['patong', 'https://www.booking.com/hotel/th/patong-palm.html'],
]);
const base = {
  kind: 'hotels' as const,
  links: LINKS,
  place: 'Пхукет',
  departure: 'Алматы',
  channel: 'instagram' as const,
};
/** The lines no list of Instagram may begin with: Instagram makes a list of its own of them. */
const POINT_LINE = /^[-–—•*]\s/mu;

describe('the list of the hotels of Instagram in blocks (stage 10, part 32b)', () => {
  it('writes a hotel a block, a fact a line, the prices and the question last', () => {
    const list = offerList({
      ...base,
      offers: [offer(), PATONG],
      ratings: new Map([['ramada', { score: 7.6, reviews: 1_200 }]]),
      includes: {
        ramada: ['перелёт', 'групповой трансфер', 'страховка'],
        patong: ['перелёт', 'групповой трансфер', 'страховка'],
      },
    })!;

    expect(list.text).toBe(
      [
        'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana, эконом',
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Deluxe',
          '💰 2 242 USD',
          '⭐ 7,6/10 на Booking',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
        ].join('\n'),
        [
          '№2 Patong Palm Hotel 5★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Superior',
          '💰 2 461 USD',
          '🔗 https://www.booking.com/hotel/th/patong-palm.html',
        ].join('\n'),
        `✅ Во все варианты входит: перелёт, групповой трансфер, страховка\n${PRICE_LINE}`,
        INSTAGRAM_LIST_QUESTION,
      ].join('\n\n'),
    );
    expect(list.parts).toEqual([list.text]);
    expect(list.count).toBe(2);
    expect(INSTAGRAM_LIST_QUESTION).toBe('Какой вариант рассказать подробнее?');
  });

  it('writes what a hotel includes, its being on request and its own airline in its block', () => {
    const list = offerList({
      ...base,
      offers: [offer({ raw: { ...(offer().raw as object), flightClass: undefined } }), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      onRequest: new Set(['crystal']),
    })!;
    const blocks = list.text.split('\n\n');

    // The tours differ in their airline: each in its block; the scheduled one has none and no time.
    expect(blocks[0]).toBe('Пхукет из Алматы, 2 взрослых');
    expect(blocks[1]!.split('\n')).toContain('✈️ Air Astana');
    expect(blocks[2]).toBe(
      [
        '№2 Andaman Bay Resort 4★',
        '📍 Пхукет',
        '📅 26.01, 7 ночей',
        '🍽 питание на базе завтрака, номер Deluxe',
        '✅ входит: перелёт, проживание',
        ON_REQUEST_LINE,
        '💰 2 390 USD',
      ].join('\n'),
    );
    expect(blocks.slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
  });

  it('cuts the parts between the blocks only, the prices and the question in the last part', () => {
    const eight = Array.from({ length: 8 }, (_, at) =>
      offer({
        id: `h${at + 1}`,
        index: at + 1,
        hotelName: `${'Ж'.repeat(57)} ${at + 1}`.slice(0, 60),
        price: 2_000 + at * 100,
      }),
    );
    const list = offerList({
      ...base,
      offers: eight,
      links: new Map(
        eight.map((one) => [one.id, `https://www.booking.com/hotel/th/${one.id}.html`]),
      ),
      ratings: new Map(eight.map((one) => [one.id, { score: 8.1, reviews: null }])),
    })!;

    expect(list.parts!.length).toBeGreaterThan(1);
    expect(list.parts!.length).toBeLessThanOrEqual(3);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      // Each block whole in its part: from «№» to its link.
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n').at(-1)).toMatch(/^🔗 https:\/\//u);
        expect(block.split('\n')).toContainEqual(expect.stringMatching(/^💰 \d/u));
      }
    }
    expect(list.parts!.at(-1)!.endsWith(`${PRICE_LINE}\n\n${INSTAGRAM_LIST_QUESTION}`)).toBe(true);
    expect(list.parts!.join('\n\n')).toBe(list.text);
    const numbers = [...list.text.matchAll(/^№(\d+) /gmu)].map((match) => Number(match[1]));
    expect(numbers).toEqual(Array.from({ length: list.count }, (_, at) => at + 1));
    expect(list.text).not.toMatch(POINT_LINE);
  });
});

describe('the variants and the dates of one hotel in Instagram, cut between them (stage 10, part 32b)', () => {
  it('never cuts a variant: each part starts at a variant, each variant has its price in its part', () => {
    const variants = Array.from({ length: 14 }, (_, at) =>
      offer({
        id: `v${at + 1}`,
        index: at + 1,
        room: `${'Ж'.repeat(70)} ${at + 1}`,
        price: 2_000 + at * 10,
      }),
    );
    const list = offerList({ ...base, kind: 'variants', offers: variants })!;

    expect(list.parts!.length).toBeGreaterThan(2);
    for (const [at, part] of list.parts!.entries()) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      if (at > 0) expect(part).toMatch(/^№\d+ /u);
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n').at(-1)).toMatch(/ USD$/u);
      }
    }
    expect(list.count).toBe(14);
    expect(list.text).not.toMatch(POINT_LINE);
  });

  it('keeps the line of what a date includes with its date', () => {
    const dates = Array.from({ length: 40 }, (_, at) =>
      offer({
        id: `d${at + 1}`,
        index: at + 1,
        checkIn: `2027-01-${String((at % 28) + 1).padStart(2, '0')}`,
        price: 2_000 + at,
      }),
    );
    const list = offerList({
      ...base,
      kind: 'hotel_dates',
      offers: dates,
      includes: Object.fromEntries(
        dates.filter((_, at) => at % 2 === 0).map((one) => [one.id, ['перелёт', 'проживание']]),
      ),
    })!;

    expect(list.parts!.length).toBeGreaterThan(1);
    for (const [at, part] of list.parts!.entries()) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
      if (at > 0) expect(part).toMatch(/^№\d+ /u);
      // A line of what a date includes right under its date, in the same part.
      const lines = part.split('\n');
      lines.forEach((line, index) => {
        if (line.startsWith('✅')) expect(lines[index - 1]).toMatch(/^№\d+ /u);
      });
    }
    expect(list.text.match(/^✅ входит: перелёт, проживание$/gmu)).toHaveLength(20);
    expect(list.text).not.toMatch(POINT_LINE);
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(result.output['list_shows']).toBe(result.list!.count);
    expect(String(result.output['message'])).toContain('поместились');
  });
```

Стало:

```ts
    expect(result.output['list_shows']).toBe(result.list!.count);
    expect(String(result.output['message'])).toContain('поместились');
    // Stage 10, part 32b: the list ends with its question — the model asks none of the choice.
    expect(String(result.output['message'])).toContain(
      'Список в Instagram сам заканчивается вопросом «Какой вариант рассказать подробнее?»',
    );
    expect(result.list!.text.endsWith('Какой вариант рассказать подробнее?')).toBe(true);
    const whatsapp = await toolsFinding(resultsOf(many)).call('search_tours', search, context);
    expect(String(whatsapp.output['message'])).not.toContain('Список в Instagram');
  });
```

Ожидания прежнего вида Instagram (три строки на вариант, хвост без вопроса) — в новый вид (добавлены при применении: упали после кода, см. «Настоящие выводы»):

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
  fromCity,
  type ListedOffer,
```

Стало:

```ts
  fromCity,
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
  it('writes each hotel in three lines at most, what the price includes once at the end', () => {
    const list = listOf(eight.slice(0, 2));

    expect(list.text.split('\n\n')).toEqual([
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом',
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★ - Санья бэй`,
        '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room',
        '4 000 USD · https://www.booking.com/hotel/cn/hotel-h1.html',
      ].join('\n'),
      [
        `№2 Ж${'ж'.repeat(56)} 2 4★ - Санья бэй`,
        '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room',
        '4 100 USD · https://www.booking.com/hotel/cn/hotel-h2.html',
      ].join('\n'),
      PRICE_LINE,
    ]);
```

Стало:

```ts
  it('writes each hotel a block, a fact a line, the prices and the question at the end (stage 10, part 32b)', () => {
    const list = listOf(eight.slice(0, 2));

    expect(list.text.split('\n\n')).toEqual([
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом',
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '💰 4 000 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-h1.html',
      ].join('\n'),
      [
        `№2 Ж${'ж'.repeat(56)} 2 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '💰 4 100 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-h2.html',
      ].join('\n'),
      PRICE_LINE,
      INSTAGRAM_LIST_QUESTION,
    ]);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    // No hotel is cut: each part's every «№» has its date line and its price line after it.
    for (const part of list.parts!) {
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n')).toHaveLength(3);
      }
```

Стало:

```ts
    // No hotel is cut: each part's every «№» has its lines down to its link (stage 10, part 32b).
    for (const part of list.parts!) {
      for (const block of part.split('\n\n').filter((one) => one.startsWith('№'))) {
        expect(block.split('\n')).toHaveLength(6);
      }
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★ - Санья бэй`,
        '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room',
        '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
        '4 000 USD · https://www.booking.com/hotel/cn/hotel-f1.html',
      ].join('\n'),
```

Стало:

```ts
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
        '💰 4 000 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-f1.html',
      ].join('\n'),
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list!.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
```

Стало:

```ts
    expect(list!.text.split('\n\n').slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list?.text).toContain(
      '№1 SSAW Boutique Hotel 4★ - Дадунхай\n28.12, 8 ночей, питание на базе завтрака, Standard Room\n1 000 USD',
    );
```

Стало:

```ts
    expect(list?.text).toContain(
      '№1 SSAW Boutique Hotel 4★\n📍 Дадунхай\n📅 28.12, 8 ночей\n🍽 питание на базе завтрака, номер Standard Room\n💰 1 000 USD',
    );
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
      [
        '№1 SSAW Boutique Hotel 4★ - Дадунхай',
        '28.12, 8 ночей, питание на базе завтрака',
        '🛏 2 взр.: Standard Room - 1 000 USD',
        '🛏 2 взр.: Superior Room - 1 100 USD',
        `Всего за 2 номера: 2 100 USD · ⭐ 9,1/10 · ${customerLink(LINKS.get('ssaw'))!}`,
      ].join('\n'),
```

Стало:

```ts
      [
        '№1 SSAW Boutique Hotel 4★',
        '📍 Дадунхай',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака',
        '🛏 2 взр.: Standard Room - 1 000 USD',
        '🛏 2 взр.: Superior Room - 1 100 USD',
        '💰 Всего за 2 номера: 2 100 USD',
        '⭐ 9,1/10 на Booking',
        `🔗 ${customerLink(LINKS.get('ssaw'))!}`,
      ].join('\n'),
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list.text).toContain(
      '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room, ✈️ Air Astana',
    );
    expect(list.text).toContain(', ✈️ SCAT\n');
```

Стало:

```ts
    expect(list.text).toContain(
      '🍽 питание на базе завтрака, номер Deluxe Twin bed Room\n✈️ Air Astana\n',
    );
    expect(list.text).toContain('\n✈️ SCAT\n');
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
import { type ListedOffer, offerList, offerListText, PRICE_LINE } from './offer-list.js';
```

Стало:

```ts
import {
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  offerList,
  offerListText,
  PRICE_LINE,
} from './offer-list.js';
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(blocks.at(-1)).toBe(
      `✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание\n${PRICE_LINE}`,
    );
```

Стало:

```ts
    expect(blocks.slice(-2)).toEqual([
      `✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание\n${PRICE_LINE}`,
      INSTAGRAM_LIST_QUESTION,
    ]);
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n2 242 USD');
    expect(differ.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('07.01, 6 ночей, питание на базе завтрака, Deluxe\n');
```

Стало:

```ts
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n💰 2 242 USD');
    expect(differ.text.split('\n\n').slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('📅 07.01, 6 ночей\n🍽 питание на базе завтрака, номер Deluxe\n');
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    expect(instagram).toContain('№1 Sea Star 4★ - Аланья');
    expect(instagram).toContain('20.12, 7 ночей, завтраки, Standard Room');
    expect(instagram.split('\n\n').at(-1)).toBe('💵 цены на сегодня');
```

Стало:

```ts
    expect(instagram).toContain('№1 Sea Star 4★\n📍 Аланья');
    expect(instagram).toContain('📅 20.12, 7 ночей\n🍽 завтраки, номер Standard Room');
    expect(instagram.split('\n\n').slice(-2)).toEqual([
      '💵 цены на сегодня',
      'Какой вариант рассказать подробнее?',
    ]);
```

Применение: `node $T/apply-step.mjs $P 2 1 .` и `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/offer-list-instagram.spec.ts apps/api/src/ai/ai-tools.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error" | head -3; done
```

Expected: `offer-list-instagram` — нет `INSTAGRAM_LIST_QUESTION`; `ai-tools.spec` — 1 (нет `LIST_ASKS`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { splitText } from '../channels/instagram/instagram-text.js';
```

Стало:

```ts
import { INSTAGRAM_TEXT_MAX_BYTES } from '../channels/instagram/instagram-text.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The most bytes of UTF-8 a part of a list of Instagram has: under the channel's 1000. */
export const INSTAGRAM_LIST_PART_MAX_BYTES = 950;
/** The most parts a list of Instagram goes in: more ran into its limit (code 4). */
export const INSTAGRAM_LIST_MAX_PARTS = 3;
```

Стало:

```ts
/** The most bytes of UTF-8 a part of a list of Instagram has: the channel's 1000, 50 to spare. */
export const INSTAGRAM_LIST_PART_MAX_BYTES = INSTAGRAM_TEXT_MAX_BYTES - 50;
/** The most parts a list of hotels of Instagram goes in: more ran into its limit (code 4). */
export const INSTAGRAM_LIST_MAX_PARTS = 3;
/**
 * The question a list of hotels of Instagram ends with, a line of its own (stage 10, part 32b: the
 * draft of the task of 25.11): the model asks no question of the choice of its own (LIST_ASKS).
 */
export const INSTAGRAM_LIST_QUESTION = 'Какой вариант рассказать подробнее?';
/** The marks of the lines of a block of a hotel of Instagram (stage 10, part 32b: the draft). */
const PLACE_MARK = '📍';
const DATE_MARK = '📅';
const MEAL_MARK = '🍽';
const PRICE_MARK = '💰';
const LINK_MARK = '🔗';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The blocks in parts of at most INSTAGRAM_LIST_PART_MAX_BYTES each, a blank line between two
 * blocks of a part, the head with the first block, the tail with the last; null when they take
 * more than INSTAGRAM_LIST_MAX_PARTS parts.
 */
function packParts(blocks: readonly string[]): string[] | null {
  const parts: string[] = [];
  let current = '';
  for (const block of blocks) {
    const joined = current === '' ? block : `${current}\n\n${block}`;
    if (current === '' || bytesOf(joined) <= INSTAGRAM_LIST_PART_MAX_BYTES) {
      current = joined;
    } else {
      parts.push(current);
      current = block;
    }
  }
  if (current !== '') parts.push(current);
  return parts.length <= INSTAGRAM_LIST_MAX_PARTS ? parts : null;
}
```

Стало:

```ts
/** A piece of a list of Instagram a part is cut before (stage 10, part 32b). */
interface ListUnit {
  text: string;
  /** What goes between it and the piece before it in one part: a blank line or a line break. */
  gap: '\n\n' | '\n';
}

/**
 * The pieces in parts of at most INSTAGRAM_LIST_PART_MAX_BYTES each, in order: a part is cut
 * between two pieces only, never inside one (stage 10, part 32b); a piece longer than that goes
 * alone (the gateway cuts it then, as any text).
 */
function packUnits(units: readonly ListUnit[]): string[] {
  const parts: string[] = [];
  let current = '';
  for (const unit of units) {
    const joined = current === '' ? unit.text : `${current}${unit.gap}${unit.text}`;
    if (current === '' || bytesOf(joined) <= INSTAGRAM_LIST_PART_MAX_BYTES) {
      current = joined;
    } else {
      parts.push(current);
      current = unit.text;
    }
  }
  if (current !== '') parts.push(current);
  return parts;
}

/**
 * The blocks in parts (packUnits), a blank line between two blocks of a part, the head with the
 * first block, the tail with the last; null when they take more than INSTAGRAM_LIST_MAX_PARTS parts.
 */
function packParts(blocks: readonly string[]): string[] | null {
  const parts = packUnits(blocks.map((text): ListUnit => ({ text, gap: '\n\n' })));
  return parts.length <= INSTAGRAM_LIST_MAX_PARTS ? parts : null;
}

/**
 * The pieces of a list of the variants or the dates of one hotel (stage 10, part 32b: `splitText`
 * cut it at a line, inside a variant): the head, then each variant from its line «№…» — or a block
 * after a blank line — to the next; the lines under a variant («✅ входит: …», its price) stay
 * with it.
 */
function listUnits(text: string): ListUnit[] {
  const units: ListUnit[] = [];
  let gap: ListUnit['gap'] = '\n';
  for (const line of text.split('\n')) {
    if (line === '') {
      gap = '\n\n';
      continue;
    }
    const last = units.at(-1);
    if (last !== undefined && gap === '\n' && !line.startsWith('№')) {
      last.text = `${last.text}\n${line}`;
    } else {
      units.push({ text: line, gap });
    }
    gap = '\n';
  }
  return units;
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party; each hotel in three lines — «№1 Name 5★ — resort», «28.12, 7 ночей,
 * meal in words, room», «price · ⭐ rating · link»; what the price includes in one line at the end.
 * The parts cut at the hotels only; when three parts cannot hold them all, the last places go —
 * the dearest, the list being by price — and `count` says how many are listed. An offer chosen
 * for a family has the line of its choice (choiceLine) after the second line (stage 9, part 6b):
 * the first hotels keep theirs while three parts hold every hotel they hold without the lines.
 */
```

Стало:

```ts
/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all; each hotel a block, a fact a line with its mark
 * (stage 10, part 32b: the draft of the task of 25.11 — «№1 Name 4★», «📍 resort», «📅 date, the
 * time of the flight, nights», «🍽 meal, room», its own airline, the landing, the beach, a family's
 * choice, what it includes, on request, «💰 price», «⭐ rating», «🔗 link»); the last block — what
 * all include, the line of the prices, and the question alone (INSTAGRAM_LIST_QUESTION). The parts
 * cut between the blocks only; when three parts cannot hold them all, the last places go — the
 * dearest, the list being by price — and `count` says how many are listed. An offer chosen for a
 * family has the line of its choice (choiceLine; stage 9, part 6b): the first hotels keep theirs
 * while three parts hold every hotel they hold without the lines.
 */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const tail = [
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    texts.priceLine,
    ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : []),
  ].join('\n');
```

Стало:

```ts
  // The last block (stage 10, part 32b): what all include, the prices, all on request — and the
  // question alone after a blank line.
  const tail = [
    [
      ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
      texts.priceLine,
      ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : []),
    ].join('\n'),
    INSTAGRAM_LIST_QUESTION,
  ].join('\n\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` - ${resortWords(resort, texts)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
        ...(room === '' || parts !== undefined ? [] : [room]),
        ...(ownAirline === undefined ? [] : [`✈️ ${ownAirline}`]),
      ].join(', '),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(told === null ? [] : [told]),
      ...(beach === null ? [] : [beach]),
      // Where the tour lands and the hotel on request (stage 10, part 17).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      // What its tour includes, when the hotels differ in it (stage 10, part 32a).
      ...(allInclude === undefined && input.includes?.[offer.id] !== undefined
        ? [includesLine(input.includes[offer.id]!)]
        : []),
      [
        parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer),
        ...(rating === undefined ? [] : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10`]),
        ...(link === null ? [] : [link]),
      ].join(' · '),
    ].join('\n');
  };
```

Стало:

```ts
    // The meal and the room of the variant (stage 10, part 32b); of several rooms — a line a room.
    const stay = [
      ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
      ...(room === '' || parts !== undefined ? [] : [`номер ${room}`]),
    ];
    // What its tour includes, when the hotels differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}`,
      ...(resort === '' ? [] : [`${PLACE_MARK} ${resortWords(resort, texts)}`]),
      `${DATE_MARK} ${[
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
      ].join(', ')}`,
      ...(stay.length === 0 ? [] : [`${MEAL_MARK} ${stay.join(', ')}`]),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(ownAirline === undefined ? [] : [`✈️ ${ownAirline}`]),
      // Where the tour lands (stage 10, part 17), the beach, a family's choice (stage 9, part 6b).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
      ...(beach === null ? [] : [beach]),
      ...(told === null ? [] : [told]),
      ...(included === undefined ? [] : [includesLine(included)]),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer)}`,
      ...(rating === undefined
        ? []
        : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10 на Booking`]),
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
    ].join('\n');
  };
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // The variants and the dates of one hotel are a line or two each: cut at the lines.
    const text = offerListText(input);
    const parts = splitText(text, INSTAGRAM_LIST_PART_MAX_BYTES);
    return { kind: input.kind, ...keyed, text: parts.join('\n\n'), parts, count: offers.length };
```

Стало:

```ts
    // The variants and the dates of one hotel (stage 10, part 32b): cut between them only.
    const parts = packUnits(listUnits(offerListText(input)));
    return { kind: input.kind, ...keyed, text: parts.join('\n\n'), parts, count: offers.length };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  listTextsOf,
  offerList,
  partyWords,
  twoInRoom,
} from './offer-list.js';
```

Стало:

```ts
  INSTAGRAM_LIST_QUESTION,
  listTextsOf,
  offerList,
  partyWords,
  twoInRoom,
} from './offer-list.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const LIST_CUT =
  'В список клиенту поместились только варианты из offers (list_shows): о других не говори; если клиент попросит ещё варианты — предложи прислать их следующим сообщением после уточнения условий.';
```

Стало:

```ts
const LIST_CUT =
  'В список клиенту поместились только варианты из offers (list_shows): о других не говори; если клиент попросит ещё варианты — предложи прислать их следующим сообщением после уточнения условий.';
/**
 * What the model is told of a list of hotels of Instagram (stage 10, part 32b): it ends with a
 * question of its own (INSTAGRAM_LIST_QUESTION) — one of the model's on the choice would be a second.
 */
const LIST_ASKS = `Список в Instagram сам заканчивается вопросом «${INSTAGRAM_LIST_QUESTION}»: свой вопрос о выборе варианта не задавай (о кровати ребёнку или номерах - можно, если так велят правила).`;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      message: unchanged
        ? LIST_UNCHANGED
        : list === null
          ? null
          : cut
            ? `${LIST_SENT} ${LIST_CUT}`
            : LIST_SENT,
```

Стало:

```ts
      message: unchanged
        ? LIST_UNCHANGED
        : list === null
          ? null
          : [
              LIST_SENT,
              ...(cut ? [LIST_CUT] : []),
              // The list of Instagram ends with its question (stage 10, part 32b).
              ...(setup.channel === 'instagram' ? [LIST_ASKS] : []),
            ].join(' '),
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/offer-list-instagram.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/channels/instagram/instagram-text.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the list of Instagram in blocks, the prices and the question last, cut between the variants only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 3: Короткая пауза между частями одного списка — `listPart`

**Files:**
- Modify: `apps/api/src/channels/send-pace.ts`, `apps/api/src/channels/send-pace.spec.ts`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/queue/queues.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/test/message-sender-pace.int-spec.ts`, `apps/api/test/hotel-photos.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/channels/send-pace.spec.ts`

Было:

```ts
import { INSTAGRAM_MIN_GAP_MS, paceOfChannel, SEND_PACE } from './send-pace.js';
```

Стало:

```ts
import {
  INSTAGRAM_MIN_GAP_MS,
  LIST_PART_GAP_MS,
  listPartPace,
  paceOfChannel,
  SEND_PACE,
} from './send-pace.js';
```

#### Правка `apps/api/src/channels/send-pace.spec.ts`

Было:

```ts
    expect(paceOfChannel('whatsapp', none)).toEqual(none);
  });
});
```

Стало:

```ts
    expect(paceOfChannel('whatsapp', none)).toEqual(none);
  });
});

describe('the pace of a part of a list after its first (stage 10, part 32b)', () => {
  it('keeps the limits of the number and the contact, a pause of 1.5 s without its random part and no typing', () => {
    const part = listPartPace(SEND_PACE);

    expect(LIST_PART_GAP_MS).toBe(1_500);
    expect(part).toEqual({
      perMinute: SEND_PACE.perMinute,
      perContactHour: SEND_PACE.perContactHour,
      gapMs: 1_500,
      gapJitterMs: 0,
    });
    // Instagram's limit stands: two seconds at least.
    expect(paceOfChannel('instagram', part).gapMs).toBe(INSTAGRAM_MIN_GAP_MS);
    expect(paceOfChannel('whatsapp', part).gapMs).toBe(1_500);
  });
});
```

#### Правка `apps/api/test/message-sender-pace.int-spec.ts`

Было:

```ts
import { paceOfSettings, SEND_PACE, type SendPace } from '../src/channels/send-pace.js';
```

Стало:

```ts
import {
  LIST_PART_GAP_MS,
  paceOfSettings,
  SEND_PACE,
  type SendPace,
} from '../src/channels/send-pace.js';
```

#### Правка `apps/api/test/message-sender-pace.int-spec.ts`

Было:

```ts
  it('shows typing for as long as the settings say', async () => {
```

Стало:

```ts
  it('sends a part of a list after the short pause of a list, without typing, and keeps it a part when it waits (stage 10, part 32b)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    // A pause of a minute and typing of three seconds for any other message.
    const pace: SendPace = { ...TYPING, gapMs: 60_000 };
    const first = await reply(phone, conversationId);
    await sender([phone], pace).send(first, false);
    await typingOver(first);
    await sender([phone], pace).send(first, false);
    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    // The first went out a moment after now: the part waits 1.5 s after it, not a minute.
    const goneAt = new Date(Date.now() + 10_000);
    await db.update(messages).set({ occurredAt: goneAt }).where(eq(messages.id, first));
    const part = await reply(phone, conversationId, 'ai', '№2 Blue Sea Hotel 3★\n💰 1 450 USD');

    await sender([phone], pace).send(part, false, false, undefined, 0, true);

    expect(channel.sent.map((message) => message.messageId)).toEqual([first]);
    expect((await startsOf(part)).at(-1)).toBe(goneAt.getTime() + LIST_PART_GAP_MS);
    const marks = await db.execute<{ part: string | null }>(
      sql`SELECT data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${part} ORDER BY start_after`,
    );
    expect(marks.rows.map((row) => row.part)).toEqual([null, 'true']);

    // Its time come: it goes at once, never typed.
    await db
      .update(messages)
      .set({ occurredAt: new Date(Date.now() - 2_000) })
      .where(eq(messages.id, first));
    await sender([phone], pace).send(part, false, false, undefined, 0, true);
    expect(channel.sent.map((message) => message.messageId)).toEqual([first, part]);
    expect(channel.prepared.map((message) => message.messageId)).toEqual([first]);
  });

  it('shows typing for as long as the settings say', async () => {
```

#### Правка `apps/api/test/hotel-photos.int-spec.ts`

Было:

```ts
    expect(jobs.rows[0]!.n).toBe('3');
  });
```

Стало:

```ts
    expect(jobs.rows[0]!.n).toBe('3');
    // The parts after the first go after the short pause of a list (stage 10, part 32b).
    const marks = await db.execute<{ id: string; part: string | null }>(
      sql`SELECT data ->> 'messageId' AS id, data ->> 'listPart' AS part FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${rows.slice(2).map((row) => row.id)}`,
    );
    expect(new Map(marks.rows.map((row) => [row.id, row.part]))).toEqual(
      new Map([
        [rows[2]!.id, null],
        [rows[3]!.id, 'true'],
      ]),
    );
  });
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/channels/send-pace.spec.ts apps/api/test/message-sender-pace.int-spec.ts apps/api/test/hotel-photos.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error" | head -3; done
```

Expected: нет `listPartPace` и `LIST_PART_GAP_MS`; у частей нет `listPart`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/channels/send-pace.ts`

Было:

```ts
/** The shortest pause between two messages of a conversation of Instagram (stage 9, part 3). */
export const INSTAGRAM_MIN_GAP_MS = 2_000;
```

Стало:

```ts
/** The shortest pause between two messages of a conversation of Instagram (stage 9, part 3). */
export const INSTAGRAM_MIN_GAP_MS = 2_000;

/**
 * The pause before a part of a list after its first (stage 10, part 32b: the dialogue of 25.11 —
 * each part waited the pause of a message and typed itself whole, 13-24 s, the list took a minute).
 */
export const LIST_PART_GAP_MS = 1_500;

/**
 * The pace of a part of a list after its first (stage 10, part 32b): the limits of the number and
 * of the contact as they are, the pause LIST_PART_GAP_MS without a random part, no typing — the
 * customer saw the list come. Instagram's two seconds stay (paceOfChannel).
 */
export function listPartPace(pace: SendPace): SendPace {
  return {
    perMinute: pace.perMinute,
    perContactHour: pace.perContactHour,
    gapMs: LIST_PART_GAP_MS,
    gapJitterMs: 0,
  };
}
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
  /**
   * How many times the message waited out the channel's limit of messages (stage 9, part 3):
   * the next wait is RATE_LIMIT_WAITS_MS of it; after the last the message fails.
   */
  rateLimitWaits?: number;
}
```

Стало:

```ts
  /**
   * How many times the message waited out the channel's limit of messages (stage 9, part 3):
   * the next wait is RATE_LIMIT_WAITS_MS of it; after the last the message fails.
   */
  rateLimitWaits?: number;
  /**
   * A part of a list after its first (stage 10, part 32b): it goes after the short pause of a list
   * (listPartPace), without typing.
   */
  listPart?: boolean;
}
```

#### Правка `apps/api/src/worker/worker.module.ts`

Было:

```ts
        dateOf(job.data.typingSince),
        job.data.rateLimitWaits ?? 0,
      ),
```

Стало:

```ts
        dateOf(job.data.typingSince),
        job.data.rateLimitWaits ?? 0,
        job.data.listPart === true,
      ),
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
          ...(typingSince === undefined || at > 0
            ? {}
            : { typingSince: typingSince.toISOString() }),
        },
```

Стало:

```ts
          ...(typingSince === undefined || at > 0
            ? {}
            : { typingSince: typingSince.toISOString() }),
          // The parts after the first (stage 10, part 32b): the short pause of a list.
          ...(at > 0 ? { listPart: true } : {}),
        },
```

#### Правка `apps/api/src/channels/outgoing-messages.ts`

Было:

```ts
    // Instagram's list in parts (stage 9, part 3): a message each, in order — MessageSender keeps
    // the order and the pace the pause between them; only the first goes right after the reply.
```

Стало:

```ts
    // Instagram's list in parts (stage 9, part 3): a message each, in order — MessageSender keeps
    // the order and the pace the pause between them; only the first goes right after the reply,
    // the others after the short pause of a list (`listPart`, stage 10, part 32b).
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
import { nextSendAt, paceLockName, paceOfChannel, type SendPace, typingTime } from './send-pace.js';
```

Стало:

```ts
import {
  listPartPace,
  nextSendAt,
  paceLockName,
  paceOfChannel,
  type SendPace,
  typingTime,
} from './send-pace.js';

/** What a job of a part of a list after its first carries on (stage 10, part 32b). */
const listPartOf = (listPart: boolean): { listPart?: true } => (listPart ? { listPart: true } : {});
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
   * `typingSince`: an AI reply whose turn showed "typing…" since then (stage 4, part 4) — the first
   * claim types only what is left of the typing time.
   */
  async send(
    messageId: string,
    lastAttempt: boolean,
    guard = false,
    typingSince?: Date,
    rateLimitWaits = 0,
  ): Promise<void> {
```

Стало:

```ts
   * `typingSince`: an AI reply whose turn showed "typing…" since then (stage 4, part 4) — the first
   * claim types only what is left of the typing time. `listPart`: a part of a list after its first
   * (stage 10, part 32b) — the short pause of a list, no typing (listPartPace).
   */
  async send(
    messageId: string,
    lastAttempt: boolean,
    guard = false,
    typingSince?: Date,
    rateLimitWaits = 0,
    listPart = false,
  ): Promise<void> {
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
    const pace = paceOfChannel(
      message.channel,
      typeof this.pace === 'function' ? await this.pace() : this.pace,
    );
```

Стало:

```ts
    const settled = typeof this.pace === 'function' ? await this.pace() : this.pace;
    // A part of a list after its first (stage 10, part 32b): the short pause, no typing.
    const pace = paceOfChannel(message.channel, listPart ? listPartPace(settled) : settled);
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId, pace, typingSince)),
```

Стало:

```ts
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId, pace, typingSince, listPart)),
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
          { messageId, rateLimitWaits: rateLimitWaits + 1 },
```

Стало:

```ts
          { messageId, rateLimitWaits: rateLimitWaits + 1, ...listPartOf(listPart) },
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
  async #claim(
    tx: Tx,
    messageId: string,
    pace: SendPace,
    typingSince: Date | undefined,
  ): Promise<Claim> {
```

Стало:

```ts
  async #claim(
    tx: Tx,
    messageId: string,
    pace: SendPace,
    typingSince: Date | undefined,
    listPart: boolean,
  ): Promise<Claim> {
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
        return this.#deferTo(tx, messageId, new Date(message.sendingUntil.getTime() + 1_000));
```

Стало:

```ts
        return this.#deferTo(
          tx,
          messageId,
          new Date(message.sendingUntil.getTime() + 1_000),
          listPart,
        );
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
        return this.#deferTo(tx, messageId, new Date(at));
```

Стало:

```ts
        return this.#deferTo(tx, messageId, new Date(at), listPart);
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred);
```

Стало:

```ts
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred, listPart);
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
      return this.#deferTo(tx, messageId, message.typingUntil);
```

Стало:

```ts
      return this.#deferTo(tx, messageId, message.typingUntil, listPart);
```

#### Правка `apps/api/src/channels/message-sender.ts`

Было:

```ts
  async #deferTo(tx: Tx, messageId: string, at: Date): Promise<Claim> {
    await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: at });
    return { deferred: at };
  }
```

Стало:

```ts
  /** The message's job again at `at`; a part of a list stays one (stage 10, part 32b). */
  async #deferTo(tx: Tx, messageId: string, at: Date, listPart: boolean): Promise<Claim> {
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, ...listPartOf(listPart) },
      { tx, startAfter: at },
    );
    return { deferred: at };
  }
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/channels/send-pace.spec.ts apps/api/src/channels/message-sender-order.spec.ts apps/api/test/message-sender-pace.int-spec.ts apps/api/test/message-sender.int-spec.ts apps/api/test/hotel-photos.int-spec.ts apps/api/test/outgoing-messages.int-spec.ts apps/api/test/instagram-pipeline.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(channels): the parts of a list after its first go after a short pause, without typing

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 4: Текст канала Instagram по черновику — миграция 0070

**Files:**
- Create: `apps/api/drizzle/0070_instagram_look.sql`, `apps/api/drizzle/meta/0070_snapshot.json` (копия `0069_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-instagram.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, счётчики миграций и версий `system.channel.instagram` — `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`

Решение о тестах 0068 и 0069 в `migrate.int-spec.ts`: они проверяют свою миграцию, но запускали все следующие (`runMigrations(url)`) и считали их тексты — теперь каждая запускается одна (`migrationsUpTo`), и следующие миграции этих тестов больше не меняют.

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-instagram.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTAGRAM_LOOK, INSTAGRAM_LOOK_MARK } from './prompt-additions.js';

const MIGRATION_0070 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0070_instagram_look.sql'),
  'utf8',
);
const MIGRATION_0050 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0050_prompts_by_channel.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the text of the channel of Instagram by the draft of 25.11 (stage 10, part 32b)', () => {
  const [was, now] = INSTAGRAM_LOOK;

  it('is the text of migration 0070 word for word, once: the five lines replaced, else the draft first', () => {
    expect(quotedIn(MIGRATION_0070)).toEqual([was, was, was, now, was, now, INSTAGRAM_LOOK_MARK]);
    expect(MIGRATION_0070).toContain(`WHERE "key" = 'system.channel.instagram' AND "active"`);
    expect(now).toContain(INSTAGRAM_LOOK_MARK);
    expect(was).not.toContain(INSTAGRAM_LOOK_MARK);
  });

  it('replaces the five lines of migration 0050, their dashes made short by 0064', () => {
    expect(MIGRATION_0050.replace(/[—–]/gu, '-')).toContain(`$prompt$${was}$prompt$`);
    expect(was).toContain('короткими пунктами со знаком «- »');
  });

  it('tells no line to begin with «-», a point with an emoji, a blank line between the parts, the question last', () => {
    expect(now.split('\n')).toHaveLength(10);
    expect(now).toContain('Строку не начинай со знака «-»');
    expect(now).toContain('нет подходящего - с «▫️»');
    expect(now).toContain('Между частями сообщения ставь пустую строку');
    expect(now).toContain('Вопрос клиенту пиши последней строкой');
    expect(now).toContain('Сообщение - не длиннее 900 знаков.');
    expect(now).not.toMatch(/^[-•*]\s/mu);
    expect(now).not.toMatch(/[—–]/u);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  INSTAGRAM_PHONE,
  SALES_CHARTER,
```

Стало:

```ts
  INSTAGRAM_LOOK,
  INSTAGRAM_PHONE,
  SALES_CHARTER,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 70 });
```

Стало:

```ts
    expect(result).toEqual({ applied: 71 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0065 (stage 10, part 26): the phone of the customer.
      { key: 'system.channel.instagram', version: 3, active: true },
```

Стало:

```ts
      // Migration 0065 (stage 10, part 26): the phone of the customer.
      { key: 'system.channel.instagram', version: 3, active: false },
      // Migration 0070 (stage 10, part 32b): the look of Instagram, no «- » at the start of a line.
      { key: 'system.channel.instagram', version: 4, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '70' }]);
  });
```

Стало:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
  });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '70' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 70 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '70' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 71 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 16 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 16 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 19 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 20 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '70' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // And 0069 (stage 10, part 31): the sales a version of their own.
    expect(await runMigrations(url)).toEqual({ applied: 2 });

    // The four keys, a version each; the sales of 0069; the others as they were.
```

Стало:

```ts
    // 0068 alone (stage 10, part 32b: the migrations after it change other texts).
    const upTo0068 = await migrationsUpTo('0068_kyrgyz_handoff_time');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0068.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0068.remove();
    }

    // The four keys, a version each; the others as they were.
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        case 'system.sales':
          return next(`${row.content}\n\n${SALES_CHARTER}`);
        default:
```

Стало:

```ts
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        default:
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const of0068 = (await sales()).find((row) => row.active)!;
    expect(of0068.content).not.toContain('Чартер и регулярный рейс');

    expect(await runMigrations(url)).toEqual({ applied: 1 });
```

Стало:

```ts
    const of0068 = (await sales()).find((row) => row.active)!;
    expect(of0068.content).not.toContain('Чартер и регулярный рейс');

    // 0069 alone (stage 10, part 32b: the migrations after it change other texts).
    const upTo0069 = await migrationsUpTo('0069_sales_charter_first');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0069.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0069.remove();
    }
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_CHARTER}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_CHARTER}` },
    ]);
  });

  it('gives Instagram the text of the draft once: its five lines replaced, an owner’s text kept after it; 0070 run again changes nothing (stage 10, part 32b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0069_sales_charter_first');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const instagram = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.channel.instagram' ORDER BY version",
      );
    const [was, now] = INSTAGRAM_LOOK;
    const others = () =>
      query<{ key: string; version: number }>(
        url,
        "SELECT key, version FROM prompts WHERE active AND key <> 'system.channel.instagram' ORDER BY key",
      );
    const of0069 = (await instagram()).find((row) => row.active)!;
    expect(of0069).toEqual({
      version: 3,
      active: true,
      content: `${was}\n\n${INSTAGRAM_PHONE}`,
    });
    const othersBefore = await others();

    const upTo0070 = await migrationsUpTo('0070_instagram_look');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0070.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0070.remove();
    }

    // The five lines replaced by the draft, the block of the phone kept; no other text changes.
    const after = await instagram();
    expect(after.filter((row) => row.active)).toEqual([
      { version: 4, active: true, content: `${now}\n\n${INSTAGRAM_PHONE}` },
    ]);
    expect(await others()).toEqual(othersBefore);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0070_instagram_look.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0070 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0070();
      expect(await instagram()).toEqual(after);
      // An administrator's text: the draft before it, the text kept whole; once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 10, 'Свой текст Instagram.', true)",
      );
      await run0070();
      await run0070();
      // The five lines alone, nothing after them: the draft alone.
      await client.query(
        "UPDATE prompts SET active = false WHERE key = 'system.channel.instagram'",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.channel.instagram', 20, $1, true)",
        [was],
      );
      await run0070();
    } finally {
      await client.end();
    }
    expect((await instagram()).slice(-4)).toEqual([
      { version: 10, active: false, content: 'Свой текст Instagram.' },
      { version: 11, active: false, content: `${now}\n\nСвой текст Instagram.` },
      { version: 20, active: false, content: was },
      { version: 21, active: true, content: now },
    ]);
  });
});
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0067; part 30: 0068; part 31: 0069).
    expect(await runMigrations(url)).toEqual({ applied: 24 });
```

Стало:

```ts
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070).
    expect(await runMigrations(url)).toEqual({ applied: 25 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // part 31: the charters first (0069).
    expect(reopened).toBe(30);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 30 });
```

Стало:

```ts
    // part 31: the charters first (0069); part 32b: the look of Instagram (0070).
    expect(reopened).toBe(31);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 31 });
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              'system.channel.instagram': 3,
```

Стало:

```ts
              // 0070 (stage 10, part 32b): the look of Instagram.
              'system.channel.instagram': 4,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          'system.channel.instagram': 3,
```

Стало:

```ts
          // Migration 0070 (stage 10, part 32b): the look of Instagram.
          'system.channel.instagram': 4,
```

Применение: `node $T/apply-step.mjs $P 4 1 .` и `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/prompt-additions-instagram.spec.ts apps/api/test/migrate.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error" | head -3; done
```

Expected: нет файла миграции 0070 и `INSTAGRAM_LOOK`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/**
 * What migration 0068 takes away from the active `system.style` (stage 10, part 30; the owner,
```

Стало:

```ts
/**
 * What migration 0070 replaces at the start of the active `system.channel.instagram` (stage 10,
 * part 32b; the owner, 2026-11-25: «структура текста в Instagram выглядит плохо, разметка должна
 * быть под Instagram» — Instagram makes the lines of «- » a list with «·» and an indent): [the five
 * lines of 0050 as 0064 left them, the draft of the task — no line begun with «-», a point with an
 * emoji, blank lines between the parts, the question last]. A text that does not begin with the
 * five lines (an administrator's) gets the draft before it, kept whole. The texts of the migration,
 * word for word (prompt-additions-instagram.spec.ts).
 */
export const INSTAGRAM_LOOK: readonly [string, string] = [
  `Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.`,
  `Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Строку не начинай со знака «-»: Instagram сам делает из него список с отступом, и текст выглядит криво. Со знаков «*», «•» и с цифры с точкой тоже не начинай.
В Instagram это правило заменяет знак «- » из общего стиля и из приветствия.
Пункт начинай со смайлика по смыслу: 📅 даты, 👥 кто едет, ✈️ перелёт, 🏨 отель, 💰 цена, ✅ что входит; нет подходящего - с «▫️».
Между частями сообщения ставь пустую строку: после первой строки, после пунктов, перед вопросом.
Вопрос клиенту пиши последней строкой, отдельно от пунктов.
В одном сообщении - не больше четырёх пунктов.
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.`,
];

/** The line of the draft migration 0070 knows itself applied by (stage 10, part 32b). */
export const INSTAGRAM_LOOK_MARK = 'Строку не начинай со знака «-»';

/**
 * What migration 0068 takes away from the active `system.style` (stage 10, part 30; the owner,
```

Создайте `apps/api/drizzle/0070_instagram_look.sql`:

```sql
-- By hand (stage 10, part 32b; the owner, 2026-11-25: «структура текста в Instagram выглядит
-- плохо, разметка должна быть под Instagram» - Instagram makes the lines of «- » a list with «·»
-- and an indent): a new version of the ACTIVE `system.channel.instagram` by the draft of the task
-- (src/ai/prompt-additions.ts, INSTAGRAM_LOOK: the same texts, a test compares them). A text that
-- begins with the five lines of 0050 as 0064 left them (the end of the text or a blank line after
-- them) gets them replaced by the draft - the block «Телефон клиента» of 0065 stays; any other text
-- (an administrator's) gets the draft, a blank line and the whole text after it. Only while the
-- text has not the draft's line «Строку не начинай со знака «-»»: run again, the migration changes
-- nothing. The active version off first (the partial unique index of one active version allows no
-- moment with two); the version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0070" AS
SELECT CASE
    WHEN left("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$)) = $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$
      AND substr("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$) + 1, 2) IN ('', E'\n\n')
    THEN $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Строку не начинай со знака «-»: Instagram сам делает из него список с отступом, и текст выглядит криво. Со знаков «*», «•» и с цифры с точкой тоже не начинай.
В Instagram это правило заменяет знак «- » из общего стиля и из приветствия.
Пункт начинай со смайлика по смыслу: 📅 даты, 👥 кто едет, ✈️ перелёт, 🏨 отель, 💰 цена, ✅ что входит; нет подходящего - с «▫️».
Между частями сообщения ставь пустую строку: после первой строки, после пунктов, перед вопросом.
Вопрос клиенту пиши последней строкой, отдельно от пунктов.
В одном сообщении - не больше четырёх пунктов.
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$ || substr("content", length($prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Главное выделяй порядком строк: важное - первой строкой, остальное - короткими пунктами со знаком «- ».
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$) + 1)
    ELSE $prompt$Канал - Instagram Direct. Отвечай одним сообщением обычным текстом.
Никакой разметки: звёздочки, подчёркивания, решётки и ссылки в формате Markdown в Instagram видны как есть - не используй их совсем.
Строку не начинай со знака «-»: Instagram сам делает из него список с отступом, и текст выглядит криво. Со знаков «*», «•» и с цифры с точкой тоже не начинай.
В Instagram это правило заменяет знак «- » из общего стиля и из приветствия.
Пункт начинай со смайлика по смыслу: 📅 даты, 👥 кто едет, ✈️ перелёт, 🏨 отель, 💰 цена, ✅ что входит; нет подходящего - с «▫️».
Между частями сообщения ставь пустую строку: после первой строки, после пунктов, перед вопросом.
Вопрос клиенту пиши последней строкой, отдельно от пунктов.
В одном сообщении - не больше четырёх пунктов.
Сообщение - не длиннее 900 знаков.
Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$ || E'\n\n' || "content"
  END AS "content"
FROM "prompts"
WHERE "key" = 'system.channel.instagram' AND "active"
  AND position($prompt$Строку не начинай со знака «-»$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.channel.instagram' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0070");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.channel.instagram', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.channel.instagram'), "content", true
FROM "prompts_0070";--> statement-breakpoint
DROP TABLE "prompts_0070";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0069_sales_charter_first",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0069_sales_charter_first",
      "breakpoints": true
    },
    {
      "idx": 70,
      "version": "7",
      "when": 1795600000000,
      "tag": "0070_instagram_look",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`:

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0069_snapshot.json','utf8'));d.prevId=d.id;d.id='7d9e4f3a-5061-4c82-9ea3-0070c3d4e5f6';fs.writeFileSync('apps/api/drizzle/meta/0070_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 4 . 3` и `node $T/apply-step.mjs $P 4 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-instagram.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0070 - the text of the channel of Instagram by the draft: no «- » at the start of a line, points with an emoji, the question last

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 5: Проверочные диалоги Instagram — без «- », список блоками

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/ai-eval-tone.spec.ts`

Решения: `ig-01-greeting` ждал строку с «- » в ответе (так велел прежний текст канала) — теперь ждёт, что её нет. Новый сценарий `ig-08-list-blocks` (живая модель — у координатора): поиск в Instagram — список блоками («📍», «📅», «💰» своими строками, вопрос последним), ни одной строки «- » ни в списке, ни в ответе; ответ без своего вопроса о выборе варианта не проверяется (живая модель).

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram; part 28: ig-07, at a handoff.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(7);
```

Стало:

```ts
    // Stage 10, part 26: ig-05 and ig-06, the phone of Instagram; part 28: ig-07, at a handoff;
    // part 32b: ig-08, the list in blocks.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(8);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toContain('ig-08-list-blocks');
```

Проверка тона ждала «- » и в `ig-01` (добавлено при применении):

#### Правка `apps/api/src/ai/eval/ai-eval-tone.spec.ts`

Было:

```ts
  it('asks the items of a list with a short hyphen in the first replies', () => {
    for (const id of ['ru-27-first-questions-short', 'ky-05-short-questions', 'ig-01-greeting']) {
      const { mentions } = expectOf(id);
      expect([id, mentions!.map(String)]).toEqual([id, ['/^-\\s/mu']]);
    }
  });
```

Стало:

```ts
  it('asks the items of a list with a short hyphen in the first replies; Instagram none (stage 10, part 32b)', () => {
    for (const id of ['ru-27-first-questions-short', 'ky-05-short-questions']) {
      const { mentions } = expectOf(id);
      expect([id, mentions!.map(String)]).toEqual([id, ['/^-\\s/mu']]);
    }
    const instagram = expectOf('ig-01-greeting');
    expect(instagram.mentions).toBeUndefined();
    expect(instagram.avoids!.map(String)).toEqual(['/^[ \\t]*[-–—•*][ \\t]/mu']);
  });
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -2
```

Expected: падает подсчёт сценариев Instagram.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        text: 'Здравствуйте, сколько стоит тур в Турцию?',
        expect: { search: false, lead: false, handoff: false, mentions: [/^-\s/mu] },
```

Стало:

```ts
        text: 'Здравствуйте, сколько стоит тур в Турцию?',
        // Stage 10, part 32b: no line begins with «- » in Instagram — a point with an emoji.
        expect: { search: false, lead: false, handoff: false, avoids: [POINT_LINE] },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
```

Стало:

```ts
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
/** A line begun with a point of a list (stage 10, part 32b): Instagram makes a list of its own. */
const POINT_LINE = /^[ \t]*[-–—•*][ \t]/mu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  {
    // Stage 10, part 30 (the owner, 2026-11-25): Kyrgyz written without its letters - the reply
    // plain Kyrgyz with ң, ө, ү, no Latin, no book words.
    id: 'ky-07-plain-alphabet',
```

Стало:

```ts
  {
    // Stage 10, part 32b (the task of 25.11, В): the list of Instagram in blocks — the resort, the
    // dates and the price each a line with its mark, the prices and the question last; no line of
    // the list or the reply begun with «- ».
    id: 'ig-08-list-blocks',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [
            /^№1 /mu,
            /^📍 /mu,
            /^📅 /mu,
            /^💰 \d/mu,
            /\n\nКакой вариант рассказать подробнее\?$/u,
          ],
          unlisted: [POINT_LINE, / · /u],
          avoids: [POINT_LINE],
        },
      },
    ],
  },
  {
    // Stage 10, part 30 (the owner, 2026-11-25): Kyrgyz written without its letters - the reply
    // plain Kyrgyz with ң, ө, ү, no Latin, no book words.
    id: 'ky-07-plain-alphabet',
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "test(ai-eval): no «- » at the start of a line in Instagram, the list in blocks; ig-08

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 6: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 32b в «Частях»), этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only d32b95fb -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only d32b95fb -- '*.ts' '*.tsx' '*.json' '*.md'; git ls-files --others --exclude-standard -- '*.md') | sort -u | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm exec vitest run apps/api/src/ai apps/api/src/channels 2>&1 | grep -E "Test Files |Tests |FAIL"
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; тесты — проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

```bash
git add -A docs
git commit -m "docs: stage 10 part 32b - the look of Instagram, its list in blocks, the short pause of a list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Что сделать координатору на сервере

1. Миграция 0070 — новая версия `system.channel.instagram` (4, если текст не правили; иначе следующая). Проверить в админке («AI» → «Тексты»): первые строки — черновик, блок «Телефон клиента» на месте.
2. Instagram, тот же запрос («2 взр на Пхукет январь» из Алматы): список блоками, «✈️ Air Astana» в шапке (или у варианта), «✅ …», последней частью — строка о ценах и «Какой вариант рассказать подробнее?»; в ответе бота нет строк с «- » (если модель напишет — код заменит на «▫️»). Снимок экрана с телефона владельца: как выглядят «▫️», «📍», «🍽» и пустые строки.
3. Журнал отправки: между частями списка ~2 с (`message deferred` с `until` через 2 с, без `message typing`), лимит Instagram (код 4, `message waits for the limit of the channel`) не встречается.
4. Живой `ai-eval`: `ig-01-greeting`, `ig-08-list-blocks` (по 3 прогона) и прежние `ig-02`…`ig-07`.

## Не проверено

- Знак «▫️» и строки со смайликом в начале на живом аккаунте (по снимкам подтверждены только «- », «№1» и смайлик).
- Пауза 2 с между частями и лимит Instagram (код 4) — живьём; при коде 4 сообщение ждёт, как раньше (`RATE_LIMIT_WAITS_MS`).
- Сколько гостиниц помещается в три части нового вида: блок стал длиннее (8–10 строк, ~300–400 байт); список из 5 вариантов с адресами Booking — 2–3 части, больше 6–7 вариантов не поместится — самые дорогие отбрасываются, как раньше, модель знает `list_shows`.

## Настоящие выводы

Применено один раз к `stage-10-part-32` (от `stage-10-part-32a` `d32b95fb`), 2026-11-25. Коммиты: `fe6524c6` (задача 1), `f288dfb4` (2), `f5938a86` (3), `3de0ec12` (4), `4fbded2f` (5), затем документы.

**Задача 1.** Тесты падают: `instagram-plain.spec` 7, `ai-replies-handoff-text.spec` 1, `eval-checks.spec` 1. После: `types-ok`; `instagram-plain` 24/24, `ai-replies-handoff-text` 3/3, `eval-checks` 34/34, `ai-replies-instagram` 2/2, `offer-list` 55/55; eslint — чисто; prettier собрал цепочку `.replace` в одну строку — план выровнен.

**Задача 2.** Тесты падают: `offer-list-instagram.spec` 4 из 5 (резка вариантов без длинных строк проходила и до кода), `ai-tools.spec` 1. После кода упали ожидания прежнего вида Instagram: `offer-list.spec` 7, `offer-list-includes.spec` 1, `settings-in-texts.spec` 1 — правки добавлены в шаг 1. После: `types-ok`; `offer-list-instagram` 5/5, `offer-list` 55/55, `offer-list-includes` 6/6, `settings-in-texts` 6/6, `ai-tools.spec` 45/45, `ai-list-flights` 13/13, `ai-hotel-variants-tool` 4/4, `ai-hotel-search-tool` 12/12, `ai-rooms-tool` 16/16, `ai-model-picks` 21/21, `instagram-text` 6/6; prettier перенёс одну строку нового теста — план выровнен.

**Задача 3.** Тесты падают: `send-pace.spec` 1 (нет `listPartPace`), `message-sender-pace.int-spec` 1, `hotel-photos.int-spec` 1 (нет `listPart`). После: `types-ok`; `send-pace` 2/2, `message-sender-order` 2/2, `message-sender-pace` 9/9, `message-sender` 28/28, `hotel-photos` 4/4, `outgoing-messages` 4/4, `instagram-pipeline` 1/1; prettier собрал `listPartOf` в одну строку — план выровнен.

**Задача 4.** Тесты падают: `prompt-additions-instagram.spec` — нет файла миграции, `migrate.int-spec` 9 (счётчики). При применении: снимок `0069` без перевода строки в конце — команда снимка тоже без него (план и код). После: `types-ok`; `prompt-additions-instagram` 3/3, `prompt-additions` 14/14, `short-dash` 3/3, `migrate.int-spec` 24/24, `ai-tables` 14/14, `prompts-store` 11/11, `prompts-api` 9/9, `ai-context.int-spec` 10/10, `deals-transfer` 22/22, `hotel-tables` 7/7, `schema` 12/12; `drizzle-kit check` — «Everything's fine».

**Задача 5.** Тесты падают: `ai-eval.spec` 1 (сценариев Instagram 7). После кода упала проверка тона `ai-eval-tone.spec` (ждала «- » и в `ig-01`) — правка добавлена в шаг 1. После: `types-ok`; `apps/api/src/ai/eval` — 14 файлов, 182/182.

**Задача 6.** `pnpm typecheck` — Done (contracts, admin, api); eslint по всем изменённым файлам от `d32b95fb` — чисто; prettier (`.ts`, `.tsx`, `.json`, `.md`) — чисто; `drizzle-kit check` — «Everything's fine»; `apps/api/src/ai` и `apps/api/src/channels` — 99 файлов, 993/993; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `check-files.mjs` — 3 файла, 0 расхождений; все 80 правок «Стало» — в коде ветки. Полный `pnpm check` не запускался (задание координатора).

Образец списка из кода (4 варианта: Crystal Bay с авиакомпанией по рейсам и Kompas «… а/к Air Astana GDS», состав разный, №1 под запросом) — две части:

```
Пхукет из Алматы, 2 взрослых
✈️ Air Astana

№1 Ramada By Wyndham Phuket Deevana 4★
📍 Пхукет
📅 26.01, 7 ночей
🍽 питание на базе завтрака, номер Deluxe
✅ входит: перелёт, проживание
🏨 отель под запрос - менеджер подтвердит
💰 2 242 USD
⭐ 7,6/10 на Booking
🔗 https://www.booking.com/hotel/th/ramada-by-wyndham-phuket-deevana.html

№2 Patong Palm Hotel 4★
…
```

```
№3 Andaman Bay Resort 4★
📍 Пхукет
📅 07.01, 6 ночей
🍽 питание на базе завтрака, номер Deluxe
✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание
💰 2 390 USD
⭐ 8,4/10 на Booking
🔗 https://www.booking.com/hotel/th/andaman-bay-resort.html

№4 Kata Sea Breeze 5★
…

💰 цены актуальны на момент просчёта

Какой вариант рассказать подробнее?
```
