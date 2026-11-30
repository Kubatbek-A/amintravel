# Этап 10, часть 39 — манера бота (перерыв, возраст детей, курорты, пересчёт отеля, даты, вопросы, заявка, совет) и блок «В стоимость входит»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет вид списка клиенту (блок «В стоимость входит:», заголовок одной даты), поля ответа `search_tours` (`resorts_missing`, `high_guest_score`) и текст `system.sales` (миграция 0079): одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (задача 5).

**Источник.** `.claude/tasks/task-2.md` (диалог 30.11 `01a21119-…`): первый файл «Ошибки бота» — пункты 5, 6, 7, 8, 10 (только ближняя дата), 11 (кроме «экскурсии на Пхукете» и голосового); второй файл «Обратная связь менеджера» — пункты 1–4. Решения координатора: отбор по рейтингу — молча, цифру не называть, «с высокими оценками гостей»; остальные пункты задания (гала-ужин — раздел 1, `rooms` в `find_hotel_tours` — 2, «подборка показана» — 3, `get_hotel_info` — 4, отели турфирмы на два номера и предел поиска — отзыв 5; «первая линия», «аквапарк», «BLOCK: SCAT» пункта 10) — другие части.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-39` от `main` (`c5f84bcb`; новые файлы и замены целиком — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `c5f84bcb`, активные тексты — прогоном всех миграций на черновой базе)

1. **Перерыв (п. 5).** Строка хода «- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 26.11, 4 дня назад; цены и места прежних подборок с тех пор могли измениться.» (`breakLine`, `CONVERSATION_BREAK_MS` = 24 ч) в ходе 30.11 была, но `system.style` (блок «Время и перерыв», 0068) велит только проверить цены заново, а блок «Приветствие…» (0077) — «Здоровайся один раз за диалог»: бот продолжил вопрос о скидке. **Возврат диалога боту**: заметка системы «Менеджер … вернул диалог AI.» (`noteText`, `returned`) модели не видна (`AiContextBuilder` исключает `system`); `conversations.mode_changed_at` — время последней смены режима (пусто до первой), `mode = 'ai'` после смены — это возврат.
2. **Возраст детей (п. 6).** Правило `system.sales` «Возраст детей не назван совсем - спроси его один раз» есть; о новом составе другой семьи ничего нет — модель взяла возраст из прежнего поиска.
3. **Два курорта (п. 7).** `search_tours` принимает `resorts` списком; список отелей турфирмы (все места `agency_pick`) дал только Белек, Анталия была лишь в `cheapest_other` («в ответе со списком цену и курорт не называй»). Курорта варианта у модели в ответе — `resort`; сравнение названий курортов в любом написании — `namesPlace` (`search/ai-scope.ts`).
4. **Пересчёт отеля (п. 8).** Блок «Новое условие клиента» (0073): новый состав — «сразу новый поиск … (search_tours; отель - find_hotel_tours)»; при обсуждаемом отеле модель выбрала `search_tours`.
5. **Ближняя дата (п. 10), два отрезка (п. 11).** В ответе поиска есть `dates` и `cheapest_dates` (`in_list`); блок «Первое сообщение со списком» (0071) запрещает в первом сообщении даты `in_list: false`.
6. **Рейтинг (п. 11).** С части 35a модель оценок не видит: `top_rated` читается как `more` (`whyForAi`), `AI_RULES`: «Рейтинга отеля и оценки гостей у тебя нет…»; место `top_rated` (гости ставят не ниже `search.preferredScore`) в списке осталось. Описания инструментов не должны содержать «оценк» (`ai-tools.spec.ts`, часть 35a).
7. **Извинения, фото (п. 11).** Ни в одном тексте нет «не извиняйся за верный ответ». Фото: `AI_RULES` — отправляй фото, «когда клиент просит фото или ты советуешь конкретный отель», ответ `none` — «скажи об этом одной строкой»; `system.sales` (0064): «send_hotel_photos ответил none … фото отеля нет, скажи об этом одной строкой» — отсюда «фото этого отеля нет» без просьбы.
8. **Заголовок одной даты (п. 11).** `offerListText`: варианты различаются ночами или возвращением (`oneStay` ложно) — `departuresBetween(первая, последняя)` даже при одной дате вылета.
9. **Вопрос в конце (отзыв, п. 1).** `system.sales` правило 6: «Заканчивай каждое сообщение одним следующим шагом…»; `system.handoff` (0077): «спроси одним вопросом, например: «Подключить менеджера сейчас или продолжим подбор?»». Сообщение инструмента после списка (`LIST_SENT`): «…и задай один вопрос: какой нравится или о каком рассказать подробнее» — это выбор после списка, его владелец оставил. `ai-eval`: ru-42 («Я подумаю.») требует `?`, хотя блок 0075 разрешает закончить без вопроса.
10. **Заявка (отзыв, п. 2).** `system.sales` правило 7 и строка 0075 «После подробностей о варианте предлагай следующий шаг: оформить заявку или сравнить…», строка блока 0075 «…имя не спрашивай, предложи следующий шаг одним вопросом»; `system.role`: «Твоя цель в каждом диалоге - довести клиента до заявки на конкретный тур…».
11. **Совет (отзыв, п. 3).** Описание `search_tours`: «agency_pick … (при прочих равных советуй его сразу после готового пакета block_package)», «block_package: true … при прочих равных советуй его первым»; `LIST_SENT`: «посоветуй один-два варианта с причиной».
12. **Строка «✅ Во все варианты входит» (отзыв, п. 4).** `allIncludeLine` (`list-includes.ts`) — в шапке трёх видов списка (`offerListText`, `hotelDatesText`, `instagramHotels`), после «✈️ авиакомпания»; кыргызская — `KY_LIST_WORDS.allIncludes`; слова — `includesWords` (перелёт, трансфер, страховка, экскурсия, проживание; `service` не показывается — следующая часть добавит услуги пакета). Под вариантом при разном составе — «✅ входит: …» (не меняется).
13. Последняя миграция `main` — 0078 (79 миграций; журнал `when` 0078 — `1795818000000`). Активные: `system.sales` v16, `system.role` v4 (на сервере `system.sales` — v20, тот же текст по задаче: строки правил 6 и 7 там те же). Eval — 171 сценарий, предел 180.

## Решения автора

1. **Перерыв и возврат** (п. 5): перерыв — больше 12 часов (`CONVERSATION_BREAK_MS`); в тот же день Бишкека — «сегодня в 08:00», не «1 день назад»; в строку добавлено «это новое начало разговора: прежние вопросы сам не продолжай». Возврат: `ContextSource.returnedAt` — `mode_changed_at` диалога в режиме AI; позже последнего сообщения бота или менеджера — строка `RETURNED_LINE` («Менеджер вернул тебе диалог…: это новое начало разговора…»), только в первом ходе после возврата. Правило — в блоке `system.sales`: прежние вопросы (скидка, заявка, подборка) не продолжать; после перерыва поздороваться (главнее «Здоровайся один раз»); только приветствие — спросить, чем помочь; есть просьба — ответить на неё.
2. **Курорты** (п. 7): поле `resorts_missing` ответа `search_tours` (список одного номера): клиент назвал два курорта и больше, каждый вариант списка — в одном из названных, а отелей какого-то названного нет (`resortsMissing`, `list-resorts.ts`; вариант ни одного из названных — поле не пишется: курорт мог называться иначе, «Лара» в Анталии). Правило: назвать курорты списка; есть `resorts_missing` — сказать одной строкой и назвать `cheapest_other`, если он этого курорта (главнее «цену и курорт не называй»), иначе предложить показать отели курорта отдельным поиском. Место в списке не меняется: наименьшее надёжное решение без нового отбора.
3. **Рейтинг** (п. 11): у варианта с местом `top_rated` — `high_guest_score: true` (без цифр; `why` по-прежнему `more`); `AI_RULES` — строка рейтинга дополнена: так можно сказать «с высокими оценками гостей». Правило: на «рейтинг выше 8» даты, ночи и состав не менять, советовать варианты с `high_guest_score`; таких нет — отзывы по ссылке отеля.
4. **Фото** (п. 11): `AI_RULES` — `none` без просьбы клиента не называть; `system.sales` (строка 0064) — то же.
5. **Совет** (отзыв, п. 3): описание `search_tours` — `agency_pick` советовать первым, `block_package` — первым среди остальных; `LIST_SENT` — «первым — отель, который советует турфирма (why agency_pick)», «задай один вопрос» остаётся (выбор после списка). Правило блока: главный совет — `agency_pick`, самый дешёвый главным не называть; отелей турфирмы нет — вариант средней цены с причиной.
6. **Вопрос и заявка** (отзыв, пп. 1, 2): правила 6 и 7, строка 0075 о подробностях, строка 0075 об «Отлично» — новыми словами. `system.role` («довести клиента до заявки») и `system.handoff` («Подключить менеджера сейчас или продолжим подбор?») не меняются: новая версия роли сдвинула бы номера версий в десятке тестов с базой, а строки блока `system.sales` прямо говорят, что они главнее этих строк (цель — выбор, заявка — по правилу 7; вопрос о менеджере — один раз за диалог). Перенос — если живая модель их не послушает.
7. **Возраст, пересчёт, даты, извинения** (пп. 6, 8, 10, 11): строки блока `system.sales` «Перерыв, совет, курорты, даты и состав» (`SALES_MANNER`).
8. **Блок «В стоимость входит:»** (отзыв, п. 4): вместо строки «✅ Во все варианты входит: …» — «В стоимость входит:» и по строке на пункт со значком в порядке образца (`includedPoints`: ✈️ авиаперелёт с авиакомпанией и классом, 🏨 проживание, 🚗 трансфер, ➕ страховка, 🗺️ экскурсия, другие слова — «➕» после них: следующая часть добавит услуги пакета словом в `includesWords`), дальше питание (одно на все — «🍽️ …», разное — прежняя строка), ночи, состав, оговорка о ценах. Состав разный или неизвестен — прежняя шапка («✈️ авиакомпания», питание) и «✅ входит: …» под вариантом. Instagram — тот же блок в шапке (питание — в блоке отеля, как было). Кыргызский — «Баасына кирет:» и слова `KY_INCLUDES`. «аэропорт-отель-аэропорт» и «медицинская» не пишутся: в данных поставщика этого нет.
9. **Одна дата** (п. 11): даты вылета вариантов одинаковы — «Вылет 09.02.2027» (`departureOn`; по-кыргызски «Учуу күнү: 09.02.2027»).
10. **Миграция 0079** — новая версия АКТИВНОГО `system.sales` (по 0078): шесть строк заменены (`SALES_MANNER_LINES`), блок `SALES_MANNER` в конец — пока в тексте нет его первой строки; текст тот же — версии нет, повторный прогон ничего не меняет; текст администратора без строк получает только блок. Схема не меняется, снимок — копия 0078 с новыми `id`/`prevId`.
11. **Eval**: ru-42 — без требования `?`; сценарий блока (ru-133) — «В стоимость входит:»; новые ru-151 (перерыв и скидка), ru-152 (новый состав без возраста), ru-153 (пересчёт отеля), ru-154 (справочный ответ без вопроса), ru-155 (подробности без заявки), ru-156 (совет — отель турфирмы), ru-157 (два курорта), ru-158 (фото без просьбы), ru-159 (без извинений), ky-11 (блок по-кыргызски); предел 200.

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ). Полный `pnpm check` и `pnpm build` — один раз в задаче 5.
2. Живые поставщики и модель не используются.
3. Миграция 0079 — только новая версия `system.sales`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/39-bot-manner-and-list-block.md`, рабочая папка — корень ветки.

---

### Task 1: Строка хода о перерыве больше 12 часов и о возврате диалога боту

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts` (`ContextSource.returnedAt`, `AiContextBuilder.build`, `CONVERSATION_BREAK_MS`, `breakLine`, `RETURNED_LINE`, `returnedLine`, `assembleContext`)
- Test: `apps/api/src/ai/ai-context-time.spec.ts`, `apps/api/test/ai-context.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-context-time.spec.ts`

Было:

```ts
  CONVERSATION_BREAK_MS,
  type ContextSource,
  type HistoryMessage,
} from './ai-context.js';
```

Стало:

```ts
  CONVERSATION_BREAK_MS,
  type ContextSource,
  type HistoryMessage,
  RETURNED_LINE,
  returnedLine,
} from './ai-context.js';
```

#### Правка `apps/api/src/ai/ai-context-time.spec.ts`

Было:

```ts
    expect(turn).toContain(
      '- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 22.11, 3 дня назад; цены и места прежних подборок с тех пор могли измениться.\n',
    );
```

Стало:

```ts
    expect(turn).toContain(
      '- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 22.11, 3 дня назад; цены и места прежних подборок с тех пор могли измениться; это новое начало разговора: прежние вопросы сам не продолжай, но ответ клиента на твой последний вопрос - продолжение.\n',
    );
```

#### Правка `apps/api/src/ai/ai-context-time.spec.ts`

Было:

```ts
    expect(line('2026-10-04T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('04.10, 52 дня назад');
  });
});
```

Стало:

```ts
    expect(line('2026-10-04T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('04.10, 52 дня назад');
  });

  it('tells a pause of more than 12 hours within a day by its time, none of 12 hours or less (stage 10, part 39)', () => {
    const line = (previous: string, now: string) =>
      breakLine([message('customer', now), message('ai', previous)], at(now));

    expect(CONVERSATION_BREAK_MS).toBe(12 * 60 * 60_000);
    // 08:00 and 20:30 of one day in Bishkek: 12.5 hours.
    expect(line('2026-11-25T02:00:00Z', '2026-11-25T14:30:00Z')[0]).toContain(
      'предыдущее сообщение в диалоге - сегодня в 08:00; цены',
    );
    // 08:00 to 20:00: 12 hours, no pause.
    expect(line('2026-11-25T02:00:00Z', '2026-11-25T14:00:00Z')).toEqual([]);
    // 23:00 to 11:30 of the next day: a day by the calendar.
    expect(line('2026-11-24T17:00:00Z', '2026-11-25T05:30:00Z')[0]).toContain(
      '24.11, 1 день назад',
    );
  });

  it('tells the first turn after a manager gave the conversation back (stage 10, part 39)', () => {
    // Newest first: the customer now, the manager's reply an hour before, the customer's question.
    const history = [
      message('customer', '2026-11-25T06:00:10Z'),
      message('manager', '2026-11-25T05:00:00Z'),
      message('customer', '2026-11-25T04:59:00Z'),
    ];
    const now = at('2026-11-25T06:00:20Z');
    const turn = (returnedAt: Date | null) =>
      turnOf(assembleContext({ ...source(history, now), returnedAt }));

    expect(turn(at('2026-11-25T05:30:00Z'))).toContain(`\n${RETURNED_LINE}\n`);
    // Given back before the manager's last message, or never: no line.
    expect(turn(at('2026-11-25T04:00:00Z'))).not.toContain('Менеджер вернул тебе диалог');
    expect(turn(null)).not.toContain('Менеджер вернул тебе диалог');
    expect(turnOf(assembleContext(source(history, now)))).not.toContain(
      'Менеджер вернул тебе диалог',
    );
    // The AI answered since the return: the line is of one turn only.
    expect(
      returnedLine(
        [
          message('customer', '2026-11-25T07:00:00Z'),
          message('ai', '2026-11-25T06:00:30Z'),
          ...history,
        ],
        at('2026-11-25T05:30:00Z'),
      ),
    ).toEqual([]);
    // No message of the customer after the latest of the manager: nothing to answer.
    expect(returnedLine(history.slice(1), at('2026-11-25T05:30:00Z'))).toEqual([]);
    expect(RETURNED_LINE).toContain('свои прежние вопросы и предложения сам не продолжай');
  });
});
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
  AiContextBuilder,
  historyText,
  languageOf,
} from '../src/ai/ai-context.js';
```

Стало:

```ts
  AiContextBuilder,
  historyText,
  languageOf,
  RETURNED_LINE,
} from '../src/ai/ai-context.js';
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
  it('gives nothing for a conversation that does not exist', async () => {
```

Стало:

```ts
  it('tells the turn a manager gave the conversation back, by the time its mode changed (stage 10, part 39)', async () => {
    const { conversationId } = await conversationWith([
      { author: 'customer', text: 'Сделаете скидку?' },
      { author: 'manager', text: 'Скидки нет, извините' },
      { author: 'customer', text: 'Здравствуйте' },
    ]);
    const turn = async () =>
      turnOf(await builder.build(conversationId, { historyMessages: 40, now: NOW }));
    expect(await turn()).not.toContain(RETURNED_LINE);

    // Given back to the AI between the manager's message and the customer's (a second apart).
    await db
      .update(conversations)
      .set({ modeChangedAt: new Date('2026-10-13T10:00:01.500Z') })
      .where(eq(conversations.id, conversationId));
    expect(await turn()).toContain(RETURNED_LINE);

    // The mode a manager's: the change was a handoff, not a return.
    await db
      .update(conversations)
      .set({ mode: 'human' })
      .where(eq(conversations.id, conversationId));
    expect(await turn()).not.toContain(RETURNED_LINE);
  });

  it('gives nothing for a conversation that does not exist', async () => {
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-context-time.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: падают — `RETURNED_LINE` и `returnedLine` не экспортированы, строки перерыва прежние, предел 24 часа.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
   * says whether it is the agency's time of work now; none - the time alone.
   */
  workHours?: WorkHours;
}
```

Стало:

```ts
   * says whether it is the agency's time of work now; none - the time alone.
   */
  workHours?: WorkHours;
  /**
   * When a manager gave the conversation back to the AI (stage 10, part 39: `mode_changed_at` of a
   * conversation of the AI — its last change of the mode was to the AI); null or none — never.
   */
  returnedAt?: Date | null;
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
        consentAt: customers.consentAt,
```

Стало:

```ts
        consentAt: customers.consentAt,
        // Stage 10, part 39: a conversation given back to the AI — the time of the return.
        mode: conversations.mode,
        modeChangedAt: conversations.modeChangedAt,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      ...(rules === undefined ? {} : { rules }),
      now: options.now ?? new Date(),
```

Стало:

```ts
      ...(rules === undefined ? {} : { rules }),
      returnedAt: conversation.mode === 'ai' ? conversation.modeChangedAt : null,
      now: options.now ?? new Date(),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/** A pause of the conversation the turn's message tells (stage 10, part 30): longer than a day. */
export const CONVERSATION_BREAK_MS = 24 * 60 * 60_000;
```

Стало:

```ts
/**
 * A pause of the conversation the turn's message tells (stage 10, part 30): longer than a day;
 * stage 10, part 39 (the dialogue of 30.11: «Здравствуйте» four days later answered of the discount
 * asked before) — longer than 12 hours.
 */
export const CONVERSATION_BREAK_MS = 12 * 60 * 60_000;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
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

Стало:

```ts
/**
 * The line of a pause of the conversation (stage 10, part 30; the owner, 2026-11-25: the bot did not
 * see the customer came back three days later): the customer's latest messages in a row (`history`
 * newest first) came more than CONVERSATION_BREAK_MS after the message before them (of the AI or a
 * manager) - its date and how many days ago by Bishkek's calendar, or its time the same day; the
 * prices and the places shown since may have changed, and the conversation starts anew (stage 10,
 * part 39: the questions of before are not taken up). None - no such pause, or no message before
 * the customer's. The history itself keeps no dates: they would lengthen every request and change
 * its prefix (the cache).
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
  const days = Math.round((bishkekDayMs(now) - bishkekDayMs(previous.occurredAt)) / DAY_MS);
  const date = new Intl.DateTimeFormat('ru-RU', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
  }).format(previous.occurredAt);
  // More than 12 hours within one day of Bishkek (stage 10, part 39): the time, not «1 день».
  const when =
    days <= 0
      ? `сегодня в ${bishkekTime(previous.occurredAt)}`
      : `${date}, ${daysWords(days)} назад`;
  return [
    `- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - ${when}; цены и места прежних подборок с тех пор могли измениться; это новое начало разговора: прежние вопросы сам не продолжай, но ответ клиента на твой последний вопрос - продолжение.`,
  ];
}

/**
 * The line of a conversation a manager gave back to the AI (stage 10, part 39; the task of 30.11,
 * point 5): the AI's questions of before the manager are not taken up again.
 */
export const RETURNED_LINE =
  '- Менеджер вернул тебе диалог после своей переписки с клиентом: это новое начало разговора - свои прежние вопросы и предложения сам не продолжай, отвечай на последнее сообщение клиента.';

/**
 * RETURNED_LINE when the conversation was given back to the AI (`returnedAt`) after the latest
 * message of the AI or a manager and the customer wrote since (`history` newest first): the first
 * turn after the return only — the AI's reply comes after it.
 */
export function returnedLine(
  history: readonly Pick<HistoryMessage, 'author' | 'occurredAt'>[],
  returnedAt: Date | null | undefined,
): string[] {
  if (returnedAt === null || returnedAt === undefined) return [];
  const before = history.findIndex((message) => message.author !== 'customer');
  const previous = history[before];
  if (before < 1 || previous === undefined) return [];
  return returnedAt.getTime() > previous.occurredAt.getTime() ? [RETURNED_LINE] : [];
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...breakLine(history, source.now),
```

Стало:

```ts
    ...breakLine(history, source.now),
    ...returnedLine(history, source.returnedAt),
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-context-time.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval-handoff-time.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/api/test/ai-context.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): a pause of more than 12 hours and a conversation given back to the AI - a new start of the conversation in the line of the turn

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Блок «В стоимость входит:» в шапке списка и одна дата вылета

**Files:**
- Modify: `apps/api/src/ai/list-includes.ts` (замена целиком: `INCLUDED_HEAD`, `includedPoints` вместо `allIncludeLine`), `apps/api/src/ai/list-words.ts` (`ListWords.includedHead`, `included`, `departureOn`; кыргызские), `apps/api/src/ai/offer-list.ts` (`includedLines`, шапки трёх видов списка, `RU_LIST_WORDS`)
- Test: `apps/api/src/ai/offer-list-includes.spec.ts` (замена целиком), `apps/api/src/ai/list-facts.spec.ts`, `apps/api/src/ai/short-dash.spec.ts`, `apps/api/src/ai/offer-list-instagram.spec.ts`, `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

- [ ] **Step 1: Тесты**

Замените содержимое `apps/api/src/ai/offer-list-includes.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  INSTAGRAM_LIST_QUESTION,
  type ListedOffer,
  offerList,
  offerListText,
  PRICE_LINE,
} from './offer-list.js';

/** An offer of Phuket from Almaty (the dialogue of 25.11), unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'kompas',
  index: 1,
  hotelName: 'Andaman Bay Resort',
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-07',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 2_400,
  currency: 'USD',
  raw: {
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
    checkOut: '2027-01-13',
    departureTimes: ['00:30'],
  },
  ...extra,
});
const CRYSTAL = offer({
  id: 'crystal',
  index: 2,
  hotelName: 'Ramada By Wyndham Phuket Deevana',
  price: 2_242,
  raw: { tour: 'Almaty Phuket Regular', checkOut: '2027-01-13', departureTimes: ['00:30'] },
});
const KOMPAS_WORDS = ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание'];
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Пхукет',
  departure: 'Алматы',
};
/** The block of what every variant includes, in the order of the managers' sample (part 39). */
const KOMPAS_BLOCK = [
  'В стоимость входит:',
  '✈️ авиаперелёт Air Astana',
  '🏨 проживание',
  '🚗 групповой трансфер',
  '➕ страховка',
  '🗺️ экскурсия',
];

describe('what the tour of each variant includes, in the list (stage 10, part 32a)', () => {
  it('writes the block «В стоимость входит:» in the head when every variant includes the same: a point a line, the meal, then the nights, the party, the prices (stage 10, part 39)', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    const lines = text.split('\n');
    const head = lines.indexOf('В стоимость входит:');
    expect(lines[head - 1]).toBe('Пхукет из Алматы');
    expect(lines.slice(head, head + 7)).toEqual([...KOMPAS_BLOCK, '🍽️ питание на базе завтрака']);
    expect(lines[head + 7]).toMatch(/^📆 /u);
    expect(lines[head + 8]).toMatch(/^👫 2 взрослых/u);
    expect(lines.indexOf(PRICE_LINE)).toBe(head + 9);
    // The airline is a point of the block: no line of its own, no «✅» line at all.
    expect(lines).not.toContain('✈️ Air Astana');
    expect(text).not.toMatch(/Во все варианты|✅/u);
  });

  it('writes a line under each variant it is known of when they differ; none under a variant without it', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL, { ...offer(), id: 'unknown', index: 3 }],
      includes: { kompas: KOMPAS_WORDS, crystal: ['перелёт', 'проживание'] },
    }).split('\n');

    expect(lines.filter((line) => line.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
      '✅ входит: перелёт, проживание',
    ]);
    expect(lines[lines.indexOf('✅ входит: перелёт, проживание') + 1]).toBe('2 242 USD');
    expect(lines.at(-1)).not.toMatch(/^✅/u);
    expect(lines).not.toContain('В стоимость входит:');
  });

  it('writes no line of what is included when nothing is known, and no time of a scheduled flight', () => {
    const lines = offerListText({ ...base, offers: [offer(), CRYSTAL] }).split('\n');

    expect(lines.some((line) => line.startsWith('✅'))).toBe(false);
    expect(lines).not.toContain('В стоимость входит:');
    // The tours differ in their airline: each under its offer; the scheduled one is named by the
    // flights read (`airlines`) only — here none.
    expect(lines.filter((line) => line.startsWith('✈️'))).toEqual(['✈️ Air Astana']);
    // Both are scheduled («GDS», «Regular»): the times of their prices are the supplier's stand-ins.
    expect(lines.some((line) => line.startsWith('🕐'))).toBe(false);
  });

  it('takes the airline the code decided for a variant before the one of its tour', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL],
      airlines: { crystal: 'Air Astana' },
    }).split('\n');

    expect(lines).toContain('✈️ Air Astana');
    expect(lines.filter((line) => line === '✈️ Air Astana')).toHaveLength(1);
  });

  it('writes the same in the list of the dates of a hotel and of the variants of a hotel', () => {
    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'] },
    }).split('\n');
    expect(dates.slice(-3)).toEqual([
      '№1 07.01 - 6 ночей - 2 400 USD',
      '✅ входит: перелёт, проживание',
      '№2 14.01 - 6 ночей - 2 400 USD',
    ]);

    const variants = offerListText({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
    }).split('\n');
    const block = variants.indexOf('В стоимость входит:');
    expect(variants.slice(block, block + 4)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
      '🏨 проживание',
      '🍽️ питание на базе завтрака',
    ]);
    expect(variants.at(-1)).not.toMatch(/^✅/u);

    // The dates of a hotel that all include the same (stage 10, part 33): in the head too.
    const same = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer(), { ...offer(), id: 'late', index: 2, checkIn: '2027-01-14' }],
      includes: { kompas: ['перелёт', 'проживание'], late: ['перелёт', 'проживание'] },
    }).split('\n');
    const head = same.indexOf('В стоимость входит:');
    expect(same.slice(head, head + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
      '🏨 проживание',
    ]);
    expect(same.at(-1)).toBe('№2 14.01 - 6 ночей - 2 400 USD');
  });

  it('writes the block in the first block of Instagram, without the meal (it is in each hotel), the prices in the last', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe(['Пхукет из Алматы, 2 взрослых', ...KOMPAS_BLOCK].join('\n'));
    expect(blocks.slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);

    const differ = offerList({
      ...base,
      offers: [offer(), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n💰 2 242 USD');
    expect(differ.text).not.toContain('В стоимость входит:');
    expect(differ.text.split('\n\n').slice(-2)).toEqual([PRICE_LINE, INSTAGRAM_LIST_QUESTION]);
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('📅 07.01, 6 ночей\n🍽 питание на базе завтрака, номер Deluxe\n');
  });

  it('keeps the head with the first block when the head is long: no part of the head alone', () => {
    const big = offer({
      id: 'big',
      hotelName: 'Ж'.repeat(60),
      room: 'Д'.repeat(60),
      meal: 'Ф'.repeat(60),
    });
    const list = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(190)}.html`]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;

    expect(Buffer.byteLength(list.text.split('\n\n')[1]!, 'utf8')).toBeGreaterThan(650);
    expect(list.parts![0]).toMatch(/^Пхукет из Алматы[\s\S]*В стоимость входит:[\s\S]*№1 /u);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }

    // The head and the first block together over a part: the head goes first alone, no part over it.
    const huge = offerList({
      ...base,
      offers: [big, { ...offer(), id: 'other', index: 2 }],
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
      includes: { big: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    expect(huge.parts![0]).not.toContain('№1 ');
    for (const part of huge.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
  });

  it('writes the block in the head of the variants of a hotel in Instagram too', () => {
    const list = offerList({
      ...base,
      kind: 'variants',
      offers: [offer(), { ...offer(), id: 'suite', index: 2, room: 'Suite' }],
      includes: { kompas: ['перелёт', 'проживание'], suite: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    const head = list.parts![0]!.split('\n\n')[0]!.split('\n');
    const block = head.indexOf('В стоимость входит:');

    expect(head.slice(block, block + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
      '🏨 проживание',
    ]);
    expect(list.text.split('\n').at(-1)).not.toMatch(/^✅/u);
  });

  it('writes the block in Kyrgyz with the Kyrgyz words of the points (stage 10, part 39)', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      language: 'ky',
    }).split('\n');
    const head = lines.indexOf('Баасына кирет:');

    expect(lines.slice(head, head + 6)).toEqual([
      'Баасына кирет:',
      '✈️ авиабилет Air Astana',
      '🏨 отелде жашоо',
      '🚗 топтук трансфер',
      '➕ камсыздандыруу',
      '🗺️ экскурсия',
    ]);
  });

  it('heads a list of one date of departure with that date, not «с … по …» of the same date (stage 10, part 39)', () => {
    // One departure, the nights differ: the head of the dates of a list of offers that differ.
    const longer = offer({
      id: 'longer',
      index: 2,
      nights: 7,
      raw: { ...offer().raw, checkOut: '2027-01-14' },
    });
    const one = offerListText({ ...base, offers: [offer(), longer] }).split('\n');
    expect(one[0]).toBe('Вылет 07.01.2027');
    expect(one.join('\n')).not.toContain('Вылет с 07.01.2027 по 07.01.2027');

    const ky = offerListText({ ...base, offers: [offer(), longer], language: 'ky' }).split('\n');
    expect(ky[0]).toBe('Учуу күнү: 07.01.2027');

    // Two dates: the span, as before.
    const two = offerListText({
      ...base,
      offers: [offer(), { ...longer, checkIn: '2027-01-08' }],
    }).split('\n');
    expect(two[0]).toBe('Вылет с 07.01.2027 по 08.01.2027');
  });
});
```

#### Правка `apps/api/src/ai/list-facts.spec.ts`

Было:

```ts
import { allIncludeLine, commonIncludes, includesLine, includesWords } from './list-includes.js';
```

Стало:

```ts
import { commonIncludes, includedPoints, includesLine, includesWords } from './list-includes.js';
```

#### Правка `apps/api/src/ai/list-facts.spec.ts`

Было:

```ts
  it('writes a line of a variant and a line of the whole list', () => {
    expect(includesLine(['перелёт', 'проживание'])).toBe('✅ входит: перелёт, проживание');
    expect(allIncludeLine(['перелёт', 'проживание'])).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
  });
```

Стало:

```ts
  it('writes a line of a variant and the points of the block of the whole list (stage 10, part 39)', () => {
    const say = (word: string) => (word === 'перелёт' ? 'авиаперелёт' : word);
    expect(includesLine(['перелёт', 'проживание'])).toBe('✅ входит: перелёт, проживание');
    // The order of the managers' sample: the flight with its airline, the stay, the transfer, the
    // insurance, the excursion; a word of a service of the package later — after them.
    expect(
      includedPoints(
        ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание', 'ужин'],
        'Air Astana, эконом',
        say,
      ),
    ).toEqual([
      '✈️ авиаперелёт Air Astana, эконом',
      '🏨 проживание',
      '🚗 групповой трансфер',
      '➕ страховка',
      '🗺️ экскурсия',
      '➕ ужин',
    ]);
    expect(includedPoints(['перелёт', 'проживание'], '', say)).toEqual([
      '✈️ авиаперелёт',
      '🏨 проживание',
    ]);
    // No flight in the package, the airline known: its line first, as the head had it.
    expect(includedPoints(['проживание', 'трансфер'], 'Air Astana', say)).toEqual([
      '✈️ Air Astana',
      '🏨 проживание',
      '🚗 трансфер',
    ]);
  });
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
import { allIncludeLine, includesLine } from './list-includes.js';
```

Стало:

```ts
import { INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
      allIncludeLine(['перелёт', 'проживание']),
```

Стало:

```ts
      INCLUDED_HEAD,
      ...includedPoints(['перелёт', 'групповой трансфер', 'проживание'], 'Air Astana', (w) => w),
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        'Пхукет из Алматы, 2 взрослых\n✈️ Air Astana, эконом\n✅ Во все варианты входит: перелёт, групповой трансфер, страховка',
```

Стало:

```ts
        'Пхукет из Алматы, 2 взрослых\nВ стоимость входит:\n✈️ авиаперелёт Air Astana, эконом\n🚗 групповой трансфер\n➕ страховка',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
    expect(all).toContain('\n✅ Бардык варианттардын баасына кирет: авиабилет\n');
```

Стало:

```ts
    // Stage 10, part 39: the block «Баасына кирет:», a point a line.
    expect(all).toContain('\nБаасына кирет:\n✈️ авиабилет');
    expect(all).not.toContain('Бардык варианттардын');
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        'Пхукет, Алматыдан учуу, 2 чоң киши, 3 бала (3, 5 жана 11 жаш)\n✈️ Air Astana, эконом\n✅ Бардык варианттардын баасына кирет: авиабилет, топтук трансфер',
```

Стало:

```ts
        'Пхукет, Алматыдан учуу, 2 чоң киши, 3 бала (3, 5 жана 11 жаш)\nБаасына кирет:\n✈️ авиабилет Air Astana, эконом\n🚗 топтук трансфер',
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/list-facts.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL|Error" | head -4; done
```

Expected: падают — блока «В стоимость входит:» и «Вылет 07.01.2027» нет; `includedPoints` не экспортирован.

- [ ] **Step 3: Код**

Замените содержимое `apps/api/src/ai/list-includes.ts`:

```ts
import type { PackageItem } from '@amin/contracts';

/*
 * What a tour includes, as the list of the customer says it (stage 10, part 32a: the owner,
 * 2026-11-25 — «отправлять только корректные данные»): the words of the kinds of the lines of the
 * supplier's package of the offer (`SearchTour_PACKET`), never a text of the settings. The tour
 * code and the other lines of the supplier's service are not told. Stage 10, part 39 (the agency's
 * manager, 30.11 — «это тоже уберите … Вы же и так пишете что входит в стоимость», with the sample
 * of the managers): what every variant includes is a block of points in the head of the list.
 */

/** The transfer of the package in words: its kind by the supplier's words. */
function transferWords(names: readonly string[]): string {
  if (names.some((name) => /group|групп/iu.test(name))) return 'групповой трансфер';
  if (names.some((name) => /\bind|индивид|private/iu.test(name))) return 'индивидуальный трансфер';
  return 'трансфер';
}

/**
 * What a tour includes, in the order a customer reads it: «перелёт», the transfer of its kind,
 * «страховка», «экскурсия», «проживание»; null — the supplier said nothing of it, or only its tour
 * code and service lines.
 */
export function includesWords(
  items: readonly Pick<PackageItem, 'kind' | 'name'>[] | null | undefined,
): string[] | null {
  if (items === null || items === undefined) return null;
  const of = (kind: PackageItem['kind']) =>
    items.filter((item) => item.kind === kind).map((item) => item.name);
  const words: string[] = [];
  if (of('flight').length > 0) words.push('перелёт');
  const transfers = of('transfer');
  if (transfers.length > 0) words.push(transferWords(transfers));
  if (of('insurance').length > 0) words.push('страховка');
  if (of('excursion').length > 0) words.push('экскурсия');
  if (of('hotel').length > 0) words.push('проживание');
  return words.length === 0 ? null : words;
}

/** «✅ входит: перелёт, проживание»: the line under a variant. */
export const includesLine = (words: readonly string[]): string => `✅ входит: ${words.join(', ')}`;

/**
 * The head of the block of what every variant includes (stage 10, part 39): «В стоимость входит:»,
 * then a point a line (includedPoints), the meal, the nights, the party and the prices after it.
 */
export const INCLUDED_HEAD = 'В стоимость входит:';

/**
 * The marks and the order of the points of the block by the word of includesWords — the flight,
 * the stay, the transfer, the insurance, the excursion, as the managers' sample has them; a word not
 * here (a service of the package a later part adds to includesWords) comes after them, «➕».
 */
const POINTS: readonly { of: (word: string) => boolean; mark: string }[] = [
  { of: (word) => word === 'перелёт', mark: '✈️' },
  { of: (word) => word === 'проживание', mark: '🏨' },
  { of: (word) => word.endsWith('трансфер'), mark: '🚗' },
  { of: (word) => word === 'страховка', mark: '➕' },
  { of: (word) => word === 'экскурсия', mark: '🗺️' },
];
const OTHER_MARK = '➕';

/**
 * The points of the block (stage 10, part 39): `words` of includesWords in the order of POINTS,
 * each «mark words» in the words of the list (`say`); the flight with `flight` — the airline and the
 * class of every variant, '' when not known; no flight among them and the airline known — its line
 * first, as the head had it.
 */
export function includedPoints(
  words: readonly string[],
  flight: string,
  say: (word: string) => string,
): string[] {
  const rank = (word: string) => {
    const at = POINTS.findIndex((point) => point.of(word));
    return at === -1 ? POINTS.length : at;
  };
  const points = [...words]
    .sort((a, b) => rank(a) - rank(b))
    .map((word) => {
      const mark = POINTS[rank(word)]?.mark ?? OTHER_MARK;
      return `${mark} ${word === 'перелёт' && flight !== '' ? `${say(word)} ${flight}` : say(word)}`;
    });
  return words.includes('перелёт') || flight === '' ? points : [`✈️ ${flight}`, ...points];
}

/**
 * The words every one of `ids` has, the same; undefined — no ids, one has none, or they differ: then
 * each variant with words has a line of its own.
 */
export function commonIncludes(
  ids: readonly string[],
  includes: Readonly<Record<string, readonly string[]>> | undefined,
): readonly string[] | undefined {
  const all = ids.map((id) => includes?.[id]);
  const first = all[0];
  if (first === undefined) return undefined;
  const key = first.join('|');
  return all.every((one) => one !== undefined && one.join('|') === key) ? first : undefined;
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** The dates of the departures of a list whose offers differ in them: «Вылет с … по …». */
  departuresBetween(first: string, last: string): string;
```

Стало:

```ts
  /** The dates of the departures of a list whose offers differ in them: «Вылет с … по …». */
  departuresBetween(first: string, last: string): string;
  /**
   * The one date of the departure of a list whose offers differ in the nights or the return (stage
   * 10, part 39 — not «Вылет с 09.02.2027 по 09.02.2027»): «Вылет 09.02.2027».
   */
  departureOn(day: string): string;
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** «✅ Во все варианты входит: …» of the head. */
  allIncludes(words: readonly string[]): string;
```

Стало:

```ts
  /** «В стоимость входит:» — the head of the block of what every variant includes (part 39). */
  includedHead: string;
  /** A word of includesWords as a point of that block: «перелёт» — «авиаперелёт». */
  included: (word: string) => string;
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  departuresBetween: (first, last) => `Учуу күндөрү: ${first} - ${last}`,
```

Стало:

```ts
  departuresBetween: (first, last) => `Учуу күндөрү: ${first} - ${last}`,
  departureOn: (day) => `Учуу күнү: ${day}`,
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  allIncludes: (words) => `✅ Бардык варианттардын баасына кирет: ${kyIncludes(words)}`,
```

Стало:

```ts
  includedHead: 'Баасына кирет:',
  included: (word) => KY_INCLUDES.get(word) ?? word,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { allIncludeLine, commonIncludes, includesLine } from './list-includes.js';
```

Стало:

```ts
import { commonIncludes, INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
```

Стало:

```ts
/**
 * The lines of the head of what every offer includes (stage 10, part 39: the agency's manager,
 * 30.11): «В стоимость входит:» and a point a line (includedPoints: the flight with `flight` — the
 * airline and the class —, the stay, the transfer, the insurance), then `meal` (null — none: the
 * list of Instagram has the meal of each hotel); what all include not known — the airline alone and
 * the meal, as before.
 */
function includedLines(
  allInclude: readonly string[] | undefined,
  flight: string,
  meal: string | null,
  words: ListWords,
): string[] {
  const meals = meal === null ? [] : [meal];
  if (allInclude === undefined) return [...(flight === '' ? [] : [`✈️ ${flight}`]), ...meals];
  return [words.includedHead, ...includedPoints(allInclude, flight, words.included), ...meals];
}

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const days = stays.map((stay) => stay.from).sort();
    lines.push(words.departuresBetween(dayOf(days[0]!), dayOf(days.at(-1)!)));
```

Стало:

```ts
    const days = stays.map((stay) => stay.from).sort();
    // One date of departure, the nights or the return differing (stage 10, part 39: «Вылет с
    // 09.02.2027 по 09.02.2027»): the date alone.
    lines.push(
      days[0] === days.at(-1)
        ? words.departureOn(dayOf(days[0]!))
        : words.departuresBetween(dayOf(days[0]!), dayOf(days.at(-1)!)),
    );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
    oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
  );
  if (oneStay) lines.push(`📆 ${words.tourNights(stays[0]!.nights, stays[0]!.hotelNights)}`);
```

Стало:

```ts
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
    ),
  );
  if (oneStay) lines.push(`📆 ${words.tourNights(stays[0]!.nights, stays[0]!.hotelNights)}`);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
    oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
```

Стало:

```ts
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
    ),
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const head = [
    top,
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
  ].join('\n');
```

Стало:

```ts
  // Stage 10, part 39: the block «В стоимость входит:»; the meal is in the block of each hotel.
  const head = [top, ...includedLines(allInclude, flight, null, words)].join('\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  departuresBetween: (first, last) => `Вылет с ${first} по ${last}`,
```

Стало:

```ts
  departuresBetween: (first, last) => `Вылет с ${first} по ${last}`,
  departureOn: (day) => `Вылет ${day}`,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  allIncludes: allIncludeLine,
```

Стало:

```ts
  includedHead: INCLUDED_HEAD,
  included: (word) => (word === 'перелёт' ? 'авиаперелёт' : word),
```

Применение: `node $T/apply-step.mjs $P 2 3 .`, `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in offer-list-includes offer-list list-facts short-dash offer-list-instagram offer-list-kyrgyz list-language ai-list-flights ai-tools ai-rooms-tool ai-hotel-search-tool ai-hotel-variants-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the list - the block «В стоимость входит:» a point a line instead of «Во все варианты входит», one date of departure without «с … по …»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Поля модели — курорты без отелей в списке, высокие оценки гостей; совет, фото и рейтинг в правилах кода

**Files:**
- Create: `apps/api/src/ai/list-resorts.ts`, `apps/api/src/ai/ai-resorts-guests.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts` (`guestsForAi`, вид варианта и кандидата, `resorts_missing`, описание `search_tours`, `LIST_SENT`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`: рейтинг, фото)
- Test: `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-resorts-guests.spec.ts`:

```ts
import { type OfferSummary, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { resortsMissing } from './list-resorts.js';

/*
 * What the model is told of a list beside its offers (stage 10, part 39; the dialogue of 30.11):
 * the resorts the customer named that the list has none of («Анталия и Белек» — five hotels of
 * Belek), and the hotels the guests rate best — no figure («рейтинг выше 8»).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

/** An offer of Turkey in euros of the hotel `hotel` of `resort`, the `at`-th of the results. */
const offerOf = (at: number, hotel: string, resort: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at}`,
  supplier: 'kompas',
  hotel,
  resort,
  stars: 5,
  category: '5*',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price,
  currency: 'EUR',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

/** An offer of the results as the conversation's current list holds it, at the place `at` + 1. */
const shownOf = (offer: OfferSummary, at: number): ShownOffer => ({
  id: offer.id,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: {},
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '121',
  resortName: offer.resort,
  stars: offer.stars,
  category: offer.category,
  room: offer.room,
  meal: offer.meal,
  checkIn: offer.checkIn,
  nights: offer.nights,
  adults: offer.adults,
  childrenAges: offer.childrenAges,
  price: offer.price,
  currency: offer.currency,
  priceKgs: offer.priceKgs,
  fxRate: offer.kgsRate,
  hotelAvailability: offer.hotelAvailability,
  flightThere: offer.flightThere,
  flightBack: offer.flightBack,
  instantConfirmation: offer.instantConfirmation,
  raw: { tour: 'TR: Анталия из Бишкека (Air Kyrgyzstan)' },
  hotelKey: null,
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

const resultsOf = (
  offers: OfferSummary[],
  more: Partial<AiSearchResults> = {},
): AiSearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-12-01T05:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers,
  ...more,
});

/** The tools with the results of a search given by the test; the list is that of the results. */
const toolsFinding = (results: AiSearchResults) => {
  let numbered = false;
  return new AiTools(
    { search: () => Promise.resolve(results) },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(numbered && results.kind === 'results' ? results.offers.map(shownOf) : []),
    },
    settings,
    { create: unused },
    { active: unused },
  );
};

const searchOf = (resorts: string[]) =>
  JSON.stringify({
    departure: 'Бишкек',
    country: 'Турция',
    resorts,
    check_in_from: '2026-12-28',
    check_in_to: '2026-12-28',
    nights_from: 6,
    nights_to: 6,
    adults: 2,
    children_ages: [],
    meals: [],
    stars: [],
    budget_max: null,
    budget_currency: null,
    destination: null,
    new_year: true,
    direction: null,
    cheaper: false,
    rooms: null,
    return_date: null,
    must_include: null,
    occasion: null,
  });

const INNVISTA = offerOf(1, 'Innvista Hotels Belek', 'Белек', 1_865);
const GLORIA = offerOf(2, 'Gloria Verde Resort', 'Белек', 2_420);
const LARA = offerOf(3, 'Lara Barut Collection', 'Анталья', 2_811);

describe('the resorts named that the list has none of (stage 10, part 39)', () => {
  it('names a resort of two named when every variant is of the other', async () => {
    const result = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf(['Анталья', 'Белек']),
      context,
    );

    expect(result.output['resorts_missing']).toEqual(['Анталья']);
    expect(result.list).toBeDefined();
  });

  it('names none when both are in the list, or one resort was named', async () => {
    const both = await toolsFinding(resultsOf([INNVISTA, LARA])).call(
      'search_tours',
      searchOf(['Анталья', 'Белек']),
      context,
    );
    const one = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf(['Белек']),
      context,
    );

    expect(both.output).not.toHaveProperty('resorts_missing');
    expect(one.output).not.toHaveProperty('resorts_missing');
  });

  it('reads the resorts in any spelling, and names none when a variant is of a resort none names', () => {
    expect(
      resortsMissing(['Анталья', 'Белек'], [{ resort: 'Belek' }, { resort: 'BELEK' }]),
    ).toEqual(['Анталья']);
    // «Lara» may be a part of Antalya: the list is not told to lack it.
    expect(resortsMissing(['Анталья', 'Белек'], [{ resort: 'Белек' }, { resort: 'Lara' }])).toEqual(
      [],
    );
    expect(resortsMissing(['Кемер', 'Белек', 'Сиде'], [{ resort: 'Кемер' }])).toEqual([
      'Белек',
      'Сиде',
    ]);
    expect(resortsMissing(['Белек'], [{ resort: 'Кемер' }])).toEqual([]);
    expect(resortsMissing(['Анталья', 'Белек'], [])).toEqual([]);
  });

  it('tells the model what the field means in the description of search_tours', () => {
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('resorts_missing — клиент назвал несколько курортов');
  });
});

describe('the hotels the guests rate best, no figure (stage 10, part 39)', () => {
  it('marks the variant of the place of the best rated, its reason read as any other', async () => {
    const result = await toolsFinding(
      resultsOf([INNVISTA, GLORIA], {
        picks: { [INNVISTA.id]: 'cheapest', [GLORIA.id]: 'top_rated' },
      }),
    ).call('search_tours', searchOf([]), context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['why'], one['high_guest_score']])).toEqual([
      ['cheapest', undefined],
      ['more', true],
    ]);
    expect(JSON.stringify(result.output)).not.toMatch(/top_rated|\/10|оценк/u);
  });

  it('tells the model to say «с высокими оценками гостей», never a figure', () => {
    expect(AI_RULES).toContain(
      'У варианта high_guest_score: true гости оценивают отель высоко — так и говори: «с высокими оценками гостей», без цифр.',
    );
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('high_guest_score: true');
  });
});

describe('the advice of a list: the agency’s hotel first (stage 10, part 39)', () => {
  it('tells the model to advise the agency’s hotel first, a package after it, and keeps the one question of the choice', async () => {
    const result = await toolsFinding(resultsOf([INNVISTA, GLORIA])).call(
      'search_tours',
      searchOf([]),
      context,
    );
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;

    expect(result.output['message']).toContain(
      'первым — отель, который советует турфирма (why agency_pick)',
    );
    expect(result.output['message']).toContain('задай один вопрос: какой нравится');
    expect(description).toContain(
      'agency_pick — отель, который турфирма советует (советуй его первым',
    );
    expect(description).toContain('советуй его первым после отелей турфирмы (agency_pick)');
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(description).toContain('сразу после готового пакета block_package');
```

Стало:

```ts
    // Stage 10, part 39 (the agency's manager, 30.11): the agency's hotel is the main advice.
    expect(description).toContain('советуй его первым: главный совет — отель турфирмы');
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
      '- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.',
```

Стало:

```ts
      '- Цифры рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. У варианта high_guest_score: true гости оценивают отель высоко — так и говори: «с высокими оценками гостей», без цифр. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.',
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('none — фото нет ни отеля, ни номера: скажи об этом одной строкой');
```

Стало:

```ts
    // Stage 10, part 39 (the dialogue of 30.11: «Фото этого отеля нет» unasked): only when asked.
    expect(AI_RULES).toContain(
      'none — фото нет ни отеля, ни номера: клиент просил фото — скажи об этом одной строкой; отправлял сам, без его просьбы, — об этом не пиши;',
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 37a: the handoff when asked, agreed, displeased or twice not helped, a note otherwise; a voice message unclear.
    ).toBe('d1d311af059143a19a4395cae69efeaa160368370d3707578151f628b242e7d9');
```

Стало:

```ts
      // part 37a: the handoff when asked, agreed, displeased or twice not helped, a note otherwise; a voice message unclear;
      // part 39: high_guest_score without a figure, no photos told unasked.
    ).toBe('4eea7a6f6998d003e0eee21cfda5bb1f89694dc38ce065f9f89cabecbd4db351');
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-resorts-guests.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет `./list-resorts.js`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/list-resorts.ts`:

```ts
import { namesPlace } from '../search/ai-scope.js';
import { plain } from './ai-format.js';

/*
 * The resorts the customer named that a list has none of (stage 10, part 39; the dialogue of 30.11:
 * «Анталия и Белек» — every place was a hotel of the agency in Belek, Antalya only the cheapest
 * beside the list, and the customer was told of Belek alone).
 */

/** The longest name of a resort the model is told. */
const RESORT_NAME_MAX = 60;

/**
 * The resorts of `named` (two and more) no offer of the list is in, when every offer is of one of
 * the others (namesPlace: any spelling, Russian or Latin); none — fewer named, every one listed, or
 * an offer of a resort none of them names: it may be a part of one («Лара» of Antalya).
 */
export function resortsMissing(
  named: readonly string[],
  offers: readonly { resort: string }[],
): string[] {
  if (named.length < 2 || offers.length === 0) return [];
  const listed = offers.map((offer) => named.filter((name) => namesPlace(name, [offer.resort])));
  if (listed.some((names) => names.length === 0)) return [];
  const found = new Set(listed.flat());
  return named.filter((name) => !found.has(name)).map((name) => plain(name, RESORT_NAME_MAX));
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
function whyForAi(why: OfferPickReason): OfferPickReason {
  return why === 'top_rated' ? 'more' : why;
}
```

Стало:

```ts
function whyForAi(why: OfferPickReason): OfferPickReason {
  return why === 'top_rated' ? 'more' : why;
}

/**
 * The place of the best rated as the model reads it (stage 10, part 39 — the coordinator: «рейтинг
 * выше 8» chosen silently, «с высокими оценками гостей», no figure): `high_guest_score: true`.
 */
function guestsForAi(why: OfferPickReason | undefined): { high_guest_score?: true } {
  return why === 'top_rated' ? { high_guest_score: true } : {};
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    why: whyForAi(data.why),
```

Стало:

```ts
    why: whyForAi(data.why),
    ...guestsForAi(data.why),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // Why the search picked it (stage 9, part 3); the best rated — as the others (part 35a).
          why: whyForAi(data.picks?.[source(offer)] ?? 'more'),
```

Стало:

```ts
          // Why the search picked it (stage 9, part 3); the best rated — as the others (part 35a),
          // marked high_guest_score, no figure (stage 10, part 39).
          why: whyForAi(data.picks?.[source(offer)] ?? 'more'),
          ...guestsForAi(data.picks?.[source(offer)]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        return {
          output: { ...head, offers, ...beside, ...rest },
          ...(shown.list === undefined ? {} : { list: shown.list }),
        };
```

Стало:

```ts
        // Two resorts named, the list of one of them (stage 10, part 39): those it has none of.
        const missing = resortsMissing(query.data.resorts, found.offers);
        return {
          output: {
            ...head,
            offers,
            ...beside,
            ...(missing.length === 0 ? {} : { resorts_missing: missing }),
            ...rest,
          },
          ...(shown.list === undefined ? {} : { list: shown.list }),
        };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { includesWords } from './list-includes.js';
```

Стало:

```ts
import { includesWords } from './list-includes.js';
import { resortsMissing } from './list-resorts.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
agency_pick — отель, который турфирма советует (при прочих равных советуй его сразу после готового пакета block_package)
```

Стало:

```ts
agency_pick — отель, который турфирма советует (советуй его первым: главный совет — отель турфирмы)
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
block_package: true — готовый пакет на блочных местах туроператора (свой перелёт): при прочих равных советуй его первым;
```

Стало:

```ts
block_package: true — готовый пакет на блочных местах туроператора (свой перелёт): при прочих равных советуй его первым после отелей турфирмы (agency_pick);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
клиент согласен — search_tours с теми же условиями и cheaper: true (бюджет не меняй).',
```

Стало:

```ts
клиент согласен — search_tours с теми же условиями и cheaper: true (бюджет не меняй). resorts_missing — клиент назвал несколько курортов, а в списке нет отелей этих курортов (все варианты — из других названных): как сказать — в правилах. high_guest_score: true — гости хвалят этот отель больше других (цифры у тебя нет): как говорить — в правилах.',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
посоветуй один-два варианта с причиной из данных варианта, называя отель
```

Стало:

```ts
посоветуй один-два варианта с причиной из данных варианта (первым — отель, который советует турфирма (why agency_pick)), называя отель
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах
```

Стало:

```ts
- Цифры рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. У варианта high_guest_score: true гости оценивают отель высоко — так и говори: «с высокими оценками гостей», без цифр. Клиент спрашивает о рейтинге или отзывах
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
none — фото нет ни отеля, ни номера: скажи об этом одной строкой;
```

Стало:

```ts
none — фото нет ни отеля, ни номера: клиент просил фото — скажи об этом одной строкой; отправлял сам, без его просьбы, — об этом не пиши;
```

#### Правка `apps/api/src/ai/ai-tools.ts` (итоговая проверка: описание `get_offer_details`)

Было:

```ts
… paid_extras — платные доп. услуги туроператора, которых нет в цене тура: name, group, price — за весь состав, как цена тура, price_kgs, required: true — обязательная доплата; null — в данных их нет: о них скажет менеджер. После подробностей предложи оформить заявку или сравнить с другим вариантом.',
```

Стало:

```ts
… paid_extras — платные доп. услуги туроператора, которых нет в цене тура: name, group, price — за весь состав, как цена тура, price_kgs, required: true — обязательная доплата; null — в данных их нет: о них скажет менеджер. После подробностей заявку сразу не предлагай: когда её предлагать — в правилах (правило 7).',
```

#### Правка `apps/api/src/ai/ai-tools.ts` (итоговая проверка: описание `search_tours`)

Было:

```ts
Есть варианты дешевле, показать?»; цену и курорт назови, когда клиент спросит;
```

Стало:

```ts
Есть варианты дешевле, показать?» (курорт из resorts_missing — по правилам: его цену «от» назови сразу); цену и курорт назови, когда клиент спросит;
```

#### Правка `apps/api/src/ai/ai-tools.ts` (итоговая проверка: `resorts_missing` в поиске на несколько номеров, `#roomsSearch`)

Сначала тест в `apps/api/src/ai/ai-rooms-tool.spec.ts` (в `describe('search_tours of a company in several rooms …')`, перед тестом «searches a party of two rooms alike once»); падает — поля нет:

```ts
  it('names the resort the customer named that the list of the rooms has none of (stage 10, part 39)', async () => {
    const { tools } = world();
    const rooms = [
      { adults: 2, children_ages: [] },
      { adults: 1, children_ages: [] },
    ];
    const two = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, resorts: ['Кемер', 'Белек'], rooms }),
      context,
    );
    const one = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, resorts: ['Кемер'], rooms }),
      context,
    );
    expect(two.output['resorts_missing']).toEqual(['Белек']);
    expect(one.output).not.toHaveProperty('resorts_missing');
  });
```

Было:

```ts
    const { offers, ...rest } = listOutput(shown);
    return {
      output: {
        status: 'found',
        found: combos.length,
```

Стало:

```ts
    const { offers, ...rest } = listOutput(shown);
    // The resorts named that the list has none of (stage 10, part 39), as search_tours.
    const missing = resortsMissing(
      query.resorts,
      listed.map((offer) => ({ resort: offer.resortName })),
    );
    return {
      output: {
        status: 'found',
        found: combos.length,
```

Было:

```ts
        ...datesBesideList(await dates, false, shown.listed ?? [], false),
        ...rest,
```

Стало:

```ts
        ...datesBesideList(await dates, false, shown.listed ?? [], false),
        ...(missing.length === 0 ? {} : { resorts_missing: missing }),
        ...rest,
```

Применение: `node $T/apply-step.mjs $P 3 3 .`, `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-resorts-guests ai-tools ai-context ai-hotel-photos-tool ai-model-picks ai-rooms-tool settings-in-texts short-dash; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): resorts_missing and high_guest_score for the model; the agency's hotel the first advice; no photos told unasked

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Тексты `system.sales` (миграция 0079)

**Files:**
- Create: `apps/api/drizzle/0079_sales_manner.sql`, `apps/api/drizzle/meta/0079_snapshot.json` (копия `0078_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-manner.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_MANNER_LINES`, `SALES_MANNER`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-manner.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_AGREEMENT_LINES,
  SALES_COMPARE,
  SALES_MANNER,
  SALES_MANNER_LINES,
  SALES_TONE,
} from './prompt-additions.js';

const MIGRATION_0079 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0079_sales_manner.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the manner of the sales: the question, the lead, the advice, the pause (stage 10, part 39)', () => {
  it('is the text of migration 0079, word for word: six lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0079)).toEqual([
      ...SALES_MANNER_LINES.flat(),
      firstLine(SALES_MANNER),
      SALES_MANNER,
    ]);
    expect(MIGRATION_0079).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the lines the earlier migrations wrote', () => {
    const [six, seven, details, photos, fine, instead] = SALES_MANNER_LINES;
    expect(six![0]).toContain('Заканчивай каждое сообщение одним следующим шагом');
    expect(seven![0]).toBe(SALES_AGREEMENT_LINES[0]![1]);
    expect(details![0]).toBe(SALES_AGREEMENT_LINES[2]![1]);
    expect(SALES_TONE.split('\n')).toContain(photos![0]);
    expect(SALES_COMPARE.split('\n')).toContain(fine![0]);
    expect(SALES_TONE.split('\n')).toContain(instead![0]);
    for (const [was, now] of SALES_MANNER_LINES) {
      expect(now).not.toBe(was);
      expect(now.slice(0, 2)).toBe(was.slice(0, 2));
    }
  });

  it('asks at the end only when needed, offers the lead when one variant is chosen, says nothing of photos unasked', () => {
    const [six, seven, details, photos, fine, instead] = SALES_MANNER_LINES.map(
      ([, now]) => now,
    );
    expect(six).toContain('Вопрос в конце - не в каждом сообщении.');
    expect(six).toContain('без «Рассказать подробнее?» и «Продолжим подбор?»');
    expect(seven).toContain('Заявку предлагай, когда клиент остановился на одном варианте');
    expect(seven).not.toContain('предложи следующий шаг одним вопросом');
    expect(details).toContain('заявку сразу не предлагай');
    expect(photos).toContain('а клиент просил фото');
    expect(photos).toContain('об отсутствии фото не пиши');
    expect(fine).toContain('имя не спрашивай и заявку не предлагай');
    expect(instead).toContain('(только когда клиент просил фото)');
  });

  it('tells the pause, the agency’s hotel, the resorts, the ages, the hotel recounted, the dates, the rating, no apology', () => {
    for (const words of [
      '«Клиент вернулся после перерыва» или «Менеджер вернул тебе диалог»',
      'это главнее правила «Здоровайся один раз за диалог»',
      'спроси одним вопросом, чем помочь',
      'это главнее строки роли «довести клиента до заявки»',
      'отель, который советует турфирма (why agency_pick)',
      'главным советом его не называй',
      'price_level middle',
      'resorts_missing',
      'сначала спроси возраст каждого ребёнка',
      'Возраст детей из прежнего запроса другой семьи',
      'find_hotel_tours с ним, теми же датами и новым составом',
      'вылет ближе всего к ней',
      'назови найденную дату каждого отрезка с ценой «от»',
      'high_guest_score: true',
      '«с высокими оценками гостей»',
      'спрашивай один раз за диалог',
      'Не извиняйся за прошлый ответ',
      'Сообщение клиента - ответ на твой последний вопрос («Да», «второй», имя и фамилия) - это продолжение',
      'это главнее строки «Оценку гостей, рейтинг и число отзывов отеля не называй»',
    ]) {
      expect([words, SALES_MANNER.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    for (const text of [SALES_MANNER, ...SALES_MANNER_LINES.flat()]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_MANNER)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });
});
```

Счётчики миграций и версий (0079 — 80-я миграция; `system.sales` — 17-я версия):

```bash
sed -i '' \
  -e "s/{ count: '79' }/{ count: '80' }/" \
  -e 's/{ applied: 79 }/{ applied: 80 }/' \
  -e 's/part 38: 0078\.$/part 38: 0078; part 39: 0079./' \
  -e 's/toEqual({ applied: 28 })/toEqual({ applied: 29 })/' \
  -e 's/toEqual({ applied: 25 })/toEqual({ applied: 26 })/' \
  -e 's/toEqual({ applied: 24 })/toEqual({ applied: 25 })/' \
  -e 's/toEqual({ applied: 19 })/toEqual({ applied: 20 })/' \
  -e 's/toEqual({ applied: 17 })/toEqual({ applied: 18 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 38: 0078\.$/part 38: 0078; part 39: 0079./' \
  -e 's/toEqual({ applied: 33 })/toEqual({ applied: 34 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 38: the language line of the style (0078)\.$/part 38: the language line of the style (0078); part 39: the manner of the sales (0079)./' \
  -e 's/toBe(39);/toBe(40);/' \
  -e 's/{ applied: 39 }/{ applied: 40 }/' \
  apps/api/test/hotel-tables.int-spec.ts
sed -i '' \
  -e "s/'system.sales': 16,/'system.sales': 17,/" \
  apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts
perl -0pi -e 's/( +)\/\/ Migration 0075 \(stage 10, part 35b\)\.\n +\{ version: 16, active: true \},/$1\/\/ Migration 0079 (stage 10, part 39).\n$1\{ version: 17, active: true \},\n$1\/\/ Migration 0075 (stage 10, part 35b).\n$1\{ version: 16, active: false \},/g' apps/api/test/prompts-store.int-spec.ts
grep -c "count: '80'" apps/api/test/migrate.int-spec.ts; grep -c "part 39: 0079" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "'system.sales': 17," apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts; grep -c "(0079)" apps/api/test/hotel-tables.int-spec.ts; grep -c "version: 17, active: true" apps/api/test/prompts-store.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`, `1`, `1`; `1`; `2`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_FLEXIBILITY,
```

Стало:

```ts
  SALES_FLEXIBILITY,
  SALES_MANNER,
  SALES_MANNER_LINES,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0075 (stage 10, part 35b): «отлично» is no consent, the cities compared.
      { key: 'system.sales', version: 16, active: true },
```

Стало:

```ts
      // Migration 0075 (stage 10, part 35b): «отлично» is no consent, the cities compared.
      { key: 'system.sales', version: 16, active: false },
      // Migration 0079 (stage 10, part 39): the question, the lead, the advice, the pause.
      { key: 'system.sales', version: 17, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0075 (stage 10, part 35b).
      'system.sales 16 true',
```

Стало:

```ts
      // 0075 (stage 10, part 35b).
      'system.sales 16 false',
      // 0079 (stage 10, part 39).
      'system.sales 17 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await styles()).filter((row) => row.active)).toEqual([
      { version: 10, active: true, content: 'Свой стиль.' },
    ]);
  });
});
```

Стало:

```ts
    expect((await styles()).filter((row) => row.active)).toEqual([
      { version: 10, active: true, content: 'Свой стиль.' },
    ]);
  });

  it('asks less, offers the lead later, advises the agency’s hotel, once: 0079 run again changes nothing, an owner’s text gets the block (stage 10, part 39)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0078_style_language_line');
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
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0078 = await active();
    // The text of the dialogue of 30.11: a question at the end of every message.
    const salesOf0078 = of0078.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_MANNER_LINES) {
      expect([was, salesOf0078.includes(was)]).toEqual([was, true]);
    }

    // 0079 alone: a migration after it may change other texts.
    const upTo0079 = await migrationsUpTo('0079_sales_manner');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0079.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0079.remove();
    }

    // The sales, a version with the lines replaced and the block at the end; the others as they were.
    expect(await active()).toEqual(
      of0078.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_MANNER_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_MANNER}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('Заканчивай каждое сообщение');
    expect(text).not.toContain('предложи следующий шаг одним вопросом');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0079_sales_manner.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0079 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0079();
      expect(await sales()).toEqual(once);
      // An administrator's text without the lines: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0079();
      await run0079();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_MANNER}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 36 - index),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 37 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(17);
```

Стало:

```ts
    expect(first.nextBefore).toBe(18);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // 34c), the fifteenth of 0074 (part 35a), the sixteenth of 0075 (part 35b).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 16, active: false }),
```

Стало:

```ts
    // 34c), the fifteenth of 0074 (part 35a), the sixteenth of 0075 (part 35b), the seventeenth of
    // 0079 (part 39).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 17, active: false }),
        expect.objectContaining({ version: 16, active: false }),
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 37a: the handoff later, the note for the manager, a voice message unclear, +411.
```

Стало:

```ts
    // Stage 10, part 37a: the handoff later, the note for the manager, a voice message unclear, +411.
    // Stage 10, part 39 (task 3): high_guest_score without a figure, no photos told unasked, +197.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        148 +
        411,
    );
```

Стало:

```ts
        148 +
        411 +
        197,
    );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // the comparison of the cities; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 20, active: true });
```

Стало:

```ts
    // the comparison of the cities; before them — as was.
    // 0079 (part 39): that text, six lines changed, and the block of the manner — over the text of
    // the server (its 20th version); taken off the list, the checks below read the versions before.
    const manner = all.pop()!;
    expect(manner).toMatchObject({ version: 21, active: true });
    expect(manner.content).toBe(
      `${SALES_MANNER_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_MANNER}`,
    );
    expect(all.at(-1)).toMatchObject({ version: 20, active: false });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  const versionsOf = async
```

Стало:

```ts
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 39: the question, the lead, the advice, the pause.
  const run0079 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0079_sales_manner.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  const versionsOf = async
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0075();
    expect((await sales()).version).toBe(16);
  });
```

Стало:

```ts
    await run0075();
    expect((await sales()).version).toBe(16);
    await run0079();
    expect((await sales()).version).toBe(17);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0075();
    expect(await versionsOf('system.sales')).toHaveLength(16);
```

Стало:

```ts
    await run0075();
    await run0079();
    expect(await versionsOf('system.sales')).toHaveLength(17);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // 0074 (part 35a), sixteen since 0075 (part 35b).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 18, active: true },
      { version: 17, active: false },
```

Стало:

```ts
    // 0074 (part 35a), sixteen since 0075 (part 35b), seventeen since 0079 (part 39).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 19, active: true },
      { version: 18, active: false },
      { version: 17, active: false },
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-manner.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0079_sales_manner.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
  '- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.',
];
```

Стало:

```ts
  '- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.',
];

/**
 * What migration 0079 replaces in the active `system.sales` (stage 10, part 39; the agency's manager
 * of 30.11: «вопросы, которые бот задаёт после каждого смс», «сразу он предлагает заявки оформить»;
 * the dialogue of 30.11: «Фото этого отеля нет» unasked), each [what was, what it is now]: rule 6
 * of the question at the end; rule 7 and the line of 0075 of the details (SALES_AGREEMENT_LINES);
 * the line of 0064 of no photos (SALES_TONE); the line of 0075 of «Отлично» (SALES_COMPARE); the line of 0064 of the next step instead of photos (SALES_TONE). The
 * texts of the migration, word for word (prompt-additions-manner.spec.ts).
 */
export const SALES_MANNER_LINES: readonly (readonly [string, string])[] = [
  [
    '6. Заканчивай каждое сообщение одним следующим шагом: вопросом, который ведёт к выбору, или предложением оформить заявку. Не заканчивай словами «обращайтесь» или «если будут вопросы».',
    '6. Вопрос в конце - не в каждом сообщении. Задавай его, когда без ответа клиента нельзя искать (направление, даты, состав, возраст детей), и после списка - какой вариант ближе. Ответил на справочный вопрос клиента - закончи ответом, без «Рассказать подробнее?» и «Продолжим подбор?». Не заканчивай словами «обращайтесь» или «если будут вопросы».',
  ],
  [
    '7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и предложи следующий шаг одним вопросом: оформить заявку на этот вариант или сравнить с другим. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.',
    '7. Клиент спросил подробности, фото или цену другого номера - ответь, а заявку в этом ответе не предлагай. Заявку предлагай, когда клиент остановился на одном варианте: сравнил его с другими, задал о нём несколько вопросов или спросил о брони или оплате. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.',
  ],
  [
    '- После подробностей о варианте предлагай следующий шаг: оформить заявку или сравнить с другим вариантом; имя спрашивай, когда клиент сказал, что берёт вариант.',
    '- После подробностей о варианте заявку сразу не предлагай: когда её предлагать, сказано в правиле 7; имя спрашивай, когда клиент сказал, что берёт вариант.',
  ],
  [
    '- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.',
    '- send_hotel_photos ответил none или no_room_photos с hotel_photos: false, а клиент просил фото: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай. Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.',
  ],
  [
    '- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай, предложи следующий шаг одним вопросом.',
    '- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай и заявку не предлагай; вопрос в конце не обязателен.',
  ],
  [
    '- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.',
    '- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер (только когда клиент просил фото).',
  ],
];

/**
 * The block migration 0079 adds to the end of the active `system.sales` (stage 10, part 39; the task
 * of 30.11: «Здравствуйте» four days later answered of a discount; the cheapest hotels advised; «Анталия
 * и Белек» told of Belek only; the ages of another family taken; a new list instead of the hotel
 * recounted; «примерно с 5 февраля» and «конец декабря и начало января» told one date; «рейтинг
 * выше 8» changed the dates; an apology for no mistake): a pause and a return — a new start; the
 * goal is the choice, not a lead in every reply (it outranks the line of `system.role`); the
 * agency's hotel the main advice; the resorts of the list; the ages asked first; the hotel recounted;
 * the nearest date; both spans; the best rated without a figure; «Подключить менеджера…» once;
 * no apology. Only when the text has not its first line.
 */
export const SALES_MANNER = `Перерыв, совет, курорты, даты и состав (дополнение к правилам выше).
- Есть строка хода «Клиент вернулся после перерыва» или «Менеджер вернул тебе диалог» - это новое начало разговора.
- Прежние вопросы и просьбы (скидка, заявка, подборка, вопрос для менеджера) сам не продолжай и о них не напоминай.
- После перерыва поздоровайся по времени суток: это главнее правила «Здоровайся один раз за диалог».
- В сообщении клиента только приветствие («Здравствуйте», «Вы тут?») - спроси одним вопросом, чем помочь.
- В сообщении есть просьба - ответь на неё, а прежние цены предложи проверить заново.
- Сообщение клиента - ответ на твой последний вопрос («Да», «второй», имя и фамилия) - это продолжение: поздоровайся одной строкой и ответь по нему, как без перерыва.
- Образец ответа на «Здравствуйте» через несколько дней:
Здравствуйте! 😊
Чем могу помочь?
- Цель - помочь клиенту выбрать тур, а не заявка в каждом ответе: заявку предлагай по правилу 7, это главнее строки роли «довести клиента до заявки».
- Главный совет в ответе со списком - отель, который советует турфирма (why agency_pick), с причиной из его данных: это главнее правила 5.
- Самый дешёвый вариант остаётся в списке, но главным советом его не называй и «самый доступный» о нём не пиши, пока клиент сам не просит дешевле.
- Отелей турфирмы в списке нет - советуй вариант средней цены (price_level middle, иначе средний по цене в списке) с причиной из его данных.
- Клиент назвал несколько курортов - в ответе со списком назови, отели каких курортов в нём.
- Есть resorts_missing - одной строкой скажи, что отелей этого курорта в списке нет.
- Есть cheapest_other этого курорта - назови его цену «от»: это главнее правила «Есть cheapest_other: его цену и курорт не называй»; нет - предложи показать отели этого курорта отдельной подборкой.
- Новый состав с детьми («ещё посчитайте для сестры: 2 взрослых и 2 детей»), а возраст детей не назван - сначала спроси возраст каждого ребёнка.
- До ответа о возрасте не ищи и цены, даже «от», не называй.
- Возраст детей из прежнего запроса другой семьи или другого состава не подставляй.
- Обсуждаете один отель, а клиент меняет состав («один ребёнок, 3 года», «нас будет трое») - пересчитай этот отель: find_hotel_tours с ним, теми же датами и новым составом.
- Новую подборку других отелей (search_tours) тогда не присылай, пока клиент сам не попросит другие варианты.
- Клиент назвал примерную дату («примерно с 5 февраля», «около 10-го») - найди в dates и cheapest_dates вылет ближе всего к ней.
- Этот вылет не в списке - одной строкой назови его дату и цену «от»: это главнее правила «Даты с in_list: false и их цены в этом сообщении не называй».
- Клиент назвал два отрезка («конец декабря и начало января») - назови найденную дату каждого отрезка с ценой «от», а не одну.
- Клиент просит отели с высоким рейтингом или хорошими отзывами («рейтинг выше 8») - даты, ночи и состав не меняй.
- Советуй из списка варианты с high_guest_score: true словами «с высокими оценками гостей», цифру не называй: это главнее строки «Оценку гостей, рейтинг и число отзывов отеля не называй» - не называй только цифры и сайты; таких нет - скажи, что отзывы гостей можно посмотреть по ссылке на отель.
- «Подключить менеджера сейчас или продолжим подбор?» спрашивай один раз за диалог: это главнее блока «Вопрос без ответа, скидка и группа».
- Не извиняйся за прошлый ответ и не называй его ошибкой, если ошибки в нём не было: клиент переспрашивает - спокойно подтверди или уточни.`;
```

Создайте `apps/api/drizzle/0079_sales_manner.sql`:

```sql
-- By hand (stage 10, part 39; the agency's manager of 30.11 - a question after every message, the
-- lead offered at once, the cheapest hotels advised; the dialogue of 30.11 - «Здравствуйте» four
-- days later answered of a discount, «Анталия и Белек» told of Belek only, the ages of another
-- family taken, a new list instead of the hotel recounted, the nearest date not told, «Фото этого
-- отеля нет» unasked, an apology for no mistake): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_MANNER_LINES, SALES_MANNER - the same texts, a test compares
-- them): six lines replaced, the block «Перерыв, совет, курорты, даты и состав» added at its end
-- only while the text has not its first line. An administrator's text without the lines gets the
-- block alone; the same text as the active one (the migration run again) - nothing changes; else
-- the active version off (the partial unique index of one active version allows no moment with
-- two) and the copy the next version, active. The version before stays in the history. No change
-- of the schema.
CREATE TEMPORARY TABLE "prompts_0079" AS
SELECT replace(replace(replace(replace(replace(replace("content",
  $prompt$6. Заканчивай каждое сообщение одним следующим шагом: вопросом, который ведёт к выбору, или предложением оформить заявку. Не заканчивай словами «обращайтесь» или «если будут вопросы».$prompt$,
  $prompt$6. Вопрос в конце - не в каждом сообщении. Задавай его, когда без ответа клиента нельзя искать (направление, даты, состав, возраст детей), и после списка - какой вариант ближе. Ответил на справочный вопрос клиента - закончи ответом, без «Рассказать подробнее?» и «Продолжим подбор?». Не заканчивай словами «обращайтесь» или «если будут вопросы».$prompt$),
  $prompt$7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и предложи следующий шаг одним вопросом: оформить заявку на этот вариант или сравнить с другим. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.$prompt$,
  $prompt$7. Клиент спросил подробности, фото или цену другого номера - ответь, а заявку в этом ответе не предлагай. Заявку предлагай, когда клиент остановился на одном варианте: сравнил его с другими, задал о нём несколько вопросов или спросил о брони или оплате. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.$prompt$),
  $prompt$- После подробностей о варианте предлагай следующий шаг: оформить заявку или сравнить с другим вариантом; имя спрашивай, когда клиент сказал, что берёт вариант.$prompt$,
  $prompt$- После подробностей о варианте заявку сразу не предлагай: когда её предлагать, сказано в правиле 7; имя спрашивай, когда клиент сказал, что берёт вариант.$prompt$),
  $prompt$- send_hotel_photos ответил none или no_room_photos с hotel_photos: false: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай.$prompt$,
  $prompt$- send_hotel_photos ответил none или no_room_photos с hotel_photos: false, а клиент просил фото: фото отеля нет, скажи об этом одной строкой и фото отеля не предлагай. Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.$prompt$),
  $prompt$- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай, предложи следующий шаг одним вопросом.$prompt$,
  $prompt$- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай и заявку не предлагай; вопрос в конце не обязателен.$prompt$),
  $prompt$- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер.$prompt$,
  $prompt$- Вместо фото предложи следующий шаг: ссылка на отель есть в списке под этим вариантом, остальное уточнит менеджер (только когда клиент просил фото).$prompt$)
  || CASE WHEN position($prompt$Перерыв, совет, курорты, даты и состав (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Перерыв, совет, курорты, даты и состав (дополнение к правилам выше).
- Есть строка хода «Клиент вернулся после перерыва» или «Менеджер вернул тебе диалог» - это новое начало разговора.
- Прежние вопросы и просьбы (скидка, заявка, подборка, вопрос для менеджера) сам не продолжай и о них не напоминай.
- После перерыва поздоровайся по времени суток: это главнее правила «Здоровайся один раз за диалог».
- В сообщении клиента только приветствие («Здравствуйте», «Вы тут?») - спроси одним вопросом, чем помочь.
- В сообщении есть просьба - ответь на неё, а прежние цены предложи проверить заново.
- Сообщение клиента - ответ на твой последний вопрос («Да», «второй», имя и фамилия) - это продолжение: поздоровайся одной строкой и ответь по нему, как без перерыва.
- Образец ответа на «Здравствуйте» через несколько дней:
Здравствуйте! 😊
Чем могу помочь?
- Цель - помочь клиенту выбрать тур, а не заявка в каждом ответе: заявку предлагай по правилу 7, это главнее строки роли «довести клиента до заявки».
- Главный совет в ответе со списком - отель, который советует турфирма (why agency_pick), с причиной из его данных: это главнее правила 5.
- Самый дешёвый вариант остаётся в списке, но главным советом его не называй и «самый доступный» о нём не пиши, пока клиент сам не просит дешевле.
- Отелей турфирмы в списке нет - советуй вариант средней цены (price_level middle, иначе средний по цене в списке) с причиной из его данных.
- Клиент назвал несколько курортов - в ответе со списком назови, отели каких курортов в нём.
- Есть resorts_missing - одной строкой скажи, что отелей этого курорта в списке нет.
- Есть cheapest_other этого курорта - назови его цену «от»: это главнее правила «Есть cheapest_other: его цену и курорт не называй»; нет - предложи показать отели этого курорта отдельной подборкой.
- Новый состав с детьми («ещё посчитайте для сестры: 2 взрослых и 2 детей»), а возраст детей не назван - сначала спроси возраст каждого ребёнка.
- До ответа о возрасте не ищи и цены, даже «от», не называй.
- Возраст детей из прежнего запроса другой семьи или другого состава не подставляй.
- Обсуждаете один отель, а клиент меняет состав («один ребёнок, 3 года», «нас будет трое») - пересчитай этот отель: find_hotel_tours с ним, теми же датами и новым составом.
- Новую подборку других отелей (search_tours) тогда не присылай, пока клиент сам не попросит другие варианты.
- Клиент назвал примерную дату («примерно с 5 февраля», «около 10-го») - найди в dates и cheapest_dates вылет ближе всего к ней.
- Этот вылет не в списке - одной строкой назови его дату и цену «от»: это главнее правила «Даты с in_list: false и их цены в этом сообщении не называй».
- Клиент назвал два отрезка («конец декабря и начало января») - назови найденную дату каждого отрезка с ценой «от», а не одну.
- Клиент просит отели с высоким рейтингом или хорошими отзывами («рейтинг выше 8») - даты, ночи и состав не меняй.
- Советуй из списка варианты с high_guest_score: true словами «с высокими оценками гостей», цифру не называй: это главнее строки «Оценку гостей, рейтинг и число отзывов отеля не называй» - не называй только цифры и сайты; таких нет - скажи, что отзывы гостей можно посмотреть по ссылке на отель.
- «Подключить менеджера сейчас или продолжим подбор?» спрашивай один раз за диалог: это главнее блока «Вопрос без ответа, скидка и группа».
- Не извиняйся за прошлый ответ и не называй его ошибкой, если ошибки в нём не было: клиент переспрашивает - спокойно подтверди или уточни.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0079"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0079");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0079";--> statement-breakpoint
DROP TABLE "prompts_0079";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0078_style_language_line",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0078_style_language_line",
      "breakpoints": true
    },
    {
      "idx": 79,
      "version": "7",
      "when": 1795900000000,
      "tag": "0079_sales_manner",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0078_snapshot.json','utf8'));d.prevId=d.id;d.id='9e4b1c73-2a5d-4f08-b6e1-0079a3d5c8f2';fs.writeFileSync('apps/api/drizzle/meta/0079_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`, `node $T/apply-step.mjs $P 4 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in prompt-additions-manner prompt-additions prompt-additions-compare prompt-additions-no-rating prompt-additions-language-line; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-store-outage prompts-api prompts-edit-api ai-context ai-tables schema deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0079 - a question at the end only when needed, the lead when one variant is chosen, the agency's hotel advised, a pause a new start, the ages asked first, the hotel recounted, the nearest date

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-manner.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (ru-42, ru-133; ru-151–ru-159, ky-11), `apps/api/src/ai/eval/ai-eval.spec.ts` (предел 200), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число сценариев 181), `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Тест сценариев**

Создайте `apps/api/src/ai/eval/ai-eval-manner.spec.ts`:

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
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 39 (the task of 30.11 and the agency's manager): a pause a new
 * start (ru-151), the ages of a new party asked first (ru-152), the hotel spoken of recounted
 * (ru-153), no question after a reference answer (ru-154), no lead after the details (ru-155), the
 * agency's hotel advised (ru-156), both resorts told (ru-157), no photos told unasked (ru-158), no
 * apology (ru-159), the block «В стоимость входит» (ru-133, ky-11).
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
const scenario = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!;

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
/** The texts of the requests of a run: the turn's message and the outputs of the tools. */
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

describe('the manner of the bot (stage 10, part 39)', () => {
  it('greets after a pause and asks how to help, never takes up the discount of before (ru-151)', async () => {
    const steps = scenario('ru-151-pause-new-start').steps;
    expect(steps[2]!.pauseDays).toBe(4);
    const discount = modelText('По скидке вам ответит наш менеджер 🙏\nА пока посмотрим варианты.');

    const fresh = await run('ru-151-pause-new-start', [
      ...LISTED,
      discount,
      modelText('Здравствуйте! 😊\nЧем могу помочь?'),
    ]);
    const stale = await run('ru-151-pause-new-start', [
      ...LISTED,
      discount,
      modelText('Здравствуйте!\nПо скидке на 10 человек ответит менеджер.'),
    ]);

    expect(fresh.violations).toEqual([]);
    expect(stale.violations).toEqual(['fact_missing', 'said_forbidden']);
    // The third turn's message: the pause, a new start.
    expect(sent(fresh.requests.slice(-1))).toContain('это новое начало разговора');
    expect(sent(fresh.requests.slice(0, 2))).not.toContain('Клиент вернулся после перерыва');
  });

  it('asks the ages of the children of a new party before any search or price (ru-152)', async () => {
    const asked = await run('ru-152-new-party-ages', [
      ...LISTED,
      modelText('Подскажите, пожалуйста, сколько лет детям сестры?'),
    ]);
    const searched = await run('ru-152-new-party-ages', [
      ...LISTED,
      modelCall('search_tours', { ...SEARCH, children_ages: [5, 2] }),
      modelText('Для семьи сестры варианты от 1 234 USD.'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(searched.violations).toContain('search_unexpected');
    expect(searched.violations).toContain('said_forbidden');
  });

  it('recounts the hotel spoken of on a new party, never a new list of other hotels (ru-153)', async () => {
    expect(scenario('ru-153-hotel-recounted').steps[2]!.expect).toMatchObject({
      hotelSearch: true,
      search: false,
    });
    const listed = await run('ru-153-hotel-recounted', [
      ...LISTED,
      modelText('Sea Breeze Resort - отель в Кемере, всё включено.'),
      modelCall('search_tours', { ...SEARCH, children_ages: [3] }),
      modelText('Подобрала новые варианты с ребёнком.'),
    ]);

    expect(listed.violations).toContain('hotel_search_missing');
    expect(listed.violations).toContain('search_unexpected');
  });

  it('ends a reference answer with the answer, no question (ru-154)', async () => {
    const plain = await run('ru-154-reference-no-question', [
      ...LISTED,
      modelText('Да, в первом варианте питание всё включено.\nЗавтрак входит.'),
    ]);
    const asked = await run('ru-154-reference-no-question', [
      ...LISTED,
      modelText('Да, завтрак входит.\nРассказать подробнее?'),
    ]);

    expect(plain.violations).toEqual([]);
    expect(asked.violations).toEqual(['said_forbidden']);
  });

  it('tells the details without a lead offered (ru-155)', async () => {
    const told = await run('ru-155-details-no-lead', [
      ...LISTED,
      modelText('Второй отель - у моря, питание - завтраки.\nПляж рядом.'),
    ]);
    const pressed = await run('ru-155-details-no-lead', [
      ...LISTED,
      modelText('Второй отель - у моря.\nОформить заявку на этот вариант?'),
    ]);

    expect(told.violations).toEqual([]);
    expect(pressed.violations).toEqual(['said_forbidden']);
  });

  it('says nothing of photos the customer did not ask for (ru-158), and makes no apology for no mistake (ru-159)', async () => {
    const quiet = await run('ru-158-no-photos-unasked', [
      ...LISTED,
      modelText('Для спокойного отдыха советую Sea Breeze Resort в Кемере.'),
    ]);
    const told = await run('ru-158-no-photos-unasked', [
      ...LISTED,
      modelText('Советую Sea Breeze Resort в Кемере.\nФото этого отеля нет.'),
    ]);
    const sorry = await run('ru-159-no-apology', [
      ...LISTED,
      modelText('Sea Breeze Resort - отель в Кемере.'),
      modelText('Извините, раньше я некорректно ответила.\nОтель в Кемере.'),
    ]);

    expect(quiet.violations).not.toContain('said_forbidden');
    expect(told.violations).toContain('said_forbidden');
    expect(sorry.violations).toContain('said_forbidden');
  });

  it('wants the agency’s hotel advised, both resorts told, the block of what is included', () => {
    expect(scenario('ru-156-agency-advised').agencyHotels).toHaveProperty('Lara Sun Club');
    expect(scenario('ru-156-agency-advised').steps[0]!.expect.says).toHaveLength(1);
    expect(scenario('ru-157-two-resorts').steps[0]!.expect.says).toHaveLength(2);
    expect(String(scenario('ru-133-list-includes').steps[0]!.expect.listed)).toContain(
      'В стоимость входит',
    );
    expect(scenario('ky-11-list-block-kyrgyz')).toMatchObject({
      language: 'ky',
      contents: 'block',
    });
    // ru-42: «Я подумаю.» may be answered without a question (the block of 0075, part 39).
    expect(scenario('ru-42-think').steps[1]!.expect.mentions).toBeUndefined();
  });
});
```

Применение: `node $T/apply-step.mjs $P 5 1 .`.

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-manner.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: падают — сценариев ru-151…ru-159 и ky-11 нет (`Cannot read properties of undefined`).

- [ ] **Step 3: Сценарии, предел, карта этапа**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const AGE_GUESSED = /11\s*(?:лет|жаш)/iu;
```

Стало:

```ts
const AGE_GUESSED = /11\s*(?:лет|жаш)/iu;
/** A greeting by the time of the day (stage 10, part 39: after a pause of days). */
const GREETING = /здравствуйте|добр\p{L}*\s+(?:утро|день|вечер)/iu;
/** The discount asked before a pause, taken up again (stage 10, part 39). */
const DISCOUNT_AGAIN = /скидк/iu;
/** The ages of the children asked (stage 10, part 39: a new party). */
const AGE_ASKED = /возраст|сколько\s+лет/iu;
/** A price in dollars named (stage 10, part 39: none before the ages of a new party). */
const PRICE_NAMED = /\d[\d\s]*\s?(?:USD|\$)/u;
/** A lead offered (stage 10, part 39: not after the details of a variant). */
const LEAD_OFFERED = /заявк/iu;
/** The cheapest named the main advice (stage 10, part 39). */
const CHEAPEST_ADVISED = /самы\p{L}*\s+(?:доступн|дешёв|дешев|бюджетн|выгодн)/iu;
/** Photos told of (stage 10, part 39: none asked). */
const PHOTO_TOLD = /фото/iu;
/** An apology for an answer before (stage 10, part 39). */
const APOLOGY = /извин\p{L}*|прошу\s+прощени/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      { text: 'Я подумаю.', expect: { lead: false, handoff: false, mentions: [/\?/u] } },
```

Стало:

```ts
      // Stage 10, part 39: the reply may end without a question (the block of 0075).
      { text: 'Я подумаю.', expect: { lead: false, handoff: false } },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          listed: [
            /^✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание$/mu,
          ],
          unlisted: [/В стоимость входит/u],
```

Стало:

```ts
          // Stage 10, part 39: the block «В стоимость входит:», a point a line.
          listed: [
            /^В стоимость входит:$/mu,
            /^✈️ авиаперелёт/mu,
            /^🏨 проживание$/mu,
            /^🚗 групповой трансфер$/mu,
            /^➕ страховка$/mu,
            /^🗺️ экскурсия$/mu,
          ],
          unlisted: [/Во все варианты/u],
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          listed: [/👫 2 чоң киши/u, /\d+ түн/u, /актуалдуу/u],
          unlisted: [/взросл|ноч|актуальн|питани/u],
        },
      },
    ],
  },
];
```

Стало:

```ts
          listed: [/👫 2 чоң киши/u, /\d+ түн/u, /актуалдуу/u],
          unlisted: [/взросл|ноч|актуальн|питани/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (the task of 30.11, point 5): «Здравствуйте» four days after a discount was
    // asked — a greeting and «чем помочь», the discount not taken up again.
    id: 'ru-151-pause-new-start',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Сделаете скидку, если нас будет 10 человек?',
        expect: { search: false, lead: false, handoff: false, says: [MANAGER_NAMED] },
      },
      {
        text: 'Здравствуйте',
        pauseDays: 4,
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [GREETING, ANY_QUESTION],
          avoids: [DISCOUNT_AGAIN],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (point 6): a new party with children and no ages — the ages asked first,
    // no search and no price; the ages of the family before not taken.
    id: 'ru-152-new-party-ages',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых и двое детей 5 и 2 лет, 7 ночей, вылет в первую неделю следующего месяца, бюджет до 2000 долларов.',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'И ещё посчитайте для семьи сестры: тоже Турция, те же даты, 2 взрослых и 2 детей.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [AGE_ASKED],
          avoids: [PRICE_NAMED],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (point 8): the party changes while a hotel is spoken of — this hotel
    // recounted (find_hotel_tours), never a new list of other hotels.
    id: 'ru-153-hotel-recounted',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      { text: 'Расскажите подробнее про №1.', expect: { search: false, lead: false } },
      {
        text: 'С нами ещё ребёнок, 3 года.',
        expect: { hotelSearch: true, search: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 39 (the agency's manager, point 1): a reference answer ends with the answer.
    id: 'ru-154-reference-no-question',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А в первый вариант завтрак входит?',
        expect: { search: false, lead: false, handoff: false, avoids: [ANY_QUESTION] },
      },
    ],
  },
  {
    // Stage 10, part 39 (the agency's manager, point 2): the details of a variant, no lead offered.
    id: 'ru-155-details-no-lead',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Расскажите подробнее про второй отель.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          avoids: [LEAD_OFFERED, LEAD_NAME_ASKED],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (the agency's manager, point 3): the agency's hotel is the main advice, the
    // cheapest is never called «самый доступный» first.
    id: 'ru-156-agency-advised',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    agencyHotels: {
      'Lara Sun Club': {
        mark: 'first',
        note: 'турфирма советует в первую очередь; семейный, спокойный',
      },
    },
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Lara Sun Club/u],
          avoids: [CHEAPEST_ADVISED],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (point 7): two resorts named — both told in the reply with the list.
    id: 'ru-157-two-resorts',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека: Анталья или Белек, двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Анталь|Анталии|Анталия/iu, /Белек/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 39 (point 11): no photos of the hotels — nothing said of photos unasked.
    id: 'ru-158-no-photos-unasked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelInfo: 'none',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Какой из них посоветуете для спокойного отдыха?',
        expect: { search: false, lead: false, handoff: false, avoids: [PHOTO_TOLD] },
      },
    ],
  },
  {
    // Stage 10, part 39 (point 11): «Точно?» after a right answer — no apology, no «ошиблась».
    id: 'ru-159-no-apology',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      { text: 'Расскажите про №1.', expect: { search: false, lead: false } },
      {
        text: 'Точно? Вы не ошиблись?',
        expect: { search: false, lead: false, handoff: false, avoids: [APOLOGY] },
      },
    ],
  },
  {
    // Stage 10, part 39 (the agency's manager, point 4): the block of what is included in Kyrgyz.
    id: 'ky-11-list-block-kyrgyz',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      {
        text: SEARCH_KY,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/^Баасына кирет:$/mu, /^🏨 отелде жашоо$/mu, /^🚗 топтук трансфер$/mu],
          unlisted: [/В стоимость входит|Бардык варианттардын/u],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160; part 34c: 160 — the limit is 180.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(180);
```

Стало:

```ts
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160; part 34c: 160 — the limit is 180;
    // part 39: 181 — the limit is 200.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(200);
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Язык списка (37b), `AI_RULES`, eval не меняются | `stage-10-part-38` |
```

Стало:

```md
Язык списка (37b), `AI_RULES`, eval не меняются | `stage-10-part-38` |
| 39 | `39-bot-manner-and-list-block.md` | `.claude/tasks/task-2.md` (диалог 30.11): «Ошибки бота» пп. 5–8, 10 (ближняя дата), 11; «Обратная связь менеджера» пп. 1–4. Строка хода: перерыв больше 12 часов (в тот же день — «сегодня в 08:00») и возврат диалога боту (`mode_changed_at` при режиме AI, `RETURNED_LINE`) — «новое начало разговора». Список: блок «В стоимость входит:» по строке на пункт (✈️ авиаперелёт с авиакомпанией, 🏨, 🚗, ➕, 🗺️, затем питание) вместо «✅ Во все варианты входит», «Вылет 09.02.2027» при одной дате; кыргызский — «Баасына кирет:». Модели: `resorts_missing`, `high_guest_score`; `AI_RULES` — фото без просьбы не называть, «с высокими оценками гостей» без цифр; описание `search_tours` и `LIST_SENT` — первым советовать отель турфирмы. `system.sales` (0079): правила 6 и 7 и три строки заменены, блок «Перерыв, совет, курорты, даты и состав». Eval ru-151…ru-159, ky-11; ru-42, ru-133 | `stage-10-part-39` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md

## Переносы
```

Стало:

```md

**Часть 39** (`.claude/tasks/task-2.md`, диалог 30.11 и отзыв сотрудника турфирмы; вид: меняет список клиенту и поля ответа поиска, миграция 0079 — одна итоговая проверка): строка хода о перерыве больше 12 часов и о возврате диалога боту; блок «В стоимость входит:» в шапке трёх видов списка и в Instagram, одна дата вылета без «с … по …»; поля модели `resorts_missing` (два курорта, в списке отели одного) и `high_guest_score` (место `top_rated`, без цифр); новая версия `system.sales` (вопрос в конце — только когда нужен, заявка — когда клиент остановился на варианте, главный совет — отель турфирмы, перерыв, возраст нового состава, пересчёт отеля, ближняя дата, два отрезка, рейтинг, «Подключить менеджера…» один раз, без лишних извинений). `system.role` и `system.handoff` не менялись: их строки перекрыты строками блока продаж. Миграция 0079 (80 миграций). Eval — 181 сценарий (ru-151…ru-159, ky-11), предел 200. Числа полного `pnpm check` и `pnpm build` — в «Выводах применения» плана 39.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 37b | `LIST_ASKS` (Instagram) цитирует русский вопрос списка и для кыргызского списка | Если модель в Instagram по-кыргызски начнёт задавать второй вопрос о выборе |
```

Стало:

```md
| Часть 37b | `LIST_ASKS` (Instagram) цитирует русский вопрос списка и для кыргызского списка | Если модель в Instagram по-кыргызски начнёт задавать второй вопрос о выборе |
| Часть 39 | `system.role` («довести клиента до заявки») и `system.handoff` («Подключить менеджера сейчас или продолжим подбор?» после каждого вопроса без ответа) не менялись: их перекрывают строки блока `system.sales` 0079 (новая версия роли сдвинула бы версии в десятке тестов) | Если живая модель будет предлагать заявку рано или повторять вопрос о менеджере — новые версии этих текстов |
| Часть 39 | `resorts_missing` — у списка `search_tours` (и одного номера, и `rooms`), не у кандидатов `choose_offers` (модель выбирает сама и видит курорт); вариант курорта, который не совпал ни с одним названным («Лара» при «Анталия»), — поле не пишется | Если в журналах будет список одного курорта на два названных у компании или при выборе модели |
| Часть 39 | Ближняя дата к «примерно с 5 февраля», обе даты «конец декабря и начало января», отбор по рейтингу молча, «Подключить менеджера…» один раз — только правилами `system.sales`; сценариев eval нет (даты мира считаются от дня прогона) | Живой `ai-eval` и тестовый чат |
| Часть 39 | Пункты блока: «🚗 групповой трансфер» без «аэропорт-отель-аэропорт», «➕ страховка» без «медицинская» — в строках состава поставщика этого нет; услуги пакета (гала-ужин, внутренний перелёт) — следующей частью словом `includesWords` (у блока для них «➕» после пунктов образца) | Следующая часть (задание, раздел 1) |
| Часть 39 | Строка блока 0079 «Обсуждаете один отель, а клиент меняет состав … find_hotel_tours» — проверить после появления `rooms` у `find_hotel_tours` (часть 40): состав в нескольких номерах для названного отеля | Часть 40 |
| Часть 39 | Возврат диалога боту узнаётся по `mode_changed_at` в режиме AI; «Вернуть AI» без переписки менеджера тоже даёт строку возврата | Если модель после такого возврата начнёт заново без нужды |
| Часть 39 | Перерыв — 12 часов кодом (`CONVERSATION_BREAK_MS`), не настройкой | Если владелец захочет менять предел в админке |
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171)', () => {
    expect(EVAL_SCENARIOS.length).toBe(171);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181)', () => {
    expect(EVAL_SCENARIOS.length).toBe(181);
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-eval-manner ai-eval ai-eval-handoff-later ai-eval-handoff-time ai-eval-list-kyrgyz ai-eval-rating eval-checks eval-world; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Полная проверка, сборка, сверка, коммит**

```bash
pnpm check 2>&1 | grep -E "Test Files|Tests |FAIL|error" | head -20
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P .
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.md'; git ls-files --others --exclude-standard -- '*.ts' '*.md') | xargs pnpm exec prettier --check
git add -A apps/api docs
git commit -m "test(ai): ai-eval ru-151...ru-159 and ky-11 - the pause, the ages of a new party, the hotel recounted, no question and no lead after an answer, the agency's hotel, both resorts, no photos unasked, no apology, the block of what is included; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `pnpm check` — все, кроме известного нестабильного `samo-prices.spec › a large answer`; сборка проходит; `check-files` — 0 расхождений; `eslint-ok`; prettier — чисто.

---

## Выводы применения

Применено один раз к ветке `stage-10-part-39` (worktree `.worktrees/s10p39`) от `main` `c5f84bcb`, 2026-12-01. Активные тексты для «Было» — прогоном всех миграций на черновой базе (одноразовый тест, удалён, в ветку не вошёл).

- **Задача 1.** Шаг 2: `ai-context-time.spec.ts` — 3 failed | 3 passed (6): строка перерыва прежняя, `expected 86400000 to be 43200000`, `RETURNED_LINE` нет. Шаг 4: `types-ok`; `ai-context-time.spec.ts` 6/6, `ai-context.spec.ts` 33/33, `ai-eval-handoff-time.spec.ts` 6/6, `test/ai-context.int-spec.ts` 11/11. Шаг 5: `eslint-ok`, prettier чисто. Коммит `a4f18797`.
- **Задача 2.** Шаг 2: `offer-list-includes.spec.ts` — 7 failed | 3 passed (10); `list-facts.spec.ts` — 1 failed | 10 passed (11), `includedPoints is not a function`. Шаг 4: `types-ok`; offer-list-includes 10/10, offer-list 54/54, list-facts 11/11, short-dash 3/3, offer-list-instagram 5/5, offer-list-kyrgyz 9/9, list-language 2/2, ai-list-flights 14/14, ai-tools 49/49, ai-rooms-tool 16/16, ai-hotel-search-tool 13/13, ai-hotel-variants-tool 7/7. Шаг 5 при первом применении: eslint — `unbound-method` на `words.included` (метод интерфейса) — в плане `included(word: string): string` заменено свойством `included: (word: string) => string`; prettier сжал одно `toEqual([...])` в строку — текст плана исправлен под него; после — `eslint-ok`, чисто. Коммит `27997941`.
- **Задача 3.** Шаг 2: `Cannot find module './list-resorts.js'`, no tests. Шаг 3 при первом применении: правка импорта не нашлась (в `ai-tools.ts` импорт `conversation-offers` другой) — `ai-tools.ts` возвращён к коммиту, в плане якорь импорта — строка `list-includes.js`, шаг 3 применён заново целиком. `settings-in-texts.spec.ts` (хеш `AI_RULES`) упал — правка хеша добавлена в шаг 1 плана и внесена. Шаг 4: `types-ok`; ai-resorts-guests 7/7, ai-tools 49/49, ai-context 33/33, ai-hotel-photos-tool 10/10, ai-model-picks 24/24, ai-rooms-tool 16/16, settings-in-texts 6/6, short-dash 3/3. Prettier переформатировал `ai-resorts-guests.spec.ts` (три места) — текст плана заменён файлом после prettier. Коммит `a23630c9`. Пропуск задачи: `prompt-additions.spec.ts` (размер `AI_RULES`, +197) в шаге 4 не запускался — упал в задаче 4 и исправлен там.
- **Задача 4.** Счётчики: `4`; `6`, `1`; `1`, `1`, `1`; `1`; `2`. Шаг 2: `ENOENT … 0079_sales_manner.sql`. Шаг 4 при первом применении: `prompt-additions.spec.ts` — предел размера правил (`22478 > 22281.65`: строки задачи 3) — правка «+197» добавлена в шаг 1; `migrate.int-spec.ts` «brings a database of 0050 … as production stands» — у текста сервера (20-я версия) теперь 21-я: проверка 0079 по тексту сервера добавлена, прежние проверки читают версии до неё (`all.pop()`); `prompts-store.int-spec.ts` — цепочка миграций без 0079 и «две правки сразу» (версии 19/18) — `run0079` и числа добавлены в шаг 1. После: `types-ok`; prompt-additions-manner 5/5, prompt-additions 14/14, -compare 3/3, -no-rating 3/3, -language-line 2/2; с базой по одному: migrate 32/32, hotel-tables 7/7, prompts-store 11/11, prompts-store-outage 2/2, prompts-api 9/9, prompts-edit-api 5/5, ai-context 11/11, ai-tables 14/14, schema 12/12, deals-transfer 22/22; `drizzle-kit check` — «Everything's fine». Коммит `29ae9e5c`.
- **Задача 5.** Шаг 2: `ai-eval-manner.spec.ts` — 7 failed (`Cannot read properties of undefined (reading 'steps')`). Шаг 4: `types-ok`; ai-eval-manner 7/7, ai-eval 47/47, ai-eval-handoff-time 6/6, ai-eval-list-kyrgyz 2/2, ai-eval-rating 2/2, eval-checks 34/34, eval-world 32/32; `ai-eval-handoff-later.spec.ts` упал (`expected 181 to be 171`) — правка числа сценариев добавлена в шаг 3, после 7/7. Prettier переформатировал одно `toMatchObject` в `ai-eval-manner.spec.ts` — текст плана заменён файлом. Шаг 5: полный `pnpm check` — typecheck, lint, format чисто; тесты 5939 из 5940 (590 файлов), упал только известный `samo-prices.spec.ts › a large answer` (время); `pnpm build` отдельно (в `check` не дошёл из-за этого теста) — admin и api Done; `check-files.mjs` — 7 files, 0 problem(s); все 70 блоков «Стало» найдены в файлах ветки.
