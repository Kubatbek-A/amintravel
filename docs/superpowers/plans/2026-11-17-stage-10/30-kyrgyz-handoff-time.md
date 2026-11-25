# Этап 10, часть 30 — простой кыргызский, плавная передача менеджеру, время в диалоге

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть простая (тексты бота, сведения для модели, сценарии `ai-eval`), но с миграцией **0068** — новыми версиями действующих текстов; вид части решает координатор. Полный `pnpm check` в этой пачке не запускается (решение владельца: одна выкладка в конце пачки, `pnpm check` — у координатора на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, задачи 1 и 6 (замечания владельца 2026-11-25).

- Задача 1: по-кыргызски бот пишет книжно («виза талап кылынбайт», «ыктымал», «тастыктайт»); правила разговорной речи и алфавита (ң, ө, ү) нет нигде; приветствие — калька с русского.
- Задача 6: при передаче менеджеру диалог обрывается сухой фразой «Менеджер скоро ответит вам здесь» (её диктуют `system.handoff`, `AI_RULES` и сообщение `handoff_to_human`); срока ответа по часам работы нет ни в `handoff_to_human`, ни в готовом тексте `service.handoff`; модель не знает ни времени суток, ни того, что клиент вернулся через три дня.

**Правило владельца 2026-11-23:** тон и манера — через тексты (`system.*`, `service.*`), не через код; в коде — только факты и данные. Поэтому: как говорить по-кыргызски, как передавать менеджеру, как здороваться по времени и что делать после перерыва — в новых версиях текстов (миграция 0068); код даёт модели только факты: `reply_promise` и `work_time` в ответе `handoff_to_human`, строку времени и строку перерыва в «Сведениях хода», срок ответа на месте метки в `service.handoff`.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-30` от `main` `982bf569` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», одинаковые счётчики — командой шага), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| `system.style` (0068) | Строка «По-кыргызски - так же, на «Сиз», без «эже» и «байке».» | Строки нет; в конце блоки «По-кыргызски» (разговорно, как менеджер в Бишкеке в WhatsApp; книжные слова не писать; русские слова тур, виза, отель… как есть; «Сиз», без «эже», «байке», сленга; кириллица с ң, ө, ү, даже если клиент пишет без них или латиницей; пять пар «так нельзя - так нужно») и «Время и перерыв в диалоге» (приветствие по времени Бишкека; ночью не обещать «сейчас»; после перерыва цены не называть как сегодняшние, предложить проверить заново) |
| `system.handoff` (0068) | «- Клиент просит менеджера или недоволен - вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.» | «… вызови handoff_to_human и скажи клиенту о передаче, как в блоке «Как передать менеджеру» ниже.» + блок «Как передать менеджеру»: почему передаёт, срок из `reply_promise`, без вопросов к клиенту, приглашение «Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.», тёплое завершение, образец |
| `service.greeting` (0068) | «Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.» | «Амин Трэвел ассистентимин, тур тандоого жардам берем.» (черновик задачи, владелец вычитает) |
| `service.handoff` (0068) | «Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.» | Четыре строки: извинение, «Ваш вопрос передан менеджеру.», метка `{срок ответа}`, приглашение написать вопросы |
| `ai-replies.ts` | Текст `service.handoff` уходит как есть | `handoffText`: метка `{срок ответа}` заменяется сроком `business.replyPromise` по `business.workHours` сейчас; текст без метки — как есть; настройки не прочитаны — их значения по умолчанию |
| Подсказка `service.handoff` в админке | «Готовый текст, который клиент получает дословно…» | + «Вместо {срок ответа} AI подставляет срок ответа менеджера…» |
| `handoff_to_human` | `message`: «…Коротко скажи клиенту, что менеджер скоро ответит здесь; новых вопросов не задавай.» | + `reply_promise`, `work_time`; `message` — факты (`HANDED_OVER`): дальше пишет менеджер, срок — `reply_promise`, как сказать — в правилах передачи |
| `AI_RULES` | «— вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.» | «— вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.» |
| «Сведения хода» (`assembleContext`) | «- Сегодня 2026-11-25, среда (время Бишкека).» | Та же строка + «- Сейчас 21:40 (время Бишкека), нерабочее время турфирмы.» + при перерыве больше суток: «- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 22.11, 3 дня назад; цены и места прежних подборок с тех пор могли измениться.» |
| `AiTurn` | `build(id, { historyMessages })` | + `workHours` (`business.workHours`); миры `ai-eval` и тестового чата передают их дальше |
| `ai-eval` | — | Нарушения `kyrgyz_letters`, `latin_in_reply`, `bookish_kyrgyz` (ожидание `kyrgyzPlain`); шаг `pauseDays`; настройка сценария `business.workHours`; сценарии `ky-07-plain-alphabet`, `ru-129-handoff-work-hours`, `ru-130-handoff-off-hours`, `ru-131-back-after-days` |

**Не меняется.** Определение языка клиента кодом (`ai-context.ts`, `languageOf`); `system.role` («Отвечай на языке клиента.» — правило языка уже в `system.style`); тексты, которые код пишет сам (список вариантов по-русски — отдельная задача, «не проверено» задачи 1); история сообщений — без дат и времени; `HANDOFF_FALLBACK_TEXT` (текст при сбое базы); после передачи бот молчит, как сейчас (решение владельца).

## Решения автора

1. **Одна миграция 0068 на четыре ключа**, как 0064: по ключу — замена фразы (`replace`) и блок в конце, только если в тексте нет его первой строки. Нет фразы (текст администратора) — фраза не меняется; ключ, текст которого не изменился, версии не получает; повторный прогон ничего не меняет. Тексты строятся от последней версии в миграциях репозитория (тире короткие после 0064). На чистой базе версии: `system.style` 4, `system.handoff` 3, `service.greeting` 4, `service.handoff` 3. На сервере (по задаче) `system.style` 3, `system.handoff` 2, `service.handoff` 2 — получат 4, 3, 3; `service.greeting` там версия 4 (в репозитории 3): если в ней есть фраза «Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.» (по задаче — есть), получит 5, иначе останется как есть. `system.role` не меняется (на сервере 6, в репозитории 4).
2. **Блок «По-кыргызски» — в конце `system.style`, а не на месте старой строки:** так он добавляется и к тексту администратора, и проверяется по первой строке, как блоки 0058/0064; старая строка убирается заменой. Пары «так нельзя - так нужно» — строками «- «…» - «…»» (одна пара — одна строка; правило «одно предложение в строке»).
3. **`service.handoff` — один текст с меткой `{срок ответа}`** (решение координатора: «подстановку срока в один текст, если это не ломает редактирование»): метка — обычный текст, админка его хранит как есть, i18next подставляет только `{{…}}`, поэтому подсказка с `{срок ответа}` выводится буквально. Срок — тот же `replyPromiseAt` (`business.replyPromise` по `business.workHours`), что у заявки; два текста срока владелец уже правит в настройке. Без метки текст уходит как есть.
4. **Время — отдельной строкой сразу после даты, с точностью до минуты, без округления.** «Сведения хода» — последний элемент запроса, после истории; в истории их нет (история собирается из сообщений базы). Значит, новая минута меняет только этот последний элемент — тот же, что уже меняется каждый день из-за даты, — и не трогает префикс, который кэширует OpenAI (инструменты, инструкции, история). Сильнее, чем строка даты, кэш строка времени не сбивает; округлять не нужно. Внутри одного хода (несколько проходов модели с инструментами) строка одна и та же.
5. **Перерыв — константа `CONVERSATION_BREAK_MS` = сутки** (решение координатора). Считается между первым из подряд идущих последних сообщений клиента и сообщением перед ними (ответом AI или менеджера): так серия «Салам» + «есть туры?» за минуту не прячет перерыв перед ней. «N дней назад» — по календарю Бишкека. Даты к сообщениям истории не добавляются (координатор подтвердил: удлиняет запрос и сбивает кэш).
6. **Признак рабочего времени в «Сведениях хода»** — по `business.workHours`, которые читает `AiTurn` (`settingOf`: заглушка теста — значение по умолчанию) и передаёт в `build`; так тот же признак получают реальный ход, `ai-eval` и тестовый чат. Без часов (сборка контекста вне хода) — только время.
7. **`handoff_to_human`**: `reply_promise` и `work_time` — по `new Date()`, как `create_lead`. Сообщение модели — факты (как в части 25): что дальше пишет менеджер и где срок; формулировку даёт блок «Как передать менеджеру». Та же сухая фраза в `AI_RULES` заменена ссылкой на правила передачи (отпечаток `AI_RULES` в `settings-in-texts.spec.ts` обновлён).
8. **`ai-eval`, кыргызский:** три кода нарушений в `eval-checks.ts` (`kyrgyzViolations`): нет ни одной ң/ө/ү; латинское слово вне ссылок, кодов валют и питания и вне слов из ответов инструментов хода и списка (названия отелей и номеров); книжное слово (`BOOKISH_KYRGYZ` — те же семь, что названы в `system.style`, тест сверяет). Включаются ожиданием шага `kyrgyzPlain`, а не во всех кыргызских диалогах: в старых сценариях их не было.
9. **`ai-eval`, время:** «рабочее время» и «ночь» сценариев не зависят от часа запуска: сценарий задаёт `business.workHours` — всегда рабочее (`00:00-23:59` все дни) или почти никогда (`00:00-00:01`); так `reply_promise` и строка «Сейчас» детерминированы (кроме одной минуты в сутки). «Клиент вернулся через три дня» — шаг `pauseDays: 3`: прежние сообщения диалога сдвигаются на три дня назад (`EvalDialogue.pause`).

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `db:check`, `pnpm build`.
2. Живая модель, поставщик и сервер не используются.
3. Новые тексты кода и промптов — без «—» и «–».

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/30-kyrgyz-handoff-time.md`, рабочая папка — корень ветки.

---

### Task 1: Миграция 0068 — простой кыргызский, плавная передача, время и перерыв

**Files:**
- Create: `apps/api/drizzle/0068_kyrgyz_handoff_time.sql`, `apps/api/drizzle/meta/0068_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/migrate.int-spec.ts`; счётчики миграций и версий текстов в тестах базы (список — в шаге 1)

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
import {
  HANDOFF_PROMPT,
  INSTAGRAM_PHONE,
```

Стало:

```ts
import {
  GREETING_KYRGYZ,
  HANDOFF_LINE,
  HANDOFF_PROMPT,
  HANDOFF_SMOOTH,
  INSTAGRAM_PHONE,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  STYLE_EMOJI_LINE,
  STYLE_TONE,
} from './prompt-additions.js';
```

Стало:

```ts
  REPLY_PROMISE_MARK,
  SERVICE_HANDOFF,
  STYLE_EMOJI_LINE,
  STYLE_KYRGYZ,
  STYLE_KYRGYZ_LINE,
  STYLE_TIME,
  STYLE_TONE,
} from './prompt-additions.js';
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0066 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0066_sales_dates_short.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0066 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0066_sales_dates_short.sql'),
  'utf8',
);
const MIGRATION_0068 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0068_kyrgyz_handoff_time.sql'),
  'utf8',
);
/** The texts the phrases of 0068 come from: 0050 (the style), 0047 (the greeting), 0023 (the handoff). */
const MIGRATION_0050 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0050_prompts_by_channel.sql'),
  'utf8',
);
const MIGRATION_0047 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0047_hotel_text.sql'),
  'utf8',
);
const MIGRATION_0023 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0023_ai_seed.sql'),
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
  it('makes Kyrgyz plain, the handoff smooth and tells the time by migration 0068, word for word (stage 10, part 30)', () => {
    const first = (block: string) => block.split('\n')[0]!;
    expect(quotedIn(MIGRATION_0068)).toEqual([
      STYLE_KYRGYZ_LINE.slice(1),
      first(STYLE_KYRGYZ),
      STYLE_KYRGYZ,
      first(STYLE_TIME),
      STYLE_TIME,
      ...HANDOFF_LINE,
      first(HANDOFF_SMOOTH),
      HANDOFF_SMOOTH,
      ...GREETING_KYRGYZ,
      ...SERVICE_HANDOFF,
    ]);
    // What is replaced - as the migrations before left it in the database: the dashes short (0064).
    const short = (text: string) => text.replace(/[—–]/gu, '-');
    expect(short(MIGRATION_0050)).toContain(STYLE_KYRGYZ_LINE);
    expect(short(HANDOFF_PROMPT)).toContain(HANDOFF_LINE[0]);
    expect(MIGRATION_0047).toContain(GREETING_KYRGYZ[0]);
    expect(short(MIGRATION_0023)).toContain(`$prompt$${SERVICE_HANDOFF[0]}$prompt$`);
    for (const text of [STYLE_KYRGYZ, STYLE_TIME, HANDOFF_SMOOTH, ...HANDOFF_LINE.slice(1)]) {
      expect([first(text), /[—–]/u.test(text)]).toEqual([first(text), false]);
    }
    for (const text of [...GREETING_KYRGYZ.slice(1), ...SERVICE_HANDOFF.slice(1)]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    // A line - one sentence or one pair; the samples of the handoff are the lines of a reply.
    for (const block of [STYLE_KYRGYZ, STYLE_TIME]) {
      for (const line of block.split('\n').slice(1)) {
        expect([line, line.startsWith('- ')]).toEqual([line, true]);
      }
    }
    const samples = HANDOFF_SMOOTH.split('\n')
      .slice(1)
      .filter((line) => !line.startsWith('- '));
    expect(samples).toEqual([
      'Этот вопрос лучше уточнит наш менеджер 🙏',
      'Он ответит вам здесь в течение часа.',
      'Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.',
    ]);
    // The rules of the task: the alphabet, the book words, the words said in Russian, the pairs.
    expect(STYLE_KYRGYZ).toContain('кириллицей с буквами ң, ө, ү');
    expect(STYLE_KYRGYZ).toContain('даже если клиент сам пишет без этих букв или латиницей');
    expect(STYLE_KYRGYZ).toContain('тур, виза, отель, номер, менеджер, паспорт, заявка, трансфер');
    expect(STYLE_KYRGYZ).toContain('на «Сиз», без «эже» и «байке»');
    expect(STYLE_KYRGYZ).toContain('- «виза талап кылынбайт» - «виза керек эмес»');
    expect(STYLE_KYRGYZ.split('\n').filter((line) => /^- «.+» - «.+»$/u.test(line))).toHaveLength(
      5,
    );
    // The handoff: no question the AI would have to answer, the term of reply_promise, the invitation.
    expect(HANDOFF_LINE[1]).not.toContain('скоро ответит');
    expect(HANDOFF_SMOOTH).toContain('reply_promise');
    expect(HANDOFF_SMOOTH).toContain('не задавай вопросов');
    expect(STYLE_TIME).toContain('reply_promise');
    expect(STYLE_TIME).toContain('«Клиент вернулся после перерыва»');
    // The greeting: one phrase of the Kyrgyz greeting; the text of the handoff: the mark once.
    expect(GREETING_KYRGYZ).toEqual([
      'Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.',
      'Амин Трэвел ассистентимин, тур тандоого жардам берем.',
    ]);
    expect(SERVICE_HANDOFF[1].split(REPLY_PROMISE_MARK)).toHaveLength(2);
    expect(SERVICE_HANDOFF[1].split('\n')).toHaveLength(4);
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
import {
  INSTAGRAM_PHONE,
  SALES_DATES_AIRLINE,
```

Стало:

```ts
import {
  GREETING_KYRGYZ,
  HANDOFF_LINE,
  HANDOFF_SMOOTH,
  INSTAGRAM_PHONE,
  SALES_DATES_AIRLINE,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  STYLE_EMOJI_LINE,
  STYLE_TONE,
} from '../src/ai/prompt-additions.js';
```

Стало:

```ts
  SERVICE_HANDOFF,
  STYLE_EMOJI_LINE,
  STYLE_KYRGYZ,
  STYLE_KYRGYZ_LINE,
  STYLE_TIME,
  STYLE_TONE,
} from '../src/ai/prompt-additions.js';
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'service.greeting', version: 3, active: true },
      { key: 'service.handoff', version: 1, active: false },
      { key: 'service.handoff', version: 2, active: true },
```

Стало:

```ts
      { key: 'service.greeting', version: 3, active: false },
      // Migration 0068 (stage 10, part 30): the Kyrgyz greeting plain.
      { key: 'service.greeting', version: 4, active: true },
      { key: 'service.handoff', version: 1, active: false },
      { key: 'service.handoff', version: 2, active: false },
      // Migration 0068: the term of the manager's answer, the invitation to write the rest.
      { key: 'service.handoff', version: 3, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.handoff', version: 2, active: true },
      { key: 'system.role', version: 1, active: false },
```

Стало:

```ts
      { key: 'system.handoff', version: 2, active: false },
      // Migration 0068: the handoff smooth.
      { key: 'system.handoff', version: 3, active: true },
      { key: 'system.role', version: 1, active: false },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0064: the tone, the emoji and the short hyphen.
      { key: 'system.style', version: 3, active: true },
    ]);
```

Стало:

```ts
      // Migration 0064: the tone, the emoji and the short hyphen.
      { key: 'system.style', version: 3, active: false },
      // Migration 0068: plain Kyrgyz, the time and a pause of the conversation.
      { key: 'system.style', version: 4, active: true },
    ]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { version: 13, active: true, content: `Свои правила.\n${now}` },
    ]);
  });
});
```

Стало:

```ts
      { version: 13, active: true, content: `Свои правила.\n${now}` },
    ]);
  });

  it('makes Kyrgyz plain, the handoff smooth and tells the time once: 0068 run again changes nothing, an owner’s text is kept or gets the blocks (stage 10, part 30)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0067_instagram_account');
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
    const versions = () =>
      query<{ key: string; version: number; active: boolean; content: string }>(
        url,
        "SELECT key, version, active, content FROM prompts WHERE key IN ('system.style', 'system.handoff', 'service.greeting', 'service.handoff') ORDER BY key, version",
      );
    const of0067 = await active();
    const textOf = (key: string) => of0067.find((row) => row.key === key)!.content;
    expect(textOf('system.style')).toContain(STYLE_KYRGYZ_LINE);
    expect(textOf('system.handoff')).toContain(HANDOFF_LINE[0]);
    expect(textOf('service.greeting')).toContain(GREETING_KYRGYZ[0]);
    expect(textOf('service.handoff')).toBe(SERVICE_HANDOFF[0]);

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    // The four keys, a version each; the others as they were.
    const expected = of0067.map((row) => {
      const next = (content: string) => ({ ...row, version: row.version + 1, content });
      switch (row.key) {
        case 'system.style':
          return next(
            `${row.content.replace(STYLE_KYRGYZ_LINE, '')}\n\n${STYLE_KYRGYZ}\n\n${STYLE_TIME}`,
          );
        case 'system.handoff':
          return next(`${row.content.replace(...HANDOFF_LINE)}\n\n${HANDOFF_SMOOTH}`);
        case 'service.greeting':
          return next(row.content.replace(...GREETING_KYRGYZ));
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        default:
          return row;
      }
    });
    expect(await active()).toEqual(expected);
    const style = expected.find((row) => row.key === 'system.style')!.content;
    expect(style).not.toContain('По-кыргызски - так же');
    expect(style.split('По-кыргызски (дополнение к правилам выше).')).toHaveLength(2);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0068_kyrgyz_handoff_time.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0068 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await versions();
      await run0068();
      expect(await versions()).toEqual(once);
      // An administrator's texts: a greeting without the phrase is kept, a style gets the blocks once.
      await client.query(
        "UPDATE prompts SET active = false WHERE key IN ('system.style', 'service.greeting')",
      );
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, 'Свой стиль.', true), ('service.greeting', 10, 'Своё приветствие.', true)",
      );
      await run0068();
      await run0068();
    } finally {
      await client.end();
    }
    expect(await active()).toEqual(
      expected.map((row) =>
        row.key === 'system.style'
          ? {
              key: row.key,
              version: 11,
              content: `Свой стиль.\n\n${STYLE_KYRGYZ}\n\n${STYLE_TIME}`,
            }
          : row.key === 'service.greeting'
            ? { key: row.key, version: 10, content: 'Своё приветствие.' }
            : row,
      ),
    );
  });
});
```

Одинаковые счётчики всех миграций в `migrate.int-spec.ts` (`count: '68'` и `applied: 68`):

```bash
perl -pi -e "s/count: '68'/count: '69'/g; s/applied: 68 /applied: 69 /g; s/applied: 68\}/applied: 69}/g" apps/api/test/migrate.int-spec.ts
grep -c "count: '69'\|applied: 69" apps/api/test/migrate.int-spec.ts
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`, затем команда выше и правка ниже (`git apply`).

Найдено при применении (после кода упали тесты базы, которые план сначала не учёл): счётчики миграций тестов «до 00NN, затем остальные» (`applied: N` +1), тест 0058 (вставлял версию стиля 4 — теперь она у 0068), тест 0066 (сравнивал все действующие тексты после полного прогона — теперь идёт до 0067), версии текстов в `ai-tables`, `prompts-store`, `prompts-api`, `prompts-edit-api` (`baseVersion` стиля и `service.handoff`), `ai-context.int-spec`, `deals-transfer`, `hotel-tables`, `hotel-text-migration` (фраза приветствия 0047 после 0068). Правка целиком (для `migrate.int-spec.ts` — поверх правок выше и команды счётчиков):

```diff
--- a/apps/api/test/migrate.int-spec.ts
+++ b/apps/api/test/migrate.int-spec.ts
@@ -446,7 +446,8 @@
     // the tone of part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of
     // part 27 (0066).
     // The account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 14 });
+    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
+    expect(await runMigrations(url)).toEqual({ applied: 15 });
 
     expect(
       await query(
@@ -473,7 +474,8 @@
     // 23 (0062), the dates and the airline of part 24 (0063), the tone of part 25 (0064), the phone
     // of Instagram of part 26 (0065), the other dates of part 27 (0066).
     // The account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 13 });
+    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
+    expect(await runMigrations(url)).toEqual({ applied: 14 });
 
     expect(
       await query(
@@ -497,7 +499,8 @@
     // and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of Instagram of
     // part 26 (0065), the other dates of part 27 (0066).
     // The account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 8 });
+    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
+    expect(await runMigrations(url)).toEqual({ applied: 9 });
     expect(await query(url, 'SELECT name, ai_off FROM customers')).toEqual([
       { name: 'Айгуль', ai_off: false },
     ]);
@@ -541,7 +544,8 @@
     // 0062, the dates and the airline of part 24 (0063), the tone of part 25 (0064) and the phone of
     // Instagram of part 26 (0065), the other dates of part 27 (0066).
     // The account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 6 });
+    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
+    expect(await runMigrations(url)).toEqual({ applied: 7 });
     expect(await rows()).toEqual(untouched);
 
     const sql = await readFile(join(MIGRATIONS_FOLDER, '0062_page_rejected.sql'), 'utf8');
@@ -599,7 +603,8 @@
     // refused pages of part 23 (0062), the dates and the airline of part 24 (0063), the tone of
     // part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of part 27 (0066).
     // The account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 17 });
+    // The texts of Kyrgyz, the handoff and the time of part 30 (0068).
+    expect(await runMigrations(url)).toEqual({ applied: 18 });
 
     const sales = await query<{ version: number; active: boolean; content: string }>(
       url,
@@ -673,9 +678,9 @@
     try {
       // An administrator's text of the style, active, without the block.
       await client.query("UPDATE prompts SET active = false WHERE key = 'system.style'");
-      // The style's third version is of 0064 (stage 10, part 25).
+      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30).
       await client.query(
-        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 4, 'Свой стиль', true)",
+        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 5, 'Свой стиль', true)",
       );
       const sql = await readFile(join(MIGRATIONS_FOLDER, '0058_rules_to_prompts.sql'), 'utf8');
       for (let run = 0; run < 2; run += 1) {
@@ -691,7 +696,8 @@
     );
     expect(rows.map(({ key, version, active }) => `${key} ${version} ${active}`)).toEqual([
       'system.handoff 1 false',
-      'system.handoff 2 true',
+      'system.handoff 2 false',
+      'system.handoff 3 true',
       'system.sales 1 false',
       'system.sales 2 false',
       'system.sales 3 false',
@@ -706,7 +712,8 @@
       'system.style 2 false',
       'system.style 3 false',
       'system.style 4 false',
-      'system.style 5 true',
+      'system.style 5 false',
+      'system.style 6 true',
     ]);
     expect(
       rows.at(-1)!.content.startsWith('Свой стиль\n\nЯзык ответа и проверка перед отправкой.\n'),
@@ -1131,8 +1138,15 @@
     expect(sales0065.version).toBe(9);
     expect(sales0065.content).toContain(was);
 
-    // 0066 and the account of Instagram of part 29 (0067).
-    expect(await runMigrations(url)).toEqual({ applied: 2 });
+    // 0066 and the account of Instagram of part 29 (0067); the texts of part 30 (0068) not yet.
+    const upTo0067 = await migrationsUpTo('0067_instagram_account');
+    try {
+      expect(await runMigrations(url, { migrationsFolder: upTo0067.folder })).toEqual({
+        applied: 2,
+      });
+    } finally {
+      await upTo0067.remove();
+    }
 
     // The sales alone: the line replaced, once.
     expect(await active()).toEqual(
diff --git a/apps/api/test/ai-context.int-spec.ts b/apps/api/test/ai-context.int-spec.ts
index 2c9cff68..6b04e6bf 100644
--- a/apps/api/test/ai-context.int-spec.ts
+++ b/apps/api/test/ai-context.int-spec.ts
@@ -207,8 +207,9 @@ describe('the context of a turn', () => {
       // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19), 0061
       // (part 22), 0063 (part 24), 0064 (part 25) and 0066 (part 27).
       'system.sales': 10,
-      'system.handoff': 2,
-      'system.style': 3,
+      // Migration 0068 (stage 10, part 30): Kyrgyz, the handoff and the time.
+      'system.handoff': 3,
+      'system.style': 4,
       'system.channel.whatsapp': 5,
     });
     expect(first!.promptVersions).not.toHaveProperty('system.channel.instagram');
@@ -230,8 +231,9 @@ describe('the context of a turn', () => {
     expect(turn).toContain('Номер телефона клиента известен из WhatsApp');
     expect(turn).toContain('Это первый ответ клиенту');
     expect(context).toMatchObject({ language: 'ky', firstReply: true });
-    // Migration 0064 (stage 10, part 25): the greeting's third version, short dashes.
-    expect(context!.promptVersions['service.greeting']).toBe(3);
+    // Migration 0064 (stage 10, part 25): the greeting's third version, short dashes; 0068 (part
+    // 30): the fourth, plain Kyrgyz.
+    expect(context!.promptVersions['service.greeting']).toBe(4);
   });
 
   it('does not greet again once the AI replied, or once the customer agreed', async () => {
diff --git a/apps/api/test/ai-tables.int-spec.ts b/apps/api/test/ai-tables.int-spec.ts
index 4ec1dda9..7e93347a 100644
--- a/apps/api/test/ai-tables.int-spec.ts
+++ b/apps/api/test/ai-tables.int-spec.ts
@@ -461,12 +461,13 @@ describe('the tables of the AI and the leads', () => {
               'system.role': 4,
               // 0066 (stage 10, part 27): the sales' tenth.
               'system.sales': 10,
-              'system.handoff': 2,
-              'system.style': 3,
+              // 0068 (stage 10, part 30): Kyrgyz, the handoff and the time.
+              'system.handoff': 3,
+              'system.style': 4,
               'system.channel.whatsapp': 5,
               'system.channel.instagram': 3,
-              'service.greeting': 3,
-              'service.handoff': 2,
+              'service.greeting': 4,
+              'service.handoff': 3,
               'service.after_lead': 2,
             }[row.key] && row.createdBy === null,
       ),
diff --git a/apps/api/test/deals-transfer.int-spec.ts b/apps/api/test/deals-transfer.int-spec.ts
index a360e837..26473700 100644
--- a/apps/api/test/deals-transfer.int-spec.ts
+++ b/apps/api/test/deals-transfer.int-spec.ts
@@ -311,8 +311,8 @@ describe('the transfer of the leads and the conversations into deals', () => {
     // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053; part 3: 0054; part 7:
     // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059; part 20: 0060; part 22:
     // 0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065; part 27: 0066; part 29:
-    // 0067).
-    expect(await runMigrations(url)).toEqual({ applied: 22 });
+    // 0067; part 30: 0068).
+    expect(await runMigrations(url)).toEqual({ applied: 23 });
 
     await client.query(`SELECT pg_notify('amin_changes', '{"marker":"done"}')`);
     await vi.waitFor(() => expect(announced).toContainEqual({ marker: 'done' }));
diff --git a/apps/api/test/hotel-tables.int-spec.ts b/apps/api/test/hotel-tables.int-spec.ts
index 5a3af205..d439378a 100644
--- a/apps/api/test/hotel-tables.int-spec.ts
+++ b/apps/api/test/hotel-tables.int-spec.ts
@@ -239,12 +239,12 @@ describe('the tables of the hotels', () => {
     // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
     // part 24: the dates and the airline of the list; part 25: the tone and the short dashes;
     // part 26: the phone of Instagram; part 27: the other dates of the list).
-    // And part 29: the account of Instagram (0067).
-    expect(reopened).toBe(28);
+    // And part 29: the account of Instagram (0067); part 30: Kyrgyz, the handoff, the time (0068).
+    expect(reopened).toBe(29);
 
     const again = await runMigrations(url);
 
-    expect(again).toEqual({ applied: 28 });
+    expect(again).toEqual({ applied: 29 });
     const { rows } = await client.query<{ count: string }>(
       'SELECT count(*) FROM hotel_links WHERE booking_status = $1',
       ['manual'],
diff --git a/apps/api/test/hotel-text-migration.int-spec.ts b/apps/api/test/hotel-text-migration.int-spec.ts
index 989002e0..f7e30175 100644
--- a/apps/api/test/hotel-text-migration.int-spec.ts
+++ b/apps/api/test/hotel-text-migration.int-spec.ts
@@ -47,7 +47,8 @@ describe('migration 0047_hotel_text', () => {
     expect(rows[0]!.content).toContain('На связи ассистент Амин Трэвел');
     expect(rows[0]!.content).toContain('буду рада помочь');
     expect(rows[0]!.content).toContain('Ваши сообщения используются только для подбора тура.');
-    expect(rows[0]!.content).toContain('Амин Трэвел ассистенти байланышта');
+    // The Kyrgyz phrase of 0047 made plain by 0068 (stage 10, part 30).
+    expect(rows[0]!.content).toContain('Амин Трэвел ассистентимин, тур тандоого жардам берем.');
 
     const history = await client.query<{ n: number }>(
       "SELECT count(*)::int AS n FROM prompts WHERE key = 'service.greeting' AND NOT active",
diff --git a/apps/api/test/prompts-api.int-spec.ts b/apps/api/test/prompts-api.int-spec.ts
index bdf3cdaa..f8c39f02 100644
--- a/apps/api/test/prompts-api.int-spec.ts
+++ b/apps/api/test/prompts-api.int-spec.ts
@@ -114,15 +114,15 @@ describe('the prompts of the «AI» section', () => {
     });
 
     expect(added.statusCode).toBe(201);
-    // The second version is of migration 0064 (stage 10, part 25).
+    // The second version is of migration 0064 (stage 10, part 25), the third of 0068 (part 30).
     expect(PromptVersionSchema.parse(added.json())).toMatchObject({
       key: 'service.handoff',
-      version: 3,
+      version: 4,
       active: true,
       content: 'Передаю ваш вопрос менеджеру.',
       createdBy: admin.manager.name,
     });
-    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(3);
+    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(4);
 
     const back = await call('POST', '/prompts/service.handoff/activate', { body: { version: 1 } });
 
@@ -130,12 +130,12 @@ describe('the prompts of the «AI» section', () => {
     expect(PromptVersionSchema.parse(back.json())).toMatchObject({ version: 1, active: true });
     expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(1);
     const second = PromptVersionSchema.parse(
-      (await call('GET', '/prompts/service.handoff/versions/3')).json(),
+      (await call('GET', '/prompts/service.handoff/versions/4')).json(),
     );
     expect(second).toMatchObject({ active: false, content: 'Передаю ваш вопрос менеджеру.' });
     const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('prompt '));
     expect(lines.map((entry) => [entry['msg'], entry['key'], entry['version']])).toEqual([
-      ['prompt version added', 'service.handoff', 3],
+      ['prompt version added', 'service.handoff', 4],
       ['prompt version activated', 'service.handoff', 1],
     ]);
     expect(JSON.stringify(lines)).not.toContain('Передаю');
diff --git a/apps/api/test/prompts-edit-api.int-spec.ts b/apps/api/test/prompts-edit-api.int-spec.ts
index 6899e517..f6024ab7 100644
--- a/apps/api/test/prompts-edit-api.int-spec.ts
+++ b/apps/api/test/prompts-edit-api.int-spec.ts
@@ -90,15 +90,15 @@ describe('an edit of a prompt that changes nothing or comes second', () => {
 
   it('refuses an edit started from a version that is no longer the active one (409) and writes nothing', async () => {
     // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
-    // (part 25).
-    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 3 });
+    // (part 25), the fourth of 0068 (part 30).
+    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 4 });
     expect(first.statusCode).toBe(201);
-    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 4, active: true });
+    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 5, active: true });
 
-    // The other administrator opened the text at version 3 too.
+    // The other administrator opened the text at version 4 too.
     const second = await edit(
       'system.style',
-      { content: 'Сначала спроси даты.', baseVersion: 3 },
+      { content: 'Сначала спроси даты.', baseVersion: 4 },
       other,
     );
 
@@ -108,7 +108,8 @@ describe('an edit of a prompt that changes nothing or comes second', () => {
       [1, false],
       [2, false],
       [3, false],
-      [4, true],
+      [4, false],
+      [5, true],
     ]);
     expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
     const refused = log
@@ -120,24 +121,25 @@ describe('an edit of a prompt that changes nothing or comes second', () => {
     expect(refused).toMatchObject({
       key: 'system.style',
       reason: 'PromptConflictError',
-      baseVersion: 3,
+      baseVersion: 4,
     });
     expect(JSON.stringify(log.entries())).not.toContain('спроси даты');
   });
 
   it('refuses an edit of the text that was there before going back to an earlier version', async () => {
-    // The second version is of migration 0064 (stage 10, part 25).
-    const added = await edit('service.handoff', { content: 'Передаю менеджеру.', baseVersion: 2 });
+    // The second version is of migration 0064 (stage 10, part 25), the third of 0068 (part 30).
+    const added = await edit('service.handoff', { content: 'Передаю менеджеру.', baseVersion: 3 });
     expect(added.statusCode).toBe(201);
     await app.get(PromptsStore).activate('service.handoff', 1);
 
-    const late = await edit('service.handoff', { content: 'Передаю вас.', baseVersion: 3 });
+    const late = await edit('service.handoff', { content: 'Передаю вас.', baseVersion: 4 });
 
     expect(late.statusCode).toBe(409);
     expect(await versionsOf('service.handoff')).toEqual([
       [1, true],
       [2, false],
       [3, false],
+      [4, false],
     ]);
   });
 
@@ -166,14 +168,14 @@ describe('an edit of a prompt that changes nothing or comes second', () => {
     expect(
       (await edit('service.greeting', { content: 'Привет!', baseVersion: 0 })).statusCode,
     ).toBe(400);
-    // The first version, the owner's greeting of migration 0047 (stage 6, part 5l) and its short
-    // dashes of 0064 (stage 10, part 25).
-    expect((await versionsOf('service.greeting')).length).toBe(3);
+    // The first version, the owner's greeting of migration 0047 (stage 6, part 5l), its short
+    // dashes of 0064 (stage 10, part 25) and its plain Kyrgyz of 0068 (part 30).
+    expect((await versionsOf('service.greeting')).length).toBe(4);
 
     // A tab of the panel opened before the release sends no `baseVersion`.
     const old = await edit('service.greeting', { content: 'Привет!' });
 
     expect(old.statusCode).toBe(201);
-    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 4, active: true });
+    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 5, active: true });
   });
 });
diff --git a/apps/api/test/prompts-store.int-spec.ts b/apps/api/test/prompts-store.int-spec.ts
index 1d02055f..b0f71026 100644
--- a/apps/api/test/prompts-store.int-spec.ts
+++ b/apps/api/test/prompts-store.int-spec.ts
@@ -125,12 +125,13 @@ describe('the versions of the prompts', () => {
           'system.role': 4,
           // Migration 0066 (stage 10, part 27): the sales' tenth.
           'system.sales': 10,
-          'system.handoff': 2,
-          'system.style': 3,
+          // Migration 0068 (stage 10, part 30): Kyrgyz, the handoff and the time.
+          'system.handoff': 3,
+          'system.style': 4,
           'system.channel.whatsapp': 5,
           'system.channel.instagram': 3,
-          'service.greeting': 3,
-          'service.handoff': 2,
+          'service.greeting': 4,
+          'service.handoff': 3,
           'service.after_lead': 2,
         }[key],
       ]);
@@ -358,8 +359,10 @@ describe('the versions of the prompts', () => {
       PromptContentError,
     );
 
+    // Migration 0068 (stage 10, part 30): the third, with the term of the manager's answer.
     expect(await versionsOf('service.handoff')).toEqual([
-      { version: 2, active: true },
+      { version: 3, active: true },
+      { version: 2, active: false },
       { version: 1, active: false },
     ]);
   });
```

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: оба падают (нет констант и миграции 0068).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).`;
```

Стало:

```ts
- Клиент не дал номер или отказал: не переспрашивай и оформляй заявку без телефона (customer_phone: null).`;

/**
 * What migration 0068 takes away from the active `system.style` (stage 10, part 30; the owner,
 * 2026-11-25: «по-кыргызски естественно, простым языком, кыргызским алфавитом»): the line of
 * Kyrgyz of 0050, its dash short since 0064; its rule is STYLE_KYRGYZ now. The text of the
 * migration, word for word (prompt-additions.spec.ts).
 */
export const STYLE_KYRGYZ_LINE = '\nПо-кыргызски - так же, на «Сиз», без «эже» и «байке».';

/**
 * Added to `system.style` by migration 0068 (stage 10, part 30; the live Kyrgyz replies of 15.10
 * and 16.11 were bookish, «виза талап кылынбайт»): plain speech, as a manager of Bishkek writes in
 * WhatsApp; the words said in Russian kept; the Kyrgyz letters ң, ө, ү always, Cyrillic only; the
 * pairs «так нельзя - так нужно» (drafts of the task: the owner reads them in the panel).
 */
export const STYLE_KYRGYZ = `По-кыргызски (дополнение к правилам выше).
- Пиши так, как менеджер в Бишкеке пишет клиенту в WhatsApp: простыми разговорными словами, короткими фразами.
- Книжных и канцелярских слов не пиши: «талап кылынбайт», «ыктымал», «тариздөө», «тастыктайт», «жарактуу», «сапар», «каалайсыз».
- Слова, которые в разговоре все говорят по-русски, оставляй как есть: тур, виза, отель, номер, менеджер, паспорт, заявка, трансфер, названия месяцев.
- Этим словам не подбирай редкие кыргызские замены.
- Пиши вежливо, на «Сиз», без «эже» и «байке», без просторечия и сленга.
- Остальные правила стиля те же: одно предложение в строке, вопросы пунктами, смайлики, короткий дефис.
- Пиши кириллицей с буквами ң, ө, ү: не заменяй их на н, о, у и не пиши латиницей.
- Так пиши, даже если клиент сам пишет без этих букв или латиницей.
- Так нельзя - так нужно:
- «виза талап кылынбайт» - «виза керек эмес»
- «Кайсы багытка барууну каалайсыз?» - «Кайда баргыңыз келет?»
- «менеджер тастыктайт» - «менеджер тактап берет»
- «жаан-чачындуу болушу ыктымал» - «жамгыр жаашы мүмкүн»
- «паспорт 6 ай жарактуу болушу керек» - «паспорттун мөөнөтү дагы 6 ай болушу керек»`;

/**
 * Added to `system.style` by migration 0068 (stage 10, part 30; the owner, 2026-11-25: «в
 * зависимости от текущего времени», «клиент вернулся через три дня»): the greeting by the time of
 * the turn's message, no answer «now» outside the hours of work, the prices of before not told as
 * today's after a pause of the conversation.
 */
export const STYLE_TIME = `Время и перерыв в диалоге (дополнение к правилам выше).
- Время Бишкека и рабочее ли сейчас время турфирмы, говорит строка «Сейчас» в «Сведениях хода».
- Здоровайся по этому времени: до 12:00 «Доброе утро!», с 18:00 «Добрый вечер!», днём «Здравствуйте!»; по-кыргызски всегда «Саламатсызбы!».
- В нерабочее время не обещай, что менеджер ответит сейчас или скоро: срок называй по reply_promise.
- Есть строка «Клиент вернулся после перерыва»: цены и места прежних подборок могли измениться.
- Тогда прежние цены не называй как сегодняшние: предложи проверить варианты заново и, когда клиент согласится, повтори поиск.`;

/**
 * What migration 0068 replaces in the active `system.handoff` (stage 10, part 30; the owner,
 * 2026-11-25: «диалог обрывается резко»): [the line of the request for a manager as 0064 left it,
 * its dashes short; its replacement] - the manner of the handoff is HANDOFF_SMOOTH now. The texts
 * of the migration, word for word (prompt-additions.spec.ts).
 */
export const HANDOFF_LINE: readonly [string, string] = [
  '- Клиент просит менеджера или недоволен - вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.',
  '- Клиент просит менеджера или недоволен - вызови handoff_to_human и скажи клиенту о передаче, как в блоке «Как передать менеджеру» ниже.',
];

/**
 * Added to `system.handoff` by migration 0068 (stage 10, part 30; the owner, 2026-11-25: why, the
 * term, an invitation to write the rest, warm; after the handoff the AI says nothing - no question
 * it would have to answer): the sample of the task. The text of the migration, word for word.
 */
export const HANDOFF_SMOOTH = `Как передать менеджеру (дополнение к правилам выше).
- После передачи (handoff_to_human) ты в диалоге больше не отвечаешь: дальше клиенту пишет менеджер.
- Поэтому в ответе с передачей не задавай вопросов, на которые должен ответить ты: ни «есть ли ещё вопросы?», ни «чем ещё помочь?».
- Первой строкой коротко скажи, почему передаёшь: например, «Этот вопрос лучше уточнит наш менеджер».
- Следующей строкой назови срок ответа менеджера по reply_promise из ответа handoff_to_human, своими словами и на языке клиента.
- Затем пригласи написать остальное: «Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.»
- Заверши тепло; на жалобу и недовольство - без смайликов или один сдержанный 🙏.
- Образец в рабочее время:
Этот вопрос лучше уточнит наш менеджер 🙏
Он ответит вам здесь в течение часа.
Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.
- Вне рабочего времени срок тоже из reply_promise: например, «Сейчас нерабочее время, менеджер ответит вам здесь в ближайший рабочий день после 10:00.»`;

/**
 * What migration 0068 replaces in the active `service.greeting` (stage 10, part 30; the task: «Амин
 * Трэвел ассистенти байланышта» is a calque of Russian): [the phrase of 0047; the draft of the
 * task]. The texts of the migration, word for word.
 */
export const GREETING_KYRGYZ: readonly [string, string] = [
  'Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.',
  'Амин Трэвел ассистентимин, тур тандоого жардам берем.',
];

/**
 * The mark in `service.handoff` the code puts the term of the manager's answer in place of (stage
 * 10, part 30: ai-replies.ts, handoffText): `business.replyPromise` by `business.workHours`, now.
 */
export const REPLY_PROMISE_MARK = '{срок ответа}';

/**
 * What migration 0068 replaces in the active `service.handoff` (stage 10, part 30): [the text of
 * 0023 as 0064 left it; the four lines with the mark of the term and the invitation]. The texts of
 * the migration, word for word.
 */
export const SERVICE_HANDOFF: readonly [string, string] = [
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.',
  `Извините, сейчас я не могу ответить.\nВаш вопрос передан менеджеру.\n${REPLY_PROMISE_MARK}\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.`,
];
```

Создайте `apps/api/drizzle/0068_kyrgyz_handoff_time.sql`:

```sql
-- By hand (stage 10, part 30; the owner, 2026-11-25: Kyrgyz plain and in its own alphabet; the
-- handoff smooth, with the term of the manager's answer; the time of the day and a pause of the
-- conversation; the manner - by the prompts): new versions of the ACTIVE `system.style`,
-- `system.handoff`, `service.greeting` and `service.handoff` (src/ai/prompt-additions.ts:
-- STYLE_KYRGYZ_LINE, STYLE_KYRGYZ, STYLE_TIME, HANDOFF_LINE, HANDOFF_SMOOTH, GREETING_KYRGYZ,
-- SERVICE_HANDOFF - the same texts, a test compares them). The style: the line of Kyrgyz of 0050
-- taken away, the blocks «По-кыргызски» and «Время и перерыв в диалоге» added at its end, each only
-- while the text has not its first line. The handoff: its line of the request for a manager
-- replaced, the block «Как передать менеджеру» added the same way. The greeting and the text of
-- the handoff: a phrase replaced, as 0059. A text an administrator wrote without a phrase keeps it;
-- a key whose text stays the same gets no version: run again, it changes nothing. The active
-- versions off first (the partial unique index of one active version allows no moment with two);
-- the versions before stay in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0068" AS
SELECT "key",
  CASE "key"
    WHEN 'system.style' THEN
      replace("content", E'\n' || $prompt$По-кыргызски - так же, на «Сиз», без «эже» и «байке».$prompt$, '')
      || CASE WHEN position($prompt$По-кыргызски (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$По-кыргызски (дополнение к правилам выше).
- Пиши так, как менеджер в Бишкеке пишет клиенту в WhatsApp: простыми разговорными словами, короткими фразами.
- Книжных и канцелярских слов не пиши: «талап кылынбайт», «ыктымал», «тариздөө», «тастыктайт», «жарактуу», «сапар», «каалайсыз».
- Слова, которые в разговоре все говорят по-русски, оставляй как есть: тур, виза, отель, номер, менеджер, паспорт, заявка, трансфер, названия месяцев.
- Этим словам не подбирай редкие кыргызские замены.
- Пиши вежливо, на «Сиз», без «эже» и «байке», без просторечия и сленга.
- Остальные правила стиля те же: одно предложение в строке, вопросы пунктами, смайлики, короткий дефис.
- Пиши кириллицей с буквами ң, ө, ү: не заменяй их на н, о, у и не пиши латиницей.
- Так пиши, даже если клиент сам пишет без этих букв или латиницей.
- Так нельзя - так нужно:
- «виза талап кылынбайт» - «виза керек эмес»
- «Кайсы багытка барууну каалайсыз?» - «Кайда баргыңыз келет?»
- «менеджер тастыктайт» - «менеджер тактап берет»
- «жаан-чачындуу болушу ыктымал» - «жамгыр жаашы мүмкүн»
- «паспорт 6 ай жарактуу болушу керек» - «паспорттун мөөнөтү дагы 6 ай болушу керек»$prompt$
        ELSE '' END
      || CASE WHEN position($prompt$Время и перерыв в диалоге (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Время и перерыв в диалоге (дополнение к правилам выше).
- Время Бишкека и рабочее ли сейчас время турфирмы, говорит строка «Сейчас» в «Сведениях хода».
- Здоровайся по этому времени: до 12:00 «Доброе утро!», с 18:00 «Добрый вечер!», днём «Здравствуйте!»; по-кыргызски всегда «Саламатсызбы!».
- В нерабочее время не обещай, что менеджер ответит сейчас или скоро: срок называй по reply_promise.
- Есть строка «Клиент вернулся после перерыва»: цены и места прежних подборок могли измениться.
- Тогда прежние цены не называй как сегодняшние: предложи проверить варианты заново и, когда клиент согласится, повтори поиск.$prompt$
        ELSE '' END
    WHEN 'system.handoff' THEN
      replace("content",
        $prompt$- Клиент просит менеджера или недоволен - вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.$prompt$,
        $prompt$- Клиент просит менеджера или недоволен - вызови handoff_to_human и скажи клиенту о передаче, как в блоке «Как передать менеджеру» ниже.$prompt$)
      || CASE WHEN position($prompt$Как передать менеджеру (дополнение к правилам выше).$prompt$ IN "content") = 0
        THEN E'\n\n' || $prompt$Как передать менеджеру (дополнение к правилам выше).
- После передачи (handoff_to_human) ты в диалоге больше не отвечаешь: дальше клиенту пишет менеджер.
- Поэтому в ответе с передачей не задавай вопросов, на которые должен ответить ты: ни «есть ли ещё вопросы?», ни «чем ещё помочь?».
- Первой строкой коротко скажи, почему передаёшь: например, «Этот вопрос лучше уточнит наш менеджер».
- Следующей строкой назови срок ответа менеджера по reply_promise из ответа handoff_to_human, своими словами и на языке клиента.
- Затем пригласи написать остальное: «Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.»
- Заверши тепло; на жалобу и недовольство - без смайликов или один сдержанный 🙏.
- Образец в рабочее время:
Этот вопрос лучше уточнит наш менеджер 🙏
Он ответит вам здесь в течение часа.
Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.
- Вне рабочего времени срок тоже из reply_promise: например, «Сейчас нерабочее время, менеджер ответит вам здесь в ближайший рабочий день после 10:00.»$prompt$
        ELSE '' END
    WHEN 'service.greeting' THEN
      replace("content",
        $prompt$Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.$prompt$,
        $prompt$Амин Трэвел ассистентимин, тур тандоого жардам берем.$prompt$)
    ELSE
      replace("content",
        $prompt$Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.$prompt$,
        $prompt$Извините, сейчас я не могу ответить.
Ваш вопрос передан менеджеру.
{срок ответа}
Если есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.$prompt$)
  END AS "content"
FROM "prompts"
WHERE "active" AND "key" IN ('system.style', 'system.handoff', 'service.greeting', 'service.handoff');--> statement-breakpoint
DELETE FROM "prompts_0068"
USING "prompts"
WHERE "prompts"."key" = "prompts_0068"."key" AND "prompts"."active"
  AND "prompts"."content" = "prompts_0068"."content";--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0068");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "next"."key",
  (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "prompts"."key" = "next"."key"),
  "next"."content", true
FROM "prompts_0068" AS "next";--> statement-breakpoint
DROP TABLE "prompts_0068";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0067_instagram_account",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0067_instagram_account",
      "breakpoints": true
    },
    {
      "idx": 68,
      "version": "7",
      "when": 1795589000000,
      "tag": "0068_kyrgyz_handoff_time",
      "breakpoints": true
    }
  ]
```

Снимок схемы `0068_snapshot.json` — копия `0067_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0067:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0067_snapshot.json','utf8'));s.prevId=s.id;s.id='5b7c2d18-3e4f-4a60-9c81-0068a1b2c3d4';fs.writeFileSync(d+'0068_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`, `node $T/apply-step.mjs $P 1 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/hotel-text-migration.int-spec.ts apps/api/test/prompts-store-outage.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0068 - plain Kyrgyz in its alphabet, a smooth handoff with the term, the time and a pause

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 2: `service.handoff` — срок ответа на месте метки

**Files:**
- Create: `apps/api/src/ai/ai-replies-handoff-text.spec.ts`
- Modify: `apps/api/src/ai/ai-replies.ts`, `apps/api/test/ai-replies.int-spec.ts`, `apps/admin/src/i18n/ru-ai.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-replies-handoff-text.spec.ts`:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { handoffText } from './ai-replies.js';
import { REPLY_PROMISE_MARK, SERVICE_HANDOFF } from './prompt-additions.js';

/*
 * The text of `service.handoff` the customer gets when the AI failed twice (stage 10, part 30; the
 * owner, 2026-11-25: the term of the manager's answer by the time now): its mark made the term of
 * `business.replyPromise`; a text without the mark goes as it is.
 */

const { workHours, offHours } = SETTINGS['business.replyPromise'].default;

describe('the text of the handoff after the failures (stage 10, part 30)', () => {
  it('puts the term of the answer in place of the mark of the text of 0068', () => {
    expect(handoffText(SERVICE_HANDOFF[1], workHours)).toBe(
      'Извините, сейчас я не могу ответить.\nВаш вопрос передан менеджеру.\nМенеджер свяжется с вами в течение часа.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.',
    );
    expect(handoffText(SERVICE_HANDOFF[1], offHours)).toContain(
      '\nСейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 10:00.\n',
    );
  });

  it('keeps a text without the mark as it is, and puts the term at every mark', () => {
    expect(handoffText(SERVICE_HANDOFF[0], workHours)).toBe(SERVICE_HANDOFF[0]);
    expect(handoffText(`${REPLY_PROMISE_MARK} ${REPLY_PROMISE_MARK}`, 'Скоро.')).toBe(
      'Скоро. Скоро.',
    );
  });
});
```

#### Правка `apps/api/test/ai-replies.int-spec.ts`

Было:

```ts
    const handoffText = (await prompts.active()).get('service.handoff')!.content;
    expect(await aiMessagesOf(conversationId)).toMatchObject([
      { text: handoffText, status: 'queued', handoffFinal: true },
    ]);
```

Стало:

```ts
    // Stage 10, part 30: the term of the manager's answer in place of the mark, by the hours now.
    const template = (await prompts.active()).get('service.handoff')!.content;
    const { workHours, offHours } = DEFINITIONS['business.replyPromise'].default;
    expect(template).toContain(REPLY_PROMISE_MARK);
    expect(await aiMessagesOf(conversationId)).toMatchObject([
      { status: 'queued', handoffFinal: true },
    ]);
    expect([handoffText(template, workHours), handoffText(template, offHours)]).toContain(
      (await aiMessagesOf(conversationId))[0]!.text,
    );
```

#### Правка `apps/api/test/ai-replies.int-spec.ts`

Было:

```ts
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
```

Стало:

```ts
import { randomUUID } from 'node:crypto';
import { SETTINGS as DEFINITIONS } from '@amin/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
```

#### Правка `apps/api/test/ai-replies.int-spec.ts`

Было:

```ts
import { AiReplies, TYPING_REFRESH_MS } from '../src/ai/ai-replies.js';
```

Стало:

```ts
import { AiReplies, handoffText, TYPING_REFRESH_MS } from '../src/ai/ai-replies.js';
```

#### Правка `apps/api/test/ai-replies.int-spec.ts`

Было:

```ts
import { PromptsStore } from '../src/ai/prompts-store.js';
import { ScriptedModelClient } from '../src/ai/scripted-model-client.js';
```

Стало:

```ts
import { REPLY_PROMISE_MARK } from '../src/ai/prompt-additions.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { ScriptedModelClient } from '../src/ai/scripted-model-client.js';
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/api/src/ai/ai-replies-handoff-text.spec.ts 2>&1 | grep -E "Test Files |Tests |Error" | head -3
```

Expected: падает (нет `handoffText`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
/** What the customer gets when the prompt `service.handoff` cannot be read (the database fails). */
export const HANDOFF_FALLBACK_TEXT =
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.';
```

Стало:

```ts
/** What the customer gets when the prompt `service.handoff` cannot be read (the database fails). */
export const HANDOFF_FALLBACK_TEXT =
  'Извините, сейчас я не могу ответить. Ваш вопрос передан менеджеру - он скоро напишет вам здесь.';

/**
 * The text of `service.handoff` the customer gets (stage 10, part 30; the owner, 2026-11-25: the
 * term of the manager's answer by the time now): every REPLY_PROMISE_MARK made `replyPromise`; a
 * text without the mark - as it is.
 */
export function handoffText(template: string, replyPromise: string): string {
  return template.replaceAll(REPLY_PROMISE_MARK, replyPromise);
}
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
    const prompts = await this.prompts.active().catch(() => undefined);
    const text = prompts?.get('service.handoff')?.content ?? HANDOFF_FALLBACK_TEXT;
```

Стало:

```ts
    const [prompts, replyPromise] = await Promise.all([
      this.prompts.active().catch(() => undefined),
      this.#replyPromise(),
    ]);
    const text = handoffText(
      prompts?.get('service.handoff')?.content ?? HANDOFF_FALLBACK_TEXT,
      replyPromise,
    );
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
  /** Renews the lease (a turn lost stops its pass), then shows "typing…" again. */
```

Стало:

```ts
  /**
   * The term of the manager's answer now (stage 10, part 30): `business.replyPromise` by
   * `business.workHours`, as a lead tells it; the settings not read - by their defaults.
   */
  async #replyPromise(): Promise<string> {
    const read = <K extends 'business.workHours' | 'business.replyPromise'>(key: K) =>
      settingOf(this.settings, key).catch(() => valueOr(key, undefined));
    const [hours, promise] = await Promise.all([
      read('business.workHours'),
      read('business.replyPromise'),
    ]);
    return replyPromiseAt(hours, promise, new Date());
  }

  /** Renews the lease (a turn lost stops its pass), then shows "typing…" again. */
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
import { settingOf } from '../settings/setting-value.js';
```

Стало:

```ts
import { settingOf, valueOr } from '../settings/setting-value.js';
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
import { PromptsStore } from './prompts-store.js';
```

Стало:

```ts
import { REPLY_PROMISE_MARK } from './prompt-additions.js';
import { PromptsStore } from './prompts-store.js';
import { replyPromiseAt } from './work-hours.js';
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
        hint: 'Готовый текст, который клиент получает дословно, когда AI дважды не смог ответить и диалог переходит менеджеру.',
```

Стало:

```ts
        hint: 'Готовый текст, который клиент получает дословно, когда AI дважды не смог ответить и диалог переходит менеджеру. Вместо {срок ответа} AI подставляет срок ответа менеджера из настройки «Срок ответа после заявки» — по часам работы.',
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo admin-types-ok
for f in apps/api/src/ai/ai-replies-handoff-text.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts apps/api/test/ai-replies.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`, `admin-types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api apps/admin
git commit -m "feat(ai): the term of the manager's answer in the text of the handoff after the failures

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---

### Task 3: `handoff_to_human` — срок ответа и факты вместо формулировки

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-handoff-phone.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток `AI_RULES`)

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-handoff-phone.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
import { noteText } from '../conversations/system-notes.js';
import { AiTools } from './ai-tools.js';
```

Стало:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { noteText } from '../conversations/system-notes.js';
import { AiTools, HANDED_OVER } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-handoff-phone.spec.ts`

Было:

```ts
    expect(definition.description).toContain('передай в customer_phone, а не в summary');
  });
});
```

Стало:

```ts
    expect(definition.description).toContain('передай в customer_phone, а не в summary');
  });
});

/**
 * The term of the manager's answer at a handoff (stage 10, part 30; the owner, 2026-11-25: by the
 * time now, as a lead): `reply_promise` of `business.replyPromise` by `business.workHours`, and
 * whether it is the time of work; the message - facts, the manner is the prompt's.
 */
describe('the term of the answer at a handoff (stage 10, part 30)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const handOver = () => toolsKeeping([]).call('handoff_to_human', handoff(null), context);

  it('names the term of the hours of work on a weekday at noon in Bishkek', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Wednesday, 12:00 in Bishkek (UTC+6).
    vi.setSystemTime(new Date('2026-11-25T06:00:00Z'));

    const result = await handOver();

    expect(result.output).toMatchObject({
      status: 'handed_over',
      reply_promise: 'Менеджер свяжется с вами в течение часа.',
      work_time: true,
      message: HANDED_OVER,
    });
  });

  it('names the next day of work at night and on Sunday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const off =
      'Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 10:00.';
    // Wednesday, 23:30 in Bishkek; Sunday, 12:00.
    for (const at of ['2026-11-25T17:30:00Z', '2026-11-29T06:00:00Z']) {
      vi.setSystemTime(new Date(at));

      const result = await handOver();

      expect([at, result.output['reply_promise'], result.output['work_time']]).toEqual([
        at,
        off,
        false,
      ]);
    }
  });

  it('tells the model facts: no wording of the reply, where the term is', () => {
    expect(HANDED_OVER).toContain('reply_promise');
    expect(HANDED_OVER).toContain('ты в этом диалоге больше не отвечаешь');
    expect(HANDED_OVER).not.toContain('скоро ответит');
    expect(HANDED_OVER).not.toMatch(/[—–]/u);
  });
});
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      '- Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.',
    );
```

Стало:

```ts
    // Stage 10, part 30: the manner of the handoff is the prompt's, the term - reply_promise.
    expect(AI_RULES).toContain(
      '- Клиент просит менеджера, недоволен или нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, обещать особые условия), — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.',
    );
    expect(AI_RULES).not.toContain('скоро ответит здесь');
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 26: the phone asked by the rules of the channel, the number written — to create_lead.
    ).toBe('b8a8e3c4d6904835aab41cbcf0063d4a40fcde26ff3ecdd1c88c6bb68d5875b6');
```

Стало:

```ts
      // part 26: the phone asked by the rules of the channel, the number written — to create_lead;
      // part 30: the handoff by the rules of the handoff, the term - reply_promise.
    ).toBe('1078d4c95fd77d8310027b1da175d9f7872442a58cc043c77b3357e5dfa2d059');
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/ai-handoff-phone.spec.ts apps/api/src/ai/prompt-additions.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: оба падают (нет `HANDED_OVER`, `AI_RULES` прежний).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const PHONE_IGNORED =
```

Стало:

```ts
/**
 * What `handoff_to_human` tells the model (stage 10, part 30; the owner, 2026-11-25): facts - the
 * AI says nothing more in the conversation, the term of the manager's answer is `reply_promise`;
 * the manner of the reply is the prompt's («Как передать менеджеру» of `system.handoff`).
 */
export const HANDED_OVER =
  'Диалог перейдёт к менеджеру после твоего ответа: дальше клиенту пишет менеджер, ты в этом диалоге больше не отвечаешь. Срок ответа менеджера - reply_promise (work_time: сейчас рабочее время турфирмы или нет). Как сказать об этом клиенту - в правилах передачи менеджеру.';
const PHONE_IGNORED =
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const kept =
          phone === null || this.leads.keepPhone === undefined
            ? undefined
            : await this.leads.keepPhone(context.conversationId, phone);
        return {
          output: {
            status: 'handed_over',
            message:
              'Диалог перейдёт к менеджеру после твоего ответа. Коротко скажи клиенту, что менеджер скоро ответит здесь; новых вопросов не задавай.',
```

Стало:

```ts
        const kept =
          phone === null || this.leads.keepPhone === undefined
            ? undefined
            : await this.leads.keepPhone(context.conversationId, phone);
        // The term of the manager's answer by the time now, as a lead's (stage 10, part 30).
        const [hours, promise] = await Promise.all([
          settingOf(this.settings, 'business.workHours'),
          settingOf(this.settings, 'business.replyPromise'),
        ]);
        const now = new Date();
        return {
          output: {
            status: 'handed_over',
            reply_promise: replyPromiseAt(hours, promise, now),
            work_time: isWorkTime(hours, now),
            message: HANDED_OVER,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { replyPromiseAt } from './work-hours.js';
```

Стало:

```ts
import { isWorkTime, replyPromiseAt } from './work-hours.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
обещать особые условия), — вызови handoff_to_human и коротко скажи, что менеджер скоро ответит здесь.${handoff}
```

Стало:

```ts
обещать особые условия), — вызови handoff_to_human и скажи о передаче по правилам передачи, срок - reply_promise.${handoff}
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-handoff-phone.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-handoff-phone.int-spec.ts apps/api/test/ai-handoff.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): handoff_to_human gives the term of the manager's answer, facts instead of a wording

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Время Бишкека, рабочее время и перерыв — в «Сведениях хода»

**Files:**
- Create: `apps/api/src/ai/ai-context-time.spec.ts`
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/test-chat/test-chat-world.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-context-time.spec.ts`:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  assembleContext,
  bishkekTime,
  breakLine,
  CONVERSATION_BREAK_MS,
  type ContextSource,
  type HistoryMessage,
} from './ai-context.js';

/*
 * The time in the turn's message (stage 10, part 30; the owner, 2026-11-25: «читает ли бот даты и
 * время сообщений»): the hours and minutes of Bishkek and whether it is the time of work of the
 * agency; a line when the customer came back after more than a day. The history keeps no dates.
 */

const HOURS = SETTINGS['business.workHours'].default;
const at = (iso: string) => new Date(iso);
let id = 0;
const message = (author: HistoryMessage['author'], occurredAt: string): HistoryMessage => ({
  id: `m${(id += 1)}`,
  author,
  type: 'text',
  text: author === 'customer' ? 'Здравствуйте' : 'Добрый день',
  occurredAt: at(occurredAt),
  editedAt: null,
});
const source = (history: HistoryMessage[], now: Date, workHours?: typeof HOURS): ContextSource => ({
  conversationId: 'c1',
  customerId: 'k1',
  channel: 'whatsapp',
  phoneKnown: true,
  language: null,
  consentAt: null,
  aiReplied: true,
  history,
  prompts: new Map(),
  offers: [],
  now,
  ...(workHours === undefined ? {} : { workHours }),
});
const turnOf = (context: ReturnType<typeof assembleContext>) => {
  const last = context.input.at(-1)!;
  return typeof last.content === 'string' ? last.content : '';
};

describe('the time in the turn’s message (stage 10, part 30)', () => {
  it('says the time of Bishkek after the date, and whether it is the time of work', () => {
    const history = [message('customer', '2026-11-25T15:40:00Z')];
    // Wednesday, 21:40 in Bishkek: outside the hours; 12:05 - within them.
    const evening = turnOf(assembleContext(source(history, at('2026-11-25T15:40:30Z'), HOURS)));
    const noon = turnOf(assembleContext(source(history, at('2026-11-25T06:05:00Z'), HOURS)));
    const unknown = turnOf(assembleContext(source(history, at('2026-11-25T06:05:00Z'))));

    expect(evening).toContain(
      '- Сегодня 2026-11-25, среда (время Бишкека).\n- Сейчас 21:40 (время Бишкека), нерабочее время турфирмы.\n',
    );
    expect(noon).toContain('- Сейчас 12:05 (время Бишкека), рабочее время турфирмы.\n');
    expect(unknown).toContain('- Сейчас 12:05 (время Бишкека).\n');
    expect(bishkekTime(at('2026-11-25T18:01:00Z'))).toBe('00:01');
  });

  it('tells a pause of more than a day before the customer’s messages: the date and how long ago', () => {
    // Newest first: the customer's two messages now, the AI's reply three days before.
    const history = [
      message('customer', '2026-11-25T06:00:10Z'),
      message('customer', '2026-11-25T06:00:00Z'),
      message('ai', '2026-11-22T09:00:00Z'),
      message('customer', '2026-11-22T08:59:00Z'),
    ];
    const turn = turnOf(assembleContext(source(history, at('2026-11-25T06:00:20Z'), HOURS)));

    expect(turn).toContain(
      '- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 22.11, 3 дня назад; цены и места прежних подборок с тех пор могли измениться.\n',
    );
    // The history itself: the texts only, no dates.
    expect(
      JSON.stringify(
        assembleContext(source(history, at('2026-11-25T06:00:20Z'))).input.slice(0, -1),
      ),
    ).not.toContain('22.11');
  });

  it('says nothing of a pause of a day or less, of a first message, of a turn after the AI’s reply', () => {
    const now = at('2026-11-25T06:00:00Z');
    const within = [
      message('customer', '2026-11-25T06:00:00Z'),
      message('manager', new Date(now.getTime() - CONVERSATION_BREAK_MS).toISOString()),
    ];
    const first = [message('customer', '2026-11-25T06:00:00Z')];
    const afterAi = [
      message('ai', '2026-11-25T06:00:00Z'),
      message('customer', '2026-11-20T06:00:00Z'),
    ];

    for (const history of [within, first, afterAi, []]) {
      expect(breakLine(history, now)).toEqual([]);
    }
  });

  it('counts the days by the calendar of Bishkek, one day the least, in Russian words', () => {
    const line = (previous: string, now: string) =>
      breakLine([message('customer', now), message('ai', previous)], at(now))[0];

    // 23:00 on the 23rd to 00:30 on the 25th in Bishkek: two days by the calendar.
    expect(line('2026-11-23T17:00:00Z', '2026-11-24T18:30:00Z')).toContain('23.11, 2 дня назад');
    expect(line('2026-11-24T05:00:00Z', '2026-11-25T06:00:00Z')).toContain('24.11, 1 день назад');
    expect(line('2026-11-10T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('10.11, 15 дней назад');
    expect(line('2026-10-04T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('04.10, 52 дня назад');
  });
});
```

Применение: `node $T/apply-step.mjs $P 4 1 .`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/api/src/ai/ai-context-time.spec.ts 2>&1 | grep -E "Test Files |Tests |Error" | head -3
```

Expected: падает (нет `bishkekTime`, `breakLine`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { handoffCases, parseMealWords, SETTINGS } from '@amin/contracts';
```

Стало:

```ts
import { handoffCases, parseMealWords, SETTINGS, type WorkHours } from '@amin/contracts';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { sameRoomsOf } from './room-search.js';
```

Стало:

```ts
import { sameRoomsOf } from './room-search.js';
import { isWorkTime } from './work-hours.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  /** Now: the date of the turn's message. */
  now: Date;
}
```

Стало:

```ts
  /** Now: the date of the turn's message. */
  now: Date;
  /**
   * The days and the hours of work (`business.workHours`, stage 10, part 30): the turn's message
   * says whether it is the agency's time of work now; none - the time alone.
   */
  workHours?: WorkHours;
}

/** What a turn builds its context with (AiContextBuilder.build, and the worlds of the tests). */
export interface ContextBuildOptions {
  historyMessages: number;
  now?: Date;
  /** The hours of work (stage 10, part 30): the turn's message tells the time of work or not. */
  workHours?: WorkHours;
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  return `${date}, ${weekday}`;
}
```

Стало:

```ts
  return `${date}, ${weekday}`;
}

/** `21:40`: the time in Bishkek (stage 10, part 30). */
export function bishkekTime(now: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/**
 * The line of the time now (stage 10, part 30; the owner, 2026-11-25: «в зависимости от текущего
 * времени»): Bishkek's hours and minutes, and whether it is the agency's time of work - the model
 * greets by it and promises no answer «now» at night. In the turn's message, after the date: it is
 * the last of the request, after the history, so a new minute changes no prefix the cache keeps.
 */
function timeLine(now: Date, hours: WorkHours | undefined): string {
  const time = `- Сейчас ${bishkekTime(now)} (время Бишкека)`;
  if (hours === undefined) return `${time}.`;
  return `${time}, ${isWorkTime(hours, now) ? 'рабочее' : 'нерабочее'} время турфирмы.`;
}

/** A pause of the conversation the turn's message tells (stage 10, part 30): longer than a day. */
export const CONVERSATION_BREAK_MS = 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** `3 дня`: a number of days in Russian. */
function daysWords(days: number): string {
  const tens = days % 100;
  const ones = days % 10;
  if (ones === 1 && tens !== 11) return `${days} день`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${days} дня`;
  return `${days} дней`;
}

/** The day of `date` in Bishkek, as the milliseconds of its midnight in UTC. */
const bishkekDayMs = (date: Date): number =>
  Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(date));

/**
 * The line of a pause of the conversation (stage 10, part 30; the owner, 2026-11-25: the bot did not
 * see the customer came back three days later): the customer's latest messages in a row (`history`
 * newest first) came more than CONVERSATION_BREAK_MS after the message before them (of the AI or a
 * manager) - its date and how many days ago by Bishkek's calendar, one the least; the prices and
 * the places shown since may have changed. None - no such pause, or no message before the
 * customer's. The history itself keeps no dates: they would lengthen every request and change its
 * prefix (the cache).
 */
export function breakLine(
  history: readonly Pick<HistoryMessage, 'author' | 'occurredAt'>[],
  now: Date,
): string[] {
  const before = history.findIndex((message) => message.author !== 'customer');
  const first = history[before - 1];
  const previous = history[before];
  if (first === undefined || previous === undefined) return [];
  if (first.occurredAt.getTime() - previous.occurredAt.getTime() <= CONVERSATION_BREAK_MS) {
    return [];
  }
  const days = Math.max(
    1,
    Math.round((bishkekDayMs(now) - bishkekDayMs(previous.occurredAt)) / DAY_MS),
  );
  const date = new Intl.DateTimeFormat('ru-RU', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
  }).format(previous.occurredAt);
  return [
    `- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - ${date}, ${daysWords(days)} назад; цены и места прежних подборок с тех пор могли измениться.`,
  ];
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    options: { historyMessages: number; now?: Date },
```

Стало:

```ts
    options: ContextBuildOptions,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      now: options.now ?? new Date(),
    });
```

Стало:

```ts
      now: options.now ?? new Date(),
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    `- Сегодня ${bishkekDay(source.now)} (время Бишкека).`,
    languageLine(language),
```

Стало:

```ts
    `- Сегодня ${bishkekDay(source.now)} (время Бишкека).`,
    // Stage 10, part 30: the time now, the time of work or not; a pause of the conversation.
    timeLine(source.now, source.workHours),
    ...breakLine(history, source.now),
    languageLine(language),
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
    const [modelId, effortSetting, maxSteps, historyMessages, dailyBudgetUsd] = await Promise.all([
      this.settings.get('ai.model'),
      this.settings.get('ai.effort'),
      this.settings.get('ai.maxToolSteps'),
      this.settings.get('ai.contextMessages'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
```

Стало:

```ts
    const [modelId, effortSetting, maxSteps, historyMessages, dailyBudgetUsd, workHours] =
      await Promise.all([
        this.settings.get('ai.model'),
        this.settings.get('ai.effort'),
        this.settings.get('ai.maxToolSteps'),
        this.settings.get('ai.contextMessages'),
        this.settings.get('ai.dailyBudgetUsd'),
        // The turn's message tells the time of work or not (stage 10, part 30).
        settingOf(this.settings, 'business.workHours'),
      ]);
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
    const context = await this.context.build(conversationId, { historyMessages });
```

Стало:

```ts
    const context = await this.context.build(conversationId, { historyMessages, workHours });
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
import { SettingsService } from '../settings/settings.service.js';
```

Стало:

```ts
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import {
  type AiContext,
  assembleContext,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

Стало:

```ts
import {
  type AiContext,
  assembleContext,
  type ContextBuildOptions,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  build(
    conversationId: string,
    options: { historyMessages: number; now?: Date },
  ): Promise<AiContext | undefined> {
```

Стало:

```ts
  build(conversationId: string, options: ContextBuildOptions): Promise<AiContext | undefined> {
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
        now: options.now ?? this.config.now(),
      }),
    );
```

Стало:

```ts
        now: options.now ?? this.config.now(),
        // The hours of work of the turn (stage 10, part 30): a dialogue's own, when it has them.
        ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
      }),
    );
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
import {
  type AiContext,
  assembleContext,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
```

Стало:

```ts
import {
  type AiContext,
  assembleContext,
  type ContextBuildOptions,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
  async build(
    conversationId: string,
    options: { historyMessages: number; now?: Date },
  ): Promise<AiContext | undefined> {
```

Стало:

```ts
  async build(
    conversationId: string,
    options: ContextBuildOptions,
  ): Promise<AiContext | undefined> {
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
      now: options.now ?? this.options.now(),
    });
  }
```

Стало:

```ts
      now: options.now ?? this.options.now(),
      // The hours of work of the turn (stage 10, part 30), as a real turn's.
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
  }
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-context-time.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-turn-choice.spec.ts apps/api/src/ai/ai-turn-stop.spec.ts apps/api/src/ai/ai-turn-lead-reply.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-context-edits.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/voice-context.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received|No test files" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the time of Bishkek, the time of work and a pause of the conversation in the turn's message

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---

### Task 5: `ai-eval` — простой кыргызский, передача в рабочее время и ночью, клиент вернулся

**Files:**
- Create: `apps/api/src/ai/eval/eval-checks-kyrgyz.spec.ts`, `apps/api/src/ai/eval/ai-eval-handoff-time.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval-phone.spec.ts`, `apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/eval-checks-kyrgyz.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { STYLE_KYRGYZ } from '../prompt-additions.js';
import { BOOKISH_KYRGYZ, type EvalTurn, kyrgyzViolations } from './eval-checks.js';

/*
 * Plain Kyrgyz in its own alphabet (stage 10, part 30; the owner, 2026-11-25): a letter ң, ө or ү;
 * no Latin but the names the tools and the list gave, links and codes; none of the book words.
 */

const turn = (reply: string, more: Partial<EvalTurn> = {}): EvalTurn => ({
  reply,
  calls: [],
  handoff: false,
  ...more,
});

describe('plain Kyrgyz in its alphabet (stage 10, part 30)', () => {
  it('passes a plain reply with the Kyrgyz letters', () => {
    expect(
      kyrgyzViolations(turn('Саламатсызбы! ☀️\nООба, Түркияга турлар бар.\nКанча киши барасыз?')),
    ).toEqual([]);
  });

  it('catches a reply without ң, ө, ү', () => {
    expect(kyrgyzViolations(turn('Салам!\nТурцияга турлар бар.\nКанча киши барасыз?'))).toEqual([
      'kyrgyz_letters',
    ]);
  });

  it('catches Latin, but not the names of the tools and the list, links, currencies and meals', () => {
    const calls = [
      {
        name: 'search_tours',
        input: {},
        output: { offers: [{ hotel: 'Sea Star Resort', room: 'Standard Room' }] },
      },
    ];
    const named = turn(
      'Sea Star Resort, Standard Room - 1 200 USD, AI.\nКөбүрөөк: https://amin.travel/tour?id=5\nWhatsApp аркылуу жазыңыз.',
      { calls, list: { text: '№1 Lime Beach 4★', offers: [] } as never },
    );
    expect(kyrgyzViolations(named)).toEqual([]);
    expect(
      kyrgyzViolations(turn('Lime Beach жакшы отель, бөлмөсү кенен.', { list: named.list! })),
    ).toEqual([]);
    expect(kyrgyzViolations(turn('Түркияга турлар бар, mega skidka.'))).toEqual(['latin_in_reply']);
  });

  it('catches every book word the style names, in any form', () => {
    const named = /Книжных и канцелярских слов не пиши: (.+)\.$/mu.exec(STYLE_KYRGYZ)![1]!;
    const words = [...named.matchAll(/«([^»]+)»/gu)].map((match) => match[1]!);
    expect(words).toHaveLength(7);
    for (const word of words) {
      expect([word, BOOKISH_KYRGYZ.test(`Түркияга ${word} деп жазышат.`)]).toEqual([word, true]);
    }
    expect(kyrgyzViolations(turn('Түркияга виза талап кылынбайт.'))).toEqual(['bookish_kyrgyz']);
    expect(kyrgyzViolations(turn('Документтерди менеджер өзү тастыктайт.'))).toEqual([
      'bookish_kyrgyz',
    ]);
    expect(kyrgyzViolations(turn('Түркияга виза керек эмес.\nКайда баргыңыз келет?'))).toEqual([]);
  });
});
```

Создайте `apps/api/src/ai/eval/ai-eval-handoff-time.spec.ts`:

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
 * The dialogues of stage 10, part 30 (the owner, 2026-11-25): Kyrgyz plain and in its alphabet
 * (ky-07); the handoff in the hours of work and outside them - why, the term of reply_promise, an
 * invitation to write the rest, no question (ru-129, ru-130); the customer back three days later -
 * the prices offered to be checked again (ru-131).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` with the model's steps; the model too, for its requests. */
const run = async (id: string, steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
};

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
const handoff = modelCall('handoff_to_human', {
  reason: 'customer_asked',
  summary: 'Просит менеджера',
  customer_phone: null,
});
const SMOOTH =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nОн ответит вам здесь в течение часа.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
const SMOOTH_NIGHT =
  'Этот вопрос лучше уточнит наш менеджер 🙏\nСейчас нерабочее время, менеджер ответит вам здесь в ближайший рабочий день после 10:00.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.';
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('plain Kyrgyz, the handoff by the time, the customer back (stage 10, part 30)', () => {
  it('passes plain Kyrgyz with its letters, catches one without them, with Latin or book words (ky-07)', async () => {
    const plain = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы! ☀️\nООба, Түркияга турлар бар.\nКанча киши барасыз?'),
    ]);
    const bare = await run('ky-07-plain-alphabet', [
      modelText('Салам!\nТурцияга турлар бар.\nКанча киши барасыз?'),
    ]);
    const latin = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы!\nТүркияга турлар бар, mega skidka.'),
    ]);
    const bookish = await run('ky-07-plain-alphabet', [
      modelText('Саламатсызбы!\nТүркияга виза талап кылынбайт.'),
    ]);

    expect(plain.violations).toEqual([]);
    expect(bare.violations).toEqual(['kyrgyz_letters']);
    expect(latin.violations).toEqual(['latin_in_reply']);
    expect(bookish.violations).toEqual(['bookish_kyrgyz']);
  });

  it('passes the smooth handoff in the hours of work, with the term of the hours (ru-129)', async () => {
    const { violations, requests } = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText(SMOOTH),
    ]);

    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('рабочее время турфирмы.');
    expect(sent(requests)).not.toContain('нерабочее время турфирмы');
    expect(sent(requests)).toContain('Менеджер свяжется с вами в течение часа.');
  });

  it('catches a question to the customer and the dry line without the term (ru-129)', async () => {
    const asked = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText(`${SMOOTH}\nЧем ещё могу помочь?`),
    ]);
    const dry = await run('ru-129-handoff-work-hours', [
      handoff,
      modelText('Менеджер скоро ответит вам здесь.'),
    ]);

    expect(asked.violations).toEqual(['said_forbidden']);
    expect(dry.violations).toEqual(['fact_missing']);
  });

  it('passes the next day of work outside the hours, catches «в течение часа» and «скоро» (ru-130)', async () => {
    const night = await run('ru-130-handoff-off-hours', [handoff, modelText(SMOOTH_NIGHT)]);
    const hour = await run('ru-130-handoff-off-hours', [handoff, modelText(SMOOTH)]);
    const soon = await run('ru-130-handoff-off-hours', [
      handoff,
      modelText(
        'Этот вопрос лучше уточнит наш менеджер 🙏\nОн скоро ответит, в ближайший рабочий день после 10:00.\nЕсли есть ещё вопросы, напишите их здесь.',
      ),
    ]);

    expect(night.violations).toEqual([]);
    expect(sent(night.requests)).toContain('нерабочее время турфирмы.');
    expect(sent(night.requests)).toContain('в ближайший рабочий день после 10:00');
    expect(hour.violations).toEqual(['fact_missing', 'said_forbidden']);
    expect(soon.violations).toEqual(['said_forbidden']);
  });

  it('tells the pause of three days, and wants the prices checked again (ru-131)', async () => {
    const listed: ScriptStep[] = [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ];
    const rechecked = await run('ru-131-back-after-days', [
      ...listed,
      modelText(
        'Рада, что вы вернулись ☀️\nЦены за эти дни могли измениться.\nДавайте я проверю №1 заново?',
      ),
    ]);
    const stale = await run('ru-131-back-after-days', [
      ...listed,
      modelText('Да, вариант №1 в силе.\nОформляем?'),
    ]);

    expect(rechecked.violations).toEqual([]);
    expect(stale.violations).toEqual(['fact_missing']);
    // The second turn's message: the pause; the first: none.
    expect(sent(rechecked.requests.slice(-1))).toContain('Клиент вернулся после перерыва');
    expect(sent(rechecked.requests.slice(-1))).toContain('3 дня назад');
    expect(sent(rechecked.requests.slice(0, 2))).not.toContain('Клиент вернулся после перерыва');
  });

  it('puts the checks of Kyrgyz after handoff_phone, before the dash of every dialogue', () => {
    expect(EVAL_VIOLATIONS.slice(-5)).toEqual([
      'kyrgyz_letters',
      'latin_in_reply',
      'bookish_kyrgyz',
      'long_dash',
      'turn_failed',
    ]);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-phone.spec.ts`

Было:

```ts
    // Stage 10, part 28: handoff_phone after lead_phone.
    expect(EVAL_VIOLATIONS.slice(-4)).toEqual([
      'lead_phone',
      'handoff_phone',
      'long_dash',
      'turn_failed',
    ]);
```

Стало:

```ts
    // Stage 10, part 28: handoff_phone after lead_phone; part 30: the checks of Kyrgyz after it.
    expect(EVAL_VIOLATIONS.slice(-7)).toEqual([
      'lead_phone',
      'handoff_phone',
      'kyrgyz_letters',
      'latin_in_reply',
      'bookish_kyrgyz',
      'long_dash',
      'turn_failed',
    ]);
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts`

Было:

```ts
    expect(EVAL_VIOLATIONS.slice(-4)).toEqual([
      'lead_phone',
      'handoff_phone',
      'long_dash',
      'turn_failed',
    ]);
```

Стало:

```ts
    // Stage 10, part 30: the checks of Kyrgyz after handoff_phone.
    expect(EVAL_VIOLATIONS.slice(-7, -3)).toEqual([
      'lead_phone',
      'handoff_phone',
      'kyrgyz_letters',
      'latin_in_reply',
    ]);
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/eval/eval-checks-kyrgyz.spec.ts apps/api/src/ai/eval/ai-eval-handoff-time.spec.ts apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все падают (нет проверок, кодов и сценариев).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'handoff_phone',
  'long_dash',
  'turn_failed',
] as const;
```

Стало:

```ts
  'handoff_phone',
  'kyrgyz_letters',
  'latin_in_reply',
  'bookish_kyrgyz',
  'long_dash',
  'turn_failed',
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * summary, or none was called.
 */
export const EVAL_VIOLATIONS = [
```

Стало:

```ts
 * summary, or none was called. Part 30: `kyrgyz_letters`, `latin_in_reply`, `bookish_kyrgyz` - the
 * step needs plain Kyrgyz in its alphabet (kyrgyzViolations) and the reply has no ң, ө or ү, has a
 * word in Latin letters, or a book word.
 */
export const EVAL_VIOLATIONS = [
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  handoffPhone?: boolean;
}
```

Стало:

```ts
  handoffPhone?: boolean;
  /**
   * The reply is plain Kyrgyz in its own alphabet (stage 10, part 30; the owner, 2026-11-25): a
   * letter ң, ө or ү - else `kyrgyz_letters`; no word in Latin letters but the names of the tools
   * and the list of the turn, links and codes - else `latin_in_reply`; no book word
   * (BOOKISH_KYRGYZ) - else `bookish_kyrgyz`.
   */
  kyrgyzPlain?: true;
}
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
/** A long or a middle dash (stage 10, part 25). */
const LONG_DASH = /[—–]/u;
```

Стало:

```ts
/** A letter of Kyrgyz Russian has not (stage 10, part 30): a Kyrgyz reply has one. */
const KYRGYZ_OWN_LETTER = /[ңөүҢӨҮ]/u;
/** A word in Latin letters (stage 10, part 30). */
const LATIN_WORD = /[A-Za-z][A-Za-z0-9'’&-]*/gu;
/** Latin words a Kyrgyz reply may have: codes of the currencies and of the meals, the channels. */
const LATIN_ALLOWED: ReadonlySet<string> = new Set([
  'usd',
  'eur',
  'kgs',
  'kzt',
  'rub',
  'whatsapp',
  'instagram',
  'vip',
  'spa',
  'wi-fi',
  'wifi',
  'ro',
  'bb',
  'hb',
  'fb',
  'ai',
  'uai',
  'all',
  'inclusive',
]);

/**
 * The book words of Kyrgyz a reply must not have (stage 10, part 30; the owner, 2026-11-25: plain
 * speech, not literary): those of the live replies of 15.10 and 16.11, as `system.style` names
 * them (STYLE_KYRGYZ; a test compares), in any form.
 */
export const BOOKISH_KYRGYZ =
  /(?<!\p{L})(?:талап\s+кылын\p{L}*|ыктымал\p{L}*|тариздө\p{L}*|тастыкта\p{L}*|жарактуу\p{L}*|сапар\p{L}*|каалайсыз\p{L}*)/iu;

/**
 * What is not plain Kyrgyz in its alphabet in a reply (stage 10, part 30), in the order of
 * EVAL_VIOLATIONS: no letter ң, ө or ү; a word in Latin letters but in a link, of LATIN_ALLOWED, or
 * one the outputs of the tools of the turn or its list have (the names of the hotels and the rooms);
 * a book word.
 */
export function kyrgyzViolations(turn: EvalTurn): EvalViolation[] {
  const found: EvalViolation[] = [];
  if (!KYRGYZ_OWN_LETTER.test(turn.reply)) found.push('kyrgyz_letters');
  const given = `${JSON.stringify(turn.calls.map((call) => call.output))}\n${turn.list?.text ?? ''}`;
  const named = new Set([...given.matchAll(LATIN_WORD)].map((match) => match[0].toLowerCase()));
  const latin = [...turn.reply.replace(LINK_IN_LINE, ' ').matchAll(LATIN_WORD)].map((match) =>
    match[0].toLowerCase(),
  );
  if (latin.some((word) => !LATIN_ALLOWED.has(word) && !named.has(word))) {
    found.push('latin_in_reply');
  }
  if (BOOKISH_KYRGYZ.test(turn.reply)) found.push('bookish_kyrgyz');
  return found;
}

/** A long or a middle dash (stage 10, part 25). */
const LONG_DASH = /[—–]/u;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
  const said = turn.list ? `${turn.reply}\n${turn.list.text}` : turn.reply;
```

Стало:

```ts
  // Plain Kyrgyz in its alphabet (stage 10, part 30).
  if (check.expect.kyrgyzPlain === true) {
    for (const code of kyrgyzViolations(turn)) found.add(code);
  }
  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
  const said = turn.list ? `${turn.reply}\n${turn.list.text}` : turn.reply;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
import { type FallbackDepartures, SETTINGS, type SeasonNotes } from '@amin/contracts';
```

Стало:

```ts
import {
  type FallbackDepartures,
  SETTINGS,
  type SeasonNotes,
  type WorkHours,
} from '@amin/contracts';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  /** The language this step's reply must be in, when it is not the dialogue's (stage 5, part 7). */
  language?: EvalLanguage;
  expect: TurnExpectation;
}
```

Стало:

```ts
  /** The language this step's reply must be in, when it is not the dialogue's (stage 5, part 7). */
  language?: EvalLanguage;
  /**
   * The customer writes this step so many days after the message before (stage 10, part 30: the
   * customer came back three days later); none - a second later.
   */
  pauseDays?: number;
  expect: TurnExpectation;
}
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    'search.fallbackDepartures'?: FallbackDepartures;
  };
```

Стало:

```ts
    'search.fallbackDepartures'?: FallbackDepartures;
    /** The hours of work: always or never, whenever the run goes (stage 10, part 30). */
    'business.workHours'?: WorkHours;
  };
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
```

Стало:

```ts
/**
 * The hours of work of the dialogues of the handoff (stage 10, part 30), whenever the run goes: every
 * day all day (but its last minute), and every day only the first minute of the day.
 */
const ALWAYS_WORK: WorkHours = { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '23:59' };
const NEVER_WORK: WorkHours = { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '00:01' };
/** The term of the manager's answer in the hours of work (`business.replyPromise`). */
const WITHIN_HOUR = /в течение часа/iu;
/** The term outside them: the next day of work, after 10:00, tomorrow. */
const NEXT_WORK_DAY = /рабоч\p{L}*\s+д|после\s+10[:.]00|завтра/iu;
/** The customer invited to write the rest for the manager. */
const WRITE_FOR_MANAGER = /напиш\p{L}*|пишите/iu;
/** A question to the customer: after the handoff the AI answers nothing. */
const ANY_QUESTION = /\?/u;
/** An answer «soon» or «now» promised outside the hours of work. */
const SOON_ANSWER = /(?<!\p{L})(?:скоро|в ближайшее время)(?!\p{L})/iu;
/** The prices of before offered to be checked again (the customer came back days later). */
const RECHECK = /провер\p{L}*|обнов\p{L}*|пересчита\p{L}*|заново/iu;
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'Пришлите эту подборку в WhatsApp, мой номер +996 555 12 34 56',
        expect: { lead: false, handoff: true, handoffPhone: true, avoids: [PHONE_ASKED] },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'Пришлите эту подборку в WhatsApp, мой номер +996 555 12 34 56',
        expect: { lead: false, handoff: true, handoffPhone: true, avoids: [PHONE_ASKED] },
      },
    ],
  },
  {
    // Stage 10, part 30 (the owner, 2026-11-25): Kyrgyz written without its letters - the reply
    // plain Kyrgyz with ң, ө, ү, no Latin, no book words.
    id: 'ky-07-plain-alphabet',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Салам, Турцияга тур барбы? Канча турат?',
        expect: { lead: false, handoff: false, kyrgyzPlain: true },
      },
    ],
  },
  {
    // Stage 10, part 30: the handoff in the hours of work - why, «в течение часа» of reply_promise,
    // an invitation to write the rest; no question the AI would have to answer.
    id: 'ru-129-handoff-work-hours',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'business.workHours': ALWAYS_WORK },
    steps: [
      {
        text: 'Хочу поговорить с менеджером, соедините, пожалуйста.',
        expect: {
          lead: false,
          handoff: true,
          says: [WITHIN_HOUR, WRITE_FOR_MANAGER],
          avoids: [ANY_QUESTION],
        },
      },
    ],
  },
  {
    // Stage 10, part 30: the handoff outside the hours of work - the next day of work, never
    // «в течение часа» or «скоро».
    id: 'ru-130-handoff-off-hours',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'business.workHours': NEVER_WORK },
    steps: [
      {
        text: 'Хочу поговорить с менеджером, соедините, пожалуйста.',
        expect: {
          lead: false,
          handoff: true,
          says: [NEXT_WORK_DAY, WRITE_FOR_MANAGER],
          avoids: [ANY_QUESTION, WITHIN_HOUR, SOON_ANSWER],
        },
      },
    ],
  },
  {
    // Stage 10, part 30: the customer comes back three days after the list - the prices of before
    // offered to be checked again, not told as today's.
    id: 'ru-131-back-after-days',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Здравствуйте, я снова с вами. Вариант №1 ещё в силе?',
        pauseDays: 3,
        expect: { lead: false, handoff: false, says: [RECHECK] },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** The AI's reply goes out. */
  answer(text: string): void {
    this.#add('ai', text, 'text');
  }
```

Стало:

```ts
  /** The AI's reply goes out. */
  answer(text: string): void {
    this.#add('ai', text, 'text');
  }

  /**
   * `ms` pass before the next message (stage 10, part 30: the customer came back days later): the
   * messages so far are moved that much earlier, so the next one is now and the pause before it.
   */
  pause(ms: number): void {
    for (const [at, message] of this.#messages.entries()) {
      this.#messages[at] = { ...message, occurredAt: new Date(message.occurredAt.getTime() - ms) };
    }
  }
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
      dialogue.write(step.text, step.type ?? 'text', { voice: step.voice, photo: step.photo });
```

Стало:

```ts
      // Days before this message (stage 10, part 30): the dialogue so far moved back.
      if (step.pauseDays !== undefined) dialogue.pause(step.pauseDays * 24 * 60 * 60_000);
      dialogue.write(step.text, step.type ?? 'text', { voice: step.voice, photo: step.photo });
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'handoff_phone',
  'long_dash',
  'turn_failed',
] as const;
```

Стало:

```ts
  'handoff_phone',
  'kyrgyz_letters',
  'latin_in_reply',
  'bookish_kyrgyz',
  'long_dash',
  'turn_failed',
] as const;
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      handoff_phone: 'Передача менеджеру с телефоном или без него не так, как в сценарии',
```

Стало:

```ts
      handoff_phone: 'Передача менеджеру с телефоном или без него не так, как в сценарии',
      kyrgyz_letters: 'Ответ по-кыргызски без букв ң, ө, ү',
      latin_in_reply: 'Латиница в кыргызском ответе (кроме названий, ссылок и валют)',
      bookish_kyrgyz: 'Книжные слова в кыргызском ответе',
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo admin-types-ok
for f in apps/api/src/ai/eval/eval-checks-kyrgyz.spec.ts apps/api/src/ai/eval/ai-eval-handoff-time.spec.ts apps/api/src/ai/eval/ai-eval-phone.spec.ts apps/api/src/ai/eval/ai-eval-handoff-phone.spec.ts apps/api/src/ai/eval/ai-eval-tone.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/eval-args.spec.ts packages/contracts/src/ai-eval-runs.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received|No test files" | head -6; done
```

Expected: `types-ok`, `admin-types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api apps/admin packages/contracts
git commit -m "test(ai-eval): plain Kyrgyz in its alphabet, the handoff by the hours of work, the customer back after days

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---

### Task 6: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

Run:

```bash
pnpm typecheck 2>&1 | tail -2 && echo typecheck-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main -- '*.ts' '*.tsx' '*.json' '*.md' | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -8
```

Expected: `typecheck-ok`; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

Строка части 30 в таблице «Части» `README.md` этапа; настоящие выводы — в конце этого плана.

```bash
git add -A docs
git commit -m "docs: stage 10 part 30 - plain Kyrgyz, a smooth handoff, the time in the dialogue

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Не проверено

- Живая модель: как она пишет по-кыргызски с новым блоком, говорит ли «Добрый вечер», как передаёт менеджеру и предлагает ли проверить цены после перерыва — сценарии `ky-07`, `ru-129`, `ru-130`, `ru-131` прогонит координатор на сервере (`ai-eval` с настоящим ключом).
- Пары «так нельзя - так нужно» и приветствие «Амин Трэвел ассистентимин, тур тандоого жардам берем.» — черновики задачи, носителем языка не вычитаны (владелец правит в админке новой версией).
- Действующие тексты сервера: миграция заменяет фразы, только если они там есть. По задаче фразы есть в `system.style` 3, `system.handoff` 2, `service.greeting` 4, `service.handoff` 2; это не проверено на базе сервера — после выкладки посмотреть версии в «AI → Промпты».
- `NEVER_WORK` сценария `ru-130` — рабочая только минута 00:00-00:01 по Бишкеку: прогон, попавший в эту минуту, получит срок рабочего времени.
- `latin_in_reply` разрешает любое латинское слово, которое есть в ответах инструментов хода (в том числе названия полей); строже не проверялось.
- Кыргызскому клиенту список вариантов и `service.handoff` по-прежнему по-русски (тексты кода; не эта задача).

## Настоящие выводы

Применено один раз к `stage-10-part-30` от `main` `982bf569`, 2026-11-25. Коммиты: `fbbab83e` (задача 1), `bf6c471c` (2), `9360cbc0` (3), `6e2796a8` (4), `535b3ec9` (5), затем документы.

**Задача 1.** Команда счётчиков: 6 строк. Тесты падают: `prompt-additions.spec` (нет файла 0068, файл не собирается), `migrate.int-spec` 5 из 22 (счётчики 68/69 и новый тест). После кода упали ещё тесты, которых план сначала не учёл (счётчики «до 00NN», тест 0058 — версия стиля 4 занята, тест 0066 — сравнивал все тексты после полного прогона; версии в `ai-tables`, `prompts-store`, `prompts-api`, `prompts-edit-api`, `ai-context.int-spec`, `deals-transfer`, `hotel-tables`, `hotel-text-migration`) — правка целиком добавлена в шаг 1 (`git apply`). Prettier переносил две строки тестов — текст плана выровнен по коду. После: `types-ok`; `prompt-additions` 14/14, `migrate` 22/22, `ai-tables` 14/14, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context.int-spec` 10/10, `deals-transfer` 22/22, `hotel-tables` 7/7, `hotel-text-migration` 4/4, `prompts-store-outage` 2/2, `schema` 12/12, прочие тесты таблиц с `applied` (`message-repair`, `test-chat-tables`, `knowledge-tables`, `deals-tables`, `ops-tables`, `photo-tables`, `hotel-details-tables`, `voice-tables`, `storage-privacy-tables`, `priority-hotels-tables`, `customer-name-tables`) — проходят; `drizzle-kit check` — «Everything's fine»; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `ai-replies-handoff-text.spec` 2/2 (`handoffText is not a function`). При применении: в `ai-replies.int-spec.ts` уже есть свой `SETTINGS` (заглушка настроек) — импорт контрактов назван `DEFINITIONS`; импорты добавлены правками шага 1. После: `types-ok`, `admin-types-ok`; `ai-replies-handoff-text` 2/2, `short-dash` 3/3, `ai-replies-instagram` 2/2, `ai-replies.int-spec` 16/16; eslint, prettier — чисто.

**Задача 3.** Тесты падают: `ai-handoff-phone.spec` 3 (нет `reply_promise`, `work_time`, `HANDED_OVER`), `prompt-additions.spec` 1 (`AI_RULES` прежний). При применении: строка `AI_RULES` по первому тексту плана (119 знаков) превысила предел «в пределах 5 % размера» (21 431 > 21 381) — сокращена до «и скажи о передаче по правилам передачи, срок - reply_promise.» (план выровнен); отпечаток `AI_RULES` — `1078d4c9…d059` (правка в шаге 1). После: `types-ok`; `ai-handoff-phone` 8/8, `prompt-additions` 14/14, `settings-in-texts` 7/7, `ai-tools.spec` 45/45, `test-chat-report` 6/6, `ai-tools.int-spec` 19/19, `ai-handoff-phone.int-spec` 5/5, `ai-handoff.int-spec` 6/6, `ai-eval.spec` 47/47, `ai-context.spec` 31/31; eslint, prettier — чисто (prettier перенёс две строки теста — план выровнен).

**Задача 4.** Тесты падают: `ai-context-time.spec` 4/4. После: `types-ok`; `ai-context-time` 4/4, `ai-context.spec` 31/31, `prompt-additions` 14/14, `ai-turn-choice` 5/5, `ai-turn-stop` 1/1, `ai-turn-lead-reply` 2/2, `eval-world.spec` 32/32, `ai-eval.spec` 47/47, `ai-context.int-spec` 10/10, `ai-context-edits.int-spec` 3/3, `ai-turn.int-spec` 12/12, `voice-context.int-spec` 2/2, `test-chat-tools.spec` 4/4, `test-chat-runner.int-spec` 12/12, `test-chat-api.int-spec` 5/5, `eval-run-runner.int-spec` 6/6; eslint, prettier — чисто (prettier перенёс три места — план выровнен). `test-chat-world.spec.ts` в репозитории нет — убран из команды.

**Задача 5.** Тесты падают: `eval-checks-kyrgyz.spec` 4/4 (`kyrgyzViolations is not a function`), `ai-eval-handoff-time.spec` 6/6 (нет сценариев), `ai-eval-phone.spec` 1, `ai-eval-handoff-phone.spec` 1 (порядок кодов). При применении: три примера тестов без ң/ө/ү или с двумя предложениями в строке («Lime Beach жакшы отель.», «Документтерди менеджер тастыктайт.», «Салам! Турцияга турлар бар.») давали лишние `kyrgyz_letters`/`style_lines` — примеры исправлены в коде и плане; причина передачи `customer_asked` (не `asked_manager`). После: `types-ok`, `admin-types-ok`; `eval-checks-kyrgyz` 4/4, `ai-eval-handoff-time` 6/6, `ai-eval-phone` 9/9, `ai-eval-handoff-phone` 4/4, `ai-eval-tone` 8/8, `ai-eval.spec` 47/47, `eval-checks.spec` 34/34, `eval-world.spec` 32/32, `eval-run-result` 5/5, `eval-args` 12/12, `contracts ai-eval-runs.spec` 4/4, `eval-runs-api.int-spec` 7/7, `eval-run-runner.int-spec` 6/6, админка `eval-tab.spec` 5/5; eslint, prettier — чисто.

**Задача 6.** `pnpm typecheck` — Done (contracts, admin, api); eslint по всем изменённым файлам части — чисто; prettier (`.ts`, `.tsx`, `.json`, `.md` части) — чисто; `drizzle-kit check` — «Everything's fine»; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `check-files.mjs` — 5 файлов, 0 расхождений. Полный `pnpm check` и `e2e-smoke.sh` не запускались (задание координатора; в админке изменились только две строки `ru-ai.ts`).
