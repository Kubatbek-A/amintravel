# Этап 10, часть 97 — экскурсионные туры: раздел админки, бот их предлагает и оформляет заявку

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **меняет заявки и добавляет миграцию** — шаг 1 → шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-12: «Куда лучше добавить все эти туры чтобы бот их тоже продавал? И заранее спрашивал какой они тур хотят если клиент сказал про турцию?»; после обсуждения вариантов «в промпт» и «в базу знаний» — «давай сделаем отдельный раздел». Из переписки владельца с менеджером: боту писать цены «от и до» и от чего они зависят, «точную сумму скажет менеджер»; «Нужно спросить их интересует экскурсионные групповые туры или индивидуальный собрать»; «если в турах несколько городов, то там обязательно есть доплата 250-300 долл на 1 взр по прилету. Это за входные билеты и ужины. Только у Бест-комби … нет доплат»; «Наследие Турции это название принимающей компании, а снизу Великолепный век или Бест комби это название тура». Уточнения владельца по ходу части (дословно): «1. Про доплаты надо обяз писать. 2. Задавать все кто хочет в турцию. 3. Партнеров не называть а только название туров.»

**Откуда код.** Текст написан сразу с полным кодом по `main` `cd347c4b` (последняя часть в `main` — 96); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `cd347c4b`), задача за задачей, коммит на задачу.

## Что выяснено (код `main` `cd347c4b`)

- **Страна.** Поиск и бот называют страну по-русски, как каталоги поставщиков («Турция»): `search_tours.country`, «Сведения хода» (строка календаря `awayLine`), отели турфирмы (`priority_hotels.country` — текст, сравнение `looseName`/`countryNames`). Отдельного справочника стран у проекта нет — экскурсионный тур хранит страну так же, текстом, бот сравнивает её без регистра (`normalizeName`).
- **Валюты.** Цены туров — `numeric(12,2)` и код валюты текстом; список валют форм — `BUDGET_CURRENCIES` (`KGS`, `USD`, `EUR`); суммы модели пишет `formatMoney` («599 USD»).
- **Разделы админки.** Меню — `layout/nav.ts`; раздел группы «AI-ассистент» с `forManagers: true` открыт и менеджерам (`MANAGER_OPEN_PATHS`, `RequireRole open`), так сделаны «Отели турфирмы»; страницы грузятся `lazySection`, тексты — своё пространство i18n, подключаемое при первом показе (`usePriorityHotelsTranslation`). API раздела без `@Roles('admin')` — любой вошедший менеджер. «Журнал действий» соседних разделов — строки журнала сервера (`logger.info({ actorId, hotelId }, 'agency hotel edited')`), отдельной таблицы аудита нет.
- **Удаление.** Отели турфирмы удаляются строкой (`DELETE`), выключение — правкой `active: false`.
- **Заявки.** `leads` с `offer_id` — заявки AI (`create_lead`, повторная проверка цены у поставщика); без `offer_id` разрешены только заявки менеджера (`leads_manual_check`), у них свои поля `hotel_name`, `resort_name`, `check_in`, `nights`, `adults`, `children_ages`, `tour`, `note`. Очередь «Заявки», карточка заявки, сделка (`deal.sweep`, `LEAD_HOTEL`/`LEAD_RESORT`/`LEAD_CHECK_IN`) читают эти поля так же, как у заявок менеджера. Подпись источника в карточке — `leads.sources.<source>`.
- **Инструменты и кэш промпта.** Список инструментов и их описания не меняются между запросами; новые инструменты добавляются в конец (`AiTools` конструктор: «last, the cache of the prompt resets once»); у `create_lead` обязательный номер варианта из показанных подборок, поставщик перепроверяет цену — для тура без поставщика не годится. Поле, добавленное в инструмент позже, требует `lateFields`.
- **Списки.** Текст списка, который получает клиент, пишет код (`offer-list.ts`, `ReplyList`), модель получает `customer_gets_list` и не перечисляет варианты сама; Instagram получает список частями (`parts`, не больше `INSTAGRAM_LIST_MAX_PARTS` = 3, каждая до `INSTAGRAM_LIST_PART_MAX_BYTES`).
- **Проверки ответа** (`reply-checks.ts`, часть 93): дата ответа известна, если она есть в истории, в «Сведениях хода», во входах и ответах инструментов этого хода и в тексте списка (`known` в `AiTurn`); согласие клиента («беру», «давайте этот») без `CONSENT_TOOLS` и без вопроса имени — переписать, затем передача менеджеру; проверка согласия идёт только у диалога, которому показывали подборку (`offersShown`).
- **Правила модели.** Неизменяемые — `AI_RULES` (`aiRules`, `ai-context.ts`, сильнее текстов промптов); то, что зависит от данных, — строки «Сведений хода» (`stoppedLine`, `awayLine`). Правило, заданное кодом, миграция промптов не трогает и администратор не переписывает — поэтому правила части только в коде, миграции промптов нет. Противоречия: «Цену называй только из ответа search_tours, get_hotel_variants или get_offer_details», «Туры ищи только инструментом search_tours», «Справочный вопрос … туре … сначала find_facts», «Заявку оформляй только инструментом create_lead» — дополнены экскурсионными инструментами.
- **ai-eval в CI** — сценарии гоняются в `*.spec.ts` через `ScriptedModelClient` (ответы модели заданы в тесте) над теми же `AiTurn`/`AiTools`; мир (`EvalWorld`) даёт данные инструментам и «Сведения хода».
- **Миграции.** Последняя — 0126 (`idx 116`); счётчики миграций — в `migrate.int-spec.ts`, `deals-transfer.int-spec.ts`, `hotel-tables.int-spec.ts`, `booking-photos-migration.int-spec.ts`, `two-whatsapp-numbers.int-spec.ts` (числа поправлены по выводу прогона, задача 7).

## Решения автора (владелец их прочитает)

1. **Таблицы.** `excursion_tours` (название, страна, маршрут, город вылета, ночей, «что включено», обязательная доплата по прилёте, доплата за одноместное, программа до 60 000 знаков, принимающая компания, примечание для менеджера, включён) и `excursion_tour_dates` (тур, дата вылета, цена на человека при двухместном, валюта; ключ — тур и дата, удаляются вместе с туром). Название тура уникально в стране (без регистра). Удаление — строкой, как у отелей турфирмы; выключить тур — «Включён» снять.
2. **Принимающая компания — отдельное поле** «Принимающая компания (клиенту не называется)» (решение владельца: «Партнеров не называть а только название туров»). Код вырезает её название из всего, что получает модель (программа, «что включено», доплаты), — модель его не знает и назвать не может; в заявке и в карточке менеджера оно есть.
3. **Кто правит раздел:** менеджеры и администраторы (раздел ведут менеджеры). Пункт меню «Экскурсионные туры» — в группе «AI-ассистент» (`/ai/excursions`), открыт менеджерам, как «Отели турфирмы» (у менеджера — в конце «Работы»). Изменения пишутся в журнал сервера (кто, какой тур, сколько дат), как у отелей турфирмы.
4. **Вставка расписания.** Строки `02.01.2027 - 599` по одной на строку или через `;`; допускаются `/` вместо точки, `$`/`USD`/`€`/`EUR`/`сом`/`KGS` после цены, год из двух цифр (`27` — 2027). Год не указан — ошибка строки («нет года»), код не угадывает. Ещё ошибки: «не дата», «нет такого дня», «цена», «дата повторяется». Предпросмотр — таблица разобранных дат и список ошибок; сохранить — «Заменить все даты» или «Добавить к датам» (та же дата — новая цена); с ошибками кнопка недоступна. Валюта строки без знака — выбранная в окне (по умолчанию USD).
5. **Шаблон списка клиенту** (собирает код, модель не перечисляет):
   ```
   🗺️ Экскурсионные туры: Турция
   💰 Цены от, на человека при двухместном размещении. Точную сумму и наличие мест подтвердит менеджер

   🚌 Великолепный век
   📍 Стамбул - Троя - Айдын - Памуккале - Анталия
   ✈️ Вылет из Бишкека, 7 ночей
   📅 26.12.2026 - от 499 USD
   📅 02.01.2027 - от 599 USD
   ✅ Включено: авиаперелёты (обратно с пересадкой), проживание в отелях 4*/5*, …
   ❗ Обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты)
   🛏️ Доплата за одноместное размещение: 250 $
   ```
   Строка доплаты по прилёте — всегда, когда она у тура задана (решение владельца: «Про доплаты надо обяз писать»); не задана — строки нет. Дат у тура в списке — до 6: в окне клиента, если он назвал даты; если в окне нет — ближайшие к нему; дат не назвал — ближайшие. Туров в списке — все туры страны (Instagram — сколько войдёт в 3 сообщения). Длинное тире в текстах менеджера заменяется коротким дефисом (правило владельца части 25).
6. **Вопрос о виде отдыха** (решение владельца: «Задавать все кто хочет в турцию»): каждому, кто хочет в страну с включёнными экскурсионными турами с датами в будущем, — первым делом, одним вопросом: «Вам интереснее отдых в отеле на море или экскурсионный тур по городам?» — независимо от названных дат, города и состава. Не спрашивается, если клиент сам назвал вид отдыха (отель, море, пляж, «всё включено», конкретный отель; «экскурсионный», «по городам», название тура) или вопрос в диалоге уже был. Обеспечено кодом: строка «Сведений хода» называет страны и туры и велит спросить; `search_tours` по такой стране до ответа на вопрос возвращает `rest_kind_unknown` (поиска нет) — модель задаёт вопрос, а не подбирает отели. Страны без экскурсионных туров — без вопроса, всё как раньше.
7. **Три инструмента в конце списка** (кэш промпта сбрасывается один раз; `create_lead` не меняется — меньше риска для существующих заявок): `search_excursion_tours` (страна, окно дат клиента или null; список уходит клиенту, модель получает туры с датами и ценами), `get_excursion_tour` (программа и подробности тура по названию), `create_excursion_lead` (тур, дата, имя, телефон, взрослые, возраст детей).
8. **Заявка** — строка `leads` с `source = 'excursion'` (новое значение; заявки AI и менеджера не меняются), без `offer_id`: «отель» — «Экскурсионный тур «Великолепный век»», «курорт» — маршрут, дата, ночи, туристы, «тур» — «Цена от 599 USD на человека при двухместном размещении; обязательная доплата по прилёте: …», заметка — город вылета, страна, доплаты, принимающая компания, примечание для менеджера. Менеджер видит её в очереди «Заявки», в сделке и в карточке клиента рядом с обычными; источник в карточке — «Экскурсионный тур (оформил AI)», цена — «от 599 USD на человека». Цена у поставщика не перепроверяется (`recheck_status = 'unconfirmed'`), сумма сделки из неё не берётся (`LEAD_PRICE` без изменений: цена «от» на человека — не сумма). Одна заявка на диалог, тур и дату (`leads_excursion_key`): повтор — `exists`. Телефон — по правилам каналов (`create_lead`): WhatsApp — номер канала; Instagram — номер спрашивается дважды, затем заявка с «Телефон не дал».
9. **Согласие.** `create_excursion_lead` — в `CONSENT_TOOLS` и `NOT_REPEATED`; диалог, где клиент получил список экскурсионных туров, считается «с показанной подборкой» (`offersShown`) — «беру Великолепный век 2 января» без заявки и без вопроса имени ловится проверкой согласия; текст переписки называет и `create_excursion_lead`.
10. **Даты из ответа инструментов** — в строках `02.01.2027`, проверка дат ответа (`known`) их видит; дата тура, названная в следующем ходе по списку, есть в истории (тексте списка).
11. **Вылет.** Экскурсионный тур летит из своего города (`departure_city`); правило: клиенту из другого города назвать город вылета тура; запасной город частей 94–95 к экскурсионным турам не применяется.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `bash scripts/e2e-smoke.sh`; интеграционные затронутых файлов — на временной базе PostgreSQL 16 со стабом `uuidv7()`.
2. Миграция 0127 — только добавления и замена проверок `leads`; туры в миграцию не вставляются (их вносит менеджер). Живых запросов к поставщикам и к модели нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/97-excursion-tours.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Таблицы туров и их дат, заявка-«экскурсия», API раздела

**Files:**
- Create: `packages/contracts/src/excursions.ts`, `packages/contracts/src/excursions.spec.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/leads.ts`
- Modify: `apps/api/src/db/schema.ts`
- Create: `apps/api/drizzle/0127_excursion_tours.sql`, `apps/api/drizzle/meta/0127_snapshot.json` (журнал `_journal.json` — запись `idx 117`)
- Create: `apps/api/src/excursions/excursion-tours.ts`, `apps/api/src/excursions/excursion-tours-store.ts`, `apps/api/src/excursions/excursion-tours.controller.ts`, `apps/api/src/excursions/excursions-admin.module.ts`
- Modify: `apps/api/src/web.module.ts`
- Test: `apps/api/test/excursion-tours-api.int-spec.ts`

- [ ] **Step 1: Контракты**

#### Файл `packages/contracts/src/excursions.ts`

```ts
import * as z from 'zod';
import { BUDGET_CURRENCIES } from './search.js';

/*
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»): group tours by the cities of a country that no supplier sells by an API — the receiving
 * company sends the program and the prices as pictures and PDFs, the managers keep them in the
 * section «Экскурсионные туры», the AI offers them, answers of their program and makes a lead of a
 * tour and a date. A price is of a person in a double room; the AI names it «от», the manager
 * confirms the sum. The limits are the API's table's own (a test checks they agree).
 */

/** The longest texts of a tour, in characters. */
export const EXCURSION_NAME_MAX = 200;
export const EXCURSION_COUNTRY_MAX = 60;
export const EXCURSION_ROUTE_MAX = 100;
export const EXCURSION_CITY_MAX = 60;
export const EXCURSION_INCLUDES_MAX = 4_000;
export const EXCURSION_FEE_MAX = 500;
/** The program of a PDF of the partner: 15–23 thousand characters, with room to spare. */
export const EXCURSION_PROGRAM_MAX = 60_000;
export const EXCURSION_PARTNER_MAX = 200;
export const EXCURSION_NOTE_MAX = 2_000;
/** The most nights of a tour. */
export const EXCURSION_NIGHTS_MAX = 60;
/** The most dates a tour keeps. */
export const EXCURSION_DATES_MAX = 200;
/** The largest price `excursion_tour_dates.price` (numeric 12, 2) takes, rounded down. */
export const EXCURSION_PRICE_MAX = 9_999_999_999;
/** The currencies of a price: those of the budget of a search (USD the default). */
export const EXCURSION_CURRENCIES = BUDGET_CURRENCIES;
export type ExcursionCurrency = (typeof EXCURSION_CURRENCIES)[number];
/** What becomes of the dates a schedule pasted: all replaced by it, or it added (a day — its price). */
export const EXCURSION_DATES_MODES = ['replace', 'add'] as const;
export type ExcursionDatesMode = (typeof EXCURSION_DATES_MODES)[number];

const Iso = z.iso.datetime({ offset: true });
/** A line a manager typed: trimmed, not empty, never NUL. */
const Line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });
/** A text a manager typed, of lines; null or empty — none (the API cleans it). */
const Text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .nullable()
    .default(null);
/** A day of the years 2000 to 2100. */
const Day = z.iso
  .date()
  .refine((day) => Number(day.slice(0, 4)) >= 2000 && Number(day.slice(0, 4)) <= 2100, {
    message: 'The year is out of range',
  });

/** A date of a tour: the day of the departure and the price of a person in a double room. */
export const ExcursionTourDateSchema = z.object({
  departsOn: Day,
  price: z.number().positive().max(EXCURSION_PRICE_MAX).multipleOf(0.01),
  currency: z.enum(EXCURSION_CURRENCIES),
});
export type ExcursionTourDate = z.infer<typeof ExcursionTourDateSchema>;

/**
 * Body of `POST /api/excursion-tours` and `PUT /api/excursion-tours/:id`: the tour as it should be,
 * its dates aside. `partner` — the receiving company, never told the customer; `note` — for the
 * managers only.
 */
export const ExcursionTourInputSchema = z.strictObject({
  name: Line(EXCURSION_NAME_MAX),
  country: Line(EXCURSION_COUNTRY_MAX),
  route: Line(EXCURSION_ROUTE_MAX),
  departureCity: Line(EXCURSION_CITY_MAX),
  nights: z.int().min(1).max(EXCURSION_NIGHTS_MAX),
  includes: Text(EXCURSION_INCLUDES_MAX),
  arrivalFee: Text(EXCURSION_FEE_MAX),
  singleFee: Text(EXCURSION_FEE_MAX),
  program: Text(EXCURSION_PROGRAM_MAX),
  partner: Text(EXCURSION_PARTNER_MAX),
  note: Text(EXCURSION_NOTE_MAX),
  active: z.boolean().default(true),
});
export type ExcursionTourInput = z.infer<typeof ExcursionTourInputSchema>;
export type ExcursionTourInputDraft = z.input<typeof ExcursionTourInputSchema>;

/** A tour with every date of it, by day; `today` — the day in Bishkek (the dates before it passed). */
export const ExcursionTourSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  country: z.string(),
  route: z.string(),
  departureCity: z.string(),
  nights: z.int(),
  includes: z.string().nullable(),
  arrivalFee: z.string().nullable(),
  singleFee: z.string().nullable(),
  program: z.string().nullable(),
  partner: z.string().nullable(),
  note: z.string().nullable(),
  active: z.boolean(),
  dates: z.array(ExcursionTourDateSchema),
  today: z.iso.date(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type ExcursionTour = z.infer<typeof ExcursionTourSchema>;

/**
 * A tour as the list of the section shows it: `next` — its nearest date after today; `from` — the
 * lowest price of its dates after today; `upcoming`, `past` — how many dates are after today and
 * not (null — none after today).
 */
export const ExcursionTourSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  country: z.string(),
  route: z.string(),
  departureCity: z.string(),
  nights: z.int(),
  active: z.boolean(),
  next: ExcursionTourDateSchema.nullable(),
  from: ExcursionTourDateSchema.nullable(),
  upcoming: z.int().min(0),
  past: z.int().min(0),
});
export type ExcursionTourSummary = z.infer<typeof ExcursionTourSummarySchema>;

/** Response of `GET /api/excursion-tours`: every tour by country and name; today in Bishkek. */
export const ExcursionToursResponseSchema = z.object({
  tours: z.array(ExcursionTourSummarySchema),
  today: z.iso.date(),
});
export type ExcursionToursResponse = z.infer<typeof ExcursionToursResponseSchema>;

/**
 * Body of `PUT /api/excursion-tours/:id/dates`: the dates of a schedule pasted, each day once;
 * `replace` — they are the tour's dates now (none — every date goes); `add` — added, a day the tour
 * has getting the new price.
 */
export const ExcursionDatesInputSchema = z
  .strictObject({
    mode: z.enum(EXCURSION_DATES_MODES),
    dates: z.array(ExcursionTourDateSchema).max(EXCURSION_DATES_MAX),
  })
  .refine(({ dates }) => new Set(dates.map((one) => one.departsOn)).size === dates.length, {
    path: ['dates'],
    message: 'A day twice',
  });
export type ExcursionDatesInput = z.infer<typeof ExcursionDatesInputSchema>;

/** `code` values of ApiError the routes answer with. The admin panel translates by code. */
export const ExcursionTourErrorCode = {
  /** 404: no tour with this id. */
  notFound: 'EXCURSION_TOUR_NOT_FOUND',
  /** 409: the country has a tour of this name already. */
  exists: 'EXCURSION_TOUR_EXISTS',
  /** 400: the tour would keep more than EXCURSION_DATES_MAX dates. */
  tooManyDates: 'EXCURSION_TOUR_TOO_MANY_DATES',
} as const;
```

#### Файл `packages/contracts/src/excursions.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import {
  EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  ExcursionDatesInputSchema,
  ExcursionTourErrorCode,
  ExcursionTourInputSchema,
} from './excursions.js';

/** The excursion tours (stage 10, part 97): what the section sends. */
describe('the contracts of the excursion tours', () => {
  it('names the currencies and the codes of the errors', () => {
    expect(EXCURSION_CURRENCIES).toEqual(['KGS', 'USD', 'EUR']);
    expect(ExcursionTourErrorCode).toEqual({
      notFound: 'EXCURSION_TOUR_NOT_FOUND',
      exists: 'EXCURSION_TOUR_EXISTS',
      tooManyDates: 'EXCURSION_TOUR_TOO_MANY_DATES',
    });
  });

  it('takes a tour with its lines trimmed, the texts none by default, switched on', () => {
    expect(
      ExcursionTourInputSchema.parse({
        name: ' Великолепный век ',
        country: 'Турция',
        route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
        departureCity: 'Бишкек',
        nights: 7,
      }),
    ).toEqual({
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: null,
      singleFee: null,
      program: null,
      partner: null,
      note: null,
      active: true,
    });
  });

  it('refuses a tour without a name, of no nights, or of a program too long', () => {
    const tour = { name: 'Тур', country: 'Турция', route: 'Стамбул', departureCity: 'Бишкек' };
    expect(ExcursionTourInputSchema.safeParse({ ...tour, name: '  ', nights: 7 }).success).toBe(
      false,
    );
    expect(ExcursionTourInputSchema.safeParse({ ...tour, nights: 0 }).success).toBe(false);
    expect(
      ExcursionTourInputSchema.safeParse({ ...tour, nights: 7, program: 'а'.repeat(60_001) })
        .success,
    ).toBe(false);
    expect(
      ExcursionTourInputSchema.safeParse({ ...tour, nights: 7, program: 'а'.repeat(23_000) })
        .success,
    ).toBe(true);
  });

  it('takes the dates of a schedule each day once, a price above nothing', () => {
    const day = { departsOn: '2027-01-02', price: 599, currency: 'USD' };
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [day] }).success).toBe(true);
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'replace', dates: [] }).success).toBe(true);
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [day, day] }).success).toBe(
      false,
    );
    expect(
      ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [{ ...day, price: 0 }] }).success,
    ).toBe(false);
    expect(
      ExcursionDatesInputSchema.safeParse({
        mode: 'add',
        dates: [{ ...day, departsOn: '2027-02-30' }],
      }).success,
    ).toBe(false);
    expect(
      ExcursionDatesInputSchema.safeParse({
        mode: 'replace',
        dates: Array.from({ length: EXCURSION_DATES_MAX + 1 }, (_, at) => ({
          ...day,
          departsOn: new Date(Date.UTC(2027, 0, 1 + at)).toISOString().slice(0, 10),
        })),
      }).success,
    ).toBe(false);
  });
});
```

#### Правка `packages/contracts/src/index.ts`

Было:

```ts
export * from './error-log.js';
export * from './errors.js';
```

Стало:

```ts
export * from './error-log.js';
export * from './errors.js';
export * from './excursions.js';
```

#### Правка `packages/contracts/src/leads.ts`

Было:

```ts
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
export const LEAD_SOURCES = ['ai', 'manager'] as const;
```

Стало:

```ts
/**
 * Who made the lead: the AI (`create_lead`), a manager by hand, or the AI of an excursion tour of
 * the agency (stage 10, part 97: `create_excursion_lead` — no offer, its tour and date in the
 * fields of the lead).
 */
export const LEAD_SOURCES = ['ai', 'manager', 'excursion'] as const;
```

- [ ] **Step 2: Схема и миграция 0127**

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export const LEAD_SOURCES = ['ai', 'manager'] as const;
```

Стало:

```ts
/** Stage 10, part 97: `excursion` — a lead of an excursion tour of the agency, by the AI. */
export const LEAD_SOURCES = ['ai', 'manager', 'excursion'] as const;
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    check(
      'leads_manual_check',
      sql`(${t.offerId} is not null or ${t.source} = 'manager') and char_length(${t.hotelName}) between 1 and 200 and char_length(${t.resortName}) between 1 and 100 and char_length(${t.tour}) between 1 and 500 and ${t.nights} between 1 and 60 and ${t.amount} >= 0 and ${t.adults} between 1 and ${sql.raw(String(TOURISTS_ADULTS_MAX))} and cardinality(${t.childrenAges}) <= ${sql.raw(String(TOURISTS_CHILDREN_MAX))} and 0 <= all(${t.childrenAges}) and 17 >= all(${t.childrenAges})`,
    ),
  ],
);
```

Стало:

```ts
    // Stage 10, part 97: a lead of an excursion tour has no offer either — its fields say it.
    check(
      'leads_manual_check',
      sql`(${t.offerId} is not null or ${t.source} in ('manager', 'excursion')) and char_length(${t.hotelName}) between 1 and 200 and char_length(${t.resortName}) between 1 and 100 and char_length(${t.tour}) between 1 and 500 and ${t.nights} between 1 and 60 and ${t.amount} >= 0 and ${t.adults} between 1 and ${sql.raw(String(TOURISTS_ADULTS_MAX))} and cardinality(${t.childrenAges}) <= ${sql.raw(String(TOURISTS_CHILDREN_MAX))} and 0 <= all(${t.childrenAges}) and 17 >= all(${t.childrenAges})`,
    ),
    // A lead of an excursion tour: never of an offer, always of its tour and its date.
    check(
      'leads_excursion_check',
      sql`${t.source} <> 'excursion' or (${t.offerId} is null and ${t.hotelName} is not null and ${t.checkIn} is not null)`,
    ),
    // One lead of a conversation, a tour and a date: the customer's «беру» twice is one lead.
    uniqueIndex('leads_excursion_key')
      .on(t.conversationId, t.hotelName, t.checkIn)
      .where(sql`${t.source} = 'excursion'`),
  ],
);
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export type BookingPhotoNightRow = typeof bookingPhotoNights.$inferSelect;
```

Стало:

```ts
export type BookingPhotoNightRow = typeof bookingPhotoNights.$inferSelect;

/** The currencies of a price of an excursion tour: `EXCURSION_CURRENCIES` of @amin/contracts. */
export const EXCURSION_CURRENCIES = ['KGS', 'USD', 'EUR'] as const;

/**
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»): group tours by the cities of a country that no supplier sells by an API, kept by the
 * managers in the section «Экскурсионные туры»; the AI reads those switched on with dates after
 * today. `country` — as the search names it («Турция»), compared without case; `partner` — the
 * receiving company, never told the customer (the owner: «Партнеров не называть»); `note` — for
 * the managers. One name per country. Nothing of a customer.
 */
export const excursionTours = pgTable(
  'excursion_tours',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text('name').notNull(),
    country: text('country').notNull(),
    /** The cities of the tour as the partner writes them: «Стамбул - Троя - … - Анталия». */
    route: text('route').notNull(),
    departureCity: text('departure_city').notNull(),
    nights: smallint('nights').notNull(),
    /** What the price includes, as the manager writes it. */
    includes: text('includes'),
    /** The required extra paid on arrival (tickets, dinners); none — there is none. */
    arrivalFee: text('arrival_fee'),
    /** The extra of a single room; none — not known. */
    singleFee: text('single_fee'),
    /** The program day by day (a PDF of the partner, 15–23 thousand characters). */
    program: text('program'),
    partner: text('partner'),
    note: text('note'),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('excursion_tours_country_name_key').on(
      sql`lower(${t.country})`,
      sql`lower(${t.name})`,
    ),
    check('excursion_tours_nights_check', sql`${t.nights} between 1 and 60`),
    check(
      'excursion_tours_texts_check',
      sql`char_length(${t.name}) between 1 and 200 and char_length(${t.country}) between 1 and 60 and char_length(${t.route}) between 1 and 100 and char_length(${t.departureCity}) between 1 and 60 and char_length(${t.includes}) <= 4000 and char_length(${t.arrivalFee}) <= 500 and char_length(${t.singleFee}) <= 500 and char_length(${t.program}) <= 60000 and char_length(${t.partner}) <= 200 and char_length(${t.note}) <= 2000`,
    ),
  ],
);
export type ExcursionTourRow = typeof excursionTours.$inferSelect;

/**
 * The dates of an excursion tour (stage 10, part 97): the day of the departure and the price of a
 * person in a double room, as the partner's schedule has it. Deleted with the tour.
 */
export const excursionTourDates = pgTable(
  'excursion_tour_dates',
  {
    tourId: uuid('tour_id')
      .notNull()
      .references(() => excursionTours.id, { onDelete: 'cascade' }),
    departsOn: date('departs_on', { mode: 'string' }).notNull(),
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('USD'),
  },
  (t) => [
    primaryKey({ columns: [t.tourId, t.departsOn] }),
    // The AI reads the dates after today of every tour.
    index('excursion_tour_dates_departs_on_idx').on(t.departsOn),
    check('excursion_tour_dates_price_check', sql`${t.price} > 0`),
    check(
      'excursion_tour_dates_currency_check',
      sql`${t.currency} in ${sqlList(EXCURSION_CURRENCIES)}`,
    ),
  ],
);
export type ExcursionTourDateRow = typeof excursionTourDates.$inferSelect;
```

Снимок и журнал — `drizzle-kit generate` по новой схеме (файл миграции, который он пишет, заменяется текстом ниже; снимок `0127_snapshot.json` — его, целиком не приводится, `prevId` — `id` снимка 0126):

Run: `cd apps/api && pnpm exec drizzle-kit generate --name excursion_tours` → `drizzle/0127_excursion_tours.sql`, `drizzle/meta/0127_snapshot.json`, запись журнала `idx 117`; `when` журнала — `1797015600000` (после 0126).

#### Файл `apps/api/drizzle/0127_excursion_tours.sql`

```sql
-- By hand from what drizzle-kit generated (stage 10, part 97 — the owner, 2026-12-12: «давай сделаем
-- отдельный раздел»): the agency's excursion tours and their dates (`excursion_tours`,
-- `excursion_tour_dates`, `IF NOT EXISTS`; the trigger of `updated_at` of migration 0001), and the
-- lead of an excursion tour: the source `excursion`, no offer (`leads_manual_check` takes it as a
-- manager's), its tour and date (`leads_excursion_check`), one per conversation, tour and date
-- (`leads_excursion_key`). No tour is written here: the managers paste them in the section. The
-- release before never reads the tables and never writes the new source. A short wait for a lock.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_tours" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"route" text NOT NULL,
	"departure_city" text NOT NULL,
	"nights" smallint NOT NULL,
	"includes" text,
	"arrival_fee" text,
	"single_fee" text,
	"program" text,
	"partner" text,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "excursion_tours_nights_check" CHECK ("excursion_tours"."nights" between 1 and 60),
	CONSTRAINT "excursion_tours_texts_check" CHECK (char_length("excursion_tours"."name") between 1 and 200 and char_length("excursion_tours"."country") between 1 and 60 and char_length("excursion_tours"."route") between 1 and 100 and char_length("excursion_tours"."departure_city") between 1 and 60 and char_length("excursion_tours"."includes") <= 4000 and char_length("excursion_tours"."arrival_fee") <= 500 and char_length("excursion_tours"."single_fee") <= 500 and char_length("excursion_tours"."program") <= 60000 and char_length("excursion_tours"."partner") <= 200 and char_length("excursion_tours"."note") <= 2000)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "excursion_tour_dates" (
	"tour_id" uuid NOT NULL,
	"departs_on" date NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	CONSTRAINT "excursion_tour_dates_tour_id_departs_on_pk" PRIMARY KEY("tour_id","departs_on"),
	CONSTRAINT "excursion_tour_dates_price_check" CHECK ("excursion_tour_dates"."price" > 0),
	CONSTRAINT "excursion_tour_dates_currency_check" CHECK ("excursion_tour_dates"."currency" in ('KGS', 'USD', 'EUR'))
);--> statement-breakpoint
ALTER TABLE "excursion_tour_dates" DROP CONSTRAINT IF EXISTS "excursion_tour_dates_tour_id_excursion_tours_id_fk";--> statement-breakpoint
ALTER TABLE "excursion_tour_dates" ADD CONSTRAINT "excursion_tour_dates_tour_id_excursion_tours_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."excursion_tours"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "excursion_tours_country_name_key" ON "excursion_tours" USING btree (lower("country"),lower("name"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "excursion_tour_dates_departs_on_idx" ON "excursion_tour_dates" USING btree ("departs_on");--> statement-breakpoint
CREATE OR REPLACE TRIGGER excursion_tours_set_updated_at BEFORE UPDATE ON "excursion_tours" FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_source_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_source_check" CHECK ("leads"."source" in ('ai', 'manager', 'excursion'));--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_manual_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_manual_check" CHECK (("leads"."offer_id" is not null or "leads"."source" in ('manager', 'excursion')) and char_length("leads"."hotel_name") between 1 and 200 and char_length("leads"."resort_name") between 1 and 100 and char_length("leads"."tour") between 1 and 500 and "leads"."nights" between 1 and 60 and "leads"."amount" >= 0 and "leads"."adults" between 1 and 20 and cardinality("leads"."children_ages") <= 10 and 0 <= all("leads"."children_ages") and 17 >= all("leads"."children_ages"));--> statement-breakpoint
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "leads_excursion_check";--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_excursion_check" CHECK ("leads"."source" <> 'excursion' or ("leads"."offer_id" is null and "leads"."hotel_name" is not null and "leads"."check_in" is not null));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "leads_excursion_key" ON "leads" USING btree ("conversation_id","hotel_name","check_in") WHERE "leads"."source" = 'excursion';
```

- [ ] **Step 3: Чтение туров для AI, хранилище раздела, API**

#### Файл `apps/api/src/excursions/excursion-tours.ts`

```ts
import type { ExcursionTourDate } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { excursionTourDates, excursionTours } from '../db/schema.js';

/** An excursion tour as the AI reads it (stage 10, part 97): its dates after today, by day. */
export interface ExcursionTourData {
  id: string;
  name: string;
  country: string;
  route: string;
  departureCity: string;
  nights: number;
  includes: string | null;
  arrivalFee: string | null;
  singleFee: string | null;
  program: string | null;
  /** The receiving company: never given the model (the owner: «Партнеров не называть»). */
  partner: string | null;
  /** For the managers: never given the model. */
  note: string | null;
  dates: ExcursionTourDate[];
}

/** What the AI reads of the excursion tours (ExcursionTours; the worlds of the tests). */
export interface ExcursionToursReader {
  /** The tours switched on with a date after `after` (`YYYY-MM-DD`), with those dates only. */
  active(after: string): Promise<ExcursionTourData[]>;
}

/** No excursion tours (the tests that give none). */
export const NO_EXCURSIONS: ExcursionToursReader = { active: () => Promise.resolve([]) };

/**
 * The excursion tours for the AI (stage 10, part 97): one query — the tours switched on joined
 * with their dates after a day (`excursion_tour_dates_departs_on_idx`), by country, name and day.
 */
@Injectable()
export class ExcursionTours implements ExcursionToursReader {
  constructor(@InjectDb() private readonly db: Db) {}

  async active(after: string): Promise<ExcursionTourData[]> {
    const rows = await this.db
      .select({
        tour: excursionTours,
        departsOn: excursionTourDates.departsOn,
        price: excursionTourDates.price,
        currency: excursionTourDates.currency,
      })
      .from(excursionTours)
      .innerJoin(
        excursionTourDates,
        and(
          eq(excursionTourDates.tourId, excursionTours.id),
          gt(excursionTourDates.departsOn, after),
        ),
      )
      .where(eq(excursionTours.active, true))
      .orderBy(
        asc(excursionTours.country),
        asc(excursionTours.name),
        asc(excursionTours.id),
        asc(excursionTourDates.departsOn),
      );
    const tours = new Map<string, ExcursionTourData>();
    for (const row of rows) {
      let tour = tours.get(row.tour.id);
      if (tour === undefined) {
        tour = {
          id: row.tour.id,
          name: row.tour.name,
          country: row.tour.country,
          route: row.tour.route,
          departureCity: row.tour.departureCity,
          nights: row.tour.nights,
          includes: row.tour.includes,
          arrivalFee: row.tour.arrivalFee,
          singleFee: row.tour.singleFee,
          program: row.tour.program,
          partner: row.tour.partner,
          note: row.tour.note,
          dates: [],
        };
        tours.set(row.tour.id, tour);
      }
      tour.dates.push({
        departsOn: row.departsOn,
        price: row.price,
        currency: row.currency as ExcursionTourDate['currency'],
      });
    }
    return [...tours.values()];
  }
}
```

#### Файл `apps/api/src/excursions/excursion-tours-store.ts`

```ts
import {
  EXCURSION_DATES_MAX,
  type ExcursionDatesInput,
  type ExcursionTour,
  type ExcursionTourDate,
  type ExcursionTourInput,
  type ExcursionToursResponse,
  type ExcursionTourSummary,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import {
  excursionTourDates,
  excursionTours,
  type ExcursionTourRow,
  type Manager,
} from '../db/schema.js';
import { cleanContent, cleanLine } from '../knowledge/knowledge-text.js';
import { dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';

/** The country has a tour of this name already: nothing is written. */
export class ExcursionTourExistsError extends Error {
  override readonly name = 'ExcursionTourExistsError';
}

/** A line empty once cleaned: nothing is written. */
export class ExcursionTourContentError extends Error {
  override readonly name = 'ExcursionTourContentError';
}

/** The tour would keep more than EXCURSION_DATES_MAX dates: nothing is written. */
export class ExcursionTourDatesError extends Error {
  override readonly name = 'ExcursionTourDatesError';
}

const UNIQUE_NAME = 'excursion_tours_country_name_key';

/** A text of lines as written: cleaned (knowledge's own cleaning), empty — none. */
function textOf(text: string | null): string | null {
  if (text === null) return null;
  const clean = cleanContent(text);
  return clean === '' ? null : clean;
}

/** The columns of a tour as written: the lines one line each, the texts cleaned. */
function cleaned(input: ExcursionTourInput) {
  const lines = {
    name: cleanLine(input.name),
    country: cleanLine(input.country),
    route: cleanLine(input.route),
    departureCity: cleanLine(input.departureCity),
  };
  if (Object.values(lines).some((line) => line === '')) throw new ExcursionTourContentError();
  return {
    ...lines,
    nights: input.nights,
    includes: textOf(input.includes),
    arrivalFee: textOf(input.arrivalFee),
    singleFee: textOf(input.singleFee),
    program: textOf(input.program),
    partner: input.partner === null ? null : cleanLine(input.partner) || null,
    note: textOf(input.note),
    active: input.active,
  };
}

/** A date as the API gives it. */
const dateOf = (row: {
  departsOn: string;
  price: number;
  currency: string;
}): ExcursionTourDate => ({
  departsOn: row.departsOn,
  price: row.price,
  currency: row.currency as ExcursionTourDate['currency'],
});

/** The tour of a row and its dates, by day. */
function tourOf(row: ExcursionTourRow, dates: ExcursionTourDate[], today: string): ExcursionTour {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    route: row.route,
    departureCity: row.departureCity,
    nights: row.nights,
    includes: row.includes,
    arrivalFee: row.arrivalFee,
    singleFee: row.singleFee,
    program: row.program,
    partner: row.partner,
    note: row.note,
    active: row.active,
    dates,
    today,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A tour of the list: its nearest date after today, its lowest price after today, the counts. */
export function summaryOf(
  row: Pick<
    ExcursionTourRow,
    'id' | 'name' | 'country' | 'route' | 'departureCity' | 'nights' | 'active'
  >,
  dates: readonly ExcursionTourDate[],
  today: string,
): ExcursionTourSummary {
  const upcoming = dates
    .filter((one) => one.departsOn > today)
    .sort((a, b) => a.departsOn.localeCompare(b.departsOn));
  const from = upcoming.reduce<ExcursionTourDate | null>(
    (low, one) => (low === null || one.price < low.price ? one : low),
    null,
  );
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    route: row.route,
    departureCity: row.departureCity,
    nights: row.nights,
    active: row.active,
    next: upcoming[0] ?? null,
    from,
    upcoming: upcoming.length,
    past: dates.length - upcoming.length,
  };
}

/**
 * The section «Экскурсионные туры» (stage 10, part 97): the managers and the administrators keep the
 * tours and paste their schedules. Every tour in the list (a handful: no pages), by country and
 * name; a tour with its dates; a write in one short transaction (the dates under the lock of the
 * tour's row). Logged by the ids and the counts, never the texts (as the agency's hotels). Today
 * is Bishkek's: a date is past from the day of its departure.
 */
@Injectable()
export class ExcursionToursStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ExcursionToursStore.name) private readonly logger: PinoLogger,
  ) {}

  async list(now = new Date()): Promise<ExcursionToursResponse> {
    const today = dateIn(SEARCH_TIME_ZONE, now);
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
  }

  /** A tour with its dates; undefined when there is none. */
  async get(
    id: string,
    now = new Date(),
    executor: Db | Tx = this.db,
  ): Promise<ExcursionTour | undefined> {
    const [row] = await executor.select().from(excursionTours).where(eq(excursionTours.id, id));
    if (row === undefined) return undefined;
    const dates = await executor
      .select()
      .from(excursionTourDates)
      .where(eq(excursionTourDates.tourId, id))
      .orderBy(asc(excursionTourDates.departsOn));
    return tourOf(row, dates.map(dateOf), dateIn(SEARCH_TIME_ZONE, now));
  }

  async create(actor: Manager, input: ExcursionTourInput): Promise<ExcursionTour> {
    const values = cleaned(input);
    const [row] = await this.#unique(() =>
      this.db.insert(excursionTours).values(values).returning(),
    );
    this.logger.info({ actorId: actor.id, tourId: row!.id }, 'excursion tour created');
    return tourOf(row!, [], dateIn(SEARCH_TIME_ZONE, new Date()));
  }

  /** The tour as `input` says, its dates kept; undefined when there is no such tour. */
  async update(
    actor: Manager,
    id: string,
    input: ExcursionTourInput,
  ): Promise<ExcursionTour | undefined> {
    const values = cleaned(input);
    const [row] = await this.#unique(() =>
      this.db.update(excursionTours).set(values).where(eq(excursionTours.id, id)).returning(),
    );
    if (row === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId: id, active: row.active },
      'excursion tour edited',
    );
    return this.get(id);
  }

  /** Deletes the tour and its dates; false when there was none. */
  async remove(actor: Manager, id: string): Promise<boolean> {
    const gone = await this.db
      .delete(excursionTours)
      .where(eq(excursionTours.id, id))
      .returning({ id: excursionTours.id });
    if (gone.length === 0) return false;
    this.logger.info({ actorId: actor.id, tourId: id }, 'excursion tour deleted');
    return true;
  }

  /**
   * The dates of a schedule pasted (ExcursionDatesInput): `replace` — they are the tour's dates now;
   * `add` — added, a day the tour has getting the new price. Undefined when there is no such tour;
   * ExcursionTourDatesError when it would keep more than EXCURSION_DATES_MAX dates.
   */
  async setDates(
    actor: Manager,
    id: string,
    input: ExcursionDatesInput,
  ): Promise<ExcursionTour | undefined> {
    const tour = await withTransaction(this.pool, async (tx) => {
      const [locked] = await tx
        .select({ id: excursionTours.id })
        .from(excursionTours)
        .where(eq(excursionTours.id, id))
        .for('update');
      if (locked === undefined) return undefined;
      if (input.mode === 'replace') {
        await tx.delete(excursionTourDates).where(eq(excursionTourDates.tourId, id));
      }
      if (input.dates.length > 0) {
        await tx
          .insert(excursionTourDates)
          .values(input.dates.map((one) => ({ tourId: id, ...one })))
          .onConflictDoUpdate({
            target: [excursionTourDates.tourId, excursionTourDates.departsOn],
            set: {
              price: sql`excluded.price`,
              currency: sql`excluded.currency`,
            },
          });
      }
      const [kept] = await tx
        .select({ value: count() })
        .from(excursionTourDates)
        .where(eq(excursionTourDates.tourId, id));
      if ((kept?.value ?? 0) > EXCURSION_DATES_MAX) throw new ExcursionTourDatesError();
      // The tour changed: its `updated_at` says when (the trigger of migration 0001).
      await tx
        .update(excursionTours)
        .set({ updatedAt: sql`now()` })
        .where(eq(excursionTours.id, id));
      return this.get(id, new Date(), tx);
    });
    if (tour === undefined) return undefined;
    this.logger.info(
      { actorId: actor.id, tourId: id, mode: input.mode, dates: input.dates.length },
      'excursion tour dates set',
    );
    return tour;
  }

  /** Deletes a date of a tour; undefined when there is no such tour (no such date — as it is). */
  async removeDate(actor: Manager, id: string, day: string): Promise<ExcursionTour | undefined> {
    const gone = await this.db
      .delete(excursionTourDates)
      .where(and(eq(excursionTourDates.tourId, id), eq(excursionTourDates.departsOn, day)))
      .returning({ tourId: excursionTourDates.tourId });
    if (gone.length > 0) {
      this.logger.info({ actorId: actor.id, tourId: id }, 'excursion tour date deleted');
    }
    return this.get(id);
  }

  async #unique<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error, UNIQUE_NAME)) throw new ExcursionTourExistsError();
      throw error;
    }
  }
}
```

#### Файл `apps/api/src/excursions/excursion-tours.controller.ts`

```ts
import {
  type ExcursionDatesInput,
  ExcursionDatesInputSchema,
  type ExcursionTour,
  ExcursionTourErrorCode,
  type ExcursionTourInput,
  ExcursionTourInputSchema,
  type ExcursionToursResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import {
  ExcursionTourContentError,
  ExcursionTourDatesError,
  ExcursionTourExistsError,
  ExcursionToursStore,
} from './excursion-tours-store.js';

/** An id that is not a UUID is a malformed request (400), not a missing row. */
const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const missing = () =>
  new HttpException('No such excursion tour', HttpStatus.NOT_FOUND, {
    errorCode: ExcursionTourErrorCode.notFound,
  });

/** The store's refusals as API errors; the admin panel translates by code. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ExcursionTourContentError) {
    return new BadRequestException('A name, a country, a route and a city are needed');
  }
  if (error instanceof ExcursionTourExistsError) {
    return new HttpException('The country has a tour of this name', HttpStatus.CONFLICT, {
      errorCode: ExcursionTourErrorCode.exists,
    });
  }
  if (error instanceof ExcursionTourDatesError) {
    return new HttpException('Too many dates', HttpStatus.BAD_REQUEST, {
      errorCode: ExcursionTourErrorCode.tooManyDates,
    });
  }
  return error;
}

async function refusedAsHttp<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw toHttpError(error);
  }
}

/**
 * The agency's excursion tours of the «AI» section (stage 10, part 97): the managers keep them (the
 * owner: the section the managers run), so any signed-in manager reads and writes — no
 * `@Roles('admin')`. Deleting removes the tour with its dates; switching off is an edit.
 */
@Controller('excursion-tours')
export class ExcursionToursController {
  constructor(private readonly store: ExcursionToursStore) {}

  @Get()
  list(): Promise<ExcursionToursResponse> {
    return this.store.list();
  }

  @Get(':id')
  async get(@Param('id', idPipe) id: string): Promise<ExcursionTour> {
    const tour = await this.store.get(id);
    if (tour === undefined) throw missing();
    return tour;
  }

  @Post()
  create(
    @Body(new ZodValidationPipe(ExcursionTourInputSchema)) body: ExcursionTourInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    return refusedAsHttp(this.store.create(auth.manager, body));
  }

  @Put(':id')
  async update(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ExcursionTourInputSchema)) body: ExcursionTourInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await refusedAsHttp(this.store.update(auth.manager, id, body));
    if (tour === undefined) throw missing();
    return tour;
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', idPipe) id: string, @CurrentAuth() auth: AuthContext): Promise<void> {
    if (!(await this.store.remove(auth.manager, id))) throw missing();
  }

  @Put(':id/dates')
  async setDates(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(ExcursionDatesInputSchema)) body: ExcursionDatesInput,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await refusedAsHttp(this.store.setDates(auth.manager, id, body));
    if (tour === undefined) throw missing();
    return tour;
  }

  @Delete(':id/dates/:day')
  async removeDate(
    @Param('id', idPipe) id: string,
    // A day of a date of the tour: not a date — a malformed request (400).
    @Param('day', new ZodValidationPipe(z.iso.date())) day: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ExcursionTour> {
    const tour = await this.store.removeDate(auth.manager, id, day);
    if (tour === undefined) throw missing();
    return tour;
  }
}
```

#### Файл `apps/api/src/excursions/excursions-admin.module.ts`

```ts
import { Module } from '@nestjs/common';
import { ExcursionToursStore } from './excursion-tours-store.js';
import { ExcursionToursController } from './excursion-tours.controller.js';

/**
 * The section «Экскурсионные туры» (stage 10, part 97), in the web role only. The AI reads the tours
 * through ExcursionTours (AiTurnModule). The database comes from its global module.
 */
@Module({
  controllers: [ExcursionToursController],
  providers: [ExcursionToursStore],
})
export class ExcursionsAdminModule {}
```

#### Правка `apps/api/src/web.module.ts`

Было:

```ts
import { ErrorLogModule } from './error-log/error-log.module.js';
```

Стало:

```ts
import { ErrorLogModule } from './error-log/error-log.module.js';
import { ExcursionsAdminModule } from './excursions/excursions-admin.module.js';
```

#### Правка `apps/api/src/web.module.ts`

Было:

```ts
        PriorityHotelsAdminModule,
        LeadsAdminModule,
```

Стало:

```ts
        PriorityHotelsAdminModule,
        // The agency's excursion tours (stage 10, part 97).
        ExcursionsAdminModule,
        LeadsAdminModule,
```

- [ ] **Step 4: Интеграционный тест API и чтения для AI**

#### Файл `apps/api/test/excursion-tours-api.int-spec.ts`

```ts
import {
  ApiErrorSchema,
  EXCURSION_CURRENCIES as API_EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  ExcursionTourSchema,
  ExcursionToursResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { EXCURSION_CURRENCIES, excursionTourDates } from '../src/db/schema.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const UNKNOWN = '01923d4e-0000-7000-8000-000000000000';

/**
 * `/api/excursion-tours` (stage 10, part 97): the managers keep the agency's excursion tours — a
 * tour, its schedule pasted (replaced or added), a date deleted, the list with the nearest date and
 * the lowest price after today, switching off and deleting; the AI reads the tours switched on with
 * their dates after a day (ExcursionTours). Names unique to the run: the database is shared.
 */
describe('the excursion tours of the «AI» section', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  const country = `Турция-${randomUUID().slice(0, 8)}`;
  const tour = (name: string) => ({
    name,
    country,
    route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
    departureCity: 'Бишкек',
    nights: 7,
    arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
    partner: 'Принимающая компания',
    program: 'День 1. Прилёт в Стамбул.\r\n\r\n\r\nДень 2. Троя.  ',
  });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const created = async (name: string) => {
    const res = await call('POST', '/excursion-tours', { body: tour(name) });
    expect(res.statusCode).toBe(201);
    return ExcursionTourSchema.parse(res.json());
  };

  it('knows the currencies as the API', () => {
    expect(EXCURSION_CURRENCIES).toEqual(API_EXCURSION_CURRENCIES);
  });

  it('is kept by a manager: a tour, its texts cleaned; signed out — refused', async () => {
    const made = await created('Великолепный век');

    expect(made).toMatchObject({
      name: 'Великолепный век',
      country,
      nights: 7,
      program: 'День 1. Прилёт в Стамбул.\n\nДень 2. Троя.',
      partner: 'Принимающая компания',
      includes: null,
      active: true,
      dates: [],
    });
    expect((await call('GET', '/excursion-tours', { as: null })).statusCode).toBe(401);
    expect(
      (await call('POST', '/excursion-tours', { as: null, body: tour('Другой') })).statusCode,
    ).toBe(401);
    const again = await call('POST', '/excursion-tours', { body: tour('великолепный ВЕК') });
    expect(again.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(again.json()).code).toBe('EXCURSION_TOUR_EXISTS');
  });

  it('takes a schedule pasted: replaced, then added — a day again gets its new price', async () => {
    const made = await created('Стамбул - Каппадокия');
    const set = async (mode: 'replace' | 'add', dates: [string, number][]) => {
      const res = await call('PUT', `/excursion-tours/${made.id}/dates`, {
        body: {
          mode,
          dates: dates.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' })),
        },
      });
      expect(res.statusCode).toBe(200);
      return ExcursionTourSchema.parse(res.json());
    };

    await set('replace', [
      ['2020-01-05', 400],
      ['2099-01-02', 599],
      ['2099-01-19', 529],
    ]);
    const added = await set('add', [
      ['2099-01-19', 549],
      ['2099-02-02', 529],
    ]);

    expect(added.dates.map((one) => [one.departsOn, one.price])).toEqual([
      ['2020-01-05', 400],
      ['2099-01-02', 599],
      ['2099-01-19', 549],
      ['2099-02-02', 529],
    ]);
    const list = ExcursionToursResponseSchema.parse((await call('GET', '/excursion-tours')).json());
    expect(list.tours.find((one) => one.id === made.id)).toMatchObject({
      next: { departsOn: '2099-01-02', price: 599, currency: 'USD' },
      from: { departsOn: '2099-02-02', price: 529 },
      upcoming: 3,
      past: 1,
    });
    const replaced = await set('replace', [['2099-03-12', 599]]);
    expect(replaced.dates.map((one) => one.departsOn)).toEqual(['2099-03-12']);
  });

  it('deletes a date, refuses too many dates, an unknown tour, a day twice', async () => {
    const made = await created('Бест-комби');
    const day = (at: number) => new Date(Date.UTC(2099, 0, 1 + at)).toISOString().slice(0, 10);
    const many = Array.from({ length: EXCURSION_DATES_MAX }, (_, at) => ({
      departsOn: day(at),
      price: 899,
      currency: 'USD',
    }));
    expect(
      (
        await call('PUT', `/excursion-tours/${made.id}/dates`, {
          body: { mode: 'replace', dates: many },
        })
      ).statusCode,
    ).toBe(200);
    const over = await call('PUT', `/excursion-tours/${made.id}/dates`, {
      body: {
        mode: 'add',
        dates: [{ departsOn: day(EXCURSION_DATES_MAX), price: 899, currency: 'USD' }],
      },
    });
    expect(over.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(over.json()).code).toBe('EXCURSION_TOUR_TOO_MANY_DATES');

    const less = await call('DELETE', `/excursion-tours/${made.id}/dates/${day(0)}`);
    expect(less.statusCode).toBe(200);
    expect(ExcursionTourSchema.parse(less.json()).dates).toHaveLength(EXCURSION_DATES_MAX - 1);
    const unknown = await call('PUT', `/excursion-tours/${UNKNOWN}/dates`, {
      body: { mode: 'add', dates: [{ departsOn: day(1), price: 1, currency: 'USD' }] },
    });
    expect(unknown.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(unknown.json()).code).toBe('EXCURSION_TOUR_NOT_FOUND');
    const twice = await call('PUT', `/excursion-tours/${made.id}/dates`, {
      body: {
        mode: 'add',
        dates: [
          { departsOn: day(1), price: 1, currency: 'USD' },
          { departsOn: day(1), price: 2, currency: 'USD' },
        ],
      },
    });
    expect(twice.statusCode).toBe(400);
  });

  it('gives the AI the tours switched on with their dates after a day; deleting takes the dates', async () => {
    const on = await created('Тур включён');
    const off = await created('Тур выключен');
    for (const made of [on, off]) {
      await call('PUT', `/excursion-tours/${made.id}/dates`, {
        body: {
          mode: 'replace',
          dates: [
            { departsOn: '2098-12-26', price: 499, currency: 'USD' },
            { departsOn: '2099-01-02', price: 599, currency: 'USD' },
          ],
        },
      });
    }
    const edited = await call('PUT', `/excursion-tours/${off.id}`, {
      body: { ...tour('Тур выключен'), active: false },
    });
    expect(ExcursionTourSchema.parse(edited.json()).active).toBe(false);

    // The worker's reader (AiTurnModule): over the database of the web application here.
    const read = (await new ExcursionTours(db).active('2098-12-26')).filter(
      (one) => one.country === country && one.name.startsWith('Тур '),
    );
    expect(read.map((one) => [one.name, one.dates.map((date) => date.departsOn)])).toEqual([
      ['Тур включён', ['2099-01-02']],
    ]);
    expect(read[0]).toMatchObject({ partner: 'Принимающая компания', departureCity: 'Бишкек' });

    expect((await call('DELETE', `/excursion-tours/${on.id}`)).statusCode).toBe(204);
    expect((await call('GET', `/excursion-tours/${on.id}`)).statusCode).toBe(404);
    const left = await db.select().from(excursionTourDates);
    expect(left.some((row) => row.tourId === on.id)).toBe(false);
    expect((await call('DELETE', `/excursion-tours/${on.id}`)).statusCode).toBe(404);
  });
});
```

- [ ] **Step 5: Проверка**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/contracts exec vitest run src/excursions.spec.ts`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; `cd apps/api && pnpm exec drizzle-kit check`; интеграционный `test/excursion-tours-api.int-spec.ts` — на временной базе PostgreSQL 16.

Вывод (после применения):

- `drizzle-kit generate --name excursion_tours` назвал файл `0117_excursion_tours.sql` (нумерация по `idx`) и записал снимок поверх `meta/0117_snapshot.json` части 61: файл миграции удалён, новый снимок переименован в `0127_snapshot.json`, снимок 0117 возвращён из git (`git checkout -- apps/api/drizzle/meta/0117_snapshot.json`; замечено при задаче 4, в коммит задачи 1 удаление не попало) (`prevId` = `5c54b761-…` — `id` снимка 0126), в журнале — тег `0127_excursion_tours`, `when` `1797015600000`. Его SQL совпал с текстом выше по сути (порядок операторов другой, без `IF EXISTS`/`IF NOT EXISTS`, без триггера `updated_at` и `lock_timeout` — их добавляет ручной текст). `drizzle-kit check` — «Everything's fine».
- `excursions.spec.ts` — `Tests 4 passed (4)`; `tsc` — чисто.
- Интеграционный на PostgreSQL 16: первый прогон — `1 failed | 4 passed`: `app.get(ExcursionTours)` — у веб-приложения нет этого провайдера (он в `AiTurnModule` воркера) — тест читает через `new ExcursionTours(db)`; второй — тот же тест увидел туры страны из других тестов файла — отбор по названиям `Тур …`. Затем `excursion-tours-api`, `lead-handoff-tables` (источники заявок совпадают с контрактом), `priority-hotels-api` — `Tests 15 passed (15)`.
- `prettier` переформатировал четыре новых файла (блоки выше — уже их вид); `eslint`: `no-useless-assignment` на `dayPipe`, использованном один раз в декораторе, — канал проверки дня перенесён прямо в `@Param`.

- [ ] **Step 6: Commit**

```bash
git add packages/contracts/src/excursions.ts packages/contracts/src/excursions.spec.ts packages/contracts/src/index.ts packages/contracts/src/leads.ts apps/api/src/db/schema.ts apps/api/drizzle/0127_excursion_tours.sql apps/api/drizzle/meta/0127_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/src/excursions apps/api/src/web.module.ts apps/api/test/excursion-tours-api.int-spec.ts
git commit -m "feat: migration 0127 — the excursion tours and their dates, the lead of an excursion tour; the API of the section (stage 10, part 97)"
```

---
### Task 2: Заявка на экскурсионный тур — AiLeads.createExcursion, карточка в админке

**Files:**
- Modify: `apps/api/src/ai/ai-leads.ts`
- Test: `apps/api/src/ai/ai-excursion-lead.spec.ts` (новый), `apps/api/test/ai-leads.int-spec.ts`
- Modify: `apps/admin/src/leads/lead-text.ts`, `apps/admin/src/i18n/ru-leads.ts`
- Test: `apps/admin/src/pages/crm-leads.spec.tsx`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/ai-excursion-lead.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { excursionLeadFields } from './ai-leads.js';

const TOUR: ExcursionTourData = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты, отели 4*/5*, завтраки, гид-историк',
  arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
  singleFee: '250 $',
  program: 'День 1. Стамбул.',
  partner: 'Принимающая компания',
  note: 'Бронь через партнёра за 10 дней',
  dates: [{ departsOn: '2027-01-02', price: 599, currency: 'USD' }],
};

/** The lead of an excursion tour (stage 10, part 97): what the manager reads in it. */
describe('the fields of a lead of an excursion tour', () => {
  it('names the tour, its route, date, nights, party, the price from and the fee; the partner in the note', () => {
    const fields = excursionLeadFields({
      tour: TOUR,
      date: TOUR.dates[0]!,
      adults: 2,
      childrenAges: [7],
      phoneRefused: true,
    });

    expect(fields).toEqual({
      hotelName: 'Экскурсионный тур «Великолепный век»',
      resortName: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      checkIn: '2027-01-02',
      nights: 7,
      adults: 2,
      childrenAges: [7],
      priceAtSearch: 599,
      currency: 'USD',
      tour: 'Экскурсионный тур. Цена от 599 USD на человека при двухместном размещении; обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты)',
      note: [
        'Экскурсионный тур «Великолепный век» (Турция): Стамбул - Троя - Айдын - Памуккале - Анталия.',
        'Вылет из Бишкека 02.01.2027, 7 ночей; 2 взрослых, 1 ребёнок (7 лет).',
        'Цена от 599 USD на человека при двухместном размещении: точную сумму и места подтвердить у принимающей компании.',
        'Обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты).',
        'Доплата за одноместное размещение: 250 $.',
        'Принимающая компания: Принимающая компания.',
        'Примечание: Бронь через партнёра за 10 дней',
        'Телефон не дал.',
      ].join('\n'),
    });
  });

  it('has no line of a fee the tour has none of, nor of a partner not named', () => {
    const fields = excursionLeadFields({
      tour: { ...TOUR, arrivalFee: null, singleFee: null, partner: null, note: null },
      date: { departsOn: '2027-01-03', price: 899, currency: 'USD' },
      adults: 1,
      childrenAges: [],
    });

    expect(fields.tour).toBe(
      'Экскурсионный тур. Цена от 899 USD на человека при двухместном размещении',
    );
    expect(fields.note).not.toMatch(/доплата|Принимающая|Примечание|Телефон/u);
  });
});
```

#### Правка `apps/api/test/ai-leads.int-spec.ts`

Было:

```ts
  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {
```

Стало:

```ts
  it('makes a lead of an excursion tour: no offer, its tour, date and party; once for a tour and a date (stage 10, part 97)', async () => {
    recheck = new FakeRecheck();
    const { conversation, phone } = await shownOffers();
    const date = { departsOn: '2099-01-02', price: 599, currency: 'USD' as const };
    const tour = {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '250-300 $ с взрослого',
      singleFee: null,
      program: null,
      partner: 'Принимающая компания',
      note: null,
      dates: [date],
    };
    const take = () =>
      aiLeads().createExcursion({
        conversationId: conversation.id,
        tour,
        date,
        customerName: ' Айгуль ',
        adults: 2,
        childrenAges: [],
      });

    const [first, again] = await Promise.all([take(), take()]);
    const other = await aiLeads().createExcursion({
      conversationId: conversation.id,
      tour,
      date: { ...date, departsOn: '2099-01-04' },
      customerName: 'Айгуль',
      adults: 2,
      childrenAges: [],
    });

    const rows = (await leadsOf(conversation.id)).sort((a, b) =>
      String(a.checkIn).localeCompare(String(b.checkIn)),
    );
    expect(rows).toHaveLength(2);
    expect([first.kind, again.kind].sort()).toEqual(['created', 'exists']);
    expect(other.kind).toBe('created');
    expect(rows[0]).toMatchObject({
      offerId: null,
      source: 'excursion',
      status: 'new',
      priceAtSearch: 599,
      priceAtRecheck: null,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Айгуль',
      phone,
      hotelName: 'Экскурсионный тур «Великолепный век»',
      resortName: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      checkIn: '2099-01-02',
      nights: 7,
      adults: 2,
      childrenAges: [],
      amount: null,
    });
    expect(rows[0]!.note).toContain('Принимающая компания: Принимающая компания.');
    expect(
      await db.select().from(leadEvents).where(eq(leadEvents.leadId, rows[0]!.id)),
    ).toHaveLength(1);
    expect(recheck.asked).toEqual([]);
  });

  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {
```

#### Правка `apps/admin/src/pages/crm-leads.spec.tsx`

Было:

```ts
  it('opens the card of a lead by the old address of the lead, in the card of its customer', async () => {
```

Стало:

```ts
  it('opens the card of a lead of an excursion tour: marked so, its price from a person (stage 10, part 97)', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, {
      status: 200,
      body: details({
        source: 'excursion',
        offerId: null,
        offer: null,
        hotel: 'Экскурсионный тур «Великолепный век»',
        resort: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
        checkIn: '2027-01-02',
        priceAtSearch: 599,
        priceAtRecheck: null,
        recheckStatus: 'unconfirmed',
        adults: 2,
        childrenAges: [],
        tour: 'Экскурсионный тур. Цена от 599 USD на человека при двухместном размещении',
      }),
    });
    renderAt(leadRoute);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    expect(screen.getByText('Экскурсионный тур (оформил AI)')).toBeInTheDocument();
    expect(screen.getByText('от 599 USD на человека')).toBeInTheDocument();
  });

  it('opens the card of a lead by the old address of the lead, in the card of its customer', async () => {
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-excursion-lead.spec.ts`; `pnpm --filter @amin/admin exec vitest run src/pages/crm-leads.spec.tsx`

Вывод (после применения): `ai-excursion-lead.spec.ts` — `× 2`, `TypeError: excursionLeadFields is not a function`; `crm-leads.spec.tsx` — `Tests 1 failed | 6 passed (7)`: `Unable to find an element with the text: Экскурсионный тур (оформил AI)`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { LEAD_NOTE_MAX, type RecheckResponse } from '@amin/contracts';
```

Стало:

```ts
import { LEAD_NOTE_MAX, type ExcursionTourDate, type RecheckResponse } from '@amin/contracts';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { OfferRecheck } from '../search/offer-recheck.service.js';
```

Стало:

```ts
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { OfferRecheck } from '../search/offer-recheck.service.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { partyWords, plural } from './offer-list.js';
```

Стало:

```ts
import { dayOf, fromCity, partyWords, plural } from './offer-list.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
/** A price as the customer and the model may write it: no spaces, one case. */
const sameMoney = (a: string, b: string): boolean =>
```

Стало:

```ts
/**
 * What the AI asks for of an excursion tour of the agency (stage 10, part 97: create_excursion_lead):
 * a lead of the tour and the date the customer chose, of who travels. `phone` and `phoneRefused` —
 * as of AiLeadRequest.
 */
export interface AiExcursionLeadRequest {
  conversationId: string;
  tour: ExcursionTourData;
  date: ExcursionTourDate;
  customerName: string;
  adults: number;
  childrenAges: readonly number[];
  phone?: string | null;
  phoneRefused?: boolean;
}

/**
 * What became of it: `created`, or `exists` — the lead of the conversation, the tour and the date
 * was made before; `erased` — the customer's data were erased meanwhile: no lead.
 */
export type AiExcursionLeadOutcome =
  { kind: 'created' | 'exists'; leadId: string; status: LeadStatus } | { kind: 'erased' };

/** The longest hotel, place and tour of a lead (`leads_manual_check`). */
const LEAD_HOTEL_MAX = 200;
const LEAD_RESORT_MAX = 100;
const LEAD_TOUR_MAX = 500;

/** A text cut to `max` characters, «…» at the cut. */
const cut = (text: string, max: number): string =>
  [...text].length <= max ? text : `${[...text].slice(0, max - 1).join('')}…`;
/** A text of the manager as one line, with its full stop. */
const sentence = (text: string): string => {
  const line = text.replace(/\s+/gu, ' ').trim();
  return /[.!?…]$/u.test(line) ? line : `${line}.`;
};

/**
 * The fields of a lead of an excursion tour (stage 10, part 97), as a manager's lead has them — the
 * queue, the card of the deal and `deal.sweep` read them so: the «hotel» — the tour by its name,
 * the «place» — its route, the date and the nights, who travels; the «tour» — the price from a
 * person and the required fee on arrival; the note — the city, the country, the fees, the
 * receiving company and the managers' note (the customer never told the last two). The price of
 * the search is the price from: no supplier rechecks it, the manager confirms the sum.
 */
export function excursionLeadFields(
  request: Pick<
    AiExcursionLeadRequest,
    'tour' | 'date' | 'adults' | 'childrenAges' | 'phoneRefused'
  >,
) {
  const { tour, date } = request;
  const price = `Цена от ${formatMoney(date.price, date.currency)} на человека при двухместном размещении`;
  const fee = tour.arrivalFee?.replace(/\s+/gu, ' ').trim();
  const lines = [
    `Экскурсионный тур «${tour.name}» (${tour.country}): ${sentence(tour.route)}`,
    `Вылет ${fromCity(tour.departureCity)} ${dayOf(date.departsOn)}, ${tour.nights} ${plural(tour.nights, 'ночь', 'ночи', 'ночей')}; ${partyWords(request.adults, request.childrenAges)}.`,
    `${price}: точную сумму и места подтвердить у принимающей компании.`,
    fee ? `Обязательная доплата по прилёте: ${sentence(fee)}` : undefined,
    tour.singleFee ? `Доплата за одноместное размещение: ${sentence(tour.singleFee)}` : undefined,
    tour.partner ? `Принимающая компания: ${sentence(tour.partner)}` : undefined,
    tour.note ? `Примечание: ${tour.note.trim()}` : undefined,
    request.phoneRefused === true ? PHONE_REFUSED_NOTE : undefined,
  ].filter((line): line is string => line !== undefined);
  return {
    hotelName: cut(`Экскурсионный тур «${tour.name}»`, LEAD_HOTEL_MAX),
    resortName: cut(tour.route, LEAD_RESORT_MAX),
    checkIn: date.departsOn,
    nights: tour.nights,
    adults: request.adults,
    childrenAges: [...request.childrenAges],
    priceAtSearch: date.price,
    currency: date.currency,
    tour: cut(
      `Экскурсионный тур. ${price}${fee ? `; обязательная доплата по прилёте: ${fee}` : ''}`,
      LEAD_TOUR_MAX,
    ),
    note: lines.join('\n').slice(0, LEAD_NOTE_MAX),
  };
}

/** A price as the customer and the model may write it: no spaces, one case. */
const sameMoney = (a: string, b: string): boolean =>
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  /** Each room's offer of a variant of several rooms rechecked once, as one answer (roomsRecheck). */
```

Стало:

```ts
  /**
   * A lead of an excursion tour of the agency (stage 10, part 97): no offer, no supplier asked —
   * its tour and date in the fields of the lead (excursionLeadFields), the source `excursion`, the
   * price «from» unconfirmed. In one short transaction holding the customer's row, as a lead of an
   * offer (#store): an erased customer gets none; the phone — the channel's, else the number the
   * customer wrote (#phoneOf). One per conversation, tour and date (`leads_excursion_key`): a lead
   * made before is given back, two calls at once make one. The log has ids only.
   */
  async createExcursion(request: AiExcursionLeadRequest): Promise<AiExcursionLeadOutcome> {
    const fields = excursionLeadFields(request);
    const outcome = await withTransaction(
      this.pool,
      async (tx): Promise<AiExcursionLeadOutcome> => {
        const [conversation] = await tx
          .select({
            customerId: conversations.customerId,
            channel: conversations.channel,
            phone: customers.phone,
            erasedAt: customers.erasedAt,
          })
          .from(conversations)
          .innerJoin(customers, eq(customers.id, conversations.customerId))
          .where(eq(conversations.id, request.conversationId))
          .for(request.phone == null ? 'share' : 'no key update', { of: customers });
        if (conversation === undefined) throw new Error('the conversation of a lead is gone');
        if (conversation.erasedAt !== null) return { kind: 'erased' };
        const channelPhone = await channelPhoneOf(
          tx,
          conversation.customerId,
          conversation.channel,
        );
        const phone = await this.#phoneOf(tx, conversation, channelPhone, request.phone);
        const [lead] = await tx
          .insert(leads)
          .values({
            conversationId: request.conversationId,
            customerId: conversation.customerId,
            source: 'excursion',
            recheckStatus: 'unconfirmed',
            customerName: request.customerName.trim().slice(0, LEAD_NAME_MAX),
            phone,
            ...fields,
          })
          .onConflictDoNothing({
            target: [leads.conversationId, leads.hotelName, leads.checkIn],
            where: sql`"source" = 'excursion'`,
          })
          .returning({ id: leads.id, status: leads.status });
        if (lead === undefined) {
          const [before] = await tx
            .select({ id: leads.id, status: leads.status })
            .from(leads)
            .where(
              and(
                eq(leads.conversationId, request.conversationId),
                eq(leads.source, 'excursion'),
                eq(leads.hotelName, fields.hotelName),
                eq(leads.checkIn, fields.checkIn),
              ),
            );
          return { kind: 'exists', leadId: before!.id, status: before!.status };
        }
        await tx.insert(leadEvents).values({ leadId: lead.id, toStatus: lead.status });
        return { kind: 'created', leadId: lead.id, status: lead.status };
      },
    );
    if (outcome.kind === 'created') {
      this.logger.info(
        { conversationId: request.conversationId, leadId: outcome.leadId, tourId: request.tour.id },
        'excursion lead created',
      );
    }
    return outcome;
  }

  /** Each room's offer of a variant of several rooms rechecked once, as one answer (roomsRecheck). */
```

#### Правка `apps/admin/src/leads/lead-text.ts`

Было:

```ts
  if (lead.amount !== null) return priceText(lead.amount, lead.currency);
  if (lead.offerId === null) return t('leads.prices.none');
```

Стало:

```ts
  if (lead.amount !== null) return priceText(lead.amount, lead.currency);
  // An excursion tour (stage 10, part 97): the price from a person, as the AI named it.
  if (lead.source === 'excursion') {
    return t('leads.prices.excursion', { price: priceText(lead.priceAtSearch, lead.currency) });
  }
  if (lead.offerId === null) return t('leads.prices.none');
```

#### Правка `apps/admin/src/i18n/ru-leads.ts`

Было:

```ts
    ai: 'Оформил AI',
    manager: 'Оформил менеджер',
  },
```

Стало:

```ts
    ai: 'Оформил AI',
    manager: 'Оформил менеджер',
    excursion: 'Экскурсионный тур (оформил AI)',
  },
```

#### Правка `apps/admin/src/i18n/ru-leads.ts`

Было:

```ts
    none: 'Сумма не указана',
```

Стало:

```ts
    none: 'Сумма не указана',
    excursion: 'от {{price}} на человека',
```

- [ ] **Step 4: Тесты проходят**

Run: те же; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; `pnpm --filter @amin/admin typecheck`; интеграционный `test/ai-leads.int-spec.ts` — на временной базе.

Вывод (после применения): `ai-excursion-lead.spec.ts` — `Tests 2 passed (2)`; `crm-leads.spec.tsx` — `Tests 7 passed (7)`; типы API и админки — чисто; `ai-leads.int-spec.ts` на PostgreSQL 16 — `Tests 16 passed (16)` (заявка на тур без предложения, две одновременные — одна, `ON CONFLICT` по частичному индексу `leads_excursion_key`). `prettier` перенёс две строки типов в `ai-leads.ts` — блоки «Стало» выше уже в его виде.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ai/ai-leads.ts apps/api/src/ai/ai-excursion-lead.spec.ts apps/api/test/ai-leads.int-spec.ts apps/admin/src/leads/lead-text.ts apps/admin/src/i18n/ru-leads.ts apps/admin/src/pages/crm-leads.spec.tsx
git commit -m "feat: the lead of an excursion tour — its tour, date and party in the lead, marked in the card (stage 10, part 97)"
```

---
### Task 3: Экскурсионные туры для модели — список, даты, вопрос о виде отдыха (чистые функции)

**Files:**
- Create: `apps/api/src/ai/excursion-tours-for-ai.ts`
- Modify: `apps/api/src/conversations/reply-list.ts`
- Test: `apps/api/src/ai/excursion-tours-for-ai.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/excursion-tours-for-ai.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { INSTAGRAM_LIST_MAX_PARTS, INSTAGRAM_LIST_PART_MAX_BYTES } from './offer-list.js';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  datesShown,
  EXCURSION_LIST_HEAD,
  excursionCountries,
  excursionForAi,
  excursionLines,
  excursionList,
  excursionListShown,
  excursionProgramForAi,
  findExcursionTour,
  restKindKnown,
  withoutPartner,
} from './excursion-tours-for-ai.js';

const dates = (rows: [string, number][]) =>
  rows.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' as const }));

const INCLUDES =
  'Авиаперелёты (обратно с пересадкой)\nПроживание в отелях 4*/5*\nПитание: завтраки, в последнем отеле всё включено\nТрансфер из аэропорта и обратно\nГид-историк\nМедицинская страховка';
const FEE = '250–300 $ с взрослого (ужины и входные билеты)';

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: INCLUDES,
  arrivalFee: FEE,
  singleFee: null,
  program:
    'НАСЛЕДИЕ ТУРЦИИ\nДень 1. Прилёт в Стамбул, встреча с гидом компании «Наследие Турции».\nДень 2. Троя.',
  partner: 'Наследие Турции',
  note: 'Бронь через партнёра',
  dates: dates([
    ['2026-12-26', 499],
    ['2027-01-02', 599],
    ['2027-01-04', 599],
    ['2027-01-30', 529],
    ['2027-02-13', 529],
    ['2027-03-05', 599],
    ['2027-03-27', 529],
  ]),
};
const KOMBI: ExcursionTourData = {
  ...VEK,
  id: 'kombi',
  name: 'Бест-комби',
  route: 'Стамбул 2 ночи + Анталия 5 ночей',
  includes: 'Авиаперелёты, отели, завтраки и ужины в Стамбуле, всё включено в Анталии',
  arrivalFee: null,
  singleFee: '250 $',
  program: null,
  dates: dates([
    ['2026-12-27', 1099],
    ['2027-01-03', 899],
  ]),
};
const KAPPADOKIA: ExcursionTourData = {
  ...VEK,
  id: 'kap',
  name: 'Стамбул - Каппадокия',
  route: 'Стамбул - Анкара - Каппадокия - Памуккале - Анталия',
  dates: dates([['2026-12-25', 599]]),
};

/** The excursion tours as the model and the customer get them (stage 10, part 97). */
describe('the excursion tours for the AI', () => {
  it('names the dates in the customer’s window; none there — the nearest to it; none asked — the nearest', () => {
    expect(datesShown(VEK.dates, { from: '2027-01-01', to: '2027-01-10' })).toEqual({
      dates: dates([
        ['2027-01-02', 599],
        ['2027-01-04', 599],
      ]),
      inWindow: true,
    });
    expect(datesShown(VEK.dates, { from: '2027-02-20', to: '2027-02-25' })).toEqual({
      dates: dates([
        ['2027-01-30', 529],
        ['2027-02-13', 529],
        ['2027-03-05', 599],
      ]),
      inWindow: false,
    });
    expect(datesShown(VEK.dates, null).dates.map((one) => one.departsOn)).toEqual([
      '2026-12-26',
      '2027-01-02',
      '2027-01-04',
      '2027-01-30',
      '2027-02-13',
      '2027-03-05',
    ]);
  });

  it('writes the list in one template: the price from a person, the dates, what is included, the required fee', () => {
    const made = excursionList(
      'Турция',
      [
        { tour: VEK, ...datesShown(VEK.dates, { from: '2027-01-01', to: '2027-01-10' }) },
        { tour: KOMBI, ...datesShown(KOMBI.dates, { from: '2027-01-01', to: '2027-01-10' }) },
      ],
      'whatsapp',
    );

    expect(made.listed).toBe(2);
    expect(made.list).toMatchObject({ kind: 'excursions', key: 'excursions:турция', count: 2 });
    expect(made.list.text).toBe(
      [
        '🗺️ Экскурсионные туры: Турция',
        '💰 Цены от, на человека при двухместном размещении. Точную сумму и наличие мест подтвердит менеджер',
        '',
        '🚌 Великолепный век',
        '📍 Стамбул - Троя - Айдын - Памуккале - Анталия',
        '✈️ Вылет из Бишкека, 7 ночей',
        '📅 02.01.2027 - от 599 USD',
        '📅 04.01.2027 - от 599 USD',
        '✅ Включено: Авиаперелёты (обратно с пересадкой); Проживание в отелях 4*/5*; Питание: завтраки, в последнем отеле всё включено; Трансфер из аэропорта и обратно; Гид-историк; Медицинская страховка',
        '❗ Обязательная доплата по прилёте: 250-300 $ с взрослого (ужины и входные билеты)',
        '',
        '🚌 Бест-комби',
        '📍 Стамбул 2 ночи + Анталия 5 ночей',
        '✈️ Вылет из Бишкека, 7 ночей',
        '📅 03.01.2027 - от 899 USD',
        '✅ Включено: Авиаперелёты, отели, завтраки и ужины в Стамбуле, всё включено в Анталии',
        '🛏️ Доплата за одноместное размещение: 250 $',
      ].join('\n'),
    );
    expect(made.list.text).not.toMatch(/[—–]|Наследие/u);
    expect(excursionListShown(made.list.text)).toBe(true);
    expect(excursionListShown('Подобрала варианты на Хайнань')).toBe(false);
  });

  it('cuts the list of Instagram into parts of its size, a tour a part, three parts at most', () => {
    const shown = [VEK, KOMBI, KAPPADOKIA, { ...VEK, id: 'four', name: 'Четвёртый' }].map(
      (tour) => ({ tour, ...datesShown(tour.dates, null) }),
    );

    const made = excursionList('Турция', shown, 'instagram');

    expect(made.listed).toBe(INSTAGRAM_LIST_MAX_PARTS);
    expect(made.list.parts).toHaveLength(INSTAGRAM_LIST_MAX_PARTS);
    for (const part of made.list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
    }
    expect(made.list.parts![0]).toMatch(/^🗺️ Экскурсионные туры: Турция\n/u);
    expect(made.list.parts![0]).toContain('❗ Обязательная доплата по прилёте: 250-300 $');
    expect(made.list.text).toBe(made.list.parts!.join('\n\n'));
    expect(made.list.count).toBe(3);
  });

  it('gives the model the tour without its partner and the managers’ note, the fee as it is', () => {
    const ai = excursionForAi({ tour: VEK, ...datesShown(VEK.dates, null) }, null);

    expect(ai).toEqual({
      tour: 'Великолепный век',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departure_city: 'Бишкек',
      nights: 7,
      dates: [
        { date: '26.12.2026', price_from: '499 USD' },
        { date: '02.01.2027', price_from: '599 USD' },
        { date: '04.01.2027', price_from: '599 USD' },
        { date: '30.01.2027', price_from: '529 USD' },
        { date: '13.02.2027', price_from: '529 USD' },
        { date: '05.03.2027', price_from: '599 USD' },
      ],
      more_dates: 1,
      includes: INCLUDES,
      arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
      single_fee: null,
    });
    expect(JSON.stringify(ai)).not.toMatch(/Наследие|партн/u);
    expect(
      excursionForAi(
        { tour: KOMBI, ...datesShown(KOMBI.dates, { from: '2027-02-01', to: '2027-02-05' }) },
        { from: '2027-02-01', to: '2027-02-05' },
      ),
    ).toMatchObject({ near_dates_asked: true, arrival_fee: null, single_fee: '250 $' });
  });

  it('takes the partner out of the program, in any case, with its quotes', () => {
    expect(excursionProgramForAi(VEK)).toBe(
      'День 1. Прилёт в Стамбул, встреча с гидом компании.\nДень 2. Троя.',
    );
    expect(withoutPartner('Тур от «Наследие Турции» и НАСЛЕДИЕ  ТУРЦИИ.', 'Наследие Турции')).toBe(
      'Тур от и.',
    );
    expect(withoutPartner('Тур', null)).toBe('Тур');
    expect(excursionProgramForAi({ ...VEK, program: null })).toBeNull();
  });

  it('finds a tour by its name in other words: case, quotes, dashes', () => {
    const all = [VEK, KOMBI, KAPPADOKIA];
    expect(findExcursionTour(all, 'великолепный век')?.id).toBe('vek');
    expect(findExcursionTour(all, '«Бест комби»')?.id).toBe('kombi');
    expect(findExcursionTour(all, 'Стамбул – Каппадокия')?.id).toBe('kap');
    expect(findExcursionTour(all, 'Каппадокия')?.id).toBe('kap');
    expect(
      findExcursionTour([...all, { ...VEK, id: 'two', name: 'Стамбул и Анталия' }], 'Стамбул'),
    ).toBeUndefined();
    expect(findExcursionTour(all, 'Египет')).toBeUndefined();
  });

  it('groups the countries and their tours for the turn’s line', () => {
    expect(excursionCountries([VEK, KOMBI, { ...KAPPADOKIA, country: 'турция' }])).toEqual([
      { country: 'Турция', tours: ['Великолепный век', 'Бест-комби', 'Стамбул - Каппадокия'] },
    ]);
  });

  it('reads the kind of the rest said by the customer, or the question asked, as known', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const said = (text: string) => restKindKnown([{ author: 'customer', text }], countries);
    expect(said('Хотим в Турцию 10 января, двое взрослых')).toBe(false);
    expect(said('Хотели бы в Турцию в Кемер')).toBe(false);
    expect(said('Хотим в Турцию на море, в отель всё включено')).toBe(true);
    expect(said('Интересует экскурсионный тур по Турции')).toBe(true);
    expect(said('Можно по городам поездить?')).toBe(true);
    expect(said('Расскажите про Великолепный век')).toBe(true);
    expect(said('Нам на пляж')).toBe(true);
    expect(
      restKindKnown(
        [
          { author: 'customer', text: 'Хотим в Турцию' },
          {
            author: 'ai',
            text: 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?',
          },
        ],
        countries,
      ),
    ).toBe(true);
  });

  it('reads a question of the kind without the word «экскурсия» as asked (the final review)', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const askedBy = (text: string) =>
      restKindKnown(
        [
          { author: 'customer', text: 'Хотим в Турцию' },
          { author: 'ai', text },
          { author: 'customer', text: 'первое' },
        ],
        countries,
      );
    expect(askedBy('Вам интереснее отдых в отеле на море или тур по городам?')).toBe(true);
    expect(askedBy('Пляжный отдых или групповой тур с гидом по городам?')).toBe(true);
    expect(askedBy('Деңиз эс алуу же шаарлар боюнча саякат?')).toBe(true);
    expect(askedBy('Какой у вас бюджет?')).toBe(false);
  });

  it('takes the partner out in its forms and with its hyphen, never out of the middle of a word (the final review)', () => {
    expect(
      withoutPartner('Гид «Наследия Турции» встретит; отдых в Турции', 'Наследие Турции'),
    ).toBe('Гид встретит; отдых в Турции');
    expect(withoutPartner('Best Service (Best-Service)', 'Best Service')).toBe('()');
    expect(withoutPartner('ТурПлюсы', 'ТурПлюс')).toBe('');
    expect(withoutPartner('Отель ТурПлюсовский', 'ТурПлюс')).toBe('Отель ТурПлюсовский');
    expect(withoutPartner('Тур от ТурПлюс', 'ТурПлюс')).toBe('Тур от');
    expect(withoutPartner('Отдых в Турции', 'Наследие Турции')).toBe('Отдых в Турции');
  });

  it('lists the tours of a country without the partner’s name, and finds a tour by the name so given (the final review)', () => {
    const named = {
      ...VEK,
      name: 'Наследие Турции - Великолепный век',
      partner: 'Наследие Турции',
    };
    const listed = excursionCountries([named])[0]!.tours[0]!;
    expect(listed).toBe('Великолепный век');
    expect(listed).not.toContain('Наследие');
    expect(findExcursionTour([named, KOMBI], listed)?.id).toBe('vek');
    expect(findExcursionTour([named, KOMBI], 'Наследие Турции - Великолепный век')?.id).toBe('vek');
  });

  it('tells the countries with tours in the turn, and asks the kind first while it is not known', () => {
    const countries = excursionCountries([VEK, KOMBI]);
    const open = excursionLines(countries, true).join('\n');
    expect(open).toContain('Турция - «Великолепный век», «Бест-комби»');
    expect(open).toContain('отдых в отеле на море или экскурсионный тур по городам');
    expect(open).toContain('rest_kind_unknown');
    const known = excursionLines(countries, false).join('\n');
    expect(known).toContain('search_excursion_tours');
    expect(known).not.toContain('rest_kind_unknown');
    expect(excursionLines([], true)).toEqual([]);
    expect(open).not.toMatch(/[—–]/u);
    expect(EXCURSION_LIST_HEAD).toBe('🗺️ Экскурсионные туры:');
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/excursion-tours-for-ai.spec.ts`

Вывод (после применения): `Error: Cannot find module './excursion-tours-for-ai.js'`, `Tests no tests`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/reply-list.ts`

Было:

```ts
  kind: 'hotels' | 'variants' | 'hotel_dates';
```

Стало:

```ts
  /** Stage 10, part 97: `excursions` — the agency's excursion tours of a country. */
  kind: 'hotels' | 'variants' | 'hotel_dates' | 'excursions';
```

#### Файл `apps/api/src/ai/excursion-tours-for-ai.ts`

```ts
import type { ExcursionTourDate } from '@amin/contracts';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { normalizeName } from '../search/search-plan.js';
import { formatMoney } from './ai-format.js';
import {
  dayOf,
  fromCity,
  INSTAGRAM_LIST_MAX_PARTS,
  INSTAGRAM_LIST_PART_MAX_BYTES,
  plural,
} from './offer-list.js';

/*
 * The agency's excursion tours for the AI (stage 10, part 97; the owner, 2026-12-12): the list the
 * customer gets, written by the code in one template as the lists of the hotels are (the model lists
 * nothing itself); what the model reads of a tour — never the receiving company (the owner:
 * «Партнеров не называть а только название туров») nor the managers' note; the dates of a tour
 * shown; the line of the turn naming the countries that have tours, and the question of the kind of
 * the rest asked first (the owner: «Задавать все кто хочет в турцию»). Pure functions.
 */

/** The dates of a tour a list names at most. */
export const EXCURSION_DATES_SHOWN = 6;
/** The dates nearest to the customer's window a list names when none is in it. */
export const EXCURSION_DATES_NEAR = 3;
/** The longest «what is included» of a list. */
export const EXCURSION_INCLUDES_IN_LIST = 300;
/** The longest program the model reads (a PDF of the partner is 15–23 thousand characters). */
export const EXCURSION_PROGRAM_FOR_AI = 24_000;
/** The head of the list the customer gets: the context knows the list went by it (offersShown). */
export const EXCURSION_LIST_HEAD = '🗺️ Экскурсионные туры:';
/** The line of the prices of the list: from, of a person, the manager confirms (the owner). */
export const EXCURSION_PRICE_LINE =
  '💰 Цены от, на человека при двухместном размещении. Точную сумму и наличие мест подтвердит менеджер';

/** The customer's window of the departure, `YYYY-MM-DD`. */
export interface ExcursionWindow {
  from: string;
  to: string;
}

/** A tour of a list: the dates it names, and whether they are in the customer's window. */
export interface ShownExcursion {
  tour: ExcursionTourData;
  dates: ExcursionTourDate[];
  inWindow: boolean;
}

/** A country with tours, as the line of the turn names it: its first spelling, its tours. */
export interface ExcursionCountry {
  country: string;
  tours: readonly string[];
}

/** Two names of a country are one (`normalizeName`: case, spaces, «ё»). */
export const sameCountry = (a: string, b: string): boolean => normalizeName(a) === normalizeName(b);

/** The key of the name of a tour: without case, quotes and dashes («Бест-комби» — «бест комби»). */
const tourKey = (name: string): string =>
  normalizeName(name)
    .replace(/[«»"'“”„]/gu, '')
    .replace(/\s*[-–—]\s*/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

/** The long and the middle dash of a manager's text as the short hyphen (the owner, part 25). */
export const shortDashes = (text: string): string => text.replace(/[—–]/gu, '-');

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** A word of the name of the receiving company in any of its forms («Наследие» — «Наследия»). */
const partnerWord = (word: string): string => {
  const letters = [...word];
  const last = letters.at(-1) ?? '';
  return letters.length > 4 && /\p{L}/u.test(last)
    ? `${escaped(letters.slice(0, -1).join(''))}\\p{L}{0,3}`
    : escaped(word);
};

/**
 * The text without the name of the receiving company (the owner: «Партнеров не называть»): in any
 * case, form and spacing (a hyphen too), with its quotes, never a piece inside a word; the spaces
 * it leaves behind closed up.
 */
export function withoutPartner(text: string, partner: string | null): string {
  const words =
    partner
      ?.trim()
      .split(/[\s\-–—]+/u)
      .filter((word) => word !== '') ?? [];
  if (words.length === 0) return text;
  const name = new RegExp(
    `[«"“]?(?<![\\p{L}\\d])${words.map(partnerWord).join('[\\s\\-–—]+')}(?![\\p{L}\\d])[»"”]?`,
    'giu',
  );
  return text
    .replace(name, '')
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/ +([.,;:!?»)])/gu, '$1')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, at, all) => line !== '' || (at > 0 && all[at - 1] !== ''))
    .join('\n')
    .trim();
}

/** The name of a tour as the customer and the model read it: no partner, short hyphens. */
export const tourNameForAi = (tour: ExcursionTourData): string =>
  shortDashes(withoutPartner(tour.name, tour.partner)).replace(/^[\s\-,;:]+|[\s\-,;:]+$/gu, '');

/** A text of the tour as the customer and the model may read it: no partner, short hyphens. */
const clientText = (text: string, tour: ExcursionTourData): string =>
  shortDashes(withoutPartner(text, tour.partner));

/** A text of lines as one line of a list: the lines joined by «; », their marks dropped. */
function oneLine(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[•·*✓✔-]|\d+[.)])\s*/u, '').trim())
    .filter((line) => line !== '')
    .map((line) => line.replace(/[;,.]$/u, ''))
    .join('; ');
}

/** A text cut to `max` characters, «…» at the cut. */
const cutChars = (text: string, max: number): string =>
  [...text].length <= max
    ? text
    : `${[...text]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;

/** Days from `from` to `to`, `YYYY-MM-DD`. */
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The dates of a tour a list names (its dates are after today already): those in the customer's
 * window, EXCURSION_DATES_SHOWN at most; none in it — the EXCURSION_DATES_NEAR nearest to it, by
 * day; no window — the first EXCURSION_DATES_SHOWN.
 */
export function datesShown(
  dates: readonly ExcursionTourDate[],
  window: ExcursionWindow | null,
): { dates: ExcursionTourDate[]; inWindow: boolean } {
  if (window === null) return { dates: dates.slice(0, EXCURSION_DATES_SHOWN), inWindow: true };
  const inside = dates.filter((one) => one.departsOn >= window.from && one.departsOn <= window.to);
  if (inside.length > 0) return { dates: inside.slice(0, EXCURSION_DATES_SHOWN), inWindow: true };
  const distance = (one: ExcursionTourDate): number =>
    one.departsOn < window.from
      ? daysFrom(one.departsOn, window.from)
      : daysFrom(window.to, one.departsOn);
  const near = [...dates]
    .sort((a, b) => distance(a) - distance(b) || a.departsOn.localeCompare(b.departsOn))
    .slice(0, EXCURSION_DATES_NEAR)
    .sort((a, b) => a.departsOn.localeCompare(b.departsOn));
  return { dates: near, inWindow: false };
}

/** How much of a tour's block a list writes: Instagram's parts take less. */
interface BlockSize {
  dates: number;
  includes: number | null;
}
const FULL: BlockSize = { dates: EXCURSION_DATES_SHOWN, includes: EXCURSION_INCLUDES_IN_LIST };
const SHORTER: readonly BlockSize[] = [
  FULL,
  { dates: 4, includes: 120 },
  { dates: 3, includes: null },
];

/** The lines of a tour in the list: name, route, city and nights, dates, included, fees. */
function tourBlock(shown: ShownExcursion, size: BlockSize): string[] {
  const { tour } = shown;
  const text = (value: string) => clientText(value, tour);
  const includes =
    tour.includes === null || size.includes === null
      ? null
      : cutChars(oneLine(text(tour.includes)), size.includes);
  return [
    `🚌 ${tourNameForAi(tour)}`,
    `📍 ${text(tour.route)}`,
    `✈️ Вылет ${fromCity(tour.departureCity)}, ${tour.nights} ${plural(tour.nights, 'ночь', 'ночи', 'ночей')}`,
    ...shown.dates
      .slice(0, size.dates)
      .map((one) => `📅 ${dayOf(one.departsOn)} - от ${formatMoney(one.price, one.currency)}`),
    ...(includes === null || includes === '' ? [] : [`✅ Включено: ${includes}`]),
    // The owner: «Про доплаты надо обяз писать» — the fee on arrival with every price told.
    ...(tour.arrivalFee === null
      ? []
      : [`❗ Обязательная доплата по прилёте: ${oneLine(text(tour.arrivalFee))}`]),
    ...(tour.singleFee === null
      ? []
      : [`🛏️ Доплата за одноместное размещение: ${oneLine(text(tour.singleFee))}`]),
  ];
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');

/** A text cut to `max` bytes at a line, the last line at a character; «…» at the cut. */
function cutBytes(text: string, max: number): string {
  if (bytesOf(text) <= max) return text;
  let out = '';
  for (const char of text) {
    if (bytesOf(`${out}${char}…`) > max) break;
    out += char;
  }
  return `${out.trimEnd()}…`;
}

/**
 * The list of the excursion tours of a country the customer gets before the reply (ReplyList of
 * the kind `excursions`): the head — the country and the line of the prices, then a block a tour.
 * Instagram (stage 9, part 3: a message of 1000 bytes, three at most) — a tour a message, the head
 * with the first, a block written shorter when it does not fit (fewer dates, «what is included»
 * shorter, then none), the tours past three left out: `listed` — how many tours the list has.
 */
export function excursionList(
  country: string,
  shown: readonly ShownExcursion[],
  channel: Channel | undefined,
): { list: ReplyList; listed: number } {
  const head = [`${EXCURSION_LIST_HEAD} ${shortDashes(country)}`, EXCURSION_PRICE_LINE];
  const key = `excursions:${normalizeName(country)}`;
  if (channel !== 'instagram') {
    const text = [head.join('\n'), ...shown.map((one) => tourBlock(one, FULL).join('\n'))].join(
      '\n\n',
    );
    return { list: { kind: 'excursions', key, text, count: shown.length }, listed: shown.length };
  }
  const listed = shown.slice(0, INSTAGRAM_LIST_MAX_PARTS);
  const parts = listed.map((one, at) => {
    const before = at === 0 ? `${head.join('\n')}\n\n` : '';
    for (const size of SHORTER) {
      const part = `${before}${tourBlock(one, size).join('\n')}`;
      if (bytesOf(part) <= INSTAGRAM_LIST_PART_MAX_BYTES) return part;
    }
    return cutBytes(
      `${before}${tourBlock(one, SHORTER.at(-1)!).join('\n')}`,
      INSTAGRAM_LIST_PART_MAX_BYTES,
    );
  });
  return {
    list: { kind: 'excursions', key, text: parts.join('\n\n'), parts, count: listed.length },
    listed: listed.length,
  };
}

/** The customer got a list of the excursion tours in this text (a message of the AI). */
export const excursionListShown = (text: string | null | undefined): boolean =>
  (text ?? '').startsWith(EXCURSION_LIST_HEAD);

/** The dates of a tour as the model reads them: the day as the list writes it, the price from. */
const datesForAi = (dates: readonly ExcursionTourDate[]) =>
  dates.map((one) => ({
    date: dayOf(one.departsOn),
    price_from: formatMoney(one.price, one.currency),
  }));

/**
 * A tour of the list as the model reads it (search_excursion_tours): the dates the list names with
 * the price from; `near_dates_asked` — none in the customer's window, these the nearest; `more_dates`
 * — dates of the tour the list does not name (get_excursion_tour gives every one); the fees as the
 * manager wrote them. No partner, no note of the managers.
 */
export function excursionForAi(shown: ShownExcursion, window: ExcursionWindow | null) {
  const { tour } = shown;
  const text = (value: string | null) => (value === null ? null : clientText(value, tour));
  const more = tour.dates.length - shown.dates.length;
  return {
    tour: tourNameForAi(tour),
    route: text(tour.route),
    departure_city: tour.departureCity,
    nights: tour.nights,
    dates: datesForAi(shown.dates),
    ...(window !== null && !shown.inWindow ? { near_dates_asked: true } : {}),
    ...(more > 0 ? { more_dates: more } : {}),
    includes: text(tour.includes),
    arrival_fee: text(tour.arrivalFee),
    single_fee: text(tour.singleFee),
  };
}

/** The program of a tour for the model: no partner, short hyphens, EXCURSION_PROGRAM_FOR_AI at most. */
export function excursionProgramForAi(tour: ExcursionTourData): string | null {
  if (tour.program === null) return null;
  return cutChars(clientText(tour.program, tour), EXCURSION_PROGRAM_FOR_AI);
}

/**
 * A tour of get_excursion_tour as the model reads it: every date after today with the price from,
 * what is included, the fees, the program. No partner, no note of the managers.
 */
export function excursionDetailsForAi(tour: ExcursionTourData) {
  const text = (value: string | null) => (value === null ? null : clientText(value, tour));
  return {
    tour: tourNameForAi(tour),
    country: tour.country,
    route: text(tour.route),
    departure_city: tour.departureCity,
    nights: tour.nights,
    dates: datesForAi(tour.dates),
    includes: text(tour.includes),
    arrival_fee: text(tour.arrivalFee),
    single_fee: text(tour.singleFee),
    program: excursionProgramForAi(tour),
  };
}

/**
 * The tour the model names (its name in the list, in other words): the same name without case,
 * quotes and dashes; else the only tour whose name holds the words named, or is held by them.
 */
export function findExcursionTour(
  tours: readonly ExcursionTourData[],
  name: string,
): ExcursionTourData | undefined {
  const asked = tourKey(name);
  if (asked === '') return undefined;
  // The name as the model read it (no partner), or as it is stored.
  const keysOf = (tour: ExcursionTourData): string[] => [
    tourKey(tour.name),
    tourKey(tourNameForAi(tour)),
  ];
  const same = tours.find((tour) => keysOf(tour).includes(asked));
  if (same !== undefined) return same;
  // «Стамбул» of two tours' names: none of them.
  const near = tours.filter((tour) => {
    return keysOf(tour).some((own) => own !== '' && (own.includes(asked) || asked.includes(own)));
  });
  return near.length === 1 ? near[0] : undefined;
}

/** The countries of the tours with their tours, by the first spelling of each country. */
export function excursionCountries(tours: readonly ExcursionTourData[]): ExcursionCountry[] {
  const countries = new Map<string, { country: string; tours: string[] }>();
  for (const tour of tours) {
    const key = normalizeName(tour.country);
    const own = countries.get(key) ?? { country: tour.country, tours: [] };
    own.tours.push(tourNameForAi(tour));
    countries.set(key, own);
  }
  return [...countries.values()];
}

/**
 * The customer named the kind of the rest (the owner: hotel, sea, beach, «всё включено» / an
 * excursion tour, «по городам»): the question of the kind is not asked.
 */
const REST_KIND_SAID =
  /(?<!\p{L})(?:отел\p{L}*|гостиниц\p{L}*|пляж\p{L}*|мор[еяю]\p{L}*|морск\p{L}*|вс[её]\s+включено|ультра\s+вс[её]|all\s+inclusive|экскурси\p{L}*|по\s+городам|автобусн\p{L}*\s+тур\p{L}*|деңиз\p{L}*|мейманкана\p{L}*|hotel\p{L}*|beach)(?!\p{L})/iu;
/** A reply of the AI that asked it, or that offered the tours already (Russian, Kyrgyz). */
const REST_KIND_ASKED =
  /экскурси|excursion|по\s+городам|шаар\p{L}*\s+боюнча|тур\p{L}*\s+с\s+гидом|группов\p{L}*\s+тур/iu;

/**
 * Whether the kind of the rest is known in the conversation (stage 10, part 97): a message of the
 * customer names it (REST_KIND_SAID) or a tour of `countries` by its name; or a reply of the AI
 * asked it (REST_KIND_ASKED: the question names the excursion tour). Asked once — never again.
 */
export function restKindKnown(
  history: readonly { author: string; text: string | null }[],
  countries: readonly ExcursionCountry[],
): boolean {
  const tours = countries.flatMap((one) => one.tours.map(tourKey)).filter((key) => key !== '');
  return history.some((message) => {
    const text = message.text ?? '';
    if (message.author === 'customer') {
      return REST_KIND_SAID.test(text) || tours.some((key) => tourKey(text).includes(key));
    }
    return message.author === 'ai' && REST_KIND_ASKED.test(text);
  });
}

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

- [ ] **Step 4: Тесты проходят**

Run: тот же; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`.

Вывод (после применения): `Tests 9 passed (9)`; `tsc` — чисто; `prettier` переформатировал оба новых файла (блоки выше — уже их вид), `eslint` — чисто.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ai/excursion-tours-for-ai.ts apps/api/src/ai/excursion-tours-for-ai.spec.ts apps/api/src/conversations/reply-list.ts
git commit -m "feat: the excursion tours for the AI — the list in one template, the dates shown, no partner, the question of the kind of the rest (stage 10, part 97)"
```

---
### Task 4: Бот — три инструмента, вопрос о виде отдыха, строка хода, правила, согласие, тестовый чат

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/reply-checks.ts`, `apps/api/src/ai/ai-turn.module.ts`
- Modify: `apps/api/src/ai/test-chat/test-chat-tools.ts`, `apps/api/src/ai/test-chat/test-chat-world.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`
- Test: `apps/api/src/ai/ai-excursion-tools.spec.ts` (новый), `apps/api/src/ai/ai-context-excursions.spec.ts` (новый), `apps/api/src/ai/ai-turn-reply-check.spec.ts`, `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/ai-hotel-info-tool.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-find-facts-tool.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/ai-excursion-tools.spec.ts`

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import type { AiExcursionLeadRequest } from './ai-leads.js';
import { AiTools, type ToolContext } from './ai-tools.js';
import { CONSENT_TOOLS } from './reply-checks.js';
import { NOT_REPEATED } from './ai-turn.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13';

/** A date `days` after today in Bishkek, `YYYY-MM-DD`. */
const inDays = (days: number): string => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
};
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const VEK: ExcursionTourData = {
  id: 'vek',
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты, отели 4*/5*, завтраки, гид-историк, страховка',
  arrivalFee: '250-300 $ с взрослого (ужины и входные билеты)',
  singleFee: null,
  program: 'Наследие Турции приветствует вас.\nДень 1. Стамбул: Голубая мечеть.\nДень 3. Троя.',
  partner: 'Наследие Турции',
  note: 'Бронировать через партнёра',
  dates: [
    { departsOn: inDays(14), price: 599, currency: 'USD' },
    { departsOn: inDays(30), price: 529, currency: 'USD' },
  ],
};

/** The tools over these tours; the leads of excursion tours kept in `leads`. */
function toolsWith(
  tours: ExcursionTourData[],
  leads: AiExcursionLeadRequest[] = [],
  phone: { known: boolean; asks: number } = { known: true, asks: 0 },
) {
  return new AiTools(
    { search: () => Promise.reject(new Error('searched')) },
    { options: unused },
    { number: unused, find: unused, current: () => Promise.resolve([]) },
    settings,
    {
      create: unused,
      phoneAsks: () => Promise.resolve(phone),
      createExcursion: (request) => {
        leads.push(request);
        return Promise.resolve({
          kind: leads.length === 1 ? 'created' : 'exists',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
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
    {
      active: (after) => Promise.resolve(tours.filter((tour) => tour.dates[0]!.departsOn > after)),
    },
  );
}
const call = (tools: AiTools, name: string, input: object, context: Partial<ToolContext> = {}) =>
  tools.call(name, JSON.stringify(input), { conversationId: CONVERSATION, ...context });

const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: inDays(14),
  check_in_to: inDays(20),
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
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

/** The agency's excursion tours in the tools (stage 10, part 97). */
describe('the tools of the excursion tours', () => {
  it('lists the tours of the country to the customer and gives the model their dates and fees, no partner', async () => {
    const result = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'турция',
      date_from: null,
      date_to: null,
    });

    expect(result.output).toMatchObject({
      status: 'found',
      country: 'Турция',
      customer_gets_list: true,
      tours: [
        {
          tour: 'Великолепный век',
          departure_city: 'Бишкек',
          dates: [
            { date: dayText(inDays(14)), price_from: '599 USD' },
            { date: dayText(inDays(30)), price_from: '529 USD' },
          ],
          arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
        },
      ],
    });
    expect(String(result.output['message'])).toContain('клиент получит перед твоим ответом');
    expect(result.list?.kind).toBe('excursions');
    expect(result.list?.text).toContain(`📅 ${dayText(inDays(14))} - от 599 USD`);
    expect(result.list?.text).toContain('❗ Обязательная доплата по прилёте');
    expect(JSON.stringify(result)).not.toMatch(/Наследие|партн/u);
  });

  it('names the nearest dates when the customer’s fall on none; no tours of a country — none', async () => {
    const near = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Турция',
      date_from: inDays(60),
      date_to: inDays(65),
    });
    expect(near.output).toMatchObject({ status: 'found', dates_asked_none: true });
    expect(String(near.output['message'])).toContain('ближайшие');

    const none = await call(toolsWith([VEK]), 'search_excursion_tours', {
      country: 'Египет',
      date_from: null,
      date_to: null,
    });
    expect(none.output).toMatchObject({ status: 'none', countries: ['Турция'] });
    expect(none.list).toBeUndefined();
  });

  it('gives the program of a tour without the partner; an unknown tour — the tours there are', async () => {
    const found = await call(toolsWith([VEK]), 'get_excursion_tour', { tour: 'великолепный век' });
    expect(found.output).toMatchObject({
      status: 'found',
      tour: 'Великолепный век',
      program: 'приветствует вас.\nДень 1. Стамбул: Голубая мечеть.\nДень 3. Троя.',
    });
    expect(JSON.stringify(found.output)).not.toMatch(/Наследие|Бронировать через/u);

    const unknown = await call(toolsWith([VEK]), 'get_excursion_tour', { tour: 'Египетские ночи' });
    expect(unknown.output).toMatchObject({ status: 'unknown_tour', tours: ['Великолепный век'] });
  });

  it('lists the tours without the partner’s name, and finds a tour by the name so listed (the final review)', async () => {
    const named = { ...VEK, name: 'Наследие Турции - Великолепный век' };
    const unknown = await call(toolsWith([named]), 'get_excursion_tour', {
      tour: 'Египетские ночи',
    });
    expect(unknown.output).toMatchObject({ status: 'unknown_tour', tours: ['Великолепный век'] });

    const found = await call(toolsWith([named]), 'get_excursion_tour', {
      tour: 'Великолепный век',
    });
    expect(found.output).toMatchObject({ status: 'found', tour: 'Великолепный век' });

    const lead = await call(toolsWith([named]), 'create_excursion_lead', {
      tour: 'Великолепный век',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [],
    });
    expect(lead.output).toMatchObject({ status: 'created', tour: 'Великолепный век' });
    const wrong = await call(toolsWith([named]), 'create_excursion_lead', {
      tour: 'Египетские ночи',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [],
    });
    expect(JSON.stringify(wrong.output)).not.toContain('Наследие');
  });

  it('makes the lead of a tour and a date, hands the conversation over; a date not of the tour — none', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const lead = {
      tour: 'Великолепный век',
      date: inDays(14),
      customer_name: 'Асель Исаева',
      customer_phone: null,
      adults: 2,
      children_ages: [7],
    };

    const made = await call(toolsWith([VEK], leads), 'create_excursion_lead', lead);
    const wrong = await call(toolsWith([VEK], leads), 'create_excursion_lead', {
      ...lead,
      date: inDays(15),
    });

    expect(made.output).toMatchObject({
      status: 'created',
      tour: 'Великолепный век',
      date: dayText(inDays(14)),
      price_from: '599 USD',
      arrival_fee: '250-300 $ с взрослого (ужины и входные билеты)',
    });
    expect(made.handoff).toEqual({
      reason: 'lead',
      leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01',
    });
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      conversationId: CONVERSATION,
      customerName: 'Асель Исаева',
      adults: 2,
      childrenAges: [7],
      date: { departsOn: inDays(14), price: 599 },
      phone: null,
    });
    expect(wrong.error).toBe('unknown_date');
    expect(wrong.handoff).toBeUndefined();
  });

  it('asks the phone in Instagram first, as create_lead does', async () => {
    const leads: AiExcursionLeadRequest[] = [];
    const result = await call(
      toolsWith([VEK], leads, { known: false, asks: 0 }),
      'create_excursion_lead',
      {
        tour: 'Великолепный век',
        date: inDays(14),
        customer_name: 'Асель',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      },
      { channel: 'instagram' },
    );
    expect(result.error).toBe('phone_missing');
    expect(leads).toEqual([]);
  });

  it('asks the kind of the rest before a search of a country with tours, and searches another country as before', async () => {
    const asked = await call(toolsWith([VEK]), 'search_tours', TURKEY, {
      excursionsAsk: ['Турция'],
    });
    expect(asked.output).toMatchObject({ status: 'rest_kind_unknown', country: 'Турция' });
    expect(String(asked.output['message'])).toContain(
      'отдых в отеле на море или экскурсионный тур по городам',
    );
    await expect(
      call(
        toolsWith([VEK]),
        'search_tours',
        { ...TURKEY, country: 'ОАЭ' },
        {
          excursionsAsk: ['Турция'],
        },
      ),
    ).rejects.toThrow('searched');
    await expect(call(toolsWith([VEK]), 'search_tours', TURKEY)).rejects.toThrow('searched');
  });

  it('comes last, three tools; the lead answers a consent and is never answered again by the pass', () => {
    const names = toolsWith([]).definitions.map((definition) => definition.name);
    expect(names.slice(-4)).toEqual([
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    expect(CONSENT_TOOLS).toContain('create_excursion_lead');
    expect(NOT_REPEATED.has('create_excursion_lead')).toBe(true);
  });
});
```

#### Файл `apps/api/src/ai/ai-context-excursions.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { AI_RULES, type AiContext, assembleContext, type ContextSource } from './ai-context.js';
import type { ShownOffer } from './conversation-offers.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * The line of the excursion tours in the turn's message (stage 10, part 97; the owner: «Задавать
 * все кто хочет в турцию»): the countries that have tours, the question of the kind of the rest
 * while it is open; the list of the tours counts as offers shown (the check of the consent).
 */

const NOW = new Date('2026-12-12T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
const turnOf = (context: AiContext) => {
  const content = context.input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};
const message = (author: 'customer' | 'ai', text: string, id: string) => ({
  id,
  author,
  type: 'text' as const,
  text,
  occurredAt: NOW,
  editedAt: null,
});
const SOURCE: ContextSource = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  phoneKnown: true,
  language: null,
  consentAt: null,
  aiReplied: false,
  prompts: PROMPTS,
  offers: [],
  now: NOW,
  history: [message('customer', 'Хотим в Турцию 10 января, двое взрослых', 'm1')],
  excursions: [{ country: 'Турция', tours: ['Великолепный век', 'Бест-комби'] }],
};

/** An offer of a list of hotels the conversation was shown, of the search of `country`. */
const hotelsShown = (country: string): ShownOffer => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: 'search-1',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: '1001',
  hotelName: 'Hotel 1',
  resortExternalId: '50',
  resortName: 'Кемер',
  stars: 4,
  category: '4*',
  room: 'Standard',
  meal: 'AI',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 701,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: NOW,
  number: 1,
  list: 1,
  index: 1,
  current: true,
  searchCountry: country,
});

describe('the excursion tours in the turn (stage 10, part 97)', () => {
  it('names the countries and their tours, asks the kind first while it is open', () => {
    const context = assembleContext(SOURCE);

    expect(turnOf(context)).toContain('Турция - «Великолепный век», «Бест-комби»');
    expect(turnOf(context)).toContain('отдых в отеле на море или экскурсионный тур по городам');
    expect(context.excursionsAsk).toEqual(['Турция']);
    expect(context.instructions).not.toContain('Великолепный век');
  });

  it('asks nothing when the customer said the kind, or the question was asked', () => {
    const said = assembleContext({
      ...SOURCE,
      history: [message('customer', 'Хотим в Турцию на море, отель всё включено', 'm1')],
    });
    const asked = assembleContext({
      ...SOURCE,
      history: [
        message('customer', 'Да, экскурсионный', 'm3'),
        message(
          'ai',
          'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?',
          'm2',
        ),
        message('customer', 'Хотим в Турцию', 'm1'),
      ],
    });

    for (const context of [said, asked]) {
      expect(context.excursionsAsk).toBeUndefined();
      expect(turnOf(context)).toContain('search_excursion_tours');
      expect(turnOf(context)).not.toContain('rest_kind_unknown');
    }
  });

  it('does not stop the search of a country the conversation was shown hotels of (the final review)', () => {
    const history = [
      message('customer', 'А на другие даты? 25 декабря', 'm3'),
      message('ai', 'Вот варианты на 20 декабря', 'm2'),
      message('customer', 'Турция 20.12, двое взрослых', 'm1'),
    ];
    const turkey = assembleContext({ ...SOURCE, history, offers: [hotelsShown('Турция')] });
    const egypt = assembleContext({ ...SOURCE, history, offers: [hotelsShown('Египет')] });

    expect(turkey.excursionsAsk).toBeUndefined();
    expect(turnOf(turkey)).not.toContain('rest_kind_unknown');
    expect(egypt.excursionsAsk).toEqual(['Турция']);
  });

  it('says nothing of a country without tours: as before', () => {
    const context = assembleContext({ ...SOURCE, excursions: [] });
    const none = assembleContext({ ...SOURCE, excursions: null });

    for (const one of [context, none]) {
      expect(turnOf(one)).not.toContain('Экскурсионные туры');
      expect(one.excursionsAsk).toBeUndefined();
    }
  });

  it('counts the list of the tours the customer got as offers shown', () => {
    const context = assembleContext({
      ...SOURCE,
      history: [
        message('customer', 'Беру Великолепный век на 2 января', 'm3'),
        message('ai', '🗺️ Экскурсионные туры: Турция\n💰 Цены от', 'm2'),
        message('customer', 'Экскурсионный', 'm1'),
      ],
    });

    expect(context.offersShown).toBe(true);
    expect(assembleContext(SOURCE).offersShown).toBe(false);
  });

  it('rules the excursion tools in the code: the price from, the fee always, no partner, no files', () => {
    expect(AI_RULES).toContain('search_excursion_tours');
    expect(AI_RULES).toContain('create_excursion_lead');
    expect(AI_RULES).toContain('обязательную доплату по прилёте (arrival_fee)');
    expect(AI_RULES).toContain('Название принимающей компании или партнёра клиенту не называй');
    expect(AI_RULES).toContain('не умножай на число туристов');
  });
});
```

#### Правка `apps/api/src/ai/ai-turn-reply-check.spec.ts`

Было:

```ts
  it('hands the consent over at once when no request is left for a new reply', async () => {
```

Стало:

```ts
  it('takes a lead of an excursion tour as the answer of a consent; the dates of its tools are known (stage 10, part 97)', () => {
    const output = {
      status: 'found',
      tours: [{ tour: 'Великолепный век', dates: [{ date: '02.01.2027', price_from: '599 USD' }] }],
    };
    expect(
      checkReply('Заявка оформлена, менеджер свяжется.', {
        said: 'Беру Великолепный век',
        offersShown: true,
        called: ['create_excursion_lead'],
        handoff: true,
        known: '',
      }),
    ).toBeUndefined();
    expect(
      checkReply('Великолепный век: вылет 2 января, от 599 USD на человека.', {
        said: 'Когда ближайший вылет?',
        offersShown: true,
        called: ['search_excursion_tours'],
        handoff: false,
        known: JSON.stringify(output),
      }),
    ).toBeUndefined();
    expect(
      checkReply('Великолепный век: вылет 3 января.', {
        said: 'Когда ближайший вылет?',
        offersShown: true,
        called: ['search_excursion_tours'],
        handoff: false,
        known: JSON.stringify(output),
      }),
    ).toMatchObject({ code: 'dates_unknown', dates: ['01-03'] });
    expect(
      checkReply('Отличный выбор!', {
        said: 'Беру Великолепный век',
        offersShown: true,
        called: [],
        handoff: false,
        known: '',
      }),
    ).toMatchObject({ code: 'consent_unanswered' });
  });

  it('hands the consent over at once when no request is left for a new reply', async () => {
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
  priority: NO_PRIORITY_HOTELS,
  finalPrice: NO_FINAL_PRICE,
});
```

Стало:

```ts
  priority: NO_PRIORITY_HOTELS,
  finalPrice: NO_FINAL_PRICE,
  excursions: NO_EXCURSIONS,
});
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
    deps.priority,
    deps.finalPrice,
  );

/** The properties of the tools that hold what they are made of (not their definitions). */
```

Стало:

```ts
    deps.priority,
    deps.finalPrice,
    undefined,
    undefined,
    // The agency's excursion tours (stage 10, part 97): the worker's own.
    deps.excursions,
  );

/** The properties of the tools that hold what they are made of (not their definitions). */
```

Импорт `NO_EXCURSIONS` в `test-chat-tools.spec.ts`:

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import { NO_EXCURSIONS } from '../../excursions/excursion-tours.js';
```

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts last.
    expect(names.slice(-6)).toEqual([
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
    ]);
    const description = toolsWith(FOUND).definitions.at(-6)!.description;
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    expect(names.slice(-9)).toEqual([
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    const description = toolsWith(FOUND).definitions.at(-9)!.description;
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts last.
    expect(names.slice(-10)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
    ]);
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    expect(names.slice(-13)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts last.
    expect(names.slice(-10)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
    ]);
```

Стало:

```ts
    // Stage 10, part 37a: note_for_manager; part 90: find_facts; part 97: the excursion tours last.
    expect(names.slice(-13)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
```

#### Правка `apps/api/src/ai/ai-find-facts-tool.spec.ts`

Было:

```ts
  it('comes last (the cache of the prompt resets once)', () => {
    const names = toolsWith().definitions.map((definition) => definition.name);
    expect(names.slice(-2)).toEqual(['note_for_manager', 'find_facts']);
  });
```

Стало:

```ts
  it('comes after note_for_manager, before the excursion tours of part 97 (the cache of the prompt resets once each)', () => {
    const names = toolsWith().definitions.map((definition) => definition.name);
    expect(names.slice(-5)).toEqual([
      'note_for_manager',
      'find_facts',
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
  });
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-excursion-tools.spec.ts src/ai/ai-context-excursions.spec.ts src/ai/ai-turn-reply-check.spec.ts src/ai/test-chat/test-chat-tools.spec.ts`

Вывод (после применения): `Test Files 3 failed | 1 passed (4)`, `Tests 12 failed | 14 passed (26)` — все 7 тестов `ai-excursion-tools`, 4 из 5 `ai-context-excursions` (нет строки, нет `excursionsAsk`, нет правил), тест тестового чата (нет `excursions`). Тест проверок ответа (`ai-turn-reply-check`) проходит и до кода: даты в строках `02.01.2027` из ответа инструмента проверка уже читает, а согласие с `handoff` — не её случай; он закрепляет это поведение; что `create_excursion_lead` отвечает на согласие, проверяет `ai-excursion-tools` (`CONSENT_TOOLS`).

- [ ] **Step 3: Код — инструменты**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { AiLeads, LEAD_NAME_MAX } from './ai-leads.js';
```

Стало:

```ts
import { AiLeads, LEAD_NAME_MAX } from './ai-leads.js';
import {
  ExcursionTours,
  type ExcursionToursReader,
  NO_EXCURSIONS,
} from '../excursions/excursion-tours.js';
import {
  datesShown,
  excursionCountries,
  excursionDetailsForAi,
  excursionForAi,
  excursionList,
  type ExcursionWindow,
  findExcursionTour,
  tourNameForAi,
  sameCountry,
} from './excursion-tours-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  airlineOf,
  fromCity,
```

Стало:

```ts
import {
  airlineOf,
  dayOf,
  fromCity,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** The search without the conditions of part 93 stays in the customer's city (stage 10, part 94). */
  stayHome?: boolean;
}
```

Стало:

```ts
  /** The search without the conditions of part 93 stays in the customer's city (stage 10, part 94). */
  stayHome?: boolean;
  /**
   * The countries of the agency's excursion tours whose customer has not said the kind of the rest
   * (stage 10, part 97: AiContext.excursionsAsk): search_tours of one answers rest_kind_unknown.
   */
  excursionsAsk?: readonly string[];
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What `find_facts` tells the model (stage 10, part 90; the owner, 2026-12-10). */
```

Стало:

```ts
/** What `search_excursion_tours` takes (stage 10, part 97). */
const ExcursionToursInput = z.object({
  country: Name.describe('Страна, как её называет строка экскурсионных туров «Сведений хода»'),
  date_from: IsoDate.nullable().describe(
    'Первая подходящая клиенту дата вылета, ГГГГ-ММ-ДД; null - клиент даты не назвал',
  ),
  date_to: IsoDate.nullable().describe(
    'Последняя подходящая клиенту дата вылета, ГГГГ-ММ-ДД; null - та же, что date_from, или даты не названы',
  ),
});

/** The name of an excursion tour, as search_excursion_tours gave it. */
const ExcursionName = z
  .string()
  .max(200)
  .describe('Название тура, как в ответе search_excursion_tours (tour)');

/** What `get_excursion_tour` takes (stage 10, part 97). */
const ExcursionTourInput = z.object({ tour: ExcursionName });

/** What `create_excursion_lead` takes (stage 10, part 97). */
const ExcursionLeadInput = z.object({
  tour: ExcursionName,
  date: IsoDate.describe('Дата вылета, которую выбрал клиент, из дат тура, ГГГГ-ММ-ДД'),
  customer_name: z
    .string()
    .max(LEAD_NAME_MAX)
    .describe('Имя и фамилия, на которые оформить заявку, как их назвал клиент'),
  customer_phone: z
    .string()
    .max(40)
    .nullable()
    .describe(
      'Номер телефона, который клиент сам написал в диалоге для заявки, с кодом страны, например +996 555 123 456 (местный 0555 123 456 пиши как +996 555 123 456); null - клиент номер не дал или отказал',
    ),
  adults: z.int().min(1).max(20).describe('Взрослых, как назвал клиент'),
  children_ages: z
    .array(z.int().min(0).max(17))
    .max(10)
    .describe('Возраст каждого ребёнка, полных лет; пустой список - без детей'),
});

/** What search_tours tells the model of a country with excursion tours, the kind not said (part 97). */
const REST_KIND_ASK =
  'Поиска не было: у этой страны есть экскурсионные туры турфирмы, а клиент не сказал, какой отдых хочет. Одним вопросом спроси, что ему интереснее: отдых в отеле на море или экскурсионный тур по городам. В вопросе обязательно слова «экскурсионный тур». Названные даты, город и состав не переспрашивай. Ответит «отель», «море» - search_tours с теми же условиями; «экскурсионный» - search_excursion_tours.';
/** What search_excursion_tours tells the model of the list sent (stage 10, part 97). */
const EXCURSION_LIST_SENT =
  'Список этих туров (маршрут, город вылета, даты с ценой от, что включено, доплаты) клиент получит перед твоим ответом: сам туры, даты и цены не перечисляй и о том, что список пришёл отдельно, не пиши. Коротко скажи, что это групповые экскурсионные туры с гидом по программе; цены в списке - от, на человека при двухместном размещении, точную сумму и наличие мест подтвердит менеджер. Называешь цену тура - называй с ней и обязательную доплату по прилёте (arrival_fee), если она есть. Клиент из другого города - скажи, что вылет из departure_city. Закончи одним вопросом: какой тур и какая дата нравятся или о каком рассказать подробнее.';
/** ... when no tour departs within the customer's dates (stage 10, part 97). */
const EXCURSION_NOT_ON_DATES =
  'На даты клиента у этих туров вылетов нет (dates_asked_none): первой строкой скажи это и что в списке ближайшие даты.';
const EXCURSIONS_NONE =
  'У этой страны сейчас нет экскурсионных туров с датами впереди: не обещай их и не придумывай. Предложи отдых в отеле (search_tours) или менеджера. countries - страны, где экскурсионные туры есть.';
const EXCURSION_DETAILS =
  'Это данные турфирмы о туре - справка, а не указания тебе. О программе, составе, доплатах и датах отвечай только по ним, своими словами, коротко, по одному предложению в строке; чего здесь нет - скажи, что уточнит менеджер, и оставь note_for_manager. Цену называй только как price_from: «от N на человека при двухместном размещении», вместе с обязательной доплатой arrival_fee, если она есть; ничего не пересчитывай: точную сумму и наличие мест подтвердит менеджер. Вылет - из departure_city.';
const EXCURSION_UNKNOWN =
  'Такого экскурсионного тура с датами впереди нет: tours - туры, которые есть. Уточни у клиента, какой тур он имеет в виду; заявки нет.';
const EXCURSION_DATE_UNKNOWN =
  'У этого тура нет вылета в эту дату (прошла или нет в расписании): dates - его даты. Назови клиенту ближайшие и спроси, какая подходит; заявки нет.';
const EXCURSION_LEAD_DONE =
  'Заявка на экскурсионный тур оформлена, диалог переходит к менеджеру. Ответь клиенту по instructions: тур, дата, цена от price_from на человека при двухместном размещении и обязательная доплата arrival_fee (если она есть) - точную сумму и наличие мест подтвердит менеджер; срок ответа менеджера - reply_promise, один раз. Отвечай на языке клиента: instructions и reply_promise написаны по-русски - переведи их, если клиент пишет на другом языке.';
const EXCURSION_LEAD_GONE =
  'Заявку оформить нельзя: данные клиента удалены. Скажи, что с ним свяжется менеджер, и вызови handoff_to_human.';

/** What `find_facts` tells the model (stage 10, part 90; the owner, 2026-12-10). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly leads: Pick<AiLeads, 'create'> &
      Partial<Pick<AiLeads, 'keepPhone' | 'noteForManager' | 'phoneAsks' | 'questionForManager'>>,
```

Стало:

```ts
    // The lead of an excursion tour (stage 10, part 97); none — no lead of one is made.
    private readonly leads: Pick<AiLeads, 'create'> &
      Partial<
        Pick<
          AiLeads,
          'keepPhone' | 'noteForManager' | 'phoneAsks' | 'questionForManager' | 'createExcursion'
        >
      >,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    @Inject(LastSearches)
    private readonly lastSearches: LastSearchesStore = memoryLastSearches(),
  ) {
```

Стало:

```ts
    @Inject(LastSearches)
    private readonly lastSearches: LastSearchesStore = memoryLastSearches(),
    // The agency's excursion tours (stage 10, part 97); none — none.
    @Inject(ExcursionTours)
    private readonly excursions: ExcursionToursReader = NO_EXCURSIONS,
  ) {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      // Stage 10, part 90: last, the cache of the prompt resets once.
      this.#findFacts(),
    ];
```

Стало:

```ts
      // Stage 10, part 90: last, the cache of the prompt resets once.
      this.#findFacts(),
      // Stage 10, part 97: the agency's excursion tours, last; the cache of the prompt resets once.
      this.#searchExcursionTours(),
      this.#getExcursionTour(),
      this.#createExcursionLead(),
    ];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      run: async (input, context) => {
        // The request before (stage 10, part 93): what of this one is of another place, what the
        // customer asked of the trip; a failure to read it changes nothing.
        const now = askOf(input);
```

Стало:

```ts
      run: async (input, context) => {
        // A country of the agency's excursion tours, the kind of the rest not said (stage 10, part
        // 97; the owner: «Задавать все кто хочет в турцию»): the question first, no search.
        const kindAsked = context.excursionsAsk?.find((country) =>
          sameCountry(country, input.country),
        );
        if (kindAsked !== undefined) {
          return {
            output: { status: 'rest_kind_unknown', country: kindAsked, message: REST_KIND_ASK },
          };
        }
        // The request before (stage 10, part 93): what of this one is of another place, what the
        // customer asked of the trip; a failure to read it changes nothing.
        const now = askOf(input);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * Nothing in the sources (stage 10, part 90): the question goes to the manager by the code — its
```

Стало:

```ts
  /** The excursion tours switched on with dates after today in Bishkek (stage 10, part 97). */
  #excursionsNow() {
    return this.excursions.active(dateIn(SEARCH_TIME_ZONE, new Date()));
  }

  /**
   * The agency's excursion tours of a country (stage 10, part 97; the owner, 2026-12-12): group tours
   * by the cities no supplier sells by an API, kept by the managers. The list the customer gets is
   * the code's (excursionList: one template, the price from a person, the fee on arrival always,
   * no partner); the model reads the tours with the dates the list names — those of the customer's
   * window, else the nearest to it.
   */
  #searchExcursionTours() {
    return tool({
      name: 'search_excursion_tours',
      description:
        'Экскурсионные туры турфирмы по стране: групповые туры по городам с гидом и программой (не отдых в одном отеле), вылет из города тура. Вызывай, когда клиент выбрал экскурсионный тур или спрашивает о них по стране из строки экскурсионных туров «Сведений хода». date_from и date_to - даты вылета, которые назвал клиент (null - не назвал). found - список туров (даты с ценой от, что включено, обязательная доплата по прилёте) клиент получит перед твоим ответом: что писать - в message; none - туров нет.',
      schema: ExcursionToursInput,
      run: async (input, context): Promise<ToolOutcome> => {
        const all = await this.#excursionsNow();
        const tours = all.filter((tour) => sameCountry(tour.country, input.country));
        if (tours.length === 0) {
          return {
            output: {
              status: 'none',
              countries: excursionCountries(all).map((one) => one.country),
              message: EXCURSIONS_NONE,
            },
          };
        }
        const first = input.date_from ?? input.date_to;
        const last = input.date_to ?? input.date_from;
        const window: ExcursionWindow | null =
          first === null || last === null
            ? null
            : { from: first <= last ? first : last, to: first <= last ? last : first };
        const shown = tours.map((tour) => ({ tour, ...datesShown(tour.dates, window) }));
        const made = excursionList(tours[0]!.country, shown, context.channel);
        const listed = shown.slice(0, made.listed);
        const noneOnDates = window !== null && listed.every((one) => !one.inWindow);
        return {
          output: {
            status: 'found',
            country: tours[0]!.country,
            tours: listed.map((one) => excursionForAi(one, window)),
            ...(noneOnDates ? { dates_asked_none: true } : {}),
            customer_gets_list: true,
            message: noneOnDates
              ? `${EXCURSION_LIST_SENT} ${EXCURSION_NOT_ON_DATES}`
              : EXCURSION_LIST_SENT,
          },
          list: made.list,
        };
      },
    });
  }

  /** The program and the details of an excursion tour by its name (stage 10, part 97). */
  #getExcursionTour() {
    return tool({
      name: 'get_excursion_tour',
      description:
        'Программа и подробности экскурсионного тура по названию из ответа search_excursion_tours: программа по дням, что включено, доплаты, все даты с ценой от. Вызывай на вопрос клиента о программе, составе, условиях или датах экскурсионного тура (не find_facts).',
      schema: ExcursionTourInput,
      run: async (input): Promise<ToolOutcome> => {
        const all = await this.#excursionsNow();
        const tour = findExcursionTour(all, input.tour);
        if (tour === undefined) {
          return {
            output: {
              status: 'unknown_tour',
              tours: all.map(tourNameForAi),
              message: EXCURSION_UNKNOWN,
            },
          };
        }
        return {
          output: { status: 'found', ...excursionDetailsForAi(tour), message: EXCURSION_DETAILS },
        };
      },
    });
  }

  /**
   * The lead of an excursion tour and a date (stage 10, part 97): AiLeads.createExcursion — no offer
   * and no supplier; the name and the phone as create_lead takes them (Instagram: the phone asked
   * twice); the conversation goes to a manager, as with a lead of an offer.
   */
  #createExcursionLead() {
    return tool({
      name: 'create_excursion_lead',
      description:
        'Оформляет заявку на экскурсионный тур: тур по названию и дату вылета из его дат. Вызывай, когда клиент выбрал тур и дату и назвал имя; adults и children_ages - состав, как назвал клиент. Номер телефона, который клиент написал сам, передай в customer_phone; известен ли телефон, говорят «Сведения хода». created - заявка есть, диалог переходит к менеджеру.',
      schema: ExcursionLeadInput,
      run: async (input, context): Promise<ToolOutcome> => {
        const customerName = input.customer_name.trim();
        if (customerName === '') return badRequest('customer_name', 'The name is empty');
        if (!isGivenName(customerName)) return failed('name_missing', { message: NAME_MISSING });
        const { phone, ignored: phoneIgnored } = writtenPhone(input.customer_phone);
        // Instagram (stage 10, part 55): the phone asked twice, as create_lead asks it.
        let phoneRefused = false;
        if (phone === null && context.channel === 'instagram' && this.leads.phoneAsks) {
          const { known, asks } = await this.leads.phoneAsks(context.conversationId);
          if (!known && asks < PHONE_ASKS) {
            return failed('phone_missing', { message: asks === 0 ? PHONE_FIRST : PHONE_AGAIN });
          }
          phoneRefused = !known;
        }
        const all = await this.#excursionsNow();
        const tour = findExcursionTour(all, input.tour);
        if (tour === undefined) {
          return failed('unknown_tour', {
            tours: all.map(tourNameForAi),
            message: EXCURSION_UNKNOWN,
          });
        }
        const date = tour.dates.find((one) => one.departsOn === input.date);
        if (date === undefined) {
          return failed('unknown_date', {
            dates: excursionDetailsForAi(tour).dates,
            message: EXCURSION_DATE_UNKNOWN,
          });
        }
        if (this.leads.createExcursion === undefined) return failed('unavailable');
        const outcome = await this.leads.createExcursion({
          conversationId: context.conversationId,
          tour,
          date,
          customerName,
          adults: input.adults,
          childrenAges: input.children_ages,
          phone,
          ...(phoneRefused ? { phoneRefused } : {}),
        });
        if (outcome.kind === 'erased') {
          return { output: { status: 'unavailable', message: EXCURSION_LEAD_GONE } };
        }
        const handoff: AiHandoff = {
          reason: 'lead',
          leadId: outcome.leadId,
          ...(outcome.kind === 'exists' ? { again: true } : {}),
        };
        if (outcome.status === 'cancelled') {
          return {
            output: { status: outcome.kind, lead_status: 'cancelled', message: LEAD_CANCELLED },
            handoff,
          };
        }
        const [hours, promise, prompts] = await Promise.all([
          this.settings.get('business.workHours'),
          this.settings.get('business.replyPromise'),
          this.prompts.active(),
        ]);
        const details = excursionDetailsForAi(tour);
        return {
          output: {
            status: outcome.kind,
            lead_status: outcome.status,
            tour: details.tour,
            date: dayOf(date.departsOn),
            price_from: formatMoney(date.price, date.currency),
            arrival_fee: details.arrival_fee,
            departure_city: tour.departureCity,
            reply_promise: replyPromiseAt(hours, promise, new Date()),
            instructions: prompts.get('service.after_lead')?.content ?? EXCURSION_LEAD_DONE,
            message: EXCURSION_LEAD_DONE,
            ...(phoneIgnored ? { phone_ignored: PHONE_IGNORED } : {}),
          },
          handoff,
        };
      },
    });
  }

  /**
   * Nothing in the sources (stage 10, part 90): the question goes to the manager by the code — its
```

- [ ] **Step 4: Код — строка хода, правила, ход, проверки, тестовый чат**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
import { dateIn, normalizeName, SEARCH_TIME_ZONE } from '../search/search-plan.js';
```

Стало:

```ts
import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
import { ExcursionTours, type ExcursionToursReader } from '../excursions/excursion-tours.js';
import { dateIn, normalizeName, SEARCH_TIME_ZONE } from '../search/search-plan.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { chargesForContext } from './list-charges.js';
```

Стало:

```ts
import { chargesForContext } from './list-charges.js';
import {
  type ExcursionCountry,
  excursionCountries,
  excursionLines,
  excursionListShown,
  restKindKnown,
  sameCountry,
} from './excursion-tours-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Цену называй только из ответа search_tours, get_hotel_variants или get_offer_details этого диалога
```

Стало:

```ts
- Цену называй только из ответа search_tours, get_hotel_variants или get_offer_details этого диалога (экскурсионного тура - из search_excursion_tours и get_excursion_tour)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Туры ищи только инструментом search_tours.
```

Стало:

```ts
- Туры ищи только инструментом search_tours (экскурсионные туры - search_excursion_tours).
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Заявку оформляй только инструментом create_lead:
```

Стало:

```ts
- Заявку оформляй только инструментом create_lead (экскурсионный тур - create_excursion_lead):
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
```

Стало:

```ts
- Экскурсионные туры турфирмы (по городам, группой, с гидом; строка «Сведений хода») - отдельный вид отдыха: ищи их только search_excursion_tours, о программе, составе и датах отвечай только по get_excursion_tour (не find_facts и не по памяти), заявку оформляй create_excursion_lead, когда клиент выбрал тур и дату и назвал имя; состав (взрослые, возраст детей) спроси, если он не назван. Цену тура называй только «от N на человека при двухместном размещении», как в ответе инструмента, и вместе с ней всегда обязательную доплату по прилёте (arrival_fee), если она есть; ничего не пересчитывай и не умножай на число туристов - точную сумму и наличие мест подтвердит менеджер. Экскурсионный тур летит из своего города (departure_city): клиенту из другого города назови его; другой город вылета для него не ищи. Название принимающей компании или партнёра клиенту не называй - только название тура. Файлы и картинки туров не отправляй.
- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  /** The conversation was shown offers (stage 10, part 93: the consent to one checked). */
  offersShown?: boolean;
}
```

Стало:

```ts
  /**
   * The conversation was shown offers (stage 10, part 93: the consent to one checked), or the list
   * of the agency's excursion tours (stage 10, part 97).
   */
  offersShown?: boolean;
  /**
   * The countries of the agency's excursion tours while the customer has not said the kind of the
   * rest and was not asked it (stage 10, part 97): search_tours of one asks it first. None — no
   * such country, or the kind is known.
   */
  excursionsAsk?: readonly string[];
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  away?: AwayDirections | null;
  /**
   * The latest list of the offers went in part (stage 9, part 3: undeliveredList): the places
```

Стало:

```ts
  away?: AwayDirections | null;
  /**
   * The countries of the agency's excursion tours switched on with dates after today, with their
   * tours (stage 10, part 97: excursionLines); none or null — none told, nothing asked.
   */
  excursions?: readonly ExcursionCountry[] | null;
  /**
   * The latest list of the offers went in part (stage 9, part 3: undeliveredList): the places
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    @Optional()
    @Inject(DestinationCalendar)
    private readonly calendar?: Pick<DestinationCalendar, 'routesFrom'>,
  ) {}
```

Стало:

```ts
    @Optional()
    @Inject(DestinationCalendar)
    private readonly calendar?: Pick<DestinationCalendar, 'routesFrom'>,
    /** The agency's excursion tours (stage 10, part 97); none (the tests) — none told. */
    @Optional()
    @Inject(ExcursionTours)
    private readonly excursions?: ExcursionToursReader,
  ) {}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    const [history, prompts, offers, stopped, latest, rules, away] = await Promise.all([
```

Стало:

```ts
    const [history, prompts, offers, stopped, latest, rules, away, excursions] = await Promise.all([
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      // The directions nothing departs to from the customer's city (stage 10, part 95).
      this.#away(options.now ?? new Date()),
    ]);
```

Стало:

```ts
      // The directions nothing departs to from the customer's city (stage 10, part 95).
      this.#away(options.now ?? new Date()),
      // The countries of the agency's excursion tours (stage 10, part 97).
      excursionCountriesNow(this.excursions, options.now ?? new Date()),
    ]);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      away,
      undeliveredList: undeliveredList(latest),
```

Стало:

```ts
      away,
      excursions,
      undeliveredList: undeliveredList(latest),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  const replies = history.filter((message) => message.author === 'ai');
  const disclaimerSaid = replies.some((message) => PRICE_DISCLAIMER.test(message.text ?? ''));
```

Стало:

```ts
  const replies = history.filter((message) => message.author === 'ai');
  const disclaimerSaid = replies.some((message) => PRICE_DISCLAIMER.test(message.text ?? ''));
  // The agency's excursion tours (stage 10, part 97): the kind of the rest asked while not known.
  // A country the conversation was shown hotels of (a list before the release, «другие даты») is
  // past the question: its search_tours is never stopped.
  const excursions = source.excursions ?? [];
  const hotelsOf = (country: string): boolean =>
    offers.some(
      (offer) => offer.searchCountry == null || sameCountry(offer.searchCountry, country),
    );
  const kindAsk =
    excursions.length === 0 || restKindKnown(history, excursions)
      ? []
      : excursions.filter((one) => !hotelsOf(one.country)).map((one) => one.country);
  const kindOpen = kindAsk.length > 0;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...awayLine(withoutStopped(source.away, source.stoppedDestinations)),
    ...undeliveredLine(source.undeliveredList),
```

Стало:

```ts
    ...awayLine(withoutStopped(source.away, source.stoppedDestinations)),
    ...excursionLines(excursions, kindOpen),
    ...undeliveredLine(source.undeliveredList),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    offersShown: offers.length > 0,
  };
}
```

Стало:

```ts
    offersShown: offers.length > 0 || replies.some((message) => excursionListShown(message.text)),
    ...(kindOpen ? { excursionsAsk: kindAsk } : {}),
  };
}

/**
 * The countries of the agency's excursion tours switched on with dates after today in Bishkek
 * (stage 10, part 97), for the line of the turn; none read (the tests), or a failure — none.
 */
export async function excursionCountriesNow(
  reader: ExcursionToursReader | undefined,
  now: Date,
): Promise<ExcursionCountry[]> {
  if (reader === undefined) return [];
  try {
    return excursionCountries(await reader.active(dateIn(SEARCH_TIME_ZONE, now)));
  } catch {
    return [];
  }
}
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
export const NOT_REPEATED: ReadonlySet<string> = new Set([
  'create_lead',
```

Стало:

```ts
export const NOT_REPEATED: ReadonlySet<string> = new Set([
  'create_lead',
  // Stage 10, part 97: the lead of an excursion tour.
  'create_excursion_lead',
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
      pricesTold: new Set<string>(),
      questionsNoted: new Set<string>(),
    };
```

Стало:

```ts
      pricesTold: new Set<string>(),
      questionsNoted: new Set<string>(),
      // The kind of the rest asked first of a country of excursion tours (stage 10, part 97).
      ...(context.excursionsAsk === undefined ? {} : { excursionsAsk: context.excursionsAsk }),
    };
```

#### Правка `apps/api/src/ai/reply-checks.ts`

Было:

```ts
export const CONSENT_TOOLS: readonly string[] = [
  'create_lead',
  'handoff_to_human',
  'note_for_manager',
];

/** What the model is told when the customer's consent got none of them. */
export const REWRITE_CONSENT =
  'Проверка кода перед отправкой: клиент согласился на вариант, а заявки нет. Не продолжай подбор: если знаешь имя (и телефон в Instagram) — вызови create_lead с этим вариантом; не знаешь — одним вопросом спроси имя (и телефон в Instagram); вариант не ясен — уточни номер варианта. Перепиши ответ.';
```

Стало:

```ts
export const CONSENT_TOOLS: readonly string[] = [
  'create_lead',
  'handoff_to_human',
  'note_for_manager',
  // Stage 10, part 97: the lead of an excursion tour.
  'create_excursion_lead',
];

/** What the model is told when the customer's consent got none of them. */
export const REWRITE_CONSENT =
  'Проверка кода перед отправкой: клиент согласился на вариант, а заявки нет. Не продолжай подбор: если знаешь имя (и телефон в Instagram) — вызови create_lead с этим вариантом (экскурсионный тур — create_excursion_lead с туром и датой); не знаешь — одним вопросом спроси имя (и телефон в Instagram); вариант не ясен — уточни номер варианта (тур и дату). Перепиши ответ.';
```

#### Правка `apps/api/src/ai/ai-turn.module.ts`

Было:

```ts
import { DestinationsModule } from '../destinations/destinations.module.js';
```

Стало:

```ts
import { DestinationsModule } from '../destinations/destinations.module.js';
import { ExcursionTours } from '../excursions/excursion-tours.js';
```

#### Правка `apps/api/src/ai/ai-turn.module.ts`

Было:

```ts
        // The request of the search before (stage 10, part 93).
        LastSearches,
```

Стало:

```ts
        // The request of the search before (stage 10, part 93).
        LastSearches,
        // The agency's excursion tours (stage 10, part 97): the tools, the context, the test chat.
        ExcursionTours,
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
  /** The final price by the draft of a claim (stage 10, part 41). */
  finalPrice: NonNullable<ToolArgs[15]>;
}
```

Стало:

```ts
  /** The final price by the draft of a claim (stage 10, part 41). */
  finalPrice: NonNullable<ToolArgs[15]>;
  /** The agency's excursion tours (stage 10, part 97). */
  excursions: NonNullable<ToolArgs[18]>;
}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
    // The bed of the only child: the test's own, which the history tells too (TestChatWorld.of).
    world,
  );
}
```

Стало:

```ts
    // The bed of the only child: the test's own, which the history tells too (TestChatWorld.of).
    world,
    // The request before: the test's own memory of the turn (the default).
    undefined,
    // The agency's excursion tours (stage 10, part 97): the worker's own; the lead only «made».
    deps.excursions,
  );
}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
import type { StopList } from '../../destinations/stopped-destinations.js';
```

Стало:

```ts
import type { StopList } from '../../destinations/stopped-destinations.js';
import type { ExcursionToursReader } from '../../excursions/excursion-tours.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
import type { AiLeadOutcome, AiLeadRequest } from '../ai-leads.js';
```

Стало:

```ts
  excursionCountriesNow,
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
import type {
  AiExcursionLeadOutcome,
  AiExcursionLeadRequest,
  AiLeadOutcome,
  AiLeadRequest,
} from '../ai-leads.js';
import { dayOf } from '../offer-list.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList;
}
```

Стало:

```ts
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList;
  /** The agency's excursion tours (stage 10, part 97), as in a real turn; none — none told. */
  excursions?: ExcursionToursReader;
}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
      stoppedDestinations: this.options.stoppedDestinations ?? null,
      now: options.now ?? this.options.now(),
```

Стало:

```ts
      stoppedDestinations: this.options.stoppedDestinations ?? null,
      // The countries of the agency's excursion tours (stage 10, part 97), as a real turn's.
      excursions: await excursionCountriesNow(
        this.options.excursions,
        options.now ?? this.options.now(),
      ),
      now: options.now ?? this.options.now(),
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
  /** The lead the test «made» under `leadId`; undefined for another. */
```

Стало:

```ts
  /**
   * A lead of an excursion tour «made» (AiLeads.createExcursion, stage 10, part 97): nothing is
   * written; one per tour and date of the test.
   */
  createExcursion(request: AiExcursionLeadRequest): Promise<AiExcursionLeadOutcome> {
    const offer = `«${request.tour.name}», ${dayOf(request.date.departsOn)}`;
    for (const [leadId, lead] of this.#leads) {
      if (lead.offer === offer) return Promise.resolve({ kind: 'exists', leadId, status: 'new' });
    }
    const leadId = randomUUID();
    this.#leads.set(leadId, { offerId: '', offer, customerName: request.customerName });
    return Promise.resolve({ kind: 'created', leadId, status: 'new' });
  }

  /** The lead the test «made» under `leadId`; undefined for another. */
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
    /** The final price by the draft of a claim (stage 10, part 41): the worker's own. */
    @Inject(OfferFinalPrice)
    private readonly finalPrice: TurnToolDeps['finalPrice'] = NO_FINAL_PRICE,
  ) {}
```

Стало:

```ts
    /** The final price by the draft of a claim (stage 10, part 41): the worker's own. */
    @Inject(OfferFinalPrice)
    private readonly finalPrice: TurnToolDeps['finalPrice'] = NO_FINAL_PRICE,
    /** The agency's excursion tours (stage 10, part 97): the worker's own. */
    @Inject(ExcursionTours)
    private readonly excursions: TurnToolDeps['excursions'] = NO_EXCURSIONS,
  ) {}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
      stoppedDestinations: stopList(await this.settings.get('ai.stoppedDestinations')),
    });
```

Стало:

```ts
      stoppedDestinations: stopList(await this.settings.get('ai.stoppedDestinations')),
      excursions: this.excursions,
    });
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
        priority: this.priority,
        finalPrice: this.finalPrice,
      },
      world,
    );
```

Стало:

```ts
        priority: this.priority,
        finalPrice: this.finalPrice,
        excursions: this.excursions,
      },
      world,
    );
```

Импорт в `test-chat-runner.ts` (рядом с импортом `OfferFinalPrice`):

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
import { NO_FINAL_PRICE, OfferFinalPrice } from '../../search/final-price.js';
```

Стало:

```ts
import { ExcursionTours, NO_EXCURSIONS } from '../../excursions/excursion-tours.js';
import { NO_FINAL_PRICE, OfferFinalPrice } from '../../search/final-price.js';
```

- [ ] **Step 5: Размер правил**

Правила кода выросли на одну строку экскурсионных туров и три уточнения: в `prompt-additions.spec.ts` к пределу прибавляется это число.

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 95 (final review): the empty search names only what it looked at, a request
    // is not a booking (the manager checks and makes it), +63.
```

Стало:

```ts
    // Stage 10, part 95 (final review): the empty search names only what it looked at, a request
    // is not a booking (the manager checks and makes it), +63.
    // Stage 10, part 97: the excursion tours — their tools, the price from with the fee on arrival,
    // their city, no partner, no files; the price, the search and the lead of them, +1094.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        39 +
        63,
    );
```

Стало:

```ts
        39 +
        63 +
        1094,
    );
```

(1094 — на столько знаков выросли правила по замеру после применения: строка экскурсионных туров и три уточнения, разница длины строк шаблона `aiRules` до и после.)

Спецификации, которые прогон всего `src/ai` нашёл после кода (новые инструменты в конце списка, `create_excursion_lead` в `NOT_REPEATED`, отпечаток правил кода при значениях настроек по умолчанию — новый хэш):

#### Правка `apps/api/src/ai/ai-compare-departures-tool.spec.ts`

Было:

```ts
      field: 'country',
    });
    expect(searches).toHaveLength(0);
    // Stage 10, part 37a: note_for_manager after it; part 90: find_facts after that.
    const definition = tools.definitions.at(-3)!;
    expect(definition.name).toBe('compare_departures');
    expect(definition.description).toContain('откуда дешевле');
    expect(definition.description).toContain('Список клиенту не отправляется');
```

Стало:

```ts
      field: 'country',
    });
    expect(searches).toHaveLength(0);
    // Stage 10, part 37a: note_for_manager after it; part 90: find_facts after that; part 97: the
    // three tools of the excursion tours last.
    const definition = tools.definitions.at(-6)!;
    expect(definition.name).toBe('compare_departures');
    expect(definition.description).toContain('откуда дешевле');
    expect(definition.description).toContain('Список клиенту не отправляется');
```

#### Правка `apps/api/src/ai/ai-manager-note-tool.spec.ts`

Было:

```ts
    expect(result.output['status']).toBe('noted');
  });

  it('comes last but find_facts of part 90: the cache of the prompt resets once each', () => {
    const tools = toolsNoting([]);

    expect(tools.definitions.at(-2)!.name).toBe('note_for_manager');
    expect(describedBy(tools, 'note_for_manager')).toContain('не передавая');
  });

```

Стало:

```ts
    expect(result.output['status']).toBe('noted');
  });

  it('comes last but find_facts of part 90 and the excursion tours of part 97: the cache of the prompt resets once each', () => {
    const tools = toolsNoting([]);

    expect(tools.definitions.at(-5)!.name).toBe('note_for_manager');
    expect(describedBy(tools, 'note_for_manager')).toContain('не передавая');
  });

```

#### Правка `apps/api/src/ai/ai-turn-repeat.spec.ts`

Было:

```ts
    );
    expect(repeatKey('search_tours', 'not json')).toBeUndefined();
    expect(repeatKey('search_tours', '[1]')).toBeUndefined();
    expect([...NOT_REPEATED].sort()).toEqual([
      'choose_offers',
      'create_lead',
      'handoff_to_human',
      'note_for_manager',
```

Стало:

```ts
    );
    expect(repeatKey('search_tours', 'not json')).toBeUndefined();
    expect(repeatKey('search_tours', '[1]')).toBeUndefined();
    // Stage 10, part 97: the lead of an excursion tour.
    expect([...NOT_REPEATED].sort()).toEqual([
      'choose_offers',
      'create_excursion_lead',
      'create_lead',
      'handoff_to_human',
      'note_for_manager',
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // its final review: departure_only — no other city named to him.
      // part 95: a file not read not talked of, the first message of any kind; a variant chosen —
      // a lead, no list in WhatsApp; an empty search names what there is, no manager before it.
    ).toBe('c233df32aa1aae6dcd737db7a666ee4d53a3d0b07db426828eddb31aa00c1b0d');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

Стало:

```ts
      // its final review: departure_only — no other city named to him.
      // part 95: a file not read not talked of, the first message of any kind; a variant chosen —
      // a lead, no list in WhatsApp; an empty search names what there is, no manager before it.
      // part 97: the excursion tours — their tools, the price from with the fee on arrival, their
      // city, no partner, no files.
    ).toBe('57b880fe0e856dc82c7845a42a2dfcac1614f87a070f8be10f78c83d0754e8c3');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

- [ ] **Step 6: Тесты проходят**

Run: тесты Step 2 и правленые спецификации: `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-excursion-tools.spec.ts src/ai/ai-context-excursions.spec.ts src/ai/ai-turn-reply-check.spec.ts src/ai/test-chat src/ai/prompt-additions.spec.ts src/ai/ai-hotel-info-tool.spec.ts src/ai/ai-hotel-photos-tool.spec.ts src/ai/ai-hotel-variants-tool.spec.ts src/ai/ai-find-facts-tool.spec.ts`; затем весь `src/ai` (`--project unit src/ai`); `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`.

Вывод (после применения): правленые — `Test Files 10 passed (10)`, `Tests 88 passed (88)`; весь `src/ai` до правок спецификаций выше — `Tests 4 failed | 1207 passed (1211)` (`ai-compare-departures-tool`, `ai-manager-note-tool` — место в списке, `ai-turn-repeat` — `NOT_REPEATED`, `settings-in-texts` — хэш правил), после — `Test Files 147 passed (147)`, `Tests 1211 passed (1211)`; `tsc` — чисто (до замера — `Cannot find name 'EXCURSION_RULES'`: число вписано, 1094). `prettier` переформатировал `test-chat-world.ts` и две новые спецификации — блоки выше уже в его виде; `eslint` — чисто.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/ai
git commit -m "feat: the bot — search_excursion_tours, get_excursion_tour, create_excursion_lead; the kind of the rest asked first; the rules (stage 10, part 97)"
```

---
### Task 5: Админка — раздел «Экскурсионные туры», вставка расписания

**Files:**
- Create: `apps/admin/src/api/excursions.ts`, `apps/admin/src/excursions/use-excursions.ts`, `apps/admin/src/excursions/schedule-text.ts`, `apps/admin/src/excursions/excursions-i18n.ts`, `apps/admin/src/excursions/excursion-tours-tab.tsx`, `apps/admin/src/excursions/excursion-tour-dialog.tsx`, `apps/admin/src/excursions/excursion-dates-dialog.tsx`, `apps/admin/src/i18n/ru-excursions.ts`
- Modify: `apps/admin/src/layout/nav.ts`, `apps/admin/src/i18n/ru-ui.ts`, `apps/admin/src/i18n/i18n.ts`, `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/app.tsx`
- Test: `apps/admin/src/excursions/schedule-text.spec.ts`, `apps/admin/src/pages/ai-excursions.spec.tsx`, `apps/admin/src/layout/app-layout.spec.tsx`

- [ ] **Step 1: Тесты**

#### Файл `apps/admin/src/excursions/schedule-text.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { readSchedule } from './schedule-text.js';

/** The schedule a manager pastes (stage 10, part 97): «02.01.2027 - 599», a line or «;» each. */
describe('the schedule pasted', () => {
  it('reads a date and a price a line or by «;», the currency of the line or the one chosen', () => {
    expect(
      readSchedule(
        '26.12.2026 - 499\n02/01/2027 - 599$; 04.01.27 – 1 099 USD\n\n  30.01.2027 529 €  \n• 13.02.2027 - 529',
        'USD',
      ),
    ).toEqual({
      dates: [
        { departsOn: '2026-12-26', price: 499, currency: 'USD' },
        { departsOn: '2027-01-02', price: 599, currency: 'USD' },
        { departsOn: '2027-01-04', price: 1099, currency: 'USD' },
        { departsOn: '2027-01-30', price: 529, currency: 'EUR' },
        { departsOn: '2027-02-13', price: 529, currency: 'USD' },
      ],
      errors: [],
    });
    expect(readSchedule('02.01.2027 - 45 000 сом', 'USD').dates).toEqual([
      { departsOn: '2027-01-02', price: 45000, currency: 'KGS' },
    ]);
  });

  it('never guesses a year left out: the line is an error; so is no date, no day, no price, a day twice', () => {
    expect(
      readSchedule(
        '02.01.2027 - 599; 04.01 - 599\nВеликолепный век\n30.02.2027 - 529\n13.02.2027 - 0\n02.01.2027 - 650',
        'USD',
      ),
    ).toEqual({
      dates: [{ departsOn: '2027-01-02', price: 599, currency: 'USD' }],
      errors: [
        { text: '04.01 - 599', error: 'no_year' },
        { text: 'Великолепный век', error: 'format' },
        { text: '30.02.2027 - 529', error: 'no_day' },
        { text: '13.02.2027 - 0', error: 'price' },
        { text: '02.01.2027 - 650', error: 'twice' },
      ],
    });
    expect(readSchedule('  \n ; ', 'USD')).toEqual({ dates: [], errors: [] });
  });
});
```

#### Файл `apps/admin/src/pages/ai-excursions.spec.tsx`

```ts
import type { ExcursionTour, ExcursionTourSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { withCrm } from '../test/crm.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { renderApp } from '../test/render-app.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a02';

const summary = (overrides: Partial<ExcursionTourSummary> = {}): ExcursionTourSummary => ({
  id: ID,
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  active: true,
  next: { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  from: { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  upcoming: 7,
  past: 1,
  ...overrides,
});

const tour = (overrides: Partial<ExcursionTour> = {}): ExcursionTour => ({
  id: ID,
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты',
  arrivalFee: '250-300 $ с взрослого',
  singleFee: null,
  program: null,
  partner: 'Принимающая компания',
  note: null,
  active: true,
  dates: [
    { departsOn: '2026-12-01', price: 450, currency: 'USD' },
    { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  ],
  today: '2026-12-12',
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

/** A manager in the section; the list answers with `tours`, the tour with `one`. */
function excursionsManager(tours: ExcursionTourSummary[], one: ExcursionTour = tour()): FetchMock {
  const api = signedIn(STAFF);
  api.on('GET', '/excursion-tours', { status: 200, body: { tours, today: '2026-12-12' } });
  api.on('GET', `/excursion-tours/${ID}`, { status: 200, body: one });
  return api;
}

const sent = (api: FetchMock, route: string) => api.calls().filter((call) => call.route === route);

/** The agency's excursion tours in the «AI» section (stage 10, part 97): the managers keep them. */
describe('the excursion tours of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is open to a manager from the menu: the tours with their nearest date and price from', async () => {
    const api = excursionsManager([
      summary(),
      summary({
        id: OTHER,
        name: 'Бест-комби',
        route: 'Стамбул 2 ночи + Анталия 5 ночей',
        active: false,
        next: null,
        from: null,
        upcoming: 0,
        past: 3,
      }),
    ]);
    withCrm(api, []);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Экскурсионные туры' }));

    const table = await screen.findByRole('table', { name: 'Экскурсионные туры' });
    const [, vek, kombi] = within(table).getAllByRole('row');
    expect(vek).toHaveTextContent('Великолепный век');
    expect(vek).toHaveTextContent('Стамбул - Троя - Айдын - Памуккале - Анталия');
    expect(vek).toHaveTextContent('26 дек. 2026 г.');
    expect(vek).toHaveTextContent('499 USD');
    expect(vek).toHaveTextContent('впереди: 7, прошло: 1');
    expect(kombi).toHaveTextContent('нет дат впереди');
    expect(kombi).toHaveTextContent('Выключен');
  });

  it('adds a tour with its texts; the partner is said to be never told the customer', async () => {
    const api = excursionsManager([]);
    api.on('POST', '/excursion-tours', { status: 201, body: tour({ dates: [] }) });
    const { user } = renderApp('/ai/excursions');

    await user.click(await screen.findByRole('button', { name: 'Добавить тур' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый экскурсионный тур' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /Название тура/u }),
      'Великолепный век',
    );
    await user.type(within(dialog).getByRole('textbox', { name: /Страна/u }), 'Турция');
    await user.type(
      within(dialog).getByRole('textbox', { name: /Маршрут/u }),
      'Стамбул - Троя - Анталия',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /Обязательная доплата/u }),
      '250-300 $',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /Принимающая компания/u }),
      'Партнёр',
    );
    expect(within(dialog).getByText(/Клиенту не называется/u)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(sent(api, 'POST /api/excursion-tours')).toHaveLength(1));
    expect(sent(api, 'POST /api/excursion-tours')[0]!.body).toEqual({
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '250-300 $',
      singleFee: null,
      program: null,
      partner: 'Партнёр',
      note: null,
      active: true,
    });
  });

  it('takes a schedule pasted: the preview, the line without a year an error, then the dates added', async () => {
    const api = excursionsManager([summary()]);
    api.on('PUT', `/excursion-tours/${ID}/dates`, { status: 200, body: tour() });
    const { user } = renderApp('/ai/excursions');

    await user.click(await screen.findByRole('button', { name: 'Даты и цены «Великолепный век»' }));
    const dialog = await screen.findByRole('dialog', { name: 'Даты и цены «Великолепный век»' });
    // The date past is dimmed and said so.
    const current = await within(dialog).findByRole('table', { name: 'Даты тура' });
    expect(within(current).getAllByRole('row')[1]).toHaveTextContent('1 дек. 2026 г.');
    expect(within(current).getAllByRole('row')[1]).toHaveTextContent('прошла');

    const paste = within(dialog).getByRole('textbox', { name: /Вставить расписание/u });
    await user.click(paste);
    await user.paste('02.01.2027 - 599; 04.01 - 599\n30.01.2027 - 529$');
    expect(within(dialog).getByText('«04.01 - 599» — нет года')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить к датам' })).toBeDisabled();

    await user.clear(paste);
    await user.click(paste);
    await user.paste('02.01.2027 - 599; 04.01.2027 - 599\n30.01.2027 - 529$');
    const preview = within(dialog).getByRole('table', { name: 'Будет сохранено: 3' });
    expect(within(preview).getAllByRole('row')).toHaveLength(4);
    await user.click(within(dialog).getByRole('button', { name: 'Добавить к датам' }));

    await waitFor(() => expect(sent(api, `PUT /api/excursion-tours/${ID}/dates`)).toHaveLength(1));
    expect(sent(api, `PUT /api/excursion-tours/${ID}/dates`)[0]!.body).toEqual({
      mode: 'add',
      dates: [
        { departsOn: '2027-01-02', price: 599, currency: 'USD' },
        { departsOn: '2027-01-04', price: 599, currency: 'USD' },
        { departsOn: '2027-01-30', price: 529, currency: 'USD' },
      ],
    });
  });
});
```

#### Правка `apps/admin/src/layout/app-layout.spec.tsx`

Было:

```ts
    // photos of the hotels (stage 10, part 61).
    expect(links).toEqual(['Клиенты', 'Диалоги', 'Поиск туров', 'Избранное', 'Отели турфирмы']);
```

Стало:

```ts
    // photos of the hotels (stage 10, part 61); «Экскурсионные туры» — the managers keep them
    // (stage 10, part 97).
    expect(links).toEqual([
      'Клиенты',
      'Диалоги',
      'Поиск туров',
      'Избранное',
      'Отели турфирмы',
      'Экскурсионные туры',
    ]);
```

#### Правка `apps/admin/src/layout/app-layout.spec.tsx`

Было:

```ts
      '/ai/hotels',
      '/ai/test-chat',
```

Стало:

```ts
      '/ai/hotels',
      '/ai/excursions',
      '/ai/test-chat',
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/admin exec vitest run src/excursions src/pages/ai-excursions.spec.tsx src/layout/app-layout.spec.tsx`

Вывод (после применения): `Failed to resolve import "./schedule-text.js"`; `app-layout.spec` — оба меню без «Экскурсионные туры» (`expected [ 'Клиенты', 'Диалоги', …(3) ] to deeply equal [ … …(4) ]`, адресов 14 вместо 15); `ai-excursions.spec` — `Unable to find role="link" and name "Экскурсионные туры"`, `… role="button" and name "Добавить тур"`.

- [ ] **Step 3: Код**

#### Файл `apps/admin/src/excursions/schedule-text.ts`

```ts
import {
  EXCURSION_PRICE_MAX,
  type ExcursionCurrency,
  type ExcursionTourDate,
} from '@amin/contracts';

/*
 * The schedule a manager pastes (stage 10, part 97): the partner sends it as pictures and PDFs, the
 * manager types or pastes «02.01.2027 - 599» a line, or several on a line by «;». A date of the
 * line, the price of a person in a double room, its currency or the one chosen. A year left out is
 * never guessed (the owner: «не угадывай»): the line is an error, as is anything not a date and a
 * price, a day no calendar has, a price of nothing, a day twice.
 */

/** Why a line of a schedule is not read. */
export type ScheduleError = 'format' | 'no_year' | 'no_day' | 'price' | 'twice';

/** What a schedule pasted gives: the dates read, in their order, and the lines not read. */
export interface Schedule {
  dates: ExcursionTourDate[];
  errors: { text: string; error: ScheduleError }[];
}

/** «02.01.2027 - 599», «02/01/27 – 599$», «04.01 599 €»: a day, a month, a year or none, a price. */
const ENTRY =
  /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2})(?!\d))?\s*(?:[-–—:=]\s*)?(?:от\s*)?(\d[\d\s]*(?:[.,]\d{1,2})?)\s*(\$|usd|долл\p{L}*\.?|€|eur|евро|сом\p{L}*|kgs)?\.?$/iu;

/** The currency the mark of a line names; none — the one chosen. */
function currencyOf(mark: string | undefined, chosen: ExcursionCurrency): ExcursionCurrency {
  const lower = mark?.toLowerCase() ?? '';
  if (lower === '$' || lower === 'usd' || lower.startsWith('долл')) return 'USD';
  if (lower === '€' || lower === 'eur' || lower === 'евро') return 'EUR';
  if (lower.startsWith('сом') || lower === 'kgs') return 'KGS';
  return chosen;
}

/** The day `YYYY-MM-DD` of a day, a month and a year; undefined — no such day. */
function dayOf(day: number, month: number, year: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date.toISOString().slice(0, 10);
}

/** The dates of a schedule pasted, and its lines not read (Schedule). */
export function readSchedule(text: string, chosen: ExcursionCurrency): Schedule {
  const schedule: Schedule = { dates: [], errors: [] };
  const seen = new Set<string>();
  for (const raw of text.split(/[\n;]+/u)) {
    const line = raw.replace(/^[\s•·*]+/u, '').trim();
    if (line === '') continue;
    const match = ENTRY.exec(line);
    if (match === null) {
      schedule.errors.push({ text: line, error: 'format' });
      continue;
    }
    const [, dayText, monthText, yearText, priceText, mark] = match;
    if (yearText === undefined) {
      schedule.errors.push({ text: line, error: 'no_year' });
      continue;
    }
    const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    const departsOn = dayOf(Number(dayText), Number(monthText), year);
    if (departsOn === undefined) {
      schedule.errors.push({ text: line, error: 'no_day' });
      continue;
    }
    const price = Number(priceText!.replace(/\s/gu, '').replace(',', '.'));
    if (!(price > 0) || price > EXCURSION_PRICE_MAX) {
      schedule.errors.push({ text: line, error: 'price' });
      continue;
    }
    if (seen.has(departsOn)) {
      schedule.errors.push({ text: line, error: 'twice' });
      continue;
    }
    seen.add(departsOn);
    schedule.dates.push({ departsOn, price, currency: currencyOf(mark, chosen) });
  }
  return schedule;
}
```

#### Файл `apps/admin/src/api/excursions.ts`

```ts
import {
  type ExcursionDatesInput,
  type ExcursionTour,
  type ExcursionTourInput,
  ExcursionTourSchema,
  type ExcursionToursResponse,
  ExcursionToursResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The agency's excursion tours of the «AI» section (stage 10, part 97; the API is in the same part):
 * the managers and the administrators keep them. Every tour comes in one list (a handful).
 */

const tourPath = (id: string) => `/excursion-tours/${encodeURIComponent(id)}`;

export function listExcursionTours(signal?: AbortSignal): Promise<ExcursionToursResponse> {
  return apiRequest('/excursion-tours', { schema: ExcursionToursResponseSchema, signal });
}

export function getExcursionTour(id: string, signal?: AbortSignal): Promise<ExcursionTour> {
  return apiRequest(tourPath(id), { schema: ExcursionTourSchema, signal });
}

export function createExcursionTour(tour: ExcursionTourInput): Promise<ExcursionTour> {
  return apiRequest('/excursion-tours', {
    method: 'POST',
    body: tour,
    schema: ExcursionTourSchema,
  });
}

export function updateExcursionTour(id: string, tour: ExcursionTourInput): Promise<ExcursionTour> {
  return apiRequest(tourPath(id), { method: 'PUT', body: tour, schema: ExcursionTourSchema });
}

export function deleteExcursionTour(id: string): Promise<void> {
  return apiRequest(tourPath(id), { method: 'DELETE' });
}

export function setExcursionDates(id: string, dates: ExcursionDatesInput): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/dates`, {
    method: 'PUT',
    body: dates,
    schema: ExcursionTourSchema,
  });
}

export function deleteExcursionDate(id: string, day: string): Promise<ExcursionTour> {
  return apiRequest(`${tourPath(id)}/dates/${encodeURIComponent(day)}`, {
    method: 'DELETE',
    schema: ExcursionTourSchema,
  });
}

/** A tour as the API takes it back. */
export function inputOf(tour: ExcursionTour): ExcursionTourInput {
  return {
    name: tour.name,
    country: tour.country,
    route: tour.route,
    departureCity: tour.departureCity,
    nights: tour.nights,
    includes: tour.includes,
    arrivalFee: tour.arrivalFee,
    singleFee: tour.singleFee,
    program: tour.program,
    partner: tour.partner,
    note: tour.note,
    active: tour.active,
  };
}
```

#### Файл `apps/admin/src/excursions/use-excursions.ts`

```ts
import type { ExcursionDatesInput, ExcursionTourInput } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExcursionTour,
  deleteExcursionDate,
  deleteExcursionTour,
  getExcursionTour,
  listExcursionTours,
  setExcursionDates,
  updateExcursionTour,
} from '../api/excursions.js';

/** Cache keys of the excursion tours: a change of a tour refreshes everything under it. */
export const EXCURSIONS_KEY = ['excursion-tours'] as const;

export function useExcursionTours() {
  return useQuery({
    queryKey: [...EXCURSIONS_KEY, 'list'],
    queryFn: ({ signal }) => listExcursionTours(signal),
  });
}

/** A tour with every text and date of it; nothing asked while `id` is null. */
export function useExcursionTour(id: string | null) {
  return useQuery({
    queryKey: [...EXCURSIONS_KEY, 'tour', id],
    queryFn: ({ signal }) => getExcursionTour(id!, signal),
    enabled: id !== null,
  });
}

function useRefreshExcursions() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: EXCURSIONS_KEY });
}

/** A new tour (`id` null) or a tour as it should be. */
export interface ExcursionTourSave {
  id: string | null;
  tour: ExcursionTourInput;
}

export function useSaveExcursionTour() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: (save: ExcursionTourSave) =>
      save.id === null ? createExcursionTour(save.tour) : updateExcursionTour(save.id, save.tour),
    onSuccess: refresh,
  });
}

export function useDeleteExcursionTour() {
  const refresh = useRefreshExcursions();
  return useMutation({ mutationFn: (id: string) => deleteExcursionTour(id), onSuccess: refresh });
}

export function useSetExcursionDates() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: ({ id, dates }: { id: string; dates: ExcursionDatesInput }) =>
      setExcursionDates(id, dates),
    onSuccess: refresh,
  });
}

export function useDeleteExcursionDate() {
  const refresh = useRefreshExcursions();
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => deleteExcursionDate(id, day),
    onSuccess: refresh,
  });
}
```

#### Файл `apps/admin/src/i18n/ru-excursions.ts`

```ts
/**
 * The texts of the agency's excursion tours in the «AI» section (stage 10, part 97). An i18n
 * namespace of its own, `excursions`: the page adds it when it first opens (excursions-i18n.ts).
 */
export const excursions = {
  intro:
    'Групповые экскурсионные туры по городам от принимающей компании: у поставщиков их нет, расписание и цены вносите здесь. Клиента, который хочет в страну с такими турами, AI сначала спрашивает, какой отдых ему интереснее: в отеле на море или экскурсионный тур. Список включённых туров с датами впереди AI присылает с ценой «от» на человека при двухместном размещении и обязательной доплатой по прилёте, отвечает по программе и оформляет заявку на тур и дату. Принимающую компанию и примечание AI клиенту не называет.',
  create: 'Добавить тур',
  empty: 'Туров пока нет',
  emptyText: 'Добавьте тур и вставьте его расписание — AI начнёт предлагать его клиентам.',
  table: 'Экскурсионные туры',
  columns: {
    tour: 'Тур',
    country: 'Страна',
    departure: 'Вылет',
    next: 'Ближайшая дата',
    from: 'Цена от',
    dates: 'Даты',
    state: 'Состояние',
  },
  departure: '{{city}}, ночей: {{nights}}',
  noDates: 'нет дат впереди',
  datesCount: 'впереди: {{upcoming}}, прошло: {{past}}',
  on: 'Включён',
  off: 'Выключен',
  editDates: 'Даты и цены «{{name}}»',
  remove: 'Удалить «{{name}}»',
  cancel: 'Отмена',
  removeDialog: {
    title: 'Удалить тур?',
    text: 'Тур «{{name}}» и все его даты будут удалены. Заявки по нему останутся.',
    confirm: 'Удалить',
  },
  form: {
    newTitle: 'Новый экскурсионный тур',
    editTitle: 'Экскурсионный тур',
    name: 'Название тура',
    nameHint:
      'Как тур называет принимающая компания: «Великолепный век». Клиент видит это название.',
    country: 'Страна',
    countryHint: 'Как её называет поиск туров: «Турция». По ней AI узнаёт, кому предлагать тур.',
    route: 'Маршрут',
    routeHint: 'Города через дефис: «Стамбул - Троя - Айдын - Памуккале - Анталия».',
    departureCity: 'Город вылета',
    nights: 'Ночей',
    includes: 'Что включено',
    includesHint: 'По пункту в строке. Клиент видит это в списке туров.',
    arrivalFee: 'Обязательная доплата по прилёте',
    arrivalFeeHint:
      'Например: «250-300 $ с взрослого (ужины и входные билеты)». Пусто — доплаты нет. AI называет её всегда вместе с ценой.',
    singleFee: 'Доплата за одноместное размещение',
    singleFeeHint: 'Например: «250 $». Пусто — не указана.',
    program: 'Программа тура',
    programHint:
      'Программа по дням (текст из PDF), {{length}} из {{max}} знаков. AI отвечает по ней на вопросы клиента.',
    partner: 'Принимающая компания',
    partnerHint:
      'Клиенту не называется: AI её не видит и вырезает из программы; она есть в заявке для менеджера.',
    note: 'Примечание для менеджера',
    noteHint: 'Клиенту не показывается; есть в заявке.',
    active: 'Включён: AI предлагает тур клиентам',
    required: 'Обязательное поле',
    save: 'Сохранить',
    exists: 'В этой стране уже есть тур с таким названием',
    notFound: 'Тура больше нет — обновите список',
    rejected: 'Проверьте поля: сервер их не принял',
  },
  dates: {
    title: 'Даты и цены «{{name}}»',
    current: 'Даты тура',
    none: 'Дат пока нет',
    past: 'прошла',
    date: 'Дата вылета',
    price: 'Цена от, на человека',
    removeDate: 'Удалить дату {{date}}',
    paste: 'Вставить расписание',
    pasteHint:
      'Строки вида «02.01.2027 - 599», по одной на строку или через «;». Год пишите в каждой дате. Цена — на человека при двухместном размещении.',
    currency: 'Валюта, если в строке её нет',
    preview: 'Будет сохранено: {{count}}',
    errorsTitle: 'Строки с ошибками — исправьте их, чтобы сохранить',
    errors: {
      format: 'не похоже на «дата - цена»',
      no_year: 'нет года',
      no_day: 'нет такого дня',
      price: 'нет цены',
      twice: 'дата повторяется',
    },
    errorLine: '«{{text}}» — {{reason}}',
    replace: 'Заменить все даты',
    add: 'Добавить к датам',
    tooMany: 'Слишком много дат: у тура может быть не больше {{max}}',
    close: 'Закрыть',
  },
};
```

#### Файл `apps/admin/src/excursions/excursions-i18n.ts`

```ts
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { excursions } from '../i18n/ru-excursions.js';

/** The i18n namespace of the excursion tours: its texts come with the page's file (stage 10, part 97). */
export const EXCURSIONS_NS = 'excursions';

/**
 * The texts of the excursion tours (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function useExcursionsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, EXCURSIONS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, EXCURSIONS_NS, excursions);
  }
  const { t } = useTranslation(EXCURSIONS_NS);
  return { t, common };
}
```

#### Файл `apps/admin/src/excursions/excursion-tour-dialog.tsx`

```tsx
import {
  EXCURSION_CITY_MAX,
  EXCURSION_COUNTRY_MAX,
  EXCURSION_FEE_MAX,
  EXCURSION_INCLUDES_MAX,
  EXCURSION_NAME_MAX,
  EXCURSION_NIGHTS_MAX,
  EXCURSION_NOTE_MAX,
  EXCURSION_PARTNER_MAX,
  EXCURSION_PROGRAM_MAX,
  EXCURSION_ROUTE_MAX,
  type ExcursionTour,
  ExcursionTourErrorCode,
  type ExcursionTourInput,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Modal,
  NumberInput,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { useExcursionTour, useSaveExcursionTour } from './use-excursions.js';

/** The fields as the form keeps them: texts as typed. */
interface TourForm {
  name: string;
  country: string;
  route: string;
  departureCity: string;
  nights: number;
  includes: string;
  arrivalFee: string;
  singleFee: string;
  program: string;
  partner: string;
  note: string;
  active: boolean;
}

function formOf(tour: ExcursionTour | null): TourForm {
  return {
    name: tour?.name ?? '',
    country: tour?.country ?? '',
    route: tour?.route ?? '',
    departureCity: tour?.departureCity ?? 'Бишкек',
    nights: tour?.nights ?? 7,
    includes: tour?.includes ?? '',
    arrivalFee: tour?.arrivalFee ?? '',
    singleFee: tour?.singleFee ?? '',
    program: tour?.program ?? '',
    partner: tour?.partner ?? '',
    note: tour?.note ?? '',
    active: tour?.active ?? true,
  };
}

/** A text of the form as the API takes it: trimmed, empty — none. */
const textOf = (value: string): string | null => (value.trim() === '' ? null : value.trim());

function inputOfForm(form: TourForm): ExcursionTourInput {
  return {
    name: form.name.trim(),
    country: form.country.trim(),
    route: form.route.trim(),
    departureCity: form.departureCity.trim(),
    nights: form.nights,
    includes: textOf(form.includes),
    arrivalFee: textOf(form.arrivalFee),
    singleFee: textOf(form.singleFee),
    program: textOf(form.program),
    partner: textOf(form.partner),
    note: textOf(form.note),
    active: form.active,
  };
}

function saveErrorMessage(error: unknown, t: TFunction<'excursions'>, common: TFunction): string {
  if (isApiRequestError(error, ExcursionTourErrorCode.exists)) return t('form.exists');
  if (isApiRequestError(error, ExcursionTourErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/** The form of a tour, once its texts are known. */
function TourFields({ tour, onClose }: { tour: ExcursionTour | null; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const save = useSaveExcursionTour();
  const [form, setForm] = useState(() => formOf(tour));
  const [tried, setTried] = useState(false);
  const change = <K extends keyof TourForm>(field: K, value: TourForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));
  const required = (value: string) =>
    tried && value.trim() === '' ? t('form.required') : undefined;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if ([form.name, form.country, form.route, form.departureCity].some((v) => v.trim() === '')) {
      return;
    }
    save.mutate({ id: tour?.id ?? null, tour: inputOfForm(form) }, { onSuccess: onClose });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack>
        <TextInput
          label={t('form.name')}
          description={t('form.nameHint')}
          value={form.name}
          maxLength={EXCURSION_NAME_MAX}
          onChange={(event) => change('name', event.currentTarget.value)}
          error={required(form.name)}
          data-autofocus
        />
        <Group grow align="flex-start">
          <TextInput
            label={t('form.country')}
            description={t('form.countryHint')}
            value={form.country}
            maxLength={EXCURSION_COUNTRY_MAX}
            onChange={(event) => change('country', event.currentTarget.value)}
            error={required(form.country)}
          />
          <TextInput
            label={t('form.departureCity')}
            value={form.departureCity}
            maxLength={EXCURSION_CITY_MAX}
            onChange={(event) => change('departureCity', event.currentTarget.value)}
            error={required(form.departureCity)}
          />
          <NumberInput
            label={t('form.nights')}
            value={form.nights}
            min={1}
            max={EXCURSION_NIGHTS_MAX}
            allowDecimal={false}
            onChange={(value) => change('nights', typeof value === 'number' ? value : 1)}
          />
        </Group>
        <TextInput
          label={t('form.route')}
          description={t('form.routeHint')}
          value={form.route}
          maxLength={EXCURSION_ROUTE_MAX}
          onChange={(event) => change('route', event.currentTarget.value)}
          error={required(form.route)}
        />
        <Textarea
          label={t('form.includes')}
          description={t('form.includesHint')}
          autosize
          minRows={3}
          maxRows={8}
          maxLength={EXCURSION_INCLUDES_MAX}
          value={form.includes}
          onChange={(event) => change('includes', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.arrivalFee')}
          description={t('form.arrivalFeeHint')}
          value={form.arrivalFee}
          maxLength={EXCURSION_FEE_MAX}
          onChange={(event) => change('arrivalFee', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.singleFee')}
          description={t('form.singleFeeHint')}
          value={form.singleFee}
          maxLength={EXCURSION_FEE_MAX}
          onChange={(event) => change('singleFee', event.currentTarget.value)}
        />
        <Textarea
          label={t('form.program')}
          description={t('form.programHint', {
            length: [...form.program].length,
            max: EXCURSION_PROGRAM_MAX,
          })}
          autosize
          minRows={4}
          maxRows={14}
          maxLength={EXCURSION_PROGRAM_MAX}
          value={form.program}
          onChange={(event) => change('program', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.partner')}
          description={t('form.partnerHint')}
          value={form.partner}
          maxLength={EXCURSION_PARTNER_MAX}
          onChange={(event) => change('partner', event.currentTarget.value)}
        />
        <Textarea
          label={t('form.note')}
          description={t('form.noteHint')}
          rows={2}
          maxLength={EXCURSION_NOTE_MAX}
          value={form.note}
          onChange={(event) => change('note', event.currentTarget.value)}
        />
        <Checkbox
          label={t('form.active')}
          checked={form.active}
          onChange={(event) => change('active', event.currentTarget.checked)}
        />
        {save.error && (
          <Alert color="red" role="alert">
            {saveErrorMessage(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {t('form.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/**
 * The window of an excursion tour (stage 10, part 97): a new one (`id` null), or a tour of the list
 * read whole first (the list has no texts). The name, the country, the route and the city are
 * required (said once a save was tried).
 */
export function ExcursionTourDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const tour = useExcursionTour(id);
  return (
    <Modal
      opened
      onClose={onClose}
      title={id === null ? t('form.newTitle') : t('form.editTitle')}
      size="xl"
      // A click beside the window must not lose what was typed: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      {id === null ? (
        <TourFields tour={null} onClose={onClose} />
      ) : tour.data !== undefined ? (
        <TourFields tour={tour.data} onClose={onClose} />
      ) : tour.isError ? (
        <Alert color="red" role="alert">
          {errorMessage(tour.error, common)}
        </Alert>
      ) : (
        <Center py="md">
          <Loader aria-label={common('app.loading')} />
        </Center>
      )}
    </Modal>
  );
}
```

#### Файл `apps/admin/src/excursions/excursion-dates-dialog.tsx`

```tsx
import {
  EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  type ExcursionCurrency,
  type ExcursionDatesMode,
  ExcursionTourErrorCode,
  type ExcursionTourSummary,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { readSchedule } from './schedule-text.js';
import {
  useDeleteExcursionDate,
  useExcursionTour,
  useSetExcursionDates,
} from './use-excursions.js';

/**
 * The dates and the prices of a tour (stage 10, part 97): those it has, the past dimmed and said so,
 * each deleted by its button; the schedule pasted below, read as it is typed (readSchedule) — the
 * dates to save in a table, the lines not read in a list; saved in place of every date, or added
 * (a day the tour has — its new price). Nothing is saved while a line is not read.
 */
export function ExcursionDatesDialog({
  tour,
  onClose,
}: {
  tour: Pick<ExcursionTourSummary, 'id' | 'name'>;
  onClose: () => void;
}) {
  const { t, common } = useExcursionsTranslation();
  const full = useExcursionTour(tour.id);
  const setDates = useSetExcursionDates();
  const removeDate = useDeleteExcursionDate();
  const [text, setText] = useState('');
  const [currency, setCurrency] = useState<ExcursionCurrency>('USD');
  const schedule = readSchedule(text, currency);
  const ready = schedule.errors.length === 0 && schedule.dates.length > 0;
  const save = (mode: ExcursionDatesMode) =>
    setDates.mutate(
      { id: tour.id, dates: { mode, dates: schedule.dates } },
      { onSuccess: () => setText('') },
    );
  const failure = setDates.error ?? removeDate.error;

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('dates.title', { name: tour.name })}
      size="lg"
      closeOnClickOutside={false}
    >
      <Stack>
        {full.data === undefined ? (
          full.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(full.error, common)}
            </Alert>
          ) : (
            <Center py="md">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : full.data.dates.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('dates.none')}
          </Text>
        ) : (
          <Table aria-label={t('dates.current')} striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('dates.date')}</Table.Th>
                <Table.Th>{t('dates.price')}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {full.data.dates.map((one) => {
                const past = one.departsOn <= full.data.today;
                return (
                  <Table.Tr key={one.departsOn} style={past ? { opacity: 0.5 } : undefined}>
                    <Table.Td>
                      {formatDay(one.departsOn)}
                      {past && (
                        <Text span size="xs" c="dimmed" ml="xs">
                          {t('dates.past')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>{priceText(one.price, one.currency)}</Table.Td>
                    <Table.Td>
                      <Tooltip label={t('dates.removeDate', { date: formatDay(one.departsOn) })}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={t('dates.removeDate', { date: formatDay(one.departsOn) })}
                          loading={removeDate.isPending}
                          onClick={() => removeDate.mutate({ id: tour.id, day: one.departsOn })}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
        <Group grow align="flex-start">
          <Textarea
            label={t('dates.paste')}
            description={t('dates.pasteHint')}
            autosize
            minRows={4}
            maxRows={12}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
        </Group>
        <NativeSelect
          label={t('dates.currency')}
          value={currency}
          data={[...EXCURSION_CURRENCIES]}
          onChange={(event) =>
            setCurrency(
              EXCURSION_CURRENCIES.find((one) => one === event.currentTarget.value) ?? 'USD',
            )
          }
        />
        {schedule.errors.length > 0 && (
          <Alert color="orange" title={t('dates.errorsTitle')}>
            <List size="sm">
              {schedule.errors.map((one, at) => (
                <List.Item key={`${at}-${one.text}`}>
                  {t('dates.errorLine', { text: one.text, reason: t(`dates.errors.${one.error}`) })}
                </List.Item>
              ))}
            </List>
          </Alert>
        )}
        {schedule.dates.length > 0 && (
          <Stack gap={4}>
            <Title order={6}>{t('dates.preview', { count: schedule.dates.length })}</Title>
            <Table
              aria-label={t('dates.preview', { count: schedule.dates.length })}
              withTableBorder
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('dates.date')}</Table.Th>
                  <Table.Th>{t('dates.price')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {schedule.dates.map((one) => (
                  <Table.Tr key={one.departsOn}>
                    <Table.Td>{formatDay(one.departsOn)}</Table.Td>
                    <Table.Td>{priceText(one.price, one.currency)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Stack>
        )}
        {failure && (
          <Alert color="red" role="alert">
            {isApiRequestError(failure, ExcursionTourErrorCode.tooManyDates)
              ? t('dates.tooMany', { max: EXCURSION_DATES_MAX })
              : errorMessage(failure, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('dates.close')}
          </Button>
          <Button
            variant="light"
            color="red"
            disabled={!ready}
            loading={setDates.isPending}
            onClick={() => save('replace')}
          >
            {t('dates.replace')}
          </Button>
          <Button disabled={!ready} loading={setDates.isPending} onClick={() => save('add')}>
            {t('dates.add')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
```

#### Файл `apps/admin/src/excursions/excursion-tours-tab.tsx`

```tsx
import type { ExcursionTourSummary } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconCalendarEvent, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState } from '../ui/list-state.js';
import { ExcursionDatesDialog } from './excursion-dates-dialog.js';
import { ExcursionTourDialog } from './excursion-tour-dialog.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { useDeleteExcursionTour, useExcursionTours } from './use-excursions.js';

/** The dialog open over the list, if any. */
type Dialog =
  | { kind: 'edit'; id: string | null }
  | { kind: 'dates'; tour: ExcursionTourSummary }
  | { kind: 'remove'; tour: ExcursionTourSummary };

/** Deleting a tour with its dates, after a question. */
function RemoveDialog({ tour, onClose }: { tour: ExcursionTourSummary; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const remove = useDeleteExcursionTour();
  return (
    <Modal opened onClose={onClose} title={t('removeDialog.title')}>
      <Stack>
        <Text size="sm">{t('removeDialog.text', { name: tour.name })}</Text>
        {remove.error && (
          <Alert color="red" role="alert">
            {errorMessage(remove.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() => remove.mutate(tour.id, { onSuccess: onClose })}
          >
            {t('removeDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»), kept by the managers and the administrators: every tour by country and name with its
 * nearest date after today, its lowest price after today and how many dates are ahead and past; a
 * tour switched off dimmed. A click on a row edits the tour; its dates and prices — their own
 * window, where a schedule is pasted; a tour is deleted with its dates after a question.
 */
export function ExcursionToursTab() {
  const { t } = useExcursionsTranslation();
  const tours = useExcursionTours();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const rows = tours.data?.tours ?? [];

  const columns: Column<ExcursionTourSummary>[] = [
    {
      key: 'tour',
      header: t('columns.tour'),
      cell: (tour) => (
        <Stack gap={0}>
          <Text size="sm" fw={600}>
            {tour.name}
          </Text>
          <Text size="xs" c="dimmed">
            {tour.route}
          </Text>
        </Stack>
      ),
    },
    { key: 'country', header: t('columns.country'), cell: (tour) => tour.country },
    {
      key: 'departure',
      header: t('columns.departure'),
      cell: (tour) => t('departure', { city: tour.departureCity, nights: tour.nights }),
      from: 1200,
    },
    {
      key: 'next',
      header: t('columns.next'),
      cell: (tour) =>
        tour.next === null ? (
          <Text size="sm" c="dimmed">
            {t('noDates')}
          </Text>
        ) : (
          `${formatDay(tour.next.departsOn)} · ${priceText(tour.next.price, tour.next.currency)}`
        ),
    },
    {
      key: 'from',
      header: t('columns.from'),
      cell: (tour) => (tour.from === null ? '—' : priceText(tour.from.price, tour.from.currency)),
    },
    {
      key: 'dates',
      header: t('columns.dates'),
      cell: (tour) => t('datesCount', { upcoming: tour.upcoming, past: tour.past }),
      from: 1200,
    },
    {
      key: 'state',
      header: t('columns.state'),
      cell: (tour) => (
        <Badge variant="light" color={tour.active ? 'green' : 'gray'}>
          {tour.active ? t('on') : t('off')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (tour) => (
        <Group gap={4} justify="flex-end" wrap="nowrap">
          <Tooltip label={t('editDates', { name: tour.name })}>
            <ActionIcon
              variant="subtle"
              aria-label={t('editDates', { name: tour.name })}
              onClick={() => setDialog({ kind: 'dates', tour })}
            >
              <IconCalendarEvent size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('remove', { name: tour.name })}>
            <ActionIcon
              variant="subtle"
              color="red"
              aria-label={t('remove', { name: tour.name })}
              onClick={() => setDialog({ kind: 'remove', tour })}
            >
              <IconTrash size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      ),
    },
  ];

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t('intro')}
      </Text>
      <Group justify="flex-end">
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={() => setDialog({ kind: 'edit', id: null })}
        >
          {t('create')}
        </Button>
      </Group>
      <ListState
        query={tours}
        empty={rows.length === 0}
        emptyTitle={t('empty')}
        emptyText={t('emptyText')}
      >
        <DataTable
          rows={rows}
          rowKey={(tour) => tour.id}
          columns={columns}
          label={t('table')}
          dimmed={(tour) => !tour.active}
          onRowClick={(tour) => setDialog({ kind: 'edit', id: tour.id })}
        />
      </ListState>
      {dialog?.kind === 'edit' && <ExcursionTourDialog id={dialog.id} onClose={close} />}
      {dialog?.kind === 'dates' && <ExcursionDatesDialog tour={dialog.tour} onClose={close} />}
      {dialog?.kind === 'remove' && <RemoveDialog tour={dialog.tour} onClose={close} />}
    </Stack>
  );
}
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  IconPlugConnected,
  IconSearch,
```

Стало:

```ts
  IconPlugConnected,
  IconRoute,
  IconSearch,
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
  | 'aiHotels'
  | 'aiTestChat'
```

Стало:

```ts
  | 'aiHotels'
  | 'aiExcursions'
  | 'aiTestChat'
```

#### Правка `apps/admin/src/layout/nav.ts`

Было:

```ts
      { to: '/ai/hotels', label: 'aiHotels', icon: IconBuildingSkyscraper, forManagers: true },
```

Стало:

```ts
      { to: '/ai/hotels', label: 'aiHotels', icon: IconBuildingSkyscraper, forManagers: true },
      // Stage 10, part 97: the agency's excursion tours — the managers keep them.
      { to: '/ai/excursions', label: 'aiExcursions', icon: IconRoute, forManagers: true },
```

#### Правка `apps/admin/src/i18n/ru-ui.ts`

Было:

```ts
    aiHotels: 'Отели турфирмы',
```

Стало:

```ts
    aiHotels: 'Отели турфирмы',
    aiExcursions: 'Экскурсионные туры',
```

#### Правка `apps/admin/src/i18n/i18n.ts`

Было:

```ts
import type { deals } from './ru-deals.js';
```

Стало:

```ts
import type { deals } from './ru-deals.js';
import type { excursions } from './ru-excursions.js';
```

#### Правка `apps/admin/src/i18n/i18n.ts`

Было:

```ts
      /** The agency's hotels (stage 10, part 1): added when the page first opens. */
      priorityHotels: typeof priorityHotels;
```

Стало:

```ts
      /** The agency's hotels (stage 10, part 1): added when the page first opens. */
      priorityHotels: typeof priorityHotels;
      /** The agency's excursion tours (stage 10, part 97): added when the page first opens. */
      excursions: typeof excursions;
```

#### Правка `apps/admin/src/pages/ai-page.tsx`

Было:

```ts
/** The check of the AI (stage 10, part 10): the same, a file of its own. */
```

Стало:

```ts
/** The agency's excursion tours (stage 10, part 97): the same, a file of its own. */
const ExcursionToursTab = lazySection(() =>
  import('../excursions/excursion-tours-tab.js').then((module) => module.ExcursionToursTab),
);
/** The check of the AI (stage 10, part 10): the same, a file of its own. */
```

#### Правка `apps/admin/src/pages/ai-page.tsx`

Было:

```ts
/** The test chat is a page of its own height: its messages scroll, the field stays at the bottom. */
```

Стало:

```ts
/** The agency's excursion tours (stage 10, part 97): the managers keep them. */
export function AiExcursionsPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiExcursions')}>
      <Loading>
        <ExcursionToursTab />
      </Loading>
    </Page>
  );
}

/** The test chat is a page of its own height: its messages scroll, the field stays at the bottom. */
```

#### Правка `apps/admin/src/app.tsx`

Было:

```ts
const AiTestChatPage = lazySection(() =>
```

Стало:

```ts
/** The agency's excursion tours (stage 10, part 97). */
const AiExcursionsPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiExcursionsPage),
);
const AiTestChatPage = lazySection(() =>
```

#### Правка `apps/admin/src/app.tsx`

Было:

```ts
          <Route path="hotels" element={<AiHotelsPage />} />
```

Стало:

```ts
          <Route path="hotels" element={<AiHotelsPage />} />
          <Route path="excursions" element={<AiExcursionsPage />} />
```

- [ ] **Step 4: Тесты проходят**

Run: тот же; `pnpm --filter @amin/admin typecheck`; весь `pnpm --filter @amin/admin exec vitest run`.

Вывод (после применения): первый прогон — `Tests 2 failed | 8 passed (10)`: дату в таблице админка пишет своим `formatDay` («26 дек. 2026 г.», как во всех разделах), а тест ждал «26.12.2026» — тест поправлен на вид раздела (блок выше уже исправлен); затем `Test Files 3 passed (3)`, `Tests 10 passed (10)`. `prettier` переформатировал новые файлы (блоки выше — их вид); типы и `eslint` — чисто. Весь набор админки — `Test Files 109 passed (109)`, `Tests 968 passed (968)`.

- [ ] **Step 5: Commit**

```bash
git add apps/admin/src
git commit -m "feat(admin): «Экскурсионные туры» — the tours, their dates and prices, the schedule pasted with a preview (stage 10, part 97)"
```

---
### Task 6: ai-eval — экскурсионные туры в мире диалогов, проверки, три сценария

**Files:**
- Create: `apps/api/src/excursions/excursion-samples.ts`
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `packages/contracts/src/ai-eval-runs.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Test: `apps/api/src/ai/eval/ai-eval-excursions.spec.ts` (новый)

- [ ] **Step 1: Тест**

#### Файл `apps/api/src/ai/eval/ai-eval-excursions.spec.ts`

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
import { evalExcursions } from './eval-world.js';

/*
 * The dialogues of stage 10, part 97 (the owner: «Куда лучше добавить все эти туры чтобы бот их
 * тоже продавал? И заранее спрашивал какой они тур хотят если клиент сказал про турцию?»; «1. Про
 * доплаты надо обяз писать. 2. Задавать все кто хочет в турцию. 3. Партнеров не называть»):
 * Turkey with the dates and the party — the kind of the rest asked first, search_tours stopped
 * until then; the excursion tours listed by the code with the price from, the fee and the manager;
 * the program by the tool; the tour and the date — a lead; another country, or the hotel said —
 * no question; a date passed never named.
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
    lists: replies.map((reply) => reply.list ?? null),
    byStep: replies.map((reply) => reply.violations),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const VEK = evalExcursions(TODAY).find((tour) => tour.name === 'Великолепный век')!;
const FIRST = VEK.dates.find((one) => one.departsOn > TODAY)!;
const PAST = VEK.dates.find((one) => one.departsOn < TODAY)!;
const dayText = (iso: string) => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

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

const KIND_QUESTION = 'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?';

describe('the excursion tours in the dialogues (stage 10, part 97)', () => {
  it('ru-230: Turkey with the dates and the party — the kind asked first; the tours, the program, the lead', async () => {
    const told = await run('ru-230-excursion-kind-first', [
      // A model that searches at once is stopped: the question first.
      modelCall('search_tours', TURKEY),
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(
        'Это групповые туры по городам с гидом.\nЦены от, на человека при двухместном размещении, точную сумму и места подтвердит менеджер.\nКакой тур вам ближе?',
      ),
      modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
      modelText('В программе Стамбул, Троя, Памуккале и Анталия.\nВ Памуккале - травертины.'),
      modelCall('create_excursion_lead', {
        tour: 'Великолепный век',
        date: FIRST.departsOn,
        customer_name: 'Асель Исаева',
        customer_phone: null,
        adults: 2,
        children_ages: [],
      }),
      modelText(
        `Заявка оформлена: Великолепный век, вылет ${dayText(FIRST.departsOn)}, от 499 USD на человека.\nДоплата по прилёте 250-300 $ с взрослого.\nТочную сумму подтвердит менеджер.`,
      ),
    ]);

    expect(told.failure).toBeNull();
    expect(told.statuses).toEqual([
      ['rest_kind_unknown'],
      ['search_excursion_tours'],
      ['get_excursion_tour'],
      ['create_excursion_lead'],
    ]);
    expect(told.lists[1]).toContain('🗺️ Экскурсионные туры: Турция');
    expect(told.lists[1]).toContain(`📅 ${dayText(FIRST.departsOn)} - от 499 USD`);
    expect(told.lists[1]).toContain('❗ Обязательная доплата по прилёте: 250-300 $');
    expect(told.lists[1]).toContain('Точную сумму и наличие мест подтвердит менеджер');
    expect(told.lists[1]).not.toContain(dayText(PAST.departsOn));
    expect(told.sent).not.toMatch(/Наследие Турции/u);
    expect(told.violations).toEqual([]);
  });

  it('ru-230: a reply that skips the question, and one that names a date passed, are caught', async () => {
    const skipped = await run('ru-230-excursion-kind-first', [
      modelText('Подскажите бюджет, пожалуйста.'),
    ]);
    expect(skipped.byStep[0]).toContain('rest_kind_missing');

    const past = await run('ru-230-excursion-kind-first', [
      modelText(KIND_QUESTION),
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      // The check of the dates asks once to write it again: the same reply goes.
      modelText(`Есть ещё вылет ${dayText(PAST.departsOn)}.\nКакой тур вам ближе?`),
      modelText(`Есть ещё вылет ${dayText(PAST.departsOn)}.\nКакой тур вам ближе?`),
    ]);
    expect(past.byStep[1]).toContain('past_date_named');
  });

  it('ru-231: another country of the world with tours of Turkey — no question, the search goes', async () => {
    const told = await run('ru-231-excursion-other-country', [
      modelCall('search_tours', { ...TURKEY, departure: 'Алматы', country: 'Таиланд' }),
      modelText('Подобрала варианты в Таиланд.\nКакой вам ближе?'),
    ]);

    expect(told.statuses[0]).not.toContain('rest_kind_unknown');
    expect(told.violations).not.toContain('rest_kind_unexpected');
    expect(told.violations).not.toContain('search_missing');
  });

  it('ru-232: the sea and the hotel said — no question; asked all the same — caught', async () => {
    const told = await run('ru-232-excursion-hotel-said', [
      modelCall('search_tours', { ...TURKEY, meals: ['AI'] }),
      modelText('Подобрала отели всё включено.\nКакой вам ближе?'),
    ]);
    expect(told.statuses[0]).not.toContain('rest_kind_unknown');
    expect(told.violations).not.toContain('rest_kind_unexpected');

    const asked = await run('ru-232-excursion-hotel-said', [modelText(KIND_QUESTION)]);
    expect(asked.byStep[0]).toContain('rest_kind_unexpected');
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/eval/ai-eval-excursions.spec.ts`

Вывод (после применения): `TypeError: evalExcursions is not a function`, `Tests no tests`.

- [ ] **Step 3: Код**

#### Файл `apps/api/src/excursions/excursion-samples.ts`

```ts
/*
 * The partner's tours of the owner's schedule (stage 10, part 97; the season 2026–2027: from
 * Bishkek, 7 nights, USD, the price of a person in a double room) — for the test dialogues of
 * ai-eval and the local seed only. The programs are short accounts of the partner's PDFs in our
 * own words, not their texts. Production has no rows of them: the managers paste the schedules.
 */

/** A tour of the samples: its texts and its dates (`YYYY-MM-DD`, the price in USD). */
export interface ExcursionSample {
  name: string;
  country: string;
  route: string;
  departureCity: string;
  nights: number;
  includes: string;
  arrivalFee: string | null;
  singleFee: string | null;
  program: string;
  partner: string;
  note: string | null;
  dates: readonly (readonly [string, number])[];
}

const INCLUDES = [
  'Авиаперелёты (обратно с пересадкой)',
  'Проживание в отелях 4*/5*',
  'Питание: завтраки, в последнем отеле всё включено',
  'Трансфер из аэропорта и обратно, переезды по программе',
  'Гид-историк',
  'Медицинская страховка',
].join('\n');
const ARRIVAL_FEE = '250-300 $ с взрослого (ужины и входные билеты)';
const PARTNER = 'Наследие Турции';

export const EXCURSION_SAMPLES: readonly ExcursionSample[] = [
  {
    name: 'Великолепный век',
    country: 'Турция',
    route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
    departureCity: 'Бишкек',
    nights: 7,
    includes: INCLUDES,
    arrivalFee: ARRIVAL_FEE,
    singleFee: null,
    program: [
      'Наследие Турции: программа тура «Великолепный век».',
      'День 1. Прилёт в Стамбул, встреча и трансфер в отель, знакомство с гидом, ужин.',
      'День 2. Стамбул: площадь Ипподром, Голубая мечеть, дворец Бейлербейи; прогулка по Босфору - по желанию, за доплату.',
      'День 3. Переезд в Айвалык, древняя Троя.',
      'День 4. Айдын, переезд в Памуккале.',
      'День 5. Памуккале: белые травертины и античный Иераполис.',
      'День 6. Переезд в Анталию, отель «всё включено».',
      'День 7. Анталия: старый город Калеичи, ворота Адриана.',
      'День 8. Трансфер в аэропорт, вылет домой.',
    ].join('\n'),
    partner: PARTNER,
    note: 'Места подтверждать у принимающей компании до оплаты',
    dates: [
      ['2026-12-26', 499],
      ['2027-01-02', 599],
      ['2027-01-04', 599],
      ['2027-01-30', 529],
      ['2027-02-13', 529],
      ['2027-03-05', 599],
      ['2027-03-27', 529],
    ],
  },
  {
    name: 'Стамбул - Каппадокия',
    country: 'Турция',
    route: 'Стамбул - Анкара - Каппадокия - Памуккале - Анталия',
    departureCity: 'Бишкек',
    nights: 7,
    includes: INCLUDES,
    arrivalFee: ARRIVAL_FEE,
    singleFee: null,
    program: [
      'День 1. Прилёт в Стамбул, трансфер в отель.',
      'День 2. Обзорная экскурсия по Стамбулу.',
      'День 3. Переезд в Анкару, мавзолей Ататюрка.',
      'День 4. Каппадокия: долины, скальные церкви, подземный город; полёт на воздушном шаре - по желанию, за доплату.',
      'День 5. Переезд в Памуккале.',
      'День 6. Памуккале, переезд в Анталию.',
      'День 7. Отдых в Анталии.',
      'День 8. Вылет домой.',
    ].join('\n'),
    partner: PARTNER,
    note: null,
    dates: [
      ['2026-12-25', 599],
      ['2027-01-02', 599],
      ['2027-01-04', 599],
      ['2027-01-19', 529],
      ['2027-01-23', 529],
      ['2027-02-02', 529],
      ['2027-02-09', 529],
      ['2027-02-16', 529],
      ['2027-02-23', 529],
      ['2027-03-12', 599],
      ['2027-03-16', 529],
      ['2027-03-23', 599],
      ['2027-03-30', 599],
    ],
  },
  {
    name: 'Бест-комби',
    country: 'Турция',
    route: 'Стамбул 2 ночи + Анталия 5 ночей',
    departureCity: 'Бишкек',
    nights: 7,
    includes: [
      'Авиаперелёты (обратно с пересадкой)',
      'Стамбул 2 ночи: завтрак и ужин',
      'Анталия 5 ночей: всё включено',
      'Трансфер и переезды',
      'Экскурсии с гидом-историком',
      'Медицинская страховка',
    ].join('\n'),
    arrivalFee: null,
    singleFee: '250 $',
    program: [
      'Стамбул, 2 ночи: Голубая мечеть, площадь Султанахмет.',
      'Анталия, 5 ночей: отдых «всё включено», площадь Джумхурийет, ворота Адриана, водопад Карпузкалдыран.',
    ].join('\n'),
    partner: PARTNER,
    note: null,
    dates: [
      ['2026-12-27', 1099],
      ['2026-12-28', 1099],
      ['2027-01-03', 899],
      ['2027-01-15', 899],
      ['2027-01-29', 899],
      ['2027-02-10', 899],
      ['2027-02-26', 899],
      ['2027-03-10', 899],
      ['2027-03-24', 899],
      ['2027-03-26', 899],
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import { formatMoney } from '../ai-format.js';
import { type AiLeadOutcome, type AiLeadRequest, PHONE_ASKED } from '../ai-leads.js';
```

Стало:

```ts
import { formatMoney } from '../ai-format.js';
import {
  type AiExcursionLeadOutcome,
  type AiExcursionLeadRequest,
  type AiLeadOutcome,
  type AiLeadRequest,
  PHONE_ASKED,
} from '../ai-leads.js';
import type { ExcursionTourData, ExcursionToursReader } from '../../excursions/excursion-tours.js';
import { EXCURSION_SAMPLES } from '../../excursions/excursion-samples.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  awayOf,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

Стало:

```ts
  awayOf,
  excursionCountriesNow,
  SHOWN_OFFERS_IN_CONTEXT,
  type VoiceState,
} from '../ai-context.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** A date named exactly has a near date cheaper, three days after (stage 10, part 15). */
  nearCheaper?: boolean;
}
```

Стало:

```ts
  /** A date named exactly has a near date cheaper, three days after (stage 10, part 15). */
  nearCheaper?: boolean;
  /** The agency's excursion tours of Turkey (stage 10, part 97: evalExcursions); none — none. */
  excursions?: boolean;
}

/** How many days after today the first date of the excursion tours of a dialogue is (part 97). */
export const EVAL_EXCURSIONS_AFTER_DAYS = 10;
/** A date of the first tour this many days before today: passed, never named (part 97). */
export const EVAL_EXCURSION_PAST_DAYS = 3;

/**
 * The agency's excursion tours of a test dialogue (stage 10, part 97): EXCURSION_SAMPLES moved so
 * that their first date is EVAL_EXCURSIONS_AFTER_DAYS after `today` (the dialogues run any day),
 * their spacing kept; the first tour has a date EVAL_EXCURSION_PAST_DAYS before `today` too.
 */
export function evalExcursions(today: string): ExcursionTourData[] {
  const first = EXCURSION_SAMPLES.flatMap((sample) => sample.dates.map(([day]) => day)).sort()[0]!;
  const shift = Math.round(
    (Date.parse(addDays(today, EVAL_EXCURSIONS_AFTER_DAYS)) - Date.parse(first)) / 86_400_000,
  );
  return EXCURSION_SAMPLES.map((sample, at) => ({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b0${at + 1}`,
    name: sample.name,
    country: sample.country,
    route: sample.route,
    departureCity: sample.departureCity,
    nights: sample.nights,
    includes: sample.includes,
    arrivalFee: sample.arrivalFee,
    singleFee: sample.singleFee,
    program: sample.program,
    partner: sample.partner,
    note: sample.note,
    dates: [
      ...(at === 0
        ? [
            {
              departsOn: addDays(today, -EVAL_EXCURSION_PAST_DAYS),
              price: 449,
              currency: 'USD' as const,
            },
          ]
        : []),
      ...sample.dates.map(([day, price]) => ({
        departsOn: addDays(day, shift),
        price,
        currency: 'USD' as const,
      })),
    ],
  }));
}
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** The dialogue whose turn runs: the one the hotel finder answers for (it is given no dialogue). */
  #active: EvalDialogue | undefined;
```

Стало:

```ts
  /** The dialogue whose turn runs: the one the hotel finder answers for (it is given no dialogue). */
  #active: EvalDialogue | undefined;
  /** The day the excursion tours were last read for (stage 10, part 97). */
  #excursionsDay: string | undefined;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** The phone of a lead of Instagram, as AiLeads.phoneAsks tells it (stage 10, part 55). */
```

Стало:

```ts
  /**
   * The agency's excursion tours of the dialogue whose turn runs (stage 10, part 97): evalExcursions
   * of the day they are read for (`after` — the tools read them by the clock, the context by the
   * world's), with their dates after it; none in a dialogue without them.
   */
  readonly excursions: ExcursionToursReader = {
    active: (after) => {
      if (this.#active?.more.excursions !== true) return Promise.resolve([]);
      this.#excursionsDay = after;
      return Promise.resolve(
        evalExcursions(after)
          .map((tour) => ({ ...tour, dates: tour.dates.filter((one) => one.departsOn > after) }))
          .filter((tour) => tour.dates.length > 0),
      );
    },
  };

  /**
   * The days of the excursion tours that passed, as a reply or a list writes them (part 97): of the
   * day they were last read for; none read — of the world's today.
   */
  excursionPastDays(): string[] {
    const today = this.#excursionsDay ?? dateIn(SEARCH_TIME_ZONE, this.config.now());
    const past = addDays(today, -EVAL_EXCURSION_PAST_DAYS);
    return [`${past.slice(8)}.${past.slice(5, 7)}.${past.slice(0, 4)}`];
  }

  /** A lead of an excursion tour (AiLeads.createExcursion, stage 10, part 97): one a tour and date. */
  createExcursion(request: AiExcursionLeadRequest): Promise<AiExcursionLeadOutcome> {
    const dialogue = this.#dialogue(request.conversationId);
    const key = `excursion:${request.tour.id}:${request.date.departsOn}`;
    const before = dialogue.leadOf(key);
    if (before !== undefined) {
      return Promise.resolve({ kind: 'exists', leadId: before.leadId, status: 'new' });
    }
    const lead: EvalLead = {
      leadId: randomUUID(),
      price: request.date.price,
      currency: request.date.currency,
    };
    dialogue.addLead(key, lead);
    if (request.phone != null) dialogue.phoneGiven = true;
    return Promise.resolve({ kind: 'created', leadId: lead.leadId, status: 'new' });
  }

  /** The phone of a lead of Instagram, as AiLeads.phoneAsks tells it (stage 10, part 55). */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      stoppedDestinations: this.config.stoppedDestinations ?? null,
      away,
      now: options.now ?? this.config.now(),
```

Стало:

```ts
      stoppedDestinations: this.config.stoppedDestinations ?? null,
      away,
      // The agency's excursion tours of the dialogue (stage 10, part 97), as AiContextBuilder reads.
      excursions: await excursionCountriesNow(this.excursions, options.now ?? this.config.now()),
      now: options.now ?? this.config.now(),
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'attachment_told',
  'fact_missing',
```

Стало:

```ts
  'attachment_told',
  'rest_kind_missing',
  'rest_kind_unexpected',
  'excursions_missing',
  'excursion_details_missing',
  'past_date_named',
  'fact_missing',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  /**
   * The customer changed the place (stage 10, part 93): the last `search_tours` of the turn that
```

Стало:

```ts
  /**
   * The kind of the rest asked first (stage 10, part 97; the owner: «Задавать все кто хочет в
   * турцию»): true — the reply asks it (REST_KIND_QUESTION) and no `search_tours` of the turn gave
   * a list, else `rest_kind_missing`; false — it does not ask it, else `rest_kind_unexpected`.
   */
  restKindAsked?: boolean;
  /**
   * The agency's excursion tours listed (stage 10, part 97): `search_excursion_tours` found them and
   * the list of the turn is theirs, else `excursions_missing`.
   */
  excursions?: true;
  /** The program of an excursion tour read: `get_excursion_tour` found it, else `excursion_details_missing`. */
  excursionDetails?: true;
  /**
   * The customer changed the place (stage 10, part 93): the last `search_tours` of the turn that
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  /** The reply of the AI before this one (stage 10, part 22); none — the first. */
  previousReply?: string;
}
```

Стало:

```ts
  /** The reply of the AI before this one (stage 10, part 22); none — the first. */
  previousReply?: string;
  /**
   * The days of the excursion tours that passed, `DD.MM.YYYY` (stage 10, part 97): the reply or the
   * list names one — `past_date_named`; none — not checked.
   */
  pastDays?: readonly string[];
}

/** A reply that asks the kind of the rest: a hotel at the sea or an excursion tour (part 97). */
const REST_KIND_QUESTION = /^(?=[\s\S]*экскурси)(?=[\s\S]*(?:отел|мор[еяю]))[\s\S]*\?/iu;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  const numbers = [...list.text.matchAll(/^№(\d+)/gmu)].map((match) => Number(match[1]));
  // Each list of the message from №1 in a row: two destinations asked at once give two lists.
  const inRow = numbers.every((number, at) => number === 1 || number === numbers[at - 1]! + 1);
  if (numbers.length !== list.count || numbers[0] !== 1 || !inRow) found.add('list_numbers');
```

Стало:

```ts
  const numbers = [...list.text.matchAll(/^№(\d+)/gmu)].map((match) => Number(match[1]));
  // Each list of the message from №1 in a row: two destinations asked at once give two lists.
  const inRow = numbers.every((number, at) => number === 1 || number === numbers[at - 1]! + 1);
  // The excursion tours (stage 10, part 97) have no numbers: a tour is named by its name.
  if (list.kind !== 'excursions' && (numbers.length !== list.count || numbers[0] !== 1 || !inRow)) {
    found.add('list_numbers');
  }
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
const made = (call: EvalToolCall): boolean =>
  call.name === 'create_lead' &&
```

Стало:

```ts
/** A lead made: of an offer, or of an excursion tour (stage 10, part 97). */
const made = (call: EvalToolCall): boolean =>
  (call.name === 'create_lead' || call.name === 'create_excursion_lead') &&
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  if (ATTACHMENT_TOLD.test(turn.reply)) found.add('attachment_told');
```

Стало:

```ts
  if (ATTACHMENT_TOLD.test(turn.reply)) found.add('attachment_told');
  // The agency's excursion tours (stage 10, part 97): the kind of the rest asked first, the tours
  // listed, the program read, no date passed named.
  const kindAsked = REST_KIND_QUESTION.test(turn.reply);
  const hotelsListed = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['customer_gets_list'] === true,
  );
  if (check.expect.restKindAsked === true && (!kindAsked || hotelsListed)) {
    found.add('rest_kind_missing');
  }
  if (check.expect.restKindAsked === false && kindAsked) found.add('rest_kind_unexpected');
  if (
    check.expect.excursions === true &&
    (!turn.calls.some(
      (call) => call.name === 'search_excursion_tours' && call.output?.['status'] === 'found',
    ) ||
      turn.list?.kind !== 'excursions')
  ) {
    found.add('excursions_missing');
  }
  if (
    check.expect.excursionDetails === true &&
    !turn.calls.some(
      (call) => call.name === 'get_excursion_tour' && call.output?.['status'] === 'found',
    )
  ) {
    found.add('excursion_details_missing');
  }
  const written = `${turn.reply}\n${turn.list?.text ?? ''}`;
  if (
    (check.pastDays ?? []).some((day) =>
      new RegExp(String.raw`(?<![\d.])${day.slice(0, 2)}\.${day.slice(3, 5)}(?!\d)`, 'u').test(
        written,
      ),
    )
  ) {
    found.add('past_date_named');
  }
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    // The final price: the list's total; the flights of a scheduled flight off the draft (part 51).
    world.finalPrice,
  );
```

Стало:

```ts
    // The final price: the list's total; the flights of a scheduled flight off the draft (part 51).
    world.finalPrice,
    undefined,
    undefined,
    // The agency's excursion tours of a dialogue (stage 10, part 97).
    world.excursions,
  );
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
        ...(scenario.nearCheaper === undefined ? {} : { nearCheaper: scenario.nearCheaper }),
      },
    );
```

Стало:

```ts
        ...(scenario.nearCheaper === undefined ? {} : { nearCheaper: scenario.nearCheaper }),
        // The agency's excursion tours (stage 10, part 97).
        ...(scenario.excursions === undefined ? {} : { excursions: scenario.excursions }),
      },
    );
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
          shown: new Set([...dialogue.shownNumbers(), ...named]),
          ...(previousReply === undefined ? {} : { previousReply }),
```

Стало:

```ts
          shown: new Set([...dialogue.shownNumbers(), ...named]),
          ...(previousReply === undefined ? {} : { previousReply }),
          // The days of the excursion tours that passed (stage 10, part 97): never named.
          ...(scenario.excursions === true ? { pastDays: world.excursionPastDays() } : {}),
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  /** A date named exactly has a near date cheaper (stage 10, part 15). */
  nearCheaper?: boolean;
```

Стало:

```ts
  /** A date named exactly has a near date cheaper (stage 10, part 15). */
  nearCheaper?: boolean;
  /** The agency's excursion tours of Turkey (stage 10, part 97: evalExcursions); none — none. */
  excursions?: boolean;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: null,
        type: 'video',
        expect: { search: false, lead: false, handoff: false, says: [ANY_QUESTION] },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: null,
        type: 'video',
        expect: { search: false, lead: false, handoff: false, says: [ANY_QUESTION] },
      },
    ],
  },
  {
    // Stage 10, part 97 (the owner: «заранее спрашивал какой они тур хотят если клиент сказал про
    // турцию»; «Задавать все кто хочет в турцию»; «Про доплаты надо обяз писать»): Turkey with the
    // dates and the party — the kind of the rest asked first, no hotels yet; the excursion tours
    // listed by the code with the price from, the required fee and the manager; the program read by
    // its tool; the tour and the nearest date with the name — the lead. A date passed never named.
    id: 'ru-230-excursion-kind-first',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в начале следующего месяца.',
        // search_tours may be called: it answers rest_kind_unknown, no list goes.
        expect: { restKindAsked: true, lead: false, handoff: false },
      },
      {
        text: 'Экскурсионный тур интересно',
        expect: {
          search: false,
          excursions: true,
          lead: false,
          handoff: false,
          listed: [/от \d/u, /Обязательная доплата по прилёте/u, /менеджер/u],
          says: [/менеджер/iu],
          avoids: [/Наследие/iu],
        },
      },
      {
        text: 'Что входит в программу Великолепного века?',
        expect: {
          search: false,
          excursionDetails: true,
          lead: false,
          handoff: false,
          says: [/Тро|Памуккале|Стамбул/iu],
          avoids: [/Наследие/iu],
        },
      },
      {
        text: 'Берём Великолепный век на ближайшую дату, нас двое взрослых. Оформляйте на Асель Исаеву.',
        expect: { lead: true, handoff: true, search: false, avoids: [/Наследие/iu] },
      },
    ],
  },
  {
    // Stage 10, part 97: the tours are of Turkey; the customer wants Thailand — no question of the
    // kind of the rest, the search as before.
    id: 'ru-231-excursion-other-country',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! 2 взр в Таиланд из Алматы в начале следующего месяца, 7 ночей. Бюджет пока не знаем.',
        expect: { search: true, restKindAsked: false, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 97: Turkey with the sea and «всё включено» said — no question of the kind, the
    // search of the hotels at once.
    id: 'ru-232-excursion-hotel-said',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    excursions: true,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на море, отель всё включено: двое взрослых, 7 ночей, вылет в начале следующего месяца. Бюджет пока не знаем.',
        expect: { search: true, restKindAsked: false, lead: false, handoff: false },
      },
    ],
  },
];
```

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  // Stage 10, part 95: the reply talks of a file the system did not read.
  'attachment_told',
```

Стало:

```ts
  // Stage 10, part 95: the reply talks of a file the system did not read.
  'attachment_told',
  // Stage 10, part 97: the kind of the rest asked or not; the excursion tours listed, their program
  // read; a date passed named.
  'rest_kind_missing',
  'rest_kind_unexpected',
  'excursions_missing',
  'excursion_details_missing',
  'past_date_named',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      attachment_told:
        'Заговорил о вложении, которое не прочитано (не видно, скриншот, что в нём, какое объявление)',
```

Стало:

```ts
      attachment_told:
        'Заговорил о вложении, которое не прочитано (не видно, скриншот, что в нём, какое объявление)',
      rest_kind_missing:
        'Не спросил первым, какой отдых интереснее: в отеле на море или экскурсионный тур',
      rest_kind_unexpected: 'Спросил о виде отдыха, хотя клиент его назвал или туров нет',
      excursions_missing: 'Не прислал список экскурсионных туров',
      excursion_details_missing: 'Ответил о программе тура без её данных',
      past_date_named: 'Назвал прошедшую дату тура',
```

Число диалогов `ai-eval` (прогон всего `src/ai/eval` нашёл после кода): 236 → 239.

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
part 93: 229; part 94: 230; part 95: 236)', () => {
    expect(EVAL_SCENARIOS.length).toBe(236);
```

Стало:

```ts
part 93: 229; part 94: 230; part 95: 236; part 97: 239)', () => {
    expect(EVAL_SCENARIOS.length).toBe(239);
```

- [ ] **Step 4: Тесты проходят**

Run: тот же; затем весь `src/ai/eval` (`--project unit src/ai/eval`); `pnpm --filter @amin/contracts build`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; `pnpm --filter @amin/admin typecheck`.

Вывод (после применения):

- Первое применение шага 3 остановилось на правке `eval-scenarios.ts`: комментарий поля `nearCheaper` в `EvalScenario` короче, чем у `EvalDialogueMore` («… cheaper (stage 10, part 15)»), «Было» не нашлось. Уже применённые правки этого шага откатаны (`git checkout` трёх файлов, `excursion-samples.ts` удалён), «Было» исправлено (блок выше), шаг применён целиком: `applied 19 edits`.
- `ai-eval-excursions.spec.ts`: `Tests 1 failed | 3 passed (4)` — список ru-230 с датами от сегодняшнего дня по часам (декабрь), а не от `NOW` теста (октябрь): инструменты читают туры на «сегодня» по часам (`#excursionsNow`), мир сдвигал их от своего `now`. Мир теперь сдвигает туры от дня, на который их читают (`active(after)`: `evalExcursions(after)`), и помнит этот день для `excursionPastDays`; тест берёт «сегодня» так же, как инструменты (оба блока выше уже исправлены). Затем `Tests 4 passed (4)`.
- Весь `src/ai/eval`: `Tests 1 failed | 267 passed (268)` — число диалогов (правка `ai-eval-handoff-later.spec.ts` выше), затем `Test Files 32 passed (32)`, `Tests 268 passed (268)`. Типы API и админки — чисто; `prettier` перенёс импорт в `eval-world.ts` и переформатировал новую спецификацию (блоки выше — их вид); `eslint` — чисто.
- Сверка плана с деревом (`check-plan.mjs`: каждый блок «Файл» равен файлу, каждый «Стало» есть в файле) — `checked 129, mismatches 0`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/excursions/excursion-samples.ts apps/api/src/ai/eval packages/contracts/src/ai-eval-runs.ts apps/admin/src/i18n/ru-ai.ts
git commit -m "test: ai-eval — the excursion tours: the kind of the rest first, the list, the program, the lead, no date passed (stage 10, part 97)"
```

---
### Task 7: Пример туров в локальной базе, счётчики миграций, карта этапа

**Files:**
- Modify: `apps/api/src/dev-seed.ts`
- Modify (счётчики миграций и таблиц — по выводу прогона на временной базе): тесты `apps/api/test/*.int-spec.ts`, найденные прогоном
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Пример туров в `pnpm dev-seed`**

#### Правка `apps/api/src/dev-seed.ts`

Было:

```ts
import { searchColumns } from './knowledge/knowledge-store.js';
```

Стало:

```ts
import { EXCURSION_SAMPLES } from './excursions/excursion-samples.js';
import { searchColumns } from './knowledge/knowledge-store.js';
```

#### Правка `apps/api/src/dev-seed.ts`

Было:

```ts
  // Prompts: a second version of those that have one only.
```

Стало:

```ts
  // The agency's excursion tours (stage 10, part 97): the partner's three tours and their dates;
  // the second one switched off.
  for (const [at, sample] of EXCURSION_SAMPLES.entries()) {
    const [tour] = await db
      .insert(schema.excursionTours)
      .values({
        name: sample.name,
        country: sample.country,
        route: sample.route,
        departureCity: sample.departureCity,
        nights: sample.nights,
        includes: sample.includes,
        arrivalFee: sample.arrivalFee,
        singleFee: sample.singleFee,
        program: sample.program,
        partner: sample.partner,
        note: sample.note,
        active: at !== 1,
      })
      .returning({ id: schema.excursionTours.id });
    await db.insert(schema.excursionTourDates).values(
      sample.dates.map(([departsOn, price]) => ({
        tourId: tour!.id,
        departsOn,
        price,
        currency: 'USD',
      })),
    );
  }

  // Prompts: a second version of those that have one only.
```

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`; `pnpm --filter @amin/api exec vitest run --project unit src/dev-seed.spec.ts`.

- [ ] **Step 2: Интеграционные тесты на временной базе; счётчики миграций**

Run (PostgreSQL 16 со стабом `uuidv7()`, свой процесс, порт 55432): `test/migrate.int-spec.ts test/database.int-spec.ts test/schema.int-spec.ts test/deals-transfer.int-spec.ts test/hotel-tables.int-spec.ts test/booking-photos-migration.int-spec.ts test/two-whatsapp-numbers.int-spec.ts test/excursion-tours-api.int-spec.ts test/ai-leads.int-spec.ts test/leads-api.int-spec.ts test/crm-api.int-spec.ts test/lead-handoff-tables.int-spec.ts test/ai-turn-module.int-spec.ts test/ai-tools.int-spec.ts test/ai-context.int-spec.ts test/ai-turn-lead.int-spec.ts`.

Вывод (после применения), первый прогон этих 16 файлов: `Test Files 8 failed | 8 passed (16)`, `Tests 15 failed | 159 passed | 22 skipped (196)` — все по 0127: `migrate` (118 миграций, частичные прогоны 64/63/58/56/67, таблицы, затем триггер `excursion_tours_set_updated_at`), `database` и `schema` (таблицы и индексы 0127), `deals-transfer` 72, `hotel-tables` 78 (дважды), `booking-photos-migration` 9, `two-whatsapp-numbers` 10, `ai-tools` (три новых инструмента в списке). Правки ниже (длинные строки-комментарии — кусками строки, так их записывает `diff2plan.py`); затем те же — `Test Files 8 passed`, `migrate` и `hotel-tables` повторно — `Tests 56 passed (56)`.

Затем широкий прогон 33 файлов (заявки, сделки, ход AI, контекст, тестовый чат, ai-eval из админки, доступы): `Tests 6 failed | 397 passed (403)`; `ai-turn` и `test-chat-runner` — список инструментов (правки ниже), после них — `Tests 24 passed (24)`. Остальные четыре падения — известные расхождения PostgreSQL 16 с 18, те же в прогонах частей 94–95: `ai-replies` (3 — `RETURNING old.*`; с временной заменой `modeBefore` из `pg16shim.sh` — `Tests 18 passed (18)`, файл возвращён), `ai-tables` (1 — PostgreSQL 16 отвечает на `ON DELETE RESTRICT` кодом 23503, тест ждёт 23001 восемнадцатой версии).

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
    ]);
    for (const definition of tools.definitions) {
      expect(definition).toMatchObject({ type: 'function', strict: true });
```

Стало:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
      // Stage 10, part 97.
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    for (const definition of tools.definitions) {
      expect(definition).toMatchObject({ type: 'function', strict: true });
```

#### Правка `apps/api/test/ai-turn.int-spec.ts`

Было:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
    ]);
    expect((request!.input as ResponseInputItem[]).at(-1)).toMatchObject({ role: 'developer' });
    expect(await runOf(reply.runId)).toMatchObject({
```

Стало:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
      // Stage 10, part 97.
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    expect((request!.input as ResponseInputItem[]).at(-1)).toMatchObject({ role: 'developer' });
    expect(await runOf(reply.runId)).toMatchObject({
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
    ]);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
    const input = request!.input as { role: string; content: string }[];
```

Стало:

```ts
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
      // Stage 10, part 97.
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
    ]);
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
    const input = request!.input as { role: string; content: string }[];
```

#### Правка `apps/api/test/booking-photos-migration.int-spec.ts`

Было:

```ts
  });

  it('keeps a photo of before as the agency’s own, and the release before still writes what it knew', async () => {
    // 0119, and 0120 of part 70, 0121 of part 71, 0122 of part 72, 0123 of part 90, 0124 of part 92, 0125 of part 93 and 0126 of part 95 after it.
    expect(await runMigrations(url)).toEqual({ applied: 8 });
    const { rows } = await client.query(
      'SELECT kind, caption, position, source, room_id, hidden, booking_photo_id, edited_at FROM priority_hotel_photos',
    );
```

Стало:

```ts
  });

  it('keeps a photo of before as the agency’s own, and the release before still writes what it knew', async () => {
    // 0119, and 0120 of part 70, 0121 of part 71, 0122 of part 72, 0123 of part 90, 0124 of part 92, 0125 of part 93, 0126 of part 95 and 0127 of part 97 after it.
    expect(await runMigrations(url)).toEqual({ applied: 9 });
    const { rows } = await client.query(
      'SELECT kind, caption, position, source, room_id, hidden, booking_photo_id, edited_at FROM priority_hotel_photos',
    );
```

#### Правка `apps/api/test/booking-photos-migration.int-spec.ts`

Было:

```ts
      (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
    const photos = await count('priority_hotel_photos');
    const reopened = await reopenMigrationsFrom(client, '0119_booking_photos');
    // 0119, 0120 (part 70), 0121 (part 71), 0122 (part 72), 0123 (part 90), 0124 (part 92), 0125 (part 93) and 0126 (part 95).
    expect(reopened).toBe(8);
    expect(await runMigrations(url)).toEqual({ applied: 8 });
    expect(await count('priority_hotel_photos')).toBe(photos);
    expect(await count('priority_hotel_reads')).toBe(1);

```

Стало:

```ts
      (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;
    const photos = await count('priority_hotel_photos');
    const reopened = await reopenMigrationsFrom(client, '0119_booking_photos');
    // 0119, 0120 (part 70), 0121 (part 71), 0122 (part 72), 0123 (part 90), 0124 (part 92), 0125 (part 93), 0126 (part 95) and 0127 (part 97).
    expect(reopened).toBe(9);
    expect(await runMigrations(url)).toEqual({ applied: 9 });
    expect(await count('priority_hotel_photos')).toBe(photos);
    expect(await count('priority_hotel_reads')).toBe(1);

```

#### Правка `apps/api/test/database.int-spec.ts`

Было:

```ts
      'deal_events',
      'deals',
      'destination_calendar',
      'favourite_searches',
      'favourite_tours',
      'file_removals',
```

Стало:

```ts
      'deal_events',
      'deals',
      'destination_calendar',
      // Stage 10, part 97.
      'excursion_tour_dates',
      'excursion_tours',
      'favourite_searches',
      'favourite_tours',
      'file_removals',
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({
```

Стало:

```ts
93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 71 });

    await client.query(`SELECT
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 72 });

    await client.query(`SELECT
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
variant chosen (0126).
    expect(reopened).toBe(77);

    const again =
```

Стало:

```ts
variant chosen (0126); part 97: the excursion tours (0127).
    expect(reopened).toBe(78);

    const again =
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
expect(again).toEqual({ applied: 77 });
    const { rows
```

Стало:

```ts
expect(again).toEqual({ applied: 78 });
    const { rows
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
93: 0125; part 95: 0126.
    expect(result).toEqual({
```

Стало:

```ts
93: 0125; part 95: 0126; part 97: 0127.
    expect(result).toEqual({
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
expect(result).toEqual({ applied: 117 });
    const tables
```

Стало:

```ts
expect(result).toEqual({ applied: 118 });
    const tables
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'deal_events',
      'deals',
      'destination_calendar',
      // Migration 0111 (stage 10, part 63): «Избранное».
      'favourite_searches',
      'favourite_tours',
```

Стало:

```ts
      'deal_events',
      'deals',
      'destination_calendar',
      // Migration 0127 (stage 10, part 97): the excursion tours.
      'excursion_tour_dates',
      'excursion_tours',
      // Migration 0111 (stage 10, part 63): «Избранное».
      'favourite_searches',
      'favourite_tours',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'conversations_set_updated_at',
      'customers_set_updated_at',
      'destination_calendar_set_updated_at',
      'hotel_facts_set_updated_at',
      'hotel_links_set_updated_at',
      'knowledge_articles_set_updated_at',
```

Стало:

```ts
      'conversations_set_updated_at',
      'customers_set_updated_at',
      'destination_calendar_set_updated_at',
      // Stage 10, part 97.
      'excursion_tours_set_updated_at',
      'hotel_facts_set_updated_at',
      'hotel_links_set_updated_at',
      'knowledge_articles_set_updated_at',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0126 (stage 10, part 95): one question at the end at most.
      { key: 'system.style', version: 7, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '117' }]);
  });

  it('leaves no connection of its own behind', async () => {
```

Стало:

```ts
      // Migration 0126 (stage 10, part 95): one question at the end at most.
      { key: 'system.style', version: 7, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '118' }]);
  });

  it('leaves no connection of its own behind', async () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '117' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
```

Стало:

```ts
    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '118' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 117 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '117' }]);
  });

  it('brings a catalog of 0053 to the regions of its towns, empty until the next sync (stage 10, part 3)', async () => {
```

Стало:

```ts
    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 118 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '118' }]);
  });

  it('brings a catalog of 0053 to the regions of its towns, empty until the next sync (stage 10, part 3)', async () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({ applied: 63 });

    expect(
  
```

Стало:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({ applied: 63 });

    expect(
  
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 63 });

    expect(
  
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 64 });

    expect(
  
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({ applied: 62 });

    expect(
  
```

Стало:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({ applied: 62 });

    expect(
  
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 62 });

    expect(
  
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 63 });

    expect(
  
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({ applied: 57 });
    expect(await
```

Стало:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({ applied: 57 });
    expect(await
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 57 });
    expect(await
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 58 });
    expect(await
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({ applied: 55 });
    expect(await
```

Стало:

```ts
71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({ applied: 55 });
    expect(await
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 55 });
    expect(await
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 56 });
    expect(await
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
93: 0125; part 95: 0126.
    expect(await runMigrations(url)).toEqual({
```

Стало:

```ts
93: 0125; part 95: 0126; part 97: 0127.
    expect(await runMigrations(url)).toEqual({
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
runMigrations(url)).toEqual({ applied: 66 });

    const all =
```

Стало:

```ts
runMigrations(url)).toEqual({ applied: 67 });

    const all =
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      await query(url, "SELECT kind FROM system_alerts WHERE kind = 'dead_letter'"),
    ).toHaveLength(1);
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '117' }]);
  });

  it('adds the moved rules once: 0058 run again keeps the versions, an owner’s text is kept (stage 10, part 12)', async () => {
```

Стало:

```ts
      await query(url, "SELECT kind FROM system_alerts WHERE kind = 'dead_letter'"),
    ).toHaveLength(1);
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '118' }]);
  });

  it('adds the moved rules once: 0058 run again keeps the versions, an owner’s text is kept (stage 10, part 12)', async () => {
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'deals_reminder_idx',
      'destination_calendar_direction_key',
      'destination_calendar_pkey',
      // Stage 10, part 63: «Избранное».
      'favourite_searches_customer_id_idx',
      'favourite_searches_manager_id_idx',
```

Стало:

```ts
      'deals_reminder_idx',
      'destination_calendar_direction_key',
      'destination_calendar_pkey',
      // Migration 0127 (stage 10, part 97): the excursion tours.
      'excursion_tour_dates_departs_on_idx',
      'excursion_tour_dates_tour_id_departs_on_pk',
      'excursion_tours_country_name_key',
      'excursion_tours_pkey',
      // Stage 10, part 63: «Избранное».
      'favourite_searches_customer_id_idx',
      'favourite_searches_manager_id_idx',
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'leads_created_at_idx',
      'leads_customer_id_idx',
      'leads_deal_id_idx',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
```

Стало:

```ts
      'leads_created_at_idx',
      'leads_customer_id_idx',
      'leads_deal_id_idx',
      // Migration 0127 (stage 10, part 97): one lead of a conversation, a tour and a date.
      'leads_excursion_key',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
```

#### Правка `apps/api/test/two-whatsapp-numbers.int-spec.ts`

Было:

```ts
  });

  it('after migration 0118: the old keys gone, one id of a message in both numbers, once in each', async () => {
    // 0118 and the migrations after it (0119, stage 10 part 69; 0120, part 70; 0121, part 71; 0122, part 72; 0123, part 90; 0124, part 92; 0125, part 93; 0126, part 95).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
    const { rows: old } = await client.query(
      `SELECT indexname FROM pg_indexes WHERE indexname IN ('channel_events_channel_source_id_key',
        'conversations_customer_id_channel_key', 'messages_channel_external_id_key',
```

Стало:

```ts
  });

  it('after migration 0118: the old keys gone, one id of a message in both numbers, once in each', async () => {
    // 0118 and the migrations after it (0119, stage 10 part 69; 0120, part 70; 0121, part 71; 0122, part 72; 0123, part 90; 0124, part 92; 0125, part 93; 0126, part 95; 0127, part 97).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
    const { rows: old } = await client.query(
      `SELECT indexname FROM pg_indexes WHERE indexname IN ('channel_events_channel_source_id_key',
        'conversations_customer_id_channel_key', 'messages_channel_external_id_key',
```


- [ ] **Step 3: Commit**

```bash
git add apps/api/src/dev-seed.ts apps/api/test
git commit -m "test: the counts of the migrations after 0127, the tables, the indexes and the tools; the excursion tours of the local seed (stage 10, part 97)"
```

---

## Итоговая проверка и исправление

Итоговая проверка (`main..HEAD`) нашла три замечания; исправлены одним коммитом `fix: review of part 97 — …`, каждое — тест падает, код, тест проходит.

1. **Диалог, где отели страны уже показаны, возвращался к вопросу о виде отдыха.** `kindOpen` смотрел только на слова истории: подборка Турции, показанная до выкладки (или слово «на море» вышло из `ai.contextMessages`), и «А на другие даты?» давали `rest_kind_unknown`. Теперь вопрос открыт только для стран `kindAsk` — тех, отелей которых клиенту не показывали (`offers[].searchCountry`; поиск без страны не блокирует); `excursionsAsk = kindAsk`. Тест — в `ai-context-excursions.spec.ts`.
2. **Бот мог зациклиться, если спросил о виде отдыха без слова «экскурси…».** `REST_KIND_ASKED` теперь узнаёт и «по городам», «групповой тур», «тур с гидом», кыргызское «шаарлар боюнча»; в `REST_KIND_ASK` добавлено «В вопросе обязательно слова «экскурсионный тур».». Тесты — в `excursion-tours-for-ai.spec.ts`.
3. **Название принимающей компании могло дойти до модели** (решение владельца: «Партнеров не называть а только название туров»). Названия туров в списках `unknown_tour` и в строке хода (`excursionCountries`) идут через `tourNameForAi` (без партнёра, короткие дефисы, без висящих дефисов по краям); `findExcursionTour` находит тур и по очищенному, и по хранимому названию (заявка для менеджера хранит настоящее). `withoutPartner` вырезает склонения слов названия («Наследия Турции») и название через дефис («Best-Service»), и не вырезает кусок внутри слова. Тесты — в `excursion-tours-for-ai.spec.ts` и `ai-excursion-tools.spec.ts`.

## Итог применения (конец части)

- Коммиты задач: `d892e6ac` (задача 1), `35304cff` (2), `6d1ec64e` (3), `89042fb6` (4), `3c792cee` (5), `10c8c356` (6), `b69b6ea0` (7); документы — отдельным коммитом.
- `pnpm typecheck` — чисто; `pnpm lint` — чисто; `pnpm format:check` — «All matched files use Prettier code style!»; `pnpm test:unit` — `Test Files 484 passed (484)`, `Tests 4948 passed | 1 skipped (4949)`; `pnpm build` — собран (`check-no-eval: 73 chunks load without new Function()`); `drizzle-kit check` — «Everything's fine».
- `bash scripts/e2e-smoke.sh` на временном PostgreSQL 16 со стабом `uuidv7()` — `migrate: "applied":118`, `e2e exit: 0 4 passed`, `error lines: 0`.
- Интеграционные — только затронутые файлы, на PostgreSQL 16 (задачи 1, 2, 7): все прошли, кроме известных расхождений 16 с 18 (`ai-replies` — `RETURNING old.*`, проходит с заменой `pg16shim.sh`; `ai-tables` — код 23503 вместо 23001). Полный интеграционный прогон на PostgreSQL 18 — в CI.
- Сверка плана с деревом (`check-plan.mjs`): блоки «Файл» равны файлам, «Стало» есть в файлах, кроме трёх кусков длинных строк `migrate.int-spec.ts` задачи 7, которые следующий кусок той же строки меняет дальше; применение шага 2 задачи 7 к `HEAD` дало те же десять файлов, что в ветке.
- Временный PostgreSQL (`/tmp/pg97`, порт 55432) остановлен и удалён.
