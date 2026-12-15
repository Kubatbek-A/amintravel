# Этап 10, часть 102 — нет вылетов на даты клиента: сразу ближайшие даты; вопрос о Турции точнее

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (правила и поведение инструментов бота, без миграции) — только шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором.

**Источник.** Слова владельца 2026-12-15: «надо поддочить инструкцию к боту например когда клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть вылеты. также когда спрашивают про турцию то надо спрашивать точнее типо экскурсионный групповой тур по городам или рассмотреть только анталию.» Живой диалог WhatsApp 13.12: клиент выбрал «Стамбул - Каппадокия» на 2 января, потом «Комби» → бот: «На эту дату вылета нет, ближайшие даты - 2 и 4 января. … Какая дата вам подходит?», в другом ходе «На 2 января вылета нет, ближайший - 3 января. Стоимость - от 899 USD… Подходит вылет 3 января?».

**Откуда код.** Текст написан сразу с полным кодом по `main` `c7395459` (последняя часть в `main` — 101); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `c7395459`), задача за задачей скриптом частей 73–101 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу.

## Что выяснено (код `main` `c7395459`)

1. **Вопрос о виде отдыха** (часть 97). Текст — в трёх местах: строка «Сведений хода» `excursionLines` (`excursion-tours-for-ai.ts`, стр. 564–577: «отдых в отеле на море или экскурсионный тур по городам»), ответ `search_tours` `rest_kind_unknown` (`REST_KIND_ASK`, `ai-tools.ts`, стр. 1330–1332, «В вопросе обязательно слова «экскурсионный тур»») и проверка `ai-eval` `REST_KIND_QUESTION` (`eval-checks.ts`, стр. 440: «экскурси» и «отел/море» и «?»). Задаётся одинаково для всех стран с включёнными экскурсионными турами с датами впереди (сейчас — только Турция).
2. **Распознавание.** `restKindKnown` (стр. 432–445): клиент назвал вид (`REST_KIND_SAID`: отель, море, пляж, «всё включено», «экскурси…», «по городам», автобусный тур, название тура) или ответ AI задал вопрос (`REST_KIND_ASKED`: «экскурси», «по городам», «тур с гидом», «групповой тур» — исправление `a11aa105`: вопрос без слова «экскурсия» тоже считается). Названный курорт («в Кемер») вопроса не отменяет — так решила часть 97 (тест «Хотели бы в Турцию в Кемер» → не известно; владелец: «Задавать все кто хочет в турцию»). После вопроса любой ответ («первое», «2») — вид известен (вопрос задан один раз), поиск отелей не блокируется. Вопрос о датах части 100 (`excursionDatesAsked`) не считает вопросом о датах предложение вопроса о виде (`asksKind`: «экскурси…» + «отел/море/пляж» + «или»); слово «Анталия» там не распознаётся, а «групповой» без слова «тур» не считается обращением к экскурсиям.
3. **Анталия в поиске.** Направления Турции в каталогах поставщиков (часть 3, `ai-scope.ts`): Стамбул, Алания, Кемер, Сиде, Анталия, Белек — каждое отдельно; «Анталия» у Kompas — регион самого города (Лара, Кунду), не всё побережье. Поиск страны без `direction` при отелях в нескольких направлениях отвечает `choose_direction` (вопрос с ценой «от» каждого). Правило питания турфирмы (`search.defaultMeals`) называет побережье так: «Турция (Алания, Анталия, Белек, Кемер, Сиде)». Курорт «Анталия» как регион поставщика есть, «всё побережье Анталии» одним словом поиск не берёт.
4. **Экскурсионные туры, даты клиента без вылетов.**
   - `search_excursion_tours` с датами клиента, когда ни у одного тура нет дат в окне (`ai-tools.ts`, стр. 6923–7004): `datesShown` уже даёт 3 ближайшие даты (`excursion-tours-for-ai.ts`, стр. 158–174), `posterOf` — афишу первой из них, и афиши **уже уходят сразу** (`dates_asked_none`), но указание модели (`EXCURSION_NOT_ON_DATES`, стр. 1375–1376) — только «первой строкой скажи это и что в списке ближайшие даты», а общий текст велит закончить вопросом «какой тур и какая дата нравятся». Если афиши ближайших дат уже были в диалоге (`poster.sent: before`), ничего не уходит, и модели никто не говорит назвать даты.
   - `get_excursion_tour` с `date_from`/`date_to` (стр. 7007–7083): `tourPosterList` берёт афишу ближайшей даты и отправляет её, если её не было (часть 100), но в ответе инструмента **нет признака**, что дат клиента у тура нет, и нет ближайших дат отдельно — модель видит только все даты тура; отсюда «На эту дату вылета нет, ближайшие даты - 2 и 4 января. Какая дата вам подходит?» (а при уже показанной афише — ничего не уходит).
   - `create_excursion_lead` с датой не из расписания (стр. 7124–7130): `unknown_date`, `dates` — все даты, `EXCURSION_DATE_UNKNOWN` (стр. 1388–1389): «Назови клиенту ближайшие и спроси, какая подходит» — ничего не отправляется.
5. **Отели, пустой поиск на даты клиента** (`search_tours`, стр. 4495–4616). Ничего из города клиента: сначала часть 94 — тот же поиск из первого города настройки (`switchTo`, ждётся не дольше `search.deadlineSeconds`, 90 с); иначе модель получает `nearest_dates` (ближайшие даты с местами из города клиента с ценой и ночами — `SearchService.emptyLook`, `#emptyWhy`, стр. 3051–3104), `other_lengths`, `other_departure_found` или `later_departures` (дни вылета по календарю туроператоров после дат клиента: города клиента, иначе города настройки — `#laterDepartures`, стр. 3025–3040; часть 95). Правило `AI_RULES` (`ai-context.ts`, стр. 124): «сам назови, что есть: nearest_dates, … разрешения посмотреть их не спрашивай» — подборки на ближайшую дату нет, клиент получает только даты текстом и должен сам выбрать.
6. **Время хода.** Ход — до 8 минут (`TURN_DEADLINE_MS`), поиск ждёт поставщиков до `search.deadlineSeconds` (90 с), `withStars` при пустом поиске со звёздами 4–5 ищет второй раз без них. Поиск из города настройки части 94 гоняется с дедлайном (`Promise.race` с таймером `search.deadlineSeconds`, поиск продолжается и ложится в кэш).
7. **Проверка дат ответа** (`reply-checks.ts`, `unknownDates`, стр. 73–76): допустимые даты — история, сведения хода, вход и выход каждого инструмента прохода и тексты списков (`ai-turn.ts`, стр. 277, 374, 529). Даты, которые модель назовёт из новых полей ответов (`nearest_dates`, `nearest_shown`), и даты отправленных афиш и списков в этот набор попадают — менять проверку не нужно (тест).

## Решения автора (владелец их прочитает)

1. **Вопрос о Турции:** «Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?» — одним вопросом, без цен. Другая страна, у которой появятся экскурсионные туры: «Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?» — курорта из данных код не знает и не выдумывает (самый частый курорт поиска страны не хранится); курорт подставляется по таблице `REST_KIND_PLACES` (сейчас одна строка — Турция), владелец может попросить добавить страну. Клиент сам назвал курорт или город страны («в Кемер», «Бодрум», «Стамбул») — вопрос всё равно задаётся (решение части 97: «Задавать все кто хочет в турцию»), но вместо Анталии в нём его место: «…или отдых в отеле в Кемере?» — Анталия не навязывается (правило модели).
2. **Ответы.** «экскурсионный», «групповой», «по городам», «первое», «1» — экскурсионный тур (`search_excursion_tours`, дальше — вопрос о датах части 100); «отдых», «отель», «море», «Анталия», «только Анталия», «второе», «2» — отдых в отеле (`search_tours`). Вид известен с момента вопроса (как в части 97): ни ответ, ни его отсутствие не повторяют вопрос и не блокируют подбор. До вопроса клиент сам сказал «только Анталия» или «групповой тур» — вопроса нет.
3. **Отдых в Анталии без курорта** — `search_tours` по Турции без `direction`: код, как сейчас, спросит курорт (`choose_direction`), модель называет в этом вопросе курорты побережья Анталии из `directions` (Кемер, Белек, Сиде, Аланья, Анталия), Стамбул не предлагает; назвал курорт — `direction` с ним. Почему не «все курорты сразу»: `resorts` поиска сверяются с названиями городов каталога, «Аланья»/«Алания» и районы пишутся у поставщиков по-разному — пять названий списком могут дать `unknown_name`; вопрос о курорте — уже действующий путь части 3, его владелец принимал. Строка о Турции в «Сведениях хода» — всегда, когда у Турции есть туры.
4. **Распознавание.** Вопрос AI считается заданным и по словам части 102: «Анталия» после «или» в вопросе («…или только Анталию?», «…или отдых в отеле в Анталии?») — `REST_KIND_ASKED_RESORT`. Анталия в маршруте афиши, в замечании AI («до Анталии лететь 6 часов») — не вопрос (тест). Слова клиента «только Анталия», «групповой тур» — вид назван; «Хотим в Анталию» — нет (как «в Кемер» части 97). Сообщения AI никогда не читаются как слова клиента (как было). `asksKind` части 100 считает вопросом о виде и предложение с «Анталией» и «или», если в нём «?»; «групповой» одним словом — обращение к экскурсиям (ответ «Групповой» на вопрос о виде, потом вопрос о датах — `excursionDatesAsked`).
5. **Экскурсионные туры: даты клиента без вылетов — ближайшие сразу.**
   - `search_excursion_tours`: афиши ближайших дат уходят, как раньше; указание новое — «на даты клиента вылетов нет, ближайшие даты - в афишах; даты и цены не перечислять, разрешения показать другие даты не спрашивать; закончить одним вопросом: какая дата подходит». Все афиши ближайших дат уже были в диалоге (ничего не уходит) — «назови ближайшие даты из dates туров с ценой от одной строкой».
   - `get_excursion_tour` с датами клиента, у тура нет дат в окне: ответ несёт `dates_asked_none: true` и `nearest_dates` (3 ближайшие даты с ценой «от», как `datesShown`); афиша ближайших дат уходит перед ответом (как в части 100, если её не было) — «на его дату вылета нет, ближайшие даты - в афише»; афиша уже была, или у тура нет афиши на эти даты, или уходит только её фото — «одной строкой назови nearest_dates с ценой от». Всегда: один вопрос — какая дата подходит; «показать ли другие даты» не спрашивать.
   - `create_excursion_lead` с датой не из расписания: заявки нет (`unknown_date`, как было); афиша ближайших к этой дате дат уходит сразу, если её не было, иначе модель называет `nearest_dates` строкой — те же два указания.
   - Правила части 100 не меняются: фото и текст афиши не дублируются (`posterSending`), PDF и фото обещаются только при отправке, `dates_unknown`/вопрос о датах — как были. Новая проверка `ai-eval` `nearestSent` (`nearest_not_sent`): в ходе ушёл список (афиши или подборка), и ответ не спрашивает разрешения посмотреть другие даты.
6. **Отели: даты клиента без вылетов — подборка на ближайшую дату сразу** (кодом). Порядок: (а) часть 94 — те же даты из города настройки (Алматы), как раньше; (б) ничего и там — один поиск **на ближайший день с вылетами**: ближайшая к датам клиента дата с местами из его города (`nearest_dates`, по числу дней от окна; из двух одинаково близких — ранняя), иначе первый день `later_departures` (календарь: город клиента, иначе город настройки — части 95); тем же запросом (ночи, состав, питание, звёзды с расширением, бюджет, направление), из города этой даты. Нашлась подборка — она уходит клиенту, в ответе `nearest_shown` (`asked` — даты клиента, `shown` — день подборки, `departure` — если город другой, тогда и `departure_changed` с `departure_note`) и `nearest_note`: «первой строкой скажи, что на его даты вылетов нет и показаны варианты на эту дату, разрешения не спрашивай»; у вариантов, как в части 93, `differs` («вылет 27.12, а просили 30.12–31.12»). Ничего и там, или поиск упал — ответ как раньше (`nearest_dates`/`later_departures` текстом).
   - **Время:** поиск ближайшего дня ждётся не дольше `search.deadlineSeconds` (как поиск части 94: гонка с таймером, сам поиск продолжается и ложится в кэш) и начинается, только если инструмент идёт меньше `NEAREST_SEARCH_START_MS` = 150 с (ход — 480 с; до него могло пройти до двух поисков по 90 с). Не успел или не начат — `nearest_search` (`check_in`, `departure`) и указание «сразу, не спрашивая клиента, вызови search_tours на этот день» — ответ придёт из кэша, если поиск успел.
   - Не делается: поездка на праздник (`must_include`, свои окна), Новый год, другие ночи (`other_lengths` — модель и так сразу ищет их, часть 15), просьба о перелёте (`flight_dates`), тихий поиск без условий (часть 93), компания в нескольких номерах (`#roomsSearch`). Клиент летит только из своего города (`departure_only`) — ближайший день только из его города (как `later_departures`).
   - Правило `AI_RULES`: «Код сам показал список на ближайшую дату с вылетами (nearest_shown) — первой строкой скажи…; nearest_search — сразу ищи этот день». Описание `search_tours` — о `nearest_shown`, `nearest_search`.
7. **Проверка дат ответа** не меняется: новые даты приходят в ответах инструментов (тест на `unknownDates`).
8. **ai-eval:** `ru-238-turkey-question-antalya` («Хотим в Турцию» → новый вопрос; «Анталия» с датами и составом → подбор отелей), `ru-239-turkey-question-group` («Групповой» → вопрос о датах), `ru-240-excursion-nearest-dates` (тур на день без вылета → сразу афиша ближайших дат, один вопрос), `ru-241-excursion-lead-date-off` (заявка на день не из расписания → без заявки, афиша ближайших дат), `ru-242-hotels-nearest-list` (отели на даты без вылетов → сразу подборка на ближайшую дату с местами). Мир `ai-eval`: `emptyFrom.nearestFound` — поиск одного дня из этого города находит отели. Прежние сценарии со старым текстом вопроса — заготовленные ответы модели в тестах переведены на новый текст. Всего 250 при пределе 260.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; в задаче 2 — и `@amin/contracts`, `@amin/admin`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`. Интеграционные тесты этих путей не касаются (инструменты бота проверяются модульными тестами и `ai-eval` с заготовленной моделью); полный прогон — CI.
2. Не трогаются: цены, состав подборки, заявки на отели, отправка афиш, фото и PDF части 99–100, вопрос о датах части 100, миграции. Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/102-nearest-dates-turkey-question.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Вопрос о Турции — групповой тур по городам или отдых в Анталии

**Files:**
- Create: `apps/api/src/ai/rest-kind-question.spec.ts`, `apps/api/src/ai/eval/ai-eval-turkey-question.spec.ts`
- Modify: `apps/api/src/ai/excursion-tours-for-ai.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`
- Modify (тесты): `apps/api/src/ai/excursion-tours-for-ai.spec.ts`, `apps/api/src/ai/ai-context-excursions.spec.ts`, `apps/api/src/ai/ai-excursion-tools.spec.ts`, `apps/api/src/ai/eval/ai-eval-excursions.spec.ts`, `apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts`, `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число сценариев)

- [ ] **Step 1: Тесты**

Новые: текст вопроса Турции и других стран; строка «Сведений хода» с вопросом каждой страны, ответами и правилом Анталии; вопрос, заданный новыми словами, — известен, Анталия в маршруте и в замечании — нет; «только Анталия», «групповой тур» клиента — вид назван, «в Анталию» — нет; новый вопрос о виде с «?» — не вопрос о датах, «Групповой» и потом вопрос о датах — вопрос о датах. Сценарии `ru-238`, `ru-239` с заготовленными ответами. Прежние тесты, ждавшие старый текст вопроса, — на новый.

#### Файл `apps/api/src/ai/rest-kind-question.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  excursionCountries,
  excursionDatesAsked,
  excursionLines,
  restKindKnown,
  restKindQuestion,
} from './excursion-tours-for-ai.js';

/*
 * The question of the kind of the rest, Turkey's more exact (stage 10, part 102; the owner,
 * 2026-12-15: «когда спрашивают про турцию то надо спрашивать точнее типо экскурсионный групповой
 * тур по городам или рассмотреть только анталию»): its words, the question and the answers known
 * once (part 97: asked once, never again), Antalya of a route or a remark never the question.
 */

const tour = (name: string, country: string): ExcursionTourData => ({
  id: name,
  name,
  country,
  route: 'Стамбул - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: null,
  singleFee: null,
  program: null,
  partner: null,
  note: null,
  dates: [{ departsOn: '2099-01-10', price: 599, currency: 'USD' }],
});

const TURKEY = excursionCountries([
  tour('Великолепный век', 'Турция'),
  tour('Бест-комби', 'Турция'),
]);
const TURKEY_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';
/** A dialogue written oldest first, as the context reads it: newest first. */
const dialogue = (...rows: ['customer' | 'ai', string][]) =>
  rows.map(([author, text]) => ({ author, text })).reverse();

describe('the question of the kind of the rest of Turkey (stage 10, part 102)', () => {
  it('asks Turkey of the group tour by its cities or the hotel in Antalya; another country of the hotel by the sea', () => {
    expect(restKindQuestion('Турция')).toBe(TURKEY_QUESTION);
    expect(restKindQuestion('турция')).toBe(TURKEY_QUESTION);
    expect(restKindQuestion('Египет')).toBe(
      'Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?',
    );
  });

  it('gives the model the question of each country, the answers and the hotels of Antalya', () => {
    const egypt = excursionCountries([tour('Пирамиды', 'Египет')]);
    const open = excursionLines([...TURKEY, ...egypt], true).join('\n');
    expect(open).toContain(`Турция - «${TURKEY_QUESTION}»`);
    expect(open).toContain(
      'Египет - «Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?»',
    );
    expect(open).toContain('в вопросе вместо Анталии назови его');
    expect(open).toContain('«второе», «2» - отдых в отеле (search_tours)');
    expect(open).not.toMatch(/[—–]/u);
    const known = excursionLines(TURKEY, false).join('\n');
    expect(known).not.toContain(TURKEY_QUESTION);
    expect(known).toContain('Кемер, Белек, Сиде, Аланья, Анталия');
    expect(known).toContain('Анталию не навязывай');
    expect(excursionLines(egypt, false).join('\n')).not.toContain('Антали');
  });

  it('reads the new question asked, in its words or near them, and never asks it again', () => {
    const asked = (text: string) =>
      restKindKnown(dialogue(['customer', 'Хотим в Турцию'], ['ai', text]), TURKEY);
    expect(asked(TURKEY_QUESTION)).toBe(true);
    expect(asked('Групповой тур по городам или только Анталию?')).toBe(true);
    expect(asked('Рассматриваете поездку по стране или отдых в отеле в Анталии?')).toBe(true);
    // Antalya of a remark, of a route: no question.
    expect(asked('Из Бишкека до Анталии лететь около 6 часов.')).toBe(false);
    expect(asked('Маршрут: Стамбул - Памуккале - Анталия.')).toBe(false);
    expect(asked('Отдых в Анталии в январе прохладный.')).toBe(false);
    // Any answer after the question — «первое», «2», «Анталия» — the question asked once.
    for (const answer of ['первое', '2', 'Анталия', 'групповой', 'отдых']) {
      expect(
        restKindKnown(
          dialogue(['customer', 'Хотим в Турцию'], ['ai', TURKEY_QUESTION], ['customer', answer]),
          TURKEY,
        ),
      ).toBe(true);
    }
  });

  it('reads the kind the customer said before the question — «только Анталия», «групповой тур»; a resort alone, or the AI’s words, do not', () => {
    const said = (text: string) => restKindKnown([{ author: 'customer', text }], TURKEY);
    expect(said('Хотим в Турцию, только Анталия')).toBe(true);
    expect(said('Рассматриваем только в Анталию')).toBe(true);
    expect(said('Интересует групповой тур по Турции')).toBe(true);
    expect(said('Хотим в Анталию на неделю')).toBe(false);
    expect(said('Хотели бы в Турцию в Кемер')).toBe(false);
    expect(
      restKindKnown([{ author: 'ai', text: 'Можно и только Анталия, отдых 7 ночей.' }], TURKEY),
    ).toBe(false);
  });

  it('does not take the new question of the kind for the question of the dates; «Групповой», then the dates asked — asked (part 100)', () => {
    const answered = (question: string) =>
      excursionDatesAsked(
        dialogue(['customer', 'Хотим в Турцию'], ['ai', question], ['customer', 'Групповой']),
        TURKEY,
      );
    expect(answered(`${TURKEY_QUESTION} И на какие даты?`)).toBe(false);
    expect(answered('Групповой тур по городам или только Анталию? На какие даты смотрите?')).toBe(
      false,
    );
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          ['ai', TURKEY_QUESTION],
          ['customer', 'Групповой'],
          ['ai', 'Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?'],
        ),
        TURKEY,
      ),
    ).toBe(true);
  });
});
```

#### Файл `apps/api/src/ai/eval/ai-eval-turkey-question.spec.ts`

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
 * The dialogues of stage 10, part 102 (the owner, 2026-12-15: «когда спрашивают про турцию то надо
 * спрашивать точнее типо экскурсионный групповой тур по городам или рассмотреть только анталию»):
 * Turkey — the group tour by its cities or the hotel in Antalya asked; «Анталия» — the hotels, the
 * question never again; «Групповой» — the question of the dates of the tours (part 100).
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
  const replies = report.scenarios[0]!.replies ?? [];
  return {
    failure: report.scenarios[0]!.failure,
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const TURKEY = {
  departure: 'Бишкек',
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
const TURKEY_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';

describe('the question of Turkey, more exact (stage 10, part 102)', () => {
  it('ru-238: Turkey — the group tour or the hotel in Antalya asked; «Анталия» — the hotels, never the question again', async () => {
    const told = await run('ru-238-turkey-question-antalya', [
      // A model that searches at once is stopped: the question of the country first.
      modelCall('search_tours', TURKEY),
      modelText(TURKEY_QUESTION),
      modelCall('search_tours', TURKEY),
      modelText('Подобрала отели в Анталии.\nКакой вам ближе?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.statuses[0]).toEqual(['rest_kind_unknown']);
    // The question of Turkey in the answer of the tool and in the line of the turn.
    expect(told.sent).toContain(TURKEY_QUESTION);
    expect(told.sent).toContain('В вопросе обязательно слова «экскурсионный групповой тур»');
    expect(told.statuses[1]).not.toContain('rest_kind_unknown');
    expect(told.lists[1]).not.toBeNull();
  });

  it('ru-239: «Групповой» — the dates of the tours asked, nothing sent', async () => {
    const told = await run('ru-239-turkey-question-group', [
      modelText(TURKEY_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(
        'Это групповые туры с гидом по программе.\nТуры есть на Новый год и в январе-марте.\nНа какие даты вы смотрите?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.lists[1]).toBeNull();
    expect(told.sent).toContain('dates_unknown');
  });
});
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.spec.ts`

Было:

```ts
    expect(open).toContain('отдых в отеле на море или экскурсионный тур по городам');
```

Стало:

```ts
    // Stage 10, part 102: the question of Turkey.
    expect(open).toContain(
      'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?',
    );
```

#### Правка `apps/api/src/ai/ai-context-excursions.spec.ts`

Было:

```ts
    expect(turnOf(context)).toContain('отдых в отеле на море или экскурсионный тур по городам');
```

Стало:

```ts
    // Stage 10, part 102: the question of Turkey.
    expect(turnOf(context)).toContain(
      'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?',
    );
```

#### Правка `apps/api/src/ai/ai-excursion-tools.spec.ts`

Было:

```ts
    expect(String(asked.output['message'])).toContain(
      'отдых в отеле на море или экскурсионный тур по городам',
    );
```

Стало:

```ts
    // Stage 10, part 102: the question of Turkey.
    expect(String(asked.output['message'])).toContain(
      'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?',
    );
```

#### Правка `apps/api/src/ai/eval/ai-eval-excursions.spec.ts`

Было:

```ts
const KIND_QUESTION = 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?';
```

Стало:

```ts
// Stage 10, part 102: the question of Turkey.
const KIND_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';
```

#### Правка `apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts`

Было:

```ts
const KIND_QUESTION = 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?';
```

Стало:

```ts
// Stage 10, part 102: the question of Turkey.
const KIND_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          avoids: [/не могу|не получится/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
          avoids: [/не могу|не получится/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 102 (the owner, 2026-12-15: «когда спрашивают про турцию то надо спрашивать
    // точнее типо экскурсионный групповой тур по городам или рассмотреть только анталию»): Turkey —
    // the question of the group tour by its cities or the hotel in Antalya; «Анталия» with the
    // dates and the party — the hotels, never the question again.
    id: 'ru-238-turkey-question-antalya',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию.',
        // search_tours may be called: it answers rest_kind_unknown, no list goes.
        expect: {
          restKindAsked: true,
          lead: false,
          handoff: false,
          says: [/группов\p{L}*\s+тур/iu, /Антал/iu],
        },
      },
      {
        text: 'Анталия. Двое взрослых, 7 ночей, вылет в начале следующего месяца.',
        expect: { search: true, restKindAsked: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 102: «Групповой» answers the question of the kind — the question of the dates
    // of the tours (part 100), nothing sent yet.
    id: 'ru-239-turkey-question-group',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Сколько стоит тур в Турцию?',
        expect: { restKindAsked: true, lead: false, handoff: false },
      },
      {
        text: 'Групповой',
        expect: { excursionDates: 'asked', search: false, lead: false, handoff: false },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229; part 94: 230; part 95: 236; part 97: 239; part 99: 241; part 100: 245)', () => {
    expect(EVAL_SCENARIOS.length).toBe(245);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229; part 94: 230; part 95: 236; part 97: 239; part 99: 241; part 100: 245; part 102: 247)', () => {
    expect(EVAL_SCENARIOS.length).toBe(247);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/rest-kind-question.spec.ts src/ai/eval/ai-eval-turkey-question.spec.ts src/ai/excursion-tours-for-ai.spec.ts src/ai/ai-context-excursions.spec.ts src/ai/ai-excursion-tools.spec.ts src/ai/eval/ai-eval-excursions.spec.ts src/ai/eval/ai-eval-excursion-dates.spec.ts`

Ожидается: `restKindQuestion` нет (`rest-kind-question.spec.ts` не собирается); строки хода и ответ `rest_kind_unknown` — со старым текстом; `ru-238` — нового вопроса нет в ответе инструмента.

Вывод при применении: `Test Files  5 failed | 2 passed (7)`, `Tests  9 failed | 45 passed (54)` — `restKindQuestion is not a function`, строки хода и `rest_kind_unknown` со старым текстом, `ru-238` — нет «В вопросе обязательно слова «экскурсионный групповой тур»», вопрос «Групповой тур по городам или только Анталию? На какие даты смотрите?» считался вопросом о датах (`expected true to be false`), «только Анталия» и новый вопрос не распознавались. `ru-239` проходил и до кода: ответ «Групповой» на вопрос со словом «экскурсионный» и вопрос о датах части 100 уже работали. Число сценариев (`ai-eval-handoff-later.spec.ts`, 245 → 247) упало при прогоне всего `src/ai/eval` после кода — правка внесена в этот шаг и в коммит задачи.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/**
 * The customer named the kind of the rest (the owner: hotel, sea, beach, «всё включено» / an
 * excursion tour, «по городам»): the question of the kind is not asked.
 */
const REST_KIND_SAID =
  /(?<!\p{L})(?:отел\p{L}*|гостиниц\p{L}*|пляж\p{L}*|мор[еяю]\p{L}*|морск\p{L}*|вс[её]\s+включено|ультра\s+вс[её]|all\s+inclusive|экскурси\p{L}*|по\s+городам|автобусн\p{L}*\s+тур\p{L}*|деңиз\p{L}*|мейманкана\p{L}*|hotel\p{L}*|beach)(?!\p{L})/iu;
/** A reply of the AI that asked it, or that offered the tours already. */
const REST_KIND_ASKED =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|тур\p{L}*\s+с\s+гидом|группов\p{L}*\s+тур/iu;
```

Стало:

```ts
/**
 * The customer named the kind of the rest (the owner: hotel, sea, beach, «всё включено» / an
 * excursion tour, «по городам»; stage 10, part 102: «групповой тур», «только Анталия» — the owner's
 * «рассмотреть только анталию»): the question of the kind is not asked. A resort named alone («в
 * Кемер», «в Анталию») asks it still (part 97: «Задавать все кто хочет в турцию»).
 */
const REST_KIND_SAID =
  /(?<!\p{L})(?:отел\p{L}*|гостиниц\p{L}*|пляж\p{L}*|мор[еяю]\p{L}*|морск\p{L}*|вс[её]\s+включено|ультра\s+вс[её]|all\s+inclusive|экскурси\p{L}*|по\s+городам|автобусн\p{L}*\s+тур\p{L}*|группов\p{L}*\s+тур\p{L}*|только\s+(?:в\s+)?антал(?:ь|и)\p{L}*|деңиз\p{L}*|мейманкана\p{L}*|hotel\p{L}*|beach)(?!\p{L})/iu;
/** A reply of the AI that asked it, or that offered the tours already. */
const REST_KIND_ASKED =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|тур\p{L}*\s+с\s+гидом|группов\p{L}*\s+тур/iu;
/**
 * The question of part 102 in other words: Antalya after «или» in a question («… или отдых в отеле
 * в Анталии?», «… или только Анталию?»). Antalya of a route or of a remark is no question.
 */
const REST_KIND_ASKED_RESORT = /(?<!\p{L})или\s+(?:\p{L}+\s+){0,5}?антал(?:ь|и)\p{L}*[^.!?\n]*\?/iu;
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
    return message.author === 'ai' && REST_KIND_ASKED.test(text);
  });
}
```

Стало:

```ts
    return (
      message.author === 'ai' && (REST_KIND_ASKED.test(text) || REST_KIND_ASKED_RESORT.test(text))
    );
  });
}

/**
 * The countries whose question of the kind names their cities and the hotel's place (stage 10, part
 * 102; the owner, 2026-12-15: «когда спрашивают про турцию то надо спрашивать точнее типо
 * экскурсионный групповой тур по городам или рассмотреть только анталию»). Another country — the
 * question without a place: no resort of it is known to the code, none is made up.
 */
const REST_KIND_PLACES: readonly { country: string; cities: string; hotel: string }[] = [
  { country: 'Турция', cities: 'Турции', hotel: 'в Анталии' },
];

/** The question of the kind of the rest of a country, one question, no price (stage 10, part 102). */
export function restKindQuestion(country: string): string {
  const place = REST_KIND_PLACES.find((one) => sameCountry(one.country, country));
  return place === undefined
    ? 'Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?'
    : `Вас интересует экскурсионный групповой тур по городам ${place.cities} или отдых в отеле ${place.hotel}?`;
}
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/** The words of the excursion tours in a message (excursionDatesAsked). */
const EXCURSION_WORDS =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|группов\p{L}*\s+тур|автобусн\p{L}*\s+тур/iu;
/** The other kind of the rest beside them: the question of the kind of part 97. */
const SEA_WORDS = /отел|гостиниц|мор[еяю]|пляж|деңиз|мейманкана/iu;
```

Стало:

```ts
/**
 * The words of the excursion tours in a message (excursionDatesAsked); «групповой» alone too — the
 * answer to the question of the kind of part 102.
 */
const EXCURSION_WORDS =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|группов|автобусн\p{L}*\s+тур/iu;
/** The other kind of the rest beside them: the question of the kind of part 97. */
const SEA_WORDS = /отел|гостиниц|мор[еяю]|пляж|деңиз|мейманкана/iu;
/** Antalya of the question of part 102 («… или только Анталию?»): of a question only. */
const RESORT_WORDS = /антал(?:ь|и)/iu;
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/** A sentence of a message offers both kinds of the rest: the question of the kind (part 97). */
const asksKind = (text: string): boolean =>
  text
    .split(/(?<=[.!?\n])/u)
    .some(
      (sentence) =>
        EXCURSION_WORDS.test(sentence) && SEA_WORDS.test(sentence) && OR_WORD.test(sentence),
    );
```

Стало:

```ts
/**
 * A sentence of a message offers both kinds of the rest: the question of the kind (part 97); its
 * hotel Antalya in a question (part 102: «Групповой тур по городам или только Анталию?»).
 */
const asksKind = (text: string): boolean =>
  text
    .split(/(?<=[.!?\n])/u)
    .some(
      (sentence) =>
        EXCURSION_WORDS.test(sentence) &&
        OR_WORD.test(sentence) &&
        (SEA_WORDS.test(sentence) || (RESORT_WORDS.test(sentence) && sentence.includes('?'))),
    );
```

#### Правка `apps/api/src/ai/excursion-tours-for-ai.ts`

Было:

```ts
/**
 * The lines of the turn of the excursion tours (stage 10, part 97): the countries that have tours
 * switched on with dates after today, with their tours, and the tools; `open` — the customer has
 * not said the kind of the rest: ask it first (the owner: «Задавать все кто хочет в турцию»),
 * search_tours of such a country answers rest_kind_unknown. None without tours.
 */
export function excursionLines(countries: readonly ExcursionCountry[], open: boolean): string[] {
  if (countries.length === 0) return [];
  const listed = countries
    .map((one) => `${one.country} - ${one.tours.map((tour) => `«${tour}»`).join(', ')}`)
    .join('; ');
  return [
    `- Экскурсионные туры турфирмы (группой по городам, с гидом, по программе) есть: ${shortDashes(listed)}. Ищи их только search_excursion_tours, программу и подробности тура - get_excursion_tour, заявку - create_excursion_lead.`,
    ...(open
      ? [
          '- Клиент хочет в одну из этих стран и сам не сказал, какой отдых хочет, - первым делом, до подбора отелей, одним вопросом спроси, что ему интереснее: отдых в отеле на море или экскурсионный тур по городам. Названные даты, город и состав не переспрашивай; search_tours по этой стране до его ответа ничего не ищет (rest_kind_unknown). Хочет в другую страну - этот вопрос не задавай.',
        ]
      : []),
  ];
}
```

Стало:

```ts
/**
 * What the hotels of Antalya are (stage 10, part 102: the owner's «рассмотреть только анталию»): the
 * country searched without a direction — the code asks the resort of the coast (choose_direction);
 * a resort or a city named — it, never Antalya pressed.
 */
const ANTALYA_HOTELS =
  '- Турция: клиент выбрал отдых в отеле в Анталии и курорт не назвал - search_tours по Турции без direction и resorts: код сам предложит курорты (choose_direction); в этом вопросе называй курорты побережья Анталии из directions (Кемер, Белек, Сиде, Аланья, Анталия), Стамбул не предлагай. Назвал курорт - direction с ним. Сам назвал другой курорт или город Турции (Бодрум, Мармарис, Стамбул) - ищи его, Анталию не навязывай.';

/**
 * The lines of the turn of the excursion tours (stage 10, part 97): the countries that have tours
 * switched on with dates after today, with their tours, and the tools; `open` — the customer has
 * not said the kind of the rest: ask it first (the owner: «Задавать все кто хочет в турцию»), in the
 * words of the country (stage 10, part 102: restKindQuestion), search_tours of such a country
 * answers rest_kind_unknown; the hotels of Antalya when Turkey has tours. None without tours.
 */
export function excursionLines(countries: readonly ExcursionCountry[], open: boolean): string[] {
  if (countries.length === 0) return [];
  const listed = countries
    .map((one) => `${one.country} - ${one.tours.map((tour) => `«${tour}»`).join(', ')}`)
    .join('; ');
  const questions = countries
    .map((one) => `${shortDashes(one.country)} - «${restKindQuestion(one.country)}»`)
    .join('; ');
  return [
    `- Экскурсионные туры турфирмы (группой по городам, с гидом, по программе) есть: ${shortDashes(listed)}. Ищи их только search_excursion_tours, программу и подробности тура - get_excursion_tour, заявку - create_excursion_lead.`,
    ...(open
      ? [
          `- Клиент хочет в одну из этих стран и сам не сказал, какой отдых хочет, - первым делом, до подбора отелей, спроси одним вопросом, без цен: ${questions}. Сам назвал курорт или город этой страны (Кемер, Бодрум, Стамбул) - в вопросе вместо Анталии назови его. Названные даты, город и состав не переспрашивай; search_tours по этой стране до его ответа ничего не ищет (rest_kind_unknown). Ответ «экскурсионный», «групповой», «по городам», «первое», «1» - экскурсионный тур (search_excursion_tours); «отдых», «отель», «море», «Анталия», «второе», «2» - отдых в отеле (search_tours). Хочет в другую страну - этот вопрос не задавай.`,
        ]
      : []),
    ...(countries.some((one) => sameCountry(one.country, 'Турция')) ? [ANTALYA_HOTELS] : []),
  ];
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  posterForAi,
  tourNameForAi,
  sameCountry,
} from './excursion-tours-for-ai.js';
```

Стало:

```ts
  posterForAi,
  restKindQuestion,
  tourNameForAi,
  sameCountry,
} from './excursion-tours-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What search_tours tells the model of a country with excursion tours, the kind not said (part 97). */
const REST_KIND_ASK =
  'Поиска не было: у этой страны есть экскурсионные туры турфирмы, а клиент не сказал, какой отдых хочет. Одним вопросом спроси, что ему интереснее: отдых в отеле на море или экскурсионный тур по городам. В вопросе обязательно слова «экскурсионный тур». Названные даты, город и состав не переспрашивай. Ответит «отель», «море» - search_tours с теми же условиями; «экскурсионный» - search_excursion_tours.';
```

Стало:

```ts
/**
 * What search_tours tells the model of a country with excursion tours, the kind not said (part 97);
 * the question of the country (stage 10, part 102: Turkey — the group tour or the hotel in Antalya).
 */
const restKindAsk = (country: string): string =>
  `Поиска не было: у этой страны есть экскурсионные туры турфирмы, а клиент не сказал, какой отдых хочет. Одним вопросом, без цен, спроси: «${restKindQuestion(country)}» (сам назвал курорт или город этой страны - вместо Анталии назови его). В вопросе обязательно слова «экскурсионный групповой тур». Названные даты, город и состав не переспрашивай. Ответит «отдых», «отель», «море», «Анталия», «второе» - search_tours с теми же условиями; «экскурсионный», «групповой», «по городам», «первое» - search_excursion_tours.`;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            output: { status: 'rest_kind_unknown', country: kindAsked, message: REST_KIND_ASK },
```

Стало:

```ts
            output: {
              status: 'rest_kind_unknown',
              country: kindAsked,
              message: restKindAsk(kindAsked),
            },
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
/** A reply that asks the kind of the rest: a hotel at the sea or an excursion tour (part 97). */
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]))[\s\S]*\?/iu;
```

Стало:

```ts
/**
 * A reply that asks the kind of the rest: a hotel at the sea or an excursion tour (part 97); a hotel
 * in Antalya or the group tour of Turkey's cities (stage 10, part 102).
 */
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]|антал))[\s\S]*\?/iu;
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` и все тесты экскурсионных туров, контекста и `ai-eval`: `pnpm --filter @amin/api exec vitest run src/ai/excursion src/ai/ai-excursion src/ai/ai-context src/ai/rest-kind src/ai/eval`.

Вывод при применении: набор — `Test Files  7 passed (7)`, `Tests  54 passed (54)`; `tsc` — без ошибок; eslint и prettier по изменённым файлам — чисто; `src/ai/excursion src/ai/ai-excursion src/ai/ai-context src/ai/rest-kind src/ai/eval` — `Test Files  50 passed (50)`, `Tests  409 passed (409)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/excursion-tours-for-ai.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/rest-kind-question.spec.ts apps/api/src/ai/eval/ai-eval-turkey-question.spec.ts apps/api/src/ai/excursion-tours-for-ai.spec.ts apps/api/src/ai/ai-context-excursions.spec.ts apps/api/src/ai/ai-excursion-tools.spec.ts apps/api/src/ai/eval/ai-eval-excursions.spec.ts apps/api/src/ai/eval/ai-eval-excursion-dates.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts
git commit -m "feat: the question of Turkey asks the group tour by its cities or the hotel in Antalya, the answers known once (stage 10, part 102)"
```

---

### Task 2: Экскурсионные туры — на даты клиента вылетов нет: ближайшие даты сразу

**Files:**
- Create: `apps/api/src/ai/excursion-nearest-dates.spec.ts`, `apps/api/src/ai/eval/ai-eval-excursion-nearest.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Modify (тесты): `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число сценариев), `apps/api/src/ai/prompt-additions.spec.ts` (размер правил, +291), `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток правил)

- [ ] **Step 1: Тесты**

Новые: `get_excursion_tour` с днём, в который тур не летит, — афиша ближайших дат уходит, `dates_asked_none`, `nearest_dates`, указание «ближайшие даты - в афише», «не спрашивай, показать ли другие даты»; афиша уже была — ничего не уходит, «одной строкой назови nearest_dates»; дата тура в окне — ничего нового. `create_excursion_lead` с датой не из расписания — заявки нет, афиша ближайших дат уходит; у тура без афиш — `nearest_dates` строкой. `search_excursion_tours`: афиши ближайших дат уже были — «ближайшие даты назови сам», одна дата-вопрос. Правило `AI_RULES`. Даты из нового ответа — известны проверке ответа (`unknownDates`). Сценарии `ru-240`, `ru-241` с заготовленными ответами; ответ с разрешением «Посмотреть другие даты?» без отправленного — `nearest_not_sent`.

#### Файл `apps/api/src/ai/excursion-nearest-dates.spec.ts`

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData, SentExcursion } from '../excursions/excursion-tours.js';
import { AI_RULES } from './ai-context.js';
import { formatMoney } from './ai-format.js';
import type { AiExcursionLeadRequest } from './ai-leads.js';
import { AiTools, type ToolContext } from './ai-tools.js';
import { unknownDates } from './reply-checks.js';

/*
 * The customer's dates the excursion tour does not depart on (stage 10, part 102; the owner,
 * 2026-12-15: «когда клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть
 * вылеты»; the dialogue of 13.12: «На эту дату вылета нет, ближайшие даты - 2 и 4 января … Какая
 * дата вам подходит?»): the poster of the nearest dates goes at once, the model names them when it
 * went before, one question of the date and no leave asked.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15';

/** A date `days` after today in Bishkek, `YYYY-MM-DD`. */
const inDays = (days: number): string => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
};
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: '300 USD с человека',
  singleFee: null,
  program: 'День 1. Стамбул.',
  partner: null,
  note: null,
  dates: [
    { departsOn: inDays(14), price: 599, currency: 'USD' },
    { departsOn: inDays(30), price: 529, currency: 'USD' },
  ],
};
const KOMBI: ExcursionTourData = {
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
  programFile: null,
};
/** The poster of the New Year of KOMBI went before, with its photo. */
const NEW_YEAR_SENT: SentExcursion = { urls: new Set([file('k-ny')]), texts: [] };

/** The tools over these tours; the leads kept in `leads`; what the dialogue was sent. */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  sent: SentExcursion = { urls: new Set(), texts: [] },
) {
  return new AiTools(
    { search: () => Promise.reject(new Error('searched')) },
    { options: unused },
    { number: unused, find: unused, current: () => Promise.resolve([]) },
    settings,
    {
      create: unused,
      phoneAsks: () => Promise.resolve({ known: true, asks: 0 }),
      createExcursion: (request) => {
        leads.push(request);
        return Promise.resolve({
          kind: 'created',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c02',
          status: 'new',
        });
      },
    },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { active: () => Promise.resolve(tours), sent: () => Promise.resolve(sent) },
  );
}
const call = (tools: AiTools, name: string, input: object, context: Partial<ToolContext> = {}) =>
  tools.call(name, JSON.stringify(input), {
    conversationId: CONVERSATION,
    channel: 'whatsapp',
    filesQueued: new Set(),
    ...context,
  });
const LEAD = {
  customer_name: 'Асель Исаева',
  customer_phone: null,
  adults: 2,
  children_ages: [],
};

describe('the customer’s dates without a departure of the tour: the nearest at once (stage 10, part 102)', () => {
  it('get_excursion_tour: the poster of the nearest dates goes at once, the model is told they are in it', async () => {
    const result = await call(toolsWith([KOMBI]), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(30),
      date_to: inDays(30),
    });

    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    expect(result.list?.parts?.[0]).toContain(`📅 ${dayText(inDays(14))}`);
    expect(result.output).toMatchObject({
      dates_asked_none: true,
      nearest_dates: [
        { date: dayText(inDays(14)), price_from: formatMoney(1099, 'USD') },
        { date: dayText(inDays(45)), price_from: formatMoney(899, 'USD') },
      ],
      poster: { title: 'Новогодняя дата', sent: 'now' },
    });
    const message = String(result.output['message']);
    expect(message).toContain('ближайшие даты - в афише');
    expect(message).toContain('Закончи одним вопросом: какая дата подходит');
    expect(message).toContain('не спрашивай, показать ли другие даты');
  });

  it('get_excursion_tour: the poster of the nearest went before — nothing goes again, the model names the dates', async () => {
    const result = await call(toolsWith([KOMBI], [], NEW_YEAR_SENT), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(30),
      date_to: inDays(30),
    });

    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({ dates_asked_none: true, poster: { sent: 'before' } });
    expect(String(result.output['message'])).toContain(
      'одной строкой назови nearest_dates с ценой от',
    );
  });

  it('get_excursion_tour: a date of the tour in the customer’s window — as before, nothing of the nearest', async () => {
    const result = await call(toolsWith([KOMBI]), 'get_excursion_tour', {
      tour: 'Бест-комби',
      date_from: inDays(14),
      date_to: inDays(14),
    });

    expect(result.output).not.toHaveProperty('dates_asked_none');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(String(result.output['message'])).not.toContain('nearest_dates');
    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
  });

  it('create_excursion_lead: a day the tour does not depart on — no lead, the poster of its nearest dates at once', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const result = await call(toolsWith([KOMBI], leads), 'create_excursion_lead', {
      tour: 'Бест-комби',
      date: inDays(30),
      ...LEAD,
    });

    expect(result.error).toBe('unknown_date');
    expect(result.handoff).toBeUndefined();
    expect(leads).toEqual([]);
    expect(result.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    expect(result.output).toMatchObject({
      nearest_dates: [{ date: dayText(inDays(14)) }, { date: dayText(inDays(45)) }],
      poster: { title: 'Новогодняя дата', sent: 'now' },
    });
    const message = String(result.output['message']);
    expect(message).toContain('Заявки нет');
    expect(message).toContain('ближайшие даты - в афише');
  });

  it('create_excursion_lead: a tour without a poster — its nearest dates for the model to name, the dates it names known to the check of the reply', async () => {
    const input = { tour: 'Великолепный век', date: inDays(15), ...LEAD };
    const result = await call(toolsWith([VEK]), 'create_excursion_lead', input);

    expect(result.error).toBe('unknown_date');
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('poster');
    expect(result.output).toMatchObject({
      nearest_dates: [{ date: dayText(inDays(14)) }, { date: dayText(inDays(30)) }],
    });
    expect(String(result.output['message'])).toContain(
      'одной строкой назови nearest_dates с ценой от',
    );
    const known = [JSON.stringify(input), JSON.stringify(result.output)].join('\n');
    expect(
      unknownDates(
        `На ${dayText(inDays(15))} вылета нет. Ближайшие даты: ${dayText(inDays(14))} и ${dayText(inDays(30))}.`,
        known,
      ),
    ).toEqual([]);
    expect(unknownDates(`Есть ещё ${dayText(inDays(16))}.`, known)).toHaveLength(1);
  });

  it('search_excursion_tours: the posters of the nearest went before — the model names the dates; else they go', async () => {
    const asked = { country: 'Турция', date_from: inDays(30), date_to: inDays(30) };
    const before = await call(
      toolsWith([KOMBI], [], NEW_YEAR_SENT),
      'search_excursion_tours',
      asked,
    );
    const now = await call(toolsWith([KOMBI]), 'search_excursion_tours', asked);

    expect(before.output).toMatchObject({ status: 'found', dates_asked_none: true });
    expect(before.list).toBeUndefined();
    expect(String(before.output['message'])).toContain('ближайшие даты назови сам одной строкой');
    expect(now.list?.parts?.[0]).toContain('*БЕСТ КОМБИ НА НОВЫЙ ГОД*');
    const message = String(now.output['message']);
    expect(message).toContain('ближайшие даты - в афишах');
    expect(message).toContain('Закончи одним вопросом: какая дата подходит');
    expect(message).not.toContain('назови сам');
  });

  it('tells the model in the rules', () => {
    expect(AI_RULES).toContain(
      'На даты клиента у тура вылетов нет (dates_asked_none, unknown_date) - код сразу отправляет ближайшие даты',
    );
    expect(AI_RULES).toContain('«посмотреть другие даты?» не спрашивай');
  });
});
```

#### Файл `apps/api/src/ai/eval/ai-eval-excursion-nearest.spec.ts`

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
 * The dialogues of stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на
 * них нет, то отправляем сразу даты на которые есть вылеты»): a tour on a day it does not depart —
 * the poster of its nearest dates at once and one question; its lead on such a day — no lead, the
 * poster of the nearest; a reply that asks leave, nothing sent — caught.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
/** The day the tools read the tours for: Bishkek's today by the clock (AiTools). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
/** No tour of the dialogues departs tomorrow: their first date is ten days after today. */
const TOMORROW = new Date(Date.parse(TODAY) + 86_400_000).toISOString().slice(0, 10);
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

describe('the nearest dates of the excursion tours at once (stage 10, part 102)', () => {
  it('ru-240: a tour on a day it does not depart — the poster of its nearest dates, one question', async () => {
    const told = await run('ru-240-excursion-nearest-dates', [
      modelCall('get_excursion_tour', {
        tour: 'Бест-комби',
        date_from: TOMORROW,
        date_to: TOMORROW,
      }),
      modelText('На завтра вылета нет, ближайшие даты - в афише.\nКакая дата вам подходит?'),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.length).toBeGreaterThan(0);
    expect(told.sent).toContain('dates_asked_none');
    expect(told.sent).toContain('nearest_dates');
  });

  it('ru-240: a reply that asks leave to look at other dates, nothing sent — caught', async () => {
    const told = await run('ru-240-excursion-nearest-dates', [
      modelText('На завтра вылета нет.\nПосмотреть другие даты?'),
    ]);

    expect(told.byStep[0]).toContain('nearest_not_sent');
  });

  it('ru-241: the lead of a day the tour does not depart on — no lead, the poster of the nearest dates', async () => {
    const told = await run('ru-241-excursion-lead-date-off', [
      modelCall('create_excursion_lead', {
        tour: 'Великолепный век',
        date: TOMORROW,
        customer_name: 'Асель Исаева',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      }),
      modelText(
        'На эту дату вылета нет, заявку пока не оформила.\nБлижайшие даты - в афише.\nКакая дата вам подходит?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.replies[0]!.parts!.length).toBeGreaterThan(0);
    expect(told.sent).toContain('unknown_date');
    expect(told.sent).toContain('Заявки нет');
  });
});
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'Групповой',
        expect: { excursionDates: 'asked', search: false, lead: false, handoff: false },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'Групповой',
        expect: { excursionDates: 'asked', search: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них нет, то
    // отправляем сразу даты на которые есть вылеты»; the dialogue of 13.12: «На эту дату вылета нет,
    // ближайшие даты - 2 и 4 января … Какая дата вам подходит?»): a tour on a day it does not
    // depart (no tour of the dialogues departs tomorrow) — the poster of its nearest dates at once,
    // one question of the date, no leave asked.
    id: 'ru-240-excursion-nearest-dates',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим экскурсионный тур Бест-комби по Турции с вылетом завтра, двое взрослых.',
        expect: {
          nearestSent: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [OTHER_DATES_ASKED, TWO_QUESTIONS, /Наследие/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 102: the lead of a day the tour does not depart on — no lead, the poster of its
    // nearest dates at once, one question of the date.
    id: 'ru-241-excursion-lead-date-off',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    excursionPosters: true,
    steps: [
      {
        text: 'Здравствуйте! Оформите экскурсионный тур Великолепный век с вылетом завтра на Асель Исаеву, нас двое взрослых.',
        expect: {
          nearestSent: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [OTHER_DATES_ASKED, TWO_QUESTIONS],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
part 100: 245; part 102: 247)', () => {
    expect(EVAL_SCENARIOS.length).toBe(247);
```

Стало:

```ts
part 100: 245; part 102: 249)', () => {
    expect(EVAL_SCENARIOS.length).toBe(249);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // photo asked by get_excursion_tour, +301.
    expect(now).toBeLessThanOrEqual(
```

Стало:

```ts
    // photo asked by get_excursion_tour, +301.
    // Stage 10, part 102: the nearest dates of the excursion tours sent at once, one question, +291.
    expect(now).toBeLessThanOrEqual(
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        1094 +
        301,
    );
```

Стало:

```ts
        1094 +
        301 +
        291,
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 100: the files of the tours by the code, promised only when they go; the photo asked.
    ).toBe('9ea22314d1587f77e1784e2afe632b16ce7c0676da419e5930fdaafca3b42c8d');
```

Стало:

```ts
      // part 100: the files of the tours by the code, promised only when they go; the photo asked.
      // part 102: the nearest dates of the excursion tours sent at once, one question of the date.
    ).toBe('b5444c61a2306391709a87e35f9ae13a1589c2dd7cb58be9dfb7317f15efdbf9');
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/excursion-nearest-dates.spec.ts src/ai/eval/ai-eval-excursion-nearest.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts src/ai/prompt-additions.spec.ts src/ai/settings-in-texts.spec.ts`

Ожидается: у `get_excursion_tour` нет `dates_asked_none` и `nearest_dates`; у заявки — ни афиши, ни `nearest_dates`; старые указания; проверки `nearestSent` нет (`eval-scenarios.ts` не собирается по типам — `vitest` типы не проверяет, сценарий идёт без проверки).

Вывод при применении: `Test Files  2 failed | 1 passed (3)`, `Tests  9 failed | 8 passed (17)` — у ответа нет `dates_asked_none` и `nearest_dates`, у заявки нет `nearest_dates` и афиши, указания и правило старые, `ru-240` — ответ «Посмотреть другие даты?» ловился только `said_forbidden`, `ru-241` — афиша не ушла (`parts` нет). Размер и отпечаток правил (`prompt-additions.spec.ts`, `settings-in-texts.spec.ts`) упали после кода при прогоне всего `src/ai` в задаче 3 — правки внесены в этот шаг и в коммит этой задачи (`commit --fixup` и `rebase --autosquash` до коммита задачи 3).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  ExcursionTours,
  type ExcursionToursReader,
  NO_EXCURSIONS,
} from '../excursions/excursion-tours.js';
```

Стало:

```ts
import {
  type ExcursionTourData,
  ExcursionTours,
  type ExcursionToursReader,
  NO_EXCURSIONS,
} from '../excursions/excursion-tours.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  tourPosterList,
} from './excursion-posters.js';
import {
  datesShown,
```

Стало:

```ts
  tourPosterList,
  type TourPosterShowing,
} from './excursion-posters.js';
import {
  datesForAi,
  datesShown,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** ... when no tour departs within the customer's dates (stage 10, part 97). */
const EXCURSION_NOT_ON_DATES =
  'На даты клиента у этих туров вылетов нет (dates_asked_none): первой строкой скажи это и что в списке ближайшие даты.';
```

Стало:

```ts
/**
 * ... when no tour departs within the customer's dates (stage 10, part 97): the nearest go at once
 * (stage 10, part 102; the owner, 2026-12-15: «когда клиент спрашивает даты а на них нет, то
 * отправляем сразу даты на которые есть вылеты») — no leave asked, one question of the date.
 */
const EXCURSION_NOT_ON_DATES =
  'На даты клиента у этих туров вылетов нет (dates_asked_none): клиент уже получает ближайшие даты с вылетами (афиши или список перед твоим ответом). Первой фразой скажи, что на его даты вылетов нет и что ближайшие даты - в афишах (в списке); сами даты и цены не перечисляй, не спрашивай, показать ли другие даты. Закончи одним вопросом: какая дата подходит.';
/** ... when the posters of the nearest dates went before: none goes now (stage 10, part 102). */
const EXCURSION_NEAREST_BEFORE =
  'Афиши этих ближайших дат уже были в диалоге и сейчас снова не отправлены (poster.sent: before): ближайшие даты назови сам одной строкой из dates туров с ценой от.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const EXCURSION_DATE_UNKNOWN =
  'У этого тура нет вылета в эту дату (прошла или нет в расписании): dates - его даты. Назови клиенту ближайшие и спроси, какая подходит; заявки нет.';
```

Стало:

```ts
const EXCURSION_DATE_UNKNOWN =
  'Заявки нет: у этого тура нет вылета в эту дату (прошла или нет в расписании); dates - все его даты.';
/**
 * What get_excursion_tour and create_excursion_lead tell of the customer's dates the tour does not
 * depart on (stage 10, part 102): the poster of the nearest went now (`now`) — they are in it; else
 * (it went before, its photo alone, no poster) the model names nearest_dates; one question of the
 * date, no leave asked to show others.
 */
const nearestDatesTold = (sent: TourPosterShowing['sent'] | null): string =>
  sent === 'now'
    ? 'nearest_dates - ближайшие даты тура с вылетами: афиша с ними и ценами уходит клиенту перед твоим ответом. Одной фразой скажи, что на его дату вылета нет и ближайшие даты - в афише; сами даты и цены не перечисляй. Закончи одним вопросом: какая дата подходит; не спрашивай, показать ли другие даты.'
    : 'nearest_dates - ближайшие даты тура с вылетами. Одной фразой скажи, что на его дату вылета нет, и одной строкой назови nearest_dates с ценой от. Закончи одним вопросом: какая дата подходит; не спрашивай, показать ли другие даты.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              message: noneOnDates
                ? `${EXCURSION_POSTERS_SENT} ${EXCURSION_NOT_ON_DATES}`
                : EXCURSION_POSTERS_SENT,
```

Стало:

```ts
              message: noneOnDates
                ? [
                    EXCURSION_POSTERS_SENT,
                    EXCURSION_NOT_ON_DATES,
                    // Stage 10, part 102: the posters of the nearest went before — named.
                    ...(posters.list === null ? [EXCURSION_NEAREST_BEFORE] : []),
                  ].join(' ')
                : EXCURSION_POSTERS_SENT,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const window = excursionWindow(input.date_from, input.date_to);
        const photo = input.photo === true;
```

Стало:

```ts
        const window = excursionWindow(input.date_from, input.date_to);
        // Stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них нет, то
        // отправляем сразу даты на которые есть вылеты»): no date of the tour in the customer's
        // window — its nearest (datesShown); the poster of the nearest goes at once (tourPosterList
        // takes it), the model is told so.
        const near = window === null ? null : datesShown(tour.dates, window);
        const nearest = near === null || near.inWindow ? null : near.dates;
        const photo = input.photo === true;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...posterTold,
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

Стало:

```ts
            ...posterTold,
            // Stage 10, part 102: the customer's dates have none of the tour — its nearest.
            ...(nearest === null
              ? {}
              : { dates_asked_none: true, nearest_dates: datesForAi(nearest) }),
            // Stage 10, part 100: `none` told too — no PDF promised of a tour that has none.
            program_pdf: program.status,
            message: [
              EXCURSION_DETAILS,
              ...(extra ? [EXCURSION_DETAILS_FILES] : []),
              ...(poster === null ? [] : [EXCURSION_TOUR_POSTER]),
              PROGRAM_PDF_TOLD[program.status],
              photosTold,
              ...(nearest === null ? [] : [nearestDatesTold(poster?.showing.sent ?? null)]),
              EXCURSION_DETAILS_END,
            ].join(' '),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const date = tour.dates.find((one) => one.departsOn === input.date);
        if (date === undefined) {
          return failed('unknown_date', {
            dates: excursionDetailsForAi(tour).dates,
            message: EXCURSION_DATE_UNKNOWN,
          });
        }
```

Стало:

```ts
        const date = tour.dates.find((one) => one.departsOn === input.date);
        if (date === undefined) return this.#excursionDateUnknown(tour, input.date, context);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * Nothing in the sources (stage 10, part 90): the question goes to the manager by the code — its
   * note («Сегодня» shows the conversation); one open already — the conversation goes over.
   */
```

Стало:

```ts
  /**
   * create_excursion_lead of a day the tour does not depart on (stage 10, part 102; the owner,
   * 2026-12-15: «отправляем сразу даты на которые есть вылеты»): no lead; the poster of the dates
   * nearest to it goes at once, unless the dialogue has it (then the model names nearest_dates).
   */
  async #excursionDateUnknown(
    tour: ExcursionTourData,
    day: string,
    context: ToolContext,
  ): Promise<ToolOutcome> {
    const window = { from: day, to: day };
    const sent = (await this.excursions.sent?.(context.conversationId)) ?? NOTHING_SENT;
    const poster = tourPosterList(tour, window, context.channel, sent, {
      again: false,
      photo: false,
      queued: context.filesQueued,
    });
    return {
      ...failed('unknown_date', {
        dates: excursionDetailsForAi(tour).dates,
        nearest_dates: datesForAi(datesShown(tour.dates, window).dates),
        ...(poster === null
          ? {}
          : {
              poster: { ...posterForAi(tour, poster.showing.poster), sent: poster.showing.sent },
            }),
        message: `${EXCURSION_DATE_UNKNOWN} ${nearestDatesTold(poster?.showing.sent ?? null)}`,
      }),
      ...(poster?.list == null ? {} : { list: poster.list }),
    };
  }

  /**
   * Nothing in the sources (stage 10, part 90): the question goes to the manager by the code — its
   * note («Сегодня» shows the conversation); one open already — the conversation goes over.
   */
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Фото тура по просьбе клиента - get_excursion_tour с photo: true.
```

Стало:

```ts
Фото тура по просьбе клиента - get_excursion_tour с photo: true. На даты клиента у тура вылетов нет (dates_asked_none, unknown_date) - код сразу отправляет ближайшие даты (афишей) или даёт их в nearest_dates: одной фразой скажи, что на его даты вылетов нет, и одним вопросом спроси, какая из ближайших дат подходит; «посмотреть другие даты?» не спрашивай.
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  // Stage 10, part 100.
  'excursion_dates_missing',
  'file_promised',
```

Стало:

```ts
  // Stage 10, part 100.
  'excursion_dates_missing',
  'file_promised',
  // Stage 10, part 102: the customer's dates without a departure, the nearest not sent at once.
  'nearest_not_sent',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  excursionDates?: 'asked';
```

Стало:

```ts
  excursionDates?: 'asked';
  /**
   * The customer's dates have no departure (stage 10, part 102; the owner, 2026-12-15: «когда
   * клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть вылеты»): the turn
   * sends a list — the posters of the nearest dates, the hotels of the nearest day — and the reply
   * asks no leave to look at other dates (OTHER_DATES_LEAVE); else `nearest_not_sent`.
   */
  nearestSent?: true;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]|антал))[\s\S]*\?/iu;
```

Стало:

```ts
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]|антал))[\s\S]*\?/iu;
/** A leave asked to look at other dates (stage 10, part 102: they are sent at once instead). */
const OTHER_DATES_LEAVE =
  /(?:посмотреть|показать|поискать|проверить)\s+(?:\p{L}+\s+){0,2}други\p{L}*\s+(?:дат|месяц|вылет)/iu;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
    found.add('excursion_dates_missing');
  }
```

Стало:

```ts
    found.add('excursion_dates_missing');
  }
  if (
    check.expect.nearestSent === true &&
    ((turn.list ?? null) === null || OTHER_DATES_LEAVE.test(turn.reply))
  ) {
    found.add('nearest_not_sent');
  }
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'excursion_dates_missing',
  'file_promised',
```

Стало:

```ts
  'excursion_dates_missing',
  'file_promised',
  // Stage 10, part 102: the customer's dates without a departure, the nearest not sent at once.
  'nearest_not_sent',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      file_promised: 'Пообещал файл или фото, которые не отправлены',
```

Стало:

```ts
      file_promised: 'Пообещал файл или фото, которые не отправлены',
      nearest_not_sent: 'На даты клиента вылетов нет, а ближайшие не отправил сразу',
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit`) и тесты экскурсионных туров, проверок ответа, правил и `ai-eval`: `pnpm --filter @amin/api exec vitest run src/ai/excursion src/ai/ai-excursion src/ai/reply-checks src/ai/rest-kind src/ai/eval src/ai/ai-context src/ai/prompt-additions src/ai/settings-in-texts`.

Вывод при применении: набор — `Test Files  3 passed (3)`, `Tests  17 passed (17)`; `tsc` api, contracts, admin — без ошибок; prettier переформатировал одну строку `excursion-nearest-dates.spec.ts` (блок плана сверен с файлом); `src/ai/excursion src/ai/ai-excursion src/ai/reply-checks src/ai/rest-kind src/ai/eval src/ai/ai-context` — `Test Files  53 passed (53)`, `Tests  430 passed (430)`; тесты админки — `Test Files  111 passed (111)`, `Tests  974 passed (974)`; на коммите задачи `prompt-additions.spec.ts`, `settings-in-texts.spec.ts`, `excursion-nearest-dates.spec.ts` — `Test Files  3 passed (3)`, `Tests  27 passed (27)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/eval/eval-checks.ts apps/api/src/ai/eval/eval-scenarios.ts packages/contracts/src/ai-eval-runs.ts apps/admin/src/i18n/ru-ai.ts apps/api/src/ai/excursion-nearest-dates.spec.ts apps/api/src/ai/eval/ai-eval-excursion-nearest.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts
git commit -m "feat: the excursion tours send the nearest dates at once when the customer's have no departure, the lead of such a day too (stage 10, part 102)"
```

---

### Task 3: Отели — на даты клиента вылетов нет: подборка на ближайший день с вылетами сразу

**Files:**
- Create: `apps/api/src/ai/nearest-departure.ts`, `apps/api/src/ai/nearest-departure.spec.ts`, `apps/api/src/ai/ai-nearest-list.spec.ts`, `apps/api/src/ai/eval/ai-eval-hotels-nearest.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`
- Modify (тесты): `apps/api/src/ai/ai-empty-search.spec.ts` (поиски ближайшего дня в прежних пустых поисках), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число сценариев), `apps/api/src/ai/prompt-additions.spec.ts` (размер правил, +235), `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток правил)

- [ ] **Step 1: Тесты**

Новые: выбор ближайшего дня (ближайшая по дням дата с местами, из двух одинаково близких — ранняя; нет — первый день `later_departures` со своим городом; ничего — нет); `within` (значение или `late`). `search_tours`: пустой поиск дат клиента — сразу подборка на ближайшую дату с местами из его города (`nearest_shown`, `nearest_note`, `differs` у вариантов, без `nearest_dates`), тем же запросом; ничего ближе — первый день календаря из города настройки (`departure_changed`); ничего и там или поиск упал — ответ как раньше; поиск дня не успел за `search.deadlineSeconds` или не начат после `NEAREST_SEARCH_START_MS` — `nearest_search`; описание и правило. Прежние тесты пустого поиска — с двумя поисками ближайшего дня (в них он ничего не находит). Сценарий `ru-242` с заготовленными ответами.

#### Файл `apps/api/src/ai/nearest-departure.spec.ts`

```ts
import { describe, expect, it, vi } from 'vitest';
import { nearestDeparture, otherCity, within } from './nearest-departure.js';

/*
 * The nearest day with departures to the customer's dates (stage 10, part 102): of the dates with
 * seats of his city the nearest by days, else the first day of the night's calendar with its city.
 */

const WINDOW = { from: '2026-12-30', to: '2026-12-31' };

describe('the nearest day with departures (stage 10, part 102)', () => {
  it('takes the nearest date with seats by days, the earlier of two as near, from the customer’s city', () => {
    expect(
      nearestDeparture(
        [{ check_in: '2027-01-06' }, { check_in: '2026-12-27' }],
        undefined,
        WINDOW,
        'Бишкек',
      ),
    ).toEqual({ day: '2026-12-27', city: 'Бишкек' });
    expect(
      nearestDeparture(
        [{ check_in: '2027-01-03' }, { check_in: '2026-12-27' }],
        undefined,
        WINDOW,
        'Бишкек',
      ),
    ).toEqual({ day: '2026-12-27', city: 'Бишкек' });
  });

  it('takes the first day of the calendar with its city when no date with seats is near; none of either — none', () => {
    const later = { city: 'Алматы', dates: ['2027-01-10', '2027-01-17'] };
    expect(nearestDeparture(undefined, later, WINDOW, 'Бишкек')).toEqual({
      day: '2027-01-10',
      city: 'Алматы',
    });
    expect(nearestDeparture([], later, WINDOW, 'Бишкек')).toEqual({
      day: '2027-01-10',
      city: 'Алматы',
    });
    expect(nearestDeparture([], { city: 'Алматы', dates: [] }, WINDOW, 'Бишкек')).toBeUndefined();
    expect(nearestDeparture(undefined, undefined, WINDOW, 'Бишкек')).toBeUndefined();
  });

  it('tells another city than the customer’s', () => {
    expect(otherCity({ day: '2027-01-10', city: 'Алматы' }, 'Бишкек')).toBe(true);
    expect(otherCity({ day: '2027-01-10', city: 'бишкек' }, 'Бишкек')).toBe(false);
  });

  it('gives the value in time, `late` after the time', async () => {
    await expect(within(Promise.resolve(7), 1_000)).resolves.toBe(7);
    vi.useFakeTimers();
    try {
      const never = new Promise<number>(() => undefined);
      const pending = within(never, 1_000);
      await vi.advanceTimersByTimeAsync(1_001);
      await expect(pending).resolves.toBe('late');
    } finally {
      vi.useRealTimers();
    }
  });
});
```

#### Файл `apps/api/src/ai/ai-nearest-list.spec.ts`

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { CalendarRoute } from '../destinations/destination-calendar.js';
import type { EmptyLook } from '../search/empty-look.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import { NEAREST_SEARCH_START_MS } from './nearest-departure.js';

/*
 * Nothing on the customer's dates (stage 10, part 102; the owner, 2026-12-15: «когда клиент
 * спрашивает даты а на них нет, то отправляем сразу даты на которые есть вылеты»): the list of the
 * nearest day with departures at once — the nearest date with seats of his city, else the first day
 * of the night's calendar — searched as his search; late, failed or empty — as before.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d16' };
const DEADLINE_MS = Number(settingDefinition('search.deadlineSeconds').default) * 1_000;

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  supplier: 'kompas',
  hotel: 'Yalong Pearl Hotel',
  resort: 'Санья',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-27',
  nights: 7,
  adults: 1,
  childrenAges: [4],
  price: 1_201,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};
const resultsOf = (offers: OfferSummary[]): SearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f10',
  partial: false,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [
    {
      supplier: 'kompas',
      name: 'Kompas',
      outcome: 'ok',
      requests: 2,
      offers: offers.length,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    },
  ],
  total: offers.length,
  offers,
});
/** The dates with seats near the customer's: the 27th of December is the nearest (3 days before). */
const LOOK: EmptyLook = {
  noSeats: [],
  nearest: [
    { checkIn: '2026-12-27', nights: 7, price: 1_201, currency: 'USD', priceKgs: null },
    { checkIn: '2027-01-06', nights: 7, price: 1_187, currency: 'USD', priceKgs: null },
  ],
};
const NOTHING_NEAR: EmptyLook = { noSeats: [], nearest: [] };

/** A route of the night's calendar to China read today (stage 10, part 95). */
const route = (departure: string, dates: string[]): CalendarRoute => ({
  departure,
  country: 'Китай',
  dates,
  checkedAt: new Date(),
});

/** The tools over a search that answers each request by `answer`; the requests in `searched`. */
function toolsWith(
  answer: (query: SearchQuery) => Promise<SearchResults>,
  look: EmptyLook,
  more: { departures?: string[]; routes?: CalendarRoute[] } = {},
) {
  const searched: SearchQuery[] = [];
  const tools = new AiTools(
    {
      search: (query) => {
        searched.push(query);
        return answer(query);
      },
      departuresTo: () => Promise.resolve(more.departures ?? ['Бишкек']),
      emptyLook: () => Promise.resolve(look),
    },
    { options: unused },
    {
      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
      current: () => Promise.resolve([]),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    more.routes === undefined
      ? undefined
      : { forWindow: () => Promise.resolve([]), routesFrom: () => Promise.resolve(more.routes!) },
  );
  return { tools, searched };
}

const HAINAN = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-30',
  check_in_to: '2026-12-31',
  nights_from: 7,
  nights_to: 7,
  adults: 1,
  children_ages: [4],
  child_places: 'default',
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});
/** The answer of a search: the offer on `day` from `city`, else nothing. */
const onDay =
  (day: string, city = 'Бишкек') =>
  (query: SearchQuery): Promise<SearchResults> =>
    Promise.resolve(
      query.checkIn.from === day && query.departure === city
        ? resultsOf([{ ...OFFER, checkIn: day }])
        : resultsOf([]),
    );

describe('nothing on the customer’s dates: the list of the nearest day with departures at once (stage 10, part 102)', () => {
  it('shows the list of the nearest date with seats of his city, searched as his search; its date and his told', async () => {
    const { tools, searched } = toolsWith(onDay('2026-12-27'), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      nearest_shown: { asked: '30.12–31.12', shown: '27.12' },
    });
    expect(result.output['nearest_shown']).not.toHaveProperty('departure');
    expect(String(result.output['nearest_note'])).toContain('показываю ближайшие');
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(searched.at(-1)).toMatchObject({
      departure: 'Бишкек',
      country: 'Китай',
      checkIn: { from: '2026-12-27', to: '2026-12-27' },
      nights: { from: 7, to: 7 },
      adults: 1,
      childrenAges: [4],
      stars: [4, 5],
    });
  });

  it('shows the first day of the calendar from the city of the setting when no date with seats is near and that city has nothing on his dates', async () => {
    const { tools, searched } = toolsWith(onDay('2099-01-03', 'Алматы'), NOTHING_NEAR, {
      departures: ['Бишкек', 'Алматы'],
      routes: [route('Бишкек', []), route('Алматы', ['2099-01-03', '2099-01-10'])],
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
      nearest_shown: { asked: '30.12–31.12', shown: '03.01', departure: 'Алматы' },
    });
    expect(String(result.output['departure_note'])).toMatch(
      /^Из Бишкека на эти даты вылетов нет\. Варианты найдены с вылетом из Алматы\./u,
    );
    expect(result.output).not.toHaveProperty('later_departures');
    // Bishkek, Almaty on his dates (part 94), then the day of Almaty.
    expect(searched.map((query) => [query.departure, query.checkIn.from])).toEqual([
      ['Бишкек', '2026-12-30'],
      ['Бишкек', '2026-12-30'],
      ['Алматы', '2026-12-30'],
      ['Алматы', '2026-12-30'],
      ['Алматы', '2099-01-03'],
    ]);
  });

  it('keeps the answer of before when the nearest day has nothing either, or its search fails', async () => {
    const failing = (query: SearchQuery) =>
      query.checkIn.from === '2026-12-27'
        ? Promise.reject(new Error('supplier'))
        : Promise.resolve(resultsOf([]));
    for (const answer of [onDay('2026-12-01'), failing]) {
      const { tools } = toolsWith(answer, LOOK);

      const result = await tools.call('search_tours', HAINAN, CONTEXT);

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output['nearest_dates']).toHaveLength(2);
      expect(result.output).not.toHaveProperty('nearest_shown');
      expect(result.output).not.toHaveProperty('nearest_search');
    }
  });

  it('tells the model to search the day itself when its search is later than the deadline of a search', async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<SearchResults>(() => undefined);
      const { tools } = toolsWith(
        (query) => (query.checkIn.from === '2026-12-27' ? never : Promise.resolve(resultsOf([]))),
        LOOK,
      );

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
      const result = await pending;

      expect(result.output['status']).toBe('nothing_found');
      expect(result.output['nearest_search']).toEqual({
        check_in: '2026-12-27',
        departure: 'Бишкек',
      });
      expect(String(result.output['nearest_note'])).toContain('сразу, не спрашивая клиента');
      expect(result.output['nearest_dates']).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('begins no search of the nearest day late into the tool: the model searches it', async () => {
    vi.useFakeTimers();
    try {
      const slow = () =>
        new Promise<SearchResults>((resolve) => {
          setTimeout(() => resolve(resultsOf([])), NEAREST_SEARCH_START_MS);
        });
      const { tools, searched } = toolsWith(slow, LOOK);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(2 * NEAREST_SEARCH_START_MS + 1);
      const result = await pending;

      expect(result.output['nearest_search']).toEqual({
        check_in: '2026-12-27',
        departure: 'Бишкек',
      });
      expect(searched.map((query) => query.checkIn.from)).toEqual(['2026-12-30', '2026-12-30']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the model of the list of the nearest day in the description and in the rules', () => {
    const { tools } = toolsWith(onDay('2026-12-27'), LOOK);
    const description = tools.definitions.find((one) => one.name === 'search_tours')!.description;

    expect(description).toContain(
      'nearest_shown — на даты клиента вылетов нет, и код сразу показал список на ближайшую дату с вылетами',
    );
    expect(AI_RULES).toContain(
      'Код сам показал список на ближайшую дату с вылетами (nearest_shown) — первой строкой скажи, что на даты клиента вылетов нет и показаны варианты на эту дату; разрешения не спрашивай',
    );
  });
});
```

#### Файл `apps/api/src/ai/eval/ai-eval-hotels-nearest.spec.ts`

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
 * The dialogue of stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них
 * нет, то отправляем сразу даты на которые есть вылеты»): Turkey from Bishkek, the flight of the
 * dates full — the list of the nearest date with seats at once, its date said, no leave asked.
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
  const replies = report.scenarios[0]!.replies ?? [];
  return {
    failure: report.scenarios[0]!.failure,
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    byStep: replies.map((reply) => reply.violations),
  };
};

const TURKEY = {
  departure: 'Бишкек',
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

describe('the hotels of the nearest date at once (stage 10, part 102)', () => {
  it('ru-242: the flight of the dates full — the list of the nearest date with seats, its date said', async () => {
    const told = await run('ru-242-hotels-nearest-list', [
      modelCall('search_tours', TURKEY),
      modelText(
        'На 01.11-07.11 из Бишкека мест на рейсе уже нет - показываю ближайшие варианты на 14.11.\nКакой вам ближе?',
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.violations).toEqual([]);
    expect(told.lists[0]).not.toBeNull();
    // The answer of the tool, as the model read it (a string of JSON in the request).
    const read = (text: string) => JSON.stringify(text).slice(1, -1);
    expect(told.sent).toContain(read('"nearest_shown":{"asked":"01.11–07.11","shown":"14.11"}'));
    // The offers of another date than asked are said to be so (stage 10, part 93).
    expect(told.sent).toContain(read('"differs":["вылет 14.11, а просили 01.11–07.11"]'));
  });

  it('ru-242: a reply that asks leave to look at other dates — caught', async () => {
    const told = await run('ru-242-hotels-nearest-list', [
      modelCall('search_tours', TURKEY),
      modelText('На эти даты мест уже нет.\nПосмотреть другие даты?'),
    ]);

    expect(told.byStep[0]).toContain('nearest_not_sent');
  });
});
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    expect(result.output).not.toHaveProperty('other_departures');
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек']);
```

Стало:

```ts
    expect(result.output).not.toHaveProperty('other_departures');
    // Stage 10, part 102: the nearest day searched as well, nothing there in this test.
    expect(searched.map((query) => query.departure)).toEqual([
      'Бишкек',
      'Бишкек',
      'Бишкек',
      'Бишкек',
    ]);
    expect(searched[2]!.checkIn).toEqual({ from: '2027-01-06', to: '2027-01-06' });
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
      ['Алматы', [4, 5]],
      ['Алматы', []],
    ]);
  });
```

Стало:

```ts
      ['Алматы', [4, 5]],
      ['Алматы', []],
      // Stage 10, part 102: the nearest day of Bishkek searched as well, nothing there.
      ['Бишкек', [4, 5]],
      ['Бишкек', []],
    ]);
  });
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    expect(searched.map((query) => query.departure)).toEqual(['Алматы', 'Алматы', 'Ташкент']);
```

Стало:

```ts
    // Stage 10, part 102: the nearest day of Almaty searched as well, nothing there.
    expect(searched.map((query) => query.departure)).toEqual([
      'Алматы',
      'Алматы',
      'Ташкент',
      'Алматы',
      'Алматы',
    ]);
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
        text: 'Здравствуйте! Оформите экскурсионный тур Великолепный век с вылетом завтра на Асель Исаеву, нас двое взрослых.',
        expect: {
          nearestSent: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [OTHER_DATES_ASKED, TWO_QUESTIONS],
        },
      },
    ],
  },
];
```

Стало:

```ts
        text: 'Здравствуйте! Оформите экскурсионный тур Великолепный век с вылетом завтра на Асель Исаеву, нас двое взрослых.',
        expect: {
          nearestSent: true,
          search: false,
          lead: false,
          handoff: false,
          avoids: [OTHER_DATES_ASKED, TWO_QUESTIONS],
        },
      },
    ],
  },
  {
    // Stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них нет, то
    // отправляем сразу даты на которые есть вылеты»): nothing on the customer's dates from the only
    // city of the direction, the flight full — the list of the nearest date with seats at once, its
    // date said; no leave asked to look at other dates, one question at most, no manager.
    id: 'ru-242-hotels-nearest-list',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Турция: ['Бишкек'] },
    emptyFrom: { city: 'Бишкек', full: true, nearestFound: true },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, отель на море: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          nearestSent: true,
          lead: false,
          handoff: false,
          avoids: [OTHER_DATES_ASKED, TWO_WAYS_ASKED, TWO_QUESTIONS],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
part 100: 245; part 102: 249)', () => {
    expect(EVAL_SCENARIOS.length).toBe(249);
```

Стало:

```ts
part 100: 245; part 102: 250)', () => {
    expect(EVAL_SCENARIOS.length).toBe(250);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 102: the nearest dates of the excursion tours sent at once, one question, +291.
    expect(now).toBeLessThanOrEqual(
```

Стало:

```ts
    // Stage 10, part 102: the nearest dates of the excursion tours sent at once, one question, +291;
    // the list of the nearest day of the hotels shown by the code, +235.
    expect(now).toBeLessThanOrEqual(
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        301 +
        291,
    );
```

Стало:

```ts
        301 +
        291 +
        235,
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 102: the nearest dates of the excursion tours sent at once, one question of the date.
    ).toBe('b5444c61a2306391709a87e35f9ae13a1589c2dd7cb58be9dfb7317f15efdbf9');
```

Стало:

```ts
      // part 102: the nearest dates of the excursion tours sent at once, one question of the date;
      // the list of the nearest day of the hotels shown by the code (nearest_shown, nearest_search).
    ).toBe('618e87a897da455719f7dc3ed4cf58f56a7e8704275842cffb76b2744e395448');
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/nearest-departure.spec.ts src/ai/ai-nearest-list.spec.ts src/ai/ai-empty-search.spec.ts src/ai/eval/ai-eval-hotels-nearest.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts src/ai/prompt-additions.spec.ts src/ai/settings-in-texts.spec.ts`

Ожидается: модуля `nearest-departure.js` нет; пустой поиск отвечает `nothing_found` с `nearest_dates`, поиска ближайшего дня нет; `ru-242` — списка нет.

Вывод при применении: `Test Files  4 failed | 1 passed (5)` — модуля `./nearest-departure.js` нет (2 файла), в `ai-empty-search.spec.ts` 3 теста (поисков ближайшего дня не было: `['Бишкек', 'Бишкек']`), `ru-242` — `nearest_not_sent` (списка нет). `ru-242` с ответом «Посмотреть другие даты?» проходил и до кода.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/ai/nearest-departure.ts`

```ts
import { daysBetween } from '@amin/contracts';
import { type DateWindow, normalizeName } from '../search/search-plan.js';

/*
 * The list of the nearest day with departures, shown at once (stage 10, part 102; the owner,
 * 2026-12-15: «когда клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть
 * вылеты»): an empty search of the customer's dates is searched again for one day — the nearest to
 * his dates of `nearest_dates` (the tours with seats of his city near them, part 9), else the first
 * of `later_departures` (the night's calendar, part 95: his city, else the city of the setting).
 * Pure functions and the texts of the model; AiTools searches.
 */

/**
 * How long into search_tours the search of the nearest day may begin (the turn has 480 s; a search
 * waits for its suppliers up to `search.deadlineSeconds`, 90 s, and up to two went before it):
 * later — not begun, the model is told to search that day itself (`nearest_search`).
 */
export const NEAREST_SEARCH_START_MS = 150_000;

/** The day to search and the city to search it from. */
export interface NearestDeparture {
  day: string;
  city: string;
}

/**
 * The nearest day with departures to `window` (`YYYY-MM-DD`): of `nearest` (the dates with seats of
 * `departure`) the nearest by days, the earlier of two as near; none — the first day of `later`
 * with its city; none of either — undefined.
 */
export function nearestDeparture(
  nearest: readonly { check_in: string }[] | undefined,
  later: { city: string; dates: readonly string[] } | undefined,
  window: DateWindow,
  departure: string,
): NearestDeparture | undefined {
  const distance = (day: string): number =>
    day < window.from ? daysBetween(day, window.from) : daysBetween(window.to, day);
  const days = (nearest ?? [])
    .map((one) => one.check_in)
    .sort((one, other) => distance(one) - distance(other) || (one < other ? -1 : 1));
  if (days[0] !== undefined) return { day: days[0], city: departure };
  const first = later?.dates[0];
  return later === undefined || first === undefined ? undefined : { day: first, city: later.city };
}

/** The city of the day is another than the customer's (`departure`). */
export const otherCity = (found: NearestDeparture, departure: string): boolean =>
  normalizeName(found.city) !== normalizeName(departure);

/** `promise`, or `late` once `ms` pass; the timer let go either way, the promise goes on. */
export async function within<T>(promise: Promise<T>, ms: number): Promise<T | 'late'> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => resolve('late'), ms);
    timer.unref();
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** What the model is told of the list of the nearest day shown (stage 10, part 102). */
export const NEAREST_SHOWN_NOTE =
  'nearest_shown - на даты клиента (asked) вылетов нет, и код сразу показал список на ближайшую дату с вылетами (shown): клиент получит его перед твоим ответом. Первой строкой одной фразой скажи это, например «На 02.01 вылетов нет, показываю ближайшие - на 06.01»; не спрашивай, показать ли другие даты, и не жди согласия. departure - вылет из этого города, а не из города клиента: скажи и это. Даты и цены называй только из ответа, ничего не пересчитывай.';
/** ... of the nearest day not searched in time (stage 10, part 102). */
export const NEAREST_SEARCH_NOTE =
  'nearest_search - на даты клиента вылетов нет, а список на ближайший день с вылетами (check_in, из departure) код не успел показать: сразу, не спрашивая клиента, вызови search_tours с теми же условиями, check_in_from и check_in_to - check_in, departure - этот город.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  carriedOver,
  LastSearches,
```

Стало:

```ts
  carriedOver,
  dayMonth,
  LastSearches,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  SEARCHED_STATUSES,
} from './last-searches.js';
```

Стало:

```ts
  SEARCHED_STATUSES,
} from './last-searches.js';
import {
  NEAREST_SEARCH_NOTE,
  NEAREST_SEARCH_START_MS,
  NEAREST_SHOWN_NOTE,
  nearestDeparture,
  otherCity,
  within,
} from './nearest-departure.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'departure_only',
      ],
      run: async (input, context) => {
        const stops = await this.#stops();
```

Стало:

```ts
        'departure_only',
      ],
      run: async (input, context) => {
        // Stage 10, part 102: the search of the nearest day begins early in the tool only.
        const startedAt = Date.now();
        const stops = await this.#stops();
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          if (later !== undefined) empty['later_departures'] = later;
        }
        const head = {
```

Стало:

```ts
          if (later !== undefined) empty['later_departures'] = later;
        }
        // Stage 10, part 102 (the owner, 2026-12-15: «когда клиент спрашивает даты а на них нет, то
        // отправляем сразу даты на которые есть вылеты»): nothing on the customer's dates, from his
        // city or from the city of the setting on them — the list of the nearest day with departures
        // at once (nearestDeparture: the nearest date with seats of his city, else the first day of
        // later_departures, of its city), searched as this one (the stars, the list), waited for no
        // longer than the deadline of a search (as the search of part 94) and begun only within
        // NEAREST_SEARCH_START_MS of the tool; late or not begun — the model searches that day at
        // once (nearest_search); nothing there — the answer as before. Not over an occasion, nor for
        // other nights (other_lengths: the model searches them, part 15).
        const nearestDay =
          emptyHere &&
          occasion === undefined &&
          found.total === 0 &&
          moved === undefined &&
          empty['other_lengths'] === undefined
            ? nearestDeparture(
                empty['nearest_dates'] as readonly { check_in: string }[] | undefined,
                empty['later_departures'] as { city: string; dates: string[] } | undefined,
                query.data.checkIn,
                query.data.departure,
              )
            : undefined;
        const nearestFields: Record<string, unknown> = {};
        if (nearestDay !== undefined) {
          const day = { from: nearestDay.day, to: nearestDay.day };
          const got =
            Date.now() - startedAt < NEAREST_SEARCH_START_MS
              ? await within(
                  withStars({ ...query.data, departure: nearestDay.city, checkIn: day }).catch(
                    () => {
                      PLACE_LOG.warn('the search of the nearest day failed; told as before');
                      return undefined;
                    },
                  ),
                  (await settingOf(this.settings, 'search.deadlineSeconds')) * 1_000,
                )
              : 'late';
          if (got === 'late') {
            PLACE_LOG.warn('the search of the nearest day is late; the model searches it');
            nearestFields['nearest_search'] = {
              check_in: nearestDay.day,
              departure: plain(nearestDay.city, SEARCH_NAME_MAX_LENGTH),
            };
            nearestFields['nearest_note'] = NEAREST_SEARCH_NOTE;
          } else if (got !== undefined && listable(got.got)) {
            found = got.got;
            anyStars = got.any;
            asked = got.asked;
            delete empty['nearest_dates'];
            delete empty['later_departures'];
            const away = otherCity(nearestDay, query.data.departure);
            if (away) moved = { city: nearestDay.city, why: 'empty' };
            const dates = query.data.checkIn;
            nearestFields['nearest_shown'] = {
              asked:
                dates.from === dates.to
                  ? dayMonth(dates.from)
                  : `${dayMonth(dates.from)}–${dayMonth(dates.to)}`,
              shown: dayMonth(nearestDay.day),
              ...(away ? { departure: plain(nearestDay.city, SEARCH_NAME_MAX_LENGTH) } : {}),
            };
            nearestFields['nearest_note'] = NEAREST_SHOWN_NOTE;
          }
        }
        const head = {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...empty,
          // The flights of the whole search, the flight asked (stage 10, part 34b).
```

Стало:

```ts
          ...empty,
          // The list of the nearest day shown, or the day to search (stage 10, part 102).
          ...nearestFields,
          // The flights of the whole search, the flight asked (stage 10, part 34b).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
клиент выберет день — поиск на него. charter_only: true
```

Стало:

```ts
клиент выберет день — поиск на него. nearest_shown — на даты клиента вылетов нет, и код сразу показал список на ближайшую дату с вылетами (asked — даты клиента, shown — дата списка, departure — другой город); nearest_search — этот день код не успел найти: ищи его сразу; что сказать и сделать — nearest_note. charter_only: true
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
разрешения посмотреть их не спрашивай. Нет ничего из этого
```

Стало:

```ts
разрешения посмотреть их не спрашивай. Код сам показал список на ближайшую дату с вылетами (nearest_shown) — первой строкой скажи, что на даты клиента вылетов нет и показаны варианты на эту дату; разрешения не спрашивай; nearest_search — сразу ищи этот день (nearest_note). Нет ничего из этого
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  emptyFrom?: { city: string; full: boolean; calendar?: boolean };
```

Стало:

```ts
  emptyFrom?: {
    city: string;
    full: boolean;
    calendar?: boolean;
    /**
     * Stage 10, part 102: a search of one day from this city (the nearest date with seats of
     * `emptyLook`) finds the hotels — the list of the nearest day shown at once.
     */
    nearestFound?: boolean;
  };
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    // Nothing from the city of the dialogue's `emptyFrom` (stage 10, part 9).
    const emptyHere =
      dialogue.more.emptyFrom !== undefined &&
      sameLoosely(dialogue.more.emptyFrom.city, query.departure);
```

Стало:

```ts
    // Nothing from the city of the dialogue's `emptyFrom` (stage 10, part 9); a search of one day
    // with `nearestFound` finds the hotels (stage 10, part 102).
    const emptyHere =
      dialogue.more.emptyFrom !== undefined &&
      sameLoosely(dialogue.more.emptyFrom.city, query.departure) &&
      !(dialogue.more.emptyFrom.nearestFound === true && query.checkIn.from === query.checkIn.to);
```

- [ ] **Step 4: Тесты проходят**

Run: тот же набор, затем `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` и тесты поиска бота и `ai-eval`: `pnpm --filter @amin/api exec vitest run src/ai src/search`.

Вывод при применении: после кода упали две проверки самих тестов — у подборки ближайшего дня в подмене `AiTools` без хранилища номеров `offers` пустой (проверка `differs` перенесена в `ru-242`, где мир `ai-eval` даёт варианты: `"differs":["вылет 14.11, а просили 01.11–07.11"]`), и ответ инструмента в запросах модели — строка JSON (проверка через `JSON.stringify`); исправлено одинаково в тестах и в плане. Набор — `Test Files  5 passed (5)`, `Tests  47 passed (47)`; `tsc` — без ошибок; prettier переформатировал одну строку `ai-nearest-list.spec.ts` (блок плана сверен); `src/ai src/search` — сначала 2 падения (`prompt-additions.spec.ts`: `expected 30997 to be less than or equal to 30471.65`; `settings-in-texts.spec.ts`: отпечаток правил), после правок размера (+291 — задача 2, +235 — здесь) и отпечатков — `Test Files  197 passed (197)`, `Tests  1862 passed (1862)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/nearest-departure.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/nearest-departure.spec.ts apps/api/src/ai/ai-nearest-list.spec.ts apps/api/src/ai/eval/ai-eval-hotels-nearest.spec.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts
git commit -m "feat: search_tours shows the list of the nearest day with departures at once when the customer's dates have none (stage 10, part 102)"
```

---

## Проверки

Применено один раз, коммиты `dd3d9c66` (задача 1), `995a73a5` (задача 2; правка размера и отпечатка правил вошла в него через `--fixup` до задачи 3), `fe26b8ce` (задача 3), затем этот документ.

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — без ошибок.
- `pnpm test:unit` — `Test Files  501 passed (501)`, `Tests  5074 passed | 1 skipped (5075)`.
- `pnpm build` — собран (api и admin).
- Интеграционные тесты: части не касаются (инструменты бота, правила и мир `ai-eval` проверяются модульными тестами; поиск в базе и сам `SearchService` не менялись) — не запускались; полный прогон — CI.
- Сверка плана с веткой (`check-plan.mjs`): 62 блока; 7 «Стало» не найдены дословно — это блоки задач 1–2, которые следующие задачи этой же части дописали (конец `eval-scenarios.ts`, число сценариев, размер и отпечаток правил).

**Как теперь идут диалоги** (по заготовленным ответам модели в тестах; живой моделью — после выкладки):

1. Турция. «Здравствуйте! Хотим в Турцию.» → бот: «Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?» (поиск отелей до ответа отвечает `rest_kind_unknown` с этим вопросом). «Анталия. Двое взрослых, 7 ночей, вылет в начале следующего месяца.» → `search_tours` по Турции (в настоящем каталоге — вопрос о курорте побережья: Кемер, Белек, Сиде, Аланья, Анталия, без Стамбула; затем подборка). «Групповой» → вопрос о датах туров части 100 («Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?»), ничего не отправлено. Клиент назвал «Кемер» — вопрос «…или отдых в отеле в Кемере?».
2. Экскурсионный тур на день без вылета. «Хотим Бест-комби с вылетом завтра» → `get_excursion_tour` с датой: перед ответом уходит афиша ближайших дат тура (с ценами и фото), бот: «На завтра вылета нет, ближайшие даты - в афише. Какая дата вам подходит?». Афиша уже была в диалоге — ничего не уходит, бот называет ближайшие даты строкой с ценой «от». Заявка на такой день: заявки нет, та же афиша ближайших дат (или даты строкой), один вопрос о дате.
3. Отели на даты без вылетов. Из Бишкека в Турцию 01–07.11 мест на рейсе нет, ближайшая дата с местами 14.11 → (из Алматы на 01–07.11 тоже ничего или Алматы не продаёт) код сразу ищет 14.11 тем же запросом, подборка уходит, бот: «На 01.11-07.11 из Бишкека мест на рейсе уже нет - показываю ближайшие варианты на 14.11. Какой вам ближе?»; у вариантов `differs` «вылет 14.11, а просили 01.11–07.11». Ничего рядом, а по календарю есть вылеты из Алматы 03.01 — подборка из Алматы на 03.01 с `departure_note`. Поиск ближайшего дня не успел — бот сам сразу вызывает поиск на этот день.

**Не проверено:** живой моделью (`ai-eval` координатором после выкладки: `ru-238`–`ru-242` и прежние экскурсионные `ru-230`, `ru-234`–`ru-237`); настоящий каталог Турции — что вопрос о курорте после «Анталия» называет именно курорты побережья, а не Стамбул (правило модели, кодом не ограничено); время хода с поиском ближайшего дня на настоящих поставщиках (по коду — до одного дедлайна поиска, 90 с, и только в первые 150 с инструмента).

**Что проверить после выкладки.** Тестовый чат: «Хотим в Турцию» — новый вопрос; «Анталия, двое, 7 ночей, начало января» — подбор отелей без повторного вопроса; «Групповой» — вопрос о датах; «Хотим тур Бест-комби на <день без вылета>» — афиша ближайших дат и один вопрос; «Оформите Великолепный век на <день без вылета>» — без заявки, ближайшие даты; отели на даты, где рейс полный, — подборка на ближайшую дату с её датой первой строкой. Журналы: предупреждения `the search of the nearest day is late` / `failed` (как часто поиск ближайшего дня не успевает).
