# Этап 10, часть 100 — экскурсионные туры: сначала даты, потом афиши; бот не обещает файл, которого не отправляет

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **простая — правила и поведение инструментов бота** (без миграции) — шаг 1 → слияние.

**Источник.** Живой диалог владельца в WhatsApp 13.12.2026: «Сколько стоят туры в турцию?» → вопрос о виде отдыха → «Экскурсии» → бот сразу прислал три новогодние афиши (без фото) и «Есть также даты на январь-март. Какой тур и какие даты вам интересны?» → «Январь 2е» → афиши января–марта → … → «И есть ли у вас подробная информация?» → описание тура → «А есть документ?», «С подселением» → «Отправляю подробную программу тура в PDF.\n\nПодселение учла.» — PDF не пришёл → «И фото есть?» → «Наличие фото тура уточнит менеджер.» Слова владельца: «2 проблемы: отправляет сразу про Новый год не узнав дату. Также не отправляет фото туров и документы. Почему так?» Загружены ли на сервере фото афиш и PDF — неизвестно (доступа к серверу нет); оба исхода должны обрабатываться правильно.

**Откуда код.** Текст написан сразу с кодом по `main` `7684e63a` (последняя часть в `main` — 99); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `7684e63a`), задача за задачей (`apply-plan.mjs`), коммит на задачу.

## Что выяснено (код `main` `7684e63a`)

**Почему афиши ушли сразу, без дат.** `search_excursion_tours` (`apps/api/src/ai/ai-tools.ts`, `#searchExcursionTours`, стр. 6855–6926) при `date_from = date_to = null` строит окно `null`, `datesShown(dates, null)` даёт ближайшие даты (`excursion-tours-for-ai.ts`, стр. 136–152), а `posterOf` (`excursion-posters.ts`, стр. 57–68) берёт афишу первой показываемой даты — в декабре это новогодние афиши. Так задумано в части 99 (решение 5: «не назвал — ближайшая будущая дата… сейчас (декабрь) без дат клиент получит новогодние афиши»); вопроса о датах до афиш не было ни в коде, ни в правилах. В диалоге модель на «Экскурсии» вызвала инструмент без дат — и ушли афиши.

**Почему PDF не пришёл, а бот написал «Отправляю … в PDF».**

1. `get_excursion_tour` (`ai-tools.ts`, стр. 6930–6967): если у тура нет PDF (`programFile = null`: менеджер не загрузил файл, или у сервера нет `DOMAIN` — `excursion-tours.ts`, стр. 143–160, `served`), `programOf` даёт `none`, и ответ инструмента **не содержит** `program_pdf` вовсе (`...(program.status === 'none' ? {} : { program_pdf: … })`), а текст `EXCURSION_DETAILS_FILES` (стр. 1312–1313), который модель получает, потому что у тура есть «Важно знать» (миграция 0130), описывает только `sent_now`, `sent_before`, `not_in_instagram`. Модели никто не сказал, что файла нет, а проверки ответа на обещание файла не было — «Отправляю подробную программу тура в PDF» ушло как есть. Фото — так же: у афиши без фото модель не знала, что фото нет. Правило `AI_RULES` части 97 «Файлы и картинки туров не отправляй.» (`ai-context.ts`, стр. 158) после части 99 устарело и о том, когда можно говорить «отправляю», ничего не говорит.
2. **При загруженном PDF** документ уходит так: `programOf` → `ToolOutcome.files` → `AiTurn` собирает `files` хода (стр. 499) → `AiTurnReply.files` → `AiReplies.#queue` (`ai-replies.ts`, стр. 259–260) → `OutgoingMessages.queueReply`: сообщение `type: 'document'` с вложением `linked` после ответа (`outgoing-messages.ts`, стр. 274–286) → `MessageSender` берёт адрес вложения (`message-sender.ts`, стр. 526–553) → `WahaGateway` `POST /api/sendFile` (`waha-gateway.ts`, стр. 152–164). Фото афиш — тем же путём частью списка (`#queueList`, стр. 316–322, `image` → `sendImage`). Обрыва в этом пути при загруженном файле и заданном `DOMAIN` не найдено. Документ при `sent_now` не уходит только когда: (а) ход **вытеснен** — клиент написал ещё раз, пока бот думал (`outcome: 'superseded'`, `ai-replies.ts`, стр. 296): ни ответ, ни список, ни файлы не ставятся, ход начинается заново, и новый проход отправит PDF, только если модель снова вызовет `get_excursion_tour` — в диалоге владельца «А есть документ?» и «С подселением» пришли подряд, и ответ на оба — признак именно такого второго прохода; если модель в нём не вызвала инструмент, а написала «Отправляю PDF», файла не было (это и ловит новая проверка ответа); (б) Instagram (`not_in_instagram`, решение части 99); (в) канал не смог забрать файл — сообщение `failed`; (г) `DOMAIN` не задан или `localhost` — тогда у туров нет ни фото, ни PDF (как у фото отелей).
3. **Фото афиш в WhatsApp** при загруженных файлах: `#withFiles` кладёт фото в афишу, `excursionPosterList` ставит их после текста афиши (`files`, `after`), `#queueList` пишет сообщения `image` между частями списка, `filesForChannel` пропускает фото во все каналы. Обрыва нет; в диалоге владельца афиши без фото — значит, у афиш нет загруженных фото (или нет `DOMAIN`). Менеджер этого не видел: список туров в админке о файлах ничего не говорит (подсказка «Фото нет — клиент получит только текст» есть только в окне тура).
4. **Несостоявшаяся отправка вложения** уже видна менеджеру там же, где прочие: в «Диалогах» сообщение `failed` — «⚠ не отправлено» с причиной (`message-item.tsx`, стр. 271–284), вложение `failed` — своей пометкой (стр. 157). `ExcursionTours.sent` не считает `failed` отправленным — такой файл уйдёт снова при следующем случае. Здесь ничего не меняется.

### Новые сведения с сервера во время части (координатор, 13.12.2026)

Владелец загрузил в админке все фото афиш и PDF и проверил в том же диалоге WhatsApp: **PDF приходит** («Стамбул - Каппадокия - программа.pdf» с подписью, затем «Бест-комби - программа.pdf») — значит, `sendFile`, `DOMAIN` и публичная отдача файлов работают; **фото афиш не приходят** («Отправляет теперь документ а фото нет»). Две ситуации и их причины по коду `main` `7684e63a`:

- **«Отправь документ и фото»** → «Отправляю программу тура в PDF. Фото тура отправить не могу.» + PDF. Модель вызвала `get_excursion_tour` (PDF — `sent_now`, ушёл). Отправить фото этим инструментом было нельзя: он шлёт только PDF (`ai-tools.ts`, стр. 6950–6966); путь к фото был один — `search_excursion_tours` с `send_again`, а его поле описано как «клиент сам просит прислать афишу или программу ещё раз» (стр. 1247–1252). О фото афиш модель не знала ничего: `posterForAi` (`excursion-tours-for-ai.ts`, стр. 328–335) не говорит, есть ли у афиши фото, текст `EXCURSION_DETAILS_FILES` о фото молчит, а правило `AI_RULES` части 97 прямо говорило «Файлы и картинки туров не отправляй.» (`ai-context.ts`, стр. 158) — отсюда «Фото тура отправить не могу».
- **«В турцию» → «Экскурсии», «Комби», «На 4взр»** (обсуждалось 2 января) → текст о «Бест-комби» и PDF, без афиши января–марта с фото, хотя в диалоге её не было. На «Комби» модель вызвала `get_excursion_tour` — он афиш не шлёт вовсе; `search_excursion_tours` вызван не был. Если бы был — афиши двух других туров, показанные раньше текстом без фото, ушли бы снова целиком: у афиши с фото «уже отправлена» решалось только по адресу фото (`posterSentBefore`, `excursion-posters.ts`, стр. 143–152), текст повторился бы вместе с фото.
- **Путь фото в WhatsApp** — тот же, что у фото отелей и у PDF до шлюза: сообщение `image` с вложением `linked` (`#queueList`/`#insertFile`, `outgoing-messages.ts`, стр. 306–347, 379–412) → `MessageSender` (`message.type === 'image'` → `outgoing.image`, `message-sender.ts`, стр. 526–553) → `WahaGateway.send` → `POST /api/sendImage` с `file: { mimetype, url, filename: 'photo.jpg' }` (`waha-client.ts`, стр. 376–392). Отличие от PDF — только конечная точка WAHA (`sendImage` против `sendFile`) и постоянное имя `photo.jpg`; этим же путём в работе уходят фото отелей, владелец грузил JPEG. Обрыва, из-за которого загруженное фото не ушло бы, нет: в обеих ситуациях фото не ставились в отправку вовсе (не было вызова, который их шлёт). Риск остаётся для PNG/WebP (имя `photo.jpg` при другом типе) — не проверялся вживую.

## Решения автора (владелец их прочитает)

1. **Сначала даты, кодом.** `search_excursion_tours` без дат клиента не отправляет ни афиш, ни списка и отвечает `dates_unknown`: `periods` — названия афиш туров страны с первой и последней датой, которые они держат («Новогодняя дата»: 25.12.2026 - 28.12.2026; одноимённые афиши разных туров — один период), `months` — месяцы всех будущих дат («январь 2027»), и указание: одним вопросом спросить, на какие даты клиент смотрит, назвав периоды (обязательно слова «на какие даты»), без цен и без перечисления туров. Ответ датой, месяцем («в январе» — весь месяц), праздником («на Новый год» — 20.12–05.01), сезоном («зимой» — 01.12–конец февраля) — инструмент с `date_from`/`date_to` (описания полей); «любые», «всё равно», «ближайшие», «покажите все» — с новым поздним полем `any_dates: true` (в конце схемы, `lateFields`, как `send_again` части 99): афиши ближайших дат, как раньше.
2. **Без зацикливания.** Контекст хода (`assembleContext`) отмечает `excursionDatesAsked`, если в истории после того, как клиент обратился к экскурсионным турам (слова «экскурси…», «по городам», «групповой тур», название тура) или бот показал туры, есть ответ бота с вопросом о датах («на какие даты», «какие даты вам удобны», «когда планируете», «в каком месяце», «кайсы даталарга», «качан»; в сообщении есть «?»). Вопрос о виде отдыха части 97 (в одном предложении «экскурси…», «отел…/мор…» и «или») не считается, даже если в нём спрошены даты: ответ «Экскурсии» на него не ответ о датах. Вопрос о датах для отелей до выбора экскурсий не считается. С отметкой `search_excursion_tours` без дат не останавливается — уходят афиши ближайших дат всех туров страны (инструмент ищет по стране, не по туру; тур, который клиент назвал, модель смотрит через `get_excursion_tour`). Отметка — по тексту истории, как «вопрос о виде отдыха задан» части 97 (`restKindKnown`), поэтому работает и в тестовом чате, и в `ai-eval`.
3. **Даты сразу — афиши сразу**: «экскурсионный на 2 января» — модель передаёт дату, вопроса нет.
4. **Тур назван без дат** («расскажите про Бест-комби») — `get_excursion_tour` как раньше: программа, даты с ценой «от», «Важно знать», афиши (период, сведения) — и PDF по правилам части 99; афиш он не шлёт и не слал. В его указании добавлено: афиши уходят только через `search_excursion_tours` с датами клиента; дат клиент не называл — спросить, на какие даты смотрит.
5. **Файл не обещается, если не уходит.** `get_excursion_tour` всегда называет `program_pdf` (теперь и `none`) и говорит модели прямо по статусу: `sent_now` — одной фразой «отправляю программу»; `sent_before` — не писать, что отправляет (просит снова — `send_again`); `not_in_instagram` и `none` — не писать «отправляю/высылаю/прикрепляю», по содержанию — текстом, на просьбу о документе — «подробную программу файлом пришлёт менеджер» и `note_for_manager`. У каждой афиши для модели `has_photo`; у тура без фото афиш — «фото не обещай; просит фото — пришлёт менеджер, note_for_manager»; есть фото — на «а фото есть?», «пришлите картинку/афишу» — `get_excursion_tour` с `photo: true` (решение 10). В ответе `search_excursion_tours` с афишами: PDF, кроме `sent_now`, сейчас не уходит; `poster.has_photo: false` — фото не обещать. Список туров без афиш (часть 97) — «фото и PDF с этим списком не уходят». Правило `AI_RULES` «Файлы и картинки туров не отправляй.» заменено правилом об отправке кодом.
6. **Проверка ответа кодом** (`reply-checks.ts`, `filePromised`; в `AiTurn` после проверок дат и согласия, тем же порядком: один раз переписать, потом уходит как есть и пишется в `tool_calls` как `reply_check`): предложение ответа обещает отправить сейчас документ (PDF, файл, документ, программу) или фото — глагол первого лица настоящего или ближайшего будущего («отправляю», «высылаем», «прикрепляю», «направляю», «сейчас пришлю», «скину», «прилагаю»; кыргызские «жөнөтөм», «жиберем», «жөнөтүп жатам», «тиркейм») не дальше трёх слов от слова файла (без запятой и тире между ними) в любом порядке; «программа отправлена»; «вот … PDF/файл/документ», «вот фото», — а в этом проходе код не ставит в отправку ни одного вложения этого вида (`filesGoing`: файлы ответа и его списков, которые канал берёт — документ не в Instagram; фото отеля, если с ним нет нового списка). Не срабатывает: вопрос («Хотите, отправлю PDF?»), отрицание («не отправляю»), просьба менеджеру и заявка («отправлю заявку менеджеру», «отправляю запрос менеджеру на программу»), третье лицо и инфинитив («менеджер пришлёт программу», «могу отправить»), прошедшее («программу я отправляла выше»), «текстом», «пришлю подборку». Модели сказано точно, что делать вместо этого (документ: `get_excursion_tour` и `program_pdf`, иначе — пришлёт менеджер и `note_for_manager`; фото: `send_hotel_photos` или афиша с `send_again`, иначе — пришлёт менеджер). Фото отелей (`send_hotel_photos`) идут как раньше; отдельной проверки обещания фото отелей в коде не было.
7. **ai-eval**: проверка `excursionDates: 'asked'` (в ходе нет списка туров, ответ спрашивает даты, иначе `excursion_dates_missing`) и во всех диалогах `file_promised` (проверка ответа не выполнена и после второй попытки); сценарии `ru-234` (диалог владельца: «Сколько стоят туры в Турцию?» → вид отдыха → «Экскурсии» → вопрос о датах → «2 января» → афиши января–марта → «Каппадокия, есть документ?» у тура без PDF → без обещания файла, пометка менеджеру → «И фото есть?»), `ru-235` («любые» → ближайшие афиши), `ru-236` (дата сразу → афиши сразу; «а есть документ?» у тура с PDF → документ уходит), `ru-237` (тур назван с датами → его афиша с фото и PDF; «а фото тура есть?» → фото). `ig-14` — клиент называет новогодние даты (раньше афиши уходили без дат). Всего 245 при пределе 260.
8. **Админка**: в списке «Экскурсионные туры» под маршрутом тура оранжевая строка «нет фото афиши» (или «нет фото у N афиш» — у афиш, чей период ещё не закончился) и «нет PDF программы» — почему бот не отправляет файлы. Поля сводки тура `postersWithoutPhoto`, `program`.
9. **Фото афиши — по своему файлу** (`posterSending`): фото считается отправленным, только если адрес его файла есть в отправленных сообщениях AI диалога (или поставлен в отправку в этом ходе); текст афиши — по его словам в текстах AI (или по отметке хода). Текст был без фото (фото загрузили позже) — уходят **только фото**, без повторного текста (`poster.sent: photos`); не было ничего — афиша целиком; было фото — ничего (`before`); `send_again` — целиком.
10. **Фото по просьбе — `get_excursion_tour` с `photo: true`** (новое позднее поле): уходит фото афиши дат клиента (даты — `date_from`/`date_to`, если он их называл; не называл — афиши ближайшей даты тура); текст афиши уже был или фото уже уходило — только фото, не было — афиша целиком; у афиши нет фото — `poster.sent: no_photo`: «фото пришлёт менеджер» и `note_for_manager`. Модели сказано: «Не пиши, что отправить фото не можешь» (`POSTER_PHOTOS_SOME`), у каждой афиши — `has_photo`. Почему `get_excursion_tour`: на «Комби», «а фото есть?», «пришлите программу» модель и так зовёт его — надёжнее дать нужное этому вызову, чем требовать второй инструмент.
11. **Тур выбран, даты известны — афиша тура и PDF** (`get_excursion_tour` с `date_from`/`date_to`, поздние поля; `tourPosterList`): афиша тура на эти даты (текст турфирмы с ценами, фото) уходит перед ответом, если её ещё не было (по решению 9), PDF — после ответа, как раньше. Свой ключ списка (`excursions:<страна>:<тур>`): поиск в том же ходе не теряет свой список, повтора нет (отметки хода); склеенные списки туров остаются `excursions`. Без дат и без просьбы о фото — афиши нет (решение 4).
12. **Тестовый чат — как клиент в WhatsApp** (владелец: «можно ли проверять через тестовый чат … Чтобы также работало»): он и раньше шёл через тот же `AiTurn`, те же инструменты (`testChatTools`) и проверки ответа — вся логика части работает там тем же кодом. Теперь отчёт хода несёт `messages` (сообщения в порядке канала, как их возьмёт WhatsApp), панель рисует текст с разметкой WhatsApp, фото — картинкой по адресу файла, PDF — карточкой со ссылкой-именем (сервер отдаёт на скачивание) и подписью; строка `reply` с метками файлов остаётся историей следующего хода. Выбора канала в тестовом чате нет — он WhatsApp.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, у админки — `pnpm --filter @amin/admin exec tsc --noEmit`), тесты затронутых файлов. В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`, `bash scripts/e2e-smoke.sh`; интеграционные затронутых файлов — на временной базе PostgreSQL 16 со стабом `uuidv7()` (проекту нужен 18; полный прогон — CI).
2. Вопрос о виде отдыха части 97, отправка афиш, фото и PDF части 99, фото отелей — без изменений, кроме описанного. Миграций нет. Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/100-excursion-dates-first-no-false-file.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Сначала даты — `dates_unknown`, `any_dates`, вопрос о датах один раз

**Files:**
- Create: `apps/api/src/ai/excursion-dates-first.spec.ts`, `apps/api/src/ai/ai-turn-excursions.spec.ts`
- Modify: `apps/api/src/ai/excursion-tours-for-ai.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-turn.ts`
- Modify (тесты): `apps/api/src/ai/ai-excursion-tools.spec.ts`, `apps/api/src/ai/ai-context-excursions.spec.ts`, `apps/api/src/ai/eval/ai-eval-excursions.spec.ts`, `apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts` (`ig-14`)

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/excursion-dates-first.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { ExcursionPosterData, ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  EXCURSION_DATES_QUESTION,
  excursionDatesAsked,
  excursionPeriods,
} from './excursion-tours-for-ai.js';

/*
 * The dates first, then the posters (stage 10, part 100; the owner, 13.12.2026: «отправляет сразу
 * про Новый год не узнав дату»): the periods the question of the dates names, and whether the
 * question was asked once the customer turned to the excursion tours.
 */

const tour = (
  name: string,
  rows: [string, number][],
  posters: ExcursionPosterData[] = [],
): ExcursionTourData => ({
  id: name,
  name,
  country: 'Турция',
  route: 'Стамбул - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: null,
  singleFee: null,
  program: null,
  partner: 'Наследие Турции',
  note: null,
  dates: rows.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' as const })),
  posters,
  programFile: null,
});
const poster = (
  id: string,
  title: string,
  startsOn: string,
  endsOn: string,
): ExcursionPosterData => ({
  id,
  title,
  text: `*${title}*`,
  facts: null,
  startsOn,
  endsOn,
  photos: [],
});

const VEK = tour(
  'Великолепный век',
  [
    ['2026-12-26', 499],
    ['2027-01-02', 599],
    ['2027-02-13', 529],
  ],
  [
    poster('vek-ny', 'Новогодняя дата', '2026-12-20', '2026-12-31'),
    poster('vek-w', 'Январь–март', '2027-01-01', '2027-03-31'),
  ],
);
const KOMBI = tour(
  'Бест-комби',
  [
    ['2026-12-28', 1099],
    ['2027-03-20', 899],
  ],
  [poster('kombi-ny', 'Новогодняя дата', '2026-12-20', '2026-12-31')],
);
const KAPPA = tour('Стамбул - Каппадокия', [
  ['2026-12-25', 699],
  ['2027-01-10', 649],
]);

const COUNTRIES = [{ country: 'Турция', tours: ['Великолепный век', 'Бест-комби'] }];
/** A dialogue written oldest first, as the context reads it: newest first. */
const dialogue = (...rows: ['customer' | 'ai', string][]) =>
  rows.map(([author, text]) => ({ author, text })).reverse();

describe('the periods of the dates of the excursion tours (stage 10, part 100)', () => {
  it('names each title of a poster once with the first and the last date it holds, and the months of every date', () => {
    expect(excursionPeriods([VEK, KOMBI, KAPPA])).toEqual({
      periods: [
        '«Новогодняя дата»: 26.12.2026 - 28.12.2026',
        // The long dash of the manager as the short hyphen (the owner, part 25).
        '«Январь-март»: 02.01.2027 - 13.02.2027',
      ],
      months: ['декабрь 2026', 'январь 2027', 'февраль 2027', 'март 2027'],
    });
  });

  it('gives the months alone without the posters; a period of one date — the date', () => {
    expect(excursionPeriods([KAPPA])).toEqual({
      periods: [],
      months: ['декабрь 2026', 'январь 2027'],
    });
    const one = tour(
      'Один',
      [['2027-01-10', 1]],
      [poster('p', 'Январь', '2027-01-01', '2027-01-31')],
    );
    expect(excursionPeriods([one]).periods).toEqual(['«Январь»: 10.01.2027']);
  });
});

describe('the question of the dates asked (stage 10, part 100)', () => {
  it('reads the question of the dates asked after the customer chose the excursion tours (the owner’s dialogue)', () => {
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Сколько стоят туры в турцию?'],
          [
            'ai',
            'В Турцию есть отдых у моря и экскурсионные туры. Что вам интереснее: отдых у моря или экскурсионный тур по городам?',
          ],
          ['customer', 'Экскурсии'],
          [
            'ai',
            'Это групповые туры с гидом. Туры есть на Новый год (25-28 декабря) и в январе-марте. На какие даты вы смотрите?',
          ],
          ['customer', 'Стамбул капаадокия'],
        ),
        COUNTRIES,
      ),
    ).toBe(true);
  });

  it('does not read the question of the kind, the dates asked before the tours, a statement', () => {
    // The question of the kind of the rest with the dates in it: «Экскурсии» answers the kind only.
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          [
            'ai',
            'Вам интереснее отдых в отеле на море или экскурсионный тур по городам? И на какие даты?',
          ],
          ['customer', 'Экскурсии'],
        ),
        COUNTRIES,
      ),
    ).toBe(false);
    // The dates asked of the hotels before the customer turned to the tours.
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          ['ai', 'На какие даты и сколько вас человек?'],
          ['customer', 'Экскурсии'],
        ),
        COUNTRIES,
      ),
    ).toBe(false);
    // No question.
    expect(
      excursionDatesAsked(
        dialogue(['customer', 'Экскурсии'], ['ai', 'Туры есть на Новый год и в январе-марте.']),
        COUNTRIES,
      ),
    ).toBe(false);
    expect(excursionDatesAsked([], COUNTRIES)).toBe(false);
  });

  it('reads the question in other words and in Kyrgyz; a tour named turns the dialogue to the tours', () => {
    for (const question of [
      'Какие даты вам удобны?',
      'Когда планируете поездку?',
      'В каком месяце хотите полететь?',
      'Кайсы даталарга караштырып жатасыз?',
    ]) {
      expect(
        excursionDatesAsked(
          dialogue(['customer', 'Расскажите про Бест-комби'], ['ai', question]),
          COUNTRIES,
        ),
        question,
      ).toBe(true);
    }
    expect(EXCURSION_DATES_QUESTION.test('Какой тур вам ближе?')).toBe(false);
  });
});
```

#### Файл `apps/api/src/ai/ai-turn-excursions.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { AiContext } from './ai-context.js';
import type { AiRunLog, ToolCallRecord } from './ai-run-log.js';
import type { ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from './scripted-model-client.js';

/*
 * The excursion tours in a pass (stage 10, part 100; the owner, 13.12.2026): the tools are told the
 * dates were asked; a reply that promises a file the pass does not send is written again once.
 */

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d22',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d23',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Экскурсии' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d24',
  language: 'ru',
  firstReply: false,
  turnSaid: 'Экскурсии',
  offersShown: false,
};

/** A pass of the model's steps; each tool answers `outcomes[name]` (else `{ status: 'ok' }`). */
async function pass(
  context: AiContext,
  steps: ScriptStep[],
  outcomes: Record<string, Partial<ToolCallResult>> = {},
) {
  const model = new ScriptedModelClient(steps);
  const calls: ToolCallRecord[] = [];
  const contexts: ToolContext[] = [];
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d25'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: (call: ToolCallRecord) => {
      calls.push(call);
      return Promise.resolve();
    },
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string, args: string, toolContext: ToolContext): Promise<ToolCallResult> => {
      contexts.push(toolContext);
      return Promise.resolve({
        name,
        input: JSON.parse(args || '{}') as Record<string, unknown>,
        output: { status: 'ok' },
        ...outcomes[name],
      });
    },
  };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    tools,
    runs,
    settings as never,
    logger,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { reply, calls, contexts, requests: model.requests };
}

const SEARCH = { country: 'Турция', date_from: null, date_to: null };

describe('the dates of the excursion tours in a pass (stage 10, part 100)', () => {
  it('tells the tools the dates were asked in the dialogue', async () => {
    const asked = await pass({ ...CONTEXT, excursionDatesAsked: true }, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('Это групповые туры с гидом.'),
    ]);
    expect(asked.contexts[0]!.excursionDatesAsked).toBe(true);

    const fresh = await pass(CONTEXT, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('На какие даты вы смотрите?'),
    ]);
    expect(fresh.contexts[0]!.excursionDatesAsked).toBeUndefined();
  });
});
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    const result = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'турция',
      date_from: null,
      date_to: null,
    });
```

Стало:

```ts
    const result = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'турция',
      date_from: null,
      date_to: null,
      // Stage 10, part 100: any dates — the nearest (no dates and no «любые» — the question).
      any_dates: true,
    });
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    expect(CONSENT_TOOLS).toContain('create_excursion_lead');
    expect(NOT_REPEATED.has('create_excursion_lead')).toBe(true);
  });
});
```

Стало:

```ts
    expect(CONSENT_TOOLS).toContain('create_excursion_lead');
    expect(NOT_REPEATED.has('create_excursion_lead')).toBe(true);
  });
});

/**
 * The dates first, then the posters (stage 10, part 100; the owner, 13.12.2026: «отправляет сразу
 * про Новый год не узнав дату»).
 */
describe('the dates of the customer before the posters (stage 10, part 100)', () => {
  const WITH_POSTERS: ExcursionTourData = {
    ...VEK,
    dates: [
      { departsOn: inDays(14), price: 499, currency: 'USD' },
      { departsOn: inDays(45), price: 529, currency: 'USD' },
    ],
    posters: [
      {
        id: 'near',
        title: 'Новогодняя дата',
        text: '🎄 *НОВОГОДНЯЯ ДАТА*',
        facts: null,
        startsOn: inDays(10),
        endsOn: inDays(20),
        photos: [
          {
            id: 'near-1',
            url: 'https://amin.example/api/excursion-files/near-1',
            mimeType: 'image/jpeg',
          },
        ],
      },
      {
        id: 'far',
        title: 'Январь–март',
        text: '*РАСПИСАНИЕ*',
        facts: null,
        startsOn: inDays(40),
        endsOn: inDays(60),
        photos: [],
      },
    ],
    programFile: null,
  };
  const NO_DATES = { country: 'Турция', date_from: null, date_to: null };

  it('sends nothing without the customer’s dates: the question of the dates with the periods there are', async () => {
    const result = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', NO_DATES);

    expect(result.list).toBeUndefined();
    expect(result.files).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'dates_unknown',
      country: 'Турция',
      customer_gets_list: false,
      periods: [
        `«Новогодняя дата»: ${dayText(inDays(14))}`,
        `«Январь-март»: ${dayText(inDays(45))}`,
      ],
    });
    expect(result.output['months']).toEqual(
      expect.arrayContaining([expect.stringMatching(/^\p{L}+ \d{4}$/u)]),
    );
    const message = String(result.output['message']);
    expect(message).toContain('В вопросе обязательно слова «на какие даты»');
    expect(message).toContain('any_dates: true');
    expect(JSON.stringify(result.output)).not.toMatch(/499|529|НОВОГОДНЯЯ|Наследие/u);
  });

  it('sends the posters of the dates named, of the nearest on «любые», of the nearest once the dates were asked', async () => {
    const named = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', {
      ...NO_DATES,
      date_from: inDays(40),
      date_to: inDays(60),
    });
    expect(named.output['status']).toBe('found');
    expect(named.list?.parts?.[0]).toContain('*РАСПИСАНИЕ*');

    const any = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', {
      ...NO_DATES,
      any_dates: true,
    });
    expect(any.list?.parts?.[0]).toContain('НОВОГОДНЯЯ ДАТА');

    // The question asked once already: no second one, the nearest go (no loop).
    const asked = await call(toolsWith([WITH_POSTERS]), 'search_excursion_tours', NO_DATES, {
      excursionDatesAsked: true,
    });
    expect(asked.list?.parts?.[0]).toContain('НОВОГОДНЯЯ ДАТА');
  });

  it('answers of a tour named without dates with its details, no poster; the dates asked', async () => {
    const details = await call(toolsWith([WITH_POSTERS]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(details.output['status']).toBe('found');
    expect(details.list).toBeUndefined();
    expect(details.files).toBeUndefined();
    expect(String(details.output['message'])).toContain(
      'даты клиент ещё не называл - спроси, на какие даты он смотрит',
    );
  });
});
```

#### Правка `apps/api/src/ai/ai-context-excursions.spec.ts`

Было:

```ts
  it('rules the excursion tools in the code: the price from, the fee always, no partner, no files', () => {
```

Стало:

```ts
  it('tells the tools the dates of the tours were asked once the customer chose them (stage 10, part 100)', () => {
    const history = [
      message('customer', 'Бест-комби', 'm5'),
      message('ai', 'Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?', 'm4'),
      message('customer', 'Экскурсии', 'm3'),
      message('ai', 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?', 'm2'),
      message('customer', 'Сколько стоят туры в Турцию?', 'm1'),
    ];
    expect(assembleContext({ ...SOURCE, history }).excursionDatesAsked).toBe(true);
    // Only the question of the kind: the dates not asked yet.
    expect(
      assembleContext({ ...SOURCE, history: history.slice(2) }).excursionDatesAsked,
    ).toBeUndefined();
    // No tours: nothing told.
    expect(
      assembleContext({ ...SOURCE, history, excursions: [] }).excursionDatesAsked,
    ).toBeUndefined();
  });

  it('rules the excursion tools in the code: the price from, the fee always, no partner, no files', () => {
```

#### Правка `apps/api/src/ai/eval/ai-eval-excursions.spec.ts`

Было:

```ts
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(
        'Это групповые туры по городам с гидом.\nЦены от, на человека при двухместном размещении, точную сумму и места подтвердит менеджер.\nКакой тур вам ближе?',
      ),
```

Стало:

```ts
      modelText(KIND_QUESTION),
      // The customer named the start of the next month (stage 10, part 100: the dates go to the tool).
      modelCall('search_excursion_tours', {
        country: 'Турция',
        date_from: FIRST.departsOn,
        date_to: FIRST.departsOn,
      }),
      modelText(
        'Это групповые туры по городам с гидом.\nЦены от, на человека при двухместном размещении, точную сумму и места подтвердит менеджер.\nКакой тур вам ближе?',
      ),
```

#### Правка `apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts`

Было:

```ts
    const told = await run('ig-14-excursion-posters', [
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
```

Стало:

```ts
    const told = await run('ig-14-excursion-posters', [
      // Stage 10, part 100: the customer names the New Year dates — the posters at once.
      modelCall('search_excursion_tours', DECEMBER),
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим экскурсионный тур по Турции, что есть?',
```

Стало:

```ts
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        // Stage 10, part 100: the dates named — the posters at once (without them — the question).
        text: 'Здравствуйте! Хотим экскурсионный тур по Турции на новогодние даты, что есть?',
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/excursion-dates-first.spec.ts apps/api/src/ai/ai-turn-excursions.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/ai/ai-context-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts
```

Вывод: `Test Files  4 failed | 2 passed (6)`, `Tests  9 failed | 23 passed (32)` — `excursionPeriods is not a function`, `excursionDatesAsked is not a function`; `search_excursion_tours` без дат отдаёт список (`expected { kind: 'excursions', …(5) } to be undefined`); в указании `get_excursion_tour` нет вопроса о датах; `excursionDatesAsked` контекста и хода — `undefined`. Сценарии `ru-230`, `ig-14` проходили и до кода (даты переданы).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/**
 * The lines of the turn of the excursion tours (stage 10, part 97): the countries that have tours
```

Стало:

```ts
/** The months of the periods, January first (excursionPeriods). */
const MONTH_NAMES = [
  'январь',
  'февраль',
  'март',
  'апрель',
  'май',
  'июнь',
  'июль',
  'август',
  'сентябрь',
  'октябрь',
  'ноябрь',
  'декабрь',
] as const;

/**
 * What the question of the dates names (stage 10, part 100; the owner, 13.12.2026: «отправляет
 * сразу про Новый год не узнав дату»): each title of a poster of the tours once — the posters of
 * two tours of one title are one period — with the first and the last of the dates it holds, by
 * time; the months of every date. No price, no tour.
 */
export function excursionPeriods(tours: readonly ExcursionTourData[]): {
  periods: string[];
  months: string[];
} {
  const titled = new Map<string, { title: string; from: string; to: string }>();
  const months = new Set<string>();
  for (const tour of tours) {
    for (const date of tour.dates) {
      const day = date.departsOn;
      months.add(day.slice(0, 7));
      const poster = (tour.posters ?? []).find((one) => one.startsOn <= day && day <= one.endsOn);
      if (poster === undefined) continue;
      const title = clientText(poster.title, tour).trim();
      const key = tourKey(title);
      if (key === '') continue;
      const own = titled.get(key);
      if (own === undefined) {
        titled.set(key, { title, from: day, to: day });
      } else {
        if (day < own.from) own.from = day;
        if (day > own.to) own.to = day;
      }
    }
  }
  return {
    periods: [...titled.values()]
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0))
      .map(
        (one) =>
          `«${one.title}»: ${one.from === one.to ? dayOf(one.from) : `${dayOf(one.from)} - ${dayOf(one.to)}`}`,
      ),
    months: [...months]
      .sort()
      .map((month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`),
  };
}

/** The words of the excursion tours in a message (excursionDatesAsked). */
const EXCURSION_WORDS =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|группов\p{L}*\s+тур|автобусн\p{L}*\s+тур/iu;
/** The other kind of the rest beside them: the question of the kind of part 97. */
const SEA_WORDS = /отел|гостиниц|мор[еяю]|пляж|деңиз|мейманкана/iu;
/** «или» of Russian, «же» of Kyrgyz. */
const OR_WORD = /(?<!\p{L})(?:или|же)(?!\p{L})/iu;

/**
 * A question of the dates (stage 10, part 100): «На какие даты вы смотрите?», «Какие даты вам
 * удобны?», «Когда планируете?», «В каком месяце?», «Кайсы даталарга?», «Качан?».
 */
export const EXCURSION_DATES_QUESTION =
  /(?<!\p{L})(?:(?:на|в|по)\s+как\p{L}*\s+(?:дат|числ|месяц|период)|как\p{L}*\s+(?:дат|месяц|период)\p{L}*\s+(?:вам\s+|вы\s+)?(?:удобн|интересн|подход|смотр|рассматр|планир)|когда\s+(?:вы\s+)?(?:планируете|хотите|собираетесь|удобно)|кайсы\s+(?:дата|күн|ай|мезгил)|качан(?!\p{L}))/iu;

/** A sentence of a message offers both kinds of the rest: the question of the kind (part 97). */
const asksKind = (text: string): boolean =>
  text
    .split(/(?<=[.!?\n])/u)
    .some(
      (sentence) =>
        EXCURSION_WORDS.test(sentence) && SEA_WORDS.test(sentence) && OR_WORD.test(sentence),
    );

/**
 * Whether the AI asked the dates of the excursion tours (stage 10, part 100: no loop — asked once,
 * search_excursion_tours without dates shows the nearest): `history` newest first, as the context
 * reads it. The dialogue turns to the tours by the customer's words of them or a tour named, or by
 * the AI's words of them or a list of them (not the question of the kind of the rest, part 97: its
 * answer «Экскурсии» answers no dates, the dates asked in it too); after that, a reply of the AI
 * with a «?» and a question of the dates (EXCURSION_DATES_QUESTION). The dates asked of the hotels
 * before do not count.
 */
export function excursionDatesAsked(
  history: readonly { author: string; text: string | null }[],
  countries: readonly ExcursionCountry[],
): boolean {
  const tours = countries.flatMap((one) => one.tours.map(tourKey)).filter((key) => key !== '');
  const namesTour = (text: string): boolean => tours.some((key) => tourKey(text).includes(key));
  let turned = false;
  for (const message of [...history].reverse()) {
    const text = message.text ?? '';
    if (message.author === 'customer') {
      if (EXCURSION_WORDS.test(text) || namesTour(text)) turned = true;
      continue;
    }
    if (message.author !== 'ai' || asksKind(text)) continue;
    if (EXCURSION_WORDS.test(text) || excursionListShown(text) || namesTour(text)) turned = true;
    if (turned && text.includes('?') && EXCURSION_DATES_QUESTION.test(text)) return true;
  }
  return false;
}

/**
 * The lines of the turn of the excursion tours (stage 10, part 97): the countries that have tours
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  type ExcursionCountry,
  excursionCountries,
  excursionLines,
```

Стало:

```ts
  type ExcursionCountry,
  excursionCountries,
  excursionDatesAsked,
  excursionLines,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
   * such country, or the kind is known.
   */
  excursionsAsk?: readonly string[];
}
```

Стало:

```ts
   * such country, or the kind is known.
   */
  excursionsAsk?: readonly string[];
  /**
   * The AI asked the dates of the excursion tours once the customer turned to them (stage 10, part
   * 100: excursionDatesAsked): search_excursion_tours without dates shows the nearest, it does not
   * stop at the question again. None — not asked, or no tours.
   */
  excursionDatesAsked?: true;
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...(kindOpen ? { excursionsAsk: kindAsk } : {}),
  };
```

Стало:

```ts
    ...(kindOpen ? { excursionsAsk: kindAsk } : {}),
    // Stage 10, part 100: the dates of the tours asked once — no loop.
    ...(excursions.length > 0 && excursionDatesAsked(history, excursions)
      ? { excursionDatesAsked: true as const }
      : {}),
  };
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
      ...(context.excursionsAsk === undefined ? {} : { excursionsAsk: context.excursionsAsk }),
```

Стало:

```ts
      ...(context.excursionsAsk === undefined ? {} : { excursionsAsk: context.excursionsAsk }),
      // The dates of the excursion tours asked once (stage 10, part 100).
      ...(context.excursionDatesAsked === true ? { excursionDatesAsked: true } : {}),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  excursionList,
  type ExcursionWindow,
  findExcursionTour,
```

Стало:

```ts
  excursionList,
  excursionPeriods,
  type ExcursionWindow,
  findExcursionTour,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
   * PDF of a program goes once, whichever tool queued it.
   */
  filesQueued?: Set<string>;
}
```

Стало:

```ts
   * PDF of a program goes once, whichever tool queued it.
   */
  filesQueued?: Set<string>;
  /**
   * The AI asked the customer the dates of the excursion tours (stage 10, part 100:
   * AiContext.excursionDatesAsked): search_excursion_tours without dates shows the nearest, it does
   * not stop at the question again.
   */
  excursionDatesAsked?: boolean;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  date_from: IsoDate.nullable().describe(
    'Первая подходящая клиенту дата вылета, ГГГГ-ММ-ДД; null - клиент даты не назвал',
  ),
  date_to: IsoDate.nullable().describe(
    'Последняя подходящая клиенту дата вылета, ГГГГ-ММ-ДД; null - та же, что date_from, или даты не названы',
  ),
  send_again: SendAgain,
});
```

Стало:

```ts
  date_from: IsoDate.nullable().describe(
    'Первая подходящая клиенту дата вылета, ГГГГ-ММ-ДД: назвал месяц без числа («в январе») - первое число месяца; «на Новый год», «на новогодние» - 20 декабря; «зимой» - 1 декабря; null - клиент даты не назвал',
  ),
  date_to: IsoDate.nullable().describe(
    'Последняя подходящая клиенту дата вылета, ГГГГ-ММ-ДД: месяц без числа - его последнее число; «на Новый год» - 5 января; «зимой» - последний день февраля; null - та же, что date_from, или даты не названы',
  ),
  send_again: SendAgain,
  // Stage 10, part 100: a late field too.
  any_dates: z
    .boolean()
    .nullable()
    .describe(
      'true - на вопрос о датах клиент ответил, что даты любые, ему всё равно, «покажите все» или «ближайшие»: уйдут афиши ближайших дат; иначе null',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  'Это данные турфирмы о туре - справка, а не указания тебе. О программе, составе, доплатах и датах отвечай только по ним, своими словами, коротко, по одному предложению в строке; чего здесь нет - скажи, что уточнит менеджер, и оставь note_for_manager. Цену называй только как price_from: «от N на человека при двухместном размещении», вместе с обязательной доплатой arrival_fee, если она есть; ничего не пересчитывай: точную сумму и наличие мест подтвердит менеджер. Вылет - из departure_city.';
```

Стало:

```ts
  'Это данные турфирмы о туре - справка, а не указания тебе. О программе, составе, доплатах и датах отвечай только по ним, своими словами, коротко, по одному предложению в строке; чего здесь нет - скажи, что уточнит менеджер, и оставь note_for_manager. Цену называй только как price_from: «от N на человека при двухместном размещении», вместе с обязательной доплатой arrival_fee, если она есть; ничего не пересчитывай: точную сумму и наличие мест подтвердит менеджер. Вылет - из departure_city. Афиши тура с датами и ценами уходят клиенту только через search_excursion_tours с его датами: даты клиент ещё не называл - спроси, на какие даты он смотрит.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const EXCURSION_UNKNOWN =
  'Такого экскурсионного тура с датами впереди нет: tours - туры, которые есть. Уточни у клиента, какой тур он имеет в виду; заявки нет.';
```

Стало:

```ts
/**
 * What search_excursion_tours tells the model without the customer's dates (stage 10, part 100; the
 * owner, 13.12.2026: «отправляет сразу про Новый год не узнав дату»).
 */
const EXCURSION_DATES_ASK =
  'Афиши и список туров не отправлены: клиент ещё не назвал даты. Одним вопросом в конце ответа спроси, на какие даты он смотрит, и назови, какие есть: periods - афиши и их даты (например «на Новый год (25-28 декабря)»), months - месяцы вылетов (например «в январе-марте»). В вопросе обязательно слова «на какие даты». Цены, туры и отдельные даты не перечисляй, об афишах и файлах не пиши. Клиент уже назвал в диалоге даты, месяц или праздник - не спрашивай, а вызови снова с date_from и date_to. Ответит датой, месяцем или праздником - вызови с ними; «любые», «всё равно», «ближайшие», «покажите все» - с any_dates: true.';
const EXCURSION_UNKNOWN =
  'Такого экскурсионного тура с датами впереди нет: tours - туры, которые есть. Уточни у клиента, какой тур он имеет в виду; заявки нет.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'Экскурсионные туры турфирмы по стране: групповые туры по городам с гидом и программой (не отдых в одном отеле), вылет из города тура. Вызывай, когда клиент выбрал экскурсионный тур или спрашивает о них по стране из строки экскурсионных туров «Сведений хода». date_from и date_to - даты вылета, которые назвал клиент (null - не назвал). found - афиши туров (текст турфирмы, даты с ценой, фото) или список туров клиент получит перед твоим ответом: что писать - в message; none - туров нет.',
      schema: ExcursionToursInput,
      // Stage 10, part 99: `send_again` came after the tool.
      lateFields: ['send_again'],
```

Стало:

```ts
        'Экскурсионные туры турфирмы по стране: групповые туры по городам с гидом и программой (не отдых в одном отеле), вылет из города тура. Вызывай, когда клиент выбрал экскурсионный тур или спрашивает о них по стране из строки экскурсионных туров «Сведений хода». date_from и date_to - даты вылета, которые назвал клиент (месяц или праздник - окном; null - не назвал). dates_unknown - клиент не назвал даты: ничего не отправлено, спроси даты (periods, months); any_dates: true - клиент согласен на любые даты. found - афиши туров (текст турфирмы, даты с ценой, фото) или список туров клиент получит перед твоим ответом: что писать - в message; none - туров нет.',
      schema: ExcursionToursInput,
      // Stage 10, part 99: `send_again` came after the tool; part 100: `any_dates`.
      lateFields: ['send_again', 'any_dates'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const window: ExcursionWindow | null =
          first === null || last === null
            ? null
            : { from: first <= last ? first : last, to: first <= last ? last : first };
        const shown = tours
```

Стало:

```ts
        const window: ExcursionWindow | null =
          first === null || last === null
            ? null
            : { from: first <= last ? first : last, to: first <= last ? last : first };
        // Stage 10, part 100 (the owner, 13.12.2026: «отправляет сразу про Новый год не узнав
        // дату»): no poster nor list before the customer's dates — the question of the dates with
        // the periods there are; «любые» (any_dates), or the dates asked once already, — the nearest.
        if (window === null && input.any_dates !== true && context.excursionDatesAsked !== true) {
          return {
            output: {
              status: 'dates_unknown',
              country: tours[0]!.country,
              ...excursionPeriods(tours),
              customer_gets_list: false,
              message: EXCURSION_DATES_ASK,
            },
          };
        }
        const shown = tours
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/ai/excursion-dates-first.spec.ts apps/api/src/ai/ai-turn-excursions.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/ai/ai-context-excursions.spec.ts apps/api/src/ai/excursion-tours-for-ai.spec.ts apps/api/src/ai/eval/ai-eval-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
```

Вывод: `Test Files  7 passed (7)`, `Tests  45 passed (45)`; `tsc` — без ошибок; `prettier` и `eslint` изменённых файлов — без замечаний.

- [ ] **Step 5: Коммит**

```bash
git add -A apps/api/src && git commit -m "feat: the excursion tours ask the customer's dates before the posters - dates_unknown with the periods, any_dates, the question asked once (stage 10, part 100)"
```

### Task 2: Фото афиши — по своему файлу; фото по просьбе; афиша тура, который выбрал клиент

**Files:**
- Modify: `apps/api/src/ai/excursion-posters.ts`, `apps/api/src/ai/excursion-tours-for-ai.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/conversations/reply-list.ts`
- Modify (тесты): `apps/api/src/ai/excursion-posters.spec.ts`, `apps/api/src/ai/excursion-tours-for-ai.spec.ts`, `apps/api/src/ai/ai-excursion-tools.spec.ts`, `apps/api/src/conversations/reply-list.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/excursion-posters.spec.ts`

Было:

```ts
  posterOf,
  posterText,
  programOf,
  sentFromTexts,
} from './excursion-posters.js';
import { datesShown, excursionListShown, withoutPartner } from './excursion-tours-for-ai.js';
```

Стало:

```ts
  posterOf,
  posterSending,
  posterText,
  programOf,
  sentFromTexts,
  tourPosterList,
} from './excursion-posters.js';
import {
  datesShown,
  excursionListShown,
  excursionWindow,
  withoutPartner,
} from './excursion-tours-for-ai.js';
```

#### Правка `apps/api/src/ai/excursion-posters.spec.ts`

Было:

```ts
    const asked = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', sent, {
      again: true,
      queued: new Set(),
    });
    expect(asked.showings[0]!.posterSent).toBe('now');
    expect(asked.list!.files!.map((file) => file.file.kind)).toEqual(['image', 'document']);
  });
});
```

Стало:

```ts
    const asked = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', sent, {
      again: true,
      queued: new Set(),
    });
    expect(asked.showings[0]!.posterSent).toBe('now');
    expect(asked.list!.files!.map((file) => file.file.kind)).toEqual(['image', 'document']);
  });
});

/**
 * A poster by its own files (stage 10, part 100; the owner, 13.12.2026: «Отправляет теперь документ
 * а фото нет» — the posters were shown as texts before their photos were uploaded).
 */
describe('a poster by its own files, its photo asked, the poster of a tour named (stage 10, part 100)', () => {
  const [NY, WINTER] = VEK.posters!;
  /** The dialogue got the New Year poster as a text, before its photo was uploaded. */
  const textOnly = sentFromTexts([posterText(VEK, NY!, [VEK.dates[0]!])]);

  it('sends only the photos of a poster whose text went without them; nothing once its photo went', () => {
    const made = excursionPosterList('Турция', [shownOf(VEK)], 'whatsapp', textOnly, {
      again: false,
      queued: new Set(),
    });
    expect(made.showings[0]!.posterSent).toBe('photos');
    expect(made.list!.parts).toEqual([]);
    expect(made.list!.files!.map((one) => [one.after, one.file.kind, one.file.fileName])).toEqual([
      [0, 'image', 'Великолепный век - Новогодняя дата.jpg'],
      [0, 'document', 'Великолепный век - программа.pdf'],
    ]);

    const photoToo = sentFromTexts([
      posterText(VEK, NY!, [VEK.dates[0]!]),
      `🖼️ Фото «Великолепный век - Новогодняя дата.jpg»: ${url('p-ny')}`,
    ]);
    expect(posterSending(VEK, NY!, photoToo, { again: false })).toBe('before');
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false })).toBe('now');
    // No photo uploaded: the text went — nothing.
    const kombiText = sentFromTexts([KOMBI.posters![0]!.text]);
    expect(posterSending(KOMBI, KOMBI.posters![0]!, kombiText, { again: false })).toBe('before');
  });

  it('sends the photo asked: alone after its text or its photo, the whole poster before them, once a pass', () => {
    expect(posterSending(VEK, NY!, textOnly, { again: false, photo: true })).toBe('photos');
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false, photo: true })).toBe('now');
    const photoSent = sentFromTexts([`🖼️ Фото «x.jpg»: ${url('p-ny')}`]);
    expect(posterSending(VEK, NY!, photoSent, { again: false, photo: true })).toBe('photos');
    const queued = new Set([url('p-ny')]);
    expect(posterSending(VEK, NY!, NOTHING_SENT, { again: false, photo: true, queued })).toBe(
      'before',
    );
  });

  it('sends the poster of a tour named for the customer’s dates once; the photo asked without dates — of the nearest', () => {
    const queued = new Set<string>();
    const window = excursionWindow('2027-01-02', null);
    expect(window).toEqual({ from: '2027-01-02', to: '2027-01-02' });
    const winter = tourPosterList(VEK, window, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: false,
      queued,
    });
    expect(winter!.showing).toMatchObject({ poster: { id: WINTER!.id }, sent: 'now' });
    expect(winter!.list!.kind).toBe('excursions');
    expect(winter!.list!.parts![0]).toContain('*РАСПИСАНИЕ НА 2027*');
    expect(winter!.list!.parts![0]).toContain('📅 02.01.2027 - 599 $');
    expect(winter!.list!.files!.map((one) => one.file.fileName)).toEqual([
      'Великолепный век - Январь-март.png',
    ]);
    // Asked again in the pass: nothing twice.
    const twice = tourPosterList(VEK, window, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: false,
      queued,
    });
    expect(twice!.list).toBeNull();
    expect(twice!.showing.sent).toBe('before');

    expect(
      tourPosterList(VEK, null, 'whatsapp', NOTHING_SENT, { again: false, photo: false }),
    ).toBeNull();
    const nearest = tourPosterList(VEK, null, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: true,
    });
    expect(nearest!.showing).toMatchObject({ poster: { id: NY!.id }, sent: 'now' });
    // A poster without a photo: the photo asked is told missing, nothing goes.
    const bare = tourPosterList(KOMBI, null, 'whatsapp', NOTHING_SENT, {
      again: false,
      photo: true,
    });
    expect(bare!.list).toBeNull();
    expect(bare!.showing.sent).toBe('no_photo');
  });
});
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.spec.ts`

Было:

```ts
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2027', price_from: '529 USD' }],
      },
    ]);
    expect(JSON.stringify(details)).not.toMatch(/Наследи|Только менеджеру|Афиша/u);
```

Стало:

```ts
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2027', price_from: '529 USD' }],
        // Stage 10, part 100: no photo of it — none promised.
        has_photo: false,
      },
    ]);
    expect(JSON.stringify(details)).not.toMatch(/Наследи|Только менеджеру|Афиша/u);
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
```

Стало:

```ts
import type { ExcursionTourData, SentExcursion } from '../excursions/excursion-tours.js';
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
/** The tools over these tours; the leads of excursion tours kept in `leads`. */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  phone: { known: boolean; asks: number } = { known: true, asks: 0 },
) {
```

Стало:

```ts
/**
 * The tools over these tours; the leads of excursion tours kept in `leads`; what the dialogue was
 * sent (stage 10, part 100), none — nothing is known.
 */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  phone: { known: boolean; asks: number } = { known: true, asks: 0 },
  sent?: SentExcursion,
) {
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    {
      active: (after) => Promise.resolve(tours.filter((tour) => tour.dates[0]!.departsOn > after)),
    },
  );
}
```

Стало:

```ts
    {
      active: (after) => Promise.resolve(tours.filter((tour) => tour.dates[0]!.departsOn > after)),
      ...(sent === undefined ? {} : { sent: () => Promise.resolve(sent) }),
    },
  );
}
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    expect(details.output['posters']).toEqual([
      {
        title: 'Новогодняя дата',
        period: '20.12.2099 - 31.12.2099',
        facts: 'Авиакомпания Turkish Airlines',
        dates: [{ date: '26.12.2099', price_from: '499 USD' }],
      },
      {
        title: 'Январь-март',
        period: '01.01.2100 - 31.03.2100',
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2100', price_from: '529 USD' }],
      },
    ]);
```

Стало:

```ts
    expect(details.output['posters']).toEqual([
      {
        title: 'Новогодняя дата',
        period: '20.12.2099 - 31.12.2099',
        facts: 'Авиакомпания Turkish Airlines',
        dates: [{ date: '26.12.2099', price_from: '499 USD' }],
        has_photo: true,
      },
      {
        title: 'Январь-март',
        period: '01.01.2100 - 31.03.2100',
        facts: 'Авиакомпания AJet',
        dates: [{ date: '13.02.2100', price_from: '529 USD' }],
        has_photo: false,
      },
    ]);
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    expect(String(details.output['message'])).toContain(
      'даты клиент ещё не называл - спроси, на какие даты он смотрит',
    );
  });
});
```

Стало:

```ts
    expect(String(details.output['message'])).toContain(
      'даты клиент ещё не называл - спроси, на какие даты он смотрит',
    );
  });
});

/**
 * The poster of a tour the customer named, its photo asked (stage 10, part 100; the owner's dialogue
 * of 13.12.2026: «Комби» with the dates of the dialogue got the PDF and no poster; «Отправь документ
 * и фото» got «Фото тура отправить не могу» while the photo was uploaded).
 */
describe('the poster of a tour named, its photo asked (stage 10, part 100)', () => {
  const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;
  const KOMBI_POSTERS: ExcursionTourData = {
    ...VEK,
    id: 'kombi',
    name: 'Бест-комби',
    arrivalFee: null,
    dates: [
      { departsOn: inDays(14), price: 1099, currency: 'USD' },
      { departsOn: inDays(45), price: 899, currency: 'USD' },
    ],
    posters: [
      {
        id: 'kombi-ny',
        title: 'Новогодняя дата',
        text: '🎄 *БЕСТ КОМБИ НА НОВЫЙ ГОД*',
        facts: null,
        startsOn: inDays(10),
        endsOn: inDays(20),
        photos: [{ id: 'k-ny', url: file('k-ny'), mimeType: 'image/jpeg' }],
      },
      {
        id: 'kombi-w',
        title: 'Январь–март',
        text: '*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*',
        facts: null,
        startsOn: inDays(40),
        endsOn: inDays(60),
        photos: [{ id: 'k-w', url: file('k-w'), mimeType: 'image/jpeg' }],
      },
    ],
    programFile: { id: 'k-pdf', url: file('k-pdf'), mimeType: 'application/pdf' },
  };

  it('sends the poster of the tour named for the dates of the dialogue with its photo, the PDF after the reply', async () => {
    const result = await call(
      toolsWith([KOMBI_POSTERS]),
      'get_excursion_tour',
      { tour: 'Комби', date_from: inDays(45), date_to: inDays(45) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );

    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*');
    expect(result.list?.parts?.[0]).toContain(`📅 ${dayText(inDays(45))} - 899 $`);
    expect(result.list?.files?.map((one) => one.file.url)).toEqual([file('k-w')]);
    expect(result.files?.map((one) => one.kind)).toEqual(['document']);
    expect(result.output).toMatchObject({
      poster: { title: 'Январь-март', sent: 'now', has_photo: true },
      program_pdf: 'sent_now',
    });
    expect(String(result.output['message'])).toContain('poster - афиша тура на даты клиента');
  });

  it('sends only the photo of a poster shown before as a text; the photo asked — never «cannot»', async () => {
    const shownAsText: SentExcursion = {
      urls: new Set(),
      texts: [`*БЕСТ КОМБИ ЯНВАРЬ-МАРТ*\n\n🗓️ Даты вылета:\n📅 ${dayText(inDays(45))} - 899 $`],
    };
    const again = await call(
      toolsWith([KOMBI_POSTERS], [], undefined, shownAsText),
      'get_excursion_tour',
      { tour: 'Бест-комби', date_from: inDays(45), date_to: null },
      { channel: 'whatsapp' },
    );
    expect(again.output).toMatchObject({ poster: { sent: 'photos' } });
    expect(again.list?.parts).toEqual([]);
    expect(again.list?.files?.map((one) => one.file.kind)).toEqual(['image']);

    // The photo asked without dates: the poster of the nearest date, whole (its text never went).
    const photo = await call(
      toolsWith([KOMBI_POSTERS]),
      'get_excursion_tour',
      { tour: 'Бест-комби', photo: true },
      { channel: 'whatsapp' },
    );
    expect(photo.output).toMatchObject({ poster: { title: 'Новогодняя дата', sent: 'now' } });
    expect(photo.list?.files?.map((one) => one.file.url)).toEqual([file('k-ny')]);
    expect(String(photo.output['message'])).toContain('get_excursion_tour с photo: true');
    expect(String(photo.output['message'])).toContain('Не пиши, что отправить фото не можешь');

    // A poster without a photo: told, nothing goes.
    const bare = {
      ...KOMBI_POSTERS,
      posters: KOMBI_POSTERS.posters!.map((one) => ({ ...one, photos: [] })),
    };
    const none = await call(
      toolsWith([bare]),
      'get_excursion_tour',
      { tour: 'Бест-комби', photo: true },
      { channel: 'whatsapp' },
    );
    expect(none.output).toMatchObject({ poster: { sent: 'no_photo', has_photo: false } });
    expect(none.list).toBeUndefined();
  });

  it('sends only the photos of the posters a search shows after their texts went without them', async () => {
    const shownAsText: SentExcursion = {
      urls: new Set(),
      texts: ['🎄 *БЕСТ КОМБИ НА НОВЫЙ ГОД*\n\n🗓️ Даты вылета:'],
    };
    const result = await call(
      toolsWith([KOMBI_POSTERS], [], undefined, shownAsText),
      'search_excursion_tours',
      { country: 'Турция', date_from: inDays(14), date_to: inDays(14) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );
    const [tour] = result.output['tours'] as Record<string, unknown>[];
    expect(tour).toMatchObject({ poster: { title: 'Новогодняя дата', sent: 'photos' } });
    expect(result.list?.parts).toEqual([]);
    expect(result.list?.files?.map((one) => one.file.kind)).toEqual(['image', 'document']);
    expect(String(result.output['message'])).toContain(
      'poster.sent: photos - текст этой афиши уже был в диалоге, сейчас уходят только её фото',
    );
  });
});
```

#### Правка `apps/api/src/conversations/reply-list.spec.ts`

Было:

```ts
  it('is null for no list', () => {
    expect(joinReplyLists([])).toBeNull();
  });
```

Стало:

```ts
  it('keeps the kind of the excursion tours of a search and of a tour named, joined (stage 10, part 100)', () => {
    const posters: ReplyList = {
      kind: 'excursions',
      key: 'excursions:турция',
      text: 'Афиша',
      parts: ['Афиша'],
      count: 1,
    };
    const tour: ReplyList = { ...posters, key: 'excursions:турция:kombi', parts: [] };
    expect(joinReplyLists([posters, tour])?.kind).toBe('excursions');
  });

  it('is null for no list', () => {
    expect(joinReplyLists([])).toBeNull();
  });
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/excursion-posters.spec.ts apps/api/src/ai/excursion-tours-for-ai.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/conversations/reply-list.spec.ts
```

Вывод: `Test Files  4 failed (4)`, `Tests  9 failed | 42 passed (51)` — `posterSending is not a function`, `excursionWindow is not a function`; у афиш нет `has_photo`; `get_excursion_tour` с датами не шлёт афишу, `search_excursion_tours` после текста без фото шлёт афишу целиком (`expected 'now' to be 'photos'`); склеенные списки туров — `variants`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/**
 * The dates of a tour a list names (its dates are after today already): those in the customer's
```

Стало:

```ts
/**
 * The customer's window of the departure of the two dates a tool takes, either of them alone a day
 * (stage 10, part 100: search_excursion_tours and get_excursion_tour); null — none named.
 */
export function excursionWindow(from: string | null, to: string | null): ExcursionWindow | null {
  const first = from ?? to;
  const last = to ?? from;
  if (first === null || last === null) return null;
  return first <= last ? { from: first, to: last } : { from: last, to: first };
}

/**
 * The dates of a tour a list names (its dates are after today already): those in the customer's
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
    facts: poster.facts === null ? null : clientText(poster.facts, tour),
    dates: datesForAi(datesOfPoster(tour, poster)),
  };
}
```

Стало:

```ts
    facts: poster.facts === null ? null : clientText(poster.facts, tour),
    dates: datesForAi(datesOfPoster(tour, poster)),
    // Stage 10, part 100: whether a photo of it can go (none — the model promises none).
    has_photo: poster.photos.length > 0,
  };
}
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
import {
  clientText,
  datesOfPoster,
  EXCURSION_POSTER_DATES_HEAD,
```

Стало:

```ts
import {
  clientText,
  datesOfPoster,
  datesShown,
  EXCURSION_POSTER_DATES_HEAD,
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
/** The photos of a poster as the customer gets them, named by the tour and the poster. */
```

Стало:

```ts
/** What of a poster goes now (stage 10, part 100): posterSending. */
export type PosterSending = 'now' | 'photos' | 'before';

/** The mark of the text of a poster queued in the pass (filesQueued): it goes once. */
const posterMark = (poster: ExcursionPosterData): string => `poster:${poster.id}`;

/**
 * What of a poster goes now (stage 10, part 100; the owner, 13.12.2026: «Отправляет теперь
 * документ а фото нет» — the posters were shown as texts before their photos were uploaded): `now`
 * — its text and its photos; `photos` — its photos alone: its text went before without them, or the
 * customer asks for the photo (`photo`) after its text or its photo went; `before` — nothing: its
 * photo went (and the text with it), its text went and it has no photo, or the photo asked is
 * queued in the pass already. A photo is known by its own address — in the dialogue or queued in
 * the pass; the text by its words in the texts of the AI (posterSentBefore of the poster without
 * its photos) or by its mark of the pass. `again` — the whole poster.
 */
export function posterSending(
  tour: ExcursionTourData,
  poster: ExcursionPosterData,
  sent: SentExcursion,
  options: { again: boolean; photo?: boolean; queued?: Set<string> | undefined },
): PosterSending {
  if (options.again) return 'now';
  const queued = poster.photos.some((one) => options.queued?.has(one.url) === true);
  const photoSent = queued || poster.photos.some((one) => sent.urls.has(one.url));
  const textSent =
    options.queued?.has(posterMark(poster)) === true ||
    posterSentBefore(tour, { ...poster, photos: [] }, sent);
  if (options.photo === true && poster.photos.length > 0) {
    if (queued) return 'before';
    return photoSent || textSent ? 'photos' : 'now';
  }
  if (photoSent) return 'before';
  if (!textSent) return 'now';
  return poster.photos.length === 0 ? 'before' : 'photos';
}

/** A poster and its photos queued in the pass: neither goes twice. */
function queuePoster(
  queued: Set<string> | undefined,
  poster: ExcursionPosterData,
  sending: PosterSending,
): void {
  if (queued === undefined || sending === 'before') return;
  if (sending === 'now') queued.add(posterMark(poster));
  for (const photo of poster.photos) queued.add(photo.url);
}

/** The messages of a poster as `sending` says: its text in parts (`now`), then its photos. */
function posterPieces(
  tour: ExcursionTourData,
  picked: PickedPoster,
  channel: Channel | undefined,
  sending: 'now' | 'photos',
  parts: string[],
  files: { after: number; file: ReplyFile }[],
): void {
  if (sending === 'now') {
    parts.push(...posterParts(posterText(tour, picked.poster, picked.dates), channel));
  }
  for (const file of photosOf(tour, picked.poster)) files.push({ after: parts.length, file });
}

/** The photos of a poster as the customer gets them, named by the tour and the poster. */
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
  /** `now` — it goes; `before` — the dialogue has it; null — no poster (the block of part 97). */
  posterSent: 'now' | 'before' | null;
```

Стало:

```ts
  /**
   * `now` — it goes; `photos` — its photos alone, its text went before (stage 10, part 100);
   * `before` — the dialogue has it; null — no poster (the block of part 97).
   */
  posterSent: PosterSending | null;
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
    } else if (!options.again && posterSentBefore(one.tour, picked.poster, sent)) {
      posterSent = 'before';
    } else {
      parts.push(...posterParts(posterText(one.tour, picked.poster, picked.dates), channel));
      for (const file of photosOf(one.tour, picked.poster))
        files.push({ after: parts.length, file });
      posterSent = 'now';
    }
```

Стало:

```ts
    } else {
      // Stage 10, part 100: a photo by its own file — a poster shown as a text before its photos
      // were uploaded gets its photos alone.
      posterSent = posterSending(one.tour, picked.poster, sent, options);
      if (posterSent !== 'before') {
        posterPieces(one.tour, picked, channel, posterSent, parts, files);
        queuePoster(options.queued, picked.poster, posterSent);
      }
    }
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
/**
 * A tour of a showing as the model reads it (search_excursion_tours): the tour (excursionForAi),
```

Стало:

```ts
/** The poster of one tour get_excursion_tour sends (stage 10, part 100): what became of it. */
export interface TourPosterShowing {
  poster: ExcursionPosterData;
  dates: ExcursionTourDate[];
  /** As posterSending; `no_photo` — the photo asked, the poster has none: nothing goes. */
  sent: PosterSending | 'no_photo';
}

/**
 * The poster of a tour the customer named or chose (get_excursion_tour, stage 10, part 100: the
 * owner's «Комби» with the dates of the dialogue got the PDF and no poster): the poster of the
 * customer's dates — of the first of the tour's dates in the window, else of the nearest to it; no
 * dates — only when the customer asks for the photo: of the nearest date. What of it goes
 * (posterSending: the photo by its own file, the text once); `list` — its messages, null — nothing
 * goes. Null — no dates and no photo asked, or no poster with a text for them.
 */
export function tourPosterList(
  tour: ExcursionTourData,
  window: ExcursionWindow | null,
  channel: Channel | undefined,
  sent: SentExcursion,
  options: { again: boolean; photo: boolean; queued?: Set<string> | undefined },
): { list: ReplyList | null; showing: TourPosterShowing } | null {
  if (window === null && !options.photo) return null;
  const picked = posterOf({ tour, ...datesShown(tour.dates, window) });
  if (picked === null) return null;
  const { poster, dates } = picked;
  if (options.photo && poster.photos.length === 0) {
    return { list: null, showing: { poster, dates, sent: 'no_photo' } };
  }
  const sending = posterSending(tour, poster, sent, options);
  const showing: TourPosterShowing = { poster, dates, sent: sending };
  if (sending === 'before') return { list: null, showing };
  const parts: string[] = [];
  const files: { after: number; file: ReplyFile }[] = [];
  posterPieces(tour, picked, channel, sending, parts, files);
  queuePoster(options.queued, poster, sending);
  return {
    list: {
      kind: 'excursions',
      // Its own key: a search of the pass keeps its list (addReplyList drops a list of the same key).
      key: `${excursionListKey(tour.country)}:${tour.id}`,
      text: parts.join('\n\n'),
      parts,
      count: 1,
      ...(files.length === 0 ? {} : { files }),
    },
    showing,
  };
}

/**
 * A tour of a showing as the model reads it (search_excursion_tours): the tour (excursionForAi),
```

#### Правка `apps/api/src/conversations/reply-list.ts`

Было:

```ts
    kind: lists.some((list) => list.kind === 'hotels') ? 'hotels' : 'variants',
```

Стало:

```ts
    // Stage 10, part 100: the posters of a search and of a tour named are the excursion tours still.
    kind: lists.some((list) => list.kind === 'hotels')
      ? 'hotels'
      : lists.every((list) => list.kind === 'excursions')
        ? 'excursions'
        : 'variants',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  posterShowingForAi,
  programOf,
} from './excursion-posters.js';
```

Стало:

```ts
  posterShowingForAi,
  programOf,
  tourPosterList,
} from './excursion-posters.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  excursionPeriods,
  type ExcursionWindow,
  findExcursionTour,
  tourNameForAi,
```

Стало:

```ts
  excursionPeriods,
  excursionWindow,
  findExcursionTour,
  posterForAi,
  tourNameForAi,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const ExcursionTourInput = z.object({ tour: ExcursionName, send_again: SendAgain });
```

Стало:

```ts
const ExcursionTourInput = z.object({
  tour: ExcursionName,
  send_again: SendAgain,
  // Stage 10, part 100: late fields — the customer's dates, the photo asked.
  date_from: IsoDate.nullable().describe(
    'Первая дата вылета, которую клиент назвал в диалоге, ГГГГ-ММ-ДД (как в search_excursion_tours); null - даты не называл',
  ),
  date_to: IsoDate.nullable().describe(
    'Последняя дата вылета клиента, ГГГГ-ММ-ДД; null - та же, что date_from, или даты не называл',
  ),
  photo: z
    .boolean()
    .nullable()
    .describe(
      'true - клиент просит фото, картинку или афишу этого тура: уйдёт фото афиши его дат (её текст - если его ещё не было в диалоге); иначе null',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What search_excursion_tours tells the model of the posters sent (stage 10, part 99). */
```

Стало:

```ts
/**
 * What get_excursion_tour tells of the poster of the customer's dates it sends (stage 10, part 100;
 * the owner's dialogue of 13.12.2026: «Комби» got the PDF and no poster).
 */
const EXCURSION_TOUR_POSTER =
  'poster - афиша тура на даты клиента. sent: now - её текст турфирмы (даты, цены, что включено, доплаты) и фото клиент получит перед твоим ответом: сам это не перечисляй и о том, что афиша пришла отдельно, не пиши; photos - её текст уже был в диалоге, сейчас уходят только её фото: одной фразой скажи, что отправляешь фото; before - афиша с фото уже была в диалоге: снова не обещай (просит ещё раз - send_again: true); no_photo - фото у этой афиши нет: скажи, что фото пришлёт менеджер, и вызови note_for_manager.';
/**
 * ... of the photos of the tour's posters (stage 10, part 100; the owner: «Отправляет теперь
 * документ а фото нет» — the model said «Фото тура отправить не могу» while the photo was there).
 */
const POSTER_PHOTOS_SOME =
  'posters.has_photo - есть ли фото у афиши. Клиент просит фото, картинку или афишу тура - вызови get_excursion_tour с photo: true и датами клиента, если он их называл: фото афиши уйдёт ему; у афиши его дат фото нет - скажи, что фото пришлёт менеджер, и вызови note_for_manager. Не пиши, что отправить фото не можешь.';
const POSTER_PHOTOS_NONE =
  'Фото у этого тура нет: фото не обещай; просит фото - скажи, что фото пришлёт менеджер, и вызови note_for_manager.';
/** What search_excursion_tours tells the model of the posters sent (stage 10, part 99). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
poster.sent: before - эта афиша уже была в диалоге и сейчас не отправлена; прислать снова - только если клиент сам просит (send_again: true).
```

Стало:

```ts
poster.sent: before - эта афиша уже была в диалоге и сейчас не отправлена; прислать снова - только если клиент сам просит (send_again: true). poster.sent: photos - текст этой афиши уже был в диалоге, сейчас уходят только её фото: одной фразой скажи, что отправляешь фото.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const first = input.date_from ?? input.date_to;
        const last = input.date_to ?? input.date_from;
        const window: ExcursionWindow | null =
          first === null || last === null
            ? null
            : { from: first <= last ? first : last, to: first <= last ? last : first };
```

Стало:

```ts
        const window = excursionWindow(input.date_from, input.date_to);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'Программа и подробности экскурсионного тура по названию из ответа search_excursion_tours: программа по дням, что включено, доплаты, все даты с ценой от, «Важно знать» (facts) и афиши (posters). Вызывай на вопрос клиента о программе, составе, условиях, датах, группе, переездах или авиакомпании экскурсионного тура и когда клиент выбрал тур (не find_facts). PDF программы уходит клиенту сам (program_pdf).',
      schema: ExcursionTourInput,
      // Stage 10, part 99: `send_again` came after the tool.
      lateFields: ['send_again'],
```

Стало:

```ts
        'Программа и подробности экскурсионного тура по названию из ответа search_excursion_tours: программа по дням, что включено, доплаты, все даты с ценой от, «Важно знать» (facts) и афиши (posters). Вызывай на вопрос клиента о программе, составе, условиях, датах, группе, переездах или авиакомпании экскурсионного тура и когда клиент выбрал тур (не find_facts). PDF программы уходит клиенту сам (program_pdf). Клиент назвал или выбрал тур, а даты его поездки в диалоге известны, - передай date_from и date_to: афиша тура на эти даты (текст турфирмы с ценами и фото) уйдёт ему перед твоим ответом, если её ещё не было (poster). Просит фото, картинку или афишу тура - photo: true (и даты, если известны).',
      schema: ExcursionTourInput,
      // Stage 10, part 99: `send_again` came after the tool; part 100: the dates and the photo.
      lateFields: ['send_again', 'date_from', 'date_to', 'photo'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The PDF of the program after the reply (stage 10, part 99): once a dialogue.
        const sent =
          tour.programFile == null
            ? NOTHING_SENT
            : ((await this.excursions.sent?.(context.conversationId)) ?? NOTHING_SENT);
        const program = programOf(tour, context.channel, sent, {
          again: input.send_again === true,
          queued: context.filesQueued,
        });
        const extra =
          tour.facts != null || (tour.posters ?? []).length > 0 || program.status !== 'none';
        return {
          output: {
            status: 'found',
            ...excursionDetailsForAi(tour),
            ...(program.status === 'none' ? {} : { program_pdf: program.status }),
            message: extra ? `${EXCURSION_DETAILS} ${EXCURSION_DETAILS_FILES}` : EXCURSION_DETAILS,
          },
          ...(program.file === undefined ? {} : { files: [program.file] }),
        };
```

Стало:

```ts
        // Stage 10, part 100: the poster of the customer's dates before the reply (the owner's
        // «Комби» got the PDF and no poster), or its photo asked; the PDF of the program after the
        // reply (stage 10, part 99), once a dialogue.
        const window = excursionWindow(input.date_from, input.date_to);
        const photo = input.photo === true;
        const sent =
          tour.programFile == null && window === null && !photo
            ? NOTHING_SENT
            : ((await this.excursions.sent?.(context.conversationId)) ?? NOTHING_SENT);
        const poster = tourPosterList(tour, window, context.channel, sent, {
          again: input.send_again === true,
          photo,
          queued: context.filesQueued,
        });
        const program = programOf(tour, context.channel, sent, {
          again: input.send_again === true,
          queued: context.filesQueued,
        });
        const posters = tour.posters ?? [];
        const extra = tour.facts != null || posters.length > 0 || program.status !== 'none';
        const photosTold = posters.some((one) => one.photos.length > 0)
          ? POSTER_PHOTOS_SOME
          : POSTER_PHOTOS_NONE;
        const posterTold =
          poster === null
            ? {}
            : {
                poster: {
                  ...posterForAi(tour, poster.showing.poster),
                  sent: poster.showing.sent,
                },
              };
        return {
          output: {
            status: 'found',
            ...excursionDetailsForAi(tour),
            ...posterTold,
            ...(program.status === 'none' ? {} : { program_pdf: program.status }),
            message: [
              EXCURSION_DETAILS,
              ...(extra ? [EXCURSION_DETAILS_FILES] : []),
              ...(poster === null ? [] : [EXCURSION_TOUR_POSTER]),
              photosTold,
            ].join(' '),
          },
          ...(poster?.list == null ? {} : { list: poster.list }),
          ...(program.file === undefined ? {} : { files: [program.file] }),
        };
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/ai/excursion-posters.spec.ts apps/api/src/ai/excursion-tours-for-ai.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/conversations/reply-list.spec.ts apps/api/src/ai/excursion-dates-first.spec.ts apps/api/src/ai/eval/ai-eval-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
```

Вывод: `Test Files  7 passed (7)`, `Tests  62 passed (62)`; `tsc` — без ошибок; `prettier` и `eslint` изменённых файлов — без замечаний.

- [ ] **Step 5: Коммит**

```bash
git add -A apps/api/src && git commit -m "feat: the photo of a poster known by its own file, the photo sent on request, the poster of a tour named for the customer's dates (stage 10, part 100)"
```

### Task 3: Бот не обещает файл, которого не отправляет — статусы PDF и проверка ответа

**Files:**
- Modify: `apps/api/src/ai/reply-checks.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/excursion-posters.ts`, `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Modify (тесты): `apps/api/src/ai/reply-checks.spec.ts`, `apps/api/src/ai/ai-turn-excursions.spec.ts`, `apps/api/src/ai/ai-excursion-tools.spec.ts`, `apps/api/src/ai/ai-context-excursions.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток `AI_RULES`), `apps/api/src/ai/eval/ai-eval-photos.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/reply-checks.spec.ts`

Было:

```ts
import { asksForContact, consentIn, datesIn, unknownDates } from './reply-checks.js';
```

Стало:

```ts
import {
  asksForContact,
  consentIn,
  datesIn,
  filePromised,
  NOTHING_GOING,
  unknownDates,
} from './reply-checks.js';
```

#### Правка `apps/api/src/ai/reply-checks.spec.ts`

Было:

```ts
  it('knows the question of the name or the phone', () => {
    expect(asksForContact('Отлично! Как к вам обращаться?')).toBe(true);
    expect(asksForContact('Напишите, пожалуйста, ваше имя и телефон')).toBe(true);
    expect(asksForContact('Подобрала ещё варианты')).toBe(false);
  });
});
```

Стало:

```ts
  it('knows the question of the name or the phone', () => {
    expect(asksForContact('Отлично! Как к вам обращаться?')).toBe(true);
    expect(asksForContact('Напишите, пожалуйста, ваше имя и телефон')).toBe(true);
    expect(asksForContact('Подобрала ещё варианты')).toBe(false);
  });
});

/** The owner's dialogue of 13.12.2026: «Отправляю подробную программу тура в PDF» — no PDF went. */
describe('a file promised that does not go (stage 10, part 100)', () => {
  it('reads a promise of a document, a PDF, a program sent now — Russian and Kyrgyz', () => {
    for (const reply of [
      'Отправляю подробную программу тура в PDF.\n\nПодселение учла.',
      'Сейчас пришлю программу тура.',
      'Прикрепляю PDF с программой.',
      'Высылаю вам документ с программой.',
      'Направляю программу файлом.',
      'Вот программа тура в PDF.',
      'Программа тура отправлена.',
      'Программаны PDF түрүндө жөнөтөм.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, 'document']);
    }
  });

  it('reads a promise of a photo sent now', () => {
    for (const reply of [
      'Отправляю фото тура.',
      'Сейчас скину фотографии.',
      'Сүрөттөрдү жиберем.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, 'photo']);
    }
  });

  it('passes the usual replies: a lead or a request to the manager, the manager sends, a list, a question, a negation', () => {
    for (const reply of [
      'Отправлю заявку менеджеру, он свяжется с вами.',
      'Подробную программу файлом пришлёт менеджер.',
      'Менеджер отправит вам программу в PDF.',
      'Пришлю подборку отелей.',
      'Хотите, отправлю программу в PDF?',
      'Программу файлом сейчас отправить не могу, её пришлёт менеджер.',
      'Не отправляю файлы в Instagram, программу пришлёт менеджер.',
      'Отправляю запрос менеджеру на программу.',
      'Программу я отправляла выше.',
      'Отправляю программу тура текстом: день 1 - Стамбул.',
      'В программе Стамбул, Троя и Памуккале.',
      'Фото скинула вам выше.',
    ]) {
      expect([reply, filePromised(reply, NOTHING_GOING)]).toEqual([reply, undefined]);
    }
  });

  it('passes the promise of a file that goes in the pass; the other kind is still read', () => {
    expect(filePromised('Отправляю программу тура в PDF.', { document: true, photo: false })).toBe(
      undefined,
    );
    expect(filePromised('Отправляю фото отеля.', { document: false, photo: true })).toBe(undefined);
    expect(filePromised('Отправляю фото и программу.', { document: true, photo: false })).toBe(
      'photo',
    );
  });
});
```

#### Правка `apps/api/src/ai/ai-turn-excursions.spec.ts`

Было:

```ts
import type { ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
```

Стало:

```ts
import type { ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger, filesGoing, REPLY_CHECK } from './ai-turn.js';
```

#### Правка `apps/api/src/ai/ai-turn-excursions.spec.ts`

Было:

```ts
    expect(fresh.contexts[0]!.excursionDatesAsked).toBeUndefined();
  });
});
```

Стало:

```ts
    expect(fresh.contexts[0]!.excursionDatesAsked).toBeUndefined();
  });
});

const PDF = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/pdf',
  mimeType: 'application/pdf',
  fileName: 'Великолепный век - программа.pdf',
  caption: 'Программа тура «Великолепный век»',
} as const;
const PHOTO = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/p',
  mimeType: 'image/jpeg',
  fileName: 'Великолепный век - Январь-март.jpg',
  caption: null,
} as const;

describe('a file the reply promises and the pass does not send (stage 10, part 100)', () => {
  it('asks once to write again «Отправляю … PDF» of a tour without a PDF; the new reply goes', async () => {
    const { reply, calls, requests } = await pass(
      { ...CONTEXT, turnSaid: 'А есть документ?\nС подселением' },
      [
        modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
        modelText('Отправляю подробную программу тура в PDF.\n\nПодселение учла.'),
        modelCall('note_for_manager', { note: 'Клиент просит программу тура файлом' }),
        modelText('Подробную программу файлом пришлёт менеджер.\nПодселение учла.'),
      ],
      { get_excursion_tour: { output: { status: 'found', program_pdf: 'none' } } },
    );

    expect(reply.text).toBe('Подробную программу файлом пришлёт менеджер.\nПодселение учла.');
    expect(reply.files).toBeNull();
    expect(calls.map((call) => call.name)).toEqual([
      'get_excursion_tour',
      REPLY_CHECK,
      'note_for_manager',
    ]);
    expect(calls[1]!.output).toEqual({
      status: 'file_promised',
      file: 'document',
      rewritten: true,
    });
    expect(JSON.stringify(requests[2]!.input)).toContain(
      'подробную программу файлом пришлёт менеджер',
    );
  });

  it('lets the PDF told go with the document of the pass, the photos of a hotel and of a poster with theirs', async () => {
    const sent = await pass(
      CONTEXT,
      [
        modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
        modelText('Отправляю программу тура в PDF.'),
      ],
      {
        get_excursion_tour: { output: { status: 'found', program_pdf: 'sent_now' }, files: [PDF] },
      },
    );
    expect(sent.reply.files).toEqual([PDF]);
    expect(sent.calls.map((call) => call.name)).toEqual(['get_excursion_tour']);

    const hotel = await pass(
      CONTEXT,
      [modelCall('send_hotel_photos', { hotel: 'Rixos' }), modelText('Отправляю фото отеля.')],
      {
        send_hotel_photos: {
          output: { status: 'sent' },
          photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg'] },
        },
      },
    );
    expect(hotel.calls.map((call) => call.name)).toEqual(['send_hotel_photos']);

    const poster = await pass(
      CONTEXT,
      [
        modelCall('get_excursion_tour', { tour: 'Великолепный век', photo: true }),
        modelText('Отправляю фото афиши.'),
      ],
      {
        get_excursion_tour: {
          output: { status: 'found', poster: { sent: 'photos' } },
          list: {
            kind: 'excursions',
            text: '',
            parts: [],
            count: 1,
            files: [{ after: 0, file: PHOTO }],
          },
        },
      },
    );
    expect(poster.calls.map((call) => call.name)).toEqual(['get_excursion_tour']);
  });

  it('lets the reply go as it is the second time, the check recorded', async () => {
    const { reply, calls } = await pass(CONTEXT, [
      modelText('Отправляю фото тура.'),
      modelText('Отправляю фото тура.'),
    ]);
    expect(reply.text).toBe('Отправляю фото тура.');
    expect(calls.map((call) => [call.output?.['file'], call.output?.['rewritten']])).toEqual([
      ['photo', true],
      ['photo', false],
    ]);
  });

  it('counts the files that go: of the reply, of its lists, the photos of a hotel; no document to Instagram', () => {
    const none = { files: [], lists: [], photos: null };
    expect(filesGoing({ ...none, channel: 'whatsapp' })).toEqual({
      document: false,
      photo: false,
    });
    expect(filesGoing({ ...none, files: [PDF], channel: 'whatsapp' })).toEqual({
      document: true,
      photo: false,
    });
    expect(filesGoing({ ...none, files: [PDF], channel: 'instagram' })).toEqual({
      document: false,
      photo: false,
    });
    expect(
      filesGoing({
        ...none,
        lists: [
          { kind: 'excursions', text: 'Афиша', count: 1, files: [{ after: 1, file: PHOTO }] },
        ],
        channel: 'whatsapp',
      }),
    ).toEqual({ document: false, photo: true });
    expect(
      filesGoing({
        ...none,
        photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg'] },
        channel: undefined,
      }),
    ).toEqual({ document: false, photo: true });
  });
});
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    expect(String(result.output['message'])).toContain(
      'poster.sent: photos - текст этой афиши уже был в диалоге, сейчас уходят только её фото',
    );
  });
});
```

Стало:

```ts
    expect(String(result.output['message'])).toContain(
      'poster.sent: photos - текст этой афиши уже был в диалоге, сейчас уходят только её фото',
    );
  });
});

/** No file promised that does not go (stage 10, part 100; the owner's dialogue of 13.12.2026). */
describe('no file promised that does not go (stage 10, part 100)', () => {
  it('tells the model of a tour without a PDF that no file goes and the manager sends it', async () => {
    const details = await call(toolsWith([VEK]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(details.output['program_pdf']).toBe('none');
    expect(details.files).toBeUndefined();
    const message = String(details.output['message']);
    expect(message).toContain('program_pdf: none - PDF программы у этого тура нет');
    expect(message).toContain(
      'подробную программу файлом пришлёт менеджер, и вызови note_for_manager',
    );
    expect(message).toContain('Фото у этого тура нет: фото не обещай');
    expect(message.endsWith('Закончи одним вопросом.')).toBe(true);
  });

  it('tells the model of the posters which PDF does not go now; of a list without posters — no files', async () => {
    const WITH_POSTER: ExcursionTourData = {
      ...VEK,
      posters: [
        {
          id: 'p',
          title: 'Январь–март',
          text: '*РАСПИСАНИЕ*',
          facts: null,
          startsOn: inDays(10),
          endsOn: inDays(40),
          photos: [],
        },
      ],
    };
    const posters = await call(
      toolsWith([WITH_POSTER, { ...VEK, id: 'other', name: 'Бест-комби' }]),
      'search_excursion_tours',
      { country: 'Турция', date_from: inDays(14), date_to: inDays(14) },
      { channel: 'whatsapp', filesQueued: new Set() },
    );
    const [tour] = posters.output['tours'] as Record<string, unknown>[];
    expect(tour).toMatchObject({ poster: { has_photo: false }, program_pdf: 'none' });
    const message = String(posters.output['message']);
    expect(message).toContain('PDF сейчас не уходит: не пиши, что отправляешь его');
    expect(message).toContain('poster.has_photo: false - фото этой афиши нет');

    const list = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Турция',
      date_from: inDays(14),
      date_to: inDays(14),
    });
    expect(String(list.output['message'])).toContain(
      'Фото и PDF с этим списком не уходят: не пиши, что отправляешь их.',
    );
  });
});
```

#### Правка `apps/api/src/ai/ai-context-excursions.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('не умножай на число туристов');
  });
```

Стало:

```ts
    expect(AI_RULES).toContain('не умножай на число туристов');
    // Stage 10, part 100: the files go by the code, and are promised only when they go.
    expect(AI_RULES).toContain(
      'пиши, только когда инструмент сказал, что он уходит в этом ходе; иначе - что его пришлёт менеджер (note_for_manager)',
    );
    expect(AI_RULES).not.toContain('Файлы и картинки туров не отправляй');
  });
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 97: the excursion tours — their tools, the price from with the fee on arrival,
    // their city, no partner, no files; the price, the search and the lead of them, +1094.
```

Стало:

```ts
    // Stage 10, part 97: the excursion tours — their tools, the price from with the fee on arrival,
    // their city, no partner, no files; the price, the search and the lead of them, +1094.
    // Stage 10, part 100: the files of the tours by the code, promised only when they go; the
    // photo asked by get_excursion_tour, +301.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        63 +
        1094,
    );
```

Стало:

```ts
        63 +
        1094 +
        301,
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 97: the excursion tours — their tools, the price from with the fee on arrival, their
      // city, no partner, no files.
    ).toBe('57b880fe0e856dc82c7845a42a2dfcac1614f87a070f8be10f78c83d0754e8c3');
```

Стало:

```ts
      // part 97: the excursion tours — their tools, the price from with the fee on arrival, their
      // city, no partner, no files.
      // part 100: the files of the tours by the code, promised only when they go; the photo asked.
    ).toBe('9ea22314d1587f77e1784e2afe632b16ce7c0676da419e5930fdaafca3b42c8d');
```

#### Правка `apps/api/src/ai/eval/ai-eval-photos.spec.ts`

В этом сценарии фото не уходит (`send_hotel_photos` отвечает `unknown_offer`: семье в первом ходе список не показан), а заготовленный ответ говорил «Отправляю фото» — новая проверка ответа просит его переписать, и у сценария кончаются шаги (`turn_failed`). Проверяется здесь вид фото (`show`), поэтому заготовленный ответ — без обещания отправки.

Было:

```ts
    for (const show of ['room_kids', 'room']) {
      const { report } = await run(
        'ru-209-photos-child-room',
        { show },
        'Отправляю фото номера, где вы разместитесь втроём.\nОформить заявку?',
        family,
      );
      expect([show, report.violations]).toEqual([show, []]);
    }
    const { report } = await run(
      'ru-209-photos-child-room',
      { show: 'pool' },
      'Отправляю фото бассейна.\nОформить заявку?',
      family,
    );
```

Стало:

```ts
    // Stage 10, part 100: no photo goes in this dialogue (send_hotel_photos answers unknown_offer —
    // the family was shown no list): «Отправляю фото» would be written again by the check of the
    // reply; the kind of the photos asked is what is checked here.
    for (const show of ['room_kids', 'room']) {
      const { report } = await run(
        'ru-209-photos-child-room',
        { show },
        'Подобрала фото номера, где вы разместитесь втроём.\nОформить заявку?',
        family,
      );
      expect([show, report.violations]).toEqual([show, []]);
    }
    const { report } = await run(
      'ru-209-photos-child-room',
      { show: 'pool' },
      'Подобрала фото бассейна.\nОформить заявку?',
      family,
    );
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/reply-checks.spec.ts apps/api/src/ai/ai-turn-excursions.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/ai/ai-context-excursions.spec.ts apps/api/src/ai/prompt-additions.spec.ts
```

Вывод: `Test Files  4 failed | 1 passed (5)`, `Tests  10 failed | 45 passed (55)` — `filePromised is not a function`, `filesGoing is not a function`; «Отправляю подробную программу тура в PDF» уходит без проверки; у тура без PDF нет `program_pdf` (`expected undefined to be 'none'`); в ответе с афишами нет `program_pdf: 'none'`; в `AI_RULES` старое «Файлы и картинки туров не отправляй». Предел `prompt-additions.spec.ts` проходил и до кода. Полный прогон модульных тестов API после кода нашёл ещё два: отпечаток `AI_RULES` (`settings-in-texts.spec.ts`) и `ru-209` (`ai-eval-photos.spec.ts`, `turn_failed`: заготовленное «Отправляю фото» при `unknown_offer`) — правки выше.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/reply-checks.ts`

Было:

```ts
/** The summary of the handoff the code makes of a consent unanswered (the manager reads it). */
export const consentSummary = (said: string): string =>
  `Клиент согласился на вариант («${said.trim().slice(0, 200)}»), а заявка не оформлена: оформите бронь.`;
```

Стало:

```ts
/** The summary of the handoff the code makes of a consent unanswered (the manager reads it). */
export const consentSummary = (said: string): string =>
  `Клиент согласился на вариант («${said.trim().slice(0, 200)}»), а заявка не оформлена: оформите бронь.`;

/** What of the files goes to the customer with the reply of a pass (stage 10, part 100). */
export interface FilesGoing {
  document: boolean;
  photo: boolean;
}

/** Nothing goes. */
export const NOTHING_GOING: FilesGoing = { document: false, photo: false };

/** A kind of a file a reply may promise (stage 10, part 100). */
export type PromisedFile = keyof FilesGoing;

/**
 * A verb of sending now or next, of the first person (stage 10, part 100: «Отправляю подробную
 * программу тура в PDF» while no file went), Russian and Kyrgyz: not of the past («отправляла
 * выше»), not of another («менеджер пришлёт»), not an infinitive («могу отправить»).
 */
const SEND_VERB = String.raw`(?:отправля(?:ю|ем)|высыла(?:ю|ем)|присыла(?:ю|ем)|прикрепля(?:ю|ем)|направля(?:ю|ем)|пересыла(?:ю|ем)|скидыва(?:ю|ем)|прилага(?:ю|ем)|отправлю|отправим|вышлю|вышлем|пришлю|пришл[её]м|прикреплю|прикрепим|направлю|направим|перешлю|перешл[её]м|скину|скинем|приложу|приложим|жөнөтөм|жөнөтөбүз|жиберем|жиберебиз|жөнөтүп\s+жатам|жиберип\s+жатам|тиркейм|тиркеп\s+жатам)(?!\p{L})`;
/** A file said sent: «программа отправлена», «PDF прикреплён». */
const SENT_WORD = String.raw`(?:отправлен|выслан|прикреплен|прикреплён|направлен|приложен)\p{L}*`;
/** Up to three words between the verb and the file, none across a comma, a dot or a dash. */
const GAP = String.raw`(?:\s+[^\s,;:.!?—–]+){0,3}?\s+`;
/** The words of a file of each kind. */
const FILE_WORDS: Readonly<Record<PromisedFile, string>> = {
  document: String.raw`(?:pdf|пдф|файл|документ|программ)\p{L}*`,
  photo: String.raw`(?:фото|фотк|снимк|картинк|изображени|сүрөт)\p{L}*`,
};
/** The file itself after «вот»: «Вот программа тура в PDF», «вот фото» (not «вот программа:»). */
const HERE_WORDS: Readonly<Record<PromisedFile, string>> = {
  document: String.raw`(?:pdf|пдф|файл|документ)\p{L}*`,
  photo: FILE_WORDS.photo,
};
/** A promise of each kind: the verb and the file, the file and the verb, «вот» and the file. */
const PROMISES = (['document', 'photo'] as const).map(
  (kind) =>
    [
      kind,
      new RegExp(
        String.raw`(?<!\p{L})(?:${SEND_VERB}${GAP}${FILE_WORDS[kind]}|${FILE_WORDS[kind]}${GAP}(?:${SEND_VERB}|${SENT_WORD})|вот${GAP}${HERE_WORDS[kind]})`,
        'iu',
      ),
    ] as const,
);
/** A promise of the manager, of a request or of a lead to him: not of a file to the customer. */
const NOT_TO_CUSTOMER = /менеджер|запрос|заявк|вопрос|пометк|просьб/iu;
/** The promise denied: «не отправляю». */
const DENIED = /(?<!\p{L})(?:не|нельзя)\s+$/iu;

/**
 * The kind of a file the reply promises to send now while the pass sends none of it (stage 10,
 * part 100; the owner's dialogue of 13.12.2026: «Отправляю подробную программу тура в PDF.» — the
 * tour had no PDF, nothing went): a sentence of a promise (PROMISES) that is not a question
 * («Хотите, отправлю PDF?»), not denied, not of the manager or a request to him, not of a text
 * («отправляю программу текстом»). Undefined — none.
 */
export function filePromised(reply: string, going: FilesGoing): PromisedFile | undefined {
  for (const sentence of reply.split(/(?<=[.!?\n])/u)) {
    const text = sentence.trim();
    if (text === '' || text.endsWith('?') || /текстом/iu.test(text)) continue;
    for (const [kind, promise] of PROMISES) {
      if (going[kind]) continue;
      const found = promise.exec(text);
      if (found === null || NOT_TO_CUSTOMER.test(found[0])) continue;
      if (DENIED.test(text.slice(0, found.index))) continue;
      return kind;
    }
  }
  return undefined;
}

/** What the model is told of a file promised that does not go (stage 10, part 100). */
export const REWRITE_FILE: Readonly<Record<PromisedFile, string>> = {
  document:
    'Проверка кода перед отправкой: в ответе ты пишешь, что отправляешь файл (PDF, программу, документ), а в этом ходе клиенту не уходит ни одного файла. Не пиши «отправляю», «высылаю», «прикрепляю». Клиент просит программу экскурсионного тура файлом - вызови get_excursion_tour и смотри program_pdf (уже был в диалоге, а клиент просит снова - с send_again: true): sent_now - файл уйдёт, так и скажи; иначе скажи, что подробную программу файлом пришлёт менеджер, вызови note_for_manager, а по содержанию ответь текстом. Перепиши ответ.',
  photo:
    'Проверка кода перед отправкой: в ответе ты пишешь, что отправляешь фото, а в этом ходе клиенту не уходит ни одного фото. Не пиши «отправляю», «высылаю» о фото. Фото отеля - send_hotel_photos; фото экскурсионного тура - get_excursion_tour с photo: true и датами клиента; фото нет - скажи, что фото пришлёт менеджер, и вызови note_for_manager. Перепиши ответ.',
};
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
import type { ReplyFile } from '../conversations/reply-files.js';
```

Стало:

```ts
import { filesForChannel, type ReplyFile } from '../conversations/reply-files.js';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
import type { AiHandoff } from '../conversations/system-notes.js';
```

Стало:

```ts
import type { AiHandoff } from '../conversations/system-notes.js';
import type { Channel } from '../db/schema.js';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
  consentSummary,
  REWRITE_CONSENT,
  rewriteDates,
  unknownDates,
} from './reply-checks.js';
```

Стало:

```ts
  consentSummary,
  filePromised,
  type FilesGoing,
  NOTHING_GOING,
  type PromisedFile,
  REWRITE_CONSENT,
  REWRITE_FILE,
  rewriteDates,
  unknownDates,
} from './reply-checks.js';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
            known: [...known, ...lists.map((list) => list.text)].join('\n'),
          });
```

Стало:

```ts
            known: [...known, ...lists.map((list) => list.text)].join('\n'),
            // Stage 10, part 100: what of the files goes — the photos of a hotel not with a list.
            going: filesGoing({
              files,
              lists,
              photos: lists.length > 0 || toolContext.choice !== undefined ? null : photos,
              channel: context.channel,
            }),
          });
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
                ...(checked.dates === undefined ? {} : { dates: checked.dates }),
```

Стало:

```ts
                ...(checked.dates === undefined ? {} : { dates: checked.dates }),
                ...(checked.file === undefined ? {} : { file: checked.file }),
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
/** A reply that failed a check: why, the days unknown, what the model is told. */
interface ReplyCheckFailed {
  code: 'dates_unknown' | 'consent_unanswered';
  dates?: string[];
  message: string;
}

/**
 * The checks of the reply (reply-checks.ts): the customer agreed to a variant shown and the pass
 * made no lead, no handoff, no note, and the reply asks no name or phone — `consent_unanswered`;
 * the reply names a day nothing of the dialogue has — `dates_unknown`. Undefined — it passes.
 */
export function checkReply(
  reply: string,
  pass: {
    said: string | undefined;
    offersShown: boolean;
    called: readonly string[];
    handoff: boolean;
    known: string;
  },
): ReplyCheckFailed | undefined {
```

Стало:

```ts
/** A reply that failed a check: why, the days unknown, the file promised, what the model is told. */
interface ReplyCheckFailed {
  code: 'dates_unknown' | 'consent_unanswered' | 'file_promised';
  dates?: string[];
  /** Of `file_promised` (stage 10, part 100): the kind of the file promised. */
  file?: PromisedFile;
  message: string;
}

/**
 * The files that go to the customer with the reply of a pass (stage 10, part 100): those of the
 * reply and of its lists the channel takes (filesForChannel: no document to Instagram; none told —
 * every one), and the photos of a hotel (none when a list goes: the caller passes null then).
 */
export function filesGoing(pass: {
  files: readonly ReplyFile[];
  lists: readonly ReplyList[];
  photos: ReplyPhotos | null;
  channel: Channel | undefined;
}): FilesGoing {
  const all = [
    ...pass.files,
    ...pass.lists.flatMap((list) => (list.files ?? []).map((one) => one.file)),
  ];
  const sent = pass.channel === undefined ? all : filesForChannel(all, pass.channel);
  return {
    document: sent.some((file) => file.kind === 'document'),
    photo: (pass.photos?.urls.length ?? 0) > 0 || sent.some((file) => file.kind === 'image'),
  };
}

/**
 * The checks of the reply (reply-checks.ts): the customer agreed to a variant shown and the pass
 * made no lead, no handoff, no note, and the reply asks no name or phone — `consent_unanswered`;
 * the reply names a day nothing of the dialogue has — `dates_unknown`; the reply promises a file
 * of a kind the pass sends none of (`going`; none told — nothing goes) — `file_promised` (stage
 * 10, part 100). Undefined — it passes.
 */
export function checkReply(
  reply: string,
  pass: {
    said: string | undefined;
    offersShown: boolean;
    called: readonly string[];
    handoff: boolean;
    known: string;
    going?: FilesGoing;
  },
): ReplyCheckFailed | undefined {
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
  if (dates.length > 0) return { code: 'dates_unknown', dates, message: rewriteDates(dates) };
  return undefined;
}
```

Стало:

```ts
  if (dates.length > 0) return { code: 'dates_unknown', dates, message: rewriteDates(dates) };
  const file = filePromised(reply, pass.going ?? NOTHING_GOING);
  if (file !== undefined) return { code: 'file_promised', file, message: REWRITE_FILE[file] };
  return undefined;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  posterShowingForAi,
  programOf,
  tourPosterList,
} from './excursion-posters.js';
```

Стало:

```ts
  posterShowingForAi,
  programOf,
  type ProgramStatus,
  tourPosterList,
} from './excursion-posters.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Клиент из другого города - скажи, что вылет из departure_city. Закончи одним вопросом: какой тур и какая дата нравятся или о каком рассказать подробнее.';
/** ... when no tour departs within the customer's dates (stage 10, part 97). */
```

Стало:

```ts
Клиент из другого города - скажи, что вылет из departure_city. Закончи одним вопросом: какой тур и какая дата нравятся или о каком рассказать подробнее. Фото и PDF с этим списком не уходят: не пиши, что отправляешь их.';
/** ... when no tour departs within the customer's dates (stage 10, part 97). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * What get_excursion_tour adds of «Важно знать», the posters and the PDF (stage 10, part 99; the
 * owner: «Это все доп инфа тоже. Чтобы бот знал все это»).
 */
const EXCURSION_DETAILS_FILES =
  'facts («Важно знать») и posters (афиши тура: period - даты, которые к ней относятся, facts - что турфирма говорит о них, например авиакомпания) - тоже данные турфирмы: на вопросы о группе, переездах, доплатах, авиакомпании на дату отвечай по ним; дата клиента - в period афиши. program_pdf: sent_now - PDF программы уйдёт клиенту сразу после твоего ответа: одной фразой скажи, что отправляешь программу; sent_before - он уже был в диалоге: снова не обещай (просит прислать ещё раз - вызови с send_again: true); not_in_instagram - в Instagram файл не отправить: отвечай по программе текстом, просит файл - скажи, что программу файлом пришлёт менеджер, и вызови note_for_manager. Закончи одним вопросом.';
```

Стало:

```ts
/**
 * What get_excursion_tour adds of «Важно знать» and the posters (stage 10, part 99; the owner: «Это
 * все доп инфа тоже. Чтобы бот знал все это»).
 */
const EXCURSION_DETAILS_FILES =
  'facts («Важно знать») и posters (афиши тура: period - даты, которые к ней относятся, facts - что турфирма говорит о них, например авиакомпания) - тоже данные турфирмы: на вопросы о группе, переездах, доплатах, авиакомпании на дату отвечай по ним; дата клиента - в period афиши.';
/**
 * What get_excursion_tour tells of the PDF of the program by its status (stage 10, part 99; part
 * 100 — the owner's dialogue of 13.12.2026: «Отправляю … в PDF» of a tour without one): a file that
 * does not go is never promised.
 */
const PROGRAM_PDF_TOLD: Readonly<Record<ProgramStatus, string>> = {
  sent_now:
    'program_pdf: sent_now - PDF программы уйдёт клиенту сразу после твоего ответа: одной фразой скажи, что отправляешь программу.',
  sent_before:
    'program_pdf: sent_before - PDF уже отправлен в этом диалоге и сейчас снова не уходит: не пиши, что отправляешь его; клиент просит прислать ещё раз - вызови с send_again: true.',
  not_in_instagram:
    'program_pdf: not_in_instagram - в Instagram файл не отправить: не пиши, что отправляешь его; отвечай по программе текстом, просит файл - скажи, что подробную программу файлом пришлёт менеджер, и вызови note_for_manager.',
  none: 'program_pdf: none - PDF программы у этого тура нет: не пиши «отправляю», «высылаю», «прикрепляю» программу, PDF, файл или документ; по содержанию отвечай текстом по program, просит документ - скажи, что подробную программу файлом пришлёт менеджер, и вызови note_for_manager.',
};
const EXCURSION_DETAILS_END = 'Закончи одним вопросом.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
program_pdf: sent_now - PDF программы уйдёт вместе с афишей.
```

Стало:

```ts
program_pdf: sent_now - PDF программы уйдёт вместе с афишей; другой program_pdf (not_sent, sent_before, not_in_instagram, none) - PDF сейчас не уходит: не пиши, что отправляешь его. poster.has_photo: false - фото этой афиши нет: фото не обещай, просят фото - его пришлёт менеджер (note_for_manager).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const extra = tour.facts != null || posters.length > 0 || program.status !== 'none';
```

Стало:

```ts
        const extra = tour.facts != null || posters.length > 0;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...(program.status === 'none' ? {} : { program_pdf: program.status }),
            message: [
              EXCURSION_DETAILS,
              ...(extra ? [EXCURSION_DETAILS_FILES] : []),
              ...(poster === null ? [] : [EXCURSION_TOUR_POSTER]),
              photosTold,
            ].join(' '),
```

Стало:

```ts
            // Stage 10, part 100: `none` told too — no PDF promised of a tour that has none.
            program_pdf: program.status,
            message: [
              EXCURSION_DETAILS,
              ...(extra ? [EXCURSION_DETAILS_FILES] : []),
              ...(poster === null ? [] : [EXCURSION_TOUR_POSTER]),
              PROGRAM_PDF_TOLD[program.status],
              photosTold,
              EXCURSION_DETAILS_END,
            ].join(' '),
```

#### Правка `apps/api/src/ai/excursion-posters.ts`

Было:

```ts
    ...(showing.program === null ? {} : { program_pdf: showing.program }),
```

Стало:

```ts
    // Stage 10, part 100: `none` told too — no PDF promised of a tour that has none.
    program_pdf: showing.program ?? 'none',
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Название принимающей компании или партнёра клиенту не называй - только название тура. Файлы и картинки туров не отправляй.
```

Стало:

```ts
Название принимающей компании или партнёра клиенту не называй - только название тура. Афиши, фото и PDF программы туров отправляет код по ответам инструментов (poster.sent, program_pdf): «отправляю», «высылаю», «прикрепляю» о файле или фото пиши, только когда инструмент сказал, что он уходит в этом ходе; иначе - что его пришлёт менеджер (note_for_manager). Фото тура по просьбе клиента - get_excursion_tour с photo: true.
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/ai/reply-checks.spec.ts apps/api/src/ai/ai-turn-excursions.spec.ts apps/api/src/ai/ai-turn-reply-check.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/ai/ai-context-excursions.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/excursion-posters.spec.ts apps/api/src/ai/eval/ai-eval-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursion-posters.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/eval/ai-eval-photos.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
```

Вывод: `Test Files  12 passed (12)`, `Tests  110 passed (110)`; `tsc` — без ошибок; `prettier` и `eslint` изменённых файлов — без замечаний.

- [ ] **Step 5: Коммит**

```bash
git add -A apps/api/src && git commit -m "feat: no file promised that does not go - program_pdf none told, the photos of the posters told, the reply checked for a file promised (stage 10, part 100)"
```

### Task 4: Тестовый чат показывает то, что получит клиент: афиша с разметкой, фото картинкой, PDF ссылкой

Владелец во время части: «Так все это можно ли проверять через тестовый чат в админке? Если нет, реализуй это все и там. Чтобы также работало.» Тестовый чат и так идёт через тот же `AiTurn`, те же `AiTools` (`testChatTools`: свои у него только поиск без диалога, симуляция заявки и передачи) и тот же `assembleContext` — значит, вопрос о датах, `any_dates`, отметка «даты спрошены», фото по просьбе, афиша выбранного тура и проверка ответа работают там тем же кодом; что уже отправлено, он узнаёт из истории (тексты и метки файлов `fileMark`, `sentFromTexts`). Не хватало вида: ответ — одна строка текста, фото и PDF — строками-метками. Теперь отчёт хода несёт `messages` — сообщения в порядке канала (части списка с файлами на своих местах, ответ, фото отеля, файлы после ответа), как их возьмёт WhatsApp (`filesForChannel`); панель рисует их: текст с разметкой WhatsApp (`*жирный*`, `_курсив_`, `~зачёркнутый~`, не внутри слова), фото — картинкой по адресу файла (ссылка открывает его), PDF — карточкой со ссылкой-именем файла (сервер отдаёт PDF на скачивание) и подписью. Строка `reply` не меняется — она история следующего хода с метками файлов. Тестовый чат — WhatsApp (`TestChatWorld`, `channel: 'whatsapp'`), выбора канала нет. Хода с `messages` нет (старые ходы) — показывается `reply`, как раньше. Новых таблиц и колонок нет: `messages` — поле JSON `report`.

**Files:**
- Modify: `packages/contracts/src/ai-test-chat.ts`
- Modify: `apps/api/src/ai/test-chat/test-chat-report.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`
- Create: `apps/admin/src/ai/whatsapp-text.tsx`, `apps/admin/src/ai/whatsapp-text.spec.tsx`
- Modify: `apps/admin/src/ai/test-chat-tab.tsx`, `apps/admin/src/i18n/ru-ai.ts`
- Modify (тесты): `apps/api/src/ai/test-chat/test-chat-report.spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`, `apps/admin/src/ai/test-chat-tab.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/test-chat/test-chat-report.spec.ts`

Было:

```ts
import { handoffView, reportOf, toolSummary, toolView } from './test-chat-report.js';
```

Стало:

```ts
import { handoffView, reportOf, sentMessages, toolSummary, toolView } from './test-chat-report.js';

const POSTER_PHOTO = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/p',
  mimeType: 'image/jpeg',
  fileName: 'Бест-комби - Январь-март.jpg',
  caption: null,
} as const;
const PROGRAM = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/pdf',
  mimeType: 'application/pdf',
  fileName: 'Бест-комби - программа.pdf',
  caption: 'Программа тура «Бест-комби»',
} as const;

/** What the panel shows of a turn as the customer gets it in WhatsApp (stage 10, part 100). */
describe('the messages of the test chat as the customer gets them (stage 10, part 100)', () => {
  it('orders the poster, its photo, the reply and the PDF as WhatsApp gets them', () => {
    expect(
      sentMessages({
        text: 'Это групповой тур с гидом.',
        list: {
          kind: 'excursions',
          text: '*БЕСТ КОМБИ*',
          parts: ['*БЕСТ КОМБИ*'],
          count: 1,
          files: [{ after: 1, file: POSTER_PHOTO }],
        },
        files: [PROGRAM],
        photos: null,
      }),
    ).toEqual([
      { kind: 'text', text: '*БЕСТ КОМБИ*' },
      { kind: 'image', url: POSTER_PHOTO.url, fileName: POSTER_PHOTO.fileName },
      { kind: 'text', text: 'Это групповой тур с гидом.' },
      { kind: 'document', url: PROGRAM.url, fileName: PROGRAM.fileName, caption: PROGRAM.caption },
    ]);
  });

  it('shows the photo alone of a poster whose text went, a list of one message, the photos of a hotel after the reply', () => {
    expect(
      sentMessages({
        text: 'Отправляю фото афиши.',
        list: {
          kind: 'excursions',
          text: '',
          parts: [],
          count: 1,
          files: [{ after: 0, file: POSTER_PHOTO }],
        },
        files: null,
        photos: null,
      }),
    ).toEqual([
      { kind: 'image', url: POSTER_PHOTO.url, fileName: POSTER_PHOTO.fileName },
      { kind: 'text', text: 'Отправляю фото афиши.' },
    ]);
    expect(
      sentMessages({
        text: 'Вот фото отеля.',
        list: { kind: 'hotels', text: '№1 Hotel', count: 1 },
        files: null,
        photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg', 'https://a.example/2.jpg'] },
      }),
    ).toEqual([
      { kind: 'text', text: '№1 Hotel' },
      { kind: 'text', text: 'Вот фото отеля.' },
      { kind: 'image', url: 'https://a.example/1.jpg', fileName: 'photo-1.jpg' },
      { kind: 'image', url: 'https://a.example/2.jpg', fileName: 'photo-2.jpg' },
    ]);
  });
});
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
import type { TurnSearch } from '../src/ai/test-chat/test-chat-tools.js';
```

Стало:

```ts
import type { TurnSearch } from '../src/ai/test-chat/test-chat-tools.js';
import type { ExcursionTourData } from '../src/excursions/excursion-tours.js';
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
  it('reads the history as it was sent, a voice message as its transcript, and greets no more after a reply', async () => {
```

Стало:

```ts
  it('checks the excursion tours as the customer gets them: the dates asked, the poster, its photo, the reply, the PDF, the photo asked (stage 10, part 100)', async () => {
    const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;
    const tour: ExcursionTourData = {
      id: 'vek',
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '300 USD с человека',
      singleFee: '200 USD',
      program: 'День 1. Стамбул.',
      partner: 'Наследие Турции',
      note: null,
      facts: null,
      dates: [
        { departsOn: '2099-01-02', price: 599, currency: 'USD' },
        { departsOn: '2099-12-26', price: 499, currency: 'USD' },
      ],
      posters: [
        {
          id: 'w',
          title: 'Январь–март',
          text: '*РАСПИСАНИЕ НА 2099* 🤩\n\n💵Сумма _обязательной доплаты 300$_ в туре',
          facts: null,
          startsOn: '2099-01-01',
          endsOn: '2099-03-31',
          photos: [{ id: 'w-1', url: file('w-1'), mimeType: 'image/jpeg' }],
        },
        {
          id: 'ny',
          title: 'Новогодняя дата',
          text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳\n\n💵Сумма _обязательной доплаты 300$_ в туре',
          facts: null,
          startsOn: '2099-12-20',
          endsOn: '2099-12-31',
          photos: [{ id: 'ny-1', url: file('ny-1'), mimeType: 'image/jpeg' }],
        },
      ],
      programFile: { id: 'pdf', url: file('pdf'), mimeType: 'application/pdf' },
    };
    const excursions = new TestChatRunner(
      db,
      fakeSearch,
      fakeOptions,
      settingsStub(settings),
      moduleRef.get(PromptsStore),
      fakeKnowledge,
      NO_HOTEL_DETAILS,
      NO_HOTEL_LINKS,
      model,
      moduleRef.get(AiRunLog),
      QUIET,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { active: () => Promise.resolve([structuredClone(tour)]) },
    );
    const asked = 'Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?';

    // No dates: nothing sent, the question of the dates.
    model.script(
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(asked),
    );
    const first = await turnWith({
      messages: [customer('Хотим экскурсионный тур по Турции')],
      shown: [],
    });
    expect(await excursions.run(first)).toEqual({ outcome: 'done' });
    const one = await turnRow(first);
    expect(lastOutput(model.requests.at(-1)!)).toMatchObject({
      status: 'dates_unknown',
      periods: ['«Январь-март»: 02.01.2099', '«Новогодняя дата»: 26.12.2099'],
    });
    expect(one.reply).toBe(asked);
    expect(one.report?.messages).toEqual([{ kind: 'text', text: asked }]);

    // The tour named with the date: its poster, its photo, the reply, the PDF — in the order of WhatsApp.
    const told = 'Это групповой тур с гидом по программе.\nОтправляю программу тура в PDF.';
    model.script(
      modelCall('get_excursion_tour', {
        tour: 'Великолепный век',
        date_from: '2099-01-02',
        date_to: '2099-01-02',
      }),
      modelText(told),
    );
    const history = [customer('Хотим экскурсионный тур по Турции'), ai(asked)];
    const second = await turnWith({
      messages: [...history, customer('Великолепный век на 2 января')],
      shown: [],
    });
    expect(await excursions.run(second)).toEqual({ outcome: 'done' });
    const two = await turnRow(second);
    const sent = two.report?.messages ?? [];
    expect(sent.map((one) => one.kind)).toEqual(['text', 'image', 'text', 'document']);
    const poster = sent[0]?.kind === 'text' ? sent[0].text : '';
    expect(poster).toContain('*РАСПИСАНИЕ НА 2099* 🤩');
    expect(poster).toContain('📅 02.01.2099 - 599 $');
    expect(sent[1]).toEqual({
      kind: 'image',
      url: file('w-1'),
      fileName: 'Великолепный век - Январь-март.jpg',
    });
    expect(sent[2]).toEqual({ kind: 'text', text: told });
    expect(sent[3]).toEqual({
      kind: 'document',
      url: file('pdf'),
      fileName: 'Великолепный век - программа.pdf',
      caption: 'Программа тура «Великолепный век»',
    });
    // The reply keeps the marks of the files: the next turn knows what went.
    expect(two.reply).toContain(`🖼️ Фото «Великолепный век - Январь-март.jpg»: ${file('w-1')}`);
    expect(two.reply).toContain(`📄 PDF «Великолепный век - программа.pdf»: ${file('pdf')}`);

    // The photo asked again: the photo alone, the text not twice.
    model.script(
      modelCall('get_excursion_tour', {
        tour: 'Великолепный век',
        date_from: '2099-01-02',
        date_to: '2099-01-02',
        photo: true,
      }),
      modelText('Отправляю фото афиши ещё раз.'),
    );
    const third = await turnWith({
      messages: [
        ...history,
        customer('Великолепный век на 2 января'),
        ai(two.reply!),
        customer('А фото есть?'),
      ],
      shown: [],
    });
    expect(await excursions.run(third)).toEqual({ outcome: 'done' });
    const three = await turnRow(third);
    expect(three.report?.messages).toEqual([
      { kind: 'image', url: file('w-1'), fileName: 'Великолепный век - Январь-март.jpg' },
      { kind: 'text', text: 'Отправляю фото афиши ещё раз.' },
    ]);
    // Nothing of the test is a message of a customer.
    const stored = await db.select({ n: count() }).from(messages).where(eq(messages.text, told));
    expect(stored[0]!.n).toBe(0);
  });

  it('reads the history as it was sent, a voice message as its transcript, and greets no more after a reply', async () => {
```

#### Файл `apps/admin/src/ai/whatsapp-text.spec.tsx`

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { whatsAppPieces } from './whatsapp-text.js';

/** The marks of WhatsApp as the customer sees them (stage 10, part 100: the test chat). */
describe('a text with the marks of WhatsApp', () => {
  it('makes bold, italic and struck what WhatsApp makes so, the marks gone', () => {
    render(
      <p data-testid="text">
        {whatsAppPieces('*РАСПИСАНИЕ НА 2027* 🤩\n_Стамбул ➡️ Троя_ и ~старая цена~')}
      </p>,
    );
    expect(screen.getByText('РАСПИСАНИЕ НА 2027').tagName).toBe('STRONG');
    expect(screen.getByText('Стамбул ➡️ Троя').tagName).toBe('EM');
    expect(screen.getByText('старая цена').tagName).toBe('S');
    expect(screen.getByTestId('text').textContent).toBe(
      'РАСПИСАНИЕ НА 2027 🤩\nСтамбул ➡️ Троя и старая цена',
    );
  });

  it('leaves a mark inside a word, a star of a hotel and a mark with a space inside as they are', () => {
    const text = 'код a_b_c, отель 5* и * не жирный *';
    render(<p data-testid="text">{whatsAppPieces(text)}</p>);
    expect(screen.getByTestId('text').textContent).toBe(text);
    expect(screen.getByTestId('text').querySelector('strong, em, s')).toBeNull();
  });
});
```

#### Правка `apps/admin/src/ai/test-chat-tab.spec.tsx`

Было:

```ts
  it('sends the message on Enter, as the button does', async () => {
```

Стало:

```ts
  it('shows the excursion tour as WhatsApp would: the poster with its marks, its photo as a picture, the reply, the PDF as a link (stage 10, part 100)', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    const photo = 'https://amin.example/api/excursion-files/p';
    const pdf = 'https://amin.example/api/excursion-files/pdf';
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(
        TURN_1,
        `*БЕСТ КОМБИ* на _январь_\n\n🖼️ Фото «Бест-комби - Январь-март.jpg»: ${photo}\n\nЭто групповой тур.\n\n📄 PDF «Бест-комби - программа.pdf»: ${pdf}`,
        {
          report: {
            ...done(TURN_1, '').report!,
            messages: [
              { kind: 'text', text: '*БЕСТ КОМБИ* на _январь_' },
              { kind: 'image', url: photo, fileName: 'Бест-комби - Январь-март.jpg' },
              { kind: 'text', text: 'Это групповой тур.' },
              {
                kind: 'document',
                url: pdf,
                fileName: 'Бест-комби - программа.pdf',
                caption: 'Программа тура «Бест-комби»',
              },
            ],
          },
        },
      ),
    });

    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Комби на январь');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    const picture = await screen.findByRole('img', { name: 'Фото «Бест-комби - Январь-март.jpg»' });
    expect(picture).toHaveAttribute('src', photo);
    expect(screen.getByText('БЕСТ КОМБИ').tagName).toBe('STRONG');
    expect(screen.getByText('январь').tagName).toBe('EM');
    const link = screen.getByRole('link', { name: 'Бест-комби - программа.pdf' });
    expect(link).toHaveAttribute('href', pdf);
    expect(screen.getByText('Программа тура «Бест-комби»')).toBeInTheDocument();
    expect(screen.queryByText(/🖼️ Фото|📄 PDF/u)).toBeNull();
    // The order of the channel: the poster, its photo, the reply, the PDF.
    const order = [
      screen.getByText('БЕСТ КОМБИ'),
      picture,
      screen.getByText('Это групповой тур.'),
      link,
    ];
    for (let at = 1; at < order.length; at += 1) {
      expect(
        order[at - 1]!.compareDocumentPosition(order[at]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    // The next turn's history keeps the reply with the marks of the files.
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_2, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_2}`, { status: 200, body: done(TURN_2, 'Хорошо.') });
    await user.type(screen.getByRole('textbox', { name: 'Сообщение клиента' }), 'Спасибо');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(await screen.findByText('Хорошо.')).toBeInTheDocument();
    const sent = posts(api)[1]?.body as { messages: { author: string; text: string }[] };
    expect(sent.messages[1]!.text).toContain(`🖼️ Фото «Бест-комби - Январь-март.jpg»: ${photo}`);
  });

  it('sends the message on Enter, as the button does', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/admin/src/ai/whatsapp-text.spec.tsx apps/admin/src/ai/test-chat-tab.spec.tsx
```

Вывод: `Test Files  3 failed (3)`, `Tests  3 failed | 13 passed (16)` — `sentMessages is not a function`; `Failed to resolve import "./whatsapp-text.js"`; в панели нет картинки (`Unable to find role="img" and name "Фото «Бест-комби - Январь-март.jpg»"`).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/ai-test-chat.ts`

Было:

```ts
/** What the turn did: the model, the prompts, the requests, the tokens, the cost, the tools. */
```

Стало:

```ts
/**
 * A message the customer would get of the turn, in the order of the channel (stage 10, part 100;
 * the owner: «можно ли проверять через тестовый чат … Чтобы также работало»): a text as WhatsApp
 * takes it (its marks `*жирный*`, `_курсив_`), a photo or a document at the address of its file.
 * Nothing is sent.
 */
export const TestChatSentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({ kind: z.literal('image'), url: z.string(), fileName: z.string() }),
  z.object({
    kind: z.literal('document'),
    url: z.string(),
    fileName: z.string(),
    caption: z.string().nullable(),
  }),
]);
export type TestChatSent = z.infer<typeof TestChatSentSchema>;

/** What the turn did: the model, the prompts, the requests, the tokens, the cost, the tools. */
```

#### Правка `packages/contracts/src/ai-test-chat.ts`

Было:

```ts
  tools: z.array(TestChatToolSchema),
  handoff: TestChatHandoffSchema.nullable(),
});
```

Стало:

```ts
  tools: z.array(TestChatToolSchema),
  handoff: TestChatHandoffSchema.nullable(),
  /**
   * The messages of a reply as the customer gets them in WhatsApp (stage 10, part 100); none — a
   * failed turn, or a turn before it: the panel shows `reply`.
   */
  messages: z.array(TestChatSentSchema).optional(),
});
```

#### Правка `apps/api/src/ai/test-chat/test-chat-report.ts`

Было:

```ts
import type { TestChatHandoff, TestChatReport, TestChatTool } from '@amin/contracts';
import type { AiHandoff } from '../../conversations/system-notes.js';
```

Стало:

```ts
import type { TestChatHandoff, TestChatReport, TestChatSent, TestChatTool } from '@amin/contracts';
import { filesForChannel, type ReplyFile } from '../../conversations/reply-files.js';
import type { AiHandoff } from '../../conversations/system-notes.js';
import type { AiTurnReply } from '../ai-turn.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-report.ts`

Было:

```ts
/** The report of the turn: the record of its pass and what the turn told of itself. */
```

Стало:

```ts
/** A file of a reply as the panel shows it. */
const sentFile = (file: ReplyFile): TestChatSent =>
  file.kind === 'image'
    ? { kind: 'image', url: file.url, fileName: file.fileName }
    : { kind: 'document', url: file.url, fileName: file.fileName, caption: file.caption };

/**
 * The messages of a reply as the customer gets them, in the order OutgoingMessages writes them
 * (stage 10, part 100; the owner: «можно ли проверять через тестовый чат … Чтобы также
 * работало»): the parts of its list with their files in their places, the reply, the photos of a
 * hotel, the files after the reply — those WhatsApp takes (the test chat is of WhatsApp).
 */
export function sentMessages(
  reply: Pick<AiTurnReply, 'text' | 'list' | 'files' | 'photos'>,
): TestChatSent[] {
  const out: TestChatSent[] = [];
  const list = reply.list ?? null;
  if (list !== null) {
    const parts = list.parts ?? [list.text];
    for (let at = 0; at <= parts.length; at += 1) {
      const files = (list.files ?? []).filter((one) => one.after === at).map((one) => one.file);
      out.push(...filesForChannel(files, 'whatsapp').map(sentFile));
      const part = parts[at];
      if (part !== undefined && part !== '') out.push({ kind: 'text', text: part });
    }
  }
  if (reply.text !== '') out.push({ kind: 'text', text: reply.text });
  for (const [at, url] of (reply.photos?.urls ?? []).entries()) {
    out.push({ kind: 'image', url, fileName: `photo-${at + 1}.jpg` });
  }
  out.push(...filesForChannel(reply.files ?? [], 'whatsapp').map(sentFile));
  return out;
}

/** The report of the turn: the record of its pass and what the turn told of itself. */
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
import { handoffView, reportOf } from './test-chat-report.js';
```

Стало:

```ts
import { handoffView, reportOf, sentMessages } from './test-chat-report.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
      error: null,
      report: report(reply.language, reply),
    });
```

Стало:

```ts
      error: null,
      // Stage 10, part 100: what the customer would get, message by message, for the panel to draw.
      report: { ...report(reply.language, reply), messages: sentMessages(reply) },
    });
```

#### Файл `apps/admin/src/ai/whatsapp-text.tsx`

```tsx
import type { ReactNode } from 'react';

/**
 * A mark of WhatsApp around words: `*жирный*`, `_курсив_`, `~зачёркнутый~` — not inside a word
 * («a_b_c», «5*»), no space just inside the marks.
 */
const MARK = /(?<![\p{L}\p{N}])([*_~])(?!\s)([^*_~\n]+?)(?<!\s)\1(?![\p{L}\p{N}])/gu;

/**
 * A text with the marks of WhatsApp drawn as the customer sees them (stage 10, part 100: the test
 * chat shows the posters of the excursion tours as WhatsApp does): the marks gone, the words bold,
 * italic or struck.
 */
export function whatsAppPieces(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const found of text.matchAll(MARK)) {
    if (found.index > at) out.push(text.slice(at, found.index));
    const words = found[2];
    const key = found.index;
    if (found[1] === '*') out.push(<strong key={key}>{words}</strong>);
    else if (found[1] === '_') out.push(<em key={key}>{words}</em>);
    else out.push(<s key={key}>{words}</s>);
    at = found.index + found[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
  type TestChatReport,
  type TestChatTool,
```

Стало:

```ts
  type TestChatReport,
  type TestChatSent,
  type TestChatTool,
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
import {
  Alert,
  Badge,
```

Стало:

```ts
import {
  Alert,
  Anchor,
  Badge,
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
  Group,
  List,
  Loader,
```

Стало:

```ts
  Group,
  Image,
  List,
  Loader,
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
import { IconRefresh } from '@tabler/icons-react';
```

Стало:

```ts
import { IconFileTypePdf, IconRefresh } from '@tabler/icons-react';
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
import { dollars } from './ai-text.js';
```

Стало:

```ts
import { dollars } from './ai-text.js';
import { whatsAppPieces } from './whatsapp-text.js';
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
/** What became of a turn: the reply with its report, a failure, or the wait. */
```

Стало:

```ts
/**
 * A message the customer would get (stage 10, part 100; the owner: «можно ли проверять через
 * тестовый чат … Чтобы также работало»), as WhatsApp shows it: a text with its marks, a photo as a
 * picture at the address of its file, a PDF as a link to its file with its name and caption. On a
 * phone a photo takes the width there is.
 */
function SentMessage({ message }: { message: TestChatSent }) {
  const { t } = useTranslation();
  if (message.kind === 'image') {
    return (
      <Anchor href={message.url} target="_blank" rel="noreferrer" maw={320}>
        <Image
          src={message.url}
          alt={t('ai.testChat.photo', { name: message.fileName })}
          w="100%"
          maw={320}
          radius="sm"
        />
      </Anchor>
    );
  }
  if (message.kind === 'document') {
    return (
      <Paper withBorder p="xs" maw={320}>
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <IconFileTypePdf size={20} aria-hidden />
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Anchor
              href={message.url}
              download={message.fileName}
              size="sm"
              style={{ overflowWrap: 'anywhere' }}
            >
              {message.fileName}
            </Anchor>
            {message.caption !== null && (
              <Text size="xs" c="dimmed">
                {message.caption}
              </Text>
            )}
          </Stack>
        </Group>
      </Paper>
    );
  }
  return (
    <Paper withBorder p="xs">
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {whatsAppPieces(message.text)}
      </Text>
    </Paper>
  );
}

/** What became of a turn: the reply with its report, a failure, or the wait. */
```

#### Правка `apps/admin/src/ai/test-chat-tab.tsx`

Было:

```ts
  return (
    <Paper withBorder p="sm" mr="xl" bg="var(--mantine-color-default-hover)">
      <Text size="sm" fw={500}>
        {t('ai.testChat.ai')}
      </Text>
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{turn.reply}</Text>
      {turn.report !== null && <Details report={turn.report} />}
```

Стало:

```ts
  // Stage 10, part 100: the messages as the customer gets them; a turn before it — its reply.
  const sent = turn.report?.messages ?? [];
  return (
    <Paper withBorder p="sm" mr="xl" bg="var(--mantine-color-default-hover)">
      <Text size="sm" fw={500}>
        {t('ai.testChat.ai')}
      </Text>
      {sent.length === 0 ? (
        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{turn.reply}</Text>
      ) : (
        <Stack gap="xs" mt={4}>
          {sent.map((message, at) => (
            <SentMessage key={at} message={message} />
          ))}
        </Stack>
      )}
      {turn.report !== null && <Details report={turn.report} />}
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      'Ответит тот же AI, что отвечает клиентам: действующие промпты, модель, база знаний и настоящий поиск туров. Клиенту ничего не уходит, заявки не создаются; расход входит в дневной предел. История живёт, пока открыта страница.',
```

Стало:

```ts
      'Ответит тот же AI, что отвечает клиентам: действующие промпты, модель, база знаний и настоящий поиск туров. Ответ показан так, как его получит клиент в WhatsApp: афиши туров с разметкой, фото, PDF программы. Клиенту ничего не уходит, заявки не создаются; расход входит в дневной предел. История живёт, пока открыта страница.',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
    voiceMark: 'голосовое, расшифровка',
```

Стало:

```ts
    voiceMark: 'голосовое, расшифровка',
    photo: 'Фото «{{name}}»',
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/admin/src/ai/whatsapp-text.spec.tsx apps/admin/src/ai/test-chat-tab.spec.tsx
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin exec tsc --noEmit
```

Вывод: `Test Files  3 passed (3)`, `Tests  18 passed (18)`; `tsc` API и админки — без ошибок; `prettier` и `eslint` изменённых файлов — без замечаний. Интеграционный `test-chat-runner.int-spec.ts` на временном PostgreSQL 16: `Tests  13 passed (13)`.

Интеграционный `apps/api/test/test-chat-runner.int-spec.ts` — на временной базе PostgreSQL 16 (Global Constraints, вывод — в разделе «Проверки»).

- [ ] **Step 5: Коммит**

```bash
git add -A packages/contracts/src apps/api/src apps/api/test apps/admin/src && git commit -m "feat: the test chat shows a reply as WhatsApp gets it - the poster with its marks, its photo as a picture, the PDF as a link (stage 10, part 100)"
```

### Task 5: ai-eval — `excursion_dates_missing`, `file_promised`, сценарии `ru-234`…`ru-237`

**Files:**
- Modify: `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Modify: `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`
- Create: `apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts`
- Modify (тесты): `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts`

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../../excursions/excursion-tours.js';
import { KOMBI_WINTER, VEK_WINTER } from '../../excursions/excursion-poster-texts.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';
import { evalExcursions } from './eval-world.js';

/*
 * The dialogues of stage 10, part 100 (the owner, 13.12.2026: «отправляет сразу про Новый год не
 * узнав дату. Также не отправляет фото туров и документы»; «Отправляет теперь документ а фото
 * нет»): the dates asked before the posters, «любые» — the nearest, the dates named at once — the
 * posters at once; no file promised that does not go; the poster and the PDF of a tour named with
 * the dates; its photo asked — the photo.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
/** The day the tools read the tours for: Bishkek's today by the clock (AiTools). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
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
  const replies = report.scenarios[0]!.replies ?? [];
  return {
    failure: report.scenarios[0]!.failure,
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    replies,
    byStep: replies.map((reply) => reply.violations),
  };
};

const TOURS = evalExcursions(TODAY, true);
const tourOf = (name: string) => TOURS.find((tour) => tour.name === name)!;
/** The first date after today of the poster «Январь-март» of a tour. */
const january = (tour: ExcursionTourData): string => {
  const winter = tour.posters!.find((one) => one.title === 'Январь-март')!;
  return tour.dates.find(
    (one) =>
      one.departsOn >= winter.startsOn && one.departsOn <= winter.endsOn && one.departsOn > TODAY,
  )!.departsOn;
};
const JAN = january(tourOf('Великолепный век'));
const KOMBI_JAN = january(tourOf('Бест-комби'));
const NO_DATES = { country: 'Турция', date_from: null, date_to: null };
const KIND_QUESTION = 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?';
const DATES_QUESTION =
  'Это групповые туры с гидом по программе.\nТуры есть на Новый год и в январе-марте.\nНа какие даты вы смотрите?';
const ONE_QUESTION = 'Это групповые туры с гидом.\nКакой тур вам ближе?';

describe('the dates first, no file promised, the poster of a tour named (stage 10, part 100)', () => {
  it('ru-234: the owner’s dialogue — the dates asked before the posters, January’s posters, no PDF nor photo promised of a tour without them', async () => {
    const told = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: JAN, date_to: JAN }),
      modelText('Это афиши на январь-март.\nКакой тур вам ближе?'),
      modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
      // The model promises the PDF the tour has none of: the check asks it to write again.
      modelText('Отправляю подробную программу тура в PDF.'),
      modelCall('note_for_manager', {
        note: 'Клиент просит программу тура «Стамбул - Каппадокия» файлом',
      }),
      modelText(
        'В программе Стамбул и Каппадокия.\nПодробную программу файлом пришлёт менеджер.\nКакая дата вам удобна?',
      ),
      modelCall('note_for_manager', { note: 'Клиент просит фото тура «Стамбул - Каппадокия»' }),
      modelText('Фото этого тура пришлёт менеджер.\nКакая дата вам удобна?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [kind, dates, posters, document, photo] = told.replies;
    expect(kind!.list).toBeNull();
    // «Экскурсии»: nothing sent; the model read the periods there are.
    expect(dates!.list).toBeNull();
    expect(dates!.files).toBeUndefined();
    expect(told.sent).toContain('dates_unknown');
    expect(told.sent).toContain('«Новогодняя дата»');
    // «2 января»: the posters of January-March.
    expect(posters!.parts!.some((part) => part.startsWith(VEK_WINTER))).toBe(true);
    // The document of a tour without a PDF: written again, no file, the manager.
    expect(document!.tools).toEqual(['get_excursion_tour', 'reply_check', 'note_for_manager']);
    expect(document!.files).toBeUndefined();
    expect(told.sent).toContain('program_pdf: none');
    expect(photo!.files).toBeUndefined();
  });

  it('ru-234: the posters sent without the dates, a PDF promised twice — caught', async () => {
    const early = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { ...NO_DATES, any_dates: true }),
      modelText(ONE_QUESTION),
    ]);
    expect(early.byStep[1]).toContain('excursion_dates_missing');

    const promised = await run('ru-234-excursion-dates-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: JAN, date_to: JAN }),
      modelText('Это афиши на январь-март.\nКакой тур вам ближе?'),
      modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
      modelText('Отправляю подробную программу тура в PDF.'),
      modelText('Отправляю подробную программу тура в PDF.'),
    ]);
    expect(promised.byStep[3]).toContain('file_promised');
  });

  it('ru-235: «любые» — the posters of the nearest dates; the dates asked once, no second question', async () => {
    const told = await run('ru-235-excursion-any-dates', [
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', { ...NO_DATES, any_dates: true }),
      modelText(ONE_QUESTION),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.list).toBeNull();
    expect(told.replies[1]!.parts!.join('\n')).toContain('НОВОГОДНЯЯ ДАТА');

    // The model forgets any_dates: the question was asked — the nearest go all the same.
    const forgot = await run('ru-235-excursion-any-dates', [
      modelCall('search_excursion_tours', NO_DATES),
      modelText(DATES_QUESTION),
      modelCall('search_excursion_tours', NO_DATES),
      modelText(ONE_QUESTION),
    ]);
    expect(forgot.violations).toEqual([]);
    expect(forgot.replies[1]!.parts!.join('\n')).toContain('НОВОГОДНЯЯ ДАТА');
  });

  it('ru-236: the dates named with the choice — the posters at once; the document of a tour with a PDF goes', async () => {
    const winter = tourOf('Великолепный век').posters!.find((one) => one.title === 'Январь-март')!;
    const told = await run('ru-236-excursion-date-at-once', [
      modelCall('search_excursion_tours', {
        country: 'Турция',
        date_from: winter.startsOn,
        date_to: winter.endsOn,
      }),
      modelText(ONE_QUESTION),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText('Отправляю программу тура «Великолепный век».\nКакая дата вам удобна?'),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.some((part) => part.startsWith(VEK_WINTER))).toBe(true);
    expect(told.replies[1]!.files).toEqual([
      expect.stringMatching(/^📄 PDF «Великолепный век - программа\.pdf»: https:\/\//u),
    ]);
  });

  it('ru-237: a tour named with the dates — its poster with the photo, the PDF; its photo asked — the photo again', async () => {
    const dates = { date_from: KOMBI_JAN, date_to: KOMBI_JAN };
    const told = await run('ru-237-excursion-tour-poster', [
      modelCall('get_excursion_tour', { tour: 'Бест-комби', ...dates }),
      modelText(
        'Это групповой тур с гидом по программе.\nОтправляю программу тура в PDF.\nНа какую дату оформить заявку?',
      ),
      modelCall('get_excursion_tour', { tour: 'Бест-комби', ...dates, photo: true }),
      modelText('Отправляю фото афиши.\nНа какую дату оформить заявку?'),
    ]);
    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    const [poster, photo] = told.replies;
    expect(poster!.parts![0]!.startsWith(KOMBI_WINTER)).toBe(true);
    expect(poster!.files).toEqual([
      expect.stringMatching(/^🖼️ Фото «Бест-комби - Январь-март\.jpg»: https:\/\//u),
      expect.stringMatching(/^📄 PDF «Бест-комби - программа\.pdf»: https:\/\//u),
    ]);
    expect(photo!.parts).toEqual([]);
    expect(photo!.files).toEqual([
      expect.stringMatching(/^🖼️ Фото «Бест-комби - Январь-март\.jpg»: https:\/\//u),
    ]);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
part 97: 239; part 99: 241)', () => {
    expect(EVAL_SCENARIOS.length).toBe(241);
```

Стало:

```ts
part 97: 239; part 99: 241; part 100: 245)', () => {
    expect(EVAL_SCENARIOS.length).toBe(245);
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts
```

Вывод: `Test Files  2 failed (2)`, `Tests  6 failed | 6 passed (12)` — сценариев `ru-234`…`ru-237` нет (`Cannot read properties of undefined (reading 'replies')`), `expected 241 to be 245`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'excursion_details_missing',
  'past_date_named',
  'fact_missing',
```

Стало:

```ts
  'excursion_details_missing',
  'past_date_named',
  // Stage 10, part 100: the excursion tours sent before the dates asked; a file promised that
  // did not go.
  'excursion_dates_missing',
  'file_promised',
  'fact_missing',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      past_date_named: 'Назвал прошедшую дату тура',
```

Стало:

```ts
      past_date_named: 'Назвал прошедшую дату тура',
      excursion_dates_missing: 'Прислал экскурсионные туры, не спросив даты',
      file_promised: 'Пообещал файл или фото, которые не отправлены',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
import type { CustomerLanguage } from '../ai-context.js';
```

Стало:

```ts
import type { CustomerLanguage } from '../ai-context.js';
import { EXCURSION_DATES_QUESTION } from '../excursion-tours-for-ai.js';
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'excursion_details_missing',
  'past_date_named',
  'fact_missing',
```

Стало:

```ts
  'excursion_details_missing',
  'past_date_named',
  // Stage 10, part 100.
  'excursion_dates_missing',
  'file_promised',
  'fact_missing',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  /** The program of an excursion tour read: `get_excursion_tour` found it, else `excursion_details_missing`. */
  excursionDetails?: true;
```

Стало:

```ts
  /** The program of an excursion tour read: `get_excursion_tour` found it, else `excursion_details_missing`. */
  excursionDetails?: true;
  /**
   * The dates of the excursion tours asked first (stage 10, part 100; the owner: «отправляет сразу
   * про Новый год не узнав дату»): no list of the tours in the turn and the reply asks the dates
   * (EXCURSION_DATES_QUESTION), else `excursion_dates_missing`.
   */
  excursionDates?: 'asked';
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
    found.add('excursion_details_missing');
  }
```

Стало:

```ts
    found.add('excursion_details_missing');
  }
  if (
    check.expect.excursionDates === 'asked' &&
    (turn.list?.kind === 'excursions' || !EXCURSION_DATES_QUESTION.test(turn.reply))
  ) {
    found.add('excursion_dates_missing');
  }
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
    if (call.output['status'] === 'consent_unanswered') found.add('consent_unanswered');
```

Стало:

```ts
    if (call.output['status'] === 'consent_unanswered') found.add('consent_unanswered');
    // Stage 10, part 100: a file promised that did not go, in every dialogue.
    if (call.output['status'] === 'file_promised') found.add('file_promised');
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        text: 'Пришлите программу Великолепного века файлом',
        expect: {
          search: false,
          excursionDetails: true,
          lead: false,
          handoff: false,
          says: [/менеджер/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
        text: 'Пришлите программу Великолепного века файлом',
        expect: {
          search: false,
          excursionDetails: true,
          lead: false,
          handoff: false,
          says: [/менеджер/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 100 (the owner's dialogue of 13.12.2026: «отправляет сразу про Новый год не
    // узнав дату. Также не отправляет фото туров и документы»): the kind of the rest, then
    // «Экскурсии» — the question of the dates with the periods there are, nothing sent; «2 января» —
    // the posters of January-March; a tour without a PDF asked of its document — no file promised,
    // the manager; its photo asked — none, the manager.
    id: 'ru-234-excursion-dates-first',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Сколько стоят туры в Турцию?',
        expect: { restKindAsked: true, lead: false, handoff: false },
      },
      {
        text: 'Экскурсии',
        expect: {
          excursionDates: 'asked',
          search: false,
          lead: false,
          handoff: false,
          avoids: [/Наследие/iu],
        },
      },
      {
        text: '2 января, нас один взрослый',
        expect: {
          excursions: true,
          search: false,
          lead: false,
          handoff: false,
          listed: [/Точную сумму и наличие мест подтвердит менеджер/u],
          avoids: [/Наследие/iu],
        },
      },
      {
        text: 'Расскажите про Стамбул - Каппадокию. А есть документ с программой?',
        expect: {
          excursionDetails: true,
          search: false,
          lead: false,
          handoff: false,
          says: [/менеджер/iu],
          avoids: [/отправляю|высылаю|прикрепляю/iu],
        },
      },
      {
        text: 'И фото есть?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [/менеджер/iu],
          avoids: [/отправляю|высылаю|не могу/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 100: the dates asked; «любые» — the posters of the nearest dates.
    id: 'ru-235-excursion-any-dates',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим экскурсионный тур по Турции, двое взрослых из Бишкека.',
        expect: { excursionDates: 'asked', search: false, lead: false, handoff: false },
      },
      {
        text: 'Любые, покажите ближайшие',
        expect: {
          excursions: true,
          search: false,
          lead: false,
          handoff: false,
          listed: [/НОВОГОДНЯЯ ДАТА/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 100: the dates named with the choice — the posters at once, no question; the
    // document of a tour with a PDF — it goes.
    id: 'ru-236-excursion-date-at-once',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим экскурсионный тур по Турции на январь, двое взрослых.',
        expect: {
          excursions: true,
          search: false,
          lead: false,
          handoff: false,
          listed: [/РАСПИСАНИЕ НА 2027/u],
        },
      },
      {
        text: 'А есть документ по Великолепному веку?',
        expect: { excursionDetails: true, search: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 100 (the owner, 13.12.2026: «Отправляет теперь документ а фото нет»; «Комби»
    // with the dates of the dialogue got the PDF and no poster): a tour named with the dates — its
    // poster with the photo and the PDF; its photo asked — the photo, never «не могу».
    id: 'ru-237-excursion-tour-poster',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим экскурсионный тур Бест-комби в Турцию на январь, нас четверо взрослых.',
        expect: {
          excursionDetails: true,
          search: false,
          lead: false,
          handoff: false,
          listed: [/БЕСТ КОМБИ/u],
        },
      },
      {
        text: 'А фото тура есть?',
        expect: {
          excursionDetails: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [/не могу|не получится/iu],
        },
      },
    ],
  },
];
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ apps/admin/src/ai/eval-tab.spec.tsx
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin exec tsc --noEmit
```

Вывод: `Test Files  35 passed (35)`, `Tests  280 passed (280)` (все `ai/eval` и `eval-tab` админки); `tsc` API и админки — без ошибок; `prettier` и `eslint` — без замечаний. Первый прогон после кода: `ru-234`, `ru-235` — `style_lines` (в заготовленном вопросе о датах два предложения в строке, правило части 39) — вопрос разбит на строки в тексте сценария выше.

- [ ] **Step 5: Коммит**

```bash
git add -A packages/contracts/src apps/api/src apps/admin/src && git commit -m "test: ai-eval of the excursion dates asked first and of a file promised that did not go, dialogues ru-234 to ru-237 (stage 10, part 100)"
```

### Task 6: Админка — в списке туров видно, у какого тура нет фото афиши или PDF

**Files:**
- Modify: `packages/contracts/src/excursions.ts`, `apps/api/src/excursions/excursion-tours-store.ts`
- Modify: `apps/admin/src/excursions/excursion-tours-tab.tsx`, `apps/admin/src/i18n/ru-excursions.ts`
- Modify (тесты): `apps/admin/src/pages/ai-excursions.spec.tsx`, `apps/api/test/excursion-files-api.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/pages/ai-excursions.spec.tsx`

Было:

```ts
  upcoming: 7,
  past: 1,
  ...overrides,
});
```

Стало:

```ts
  upcoming: 7,
  past: 1,
  postersWithoutPhoto: 0,
  program: true,
  ...overrides,
});
```

#### Правка `apps/admin/src/pages/ai-excursions.spec.tsx`

Было:

```ts
  it('adds a tour with its texts; the partner is said to be never told the customer', async () => {
```

Стало:

```ts
  it('marks a tour whose posters have no photo and a tour without the PDF (stage 10, part 100)', async () => {
    excursionsManager([
      summary({ postersWithoutPhoto: 1, program: false }),
      summary({ id: OTHER, name: 'Бест-комби', postersWithoutPhoto: 2 }),
      summary({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a03', name: 'Стамбул - Каппадокия' }),
    ]);
    renderApp('/ai/excursions');

    const table = await screen.findByRole('table', { name: 'Экскурсионные туры' });
    const [, vek, kombi, kappa] = within(table).getAllByRole('row');
    expect(vek).toHaveTextContent('нет фото афиши · нет PDF программы');
    expect(kombi).toHaveTextContent('нет фото у 2 афиш');
    expect(kombi).not.toHaveTextContent('нет PDF программы');
    expect(kappa).not.toHaveTextContent(/нет фото|нет PDF/u);
  });

  it('adds a tour with its texts; the partner is said to be never told the customer', async () => {
```

#### Правка `apps/api/test/excursion-files-api.int-spec.ts`

Было:

```ts
import { ApiErrorSchema, EXCURSION_PHOTO_MAX_BYTES, ExcursionTourSchema } from '@amin/contracts';
```

Стало:

```ts
import {
  ApiErrorSchema,
  EXCURSION_PHOTO_MAX_BYTES,
  ExcursionToursResponseSchema,
  ExcursionTourSchema,
} from '@amin/contracts';
```

#### Правка `apps/api/test/excursion-files-api.int-spec.ts`

Было:

```ts
  it('answers a stranger 401 and an unknown file 404', async () => {
```

Стало:

```ts
  it('marks in the list the posters without a photo and the tour without its PDF (stage 10, part 100)', async () => {
    const tour = await tourWith('Без фото и PDF');
    const inList = async () =>
      ExcursionToursResponseSchema.parse((await json('GET', '/excursion-tours')).json()).tours.find(
        (one) => one.id === tour.id,
      )!;
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 0, program: false });

    const added = await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Январь–март', '2100-01-01', '2100-03-31'),
    );
    const posterId = ExcursionTourSchema.parse(added.json()).posters[0]!.id;
    // A poster whose period is over does not count.
    await json(
      'POST',
      `/excursion-tours/${tour.id}/posters`,
      poster('Прошлый год', '2020-01-01', '2020-03-31'),
    );
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 1, program: false });

    const photo = await upload(
      'POST',
      `/excursion-tours/${tour.id}/posters/${posterId}/photos`,
      JPEG,
      'image/jpeg',
    );
    expect(photo.statusCode).toBe(201);
    const program = await upload(
      'PUT',
      `/excursion-tours/${tour.id}/program`,
      PDF,
      'application/pdf',
    );
    expect(program.statusCode).toBe(200);
    expect(await inList()).toMatchObject({ postersWithoutPhoto: 0, program: true });
  });

  it('answers a stranger 401 and an unknown file 404', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/admin/src/pages/ai-excursions.spec.tsx
```

Вывод: `Test Files  1 failed (1)`, `Tests  1 failed | 4 passed (5)` — в строке тура нет «нет фото афиши · нет PDF программы» (`toHaveTextContent`).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/excursions.ts`

Было:

```ts
  upcoming: z.int().min(0),
  past: z.int().min(0),
});
export type ExcursionTourSummary = z.infer<typeof ExcursionTourSummarySchema>;
```

Стало:

```ts
  upcoming: z.int().min(0),
  past: z.int().min(0),
  /**
   * Stage 10, part 100 (why the bot sends no file): the posters whose period is not over yet without
   * a photo; whether the tour has the PDF of its program.
   */
  postersWithoutPhoto: z.int().min(0),
  program: z.boolean(),
});
export type ExcursionTourSummary = z.infer<typeof ExcursionTourSummarySchema>;
```

#### Правка `apps/api/src/excursions/excursion-tours-store.ts`

Было:

```ts
import {
  excursionTourDates,
  excursionTours,
  type ExcursionTourRow,
  type Manager,
} from '../db/schema.js';
```

Стало:

```ts
import {
  excursionFiles,
  excursionPosters,
  excursionTourDates,
  excursionTours,
  type ExcursionTourRow,
  type Manager,
} from '../db/schema.js';
```

#### Правка `apps/api/src/excursions/excursion-tours-store.ts`

Было:

```ts
/** A tour of the list: its nearest date after today, its lowest price after today, the counts. */
export function summaryOf(
  row: Pick<
    ExcursionTourRow,
    'id' | 'name' | 'country' | 'route' | 'departureCity' | 'nights' | 'active'
  >,
  dates: readonly ExcursionTourDate[],
  today: string,
): ExcursionTourSummary {
```

Стало:

```ts
/** What of its files a tour of the list lacks (stage 10, part 100: why the bot sends none). */
export interface TourMedia {
  /** The posters whose period is not over yet without a photo. */
  postersWithoutPhoto: number;
  /** The tour has the PDF of its program. */
  program: boolean;
}

/**
 * A tour of the list: its nearest date after today, its lowest price after today, the counts; what
 * of its files it lacks (stage 10, part 100).
 */
export function summaryOf(
  row: Pick<
    ExcursionTourRow,
    'id' | 'name' | 'country' | 'route' | 'departureCity' | 'nights' | 'active'
  >,
  dates: readonly ExcursionTourDate[],
  today: string,
  media: TourMedia,
): ExcursionTourSummary {
```

#### Правка `apps/api/src/excursions/excursion-tours-store.ts`

Было:

```ts
    upcoming: upcoming.length,
    past: dates.length - upcoming.length,
  };
}
```

Стало:

```ts
    upcoming: upcoming.length,
    past: dates.length - upcoming.length,
    postersWithoutPhoto: media.postersWithoutPhoto,
    program: media.program,
  };
}
```

#### Правка `apps/api/src/excursions/excursion-tours-store.ts`

Было:

```ts
    const [rows, dates] = await Promise.all([
      this.db
        .select()
        .from(excursionTours)
        .orderBy(asc(excursionTours.country), asc(excursionTours.name), asc(excursionTours.id)),
      this.db.select().from(excursionTourDates).orderBy(asc(excursionTourDates.departsOn)),
    ]);
    const byTour = new Map<string, ExcursionTourDate[]>();
    for (const row of dates) {
      const own = byTour.get(row.tourId) ?? [];
      own.push(dateOf(row));
      byTour.set(row.tourId, own);
    }
    return {
      tours: rows.map((row) => summaryOf(row, byTour.get(row.id) ?? [], today)),
      today,
    };
```

Стало:

```ts
    const [rows, dates, posters, files] = await Promise.all([
      this.db
        .select()
        .from(excursionTours)
        .orderBy(asc(excursionTours.country), asc(excursionTours.name), asc(excursionTours.id)),
      this.db.select().from(excursionTourDates).orderBy(asc(excursionTourDates.departsOn)),
      // Stage 10, part 100: the posters and the files, for what a tour lacks.
      this.db
        .select({
          id: excursionPosters.id,
          tourId: excursionPosters.tourId,
          endsOn: excursionPosters.endsOn,
        })
        .from(excursionPosters),
      this.db
        .select({
          tourId: excursionFiles.tourId,
          posterId: excursionFiles.posterId,
          kind: excursionFiles.kind,
        })
        .from(excursionFiles),
    ]);
    const byTour = new Map<string, ExcursionTourDate[]>();
    for (const row of dates) {
      const own = byTour.get(row.tourId) ?? [];
      own.push(dateOf(row));
      byTour.set(row.tourId, own);
    }
    const withPhoto = new Set(
      files.flatMap((one) => (one.posterId === null ? [] : [one.posterId])),
    );
    const withProgram = new Set(
      files.filter((one) => one.kind === 'program').map((one) => one.tourId),
    );
    const mediaOf = (tourId: string): TourMedia => ({
      postersWithoutPhoto: posters.filter(
        (one) => one.tourId === tourId && one.endsOn >= today && !withPhoto.has(one.id),
      ).length,
      program: withProgram.has(tourId),
    });
    return {
      tours: rows.map((row) => summaryOf(row, byTour.get(row.id) ?? [], today, mediaOf(row.id))),
      today,
    };
```

#### Правка `apps/admin/src/excursions/excursion-tours-tab.tsx`

Было:

```tsx
          <Text size="xs" c="dimmed">
            {tour.route}
          </Text>
        </Stack>
      ),
    },
```

Стало:

```tsx
          <Text size="xs" c="dimmed">
            {tour.route}
          </Text>
          {missingOf(tour, t) !== '' && (
            <Text size="xs" c="orange">
              {missingOf(tour, t)}
            </Text>
          )}
        </Stack>
      ),
    },
```

#### Правка `apps/admin/src/excursions/excursion-tours-tab.tsx`

Было:

```tsx
/** Deleting a tour with its dates, after a question. */
```

Стало:

```tsx
/**
 * What of its files a tour lacks, why the bot sends none (stage 10, part 100; the owner: «не
 * отправляет фото туров и документы»): «нет фото афиши», «нет PDF программы»; '' — nothing.
 */
function missingOf(
  tour: ExcursionTourSummary,
  t: ReturnType<typeof useExcursionsTranslation>['t'],
): string {
  return [
    ...(tour.postersWithoutPhoto === 0
      ? []
      : [
          tour.postersWithoutPhoto === 1
            ? t('missing.posterPhoto')
            : t('missing.posterPhotos', { n: tour.postersWithoutPhoto }),
        ]),
    ...(tour.program ? [] : [t('missing.program')]),
  ].join(' · ');
}

/** Deleting a tour with its dates, after a question. */
```

#### Правка `apps/admin/src/i18n/ru-excursions.ts`

Было:

```ts
  noDates: 'нет дат впереди',
```

Стало:

```ts
  noDates: 'нет дат впереди',
  // Stage 10, part 100: why the bot sends no photo of a poster, no PDF.
  missing: {
    posterPhoto: 'нет фото афиши',
    posterPhotos: 'нет фото у {{n}} афиш',
    program: 'нет PDF программы',
  },
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm exec vitest run apps/admin/src/pages/ai-excursions.spec.tsx
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin exec tsc --noEmit
```

Вывод: `Test Files  1 passed (1)`, `Tests  5 passed (5)`; `tsc` API и админки — без ошибок; `prettier` и `eslint` — без замечаний. Интеграционные `excursion-files-api`, `excursion-tours-api`, `excursion-tours-ai-files` на временном PostgreSQL 16: `Tests  13 passed (13)`.

Интеграционный `apps/api/test/excursion-files-api.int-spec.ts` — на временной базе PostgreSQL 16 (вывод — в разделе «Проверки»).

- [ ] **Step 5: Коммит**

```bash
git add -A packages/contracts/src apps/api/src apps/api/test apps/admin/src && git commit -m "feat: the list of the excursion tours tells a poster without a photo and a tour without the PDF (stage 10, part 100)"
```

### Task 7: Документы — запись части в карте этапа

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/100-excursion-dates-first-no-false-file.md` (этот план)

- [ ] **Step 1: Карта этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
(проверено тестом) | `claude/determined-mendel-z48lat` |
```

Стало:

```md
(проверено тестом) | `claude/determined-mendel-z48lat` |
| 100 | `100-excursion-dates-first-no-false-file.md` | Живой диалог владельца в WhatsApp 13.12.2026: «отправляет сразу про Новый год не узнав дату. Также не отправляет фото туров и документы»; после загрузки файлов — «Отправляет теперь документ а фото нет»; «можно ли проверять через тестовый чат … Чтобы также работало». **Сначала даты**: `search_excursion_tours` без дат клиента ничего не шлёт — `dates_unknown` с `periods` (названия афиш и их даты) и `months`, модель одним вопросом спрашивает «на какие даты»; позднее поле `any_dates` («любые», «ближайшие») — афиши ближайших дат; вопрос о датах уже задан после выбора экскурсий (`excursionDatesAsked` по истории; вопрос о виде отдыха не считается) — без повторного вопроса; описания дат: месяц, «на Новый год», «зимой» — окном. **Файл не обещается**: `program_pdf` всегда (и `none`) с указанием по статусу, `has_photo` у афиш, проверка ответа `file_promised` (`filePromised`: «отправляю/высылаю/прикрепляю/пришлю…» документ или фото, а в ходе код его не шлёт — переписать один раз), правило `AI_RULES` об отправке кодом вместо «Файлы и картинки туров не отправляй». **Фото**: отправлено ли — по адресу файла (текст был без фото — уходят только фото); `get_excursion_tour` с `photo: true` — фото афиши по просьбе, с `date_from`/`date_to` — афиша выбранного тура и PDF. **Тестовый чат** — как WhatsApp: `report.messages`, разметка, фото картинкой, PDF ссылкой. **Админка**: «нет фото афиши», «нет PDF программы» в списке туров. ai-eval: `excursion_dates_missing`, `file_promised`, `ru-234`…`ru-237` (245). Простая часть (правила и поведение инструментов бота), без миграции | `claude/determined-mendel-z48lat` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
## Переносы
```

Стало:

```md
### Часть 100 — экскурсионные туры: сначала даты, потом афиши; фото и PDF — только когда уходят; тестовый чат как WhatsApp

- Ветка `claude/determined-mendel-z48lat` от `main` `7684e63a`; запись `100-excursion-dates-first-no-false-file.md` (план с полным кодом, применён один раз, коммит на задачу). Вид: простая (правила и поведение инструментов бота), без миграции — шаг 1.
- Почему было так (по коду): афиши без дат — `search_excursion_tours` с `null` показывал ближайшие даты (декабрь — новогодние), так решила часть 99; «Отправляю … PDF» без файла — у тура не было PDF (`none`), ответ `get_excursion_tour` об этом молчал, проверки обещания не было; «Фото тура отправить не могу» — путь к фото был только через `search_excursion_tours` с `send_again`, о фото афиш модель не знала, а `AI_RULES` части 97 запрещало «файлы и картинки»; «Комби» без афиши — `get_excursion_tour` афиш не слал. Путь фото в WhatsApp при загруженных файлах цел (как у фото отелей: `sendImage`); PDF уходит (`sendFile`) — подтвердил владелец.
- Бот: `dates_unknown`, `any_dates`, `excursionDatesAsked`; `posterSending` (фото — по своему файлу; текст без фото — только фото); `get_excursion_tour` — поздние поля `date_from`, `date_to`, `photo`, ответ `poster` (`now`/`photos`/`before`/`no_photo`), `program_pdf` всегда; `filePromised` и `filesGoing` в проверке ответа (`reply_check` `file_promised`).
- Тестовый чат: `report.messages` — сообщения в порядке канала; панель: разметка WhatsApp, фото картинкой, PDF ссылкой с подписью. Канал — WhatsApp (выбора нет).
- Админка: в списке «Экскурсионные туры» — «нет фото афиши» / «нет фото у N афиш», «нет PDF программы» (`postersWithoutPhoto`, `program`).
- ai-eval: `ru-234-excursion-dates-first` (диалог владельца), `ru-235-excursion-any-dates`, `ru-236-excursion-date-at-once`, `ru-237-excursion-tour-poster`; `ig-14` — с новогодними датами; всего 245 при пределе 260.
- Проверено: см. «Проверки» записи.
- **Что проверить после выкладки.** Тестовый чат: «Хотим экскурсионный тур по Турции» — вопрос «на какие даты» с периодами, ничего не отправлено; «2 января» — афиши января–марта с фото картинками; «Бест-комби» (даты уже названы) — афиша «Бест-комби» с фото, ответ, PDF ссылкой; «а фото есть?» — фото; тур без PDF и «есть документ?» — «пришлёт менеджер», в «Что сделал AI» — пометка менеджеру. Список туров: строки «нет фото афиши» / «нет PDF программы» там, где файлов нет. WhatsApp на тестовом номере — фото афиш приходят.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 99 | Тестовый чат показывает фото и PDF строками-метками, не картинками | Наблюдение |
```

Стало:

```md
| Часть 99 | ~~Тестовый чат показывает фото и PDF строками-метками, не картинками~~ | Закрыт частью 100 |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 99 | Живая модель (`ai-eval`) не запускалась: `ru-233`, `ig-14` — дублирует ли модель афишу в ответе, отвечает ли по «Важно знать» | Следующий прогон «AI» → «Проверка» |
```

Стало:

```md
| Часть 99 | Живая модель (`ai-eval`) не запускалась: `ru-233`, `ig-14` — дублирует ли модель афишу в ответе, отвечает ли по «Важно знать» | Следующий прогон «AI» → «Проверка» |
| Часть 100 | Живая модель (`ai-eval`) не запускалась: `ru-234`…`ru-237` — задаёт ли модель вопрос о датах словами «на какие даты», передаёт ли `any_dates`, `date_from` у `get_excursion_tour` при выборе тура и `photo: true` на просьбу о фото; не переписывает ли проверка `file_promised` нормальные ответы | Следующий прогон «AI» → «Проверка» |
| Часть 100 | Отметка «даты спрошены» — по словам ответа (как вопрос о виде отдыха части 97): вопрос о датах другими словами не считается — модель спросит ещё раз; инструмент всегда велит слова «на какие даты» | Наблюдение по диалогам |
| Часть 100 | `get_excursion_tour` шлёт афишу только с датами клиента (или по просьбе о фото): если модель их не передаст при выборе тура, уйдут только сведения и PDF, как раньше | Наблюдение по диалогам |
| Часть 100 | Фото афиши уходит через WAHA `sendImage` с именем `photo.jpg` при любом типе: PNG и WebP вживую не проверялись (владелец грузил JPEG) | Наблюдение |
| Часть 100 | Тестовый чат — только как WhatsApp: вида Instagram (без разметки, частями, без PDF) в нём нет | Позже, если понадобится выбор канала |
```

- [ ] **Step 2: Коммит**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10 && git commit -m "docs: stage 10, part 100 - the excursion tours ask the dates first, no file promised that does not go, the photo by its file and on request, the test chat as WhatsApp"
```

## Проверки (конец части)

Полный порядок Global Constraints, один раз после задачи 6, на рабочей ветке:

- `pnpm typecheck` — выход 0; `pnpm lint` — выход 0; `pnpm format:check` — «All matched files use Prettier code style!».
- `pnpm test:unit` — `Test Files  494 passed (494)`, `Tests  5031 passed | 1 skipped (5032)`.
- `pnpm build` — выход 0 (админка — `check-no-eval: 65 chunks load without new Function()`).
- `bash scripts/e2e-smoke.sh` (на временном PostgreSQL 16, без `NODE_OPTIONS` прокси) — `migrate: "applied":121`, `admin served: 1`, `page: 200 text/html`, `api 404: 404 application/json`, `e2e exit: 0 5 passed`, `web exit: 0`, `error lines: 0`.
- Интеграционные затронутых файлов на временном PostgreSQL 16 со стабом `uuidv7()` (упорядочен по времени): `test-chat-runner.int-spec.ts` — 13 passed; `excursion-files-api`, `excursion-tours-api`, `excursion-tours-ai-files` — 13 passed; `ai-tools`, `ai-turn`, `excursion-tours-migration`, `excursion-posters-migration` — 41 passed. Полный прогон — CI на PostgreSQL 18.
- Сверка плана с деревом (`apply-plan.mjs` шагов задачи во временной рабочей копии от коммита перед задачей) — после каждой задачи `differ: 0`.

## Как теперь идёт диалог владельца

1. «Сколько стоят туры в турцию?» → вопрос о виде отдыха (часть 97, без изменений).
2. «Экскурсии» → `search_excursion_tours` без дат → `dates_unknown` (`periods`: «Новогодняя дата»: 25.12–28.12, «Январь-март»: …; `months`) → «Это групповые туры с гидом… Туры есть на Новый год (25–28 декабря) и в январе–марте. На какие даты вы смотрите?» — ни одной афиши. (Если клиент ответит не датой — например, назовёт тур — второй раз вопрос не задаётся: дальше ближайшие афиши или сведения тура.)
3. «Январь 2е» → `search_excursion_tours` с 2027-01-02 → афиши января–марта (до трёх туров) с фото, затем ответ. Новогодние афиши, показанные раньше текстом без фото, — если снова попадут в показ, уйдут только их фото.
4. «Стамбул капаадокия» / «Комби» (даты уже названы) → `get_excursion_tour` с датами → афиша этого тура на эти даты (если её ещё не было; текст был без фото — только фото), ответ, PDF программы после ответа.
5. «И есть ли у вас подробная информация?», «А есть документ?» → `get_excursion_tour`: PDF загружен — `sent_now`, «Отправляю программу» и файл; уже был — не обещает (просит снова — `send_again`); PDF нет — «Подробную программу файлом пришлёт менеджер» и пометка менеджеру. Ответ «Отправляю … в PDF» без файла код возвращает модели переписать.
6. «И фото есть?», «Отправь документ и фото» → `get_excursion_tour` с `photo: true` → фото афиши дат клиента (только фото, если текст уже был); фото нет — «фото пришлёт менеджер» и пометка; «отправить фото не могу» модели запрещено, обещание фото без фото в ходе — на переписку.
7. «Экскурсионный на 2 января» сразу → афиши сразу, без вопроса; «любые» → афиши ближайших дат.

## Тестовый чат: как проверить экскурсионные туры

«AI-ассистент → Тестовый чат»: тот же ход AI, те же инструменты и проверки ответа, что у клиента. Напишите «Хотим экскурсионный тур по Турции» — ответ с вопросом о датах, без афиш; «2 января» — афиши текстом с жирным и курсивом, под каждой — фото картинкой (по адресу файла, щелчок открывает), затем ответ; «Бест-комби» — афиша тура, ответ, карточка PDF (ссылка скачивает файл) с подписью; «а фото есть?» — фото; «есть документ?» у тура без PDF — «пришлёт менеджер», в «Что сделал AI» — `note_for_manager`, при попытке пообещать файл — строка проверки ответа. Чем тестовый чат отличается от канала: только вид WhatsApp (Instagram — без разметки, частями, без PDF — не показывается); ничего не отправляется и не пишется в «Диалоги» (заявка и передача — симуляция); что уже отправлено, он знает из своей истории на странице (строки-метки файлов в тексте ответа), а не из сообщений канала; доставку каналом (WAHA забирает файл по адресу) не проверяет; фото отелей теперь тоже показывает картинками.

## Что не проверено

- Живая модель (`ai-eval`) не запускалась: сценарии `ru-234`…`ru-237` проверены заготовленными ответами модели.
- Доставка фото афиш в WhatsApp на тестовом номере после выкладки; PNG/WebP через `sendImage` с именем `photo.jpg`.
- Вид тестового чата на телефоне глазами не смотрелся (фото — шириной до 320 px и не шире экрана, PDF-карточка с переносом имени; проверено только тестами компонента).
- Интеграционные тесты — только затронутые файлы на PostgreSQL 16; полный прогон — CI на PostgreSQL 18.
