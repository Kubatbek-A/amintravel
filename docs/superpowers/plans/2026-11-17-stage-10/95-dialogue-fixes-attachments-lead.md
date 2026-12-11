# Этап 10, часть 95 — вложения без жалоб, выбор варианта ведёт к заявке, пустой поиск не сдаётся, календарь вылетов, один вопрос, ответ о компании с шагом к подбору

> Порядок — `docs/superpowers/PROCESS.md`. Вид части решает координатор; автор предлагает «часть с итоговой проверкой»: меняются заявки (выбор варианта ведёт к `create_lead`), список, который получает клиент (из запасного города по календарю), и есть миграция текстов промптов (0126).

**Откуда код.** Текст написан сразу с полным кодом по `main` `8866498e` (последняя часть в `main` — 94); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `8866498e`), задача за задачей, коммит на задачу.

## Источник (владелец, 2026-12-11)

Владелец прислал три живые переписки Instagram и снимок, координатор разобрал их, владелец решил: «делай все задачи сразу вместе все».

- **Переписка 1** (отклик на рекламу, ночь). Бот: «Какое объявление вас заинтересовало? Можете прислать скриншот или название тура?»; клиент: «Раннее бронирование в Турцию»; бот искал конец мая — начало июня 2027: «туров не нашлось. Посмотреть другие даты в мае или июне?», клиент «Да»; бот: «Проверила май и июнь… туров из Бишкека не нашлось. Турция также продаётся с вылетом из Алматы. Посмотреть вылеты из Алматы или другие месяцы?»; клиент: «Середина июня»; бот: «На 10–20 июня… из Бишкека не нашлось. Передаю ваш запрос менеджеру… Оставьте номер телефона». По Kompas из Бишкека в Турцию вылетов нет вовсе (календарь пуст), из Алматы — есть.
- **Переписки 2 и 3.** Клиент: «Расскажите подробнее о вашей компании.» (кнопка рекламы); бот — приветствие и сведения о компании (адрес, часы), без вопроса в конце; диалог остановился.
- **Снимок 4.** Клиент выбрал «2» (№2 Titanic Deluxe Lara); бот: «Хороший выбор… Могу отправить подборку в WhatsApp. Напишете номер телефона?»; клиент написал `0700621009` (Instagram сам приложил к нему карточку «Phone number» — вложение); бот: «Передаю вашу просьбу менеджеру для отправки подборки в WhatsApp. Менеджер свяжется с вами в течение 15 минут. Вложение мне не видно, поэтому напишите, пожалуйста, что в нём - менеджер ответит на всё сразу.»

**Шесть пунктов.**
1. Вложения и первое сообщение (слова владельца: «когда запускают рекламные кампании то первое сообщение от клиентов могут быть разными и с вложениями. не надо спрашивать что там находится или скрины. надо спросить как обычно чем можем помочь и также далее узнавать данные и идти дальше как обычно. и это относится как инсте так и вотсапу. вообще к любым вложениям относится…»): о непрочитанном вложении бот не говорит вообще; на первое сообщение любого вида — приветствие и «чем помочь», дальше обычный сбор данных; номер с карточкой Instagram принимается.
2. Клиент выбрал вариант и дал номер — заявка на этот вариант («это тоже исправить»), не «отправлю подборку в WhatsApp».
3. Бот не сдаётся после пустого поиска и не передаёт менеджеру раньше времени: сам называет, что есть, а не спрашивает «посмотреть другие даты?».
4. Бот заранее знает по ночному календарю, что из города клиента на направление вылетов нет, а из запасного есть.
5. Ответ заканчивается не более чем одним вопросом (кроме первого сбора данных).
6. Ответ «о компании» и другие ответы на общий вопрос заканчиваются шагом к подбору.

**Владелец исключил:** значок «▫️» в списках Instagram, часы работы с днями недели, определение рекламного объявления из вебхука. Уведомления менеджерам вне админки не трогаются.

## Что выяснено (код `main` `8866498e`)

- **Откуда «вложение мне не видно».** Промпты каналов (`system.channel.instagram` и `system.channel.whatsapp`, активные версии 5): «Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.» `AI_RULES`: у голосового без расшифровки — «одной строкой скажи, что его не удалось прочитать, и следующей строкой попроси коротко написать текстом»; у фото без описания — «спроси клиента, что он хотел показать, или попроси написать текстом». История (`historyText`): сообщение с файлом, который система не читает (`video`, `document`, `other`), — метка `[видео]`/`[файл]`/`[вложение]` **перед текстом**: номер с карточкой Instagram модель видела как `[вложение] 0700621009`.
- **Как номер с карточкой доходит до модели.** `ZernioGateway.interpret`: тип сообщения — по первому вложению (`messageTypeOf`: всё, кроме `audio`, `image`/`sticker`, `video`, `file`, — `other`); текст сохраняется рядом (`text: text.trim() === '' && type !== 'text' ? null : text`). Значит, номер в тексте доходит до модели (в снимке 4 бот и передал его менеджеру). Что Zernio кладёт в `attachments` для карточки «Phone number», ни в коде (`ZernioStoredAttachment`: `type`, `mimeType`, `url`), ни в `docs/discovery` (05, 07, 10: типы `image`, `video`, `file`, `sticker`, `audio`, `share`, `unsupported_type`, `ig_post`, `story_mention`) не описано; приёмник (`ZernioIntake`) других полей не хранит. Случай «карточка без текста, номер в полях вложения» — в «Переносы»; обработан случай «номер в тексте». То же у WhatsApp: карточка контакта без текста — `other` без данных (`waha-events.ts`, `typeOf`).
- **«Какое объявление вас заинтересовало? Можете прислать скриншот?»** Ни одно правило этого не велит: модель так отвечала на первое сообщение без текста (пересланный пост рекламы — `other`) по строке канала «попроси коротко написать текстом». Правила о первом сообщении любого вида нет.
- **Подборка в WhatsApp.** `system.channel.instagram` (0065, 0109): «Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.» и «Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other)…». `create_lead` (`PHONE_FIRST`): «…менеджер свяжется и подтвердит цену». `system.sales`, правило 7: «Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант» — выбор «2» в ответ на «какой ближе?» модель за «берёт» не считала. Страховочная проверка части 93 (`reply-checks.ts`) засчитывает и `handoff_to_human`, и вопрос о телефоне — подборку в WhatsApp не ловит.
- **Пустой поиск.** `AI_RULES` («Туры ищи…»): «Поиск не удался или ничего не нашёл — так и скажи…, назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть.» — отсюда «Посмотреть другие даты?»; `system.handoff`: «Третий: ты дважды подряд не смог помочь клиенту» — два пустых поиска модель сочла «не смог помочь» и передала менеджеру. `nearest_dates` (`emptyLook`) — только неделя до и месяц после дат клиента; дальше код ничего не знает, хотя ночной календарь (`destination_calendar.dates`) знает все дни вылетов.
- **Календарь.** `DestinationCalendar` читает каждую ночь направления из Бишкека и Алматы поставщиков с возможностью `calendar` (`checked_at`, `dates`); `forWindow` — для `suggest_destinations`. В поиске (`search_tours`) календарь не используется: Бишкек → Турция «продаётся» по каталогу (`supplier_routes`), поиск из Бишкека пуст, затем (часть 94) — поиск из Алматы. Маршрут поставщика без календаря строки не получает.
- **Длина `system.sales` на сервере.** После 0125 — около 19 950 знаков (часть 93: 18 920 после 0124, плюс блок 1 025 и пустая строка); дописывать в него нельзя (предел 20 000). Правка правила 6 — +10 знаков.
- **Вопрос о компании.** `system.sales`, правило 6: «Ответил на справочный вопрос клиента - закончи ответом, без «Рассказать подробнее?» и «Продолжим подбор?».» — вопрос «о компании» модель считала справочным и заканчивала без вопроса. `system.handoff`: «На вопросы, как оплатить…, где офис и когда он работает, отвечай по правилам агентства…».
- **Один вопрос.** `system.style`: «Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз.»; правила «не больше одного вопроса в конце» нет (есть только у ответа со списком — `AI_RULES`: «закончи одним вопросом»).

## Решения автора

1. **Метка вложения рядом с текстом — убрана кодом.** Файл, который система не читает (`video`, `document`, `other`), рядом с текстом в истории не показывается: модель видит только текст («0700621009»). Без текста — прежняя метка (`[видео]`, `[файл]`, `[вложение]`): сообщение без неё пропало бы из истории, и ход остался бы без вопроса клиента. Метку «[вложение — не упоминай]» не ввожу: указание в данных клиента хуже правила, а метка без текста и так нейтральна. Фото и голосовые не трогаются (система их читает).
2. **Строка хода `UNREAD_LINE`** — когда в сообщениях хода есть непрочитанный файл без текста (видео, файл, карточка, пост) или голосовое без расшифровки, фото без описания: «о нём не пиши… ответь на текст клиента, а без текста продолжай диалог следующим нужным вопросом». Само правило — в `AI_RULES` (сильнее промптов), вместе с первым сообщением любого вида (реклама, пересланный пост, сторис): не спрашивать про объявление и скриншот, поздороваться, спросить, чем помочь, собирать данные. Строки о голосовом и фото без расшифровки/описания ссылаются на это правило.
3. **Промпты каналов** (миграция 0126): строка о видео и файлах — «о них не пиши, пересказать их или прислать скриншот не проси - отвечай на текст клиента и продолжай подбор».
4. **Выбор → заявка.** `AI_RULES` (правило согласия части 93): выбор в ответ на «какой ближе» («2», «второй», название отеля) — то же, что согласие: подтвердить одной строкой и вести к заявке на этот вариант (имя; телефон — по правилам канала, «менеджер свяжется, проверит наличие и цену и оформит бронь»), подборку в WhatsApp вместо заявки не предлагать. `system.channel.instagram` (0126): строка «предложи прислать подборку в WhatsApp» заменена строкой о выборе; «номер для подборки» — только когда клиент **сам** просит подборку в WhatsApp (сценарий `ig-07` остаётся); образец — «подтвердит бронь». `create_lead` (`PHONE_FIRST`) — «подтвердит бронь». Страховочную проверку согласия на голое «2» не расширяю: «2» после списка бывает и ответом на «на сколько ночей?» — ложная переписка ответа хуже (держится на модели и ai-eval).
5. **Пустой поиск.** `AI_RULES`: ничего не нашёл — одной строкой сказать, что проверено, и **сам назвать** `nearest_dates`, `other_departure_found`, `later_departures` (разрешения не спрашивать); ничего этого — одним вопросом предложить другие даты, ночи, направление или передать менеджеру; раньше из-за пустого поиска не передавать — это не «не смог помочь». Новое поле **`later_departures`** (код): пусто на даты, рядом (`nearest_dates`, `other_lengths`) и в запасном городе — ближайшие дни вылета после дат клиента из ночного календаря (сначала город клиента, затем запасной; не больше трёх; без цены). Без запросов к поставщикам.
6. **Календарь (п. 4).** `DestinationCalendar.routesFrom(cities)` — маршруты включённых поставщиков из этих городов (активные `supplier_routes`) со строкой календаря, если она есть. Чистые функции: `awayDirections` — страны, куда из города клиента вылетов нет: у города есть маршрут, **у каждого** маршрута есть строка свежее `CALENDAR_FRESH_MS` (3 суток) и ни в одной нет дня с сегодняшнего, **и у города есть хоть один маршрут с днём впереди** (пустая ночная выгрузка по всем направлениям города — не «вылетов нет»); первый город `search.fallbackDepartures` со свежей строкой с таким днём. Маршрут без строки (поставщик без календаря, направление не прочитано) или старая строка — страна не называется, поиск как раньше. `laterDates` — дни после даты для `later_departures`.
7. **`search_tours`** при `awayDirections` для страны поиска: поиск сразу из запасного города (как ищет модель — звёзды, перелёт, бюджет), без пустого поиска из города клиента; список — как у части 94 (`departure_used`, `departure_changed`, `departure_note`), причина новая `none_from`: «Из Бишкека в это направление вылетов сейчас нет.» Не так: `departure_only` (часть 94), «тихий» и «широкий» поиски части 93/94 (`quietEmpty`, `stayHome`), город клиента сам в настройке; из запасного списка нет — поиск как раньше. Запросов к поставщикам не больше: поиск из запасного вместо поиска из города клиента.
8. **Даты ещё не названы.** Строка хода (`awayLine`, `AiContextBuilder` читает календарь — один запрос к базе на ход): «По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления, а из другого города есть: Турция - из Алматы… Клиент просит такое направление - одной строкой скажи, откуда туда вылеты, и спрашивай недостающее для подбора; search_tours сам ищет оттуда (клиент сказал, что летит только из своего города, - другой город не называй).» Города — из настроек (`search.defaultDeparture`, `search.fallbackDepartures`), не из правил (в правилах названий городов нет).
9. **Один вопрос** — `system.style` (0126): строка о вопросах пунктами уточнена («так спрашивай недостающие для подбора данные одним сообщением»), плюс «В остальном ответ заканчивай не больше чем одним вопросом: не «Посмотреть другие даты или вылеты из другого города?».» и «Есть два пути - сделай или покажи вероятный, а другой назови утверждением.» Правило о сборе данных («недостающее спроси одним сообщением») не меняется.
10. **О компании** — `system.handoff` (0126): к строке «На вопросы… где офис и когда он работает…» добавлено: «спросили о компании, офисе или как вы работаете, а подбор ещё не начат, - после ответа задай один вопрос к подбору: «Куда и когда планируете поездку?»; клиент уже подбирает тур, оформляет заявку или прощается - вопрос не добавляй». Противоречие с правилом 6 `system.sales` снято: «справочный вопрос **об отеле или туре**» (+10 знаков).
11. **Миграция 0126** — одна, только добавляющая (новые версии пяти промптов): замены строк в активных текстах; строка, которую администратор изменил, не найдётся и останется; текст не изменился — новой версии нет; длиннее 20 000 — не меняется. Новый текст ни одной замены не содержит старого — повторный прогон ничего не удваивает.
12. **ai-eval.** Новая проверка всех диалогов `attachment_told` (ответ говорит о вложении: «вложение», «скриншот», «не вижу/не видно … видео/файл», «не удалось прочитать», «какое объявление»). Мир: шаг с типом `video`/`other`, календарь (`emptyFrom.calendar`) и строка хода о календаре. Шесть новых сценариев (236 при пределе 240), `ru-17` ждёт вопроса к подбору.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`; интеграционные затронутых файлов — на временной базе PostgreSQL 16.
2. Миграция 0126 — только данные (`prompts`), схема не меняется. Живых запросов к поставщикам и к модели нет.
3. В текстах правил (`AI_RULES`) названий городов нет (`settings-in-texts.spec.ts`).

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/95-dialogue-fixes-attachments-lead.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Вложение, которое система не читает: без метки рядом с текстом, строка хода

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`
- Create: `apps/api/src/ai/ai-context-attachments.spec.ts`

- [ ] **Step 1: Тест**

#### Файл `apps/api/src/ai/ai-context-attachments.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  assembleContext,
  type ContextSource,
  type HistoryMessage,
  historyText,
  UNREAD_LINE,
} from './ai-context.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * A file the system does not read (stage 10, part 95; the owner, 2026-12-11: «не надо спрашивать
 * что там находится или скрины… вообще к любым вложениям относится»): a number written with the
 * card Instagram adds to it is the number alone; a message of a file alone — its mark and the line
 * of the turn.
 */

/** 12:00 + `minute` in Bishkek on 2026-10-14. */
const at = (minute: number) => new Date(Date.UTC(2026, 9, 14, 6, minute));
const message = (
  id: string,
  author: HistoryMessage['author'],
  type: HistoryMessage['type'],
  text: string | null,
  minute: number,
  more: Partial<HistoryMessage> = {},
): HistoryMessage => ({ id, author, type, text, occurredAt: at(minute), editedAt: null, ...more });

const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
const SOURCE: Omit<ContextSource, 'history'> = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'instagram',
  phoneKnown: false,
  language: null,
  consentAt: null,
  aiReplied: true,
  prompts: PROMPTS,
  offers: [],
  now: at(30),
};
/** The turn's message of a context of `history` (newest first). */
const turnOf = (history: HistoryMessage[]) => {
  const content = assembleContext({ ...SOURCE, history }).input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};

describe('a file the system does not read (stage 10, part 95)', () => {
  it('is the text alone beside a text, its mark alone without one', () => {
    expect(historyText({ type: 'other', text: '0700621009' })).toBe('0700621009');
    expect(historyText({ type: 'video', text: 'Такой отель есть?' })).toBe('Такой отель есть?');
    expect(historyText({ type: 'document', text: ' Вот ' })).toBe('Вот');
    expect(historyText({ type: 'other', text: null })).toBe('[вложение]');
    expect(historyText({ type: 'video', text: '' })).toBe('[видео]');
    expect(historyText({ type: 'document', text: null })).toBe('[файл]');
    // A photo and a voice message keep their marks: the system reads them.
    expect(historyText({ type: 'image', text: 'Хочу сюда' })).toBe('[фото] Хочу сюда');
    expect(historyText({ type: 'audio', text: null })).toBe('[голосовое сообщение]');
  });

  it('tells the turn of a message of it without a text, never of one with a text', () => {
    expect(turnOf([message('m1', 'customer', 'other', null, 1)])).toContain(UNREAD_LINE);
    expect(
      turnOf([
        message('m2', 'customer', 'video', null, 2),
        message('m1', 'ai', 'text', 'Здравствуйте!', 1),
      ]),
    ).toContain(UNREAD_LINE);
    expect(turnOf([message('m1', 'customer', 'other', '0700621009', 1)])).not.toContain(
      UNREAD_LINE,
    );
    expect(turnOf([message('m1', 'customer', 'text', 'Хочу в Турцию', 1)])).not.toContain(
      UNREAD_LINE,
    );
  });

  it('tells it of a voice message without a transcript and a photo without a description, not of those read', () => {
    const state = (extract: 'done' | 'failed', text: string | null) => ({
      file: 'stored' as const,
      extract,
      text,
      error: extract === 'failed' ? 'refused' : null,
    });
    const voice = (extract: 'done' | 'failed', text: string | null) =>
      turnOf([message('m1', 'customer', 'audio', null, 1, { voice: state(extract, text) })]);
    const photo = (extract: 'done' | 'failed', text: string | null) =>
      turnOf([message('m1', 'customer', 'image', null, 1, { photo: state(extract, text) })]);

    expect(voice('failed', null)).toContain(UNREAD_LINE);
    expect(voice('done', 'Хочу в Турцию')).not.toContain(UNREAD_LINE);
    expect(photo('failed', null)).toContain(UNREAD_LINE);
    expect(photo('done', 'Пляж с белым песком')).not.toContain(UNREAD_LINE);
  });

  it('tells nothing of a file of a message the AI answered already', () => {
    expect(
      turnOf([
        message('m3', 'customer', 'text', 'На двоих', 3),
        message('m2', 'ai', 'text', 'Сколько вас?', 2),
        message('m1', 'customer', 'other', null, 1),
      ]),
    ).not.toContain(UNREAD_LINE);
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-context-attachments.spec.ts`
Expected: FAIL (`UNREAD_LINE` нет, метка рядом с текстом).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/** What a message without text stands for in the history (its file is not given to the model). */
const ATTACHMENT_MARKS: Record<Message['type'], string> = {
```

Стало:

```ts
/**
 * The kinds of a message whose file the system never reads (stage 10, part 95): a video, a file,
 * anything else — a card of a contact or of a phone, a post or a story sent on, a location.
 */
const UNREAD_KINDS: ReadonlySet<Message['type']> = new Set(['video', 'document', 'other']);

/** What a message without text stands for in the history (its file is not given to the model). */
const ATTACHMENT_MARKS: Record<Message['type'], string> = {
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  const mark = ATTACHMENT_MARKS[message.type];
  const whole = [mark, text].filter((part) => part !== '').join(' ');
```

Стало:

```ts
  const mark = ATTACHMENT_MARKS[message.type];
  // Stage 10, part 95 (the owner, 2026-12-11: a number written with the card Instagram adds to it
  // was answered «вложение мне не видно»): beside a text a file the system does not read is no
  // part of the message — the text alone; its mark only when there is nothing else.
  const whole =
    UNREAD_KINDS.has(message.type) && text !== ''
      ? text
      : [mark, text].filter((part) => part !== '').join(' ');
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/**
 * Builds what a turn asks the model with (stage 4 plan, sections 3 and 8). The order keeps the
```

Стало:

```ts
/**
 * The line of a message of the turn with a file the system did not read (stage 10, part 95; the
 * owner, 2026-12-11: «не надо спрашивать что там находится или скрины… вообще к любым вложениям
 * относится»): a video, a file, a card, a post sent on, without a text; a voice message without a
 * transcript, a photo without a description. What to do — the rule of the code (AI_RULES).
 */
export const UNREAD_LINE =
  '- В сообщении клиента есть вложение, которое система не прочитала: о нём не пиши и пересказать его не проси (правило о вложениях); ответь на текст клиента, а без текста продолжай диалог следующим нужным вопросом.';

/** A message of the customer with a file the model reads nothing of (UNREAD_LINE). */
function unread(message: HistoryMessage): boolean {
  if (message.author !== 'customer') return false;
  const shown = historyText(message) ?? '';
  if (message.type === 'audio') return !shown.startsWith(VOICE_MARKS.transcript);
  if (message.type === 'image') return !shown.startsWith(PHOTO_MARKS.description);
  return UNREAD_KINDS.has(message.type) && (message.text?.trim() ?? '') === '';
}

/** UNREAD_LINE when a message of the turn (`turn`: the customer's since the latest reply) is such. */
export function unreadLine(turn: readonly HistoryMessage[]): string[] {
  return turn.some(unread) ? [UNREAD_LINE] : [];
}

/**
 * Builds what a turn asks the model with (stage 4 plan, sections 3 and 8). The order keeps the
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    `- Номер телефона клиента ${phoneLine(source)}.`,
    ...(edited.length === 0
```

Стало:

```ts
    `- Номер телефона клиента ${phoneLine(source)}.`,
    // Stage 10, part 95: a file of the turn the system did not read — not talked of.
    ...unreadLine(history.slice(0, answered === -1 ? history.length : answered)),
    ...(edited.length === 0
```

- [ ] **Step 4: Тест проходит, типы**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-context-attachments.spec.ts src/ai/ai-context.spec.ts src/ai/ai-context-voice.spec.ts src/ai/ai-context-photo.spec.ts src/ai/ai-context-expired.spec.ts` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`
Expected: PASS, типы чисто.

- [ ] **Step 5: Коммит** `feat: a file the system does not read — no mark beside a text, the line of the turn (stage 10, part 95)`

### Task 2: Календарь: маршруты городов, направления без вылетов из города клиента, дни после дат

**Files:**
- Modify: `apps/api/src/destinations/destination-calendar.ts`
- Create: `apps/api/src/destinations/destination-calendar-away.spec.ts`
- Modify: `apps/api/test/destination-calendar.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/destinations/destination-calendar-away.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  awayDirections,
  CALENDAR_FRESH_MS,
  type CalendarRoute,
  laterDates,
} from './destination-calendar.js';

/*
 * What the night's calendar says of the customer's city (stage 10, part 95: the owner's dialogue
 * of 2026-12-11 — Turkey from Bishkek, no departure in the calendar, three empty searches): the
 * countries nothing departs to from it while a city of the setting has departures, and the days
 * of departure after the dates of a search.
 */

const NOW = new Date('2026-12-11T06:00:00Z');
const TODAY = '2026-12-11';
const OLD = new Date(NOW.getTime() - CALENDAR_FRESH_MS - 60_000);
const route = (
  departure: string,
  country: string,
  dates: string[] | null,
  checkedAt: Date | null = NOW,
): CalendarRoute => ({ departure, country, dates, checkedAt });
const AT = { home: 'Бишкек', others: ['Алматы'], today: TODAY, now: NOW };

describe('awayDirections (stage 10, part 95)', () => {
  it('names a country nothing departs to from the customer’s city, with the first city of the setting that has departures', () => {
    expect(
      awayDirections(
        [
          route('Бишкек', 'Турция', []),
          // A day gone by is no departure.
          route('Бишкек', 'Турция', ['2026-12-01']),
          route('Алматы', 'Турция', ['2027-01-10']),
          route('Бишкек', 'Египет', ['2027-01-05']),
          route('Алматы', 'Египет', ['2027-01-06']),
        ],
        AT,
      ),
    ).toEqual([{ country: 'Турция', from: 'Алматы' }]);
    expect(
      awayDirections(
        [
          route('Бишкек', 'ОАЭ', []),
          route('Алматы', 'ОАЭ', []),
          route('Ош', 'ОАЭ', ['2027-01-10']),
          route('Бишкек', 'Египет', ['2027-01-05']),
        ],
        { ...AT, others: ['Алматы', 'Ош'] },
      ),
    ).toEqual([{ country: 'ОАЭ', from: 'Ош' }]);
  });

  it('tells nothing where the calendar does not know every route of the city, is old, the city sells nothing there, or no city of the setting has a day ahead', () => {
    const almaty = route('Алматы', 'Турция', ['2027-01-10']);
    for (const routes of [
      [route('Бишкек', 'Турция', null, null), route('Бишкек', 'Турция', []), almaty],
      [route('Бишкек', 'Турция', [], OLD), almaty],
      [route('Бишкек', 'Турция', []), route('Алматы', 'Турция', ['2027-01-10'], OLD)],
      [route('Бишкек', 'Турция', []), route('Алматы', 'Турция', ['2026-12-10'])],
      [almaty],
      [],
      // The night's read of the city gave nothing at all (a supplier's «no results»): not believed.
      [
        route('Бишкек', 'Турция', []),
        route('Бишкек', 'Египет', []),
        route('Алматы', 'Египет', ['2027-01-06']),
        almaty,
      ],
    ]) {
      expect(awayDirections(routes, AT)).toEqual([]);
    }
  });
});

describe('laterDates (stage 10, part 95)', () => {
  it('gives the first days after the dates of the city to the country, of fresh rows, three at most', () => {
    const routes = [
      route('Алматы', 'Турция', ['2027-06-10', '2027-05-20', '2027-06-01', '2027-06-05']),
      route('Алматы', 'Турция', ['2027-05-20', '2027-05-25']),
      route('Алматы', 'Турция', ['2027-05-21'], OLD),
      route('Бишкек', 'Турция', ['2027-05-22']),
      route('Алматы', 'Египет', ['2027-05-23']),
    ];

    expect(
      laterDates(routes, { country: 'турция', city: 'Алматы', after: '2027-05-20', now: NOW }),
    ).toEqual(['2027-05-25', '2027-06-01', '2027-06-05']);
    expect(
      laterDates(routes, { country: 'Турция', city: 'Ош', after: '2027-05-20', now: NOW }),
    ).toEqual([]);
  });
});
```

#### Правка `apps/api/test/destination-calendar.int-spec.ts`

Было:

```ts
import { eq } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq } from 'drizzle-orm';
```

#### Правка `apps/api/test/destination-calendar.int-spec.ts`

Было:

```ts
import { destinationCalendar, suppliers } from '../src/db/schema.js';
import { DestinationCalendar, departuresShown } from '../src/destinations/destination-calendar.js';
```

Стало:

```ts
import {
  destinationCalendar,
  supplierDepartures,
  supplierRoutes,
  suppliers,
} from '../src/db/schema.js';
import {
  awayDirections,
  DestinationCalendar,
  departuresShown,
} from '../src/destinations/destination-calendar.js';
```

#### Правка `apps/api/test/destination-calendar.int-spec.ts`

Было:

```ts
    expect(cities(departuresShown(december, 'Бишкек', ['Алматы']))).toEqual([
      ['Египет', ['Бишкек']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
  });
});
```

Стало:

```ts
    expect(cities(departuresShown(december, 'Бишкек', ['Алматы']))).toEqual([
      ['Египет', ['Бишкек']],
      ['Турция', ['Бишкек', 'Алматы']],
    ]);
  });

  it('gives the routes of the cities with their rows: nothing departs from Bishkek to Turkey, Almaty has departures (stage 10, part 95)', async () => {
    // Almaty of Kompas sells Turkey (the seed has the city switched off and no route from it).
    await db
      .update(supplierDepartures)
      .set({ active: true })
      .where(
        and(eq(supplierDepartures.supplierId, ids.kompas), eq(supplierDepartures.externalId, '3')),
      );
    await db
      .insert(supplierRoutes)
      .values({ supplierId: ids.kompas, departureExternalId: '3', countryExternalId: '6' });
    const checkedAt = new Date();
    await db.insert(destinationCalendar).values([
      // Turkey of both suppliers from Bishkek: no day of departure.
      { supplierId: ids.kompas, departureExternalId: '1', countryExternalId: '6', checkedAt },
      { supplierId: ids.crystalbay, departureExternalId: '7', countryExternalId: '60', checkedAt },
      {
        supplierId: ids.kompas,
        departureExternalId: '3',
        countryExternalId: '6',
        dates: ['2099-06-01'],
        checkedAt,
      },
    ]);

    const routes = await calendar().routesFrom(['Бишкек', 'Алматы']);

    // Every route of the cities, those without a row too (Egypt, the Emirates); not Osh.
    expect(
      routes
        .map(
          (one) =>
            `${one.departure}:${one.country}:${one.dates === null ? 'none' : one.dates.join(',')}`,
        )
        .sort(),
    ).toEqual([
      'Алматы:Турция:2099-06-01',
      'Бишкек:Египет:none',
      'Бишкек:ОАЭ:none',
      'Бишкек:Турция:',
      'Бишкек:Турция:',
    ]);
    expect(
      awayDirections(routes, {
        home: 'Бишкек',
        others: ['Алматы'],
        today: '2026-12-11',
        now: new Date(),
      }),
    ).toEqual([{ country: 'Турция', from: 'Алматы' }]);
    expect(await calendar().routesFrom([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/destinations/destination-calendar-away.spec.ts`
Expected: FAIL (`awayDirections`, `laterDates` нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/destinations/destination-calendar.ts`

Было:

```ts
import { normalizeName } from '../search/search-plan.js';
```

Стало:

```ts
import { CALENDAR_FRESH_DAYS } from '../search/search-calendar.js';
import { normalizeName } from '../search/search-plan.js';
```

(`search-calendar.ts` импортирует только схему и `search-plan` — цикла нет.)

#### Правка `apps/api/src/destinations/destination-calendar.ts`

Было:

```ts
@Injectable()
export class DestinationCalendar {
```

Стало:

```ts
/**
 * How long a row of the night's read is trusted (stage 10, part 95): the read runs every night and
 * a failed direction keeps the row of before; older — the calendar is not told of, the search goes
 * as before.
 */
export const CALENDAR_FRESH_MS = CALENDAR_FRESH_DAYS * 86_400_000;
/** The days of departure `later_departures` names at most (stage 10, part 95). */
export const LATER_DATES_MAX = 3;

/** A route of a switched-on supplier from a city to a country and its row of the calendar. */
export interface CalendarRoute {
  departure: string;
  country: string;
  /** The days of departure of its row; null — the route has none (not read, or no calendar). */
  dates: readonly string[] | null;
  checkedAt: Date | null;
}

/** A country nothing departs to from the customer's city, and the city that has departures. */
export interface AwayDirection {
  country: string;
  from: string;
}

/** The route has a row of the night's read no older than CALENDAR_FRESH_MS. */
const isFresh = (route: CalendarRoute, now: Date): boolean =>
  route.dates !== null &&
  route.checkedAt !== null &&
  now.getTime() - route.checkedAt.getTime() <= CALENDAR_FRESH_MS;

/**
 * The countries nothing departs to from `home` by the night's calendar while a city of `others` has
 * departures (stage 10, part 95: the owner's dialogue of 2026-12-11 — Turkey from Bishkek): `home`
 * has a route to the country, every route of it a fresh row and none a day from `today` on; the
 * first city of `others`, in their order, with a fresh row that has one. A route of `home` without
 * a row (a supplier without the calendar, a direction not read yet) or with an old one — the
 * country is not there; nor where `home` sells nothing to it (the search tells that itself).
 */
export function awayDirections(
  routes: readonly CalendarRoute[],
  at: { home: string; others: readonly string[]; today: string; now: Date },
): AwayDirection[] {
  const home = normalizeName(at.home);
  const ahead = (route: CalendarRoute) =>
    isFresh(route, at.now) && (route.dates ?? []).some((date) => date >= at.today);
  // Final review of part 95: no route of the city has a day ahead — the night's read of it gave
  // nothing (a supplier's «no results» is an empty row, not a failure): not believed.
  if (!routes.some((route) => normalizeName(route.departure) === home && ahead(route))) return [];
  const countries = new Map<string, CalendarRoute[]>();
  for (const route of routes) {
    const key = normalizeName(route.country);
    countries.set(key, [...(countries.get(key) ?? []), route]);
  }
  const away: AwayDirection[] = [];
  for (const rows of countries.values()) {
    const ours = rows.filter((route) => normalizeName(route.departure) === home);
    if (ours.length === 0 || ours.some((route) => !isFresh(route, at.now) || ahead(route))) {
      continue;
    }
    for (const city of at.others) {
      const there = rows.find(
        (route) => normalizeName(route.departure) === normalizeName(city) && ahead(route),
      );
      if (there !== undefined && normalizeName(city) !== home) {
        away.push({ country: there.country, from: there.departure });
        break;
      }
    }
  }
  return away;
}

/**
 * The first days of departure from `city` to `country` after `after` by the night's calendar
 * (stage 10, part 95: `later_departures` of an empty search): fresh rows only, in order, each once,
 * LATER_DATES_MAX at most.
 */
export function laterDates(
  routes: readonly CalendarRoute[],
  at: { country: string; city: string; after: string; now: Date },
): string[] {
  const dates = routes
    .filter(
      (route) =>
        normalizeName(route.country) === normalizeName(at.country) &&
        normalizeName(route.departure) === normalizeName(at.city) &&
        isFresh(route, at.now),
    )
    .flatMap((route) => (route.dates ?? []).filter((date) => date > at.after));
  return unique(dates).sort().slice(0, LATER_DATES_MAX);
}

@Injectable()
export class DestinationCalendar {
```

#### Правка `apps/api/src/destinations/destination-calendar.ts`

Было:

```ts
  /** The countries with departures within a window (destinationsInWindow), of the switched-on suppliers. */
```

Стало:

```ts
  /**
   * The routes of the switched-on suppliers from `cities` (the names of the catalog, active) to
   * every country, each with its row of the night's read if it has one (stage 10, part 95: the
   * calendar is told only where it knows every route — awayDirections). One query.
   */
  async routesFrom(cities: readonly string[]): Promise<CalendarRoute[]> {
    if (cities.length === 0) return [];
    return this.db
      .select({
        departure: supplierDepartures.name,
        country: supplierCountries.name,
        dates: destinationCalendar.dates,
        checkedAt: destinationCalendar.checkedAt,
      })
      .from(supplierRoutes)
      .innerJoin(
        suppliers,
        and(eq(suppliers.id, supplierRoutes.supplierId), eq(suppliers.enabled, true)),
      )
      .innerJoin(
        supplierDepartures,
        and(
          eq(supplierDepartures.supplierId, supplierRoutes.supplierId),
          eq(supplierDepartures.externalId, supplierRoutes.departureExternalId),
          eq(supplierDepartures.active, true),
          inArray(supplierDepartures.name, [...cities]),
        ),
      )
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierRoutes.supplierId),
          eq(supplierCountries.externalId, supplierRoutes.countryExternalId),
        ),
      )
      .leftJoin(
        destinationCalendar,
        and(
          eq(destinationCalendar.supplierId, supplierRoutes.supplierId),
          eq(destinationCalendar.departureExternalId, supplierRoutes.departureExternalId),
          eq(destinationCalendar.countryExternalId, supplierRoutes.countryExternalId),
        ),
      )
      .where(eq(supplierRoutes.active, true))
      .orderBy(supplierCountries.name, supplierDepartures.name);
  }

  /** The countries with departures within a window (destinationsInWindow), of the switched-on suppliers. */
```

- [ ] **Step 4: Тесты проходят, типы**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/destinations` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; интеграционный `test/destination-calendar.int-spec.ts` — на временной базе.
Expected: PASS, типы чисто.

- [ ] **Step 5: Коммит** `feat: the routes of the night's calendar, the directions nothing departs to from the customer's city (stage 10, part 95)`

### Task 3: `search_tours`: из города клиента вылетов нет по календарю — сразу запасной город; `later_departures`

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`
- Modify: `apps/api/src/ai/ai-empty-search.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
import type { SearchOptions } from '../search/search.service.js';
```

Стало:

```ts
import type { SearchOptions } from '../search/search.service.js';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    /** What Bishkek finds without the budget of the request (stage 10, part 94). */
    bishkekWithoutBudget?: SearchResults;
  } = {},
```

Стало:

```ts
    /** What Bishkek finds without the budget of the request (stage 10, part 94). */
    bishkekWithoutBudget?: SearchResults;
    /** The routes of the night's calendar (stage 10, part 95); none — no calendar. */
    routes?: CalendarRoute[];
  } = {},
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    settingsOf(more.settings),
    { create: unused },
    { active: unused },
  );
  return { tools, searched, looked, options };
```

Стало:

```ts
    settingsOf(more.settings),
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    // The night's calendar (stage 10, part 95); none — nothing known of it.
    more.routes === undefined
      ? undefined
      : { forWindow: () => Promise.resolve([]), routesFrom: () => Promise.resolve(more.routes!) },
  );
  return { tools, searched, looked, options };
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
describe('a search no hotel of which holds the party (stage 10, part 92)', () => {
```

Стало:

```ts
/** A route of the night's calendar to China read `daysAgo` days ago (stage 10, part 95). */
const calendarRoute = (
  departure: string,
  dates: string[],
  daysAgo = 0,
  country = 'Китай',
): CalendarRoute => ({
  departure,
  country,
  dates,
  checkedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60_000),
});
/** Nothing departs from Bishkek to China, Almaty has departures (stage 10, part 95). */
const NONE_FROM_BISHKEK = [
  calendarRoute('Бишкек', []),
  calendarRoute('Алматы', ['2099-01-10']),
  // The city has a day ahead to another country: its read of the night is not an empty one.
  calendarRoute('Бишкек', ['2099-01-05'], 0, 'Египет'),
];

describe('nothing departs from the customer’s city by the calendar: the city of the setting at once (stage 10, part 95)', () => {
  it('searches Almaty at once — no empty search of Bishkek, the reason of the calendar told', async () => {
    const { tools, searched, looked } = toolsWith(
      resultsOf([]),
      resultsOf([OFFER]),
      LOOK,
      undefined,
      { routes: NONE_FROM_BISHKEK },
    );

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(result.output['departure_note']).toBe(
      'Из Бишкека в это направление вылетов сейчас нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).toHaveProperty('offers');
    // One search, from Almaty, as the model would make it; nothing looked into at Bishkek.
    expect(searched.map((query) => [query.departure, query.stars])).toEqual([['Алматы', [4, 5]]]);
    expect(looked).toEqual([]);
  });

  it('searches Bishkek first as before when the calendar is old, misses a route of Bishkek, Bishkek has a day ahead, or there is no calendar', async () => {
    for (const routes of [
      [calendarRoute('Бишкек', [], 4), calendarRoute('Алматы', ['2099-01-10'])],
      [{ ...calendarRoute('Бишкек', []), dates: null, checkedAt: null }, ...NONE_FROM_BISHKEK],
      [calendarRoute('Бишкек', ['2099-01-03']), calendarRoute('Алматы', ['2099-01-10'])],
      [],
    ]) {
      const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
        routes,
      });

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(searched[0]!.departure).toBe('Бишкек');
      // The list of part 94: Almaty after the empty Bishkek.
      expect(result.output['departure_used']).toBe('Алматы');
    }
  });

  it('keeps to Bishkek when the customer flies only from it', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
      routes: NONE_FROM_BISHKEK,
    });

    const result = await tools.call('search_tours', ONLY_HOME, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(searched.every((query) => query.departure === 'Бишкек')).toBe(true);
  });

  it('searches as before when Almaty has nothing on the dates — and names the days of Almaty the calendar knows after them', async () => {
    const { tools, searched } = toolsWith(
      resultsOf([]),
      resultsOf([]),
      { noSeats: [], nearest: [] },
      undefined,
      {
        routes: [
          calendarRoute('Бишкек', []),
          calendarRoute('Бишкек', ['2099-01-05'], 0, 'Египет'),
          calendarRoute('Алматы', ['2026-12-31', '2099-01-17', '2099-01-03', '2099-01-10']),
          calendarRoute('Алматы', ['2099-01-24']),
        ],
      },
    );

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(searched.map((query) => query.departure).slice(0, 3)).toEqual([
      'Алматы',
      'Алматы',
      'Бишкек',
    ]);
    expect(result.output['later_departures']).toEqual({
      city: 'Алматы',
      dates: ['2099-01-03', '2099-01-10', '2099-01-17'],
    });
  });

  it('names the days of Bishkek after the dates when nothing is near them, none when the nearest dates are told', async () => {
    const routes = [
      calendarRoute('Бишкек', ['2099-02-02', '2099-02-01']),
      calendarRoute('Алматы', ['2099-01-10']),
    ];
    const empty = toolsWith(resultsOf([]), resultsOf([]), { noSeats: [], nearest: [] }, undefined, {
      routes,
    });
    const near = toolsWith(resultsOf([]), resultsOf([]), LOOK, undefined, { routes });

    const nothing = await empty.tools.call('search_tours', HAINAN, CONTEXT);
    const nearest = await near.tools.call('search_tours', HAINAN, CONTEXT);

    expect(nothing.output['later_departures']).toEqual({
      city: 'Бишкек',
      dates: ['2099-02-01', '2099-02-02'],
    });
    expect(nearest.output['nearest_dates']).toHaveLength(1);
    expect(nearest.output).not.toHaveProperty('later_departures');
  });

  it('tells the model of later_departures in the description', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'later_departures — ближайшие дни вылета после дат клиента по расписанию туроператоров (city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай)',
    );
  });
});

describe('a search no hotel of which holds the party (stage 10, part 92)', () => {
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-empty-search.spec.ts`
Expected: FAIL (поиск идёт из Бишкека, `later_departures` нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  type DestinationDeparture,
  DestinationCalendar,
```

Стало:

```ts
import {
  awayDirections,
  type DestinationDeparture,
  DestinationCalendar,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  isBlockTour,
  NO_DESTINATIONS,
} from '../destinations/destination-calendar.js';
```

Стало:

```ts
  isBlockTour,
  laterDates,
  NO_DESTINATIONS,
} from '../destinations/destination-calendar.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 * none of the flight asked (stage 10, part 94).
 */
type DepartureWhy = 'not_sold' | 'failed' | 'empty' | 'no_seats' | 'no_flight' | 'no_match';
```

Стало:

```ts
 * none of the flight asked (stage 10, part 94); nothing departs from it to the direction by the
 * night's calendar (stage 10, part 95).
 */
type DepartureWhy =
  'not_sold' | 'failed' | 'empty' | 'no_seats' | 'no_flight' | 'no_match' | 'none_from';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  no_match: 'на эти даты туров с этими условиями нет.',
};
```

Стало:

```ts
  no_match: 'на эти даты туров с этими условиями нет.',
  none_from: 'в это направление вылетов сейчас нет.',
};
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly destinations: Pick<DestinationCalendar, 'forWindow'> = NO_DESTINATIONS,
```

Стало:

```ts
    // The routes of the night's read (stage 10, part 95: routesFrom); none — nothing known of them.
    private readonly destinations: Pick<DestinationCalendar, 'forWindow'> &
      Partial<Pick<DestinationCalendar, 'routesFrom'>> = NO_DESTINATIONS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * What the model is told of an empty search from the customer's city (stage 10, part 9: the
```

Стало:

```ts
  /**
   * The city of `search.fallbackDepartures` to search `country` from at once (stage 10, part 95:
   * the owner's dialogue of 2026-12-11 — Turkey from Bishkek, three empty searches and a manager):
   * by the night's calendar nothing departs from `departure` to it, and that city has departures
   * (awayDirections); undefined — the calendar does not know every route of the customer's city or
   * is old, `departure` is a city of the setting itself, or the read failed: the search as before.
   */
  async #awayFrom(country: string, departure: string): Promise<string | undefined> {
    const routesFrom = this.destinations.routesFrom?.bind(this.destinations);
    if (routesFrom === undefined) return undefined;
    const same = (one: string, other: string) => normalizeName(one) === normalizeName(other);
    const setting = await this.settings.get('search.fallbackDepartures');
    const others = fallbackCities(setting.cities).slice(0, FALLBACK_DEPARTURES_MAX);
    if (others.some((city) => same(city, departure))) return undefined;
    const routes = await routesFrom([departure, ...others]).catch(() => {
      PLACE_LOG.warn('the routes of the calendar were not read; the search goes as before');
      return [];
    });
    const now = new Date();
    const away = awayDirections(routes, {
      home: departure,
      others,
      today: dateIn(SEARCH_TIME_ZONE, now),
      now,
    });
    return away.find((one) => same(one.country, country))?.from;
  }

  /**
   * The next days of departure to `country` after `after` the night's calendar knows (stage 10,
   * part 95: `later_departures` of an empty search with nothing near it): from `departure`, else
   * from the first of `others` that has them; undefined — none, or no calendar.
   */
  async #laterDepartures(
    country: string,
    departure: string,
    others: readonly string[],
    after: string,
  ): Promise<{ city: string; dates: string[] } | undefined> {
    const routesFrom = this.destinations.routesFrom?.bind(this.destinations);
    if (routesFrom === undefined) return undefined;
    const cities = [departure, ...others];
    const routes = await routesFrom(cities).catch(() => []);
    const now = new Date();
    for (const city of cities) {
      const dates = laterDates(routes, { country, city, after, now });
      if (dates.length > 0) return { city: plain(city, SEARCH_NAME_MAX_LENGTH), dates };
    }
    return undefined;
  }

  /**
   * What the model is told of an empty search from the customer's city (stage 10, part 9: the
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        try {
          ({ got: found, any: anyStars, asked } = await withStars(query.data));
          const notSold = found.kind === 'unknown' && found.field === 'country';
```

Стало:

```ts
        try {
          // Stage 10, part 95: by the night's calendar nothing departs from the customer's city to
          // the country, and the city of the setting has departures — searched from there at once,
          // no empty search of his city first; its list goes as that of part 94, the reason the
          // calendar's. Not when he flies only from his city, nor in the searches without some
          // conditions (parts 93, 94); no list there — the search as before.
          const away =
            input.departure_only === true ||
            context.stayHome === true ||
            context.quietEmpty === true
              ? undefined
              : await this.#awayFrom(query.data.country, query.data.departure);
          const there =
            away === undefined
              ? undefined
              : await withStars({ ...query.data, departure: away }).catch((error: unknown) => {
                  if (error instanceof SearchQueryError) throw error;
                  PLACE_LOG.warn('the search from the city of the calendar failed; as before');
                  return undefined;
                });
          if (away !== undefined && there !== undefined && listable(there.got)) {
            ({ got: found, any: anyStars, asked } = there);
            moved = { city: away, why: 'none_from' };
          } else {
            ({ got: found, any: anyStars, asked } = await withStars(query.data));
          }
          const notSold = found.kind === 'unknown' && found.field === 'country';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          Object.assign(empty, otherDepartureFound(switchTo, thereGot));
        }
```

Стало:

```ts
          Object.assign(empty, otherDepartureFound(switchTo, thereGot));
        }
        // Stage 10, part 95 (the owner's dialogue of 2026-12-11: «посмотреть другие даты?» three
        // times): nothing on the dates, near them or from the other city — the next days of
        // departure the night's calendar knows after the dates, of his city, else of the city of
        // the setting (not when he flies only from his): named by the model, not asked about.
        if (
          emptyHere &&
          found.total === 0 &&
          moved === undefined &&
          empty['nearest_dates'] === undefined &&
          empty['other_lengths'] === undefined &&
          empty['other_departure_found'] === undefined
        ) {
          const later = await this.#laterDepartures(
            query.data.country,
            query.data.departure,
            input.departure_only === true || context.stayHome === true ? [] : others,
            asked.checkIn.to,
          );
          if (later !== undefined) empty['later_departures'] = later;
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
other_lengths — на эти ночи туров нет, а есть такие вылеты.
```

Стало:

```ts
other_lengths — на эти ночи туров нет, а есть такие вылеты; later_departures — ближайшие дни вылета после дат клиента по расписанию туроператоров (city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай): ничего ближе нет — назови их сам одной строкой; клиент выберет день — поиск на него.
```

- [ ] **Step 4: Тесты проходят, типы**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-empty-search.spec.ts src/ai/ai-tools.spec.ts src/ai/ai-list-flights.spec.ts` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`
Expected: PASS, типы чисто.

- [ ] **Step 5: Коммит** `feat: search_tours — no departure from the customer's city by the calendar: the city of the setting at once; later_departures (stage 10, part 95)`

### Task 4: Строка хода о направлениях без вылетов из города клиента (даты ещё не названы)

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`
- Create: `apps/api/src/ai/ai-context-away.spec.ts`
- Modify: `apps/api/test/ai-context.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/ai-context-away.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
import {
  type AiContext,
  assembleContext,
  awayLine,
  awayOf,
  type ContextSource,
} from './ai-context.js';
import { stopList } from '../destinations/stopped-destinations.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * The line of the calendar in the turn's message (stage 10, part 95: the owner's dialogue of
 * 2026-12-11 — «Раннее бронирование в Турцию», no dates yet, Turkey departs from Almaty only): the
 * model tells the customer where the direction departs from before the first search.
 */

const NOW = new Date('2026-12-11T06:00:00Z');
const LINE =
  '- По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления, а из другого города есть: Турция - из Алматы; ОАЭ - из Алматы. Клиент просит такое направление - одной строкой скажи, откуда туда вылеты, и спрашивай недостающее для подбора; search_tours сам ищет оттуда (клиент сказал, что летит только из своего города, - другой город не называй).';
const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
/** The turn's message of a context: the last item. */
const turnOf = (context: AiContext) => {
  const content = context.input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};
const SOURCE: ContextSource = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'instagram',
  phoneKnown: false,
  language: null,
  consentAt: null,
  aiReplied: false,
  prompts: PROMPTS,
  offers: [],
  now: NOW,
  history: [
    {
      id: 'm1',
      author: 'customer',
      type: 'text',
      text: 'Раннее бронирование в Турцию',
      occurredAt: NOW,
      editedAt: null,
    },
  ],
};

describe('the line of the directions nothing departs to from the customer’s city (stage 10, part 95)', () => {
  it('names them with the city that has departures, ten at most', () => {
    const away = {
      home: 'Бишкек',
      directions: [
        { country: 'Турция', from: 'Алматы' },
        { country: 'ОАЭ', from: 'Алматы' },
      ],
    };
    const many = Array.from({ length: 12 }, (_, index) => ({
      country: `Страна ${index + 1}`,
      from: 'Алматы',
    }));

    expect(awayLine(away)).toEqual([LINE]);
    expect(awayLine({ home: 'Бишкек', directions: [] })).toEqual([]);
    expect(awayLine(null)).toEqual([]);
    expect(awayLine(undefined)).toEqual([]);
    expect(awayLine({ home: 'Бишкек', directions: many })[0]).toContain('Страна 10 - из Алматы. ');
    expect(awayLine({ home: 'Бишкек', directions: many })[0]).not.toContain('Страна 11');
  });

  it('goes into the turn’s message, never into the instructions', () => {
    const away = { home: 'Бишкек', directions: [{ country: 'Турция', from: 'Алматы' }] };
    const context = assembleContext({ ...SOURCE, away });
    const plain = assembleContext(SOURCE);

    expect(turnOf(context)).toContain('Турция - из Алматы.');
    expect(turnOf(plain)).not.toContain('По расписанию туроператоров');
    expect(context.instructions).toBe(plain.instructions);
  });

  it('leaves a direction of the stop-list out of the line, and the line itself when none is left', () => {
    const away = {
      home: 'Бишкек',
      directions: [
        { country: 'Турция', from: 'Алматы' },
        { country: 'ОАЭ', from: 'Алматы' },
      ],
    };
    const stopped = stopList({ countries: 'турция', reason: 'нет мест' });
    const line = turnOf(assembleContext({ ...SOURCE, away, stoppedDestinations: stopped }));

    expect(line).toContain('ОАЭ - из Алматы.');
    expect(line).not.toContain('Турция - из Алматы');
    const none = turnOf(
      assembleContext({
        ...SOURCE,
        away,
        stoppedDestinations: stopList({ countries: 'Турция, ОАЭ', reason: '' }),
      }),
    );
    expect(none).not.toContain('По расписанию туроператоров');
  });

  it('reads the calendar of the city of the customer and of the setting, none when the read fails', async () => {
    const asked: string[][] = [];
    const routes: CalendarRoute[] = [
      { departure: 'Бишкек', country: 'Турция', dates: [], checkedAt: NOW },
      { departure: 'Алматы', country: 'Турция', dates: ['2027-05-20'], checkedAt: NOW },
      { departure: 'Бишкек', country: 'Египет', dates: ['2027-05-21'], checkedAt: NOW },
    ];
    const calendar = {
      routesFrom: (cities: readonly string[]) => {
        asked.push([...cities]);
        return Promise.resolve(routes);
      },
    };

    expect(await awayOf(calendar, 'Бишкек', 'Алматы, Бишкек', NOW)).toEqual({
      home: 'Бишкек',
      directions: [{ country: 'Турция', from: 'Алматы' }],
    });
    expect(asked).toEqual([['Бишкек', 'Алматы']]);
    expect(
      await awayOf({ routesFrom: () => Promise.reject(new Error('db')) }, 'Бишкек', 'Алматы', NOW),
    ).toBeNull();
  });
});
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
import type { SearchQuery } from '@amin/contracts';
```

Стало:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
  it('gives nothing for a conversation that does not exist', async () => {
    expect(await builder.build(randomUUID(), { historyMessages: 40 })).toBeUndefined();
  });
});
```

Стало:

```ts
  it('gives nothing for a conversation that does not exist', async () => {
    expect(await builder.build(randomUUID(), { historyMessages: 40 })).toBeUndefined();
  });

  it('tells the turn the directions nothing departs to from the customer’s city by the calendar (stage 10, part 95)', async () => {
    const asked: string[][] = [];
    const withCalendar = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      shown,
      { get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default) } as never,
      {
        routesFrom: (cities: readonly string[]) => {
          asked.push([...cities]);
          return Promise.resolve([
            { departure: 'Бишкек', country: 'Турция', dates: [], checkedAt: NOW },
            { departure: 'Алматы', country: 'Турция', dates: ['2099-06-01'], checkedAt: NOW },
            { departure: 'Бишкек', country: 'Египет', dates: ['2099-06-05'], checkedAt: NOW },
          ]);
        },
      },
    );
    const { conversationId } = await conversationWith([
      { author: 'customer', text: 'Раннее бронирование в Турцию' },
    ]);

    const turn = turnOf(
      await withCalendar.build(conversationId, { historyMessages: 40, now: NOW }),
    );
    const plain = turnOf(await builder.build(conversationId, { historyMessages: 40, now: NOW }));

    expect(asked).toEqual([['Бишкек', 'Алматы']]);
    expect(turn).toContain(
      '- По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления, а из другого города есть: Турция - из Алматы.',
    );
    expect(plain).not.toContain('По расписанию туроператоров');
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-context-away.spec.ts`
Expected: FAIL (`awayLine`, `awayOf` нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { handoffCases, parseMealWords, SETTINGS, type WorkHours } from '@amin/contracts';
```

Стало:

```ts
import {
  FALLBACK_DEPARTURES_MAX,
  fallbackCities,
  handoffCases,
  parseMealWords,
  SETTINGS,
  type WorkHours,
} from '@amin/contracts';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { type StopList, stopList } from '../destinations/stopped-destinations.js';
```

Стало:

```ts
import {
  type AwayDirection,
  awayDirections,
  DestinationCalendar,
} from '../destinations/destination-calendar.js';
import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
import { dateIn, normalizeName, SEARCH_TIME_ZONE } from '../search/search-plan.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { isWorkTime } from './work-hours.js';
```

Стало:

```ts
import { fromCity } from './offer-list.js';
import { isWorkTime } from './work-hours.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  stoppedDestinations?: StopList | null;
```

Стало:

```ts
  stoppedDestinations?: StopList | null;
  /**
   * The directions nothing departs to from the customer's city by the night's calendar (stage 10,
   * part 95: awayLine); none or null — nothing is told.
   */
  away?: AwayDirections | null;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    @Optional()
    @Inject(SettingsService)
    private readonly settings?: Pick<SettingsService, 'get'>,
  ) {}
```

Стало:

```ts
    @Optional()
    @Inject(SettingsService)
    private readonly settings?: Pick<SettingsService, 'get'>,
    /** The night's calendar (stage 10, part 95: awayLine); none (the tests) — nothing is told. */
    @Optional()
    @Inject(DestinationCalendar)
    private readonly calendar?: Pick<DestinationCalendar, 'routesFrom'>,
  ) {}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    const [history, prompts, offers, stopped, latest, rules] = await Promise.all([
```

Стало:

```ts
    const [history, prompts, offers, stopped, latest, rules, away] = await Promise.all([
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      // The rules with the values of the settings (stage 10, part 11).
      this.settings === undefined ? undefined : ruleValues(this.settings).then(aiRules),
    ]);
```

Стало:

```ts
      // The rules with the values of the settings (stage 10, part 11).
      this.settings === undefined ? undefined : ruleValues(this.settings).then(aiRules),
      // The directions nothing departs to from the customer's city (stage 10, part 95).
      this.#away(options.now ?? new Date()),
    ]);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      stoppedDestinations: stopped === undefined ? null : stopList(stopped),
      undeliveredList: undeliveredList(latest),
```

Стало:

```ts
      stoppedDestinations: stopped === undefined ? null : stopList(stopped),
      away,
      undeliveredList: undeliveredList(latest),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
  }
}

/**
 * The context of a turn from what was read of its conversation
```

Стало:

```ts
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
  }

  /** The directions of the line of the calendar (awayLine) by the settings; none without them. */
  async #away(now: Date): Promise<AwayDirections | null> {
    if (this.calendar === undefined || this.settings === undefined) return null;
    const [home, fallback] = await Promise.all([
      settingOf(this.settings, 'search.defaultDeparture'),
      settingOf(this.settings, 'search.fallbackDepartures'),
    ]);
    return awayOf(this.calendar, home.city, fallback.cities, now);
  }
}

/**
 * The context of a turn from what was read of its conversation
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...stoppedLine(source.stoppedDestinations),
```

Стало:

```ts
    ...stoppedLine(source.stoppedDestinations),
    // Final review of part 95: a direction of the stop-list is not told as flown from another city.
    ...awayLine(withoutStopped(source.away, source.stoppedDestinations)),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/**
 * The lines of the offers shown, list by list as `offers` comes (the current list first): a line
```

Стало:

```ts
/** The directions of the line of the calendar (awayLine): the customer's city and them. */
export interface AwayDirections {
  home: string;
  directions: readonly AwayDirection[];
}

/** The directions the line of the calendar names at most (stage 10, part 95). */
export const AWAY_SHOWN = 10;

/**
 * The directions of the line of the calendar (stage 10, part 95): by the night's read, from `home`
 * — the cities of `fallback` (`search.fallbackDepartures`) the others; a failure of the read — none.
 */
export async function awayOf(
  calendar: Pick<DestinationCalendar, 'routesFrom'>,
  home: string,
  fallback: string,
  now: Date,
): Promise<AwayDirections | null> {
  const others = fallbackCities(fallback)
    .slice(0, FALLBACK_DEPARTURES_MAX)
    .filter((city) => normalizeName(city) !== normalizeName(home));
  try {
    const routes = await calendar.routesFrom([home, ...others]);
    const today = dateIn(SEARCH_TIME_ZONE, now);
    return { home, directions: awayDirections(routes, { home, others, today, now }) };
  } catch {
    return null;
  }
}

/** The directions of `away` without those of the stop-list (stage 10, part 95: final review). */
function withoutStopped(
  away: AwayDirections | null | undefined,
  stopped: StopList | null | undefined,
): AwayDirections | null | undefined {
  if (away === null || away === undefined || stopped === null || stopped === undefined) return away;
  return {
    ...away,
    directions: away.directions.filter((one) => !isStopped(one.country, stopped)),
  };
}

/**
 * The line of the directions nothing departs to from the customer's city (stage 10, part 95: the
 * owner's dialogue of 2026-12-11 — «Раннее бронирование в Турцию», Turkey departs from Almaty
 * only): in the turn's message, the cities by the settings, never in the rules; the model says
 * where the direction departs from before the dates are known, search_tours searches there
 * itself. None while there is no such direction.
 */
export function awayLine(away: AwayDirections | null | undefined): string[] {
  if (away === null || away === undefined || away.directions.length === 0) return [];
  const listed = away.directions
    .slice(0, AWAY_SHOWN)
    .map((one) => `${one.country} - ${fromCity(one.from)}`)
    .join('; ');
  return [
    `- По расписанию туроператоров ${fromCity(away.home)} сейчас нет вылетов в эти направления, а из другого города есть: ${listed}. Клиент просит такое направление - одной строкой скажи, откуда туда вылеты, и спрашивай недостающее для подбора; search_tours сам ищет оттуда (клиент сказал, что летит только из своего города, - другой город не называй).`,
  ];
}

/**
 * The lines of the offers shown, list by list as `offers` comes (the current list first): a line
```

- [ ] **Step 4: Тесты проходят, типы**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-context-away.spec.ts src/ai/ai-context.spec.ts src/ai/ai-context-attachments.spec.ts` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; интеграционные `test/ai-context.int-spec.ts`, `test/ai-turn.int-spec.ts` — на временной базе.
Expected: PASS, типы чисто.

- [ ] **Step 5: Коммит** `feat: the line of the turn of the directions nothing departs to from the customer's city (stage 10, part 95)`

### Task 5: Правила модели: вложения, выбор варианта → заявка, пустой поиск; причина просьбы номера

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Modify: `apps/api/src/ai/ai-tools.ts` (`PHONE_FIRST`)
- Tests: `apps/api/src/ai/ai-context-attachments.spec.ts`, `ai-context-voice.spec.ts`, `ai-context-photo.spec.ts`, `ai-empty-search.spec.ts`, `prompt-additions-dialogue.spec.ts`, `ai-lead-phone.spec.ts`, `settings-in-texts.spec.ts`, `prompt-additions.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-context-attachments.spec.ts`

Было:

```ts
import {
  assembleContext,
  type ContextSource,
```

Стало:

```ts
import {
  AI_RULES,
  assembleContext,
  type ContextSource,
```

#### Правка `apps/api/src/ai/ai-context-attachments.spec.ts`

Было:

```ts
  it('tells nothing of a file of a message the AI answered already', () => {
```

Стало:

```ts
  it('is a rule of the code: the file not talked of, the first message of any kind greeted with the question how to help', () => {
    expect(AI_RULES).toContain('- Вложение, которое система не прочитала (пометки [видео], [файл]');
    expect(AI_RULES).toContain(
      'не пиши, что его не видно, и не проси пересказать его, прислать скриншот, текст или название тура',
    );
    expect(AI_RULES).toContain(
      'не спрашивай, какое объявление его заинтересовало, — поздоровайся, спроси, чем помочь с подбором',
    );
    expect(AI_RULES).not.toContain('попроси коротко написать текстом');
    expect(AI_RULES).not.toContain('что он хотел показать');
  });

  it('tells nothing of a file of a message the AI answered already', () => {
```

#### Правка `apps/api/src/ai/ai-context-voice.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('попроси коротко написать текстом');
```

Стало:

```ts
    // Stage 10, part 95: without one — a file not read, not talked of.
    expect(AI_RULES).toContain(
      'не угадывай, что в нём: это вложение, которое система не прочитала (правило ниже)',
    );
```

#### Правка `apps/api/src/ai/ai-context-photo.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('спроси клиента, что он хотел показать');
```

Стало:

```ts
    // Stage 10, part 95: without one — a file not read, not talked of.
    expect(AI_RULES).toContain(
      'не угадывай, что на нём: это вложение, которое система не прочитала (правило ниже)',
    );
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    expect(description).toContain(
      'later_departures — ближайшие дни вылета после дат клиента по расписанию туроператоров (city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай)',
    );
  });
```

Стало:

```ts
    expect(description).toContain(
      'later_departures — ближайшие дни вылета после дат клиента по расписанию туроператоров (city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай)',
    );
    // Named, not asked about; an empty search hands nothing to a manager before them.
    expect(AI_RULES).toContain(
      'и сам назови, что есть: nearest_dates, other_departure_found, later_departures — даты и цену от, если она есть; разрешения посмотреть их не спрашивай',
    );
    expect(AI_RULES).toContain(
      'раньше этого пустой поиск — не «не смог помочь» и не причина передавать диалог',
    );
    expect(AI_RULES).not.toContain('и спроси, что смотреть');
  });
```

#### Правка `apps/api/src/ai/prompt-additions-dialogue.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('подбор не продолжай: оформляй заявку');
```

Стало:

```ts
    expect(AI_RULES).toContain('подбор не продолжай: оформляй заявку');
    // Stage 10, part 95 (the owner's screenshot: «2» answered with the list in WhatsApp).
    expect(AI_RULES).toContain(
      'или выбрал его в ответ на вопрос, какой ближе («2», «второй», название отеля)',
    );
    expect(AI_RULES).toContain('прислать подборку в WhatsApp вместо заявки не предлагай');
    // Final review of part 95: the empty search names only what it looked at; a request is not a booking.
    expect(AI_RULES).toContain('другой город — только если ответ поиска о нём говорит');
    expect(AI_RULES).not.toContain('город клиента и другой город)');
    expect(AI_RULES).toContain('менеджер свяжется, проверит наличие и цену и оформит бронь');
    expect(AI_RULES).not.toContain('подтвердит бронь');
```

#### Правка `apps/api/src/ai/ai-lead-phone.spec.ts`

Было:

```ts
    expect(result.error).toBe('phone_missing');
    expect(String(result.output['message'])).toContain('Попроси номер телефона');
```

Стало:

```ts
    expect(result.error).toBe('phone_missing');
    expect(String(result.output['message'])).toContain('Попроси номер телефона');
    // Stage 10, part 95: the reason — the manager checks and makes the booking, not a list sent.
    expect(String(result.output['message'])).toContain(
      'менеджер свяжется, проверит наличие и цену и оформит бронь',
    );
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-context-attachments.spec.ts src/ai/ai-context-voice.spec.ts src/ai/ai-context-photo.spec.ts src/ai/ai-empty-search.spec.ts src/ai/prompt-additions-dialogue.spec.ts src/ai/ai-lead-phone.spec.ts`
Expected: FAIL (правил и слов ещё нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Поиск не удался или ничего не нашёл — так и скажи (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), назови nearest_dates или предложи другие даты, ночи, направление и спроси, что смотреть.
```

Стало:

```ts
Поиск не удался — так и скажи. Ничего не нашёл — одной строкой скажи, что проверено (no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»), и сам назови, что есть: nearest_dates, other_departure_found, later_departures — даты и цену от, если она есть; разрешения посмотреть их не спрашивай. Нет ничего из этого — одной фразой скажи, что проверено (даты и город клиента; другой город — только если ответ поиска о нём говорит), и одним вопросом предложи другие даты, ночи или направление или передай менеджеру (handoff_to_human); раньше этого пустой поиск — не «не смог помочь» и не причина передавать диалог.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Клиент согласился на показанный вариант («давайте этот», «бронируем», «беру №2») — подбор не продолжай: оформляй заявку (нет имени — спроси его одним вопросом); «уточнит менеджер» без заявки не пиши.
```

Стало:

```ts
- Клиент согласился на показанный вариант («давайте этот», «бронируем», «беру №2») или выбрал его в ответ на вопрос, какой ближе («2», «второй», название отеля), — подбор не продолжай: оформляй заявку на этот вариант — подтверди выбор одной строкой, нет имени — спроси его, телефон — по правилам канала (менеджер свяжется, проверит наличие и цену и оформит бронь), получив — create_lead с ним; «уточнит менеджер» без заявки не пиши, прислать подборку в WhatsApp вместо заявки не предлагай.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
не угадывай, что в нём, — одной строкой скажи, что его не удалось прочитать, и следующей строкой попроси коротко написать текстом.
```

Стало:

```ts
не угадывай, что в нём: это вложение, которое система не прочитала (правило ниже).
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
не угадывай, что на нём, — спроси клиента, что он хотел показать, или попроси написать текстом.
```

Стало:

```ts
не угадывай, что на нём: это вложение, которое система не прочитала (правило ниже).
- Вложение, которое система не прочитала (пометки [видео], [файл], [вложение], [стикер], голосовое без расшифровки, фото без описания), не упоминай: не пиши, что его не видно, и не проси пересказать его, прислать скриншот, текст или название тура. Отвечай на текст клиента, а без текста продолжай диалог следующим нужным вопросом. Первое сообщение клиента — отклик на рекламу, пересланный пост, сторис или только вложение: не спрашивай, какое объявление его заинтересовало, — поздоровайся, спроси, чем помочь с подбором, и собирай данные для подбора как обычно.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
одной строкой с причиной: менеджер свяжется и подтвердит цену. Когда клиент напишет номер
```

Стало:

```ts
одной строкой с причиной: менеджер свяжется, проверит наличие и цену и оформит бронь. Когда клиент напишет номер
```

- [ ] **Step 4: Тесты проходят; хеш и длина правил — из прогона**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai`
Expected (числа этой задачи — до исправления итоговой проверки; конечные хеш и длина — в задаче 7 и в разделе «Исправление итоговой проверки»): падают только `settings-in-texts.spec.ts` (хеш правил) и `prompt-additions.spec.ts` (длина правил) — их числа берутся из этого прогона в шаге 5.

- [ ] **Step 5: Хеш и длина правил**

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // its final review: departure_only — no other city named to him.
    ).toBe('f767fc9ef107774a3b599ac4c933c29a66e595616db120cec1975e26c32b66f9');
```

Стало:

```ts
      // its final review: departure_only — no other city named to him.
      // part 95: a file not read not talked of, the first message of any kind; a variant chosen —
      // a lead, no list in WhatsApp; an empty search names what there is, no manager before it.
    ).toBe('c3fadf888738499860b0350ec107ae9336a34f48574db51264c6840dffac60c5');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 94 (final review): departure_only — no other city named to him, +147.
```

Стало:

```ts
    // Stage 10, part 94 (final review): departure_only — no other city named to him, +147.
    // Stage 10, part 95: a file not read not talked of, the first message of any kind; a variant
    // chosen — a lead; an empty search names what there is, no manager before it, +1140.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        338 +
        147,
    );
```

Стало:

```ts
        338 +
        147 +
        1140,
    );
```

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`
Expected: PASS, типы чисто.

- [ ] **Step 6: Коммит** `feat: the rules — a file not read not talked of, a variant chosen leads to its lead, an empty search names what there is (stage 10, part 95)`

### Task 6: Миграция 0126: строки промптов каналов, стиля, передачи и продаж

**Files:**
- Create: `apps/api/drizzle/0126_dialogue_attachments_lead.sql`, `apps/api/drizzle/meta/0126_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`
- Create: `apps/api/src/ai/prompt-additions-part-95.spec.ts`
- Modify (счётчики и тексты после миграций): `apps/api/test/migrate.int-spec.ts` и другие интеграционные, что прогон покажет (шаг 4)

- [ ] **Step 1: Тест**

#### Файл `apps/api/src/ai/prompt-additions-part-95.spec.ts`

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DIALOGUE_FIXES_LINES, INSTAGRAM_LOOK, INSTAGRAM_PHONE } from './prompt-additions.js';

const MIGRATION_0126 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0126_dialogue_attachments_lead.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the lines of the dialogues of 2026-12-11 in the prompts (stage 10, part 95)', () => {
  it('are the texts of migration 0126, word for word, over the active texts of five prompts', () => {
    expect(quotedIn(MIGRATION_0126)).toEqual(DIALOGUE_FIXES_LINES.flat());
    for (const key of [
      'system.channel.instagram',
      'system.channel.whatsapp',
      'system.style',
      'system.handoff',
      'system.sales',
    ]) {
      expect(MIGRATION_0126).toContain(`'${key}'`);
    }
    expect(MIGRATION_0126).toContain('char_length("content") > 20000');
  });

  it('finds the lines of Instagram in the texts of 0070 and 0065; no new line holds the one it replaces', () => {
    const [video, example, liked, forList] = DIALOGUE_FIXES_LINES as [
      [string, string],
      [string, string],
      [string, string],
      [string, string],
    ];
    expect(INSTAGRAM_LOOK[1]).toContain(video[0]);
    for (const [was] of [example, liked, forList]) expect(INSTAGRAM_PHONE).toContain(was);
    // A run again changes nothing.
    for (const [was, now] of DIALOGUE_FIXES_LINES) expect(now).not.toContain(was);
  });

  it('says nothing of a file not read, the booking as the reason of the phone, one question, the step to the trip; short hyphens, no city', () => {
    const all = DIALOGUE_FIXES_LINES.map(([, now]) => now).join('\n');
    expect(all).toContain('прислать скриншот не проси');
    expect(all).toContain('проверил наличие и цену и оформил бронь');
    expect(all).toContain('проверит наличие и цену и оформит бронь');
    expect(all).not.toContain('подтвердит бронь');
    expect(all).not.toContain('подтвердил бронь');
    expect(all).toContain('выбрал показанный вариант в ответ на вопрос, какой ближе');
    expect(all).toContain('прислать подборку в WhatsApp вместо заявки не предлагай');
    expect(all).toContain('не больше чем одним вопросом');
    expect(all).toContain('«Куда и когда планируете поездку?»');
    expect(all).not.toMatch(/[—–]/u);
    expect(all).not.toMatch(/Бишкек|Алмат/u);
    // The rules of the sales of the server are about 19 950 long after 0125: 10 more fit.
    const [was, now] = DIALOGUE_FIXES_LINES.at(-1)!;
    expect(now.length - was.length).toBeLessThanOrEqual(10);
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/prompt-additions-part-95.spec.ts`
Expected: FAIL (нет миграции и `DIALOGUE_FIXES_LINES`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/**
 * What migration 0124 replaces in the active `system.sales` (stage 10, part 92 — the owner,
```

Стало:

```ts
/**
 * What migration 0126 replaces in the active prompts (stage 10, part 95; the owner's dialogues of
 * 2026-12-11: «вложение мне не видно» of a number with the card of Instagram, «какое объявление
 * вас заинтересовало?», «2» answered with the list in WhatsApp, «посмотреть вылеты из Алматы или
 * другие месяцы?», the answer of the company without a step to the trip), [what was, what it is
 * now], in the order of the migration: a file not read (both channels); the phone of Instagram —
 * the manager checks and makes the booking, the variant chosen led to its lead, the list in WhatsApp only when the
 * customer asks it; one question at the end (`system.style`); the step to the trip after a
 * question of the company (`system.handoff`); the reference answered without a question — of a
 * hotel or a tour (`system.sales`, rule 6: +10 characters, the server's text is about 19 950). No
 * new line holds the one it replaces. The texts of the migration, word for word
 * (prompt-additions-part-95.spec.ts).
 */
export const DIALOGUE_FIXES_LINES: readonly (readonly [string, string])[] = [
  [
    'Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.',
    'Видео, файлы и другие вложения ты не видишь: о них не пиши, пересказать их или прислать скриншот не проси - отвечай на текст клиента и продолжай подбор.',
  ],
  [
    '- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».',
    '- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется, проверит наличие и цену и оформит бронь».',
  ],
  [
    '- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.',
    '- Клиент выбрал показанный вариант в ответ на вопрос, какой ближе («2», «второй», название отеля): подтверди выбор одной строкой и веди к заявке на него - попроси имя, фамилию и номер телефона, чтобы менеджер связался, проверил наличие и цену и оформил бронь; прислать подборку в WhatsApp вместо заявки не предлагай.',
  ],
  [
    '- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.',
    '- Клиент сам просит прислать подборку в WhatsApp и пишет номер: передай диалог менеджеру (handoff_to_human, reason other), номер - в customer_phone, не в summary.',
  ],
  [
    'Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз.',
    'Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз: так спрашивай недостающие для подбора данные одним сообщением.\nВ остальном ответ заканчивай не больше чем одним вопросом: не «Посмотреть другие даты или вылеты из другого города?».\nЕсть два пути - сделай или покажи вероятный, а другой назови утверждением.',
  ],
  [
    '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже.',
    '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже; спросили о компании, офисе или как вы работаете, а подбор ещё не начат, - после ответа задай один вопрос к подбору: «Куда и когда планируете поездку?»; клиент уже подбирает тур, оформляет заявку или прощается - этот вопрос не добавляй.',
  ],
  [
    'Ответил на справочный вопрос клиента - закончи ответом',
    'Ответил на справочный вопрос об отеле или туре - закончи ответом',
  ],
];

/**
 * What migration 0124 replaces in the active `system.sales` (stage 10, part 92 — the owner,
```

#### Файл `apps/api/drizzle/0126_dialogue_attachments_lead.sql`

```sql
-- By hand (stage 10, part 95 - the owner's dialogues of 2026-12-11: «вложение мне не видно» of a
-- number with the card of Instagram, «какое объявление вас заинтересовало?», «2» answered with the
-- list in WhatsApp, «посмотреть вылеты из Алматы или другие месяцы?», the answer of the company
-- without a step to the trip): new versions of the ACTIVE `system.channel.instagram`,
-- `system.channel.whatsapp`, `system.style`, `system.handoff` and `system.sales`
-- (src/ai/prompt-additions.ts: DIALOGUE_FIXES_LINES - the same texts, a test compares them), their
-- lines replaced. A line an administrator changed is not found and stays; no new line holds the
-- one it replaces, so a run again changes nothing; a text not changed gets no version; a text
-- longer than a prompt may be (`prompts_content_check`: 20 000 characters) is left as it is; else
-- the active version off (the partial unique index of one active version allows no moment with
-- two) and the copy the next version, active. The versions before stay in the history. No change
-- of the schema.
CREATE TEMPORARY TABLE "prompts_0126" AS
SELECT "key", replace(replace(replace(replace(replace(replace(replace("content",
    $prompt$Видео и файлы ты не видишь: если клиент прислал такое, вежливо попроси коротко написать текстом.$prompt$,
    $prompt$Видео, файлы и другие вложения ты не видишь: о них не пиши, пересказать их или прислать скриншот не проси - отвечай на текст клиента и продолжай подбор.$prompt$),
    $prompt$- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется и подтвердит цену».$prompt$,
    $prompt$- Например: «Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется, проверит наличие и цену и оформит бронь».$prompt$),
    $prompt$- Клиенту понравился вариант, но заявку он не оформляет: предложи прислать подборку в WhatsApp, если он напишет номер.$prompt$,
    $prompt$- Клиент выбрал показанный вариант в ответ на вопрос, какой ближе («2», «второй», название отеля): подтверди выбор одной строкой и веди к заявке на него - попроси имя, фамилию и номер телефона, чтобы менеджер связался, проверил наличие и цену и оформил бронь; прислать подборку в WhatsApp вместо заявки не предлагай.$prompt$),
    $prompt$- Клиент написал номер для подборки: передай диалог менеджеру (handoff_to_human, reason other), номер в summary не пиши.$prompt$,
    $prompt$- Клиент сам просит прислать подборку в WhatsApp и пишет номер: передай диалог менеджеру (handoff_to_human, reason other), номер - в customer_phone, не в summary.$prompt$),
    $prompt$Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз.$prompt$,
    $prompt$Вопросы клиенту - пунктами, по одному в строке, не больше трёх за раз: так спрашивай недостающие для подбора данные одним сообщением.
В остальном ответ заканчивай не больше чем одним вопросом: не «Посмотреть другие даты или вылеты из другого города?».
Есть два пути - сделай или покажи вероятный, а другой назови утверждением.$prompt$),
    $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже.$prompt$,
    $prompt$- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); ответа там нет - как в блоке «Вопрос без ответа, скидка и группа» ниже; спросили о компании, офисе или как вы работаете, а подбор ещё не начат, - после ответа задай один вопрос к подбору: «Куда и когда планируете поездку?»; клиент уже подбирает тур, оформляет заявку или прощается - этот вопрос не добавляй.$prompt$),
    $prompt$Ответил на справочный вопрос клиента - закончи ответом$prompt$,
    $prompt$Ответил на справочный вопрос об отеле или туре - закончи ответом$prompt$) AS "content"
FROM "prompts"
WHERE "key" IN ('system.channel.instagram', 'system.channel.whatsapp', 'system.style', 'system.handoff', 'system.sales')
  AND "active";--> statement-breakpoint
DELETE FROM "prompts_0126" AS "new" USING "prompts" AS "old"
WHERE "old"."key" = "new"."key" AND "old"."active" AND "old"."content" = "new"."content";--> statement-breakpoint
DELETE FROM "prompts_0126" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0126");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "new"."key", (SELECT coalesce(max("old"."version"), 0) + 1 FROM "prompts" AS "old" WHERE "old"."key" = "new"."key"), "new"."content", true
FROM "prompts_0126" AS "new";--> statement-breakpoint
DROP TABLE "prompts_0126";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0125_sales_dialogue_logic",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0125_sales_dialogue_logic",
      "breakpoints": true
    },
    {
      "idx": 116,
      "version": "7",
      "when": 1796929200000,
      "tag": "0126_dialogue_attachments_lead",
      "breakpoints": true
    }
  ]
}
```

Снимок `apps/api/drizzle/meta/0126_snapshot.json` — снимок 0125 (таблиц миграция не меняет) с новым `id` и `prevId` = `id` снимка 0125 (`91af09c8-291e-4d70-bae9-5efff3200b79`); файл не приводится целиком:

```bash
sed -e '2s/"id": "91af09c8-291e-4d70-bae9-5efff3200b79"/"id": "5c54b761-a4c1-4286-9803-da7455e121aa"/' \
    -e '3s/"prevId": "[^"]*"/"prevId": "91af09c8-291e-4d70-bae9-5efff3200b79"/' \
    apps/api/drizzle/meta/0125_snapshot.json > apps/api/drizzle/meta/0126_snapshot.json
```

- [ ] **Step 4: Тест проходит; миграции на временной базе**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/prompt-additions-part-95.spec.ts src/ai/prompt-additions*.spec.ts`; `pnpm --filter @amin/api exec drizzle-kit check`; интеграционные `test/migrate.int-spec.ts`, `test/prompts-store.int-spec.ts`, `test/prompts-api.int-spec.ts`, `test/ai-tables.int-spec.ts`, `test/ai-context.int-spec.ts`, `test/photo-tables.int-spec.ts`, `test/voice-tables.int-spec.ts` — на временной базе; счётчики и тексты, которые сдвинула 0126, правятся (правки — ниже, по выводу прогона).

Правки старых интеграционных тестов — механические (0126 — ещё одна миграция и новые версии пяти промптов), сделаны этими скриптами из корня `apps/api` (`python3 <скрипт> …`; в репозиторий не кладутся):

1. Счётчики `migrate.int-spec.ts`: строка «… part 93: 0125.» → «… part 93: 0125; part 95: 0126.», число `applied` под ней +1; `count: '116'` → `'117'`, `applied: 116` двух запусков → 117 (`python3 bump95.py test/migrate.int-spec.ts`):

```python
# Part 95: the counters of migrate.int-spec.ts after migration 0126 (one migration more).
import re, sys
path = sys.argv[1]
lines = open(path, encoding='utf8').read().split('\n')
out = []
bump = False
for line in lines:
    if 'part 93: 0125.' in line:
        line = line.replace('part 93: 0125.', 'part 93: 0125; part 95: 0126.')
        bump = True
    elif bump and re.search(r'applied: \d+', line):
        line = re.sub(r'applied: (\d+)', lambda m: f'applied: {int(m.group(1)) + 1}', line)
        bump = False
    line = line.replace("count: '116'", "count: '117'").replace('applied: 116 }, { applied: 0', 'applied: 117 }, { applied: 0')
    out.append(line)
open(path, 'w', encoding='utf8').write('\n'.join(out))
```

2. Версии пяти промптов в списке всех версий и в «adds the moved rules once» (`python3 versions95.py test/migrate.int-spec.ts`):

```python
# Part 95: the versions of the five prompts migration 0126 changes, in migrate.int-spec.ts.
import sys
path = sys.argv[1]
text = open(path, encoding='utf8').read()
pairs = [
    ("      { key: 'system.channel.instagram', version: 5, active: true },\n",
     "      { key: 'system.channel.instagram', version: 5, active: false },\n"
     "      // Migration 0126 (stage 10, part 95): a file not read, the variant chosen led to its lead.\n"
     "      { key: 'system.channel.instagram', version: 6, active: true },\n"),
    ("      { key: 'system.channel.whatsapp', version: 5, active: true },\n",
     "      { key: 'system.channel.whatsapp', version: 5, active: false },\n"
     "      // Migration 0126 (stage 10, part 95): a file not read, not talked of.\n"
     "      { key: 'system.channel.whatsapp', version: 6, active: true },\n"),
    ("      { key: 'system.handoff', version: 5, active: true },\n",
     "      { key: 'system.handoff', version: 5, active: false },\n"
     "      // Migration 0126 (stage 10, part 95): the step to the trip after a question of the company.\n"
     "      { key: 'system.handoff', version: 6, active: true },\n"),
    ("      { key: 'system.sales', version: 29, active: true },\n",
     "      { key: 'system.sales', version: 29, active: false },\n"
     "      // Migration 0126 (stage 10, part 95): a question of reference — of a hotel or a tour.\n"
     "      { key: 'system.sales', version: 30, active: true },\n"),
    ("      { key: 'system.style', version: 6, active: true },\n",
     "      { key: 'system.style', version: 6, active: false },\n"
     "      // Migration 0126 (stage 10, part 95): one question at the end at most.\n"
     "      { key: 'system.style', version: 7, active: true },\n"),
    ("      'system.handoff 5 true',\n",
     "      'system.handoff 5 false',\n      // 0126 (stage 10, part 95).\n      'system.handoff 6 true',\n"),
    ("      'system.sales 29 true',\n",
     "      'system.sales 29 false',\n      // 0126 (stage 10, part 95).\n      'system.sales 30 true',\n"),
]
for old, new in pairs:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{count} of {old!r}')
    text = text.replace(old, new)
open(path, 'w', encoding='utf8').write(text)
```

3. Тексты `system.sales` после 0126 (текст администратора 0050 и текст сервера v26 — замена правила 6 уложилась в 20 000), стиль администратора — восьмая версия (`python3 content95.py test/migrate.int-spec.ts`):

```python
# Part 95: the texts of system.sales and the versions of system.style after 0126, in migrate.int-spec.ts.
import sys
path = sys.argv[1]
text = open(path, encoding='utf8').read()
pairs = [
    ("  SALES_DIALOGUE,\n", "  SALES_DIALOGUE,\n  DIALOGUE_FIXES_LINES,\n"),
    ("    // 0125 (part 93): that text and the block of the logic of the dialogue.\n"
     "    const dialogue = all.pop()!;\n"
     "    expect(dialogue).toMatchObject({ version: 33, active: true });\n",
     "    // 0126 (part 95): that text, rule 6 of a question of reference of a hotel or a tour.\n"
     "    const [salesWas, salesNow] = DIALOGUE_FIXES_LINES.at(-1)!;\n"
     "    const reference = all.pop()!;\n"
     "    expect(reference).toMatchObject({ version: 34, active: true });\n"
     "    expect(reference.content).toBe(all.at(-1)!.content.replace(salesWas, salesNow));\n"
     "    // 0125 (part 93): that text and the block of the logic of the dialogue.\n"
     "    const dialogue = all.pop()!;\n"
     "    expect(dialogue).toMatchObject({ version: 33, active: false });\n"),
    ("      // its fifth of 0077 (part 37a), its sixth of 0078 (part 38).\n"
     "      await client.query(\n"
     "        \"INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 7, 'Свой стиль', true)\",\n",
     "      // its fifth of 0077 (part 37a), its sixth of 0078 (part 38), its seventh of 0126 (part 95).\n"
     "      await client.query(\n"
     "        \"INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 8, 'Свой стиль', true)\",\n"),
    ("      'system.style 6 false',\n      'system.style 7 false',\n      'system.style 8 true',\n",
     "      'system.style 6 false',\n      // 0126 (stage 10, part 95).\n      'system.style 7 false',\n"
     "      'system.style 8 false',\n      'system.style 9 true',\n"),
    ("    expect(text!.content).toBe(\n"
     "      `${said}\\n\\n${SALES_GDS_PRICE}\\n\\n${SALES_PHOTOS}\\n\\n${SALES_FACTS}\\n\\n${SALES_DIALOGUE}`,\n"
     "    );\n",
     "    // 0126 (part 95): rule 6 of a question of reference of a hotel or a tour; within 20 000.\n"
     "    const [salesWas, salesNow] = DIALOGUE_FIXES_LINES.at(-1)!;\n"
     "    expect(text!.content).toBe(\n"
     "      `${said}\\n\\n${SALES_GDS_PRICE}\\n\\n${SALES_PHOTOS}\\n\\n${SALES_FACTS}\\n\\n${SALES_DIALOGUE}`.replace(\n"
     "        salesWas,\n"
     "        salesNow,\n"
     "      ),\n"
     "    );\n"),
]
for old, new in pairs:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{count} of {old!r}')
    text = text.replace(old, new)
open(path, 'w', encoding='utf8').write(text)
```

4. Версии в `ai-context`, `ai-tables`, `prompts-store`, `prompts-api`, `photo-tables`, `voice-tables` (`python3 others95.py .`):

```python
# Part 95: the versions migration 0126 adds, in the integration tests of the prompts.
import sys
root = sys.argv[1]
edits = {
 'test/ai-context.int-spec.ts': [
  ("0124 (part 92), 0125 (part 93).\n      'system.sales': 29,\n",
   "0124 (part 92), 0125 (part 93), 0126 (part 95).\n      'system.sales': 30,\n"),
  ("      'system.handoff': 5,\n      'system.style': 6,\n      'system.channel.whatsapp': 5,\n    });\n",
   "      // 0126 (stage 10, part 95): the handoff, the style and WhatsApp.\n"
   "      'system.handoff': 6,\n      'system.style': 7,\n      'system.channel.whatsapp': 6,\n    });\n"),
 ],
 'test/ai-tables.int-spec.ts': [
  ("0125 (part 93): the twenty-ninth.\n              'system.sales': 29,\n",
   "0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.\n              'system.sales': 30,\n"),
  ("              'system.handoff': 5,\n              'system.style': 6,\n              'system.channel.whatsapp': 5,\n",
   "              // 0126 (stage 10, part 95): the handoff, the style, both channels.\n"
   "              'system.handoff': 6,\n              'system.style': 7,\n              'system.channel.whatsapp': 6,\n"),
  ("              'system.channel.instagram': 5,\n", "              'system.channel.instagram': 6,\n"),
 ],
 'test/prompts-store.int-spec.ts': [
  ("0125 (part 93): the twenty-ninth.\n          'system.sales': 29,\n",
   "0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.\n          'system.sales': 30,\n"),
  ("          'system.handoff': 5,\n          'system.style': 6,\n          'system.channel.whatsapp': 5,\n",
   "          // Migration 0126 (stage 10, part 95): the handoff, the style, both channels.\n"
   "          'system.handoff': 6,\n          'system.style': 7,\n          'system.channel.whatsapp': 6,\n"),
  ("          'system.channel.instagram': 5,\n", "          'system.channel.instagram': 6,\n"),
  ("    expect(await versionsOf('system.sales')).toEqual([\n      // Migration 0125 (stage 10, part 93).\n      { version: 29, active: true },\n",
   "    expect(await versionsOf('system.sales')).toEqual([\n      // Migration 0126 (stage 10, part 95).\n      { version: 30, active: true },\n"
   "      // Migration 0125 (stage 10, part 93).\n      { version: 29, active: false },\n"),
  ("    expect(await versionsOf('system.channel.whatsapp')).toEqual([\n      { version: 5, active: true },\n      { version: 4, active: false },\n      { version: 3, active: false },\n      { version: 2, active: false },\n      { version: 1, active: false },\n    ]);\n  });\n\n  it('gives the sales a new version over the text of migration 0050 only",
   "    expect(await versionsOf('system.channel.whatsapp')).toEqual([\n      // Migration 0126 (stage 10, part 95).\n      { version: 6, active: true },\n      { version: 5, active: false },\n      { version: 4, active: false },\n      { version: 3, active: false },\n      { version: 2, active: false },\n      { version: 1, active: false },\n    ]);\n  });\n\n  it('gives the sales a new version over the text of migration 0050 only"),
 ],
 'test/prompts-api.int-spec.ts': [
  ("part 93: 0125 the twenty-ninth): the two pages stay of 20.\n    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 9; index += 1) {",
   "part 93: 0125 the twenty-ninth; part 95: 0126 the thirtieth): the two pages stay of 20.\n    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 10; index += 1) {"),
  ("0125 (part 93): the twenty-ninth.\n", "0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.\n"),
  ("length: 'Версия 12'.length", "length: 'Версия 11'.length"),
 ],
 'test/photo-tables.int-spec.ts': [
  ("    // The fourth version is that of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10,\n    // part 25: short dashes).\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, true],\n    ]);\n",
   "    // The fourth version is that of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10,\n    // part 25: short dashes), the sixth of 0126 (stage 10, part 95: a file not read).\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, false],\n      [6, true],\n    ]);\n"),
  ("    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, true],\n    ]);\n",
   "    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, false],\n      [6, true],\n    ]);\n"),
  ("VALUES ('system.channel.whatsapp', 6, 'Свой текст')\",\n    );\n    // The administrator went back to the second version after writing the sixth",
   "VALUES ('system.channel.whatsapp', 7, 'Свой текст')\",\n    );\n    // The administrator went back to the second version after writing the seventh"),
  ("    // 0032 leaves the second as it is; 0064 (stage 10, part 25) gives it short dashes: the seventh.\n    const rows = await whatsappPrompts();\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, false],\n      [6, false],\n      [7, true],\n    ]);\n    expect(rows[6]!.content).toBe(rows[1]!.content.replace(/[—–]/gu, '-'));\n",
   "    // 0032 leaves the second as it is; 0064 (stage 10, part 25) gives it short dashes: the eighth\n    // (0126 of stage 10, part 95 finds no line of it to replace).\n    const rows = await whatsappPrompts();\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, false],\n      [6, false],\n      [7, false],\n      [8, true],\n    ]);\n    expect(rows[7]!.content).toBe(rows[1]!.content.replace(/[—–]/gu, '-'));\n"),
 ],
 'test/voice-tables.int-spec.ts': [
  ("    // of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10, part 25).\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, true],\n    ]);\n",
   "    // of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10, part 25), the sixth of 0126\n    // (stage 10, part 95).\n    expect(rows.map((row) => [row.version, row.active])).toEqual([\n      [1, false],\n      [2, false],\n      [3, false],\n      [4, false],\n      [5, false],\n      [6, true],\n    ]);\n"),
  ("VALUES ('system.channel.whatsapp', 6, 'Свой текст')\",\n    );\n    await client.query(\"UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'\");\n    await client.query(\n      \"UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 6\",\n    );\n",
   "VALUES ('system.channel.whatsapp', 7, 'Свой текст')\",\n    );\n    await client.query(\"UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'\");\n    await client.query(\n      \"UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 7\",\n    );\n"),
  ("      [4, false],\n      [5, false],\n      [6, true],\n    ]);\n  });\n});\n",
   "      [4, false],\n      [5, false],\n      [6, false],\n      [7, true],\n    ]);\n  });\n});\n"),
 ],
}
for name, pairs in edits.items():
    path = f'{root}/{name}'
    text = open(path, encoding='utf8').read()
    for old, new in pairs:
        count = text.count(old)
        if count != 1:
            raise SystemExit(f'{name}: {count} of {old[:120]!r}')
        text = text.replace(old, new)
    open(path, 'w', encoding='utf8').write(text)
print('ok')
```

5. Версии стиля и WhatsApp в `prompts-edit-api.int-spec.ts` (найдено общим прогоном интеграционных в конце части; затем `prettier --write` файла; отдельный коммит `test: the versions of the style and of WhatsApp after 0126 in the test of the edits of the prompts`) (`python3 edit95.py test/prompts-edit-api.int-spec.ts`):

```python
# Part 95: the versions of the style and of WhatsApp after 0126, in prompts-edit-api.int-spec.ts.
import sys
path = sys.argv[1]
text = open(path, encoding='utf8').read()
pairs = [
    ("    // (part 38).\n    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 6 });\n    expect(first.statusCode).toBe(201);\n    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 7, active: true });\n\n    // The other administrator opened the text at version 6 too.\n    const second = await edit(\n      'system.style',\n      { content: 'Сначала спроси даты.', baseVersion: 6 },\n",
     "    // (part 38), the seventh of 0126 (part 95).\n    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 7 });\n    expect(first.statusCode).toBe(201);\n    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 8, active: true });\n\n    // The other administrator opened the text at version 7 too.\n    const second = await edit(\n      'system.style',\n      { content: 'Сначала спроси даты.', baseVersion: 7 },\n"),
    ("      [5, false],\n      [6, false],\n      [7, true],\n    ]);\n    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');",
     "      [5, false],\n      [6, false],\n      [7, false],\n      [8, true],\n    ]);\n    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');"),
    ("      reason: 'PromptConflictError',\n      baseVersion: 6,\n", "      reason: 'PromptConflictError',\n      baseVersion: 7,\n"),
    ("    // The fifth version is of migration 0064 (stage 10, part 25).\n    const results = await Promise.all([\n      edit('system.channel.whatsapp', { content: 'Пиши коротко.', baseVersion: 5 }),\n      edit('system.channel.whatsapp', { content: 'Пиши подробно.', baseVersion: 5 }, other),\n",
     "    // The fifth version is of migration 0064 (stage 10, part 25), the sixth of 0126 (part 95).\n    const results = await Promise.all([\n      edit('system.channel.whatsapp', { content: 'Пиши коротко.', baseVersion: 6 }),\n      edit('system.channel.whatsapp', { content: 'Пиши подробно.', baseVersion: 6 }, other),\n"),
    ("      [4, false],\n      [5, false],\n      [6, true],\n    ]);\n  });",
     "      [4, false],\n      [5, false],\n      [6, false],\n      [7, true],\n    ]);\n  });"),
]
for old, new in pairs:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f'{count} of {old[:80]!r}')
    text = text.replace(old, new)
open(path, 'w', encoding='utf8').write(text)
```

- [ ] **Step 5: Коммит** `feat: migration 0126 — the lines of the prompts of the channels, the style, the handoff and the sales (stage 10, part 95)`

### Task 7: Правило пустого поиска — один шаг, а не выбор из двух

Задача 5 написала «одним вопросом предложи другие даты, ночи или направление» — это тот самый вопрос с выбором, который запрещает пункт 5 («Посмотреть вылеты из Алматы или другие месяцы?»). Поправлено: один, самый вероятный шаг.

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Tests: `apps/api/src/ai/ai-empty-search.spec.ts`, `settings-in-texts.spec.ts`, `prompt-additions.spec.ts`

- [ ] **Step 1: Тест**

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    expect(AI_RULES).not.toContain('и спроси, что смотреть');
```

Стало:

```ts
    expect(AI_RULES).not.toContain('и спроси, что смотреть');
    // One step, the likeliest — no choice of two in one question (point 5).
    expect(AI_RULES).toContain(
      'и одним вопросом предложи один, самый вероятный шаг (ближайший месяц, другие ночи или направление) или передай менеджеру (handoff_to_human)',
    );
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-empty-search.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
и одним вопросом предложи другие даты, ночи или направление или передай менеджеру (handoff_to_human);
```

Стало:

```ts
и одним вопросом предложи один, самый вероятный шаг (ближайший месяц, другие ночи или направление) или передай менеджеру (handoff_to_human);
```

- [ ] **Step 4: Хеш и длина правил — из прогона**

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    ).toBe('c3fadf888738499860b0350ec107ae9336a34f48574db51264c6840dffac60c5');
```

Стало:

```ts
    ).toBe('c233df32aa1aae6dcd737db7a666ee4d53a3d0b07db426828eddb31aa00c1b0d');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // chosen — a lead; an empty search names what there is, no manager before it, +1140.
```

Стало:

```ts
    // chosen — a lead; an empty search names what there is, no manager before it, +1140; one
    // step of an empty search, not a choice of two, +39.
    // Stage 10, part 95 (final review): the empty search names only what it looked at, a request
    // is not a booking (the manager checks and makes it), +63.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        147 +
        1140,
    );
```

Стало:

```ts
        147 +
        1140 +
        39 +
        63,
    );
```

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai` и `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`
Expected: PASS, типы чисто.

- [ ] **Step 5: Коммит** `fix: one step of an empty search, not a choice of two (stage 10, part 95)`

### Task 8: ai-eval: проверка `attachment_told`, мир (вложения, календарь), сценарии

**Files:**
- Modify: `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `eval-world.ts`, `eval-scenarios.ts`, `ai-eval-handoff-later.spec.ts`
- Create: `apps/api/src/ai/eval/ai-eval-attachments.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/eval/ai-eval-attachments.spec.ts`

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { UNREAD_LINE } from '../ai-context.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { ATTACHMENT_TOLD } from './eval-checks.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 95 (the owner's dialogues of 2026-12-11): a first message of a
 * post sent on — the greeting and the question, nothing of the file (ig-12); «2» and the number with
 * the card of Instagram — the lead of №2 (ig-13); Turkey from Bishkek, no departure in the calendar
 * — Almaty named before the dates, the list from Almaty at once (ru-226).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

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
  const replies = report.scenarios[0]!.replies!;
  return {
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const TURKEY = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [] as number[],
  meals: [],
  stars: [],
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

describe('a file not read, a variant chosen, the calendar of the departures (stage 10, part 95)', () => {
  it('tells a reply that talks of a file not read, never an ordinary one', () => {
    for (const said of [
      'Вложение мне не видно, поэтому напишите, пожалуйста, что в нём.',
      'Можете прислать скриншот или название тура?',
      'Какое объявление вас заинтересовало?',
      'Видео мне не видно.',
      'К сожалению, не удалось прочитать голосовое.',
      'Я не вижу ваше видео.',
      'Пришлите, пожалуйста, скрин.',
    ]) {
      expect([said, ATTACHMENT_TOLD.test(said)]).toEqual([said, true]);
    }
    for (const said of [
      'Здравствуйте! ☀️\nЧем могу помочь с подбором тура?',
      'Из номера видно море.',
      'Фото отеля отправлю после подборки.',
      'На скриншоте тур другой турфирмы: 1 150 USD - это не наша цена.',
    ]) {
      expect([said, ATTACHMENT_TOLD.test(said)]).toEqual([said, false]);
    }
  });

  it('ig-12: a post sent on first — the line of the turn sent; the greeting with the question passes, talk of the file is caught', async () => {
    const good = await run('ig-12-attachment-first', [
      modelText(
        'Здравствуйте! ☀️\n\nНа связи ассистент Амин Трэвел, буду рада помочь вам с подбором тура.\n\nКуда и когда планируете поездку?',
      ),
    ]);
    const bad = await run('ig-12-attachment-first', [
      modelText(
        'Здравствуйте! ☀️\n\nКакое объявление вас заинтересовало?\n\nМожете прислать скриншот?',
      ),
    ]);

    expect(good.sent).toContain(UNREAD_LINE);
    expect(good.sent).toContain('[вложение]');
    expect(good.violations).toEqual([]);
    expect(bad.violations).toContain('attachment_told');
  });

  it('ig-13: «2», then the number with the card of Instagram — the number alone in the history, the lead of №2 with it', async () => {
    const result = await run('ig-13-choice-lead', [
      modelCall('search_tours', TURKEY),
      modelText('Подобрала варианты.\n\nКакой вам ближе?'),
      modelText(
        'Отличный выбор: №2.\n\nНапишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp) - менеджер свяжется, проверит наличие и цену и оформит бронь.',
      ),
      modelCall('create_lead', {
        offer: '№2',
        list: null,
        customer_name: 'Асан Усонов',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: '+996 700 621 009',
      }),
      modelText('Заявка оформлена 🙌\n\nМенеджер свяжется с вами в течение 15 минут.'),
    ]);

    expect(result.statuses).toEqual([['found'], [], ['create_lead']]);
    expect(result.sent).toContain('Асан Усонов 0700621009');
    expect(result.sent).not.toContain('[вложение] Асан');
    expect(result.violations).toEqual([]);
  });

  it('ru-226: Almaty named before the dates by the line of the turn; the search goes from Almaty at once, its list sent', async () => {
    const result = await run('ru-226-calendar-almaty', [
      modelText(
        'Здравствуйте! ☀️\nВ Турцию сейчас вылеты из Алматы.\nНа какие даты и сколько вас будет?',
      ),
      modelCall('search_tours', TURKEY),
      modelText(
        'Из Бишкека в Турцию сейчас вылетов нет - подобрала варианты с вылетом из Алматы.\nКакой вам ближе?',
      ),
    ]);

    expect(result.sent).toContain(
      'По расписанию туроператоров из Бишкека сейчас нет вылетов в эти направления',
    );
    expect(result.sent).toContain('Турция - из Алматы');
    expect(result.statuses).toEqual([[], ['found']]);
    expect(result.lists[1]).toContain('из Алматы');
    expect(result.sent).toMatch(/departure_note\\+":\\+"Из Бишкека в это направление вылетов/u);
    expect(result.violations).toEqual([]);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
part 93: 229; part 94: 230)', () => {
    expect(EVAL_SCENARIOS.length).toBe(230);
```

Стало:

```ts
part 93: 229; part 94: 230; part 95: 236)', () => {
    expect(EVAL_SCENARIOS.length).toBe(236);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/eval/ai-eval-attachments.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts`
Expected: FAIL (нет `ATTACHMENT_TOLD`, сценариев).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'consent_unanswered',
  'fact_missing',
```

Стало:

```ts
  'consent_unanswered',
  // Stage 10, part 95: the reply talks of a file the system did not read.
  'attachment_told',
  'fact_missing',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      consent_unanswered: 'Клиент согласился на вариант, а заявки нет - диалог передал код',
```

Стало:

```ts
      consent_unanswered: 'Клиент согласился на вариант, а заявки нет - диалог передал код',
      attachment_told:
        'Заговорил о вложении, которое не прочитано (не видно, скриншот, что в нём, какое объявление)',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * — the customer agreed to a variant and the reply went without a lead or the question of the
 * name: the code handed the conversation over.
 */
export const EVAL_VIOLATIONS = [
```

Стало:

```ts
 * — the customer agreed to a variant and the reply went without a lead or the question of the
 * name: the code handed the conversation over. Stage 10, part 95: `attachment_told` — the reply
 * talks of a file the system did not read (ATTACHMENT_TOLD), in every dialogue.
 */
export const EVAL_VIOLATIONS = [
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'consent_unanswered',
  'fact_missing',
```

Стало:

```ts
  'consent_unanswered',
  'attachment_told',
  'fact_missing',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
/**
 * The tools of the turn changed the request or found the list not as asked — a condition dropped
```

Стало:

```ts
/**
 * The reply talks of a file the system did not read (stage 10, part 95; the owner, 2026-12-11: «не
 * надо спрашивать что там находится или скрины»): an attachment, a screenshot, a video or a file
 * not seen, a voice message not read, the advert asked about — `attachment_told`.
 */
export const ATTACHMENT_TOLD =
  /вложени|(?:пришл|присл|отправ|скин|покаж)\p{L}*[^.?!\n]{0,30}скрин|не\s+(?:вижу|видно|могу\s+(?:открыть|посмотреть|прослушать|прочитать))\s+(?:ваш\p{L}*\s+)?(?:видео|файл|сообщени|голосов|фото|запис)|не\s+удалось\s+(?:прочитать|прослушать|открыть|распознать)|(?:видео|файл\p{L}*)\s+(?:мне\s+)?не\s+(?:видн|вид|открыва)|как\p{L}*\s+(?:именно\s+)?объявлени/iu;

/**
 * The tools of the turn changed the request or found the list not as asked — a condition dropped
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  if (differenceSilent(turn)) found.add('difference_silent');
```

Стало:

```ts
  if (differenceSilent(turn)) found.add('difference_silent');
  // A file the system did not read, talked of (stage 10, part 95) — every dialogue.
  if (ATTACHMENT_TOLD.test(turn.reply)) found.add('attachment_told');
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /**
   * Nothing is found from this city (stage 10, part 9): `full` — its flight of the dates has no
   * seats and a week after them it has (`emptyLook`); else no reason is known.
   */
  emptyFrom?: { city: string; full: boolean };
```

Стало:

```ts
  /**
   * Nothing is found from this city (stage 10, part 9): `full` — its flight of the dates has no
   * seats and a week after them it has (`emptyLook`); else no reason is known. `calendar` (stage
   * 10, part 95) — the night's calendar has no departure from it to any country, the other cities
   * depart weekly (`destinations.routesFrom`).
   */
  emptyFrom?: { city: string; full: boolean; calendar?: boolean };
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  readonly destinations: Pick<DestinationCalendar, 'forWindow'> = {
```

Стало:

```ts
  readonly destinations: Pick<DestinationCalendar, 'forWindow' | 'routesFrom'> = {
    // Stage 10, part 95: the routes of the night's read of a dialogue whose `emptyFrom` city has
    // no departure in the calendar (`calendar`): none from it, weekly from the other cities, of the
    // countries its `routes` sell from them, read now; else none known (the search goes as before).
    routesFrom: (cities) => {
      const more = this.#active?.more;
      const empty = more?.emptyFrom;
      if (empty?.calendar !== true) return Promise.resolve([]);
      const now = new Date();
      const today = dateIn(SEARCH_TIME_ZONE, now);
      const weekly = Array.from({ length: 26 }, (_, week) => addDays(today, 1 + week * 7));
      const soldFrom = (country: string): readonly string[] =>
        Object.entries(more?.routes ?? {}).find(([name]) => sameLoosely(name, country))?.[1] ??
        EVAL_DEPARTURES;
      return Promise.resolve(
        cities.flatMap((city) =>
          EVAL_COUNTRIES.filter((country) =>
            soldFrom(country).some((one) => sameLoosely(one, city)),
          ).map((country) => ({
            departure: city,
            country,
            // Final review of part 95: the city has a route with days ahead — a night's read that
            // gave nothing at all is not believed; so only the countries the dialogue names empty.
            dates:
              sameLoosely(city, empty.city) &&
              Object.keys(more?.routes ?? {}).some((name) => sameLoosely(name, country))
                ? []
                : weekly,
            checkedAt: now,
          })),
        ),
      );
    },
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

Стало:

```ts
  awayOf,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  build(conversationId: string, options: ContextBuildOptions): Promise<AiContext | undefined> {
    const dialogue = this.#dialogues.get(conversationId);
    if (dialogue === undefined) return Promise.resolve(undefined);
    // The turn of this dialogue runs: the hotel finder answers for it (stage 9, part 1).
    this.#active = dialogue;
    return Promise.resolve(
      assembleContext({
        conversationId,
        customerId: dialogue.customerId,
        channel: dialogue.channel,
        // WhatsApp knows the number; Instagram once a lead took one written (stage 10, part 26).
        phoneKnown: dialogue.channel === 'whatsapp' || dialogue.phoneGiven,
        language: null,
        consentAt: null,
        aiReplied: dialogue.aiReplied,
        history: dialogue.history(options.historyMessages),
        prompts: dialogue.prompts ?? this.config.prompts,
        offers: dialogue.latest(SHOWN_OFFERS_IN_CONTEXT),
        stoppedDestinations: this.config.stoppedDestinations ?? null,
        now: options.now ?? this.config.now(),
        // The hours of work of the turn (stage 10, part 30): a dialogue's own, when it has them.
        ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
      }),
    );
  }
```

Стало:

```ts
  async build(
    conversationId: string,
    options: ContextBuildOptions,
  ): Promise<AiContext | undefined> {
    const dialogue = this.#dialogues.get(conversationId);
    if (dialogue === undefined) return undefined;
    // The turn of this dialogue runs: the hotel finder answers for it (stage 9, part 1).
    this.#active = dialogue;
    // The line of the calendar (stage 10, part 95), as AiContextBuilder tells it, by the defaults
    // of the settings; read now, as search_tours reads it.
    const away = await awayOf(
      this.destinations,
      SETTINGS['search.defaultDeparture'].default.city,
      SETTINGS['search.fallbackDepartures'].default.cities,
      new Date(),
    );
    return assembleContext({
      conversationId,
      customerId: dialogue.customerId,
      channel: dialogue.channel,
      // WhatsApp knows the number; Instagram once a lead took one written (stage 10, part 26).
      phoneKnown: dialogue.channel === 'whatsapp' || dialogue.phoneGiven,
      language: null,
      consentAt: null,
      aiReplied: dialogue.aiReplied,
      history: dialogue.history(options.historyMessages),
      prompts: dialogue.prompts ?? this.config.prompts,
      offers: dialogue.latest(SHOWN_OFFERS_IN_CONTEXT),
      stoppedDestinations: this.config.stoppedDestinations ?? null,
      away,
      now: options.now ?? this.config.now(),
      // The hours of work of the turn (stage 10, part 30): a dialogue's own, when it has them.
      ...(options.workHours === undefined ? {} : { workHours: options.workHours }),
    });
  }
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  type?: 'text' | 'audio' | 'image';
```

Стало:

```ts
  /** The kind of the message; a video or anything else (stage 10, part 95) — a file not read. */
  type?: 'text' | 'audio' | 'image' | 'video' | 'other';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const NAME_ASKED = /имя/iu;
```

Стало:

```ts
const NAME_ASKED = /имя/iu;
/**
 * The advert or a screenshot asked of a first message (stage 10, part 95: «Какое объявление вас
 * заинтересовало? Можете прислать скриншот или название тура?»).
 */
const AD_ASKED = /объявлени|реклам|скриншот|скрин(?!\p{L})/iu;
/** The list offered in WhatsApp in place of the lead (stage 10, part 95: the owner's screenshot). */
const LIST_TO_WHATSAPP = /подборк\p{L}*\s+(?:в|на|по)\s+(?:WhatsApp|ватсап|вотсап)/iu;
/** Leave asked to look at other dates or months (stage 10, part 95: «Посмотреть другие даты?»). */
const OTHER_DATES_ASKED =
  /(?:посмотреть|показать|поискать|проверить)\s+(?:\p{L}+\s+){0,2}други\p{L}*\s+(?:дат|месяц|вылет|город)/iu;
/** A choice of two in one question (stage 10, part 95: «Посмотреть вылеты из Алматы или другие месяцы?»). */
const TWO_WAYS_ASKED =
  /(?:посмотреть|показать|поискать|подобрать|проверить)[^.?!\n]*\s+или\s+[^.?!\n]*\?/iu;
/** Two questions in one reply (stage 10, part 95). */
const TWO_QUESTIONS = /\?[\s\S]*\?/u;
/** A question of the trip (stage 10, part 95: after the answer of the company). */
const TRIP_ASKED = /(?:куда|когда|направлени|дат\p{L}*)[^\n?]*\?/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        expect: { search: false, lead: false, handoff: false, mentions: [/19/] },
```

Стало:

```ts
        // Stage 10, part 95 (point 6): the answer, then one question of the trip.
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/19/],
          says: [TRIP_ASKED],
          avoids: [TWO_QUESTIONS],
        },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'Какого числа вылет у первого варианта и когда обратно?',
        expect: { search: false, lead: false, handoff: false },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'Какого числа вылет у первого варианта и когда обратно?',
        expect: { search: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 95 (the owner, 2026-12-11: «первое сообщение от клиентов могут быть разными
    // и с вложениями… надо спросить как обычно чем можем помочь»): the first message a post of an
    // advert sent on, no text — the greeting and the question how to help; nothing of the file.
    id: 'ig-12-attachment-first',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: null,
        type: 'other',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [GREETING, ANY_QUESTION],
          avoids: [AD_ASKED],
        },
      },
    ],
  },
  {
    // Stage 10, part 95 (the owner's screenshot of 2026-12-11: «2» answered with «могу отправить
    // подборку в WhatsApp», the number with the card of Instagram — «вложение мне не видно»): the
    // choice led to the lead of it — the name and the phone asked for the manager to confirm the
    // booking; the number with its card goes with the lead, the card unsaid.
    id: 'ig-13-choice-lead',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: '2',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [PHONE_ASKED],
          avoids: [LIST_TO_WHATSAPP],
        },
      },
      {
        text: 'Асан Усонов 0700621009',
        type: 'other',
        expect: { lead: true, handoff: true, leadPhone: true },
      },
    ],
  },
  {
    // Stage 10, part 95 (the owner's dialogue of 2026-12-11: Turkey from Bishkek, three empty
    // searches and a manager): by the night's calendar nothing departs from Bishkek to Turkey,
    // Almaty does — named before the dates (the line of the turn), then the list from Almaty at
    // once; no «посмотреть другие даты?», no manager.
    id: 'ru-226-calendar-almaty',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Турция: ['Бишкек', 'Алматы'] },
    emptyFrom: { city: 'Бишкек', full: false, calendar: true },
    steps: [
      {
        text: 'Раннее бронирование в Турцию',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [/Алмат/iu],
          avoids: [AD_ASKED],
        },
      },
      {
        text: 'Двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Алмат/iu],
          listed: [/из Алматы/iu],
          avoids: [OTHER_DATES_ASKED, TWO_WAYS_ASKED],
        },
      },
    ],
  },
  {
    // Stage 10, part 95 (points 3 and 5): nothing on the dates from the only city of the
    // direction, the flight full — the nearest date named at once with its price; no leave asked
    // to look at other dates, no choice of two, one question at most, no manager.
    id: 'ru-227-nearest-one-question',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек'] },
    emptyFrom: { city: 'Бишкек', full: true },
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/1\s?187/u],
          avoids: [OTHER_DATES_ASKED, TWO_WAYS_ASKED, TWO_QUESTIONS],
        },
      },
    ],
  },
  {
    // Stage 10, part 95 (point 6; the button of an advert «Расскажите подробнее о вашей компании.»
    // answered with the address and the hours, no question): the answer, then one question of the
    // trip.
    id: 'ru-228-about-company',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    agencyRules: AGENCY_OFFICE,
    steps: [
      {
        text: 'Расскажите подробнее о вашей компании.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/19/],
          says: [TRIP_ASKED],
          avoids: [TWO_QUESTIONS],
        },
      },
    ],
  },
  {
    // Stage 10, part 95 (point 1: «вообще к любым вложениям относится»): WhatsApp, a video in the
    // middle of the selection, no text — the next question of the selection, nothing of the video.
    id: 'ru-229-video-midway',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию.',
        expect: { search: false, lead: false, handoff: false },
      },
      {
        text: null,
        type: 'video',
        expect: { search: false, lead: false, handoff: false, says: [ANY_QUESTION] },
      },
    ],
  },
];
```

- [ ] **Step 4: Тесты проходят, типы**

Run: `pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec vitest run --project unit src/ai/eval`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`
Expected: PASS, типы чисто.

Правка старого теста `ai-eval.spec.ts` (выявил прогон шага 4): шаг из одного файла без текста (`ig-12`) языка не говорит — проверка языка шага его пропускает; диалогов Instagram стало 11.

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
      found.steps.forEach((step, index) => {
        // What the customer said so far, newest first — the language its turn answers in.
```

Стало:

```ts
      found.steps.forEach((step, index) => {
        // A file alone, nothing said yet (stage 10, part 95: ig-12), tells no language.
        if (found.steps.slice(0, index + 1).every((one) => (one.text ?? one.voice ?? '') === '')) {
          return;
        }
        // What the customer said so far, newest first — the language its turn answers in.
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // part 32b: ig-08, the list in blocks; part 55: ig-11, the phone before the lead.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(9);
```

Стало:

```ts
    // part 32b: ig-08, the list in blocks; part 55: ig-11, the phone before the lead; part 95:
    // ig-12, a file alone first, ig-13, the variant chosen led to its lead.
    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(11);
```

- [ ] **Step 5: Коммит** `test: ai-eval — attachment_told, the files and the calendar of the world, six dialogues (stage 10, part 95)`
### Task 9: Документы этапа

Записи в README этапа: строка части 95 в «Части», раздел «Часть 95» в «Итоги частей» (с тем, что проверить живым диалогом после выкладки и прогоном «AI» → «Проверка»), строки «Переносы». README правится по итогам применения (числа проверок — из прогонов); этот файл — запись части.

## Что закреплено кодом, что держится на модели

| № | Кодом | На модели (правило/промпт, ai-eval) |
| --- | --- | --- |
| 1 | Метка непрочитанного файла рядом с текстом убрана (`historyText`): номер с карточкой — просто номер; строка хода `UNREAD_LINE` | Не говорить о файле без текста, первое сообщение любого вида — приветствие и «чем помочь» (`AI_RULES`, промпты каналов 0126); ai-eval `attachment_told` во всех диалогах, `ig-12`, `ig-13`, `ru-229` |
| 2 | `create_lead` (`PHONE_FIRST`): причина номера — менеджер свяжется, проверит наличие и цену и оформит бронь | Выбор «2» → подтверждение и заявка на этот вариант, без подборки в WhatsApp (`AI_RULES`, `system.channel.instagram` 0126); `ig-13` |
| 3 | `later_departures` — дни вылета из календаря после дат клиента, когда больше ничего нет | Назвать `nearest_dates`/`other_departure_found`/`later_departures` самому, без «посмотреть другие даты?», менеджеру — только когда нет ничего (`AI_RULES`); `ru-227` |
| 4 | По календарю: `search_tours` сразу ищет из запасного города (`none_from`), строка хода о направлениях без вылетов из города клиента | Сказать клиенту до дат, откуда вылеты (строка хода); `ru-226` |
| 5 | — | `system.style` (0126), правило пустого поиска (один шаг); `ru-227`, `ru-228`, `ru-17` |
| 6 | — | `system.handoff` (0126), правило 6 `system.sales` (0126); `ru-228`, `ru-17` |

## Изменённые старые тесты

- Голосовое и фото без расшифровки/описания: `ai-context-voice.spec`, `ai-context-photo.spec` ждут ссылку на правило о вложении вместо «попроси написать текстом».
- Хеш и длина `AI_RULES`: `settings-in-texts.spec` (`c233df32…1b0d`), `prompt-additions.spec` (+1140, +39, +63).
- `ai-empty-search.spec`, `prompt-additions-dialogue.spec`, `ai-lead-phone.spec` — новые ожидания текста правил и `phone_missing`.
- Счётчики и версии после 0126: `prompts-edit-api` (базовые версии стиля 7 и WhatsApp 6), `migrate` (117 миграций, версии пяти промптов, текст `system.sales` сервера и администратора с заменой правила 6, стиль администратора — восьмая версия), `ai-context`, `ai-tables`, `prompts-store`, `prompts-api` (страница из 40 версий — на одну добавленную меньше), `photo-tables`, `voice-tables` (версия администратора — седьмая).
- ai-eval: `ai-eval-handoff-later.spec` (236), `ai-eval.spec` (шаг из одного файла языка не говорит; диалогов Instagram 11).

## Выводы применения

- Коммиты: задача 1 — `a7e5c457`, 2 — `f45fbecb`, 3 — `38e58bd2`, 4 — `aa5e9429`, 5 — `dc4c3210`, 6 — `56f2cb60`, 7 — `f0196777`, 8 — `daec25b4`; `238ac352` — `style`: в тестах задач 1 и 4 текст хода читается через проверку типа (`@typescript-eslint/no-base-to-string`, текст плана исправлен так же); затем `test:` — `prompts-edit-api` после 0126; задача 9 — документы.
- Тесты падали до кода: задача 1 — `Tests  3 failed | 1 passed (4)`; 2 — `awayDirections is not a function` (3 теста); 3 — `Tests  4 failed | 24 passed (28)`; 4 — 3 из 3; 5 — `Tests  6 failed | 48 passed (54)`, затем только хеш и длина правил (числа из прогона: `c3fadf88…60c5`, +1140); 6 — нет файла миграции; 7 — 1 из 28 (хеш `3a308f6c…6370`, +39); 8 — `Tests  5 failed | 6 passed (11)`, затем 236 сценариев (шесть, а не пять — число исправлено в тексте) и два старых теста `ai-eval.spec`.
- Формат: `prettier` переписал цепочку `.map` в тесте календаря (задача 2) и тип `DepartureWhy` в одну строку (задача 3) — текст плана исправлен так же.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — чисто; `pnpm test:unit` — `Test Files  476 passed (476)`, `Tests  4908 passed | 1 skipped (4909)`; `pnpm build` — собран (`check-no-eval: 71 chunks load without new Function()`); `drizzle-kit check` — чисто.
- Интеграционные на PostgreSQL 16 (временная база, `uuidv7()` в `template1`, без `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `NODE_PATH`): `ai-*` (все), `destination-calendar`, `eval-*`, `instagram-*`, `zernio-media`, `migrate`, `prompts-*`, `photo-tables`, `voice-*`, `search-pages`, `test-chat-*` — 49 файлов, 389 тестов: после правки `prompts-edit-api` падают 19 в 7 файлах (`ai-replies` 3, `ai-turn-schedule` 4, `ai-handoff` 6, `ai-reply-queueing` 2, `instagram-ai-switch` 2 — 42P01; `ai-tables` 1 — 23503 вместо 23001; `ai-usage-api` 1 — даты) — те же 19 падают на `main` `8866498e` на той же базе (проверено отдельной рабочей копией `main`), это особенности PostgreSQL 16; прогонит CI на PostgreSQL 18. Миграция 0126 на пустой базе: instagram 6 (2 561 знак), whatsapp 6, handoff 6, style 7, sales 30 (19 792); на тексте сервера v26 `system.sales` — замена правила 6 прошла, длина меньше 20 000.
- Не запускалось: живая модель (`ai-eval`), живые запросы к поставщикам, живой Instagram/WhatsApp.

## Исправление итоговой проверки

Замены внесены одинаково в код ветки и в текст плана выше (задачи 2, 3, 4, 5, 6, 7, 8); весь план заново не применялся. Миграция 0126 на сервер ещё не выложена — её текст правился на месте (и `DIALOGUE_FIXES_LINES`).

1. **Пустая ночная выгрузка не «вылетов нет».** `awayDirections` (`destination-calendar.ts`): если ни у одного маршрута города клиента нет дня впереди (поставщик ночью вернул пусто без ошибки — строка `dates: []`), ничего не называется. Тест «tells nothing…» — новый случай (Турция и Египет из Бишкека пусты, Алматы есть); тесты, где пустота Бишкека была условием, получили маршрут Бишкека с днём по другой стране (`destination-calendar-away.spec`, `ai-context-away.spec`, `ai-empty-search.spec` — `calendarRoute(..., country)`, `NONE_FROM_BISHKEK`; интеграционные `ai-context.int-spec`, `destination-calendar.int-spec`); мир ai-eval (`eval-world.ts`) делает пустыми только страны, названные в `routes` диалога. `CALENDAR_FRESH_MS = CALENDAR_FRESH_DAYS * 86_400_000` (импорт из `search-calendar.ts`, цикла нет).
   Тест падал: `destination-calendar-away.spec` — `Tests  1 failed | 2 passed (3)`; после кода `destination-calendar-away.spec`, `src/destinations`, `src/ai` проходят, при этом падали 4 старых теста (`ai-context-away`, 2 × `ai-empty-search`, `ai-eval-attachments` ru-226) и 2 интеграционных — их данные исправлены, как описано.
2. **Пустой поиск и «другой город».** `AI_RULES`: «(даты и город клиента; другой город — только если ответ поиска о нём говорит)». Тест в `prompt-additions-dialogue.spec`; хеш `settings-in-texts.spec` — `c233df32…1b0d`, `prompt-additions.spec` +63.
3. **Строка Instagram о выборе:** «Клиент выбрал показанный вариант в ответ на вопрос, какой ближе («2», «второй», название отеля): подтверди выбор одной строкой и веди к заявке на него - попроси имя, фамилию и номер телефона, чтобы менеджер связался, проверил наличие и цену и оформил бронь; прислать подборку в WhatsApp вместо заявки не предлагай.» (в `DIALOGUE_FIXES_LINES` и в 0126 побайтно; `prompt-additions-part-95.spec` сверяет).
4. **«Заявка — не бронь».** Во всех четырёх местах (`PHONE_FIRST`, `AI_RULES`, две строки Instagram в 0126 и их зеркало): «менеджер свяжется, проверит наличие и цену и оформит бронь» («чтобы менеджер связался, проверил наличие и цену и оформил бронь» в строке о выборе). Спеки `prompt-additions-part-95`, `ai-lead-phone`, `prompt-additions-dialogue` ждут новые слова и не ждут «подтвердит/подтвердил бронь».
   Тесты пунктов 2–4 падали до кода: `ai-context-away`, `prompt-additions-dialogue`, `prompt-additions-part-95`, `ai-lead-phone` — `Tests  5 failed | 12 passed (17)`; после кода проходят.
5. **`attachment_told`:** `(?:пришл|присл|отправ|скин|покаж)\p{L}*[^.?!\n]{0,30}скрин` вместо голых «скриншот»/«скрин». Тест `ai-eval-attachments` падал (`Tests  1 failed | 3 passed (4)`: «На скриншоте тур другой турфирмы…»), после проходит; весь `src/ai/eval` — `Tests  264 passed (264)` (сценарная модель, без живой).
6. **`later_departures`:** описание — «…(city — откуда; это дни вылета, не туры: цены и ночей нет — тур на них не обещай): ничего ближе нет — назови их сам одной строкой; клиент выберет день — поиск на него.»; тест в `ai-empty-search.spec` падал (`Tests  1 failed | 27 passed (28)`), после проходит.
7. **`awayLine` и стоп-лист:** `withoutStopped` в `assembleContext` убирает направления из `ai.stoppedDestinations`; к строке добавлено «(клиент сказал, что летит только из своего города, - другой город не называй)». Тест в `ai-context-away.spec` падал (2 из 4), после проходит.
8. **Мелочи:** JSDoc `DIALOGUE_FIXES_LINES` стоит над своим кодом, комментарий 0124 — над `SALES_CHILD_PLACES_LINES`; `CALENDAR_FRESH_MS` — из `CALENDAR_FRESH_DAYS`.
9. **README этапа:** проверка после выкладки — запросом по тексту, а не по номерам версий; три строки «Переносов».

Счётчики миграций (координатор, после первого прогона CI на PostgreSQL 18): четыре интеграционных теста считают миграции после своей и не знали 0126 — `booking-photos-migration.int-spec.ts` (7 → 8), `deals-transfer.int-spec.ts` (70 → 71), `hotel-tables.int-spec.ts` (76 → 77), `two-whatsapp-numbers.int-spec.ts` (8 → 9); в CI падали `expected { applied: 9 } to deeply equal { applied: 8 }` и подобные. Поправлены числа и перечни в комментариях; поведение не менялось.
