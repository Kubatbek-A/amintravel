# Этап 10, часть 51 — факты о перелёте: рейсы регулярных туров из черновика брони, самолёт, длительность, пересадка; правило бота; номера семьи с подростком

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть добавляет обращение к методу бронирования поставщика (`Booking_GetFreights`), меняет то, что бот говорит о перелёте, правила продаж (миграция 0093) и вопрос о номерах до поиска: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (последняя задача).

**Источник.** Владелец по живому диалогу 01.12.2026: «также нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время и т.д. просмотри документацию api чтобы правильно получить всю возможную информацию». В диалоге клиент спросил «можно вылеты с флай дубай, какой авиаперелет лучше? Эйр арабия или флай дубай… они кормят?» — бот ответил «расписание, багаж и питание пока не подтверждены, уточнит менеджер», хотя у Air Arabia в `get_offer_details` уже были `flight_there`/`flight_back` с временем и багажом (20 кг + 10 кг). Задание координатора (пп. 1–6) и его живая проба на сервере 01.12 (ключ Kompas, только чтение и черновик без сохранения). Пункт 5 — правило 1 владельца о номерах («Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить»).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-51` от `main` (`5e21991a`: части 44–50 слиты и выложены), worktree `.worktrees/s10p51`: новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», числа миграций в тестах — командой шага; коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `5e21991a`, проба координатора 01.12)

1. **Монитор рейсов.** `FreightMonitor_FREIGHTSBYPACKET` у блочного тура («AE: Шарджа из Бишкека (Air Arabia)») отдаёт рейс полностью: `G9313*`, авиакомпанию, `transportType: "AIRBUS-320"`, 04:15 → 06:55, BSZ/SHJ, багаж 20 и ручную кладь 10. У GDS-тура («AE: Дубай из Бишкека (GDS: Flydubai)») — заглушку `name: "Регулярный"` без времени; `readFlight` её отбрасывает, у модели `flight_there: null` — «номер и время подтвердит менеджер».
2. **Самолёт.** Адаптер уже читает `transportType` в `SupplierFlight.aircraft`, контракт `FlightLeg.aircraft` его несёт, но `flightForAi` его не отдаёт — модель тип самолёта не видит. Длительности перелёта у модели нет; время монитора — местное у каждого аэропорта (справочник, раздел 14: Бишкек 04:15 → Шарджа 06:55 — 4 ч 40 мин).
3. **Рейсы GDS в брони.** `Booking_Init` (`booking_type=packet`) → `Booking_GetClaimInfo`: `is_gds_freight: true`, `freights: null` → `Booking_GetFreights` (GET, `claim_guid`): первый ответ может быть `{"error":5000051,"message":"GDS flights search in progress"}`, затем объект `offer_guid → [рейсы]`: `name` («FZ 1690»), `datebeg`, `src_time`, `src_port_alias` (BSZ), `trg_time`, `trg_port_alias` (DXB), `dateend` (у обратного FZ 1689 — 21.12 при вылете 20.12), `class_name`, `route_index` 0/1. Пришло два предложения с одними рейсами (тарифы в ответе не различить). Авиакомпании, мест, багажа и питания в ответе нет. У блочного тура тот же метод отдаёт по ключу на рейс, `dateend` обратного рейса — день вылета, хотя прилёт на следующий (монитор: `03:25+1`).
4. **Расчёт части 41.** `OfferFinalPrice.forOffer` → `adapter.calcOffer`: `Booking_Init` → `Booking_GetClaimInfo` → `Booking_CalcClaim` (ждёт 9 с, держит ответ 10 минут); для GDS цена расчёта не берётся (`reason: 'gds'`) — она без перелёта, но запрос расчёта всё равно делается. Вызывается в `get_offer_details` и при заявке (`create_lead`), никогда в списке. `Booking_GetFreights` можно спросить на том же черновике (`claim_guid` после `Booking_GetClaimInfo`) — второй `Booking_Init` не нужен. Транспорт части 44 `Booking_*` не повторяет (`NEVER_REPEATED`); ответ с ошибкой 5000051 сейчас — `unknown` и запись в журнал ошибок поставщика.
5. **Тест источников.** `booking-actions.spec.ts` ищет в коде `src` все имена `Booking_…` и сверяет их со списком `BOOKING_CALC_ACTIONS` — новое имя только через этот список.
6. **Питание на борту** API не отдаёт нигде; у обеих авиакомпаний оно зависит от тарифа (ответ владельца ляжет статьёй базы знаний). В диалоге модель искала «Flydubai Air Arabia бортовое питание» в базе и нашла только статью о питании отелей.
7. **Правила.** `AI_RULES` (строка о рейсах) перечисляет поля и говорит «нет поля — подтвердит менеджер»; правило 0089 части 47 у регулярного рейса — «Точный рейс и время подтвердит менеджер.» Отдельного правила «отвечай фактами, сравнивай оба варианта, питание на борту — база знаний» нет. Сервер: `system.sales` версия 27 (после 0092), 14 594 знака, предел 20 000.
8. **Номера.** `roomsToAsk` (часть 42): спрашивает номера у трёх взрослых и больше, у пятерых и больше и у четверых, из них трёх от 12 лет; семья «двое взрослых и ребёнок 14 лет» не спрашивается — сценарий `ru-172` ждёт поиска сразу. Правило 1 владельца (с версии 23) велит спрашивать, когда людей больше двух и непонятно, кто с кем. `AI_RULES` повторяет порог кода. Сценарии `ru-89` (трое взрослых), `ru-167` (нет состава), `ru-168` (двое взрослых и дети 21, 16, 9) с правилом владельца согласны.
9. **Eval.** 200 сценариев, предел 220. Миграций — 93 (последняя 0092).

## Решения автора

1. **Рейсы GDS — на черновике расчёта.** `calcOffer` получает `flights?: boolean`. Тур на регулярном рейсе (`is_gds_freight: true`): цена расчёта больше не спрашивается (она без перелёта и не используется — на запрос меньше), результат — новый вид `{ status: 'gds', flights }`; при `flights: true` на том же `claim_guid` спрашивается `Booking_GetFreights`, при 5000051 — снова каждые 1,5 с, не дольше 8 с от первого вопроса (`DRAFT_FLIGHTS_TIMING`, второй аргумент конструктора — короче в тестах); другая ошибка или предел — `flights: null`, без ошибки хода. Код 5000051 — `no_results` (не сбой поставщика: в журнал ошибок не пишется, транспорт пишет строку журнала как о любом ответе с ошибкой). `BOOKING_CALC_ACTIONS` — четыре метода; тест: в списке нет ни одного, что меняет черновик или заявку (`Set…`, `Save…`, `Update…`, `Add…`, `Remove…`, `Delete…`, …).
2. **Чтение ответа** (`readDraftFlights`): рейсы каждого предложения по `route_index` (0 — туда, 1 — обратно), по порядку вылета; несколько рейсов одной стороны — пересадка; одинаковые пути разных предложений — один; одна сторона с несколькими разными путями из одного рейса — варианты (`thereOptions`), из пересадок — ничего; предложение с нечитаемым рейсом — пропускается; прилёт на следующий день — по `dateend` (больше двух дней — не верим: 0). Авиакомпании нет — `airline` модели берёт по названию тура, как и сейчас.
3. **Где спрашивать.** `OfferFinalPrice.forOffer(offer, charges, { flights })`: `get_offer_details` просит рейсы, только когда монитор не назвал хотя бы одну сторону (`flightsTold`); заявка (`create_lead`) — нет (не ждёт лишние 8 с). С рейсами черновик ждётся 14 с (`BOOKING_FLIGHTS_WAIT_MS`: черновик до 2 с, поиск рейсов 8 с, последний ответ), без них — 9 с, как было. Тур на регулярном рейсе, сохранённый без рейсов (после заявки), спрашивается снова, когда рейсы нужны; рейсы держатся 10 минут вместе с причиной.
4. **Что видит модель.** `get_offer_details`: сторона, о которой монитор не сказал ничего, берётся из черновика (`withDraftFlights`), и тогда есть `flight_note` («Рейсы туда и обратно — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.»). В список клиенту время таких рейсов не идёт (список их не читает). **`lost_days`** считается и по рейсам из черновика: модель всё равно назовёт их время, а «прилёт поздно вечером — первый день теряется» по тем же числам честнее, чем молчание; пометка `flight_note` говорит, что расписание окончательно подтверждает менеджер.
5. **Факты о рейсе** (`flightForAi`): `aircraft` (как у поставщика, `supplierCase`: «Airbus-320»), `duration` — время в пути по часовым поясам обоих аэропортов (`flight-duration.ts`: справочник IATA → зона IANA для городов вылета и направлений турфирмы, в том числе `BSZ` — так Kompas пишет Манас; зона берётся на дату рейса — Египет летом и зимой разный; аэропорта нет в справочнике — `null`, меньше 30 минут или больше 20 часов — `null`); у рейса, после которого пересадка, — `connection` («пересадка: аэропорт DXB, ожидание 1 ч 45 мин»). Один рейс в `flight_there` — прямой перелёт (описание инструмента). Варианты одного дня (`flight_there_options`) — без `connection` (`flightOptionsForAi`). Сверено с разделом 14: 8 ч 45 мин, 9 ч 05 мин, 7 ч, 7 ч 40 мин, 4 ч 40 мин, 4 ч.
6. **Правило** — миграция 0093 от активного текста, как 0089: строка 0089 «Точный рейс и время подтвердит менеджер.» дополнена: есть `flight_note` — назови рейс и время и скажи, что окончательно подтвердит менеджер; в конец — блок «Вопросы о перелёте» (4 строки: отвечай сразу фактами `flight_there`/`flight_back` и не пиши «пока не подтверждено» о том, что есть; «уточнит менеджер» — только о том, чего нет; сравнение — `get_offer_details` каждого варианта; питание на борту — сначала `search_knowledge_base`, питание отеля — не питание в самолёте). Правило 1 владельца не трогается. `AI_RULES`: в строке о рейсах — самолёт, сколько лететь, пересадка. Сервер: 14 594 → 15 439 знака (проверено на тексте версии 26 + 0092).
7. **Номера (п. 5) — решено иначе, чем буквально в задании.** Правило владельца: «больше чем 2 **и непонятно**». Спрашивается до поиска, когда клиент не сказал, как разместиться, и **трое или больше от 12 лет** (взрослые и дети от 12 — как раньше «ребёнок от 12 — взрослый» вопроса о номерах) **или всех пятеро и больше**. Новое: «двое взрослых и ребёнок 14 лет», «взрослый и двое подростков» — спрашиваются (`ru-172` теперь ждёт вопроса, второй шаг «в одном номере» — поиск). Семья из одного-двух взрослых с детьми до 12 лет, всех до четырёх, — поиск сразу (ребёнок до 12 живёт с родителями — так считает цену поставщик: `2Adult+1chd`), иначе на вопрос «в одном номере?» попали бы почти все семьи с ребёнком и полтора десятка сценариев. Пара и один человек — не спрашиваются. Если владелец хочет спрашивать и семьи с детьми до 12 — одна строка `roomsToAsk` и сценарии семей (решение за владельцем, в отчёте).
8. **Eval** — +3 сценария (203 из 220): `ru-179-flight-facts-asked` (блочный тур: сколько лететь, самолёт, багаж и кормят ли — факты сразу, питание — база знаний и менеджер, без «не подтверждено»), `ru-180-scheduled-flight-from-booking` (новый вид мира `gdsdraft`: рейс туда и обратно из черновика — номер и время названы, подтвердит менеджер), `ru-181-teen-one-room` (подросток, «все в одном номере» — поиск сразу); `ru-172` переименован в `ru-172-family-with-teenager-rooms` (вопрос о номерах, затем поиск). Сценарий сравнения двух авиакомпаний не добавлен: мир eval даёт один вид рейсов на диалог — перенос.

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ; перед запуском — нет ли чужого `node …vitest`). Полный `pnpm check` и `pnpm build` — один раз в последней задаче.
2. Живые поставщики, сервер и модель не используются. Методы бронирования, меняющие черновик или заявку, и данные туристов — никогда.
3. Не ломаются части 41 (окончательная цена, доплаты), 42 (вопросы до поиска), 44 (соединения, `Booking_*` не повторяются транспортом), 47 (`flight_kind`, `flight_seats`), 49 (повтор в запуске, след). Параллельная часть 52 (`apps/api/src/hotels/`, `get_hotel_info`, поля отеля в `get_offer_details`, миграция 0094) — её области не трогаются; в общих файлах правки только о перелёте.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/51-flight-facts.md`, рабочая папка — корень ветки.

---

### Task 1: Рейсы регулярного тура из черновика брони — `Booking_GetFreights` на том же `claim_guid`

**Files:**
- Create: `apps/api/test/fixtures/samo/charges/kompas.gds-dubai.Booking_GetFreights.json`, `apps/api/test/fixtures/samo/charges/kompas.gds-dubai.Booking_GetFreights.searching.json`, `apps/api/test/fixtures/samo/charges/kompas.block-sharjah.Booking_GetFreights.json`, `apps/api/src/suppliers/samo/samo-draft-flights.spec.ts`
- Modify: `apps/api/src/suppliers/samo/samo-offer-contents.ts` (`readDraftFlights`), `apps/api/src/suppliers/samo/samo-errors.ts` (5000051), `apps/api/src/suppliers/samo/samo-errors.spec.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts` (`BOOKING_CALC_ACTIONS`, `calcOffer`, `#draftFlights`), `apps/api/src/suppliers/samo/booking-actions.spec.ts`, `apps/api/src/suppliers/travel-supplier.ts` (`SupplierBookingCalc`), `apps/api/src/search/offer-contents.ts` (`flightsOf` наружу), `apps/api/src/search/final-price.ts`, `apps/api/src/search/final-price.spec.ts`, `apps/api/test/samo-adapter-extras-calc.int-spec.ts`, `apps/api/test/fixtures/samo/README.md`

- [ ] **Step 1: Образцы и тесты**

Образцы — из выводов пробы координатора 01.12 (`flight-probe.out`, `flight-probe3.out`; токена и комиссии в них нет). GUID предложений GDS проба не печатала — подставлены по форме блочного ответа (`guid` = `offer_guid` = ключ).

Создайте `apps/api/test/fixtures/samo/charges/kompas.gds-dubai.Booking_GetFreights.json`:

```json
{"Booking_GetFreights":{"0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47":[{"claim_guid":"C34465D4-8057-4523-BBC6-5BE1BB75A254","offer_guid":"0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47","id":224401687,"guid":"0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47","name":"FZ 1690","datebeg":"2026-12-14","src_time":"05:55","src_town_name":"BSZ","src_port_name":"BSZ","src_port_alias":"BSZ","class_name":"ECONOMY","dateend":"2026-12-14","trg_time":"08:55","trg_town_name":"DXB","trg_port_name":"DXB","trg_port_alias":"DXB","allowed_peoples":"1,2","route_index":0,"is_cached":0},{"claim_guid":"C34465D4-8057-4523-BBC6-5BE1BB75A254","offer_guid":"0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47","id":224401688,"guid":"0E5D2A41-7C19-4B6E-9F0A-3D8B6C1E2F47","name":"FZ 1689","datebeg":"2026-12-20","src_time":"22:25","src_town_name":"DXB","src_port_name":"DXB","src_port_alias":"DXB","class_name":"ECONOMY","dateend":"2026-12-21","trg_time":"04:55","trg_town_name":"BSZ","trg_port_name":"BSZ","trg_port_alias":"BSZ","allowed_peoples":"1,2","route_index":1,"is_cached":0}],"7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512":[{"claim_guid":"C34465D4-8057-4523-BBC6-5BE1BB75A254","offer_guid":"7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512","id":224401685,"guid":"7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512","name":"FZ 1690","datebeg":"2026-12-14","src_time":"05:55","src_town_name":"BSZ","src_port_name":"BSZ","src_port_alias":"BSZ","class_name":"ECONOMY","dateend":"2026-12-14","trg_time":"08:55","trg_town_name":"DXB","trg_port_name":"DXB","trg_port_alias":"DXB","allowed_peoples":"1,2","route_index":0,"is_cached":0},{"claim_guid":"C34465D4-8057-4523-BBC6-5BE1BB75A254","offer_guid":"7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512","id":224401686,"guid":"7A1C9E30-5B2D-4F86-8E41-C0D9A7B3E512","name":"FZ 1689","datebeg":"2026-12-20","src_time":"22:25","src_town_name":"DXB","src_port_name":"DXB","src_port_alias":"DXB","class_name":"ECONOMY","dateend":"2026-12-21","trg_time":"04:55","trg_town_name":"BSZ","trg_port_name":"BSZ","trg_port_alias":"BSZ","allowed_peoples":"1,2","route_index":1,"is_cached":0}]}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.gds-dubai.Booking_GetFreights.searching.json`:

```json
{"Booking_GetFreights":{"error":5000051,"action":"Booking_GetFreights","message":"GDS flights search in progress"}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.block-sharjah.Booking_GetFreights.json`:

```json
{"Booking_GetFreights":{"9940ECAA-9EEC-1296-E282-A0E9222227EC":[{"claim_guid":"83F45A08-2AAD-4E07-8589-28E18CD965C1","offer_guid":"9940ECAA-9EEC-1296-E282-A0E9222227EC","id":6553,"guid":"9940ECAA-9EEC-1296-E282-A0E9222227EC","name":"G9313*","datebeg":"2026-12-14","src_time":"04:15","src_town_name":"Бишкек","src_port_name":"BSZ","src_port_alias":"BSZ","class_name":"ECONOM","dateend":"2026-12-14","trg_time":"06:55","trg_town_name":"Sharjah","trg_port_name":"SHJ","trg_port_alias":"SHJ","allowed_peoples":"1,2","route_index":0,"is_cached":1}],"5BCED71F-D3AE-58A6-6DB6-B9EC7FB7D4DD":[{"claim_guid":"83F45A08-2AAD-4E07-8589-28E18CD965C1","offer_guid":"5BCED71F-D3AE-58A6-6DB6-B9EC7FB7D4DD","id":6554,"guid":"5BCED71F-D3AE-58A6-6DB6-B9EC7FB7D4DD","name":"G9312*","datebeg":"2026-12-20","src_time":"21:25","src_town_name":"Sharjah","src_port_name":"SHJ","src_port_alias":"SHJ","class_name":"ECONOM","dateend":"2026-12-20","trg_time":"03:25","trg_town_name":"Бишкек","trg_port_name":"BSZ","trg_port_alias":"BSZ","allowed_peoples":"1,2","route_index":1,"is_cached":1}]}}
```

Создайте `apps/api/src/suppliers/samo/samo-draft-flights.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDraftFlights } from './samo-offer-contents.js';

/** The answers of `Booking_GetFreights` of the probe of 01.12.2026 (stage 10, part 51). */
const CHARGES = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/charges');
const answer = (file: string): unknown =>
  (JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as Record<string, unknown>)[
    'Booking_GetFreights'
  ];

/** A row of `Booking_GetFreights` as the probe got it, with what a test changes. */
const row = (fields: Record<string, unknown>) => ({
  name: 'FZ 1690',
  datebeg: '2026-12-14',
  src_time: '05:55',
  src_town_name: 'BSZ',
  src_port_name: 'BSZ',
  src_port_alias: 'BSZ',
  class_name: 'ECONOMY',
  dateend: '2026-12-14',
  trg_time: '08:55',
  trg_town_name: 'DXB',
  trg_port_name: 'DXB',
  trg_port_alias: 'DXB',
  route_index: 0,
  ...fields,
});

describe('the flights of a draft of a tour on a scheduled flight (stage 10, part 51)', () => {
  it('reads the flights of a GDS tour: two offers of the same flights are one way each', () => {
    expect(readDraftFlights(answer('kompas.gds-dubai.Booking_GetFreights.json'))).toEqual({
      there: [
        {
          date: '2026-12-14',
          number: 'FZ 1690',
          departure: { code: 'BSZ', time: '05:55' },
          arrival: { code: 'DXB', time: '08:55' },
          arrivalDayShift: 0,
          seats: 'unknown',
        },
      ],
      back: [
        {
          date: '2026-12-20',
          number: 'FZ 1689',
          departure: { code: 'DXB', time: '22:25' },
          arrival: { code: 'BSZ', time: '04:55' },
          // `dateend` 21.12: it lands the next day.
          arrivalDayShift: 1,
          seats: 'unknown',
        },
      ],
    });
  });

  it('reads the answer of a block tour too: a key a flight, the towns where they are not codes', () => {
    const flights = readDraftFlights(answer('kompas.block-sharjah.Booking_GetFreights.json'));

    expect(flights?.there).toEqual([
      {
        date: '2026-12-14',
        number: 'G9313*',
        departure: { code: 'BSZ', town: 'Бишкек', time: '04:15' },
        arrival: { code: 'SHJ', town: 'Sharjah', time: '06:55' },
        arrivalDayShift: 0,
        seats: 'unknown',
      },
    ]);
    // The booking dates the landing of the flight back on its day of departure (the monitor:
    // `03:25+1`): as said — the AI's list never reads a block tour's flights from here.
    expect(flights?.back?.[0]).toMatchObject({ number: 'G9312*', arrivalDayShift: 0 });
  });

  it('tells the flights of a way in the order they fly: a connection', () => {
    const flights = readDraftFlights({
      one: [
        row({
          name: 'FZ 1559',
          src_time: '10:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          src_town_name: 'DXB',
          trg_time: '15:50',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
          trg_town_name: 'MLE',
        }),
        row({}),
      ],
    });

    expect(
      flights?.there?.map((leg) => [leg.number, leg.departure.code, leg.arrival.code]),
    ).toEqual([
      ['FZ 1690', 'BSZ', 'DXB'],
      ['FZ 1559', 'DXB', 'MLE'],
    ]);
    expect(flights?.back).toBeNull();
  });

  it('gives the flights of one day of different offers as options; of different connections — nothing', () => {
    const options = readDraftFlights({
      one: [row({})],
      two: [row({ name: 'FZ 1692', src_time: '16:10', trg_time: '19:10' })],
    });
    expect(options).toMatchObject({ there: null, back: null });
    expect(options?.thereOptions?.map((leg) => leg.number)).toEqual(['FZ 1690', 'FZ 1692']);

    const connections = readDraftFlights({
      one: [
        row({}),
        row({
          name: 'FZ 1559',
          src_time: '10:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
        }),
      ],
      two: [
        row({}),
        row({
          name: 'FZ 1561',
          src_time: '14:40',
          src_port_alias: 'DXB',
          src_port_name: 'DXB',
          trg_port_alias: 'MLE',
          trg_port_name: 'MLE',
        }),
      ],
    });
    expect(connections).toBeNull();
  });

  it('leaves out an offer with a flight it cannot read, and tells nothing of an answer of another form', () => {
    expect(
      readDraftFlights({
        one: [row({}), row({ src_time: '' })],
        two: [
          row({ route_index: 1, name: 'FZ 1689', datebeg: '2026-12-20', dateend: '2026-12-21' }),
        ],
      }),
    ).toMatchObject({ there: null, back: [{ number: 'FZ 1689', arrivalDayShift: 1 }] });
    expect(readDraftFlights({ one: [row({ route_index: 2 })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ route_index: null })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ name: 'Регулярный' })] })).toBeNull();
    expect(readDraftFlights({ one: [row({ dateend: '2026-12-25' })] })?.there?.[0]).toMatchObject({
      arrivalDayShift: 0,
    });
    expect(readDraftFlights([])).toBeNull();
    expect(readDraftFlights('')).toBeNull();
    expect(readDraftFlights({})).toBeNull();
  });
});
```

Замените содержимое `apps/api/src/suppliers/samo/booking-actions.spec.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOOKING_CALC_ACTIONS } from './samo-adapter.js';

/** `apps/api/src`. */
const SRC = path.resolve(import.meta.dirname, '../..');

/** The code of the application: every `.ts` file of `src` but the tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(at);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [at] : [];
  });
}

describe('the methods of the booking the code may call (stage 10, parts 41 and 51)', () => {
  it('are the three of the price of a draft and the flights of its scheduled flight, in their order', () => {
    expect(BOOKING_CALC_ACTIONS).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
      'Booking_CalcClaim',
      'Booking_GetFreights',
    ]);
  });

  it('are the only methods of the booking the code names: no claim saved, no tourist, no service, no flight, nothing deleted', () => {
    const named = new Set<string>();
    for (const file of sources(SRC)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/Booking_[A-Za-z]+/g)) {
        named.add(match[0]);
      }
    }
    expect([...named].sort()).toEqual([...BOOKING_CALC_ACTIONS].sort());
  });

  it('never change a draft or a claim and never take a tourist: none sets, saves, updates, adds, removes or deletes', () => {
    const changing =
      /^Booking_(?:Set|Save|Update|Add|Remove|Delete|Create|Change|Confirm|Annul|Cancel|Pay|Person|People)/u;
    for (const name of BOOKING_CALC_ACTIONS) {
      expect([name, changing.test(name)]).toEqual([name, false]);
    }
    for (const name of [
      'Booking_SetFreight',
      'Booking_SaveClaim',
      'Booking_UpdatePeople',
      'Booking_SetService',
      'Booking_DeleteClaim',
    ]) {
      expect(BOOKING_CALC_ACTIONS).not.toContain(name);
    }
  });
});
```

#### Правка `apps/api/src/suppliers/samo/samo-errors.spec.ts`

Было:

```ts
    expect(byKind('no_results')).toEqual([2, 3, 2101, 2102, 2105, 2110, 5000033]);
```

Стало:

```ts
    // Stage 10, part 51: 5000051 — the flights of a draft are being searched (section 16).
    expect(byKind('no_results')).toEqual([2, 3, 2101, 2102, 2105, 2110, 5000033, 5000051]);
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
import { BOOKING_CALC_WAIT_MS, OfferFinalPrice } from './final-price.js';
```

Стало:

```ts
import { BOOKING_CALC_WAIT_MS, BOOKING_FLIGHTS_WAIT_MS, OfferFinalPrice } from './final-price.js';
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
function serviceWith(
  calc: (externalId: string, signal: AbortSignal | undefined) => Promise<SupplierBookingCalc>,
  options: { enabled?: boolean; rooms?: ChargesOffer[] } = {},
) {
  const asked: [string, string][] = [];
  const adapter = {
    capabilities: new Set(['offerContents', 'bookingCalc']),
    calcOffer: (
      query: { externalId: string; currencyId: string },
      call?: { signal?: AbortSignal },
    ) => {
      asked.push([query.externalId, query.currencyId]);
      return calc(query.externalId, call?.signal);
    },
  } as unknown as TravelSupplier;
```

Стало:

```ts
function serviceWith(
  calc: (
    externalId: string,
    signal: AbortSignal | undefined,
    flights: boolean,
  ) => Promise<SupplierBookingCalc>,
  options: { enabled?: boolean; rooms?: ChargesOffer[] } = {},
) {
  const asked: [string, string][] = [];
  // Whether each draft was asked with the flights of a scheduled flight (stage 10, part 51).
  const flightsAsked: boolean[] = [];
  const adapter = {
    capabilities: new Set(['offerContents', 'bookingCalc']),
    calcOffer: (
      query: { externalId: string; currencyId: string; flights?: boolean },
      call?: { signal?: AbortSignal },
    ) => {
      asked.push([query.externalId, query.currencyId]);
      flightsAsked.push(query.flights === true);
      return calc(query.externalId, call?.signal, query.flights === true);
    },
  } as unknown as TravelSupplier;
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
  return { service, asked, warned };
}
const priced = (price: number, currency = 'USD', gdsFlight = false): SupplierBookingCalc => ({
  status: 'priced',
  price,
  currency,
  currencyId: currency === 'EUR' ? '3' : '2',
  gdsFlight,
});
```

Стало:

```ts
  return { service, asked, warned, flightsAsked };
}
const priced = (price: number, currency = 'USD'): SupplierBookingCalc => ({
  status: 'priced',
  price,
  currency,
  currencyId: currency === 'EUR' ? '3' : '2',
});
/** A tour on a scheduled flight sold apart (stage 10, part 51: the price of its draft is not asked). */
const GDS: SupplierBookingCalc = { status: 'gds', flights: null };
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
    const { service } = serviceWith(() => Promise.resolve(priced(1_151.66, 'EUR', true)));
```

Стало:

```ts
    const { service } = serviceWith(() => Promise.resolve(GDS));
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
    const gds = serviceWith(() => Promise.resolve(priced(1_151.66, 'EUR', true)));
```

Стало:

```ts
    const gds = serviceWith(() => Promise.resolve(GDS));
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
    const half = serviceWith(
      (id) => Promise.resolve(id === '0x7' ? priced(1_100) : priced(500, 'USD', true)),
      { rooms: [one, two] },
    );
```

Стало:

```ts
    const half = serviceWith((id) => Promise.resolve(id === '0x7' ? priced(1_100) : GDS), {
      rooms: [one, two],
    });
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));
    await service.forOffer(offerOf(11), LIST);
    await service.forOffer(offerOf(11), LIST);
    expect(asked).toHaveLength(1);
  });
});
```

Стало:

```ts
    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));
    await service.forOffer(offerOf(11), LIST);
    await service.forOffer(offerOf(11), LIST);
    expect(asked).toHaveLength(1);
  });
});

describe('the flights of a scheduled flight read off the draft (stage 10, part 51)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** FZ 1690 and FZ 1689 of the probe of 01.12.2026, as the adapter reads them. */
  const DRAFT_FLIGHTS = {
    there: [
      {
        date: '2026-12-14',
        number: 'FZ 1690',
        departure: { code: 'BSZ', time: '05:55' },
        arrival: { code: 'DXB', time: '08:55' },
        arrivalDayShift: 0,
        seats: 'unknown' as const,
      },
    ],
    back: [
      {
        date: '2026-12-20',
        number: 'FZ 1689',
        departure: { code: 'DXB', time: '22:25' },
        arrival: { code: 'BSZ', time: '04:55' },
        arrivalDayShift: 1,
        seats: 'unknown' as const,
      },
    ],
  };
  const WITH_FLIGHTS: SupplierBookingCalc = { status: 'gds', flights: DRAFT_FLIGHTS };

  it('asks the flights only when they are asked, and gives them beside the price of the search', async () => {
    const { service, flightsAsked } = serviceWith((_id, _signal, flights) =>
      Promise.resolve(flights ? WITH_FLIGHTS : GDS),
    );

    const final = await service.forOffer(offerOf(12), LIST, { flights: true });

    expect(final).toMatchObject({ source: 'sum', reason: 'gds', total: 2_402.3 });
    expect(final.flights?.there).toEqual([
      {
        date: '2026-12-14',
        number: 'FZ 1690',
        airline: null,
        aircraft: null,
        departure: { town: null, airport: null, code: 'BSZ', terminal: null, time: '05:55' },
        arrival: { town: null, airport: null, code: 'DXB', terminal: null, time: '08:55' },
        arrivalDayShift: 0,
        seats: 'unknown',
        baggageKg: null,
        handBaggageKg: null,
      },
    ]);
    expect(final.flights?.back?.[0]).toMatchObject({ number: 'FZ 1689', arrivalDayShift: 1 });
    expect(flightsAsked).toEqual([true]);

    const plain = serviceWith(() => Promise.resolve(GDS));
    expect(await plain.service.forOffer(offerOf(13), LIST)).not.toHaveProperty('flights');
    expect(plain.flightsAsked).toEqual([false]);
  });

  it('asks a scheduled flight kept without its flights again once they are asked, then keeps them', async () => {
    const { service, flightsAsked } = serviceWith((_id, _signal, flights) =>
      Promise.resolve(flights ? WITH_FLIGHTS : GDS),
    );

    await service.forOffer(offerOf(12), LIST);
    await service.forOffer(offerOf(12), LIST, { flights: true });
    const kept = await service.forOffer(offerOf(12), LIST, { flights: true });
    await service.forOffer(offerOf(12), LIST);

    expect(flightsAsked).toEqual([false, true]);
    expect(kept.flights?.there?.[0]?.number).toBe('FZ 1690');
  });

  it('gives no flights when the booking told none (kept so), and none of a tour on a block of seats', async () => {
    const none = serviceWith(() => Promise.resolve(GDS));
    expect(await none.service.forOffer(offerOf(14), LIST, { flights: true })).toMatchObject({
      reason: 'gds',
    });
    expect(await none.service.forOffer(offerOf(14), LIST, { flights: true })).not.toHaveProperty(
      'flights',
    );
    expect(none.flightsAsked).toEqual([true]);

    const block = serviceWith(() => Promise.resolve(priced(2_401.87)));
    expect(await block.service.forOffer(offerOf(15), LIST, { flights: true })).toEqual({
      total: 2_401.87,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_402.3,
    });
  });

  it('waits BOOKING_FLIGHTS_WAIT_MS for a draft whose flights are asked, BOOKING_CALC_WAIT_MS for the others', async () => {
    vi.useFakeTimers();
    const slow = (_id: string, signal: AbortSignal | undefined) =>
      new Promise<SupplierBookingCalc>((resolve, reject) => {
        const timer = setTimeout(() => {
          resolve(WITH_FLIGHTS);
        }, 12_000);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      });
    const { service } = serviceWith(slow);

    const withThem = service.forOffer(offerOf(16), LIST, { flights: true });
    const without = service.forOffer(offerOf(17), LIST);
    await vi.advanceTimersByTimeAsync(12_000);

    expect(await without).toMatchObject({ reason: 'failed' });
    expect(await withThem).toMatchObject({
      reason: 'gds',
      flights: { there: [{ number: 'FZ 1690' }] },
    });
    expect(BOOKING_FLIGHTS_WAIT_MS).toBe(14_000);
  });
});
```

#### Правка `apps/api/test/samo-adapter-extras-calc.int-spec.ts`

Было:

```ts
  it('prices a draft by the three methods only, Booking_Init by POST, and reads no commission', async () => {
```

Стало:

```ts
  /** The adapter with a short wait of the flights of a draft (stage 10, part 51). */
  const adapterWith = (timing: { waitMs: number; pauseMs: number }) =>
    new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
      }),
      timing,
    );
  const draftOf = (claimInfo: string) => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', { json: sample(claimInfo) });
  };
  const GUID = '04105B89-45BF-4991-9C35-7E8FA8C6A849';

  it('prices a draft by the three methods only, Booking_Init by POST, and reads no commission', async () => {
```

#### Правка `apps/api/test/samo-adapter-extras-calc.int-spec.ts`

Было:

```ts
    expect(priced).toEqual({
      status: 'priced',
      price: 2401.87,
      currency: 'USD',
      currencyId: '2',
      gdsFlight: false,
    });
```

Стало:

```ts
    expect(priced).toEqual({
      status: 'priced',
      price: 2401.87,
      currency: 'USD',
      currencyId: '2',
    });
```

#### Правка `apps/api/test/samo-adapter-extras-calc.int-spec.ts`

Было:

```ts
  it('says a scheduled flight sold apart (is_gds_freight): its price has no flight', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.gds-belek.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { json: sample('kompas.gds-belek.Booking_CalcClaim.json') });

    expect(await adapter.calcOffer({ externalId: ID, currencyId: '3' })).toEqual({
      status: 'priced',
      price: 1151.66,
      currency: 'EUR',
      currencyId: '3',
      gdsFlight: true,
    });
  });
```

Стало:

```ts
  it('says a scheduled flight sold apart (is_gds_freight) and asks no price of it: that price has no flight (stage 10, part 51)', async () => {
    draftOf('kompas.gds-belek.Booking_GetClaimInfo.json');
    fake.reply('Booking_CalcClaim', { json: sample('kompas.gds-belek.Booking_CalcClaim.json') });

    expect(await adapter.calcOffer({ externalId: ID, currencyId: '3' })).toEqual({
      status: 'gds',
      flights: null,
    });
    // The flights not asked: neither they nor the price are.
    expect(fake.requests.map((one) => one.action)).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
    ]);
  });

  it('reads the flights of a scheduled flight off the same draft, asking again while SAMO searches them (stage 10, part 51)', async () => {
    const quick = adapterWith({ waitMs: 3_000, pauseMs: 20 });
    draftOf('kompas.gds-belek.Booking_GetClaimInfo.json');
    let asks = 0;
    fake.reply('Booking_GetFreights', () => {
      asks += 1;
      return {
        json: sample(
          asks < 3
            ? 'kompas.gds-dubai.Booking_GetFreights.searching.json'
            : 'kompas.gds-dubai.Booking_GetFreights.json',
        ),
      };
    });

    const said = await quick.calcOffer({ externalId: ID, currencyId: '2', flights: true });

    expect(said).toMatchObject({
      status: 'gds',
      flights: {
        there: [
          {
            number: 'FZ 1690',
            date: '2026-12-14',
            departure: { code: 'BSZ', time: '05:55' },
            arrival: { code: 'DXB', time: '08:55' },
            arrivalDayShift: 0,
          },
        ],
        back: [
          {
            number: 'FZ 1689',
            date: '2026-12-20',
            departure: { code: 'DXB', time: '22:25' },
            arrival: { code: 'BSZ', time: '04:55' },
            arrivalDayShift: 1,
          },
        ],
      },
    });
    // One draft: its claim for each question; no second Booking_Init, no price.
    expect(fake.requests.map((one) => [one.action, one.method, one.params['claim_guid']])).toEqual([
      ['Booking_Init', 'POST', undefined],
      ['Booking_GetClaimInfo', 'GET', GUID],
      ['Booking_GetFreights', 'GET', GUID],
      ['Booking_GetFreights', 'GET', GUID],
      ['Booking_GetFreights', 'GET', GUID],
    ]);
  });

  it('gives up the flights after its limit or at another failure, without an error: the manager confirms them (stage 10, part 51)', async () => {
    const quick = adapterWith({ waitMs: 200, pauseMs: 50 });
    draftOf('kompas.gds-belek.Booking_GetClaimInfo.json');
    fake.reply('Booking_GetFreights', {
      json: sample('kompas.gds-dubai.Booking_GetFreights.searching.json'),
    });

    expect(await quick.calcOffer({ externalId: ID, currencyId: '2', flights: true })).toEqual({
      status: 'gds',
      flights: null,
    });
    const searches = fake.requests.filter((one) => one.action === 'Booking_GetFreights').length;
    expect(searches).toBeGreaterThanOrEqual(2);
    expect(searches).toBeLessThanOrEqual(5);

    fake.reset();
    draftOf('kompas.gds-belek.Booking_GetClaimInfo.json');
    fake.reply('Booking_GetFreights', { status: 503, json: { error: 'Service Unavailable' } });
    expect(await quick.calcOffer({ externalId: ID, currencyId: '2', flights: true })).toEqual({
      status: 'gds',
      flights: null,
    });
    expect(fake.requests.filter((one) => one.action === 'Booking_GetFreights')).toHaveLength(1);
  });

  it('asks no flights of a draft of a tour on a block of seats: the monitor tells them (stage 10, part 51)', async () => {
    draftOf('kompas.block-phuket.Booking_GetClaimInfo.json');
    fake.reply('Booking_CalcClaim', { json: sample('kompas.block-phuket.Booking_CalcClaim.json') });

    expect(
      await adapter.calcOffer({ externalId: ID, currencyId: '2', flights: true }),
    ).toMatchObject({ status: 'priced', price: 2401.87 });
    expect(fake.requests.map((one) => one.action)).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
      'Booking_CalcClaim',
    ]);
  });
```

#### Правка `apps/api/test/fixtures/samo/README.md`

Было:

```markdown
| `crystalbay.Booking_Init.json`                                 | `{"api":{… "message":"Module does not exist or is not enabled: Booking;"}}`                                 |
```

Стало:

```markdown
| `crystalbay.Booking_Init.json`                                 | `{"api":{… "message":"Module does not exist or is not enabled: Booking;"}}`                                 |

Рейсы черновика (`Booking_GetFreights`, этап 10, часть 51; проба координатора 2026-12-01, справочник, раздел 16): `kompas.gds-dubai.Booking_GetFreights.json` — GDS-тур «AE: Дубай из Бишкека (GDS: Flydubai)», 14.12, 6 ночей: два предложения с одними рейсами FZ 1690 (BSZ 05:55 → DXB 08:55) и FZ 1689 (DXB 22:25 20.12 → BSZ 04:55 21.12); GUID предложений проба не печатала — подставлены. `kompas.gds-dubai.Booking_GetFreights.searching.json` — первый ответ того же черновика (`5000051`, «GDS flights search in progress»). `kompas.block-sharjah.Booking_GetFreights.json` — блочный тур Шарджи (G9313*, G9312*) как есть: у обратного рейса `dateend` — день вылета, хотя прилёт на следующий (монитор: `03:25+1`).
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/suppliers/samo/samo-draft-flights apps/api/src/suppliers/samo/booking-actions apps/api/src/suppliers/samo/samo-errors apps/api/src/search/final-price; do echo "== $f"; pnpm exec vitest run $f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
pnpm exec vitest run apps/api/test/samo-adapter-extras-calc.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -6
```

Expected: `samo-draft-flights` — нет `readDraftFlights`; `booking-actions` — список из трёх; `samo-errors` — нет 5000051; `final-price` — нет `BOOKING_FLIGHTS_WAIT_MS`, у GDS нет вида `gds`; `samo-adapter-extras-calc` — `gdsFlight` в ответе, нет `Booking_GetFreights`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierPackageItem,
} from '../travel-supplier.js';
```

Стало:

```ts
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierOfferFlights,
  SupplierPackageItem,
} from '../travel-supplier.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
  return { there: said(listFlights(value['direct'])), back: said(listFlights(value['back'])) };
}
```

Стало:

```ts
  return { there: said(listFlights(value['direct'])), back: said(listFlights(value['back'])) };
}

/** A time of the booking (`05:55`, `04:15:00`) as `HH:MM`; undefined — not one. */
function bookingTimeOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/u.exec(value.trim());
  if (match === null) return undefined;
  const hours = Number(match[1]);
  if (hours > 23 || Number(match[2]) > 59) return undefined;
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

/** A date of the booking (`2026-12-14`, `2026-12-14T00:00:00`) as ISO; undefined — not one. */
function bookingDateOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const date = value.trim().slice(0, 10);
  return z.iso.date().safeParse(date).success ? date : undefined;
}

/**
 * An end of a flight of the booking (`src_…` or `trg_…`): the code of the airport, its name when it
 * is not the code, the town when it is neither (the booking writes `BSZ` for the town of a GDS
 * flight), the time.
 */
function bookingPointOf(
  row: Record<string, unknown>,
  end: 'src' | 'trg',
  time: string,
): SupplierFlightPoint {
  const point: SupplierFlightPoint = {};
  const alias = textOf(row[`${end}_port_alias`], 10);
  const port = textOf(row[`${end}_port_name`], 100);
  const code = [alias, port].find((one) => one !== undefined && AIRPORT_CODE.test(one));
  if (code !== undefined) point.code = code;
  if (port !== undefined && port !== code) point.airport = port;
  const town = townOf(row[`${end}_town_name`]);
  if (town !== undefined && town !== code && town !== port) point.town = town;
  point.time = time;
  return point;
}

/** Days from one ISO date to another. */
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A flight of `Booking_GetFreights` and its way: 0 — there, 1 — back. */
interface DraftFlight {
  way: 0 | 1;
  flight: SupplierFlight;
}

/** The way of a flight of the booking (`route_index`): 0 or 1, else undefined. */
function wayOf(value: unknown): 0 | 1 | undefined {
  const way = typeof value === 'string' && /^\d$/u.test(value.trim()) ? Number(value) : value;
  return way === 0 || way === 1 ? way : undefined;
}

/**
 * One flight of `Booking_GetFreights`: its number, day, both ends and times, the days after the
 * departure it lands (`dateend`; more than two — not believed: none); undefined — a way other than
 * there and back, or no number, day or time. The booking tells no airline, seats or baggage.
 */
function readDraftFlight(value: unknown): DraftFlight | undefined {
  if (!isRecord(value)) return undefined;
  const way = wayOf(value['route_index']);
  const number = textOf(value['name'], 40)?.replace(/\.+$/u, '');
  const date = bookingDateOf(value['datebeg']);
  const departs = bookingTimeOf(value['src_time']);
  const lands = bookingTimeOf(value['trg_time']);
  if (
    way === undefined ||
    number === undefined ||
    /^регулярн/iu.test(number) ||
    date === undefined ||
    departs === undefined ||
    lands === undefined
  ) {
    return undefined;
  }
  const landed = bookingDateOf(value['dateend']);
  const shift = landed === undefined ? 0 : daysFrom(date, landed);
  return {
    way,
    flight: {
      date,
      number,
      departure: bookingPointOf(value, 'src', departs),
      arrival: bookingPointOf(value, 'trg', lands),
      arrivalDayShift: shift >= 0 && shift <= 2 ? shift : 0,
      seats: 'unknown',
    },
  };
}

/** A way of the flights of a side as a key: the same flights of two offers are one way. */
const wayKey = (legs: readonly SupplierFlight[]): string =>
  JSON.stringify(
    legs.map((leg) => [
      leg.number,
      leg.date,
      leg.departure.time,
      leg.departure.code,
      leg.arrival.time,
      leg.arrival.code,
    ]),
  );

/** What the ways of a side tell: its flights, or the flights of a day to choose from. */
function sideOf(ways: readonly SupplierFlight[][]): {
  flights?: SupplierFlight[];
  options?: SupplierFlight[];
} {
  const [first] = ways;
  if (first === undefined) return {};
  if (ways.length === 1) return { flights: first };
  // Several ways of one flight each: the booking takes one of them; of a connection each — which
  // one is no flight to name.
  return ways.every((way) => way.length === 1) ? { options: ways.map((way) => way[0]!) } : {};
}

/**
 * `Booking_GetFreights` of the draft of a tour on a scheduled flight (stage 10, part 51; reference,
 * section 16): `{<offer>: [flight]}` — each offer the flights of a way there (`route_index` 0) or
 * back (1), or of both; several flights of a way are a connection, in the order they fly. The same
 * way in several offers (the probe of 01.12.2026: two offers of the same FZ 1690 and FZ 1689, of
 * fares the answer does not tell apart) is one. A side of one way — its flights; of several ways of
 * one flight each — its options; of several connections — nothing. An offer with a flight it cannot
 * read tells nothing. Null — nothing told of either side.
 */
export function readDraftFlights(value: unknown): SupplierOfferFlights | null {
  if (!isRecord(value)) return null;
  const ways = [new Map<string, SupplierFlight[]>(), new Map<string, SupplierFlight[]>()] as const;
  for (const offer of Object.values(value).slice(0, CONTENTS_ROWS_MAX)) {
    const rows = Array.isArray(offer) ? offer.slice(0, CONTENTS_ROWS_MAX) : [offer];
    const read = rows.map(readDraftFlight);
    const flights = read.filter((one): one is DraftFlight => one !== undefined);
    // Half a connection is no way.
    if (flights.length === 0 || flights.length < read.length) continue;
    for (const side of [0, 1] as const) {
      const legs = flights
        .filter((one) => one.way === side)
        .map((one) => one.flight)
        .sort((one, other) =>
          `${one.date ?? ''} ${one.departure.time ?? ''}`.localeCompare(
            `${other.date ?? ''} ${other.departure.time ?? ''}`,
          ),
        );
      if (legs.length > 0) ways[side].set(wayKey(legs), legs);
    }
  }
  const there = sideOf([...ways[0].values()]);
  const back = sideOf([...ways[1].values()]);
  if (
    there.flights === undefined &&
    there.options === undefined &&
    back.flights === undefined &&
    back.options === undefined
  ) {
    return null;
  }
  return {
    there: there.flights ?? null,
    back: back.flights ?? null,
    ...(there.options === undefined ? {} : { thereOptions: there.options }),
    ...(back.options === undefined ? {} : { backOptions: back.options }),
  };
}
```

#### Правка `apps/api/src/suppliers/samo/samo-errors.ts`

Было:

```ts
  // Search is unavailable for this route (Search*_TOURS).
  [5000033, 'no_results'],
]);
```

Стало:

```ts
  // Search is unavailable for this route (Search*_TOURS).
  [5000033, 'no_results'],
  // The flights of a scheduled flight of a draft are being searched (`Booking_GetFreights`, stage
  // 10, part 51; reference, section 16): nothing yet — no failure of the supplier; asked again.
  [5000051, 'no_results'],
]);
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  /**
   * The price of a draft of a claim (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`,
   * `Booking_CalcClaim` — nothing else of its booking): optional, `calcOffer`.
   */
```

Стало:

```ts
  /**
   * The price of a draft of a claim (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`,
   * `Booking_CalcClaim`; part 51: `Booking_GetFreights` — nothing else of its booking): optional,
   * `calcOffer`.
   */
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
/**
 * What the price of a draft of a claim says (stage 10, part 41): `priced` — the price for the whole
 * party in `currency` (`currencyId` — the supplier's id of it), and whether the flight is a scheduled
 * one sold apart (SAMO `is_gds_freight`: then the price has no flight in it — reference, section
 * 15); `off` — the supplier's API has no booking. No commission, no sum of the agency.
 */
export type SupplierBookingCalc =
  | { status: 'priced'; price: number; currency: string; currencyId: string; gdsFlight: boolean }
  | { status: 'off' };
```

Стало:

```ts
/**
 * What the draft of a claim says (stage 10, part 41): `priced` — the price for the whole party in
 * `currency` (`currencyId` — the supplier's id of it); `gds` — the tour flies a scheduled flight sold
 * apart (SAMO `is_gds_freight`: the price of its draft has no flight — reference, section 15 — and is
 * not asked, part 51), with the flights the booking found for the draft when they were asked (null —
 * not asked, or none told); `off` — the supplier's API has no booking. No commission, no sum of the
 * agency.
 */
export type SupplierBookingCalc =
  | { status: 'priced'; price: number; currency: string; currencyId: string }
  | { status: 'gds'; flights: SupplierOfferFlights | null }
  | { status: 'off' };
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
   * itself — in the currency `currencyId`; `off` — the supplier's API has no booking. Nothing is
   * booked and no tourist is sent. Fails with a SupplierError (a call the caller cancelled rejects
   * with its reason).
   */
  calcOffer?(
    query: { externalId: string; currencyId: string },
    options?: SupplierCallOptions,
  ): Promise<SupplierBookingCalc>;
```

Стало:

```ts
   * itself — in the currency `currencyId`; `off` — the supplier's API has no booking. `flights` — of
   * a tour on a scheduled flight, its flights read off the same draft too (stage 10, part 51: a few
   * seconds more). Nothing is booked, the draft is not changed and no tourist is sent. Fails with a
   * SupplierError (a call the caller cancelled rejects with its reason).
   */
  calcOffer?(
    query: { externalId: string; currencyId: string; flights?: boolean },
    options?: SupplierCallOptions,
  ): Promise<SupplierBookingCalc>;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
import { readExtras, readFlights, readPackage } from './samo-offer-contents.js';
```

Стало:

```ts
import { readDraftFlights, readExtras, readFlights, readPackage } from './samo-offer-contents.js';
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
 * «можно ли у нас по api узнавать окончательную прям цену?»; the probe, reference, section 15), in
 * their order: a draft of a claim of the offer, what it is made of, its price. Nothing else of the
 * booking is called — no claim saved, no tourist, no service or flight set, nothing deleted: the
 * test of the sources (booking-actions.spec.ts) finds no other name of it in the code.
 */
export const BOOKING_CALC_ACTIONS = [
  'Booking_Init',
  'Booking_GetClaimInfo',
  'Booking_CalcClaim',
] as const;
```

Стало:

```ts
 * «можно ли у нас по api узнавать окончательную прям цену?»; the probe, reference, section 15), in
 * their order: a draft of a claim of the offer, what it is made of, its price; and, of a tour on a
 * scheduled flight, the flights the booking found for the draft (part 51 — the owner, 2026-12-01:
 * «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время»; reference,
 * section 16). Nothing else of the booking is called — no claim saved, no tourist, no service or
 * flight set, nothing deleted: the test of the sources (booking-actions.spec.ts) finds no other name
 * of it in the code.
 */
export const BOOKING_CALC_ACTIONS = [
  'Booking_Init',
  'Booking_GetClaimInfo',
  'Booking_CalcClaim',
  'Booking_GetFreights',
] as const;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
const CalcClaimSchema = z.object({
  price: samoDecimal,
  currency_id: samoId,
  currency_alias: z.string().trim().min(1).max(10),
});
```

Стало:

```ts
const CalcClaimSchema = z.object({
  price: samoDecimal,
  currency_id: samoId,
  currency_alias: z.string().trim().min(1).max(10),
});

/** How long the flights of a draft are waited for, and the pause between two questions. */
export interface DraftFlightsTiming {
  waitMs: number;
  pauseMs: number;
}

/**
 * The flights of a tour on a scheduled flight asked of its draft (stage 10, part 51; reference,
 * section 16): SAMO searches them once the draft is made and answers GDS_FLIGHTS_SEARCHING meanwhile
 * — asked again every `pauseMs`, none after `waitMs` from the first question.
 */
export const DRAFT_FLIGHTS_TIMING: Readonly<DraftFlightsTiming> = Object.freeze({
  waitMs: 8_000,
  pauseMs: 1_500,
});

/** What SAMO answers `Booking_GetFreights` while it searches the flights of a draft. */
export const GDS_FLIGHTS_SEARCHING = 5_000_051;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  constructor(private readonly transport: SamoTransport) {}
```

Стало:

```ts
  constructor(
    private readonly transport: SamoTransport,
    /** How long the flights of a draft are waited for (stage 10, part 51): shorter in the tests. */
    private readonly draftFlights: Readonly<DraftFlightsTiming> = DRAFT_FLIGHTS_TIMING,
  ) {}
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
   * `Booking_Init` (by POST: `cat_claim` — the id of the price, `booking_type=packet` — the whole
   * tour), `Booking_GetClaimInfo` (`is_gds_freight`), `Booking_CalcClaim` (`currency` — the id of
   * the currency of the price), one after another, nothing else (BOOKING_CALC_ACTIONS): no tourist
   * is sent, nothing is booked; the draft lives at the supplier for minutes. The supplier's words
   * that its API has no booking — `off`, and it is not asked again BOOKING_OFF_TTL_MS. Any other
   * failure is the SupplierError of the step. An id or a currency that cannot be one is refused
   * before any request.
   */
  async calcOffer(
    query: { externalId: string; currencyId: string },
    options: SupplierCallOptions = {},
  ): Promise<SupplierBookingCalc> {
```

Стало:

```ts
   * `Booking_Init` (by POST: `cat_claim` — the id of the price, `booking_type=packet` — the whole
   * tour), `Booking_GetClaimInfo` (`is_gds_freight`), `Booking_CalcClaim` (`currency` — the id of
   * the currency of the price), one after another, nothing else (BOOKING_CALC_ACTIONS): no tourist
   * is sent, nothing is booked; the draft lives at the supplier for minutes. A tour on a scheduled
   * flight (part 51) — `gds`, its price not asked (it has no flight); with `flights` — the flights
   * the booking found for the same draft (#draftFlights). The supplier's words that its API has no
   * booking — `off`, and it is not asked again BOOKING_OFF_TTL_MS. Any other failure is the
   * SupplierError of the step. An id or a currency that cannot be one is refused before any request.
   */
  async calcOffer(
    query: { externalId: string; currencyId: string; flights?: boolean },
    options: SupplierCallOptions = {},
  ): Promise<SupplierBookingCalc> {
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
      const info = await this.#booking('Booking_GetClaimInfo', ClaimInfoSchema, claim, options);
      const calc = await this.#booking(
        'Booking_CalcClaim',
        CalcClaimSchema,
        { ...claim, currency: query.currencyId },
        options,
      );
      return {
        status: 'priced',
        price: calc.price,
        currency: calc.currency_alias.toUpperCase(),
        currencyId: calc.currency_id,
        gdsFlight: info.is_gds_freight,
      };
```

Стало:

```ts
      const info = await this.#booking('Booking_GetClaimInfo', ClaimInfoSchema, claim, options);
      if (info.is_gds_freight) {
        return {
          status: 'gds',
          flights: query.flights === true ? await this.#draftFlights(claim, options) : null,
        };
      }
      const calc = await this.#booking(
        'Booking_CalcClaim',
        CalcClaimSchema,
        { ...claim, currency: query.currencyId },
        options,
      );
      return {
        status: 'priced',
        price: calc.price,
        currency: calc.currency_alias.toUpperCase(),
        currencyId: calc.currency_id,
      };
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  /** A step of the price of a draft: one of BOOKING_CALC_ACTIONS only, `Booking_Init` by POST. */
```

Стало:

```ts
  /**
   * The flights the booking found for the draft of a tour on a scheduled flight (stage 10, part 51):
   * `Booking_GetFreights` by its claim, asked again while SAMO says it searches them
   * (GDS_FLIGHTS_SEARCHING), within `draftFlights.waitMs`; null — none told in time, or another
   * failure (the transport logs it as any): the manager confirms the flight. A caller that gives up
   * gets its signal's reason.
   */
  async #draftFlights(
    claim: SamoParams,
    options: SupplierCallOptions,
  ): Promise<SupplierOfferFlights | null> {
    const until = performance.now() + this.draftFlights.waitMs;
    for (;;) {
      try {
        const answer = await this.#booking('Booking_GetFreights', z.unknown(), claim, options);
        return readDraftFlights(answer);
      } catch (error) {
        if (options.signal?.aborted) throw error;
        const searching =
          error instanceof SupplierError && error.samoCode === GDS_FLIGHTS_SEARCHING;
        if (!searching || performance.now() + this.draftFlights.pauseMs > until) return null;
      }
      await untilAborted(
        new Promise<void>((resolve) => {
          setTimeout(resolve, this.draftFlights.pauseMs);
        }),
        options.signal,
      );
    }
  }

  /** A step of the draft: one of BOOKING_CALC_ACTIONS only, `Booking_Init` by POST. */
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
/** The flights the supplier said, as the card and the AI read them. */
function flightsOf(said: SupplierOfferFlights): OfferFlights {
```

Стало:

```ts
/** The flights the supplier said, as the card and the AI read them (the draft's too: stage 10, part 51). */
export function flightsOf(said: SupplierOfferFlights): OfferFlights {
```

Замените содержимое `apps/api/src/search/final-price.ts`:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { toCents } from '../money/money.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type OfferCharges, roomOfferIds } from './offer-charges.js';
import {
  type ChargesOffer,
  type ContentsOffer,
  contentsCurrencyOf,
  flightsOf,
  type OfferFlights,
} from './offer-contents.js';
import { SearchStore } from './search-store.js';

/*
 * The final price of a variant the customer chose (stage 10, part 41 — the owner, 2026-12-01: «на
 * сайте у них есть кнопка пересчитать. можно ли у нас по api узнавать окончательную прям цену?»;
 * the probe, reference, section 15): the price of a draft of a claim of each room's offer
 * (`calcOffer` of the adapter: the supplier adds the required extras itself), taken only when every
 * room's draft is of a flight on a block of seats (a scheduled flight, `is_gds_freight`, is not in
 * it) and in the currency of the price; else the price of the search and the required extras
 * (OfferCharges.total). Asked in the details of a variant and at its lead, never for a list (2–3
 * requests a room). Kept in the memory of the process FINAL_PRICE_TTL_MS. No commission is read.
 * Stage 10, part 51: the details ask the flights of a scheduled flight too (`flights`), read off the
 * same draft — the monitor of the flights tells none of them.
 */

/** How long the draft of a room is waited for: its chain took 0.9–2.2 s at Kompas (2026-12-01). */
export const BOOKING_CALC_WAIT_MS = 9_000;
/**
 * How long the draft of a room is waited for when the flights of a scheduled flight are asked too
 * (stage 10, part 51): the draft and its claim (up to 2 s at Kompas), the search of its flights
 * (`DRAFT_FLIGHTS_TIMING` of the adapter: 8 s) and its last answer.
 */
export const BOOKING_FLIGHTS_WAIT_MS = 14_000;
/** How long the price of a draft is used. */
export const FINAL_PRICE_TTL_MS = 10 * 60 * 1_000;
/** Prices of drafts kept at most; the oldest is forgotten first. */
const FINAL_PRICES_KEPT = 500;

/**
 * Why a room's draft was not taken: `gds` — a scheduled flight sold apart (the draft has no flight);
 * `other_currency` — another currency than the price's; `off` — the supplier's API has no booking,
 * or the adapter none; `failed` — a failure, or no answer in time; `disabled` — `search.bookingCalc`.
 */
export type FinalPriceReason = 'gds' | 'other_currency' | 'off' | 'failed' | 'disabled';

/**
 * The price the customer pays: `calc` — of the drafts of every room; `sum` — of the search and the
 * required extras (`reason` — why); `listTotal` — the total of the list, to tell a change.
 */
export interface FinalPrice {
  total: number;
  currency: string;
  source: 'calc' | 'sum';
  reason?: FinalPriceReason;
  listTotal: number;
  /**
   * The flights of a scheduled flight the booking found for the draft (stage 10, part 51): when
   * they were asked and told; absent — not asked, or none told.
   */
  flights?: OfferFlights;
}

/** What is asked besides the price (stage 10, part 51): `flights` — of a scheduled flight. */
export interface FinalPriceOptions {
  flights?: boolean;
}

/**
 * A room's draft: its price, or why there is none — of a scheduled flight with the flights the
 * booking found when they were asked (null — asked, none told; absent — not asked).
 */
type RoomDraft = { price: number } | { reason: FinalPriceReason; flights?: OfferFlights | null };

/** A draft of a scheduled flight kept without its flights: asked again when they are wanted. */
const lacksFlights = (draft: RoomDraft): boolean =>
  'reason' in draft && draft.reason === 'gds' && draft.flights === undefined;

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface FinalPriceLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/** No final price: what the tools get where there is no service (tests) — the list's total. */
export const NO_FINAL_PRICE: Pick<OfferFinalPrice, 'forOffer'> = {
  forOffer: (_offer, charges) =>
    Promise.resolve({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason: 'off',
      listTotal: charges.total,
    }),
};

@Injectable()
export class OfferFinalPrice {
  /** The drafts of the prices, by the supplier, the id of the price and its currency. */
  readonly #kept = new Map<string, { until: number; value: RoomDraft }>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(OfferFinalPrice.name) private readonly logger: FinalPriceLogger,
    @Optional()
    @Inject(SearchStore)
    private readonly store?: Pick<SearchStore, 'findOffer'>,
  ) {}

  /**
   * The final price of `offer` whose list total is `charges.total`: the drafts of every room, all
   * at once, each waited BOOKING_CALC_WAIT_MS at most (BOOKING_FLIGHTS_WAIT_MS with `flights`); any
   * room not taken — the list's total, and the flights of a scheduled flight when they were asked.
   */
  async forOffer(
    offer: ChargesOffer,
    charges: OfferCharges,
    options: FinalPriceOptions = {},
  ): Promise<FinalPrice> {
    const sum = (reason: FinalPriceReason): FinalPrice => ({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason,
      listTotal: charges.total,
    });
    if (!(await this.settings.get('search.bookingCalc'))) return sum('disabled');
    const ids = roomOfferIds(offer.raw);
    const rooms: (ContentsOffer | undefined)[] =
      ids === undefined
        ? [offer]
        : await Promise.all(
            ids.map(async (id) => this.store?.findOffer(id).catch(() => undefined)),
          );
    const flights = options.flights === true;
    const drafts = await Promise.all(
      // The rooms of a variant fly one tour: the flights are asked of the first room only.
      rooms.map((room, index): Promise<RoomDraft> =>
        room === undefined
          ? Promise.resolve({ reason: 'failed' })
          : this.#draftOf(room, flights && index === 0),
      ),
    );
    const missing = drafts.find((draft) => 'reason' in draft);
    if (missing !== undefined && 'reason' in missing) {
      // The rooms of a variant fly one tour on one day: the flights of the first that has them.
      const found = drafts
        .map((draft) => ('reason' in draft ? draft.flights : undefined))
        .find((one): one is OfferFlights => one !== undefined && one !== null);
      return found === undefined ? sum(missing.reason) : { ...sum(missing.reason), flights: found };
    }
    const total = drafts.reduce(
      (all, draft) => toCents(all + ('price' in draft ? draft.price : 0)),
      0,
    );
    return { total, currency: charges.currency, source: 'calc', listTotal: charges.total };
  }

  /**
   * The draft of one room's offer: kept, else asked within BOOKING_CALC_WAIT_MS (with `flights` —
   * BOOKING_FLIGHTS_WAIT_MS); never throws.
   */
  async #draftOf(room: ContentsOffer, flights: boolean): Promise<RoomDraft> {
    const currencyId = contentsCurrencyOf(room);
    if (currencyId === undefined) return { reason: 'other_currency' };
    const key = JSON.stringify([room.supplierId, room.externalOfferId, currencyId]);
    const kept = this.#kept.get(key);
    if (kept !== undefined && kept.until > Date.now() && !(flights && lacksFlights(kept.value))) {
      return kept.value;
    }
    const late = new AbortController();
    const timer = setTimeout(
      () => {
        late.abort(new Error('the draft was not priced in time'));
      },
      flights ? BOOKING_FLIGHTS_WAIT_MS : BOOKING_CALC_WAIT_MS,
    );
    try {
      const supplier = await this.suppliers.findById(room.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.calcOffer === undefined || !adapter.capabilities.has('bookingCalc')) {
        return { reason: 'off' };
      }
      const said = await adapter.calcOffer(
        { externalId: room.externalOfferId, currencyId, ...(flights ? { flights: true } : {}) },
        { signal: late.signal },
      );
      if (said.status === 'off') return { reason: 'off' };
      // What the supplier said is kept, a price or why there is none (a scheduled flight — with its
      // flights when they were asked —, another currency); a failure and «off» are not.
      if (said.status === 'gds') {
        return this.#keep(
          key,
          flights
            ? { reason: 'gds', flights: said.flights === null ? null : flightsOf(said.flights) }
            : { reason: 'gds' },
        );
      }
      if (said.currency !== room.currency.trim().toUpperCase()) {
        return this.#keep(key, { reason: 'other_currency' });
      }
      return this.#keep(key, { price: said.price });
    } catch (error) {
      this.logger.warn(
        {
          offerId: room.id,
          code: late.signal.aborted
            ? 'timeout'
            : error instanceof SupplierError
              ? error.code
              : 'internal',
        },
        'the draft of the offer was not priced',
      );
      return { reason: 'failed' };
    } finally {
      clearTimeout(timer);
    }
  }

  #keep(key: string, draft: RoomDraft): RoomDraft {
    this.#kept.delete(key);
    if (this.#kept.size >= FINAL_PRICES_KEPT) {
      const [oldest] = this.#kept.keys();
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(key, { until: Date.now() + FINAL_PRICE_TTL_MS, value: draft });
    return draft;
  }
}
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`, `node $T/apply-step.mjs $P 1 3 .`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/suppliers/samo apps/api/src/search/final-price apps/api/src/ai/list-charges apps/api/src/ai/ai-charges-tool; do echo "== $f"; pnpm exec vitest run $f 2>&1 | grep -E "Test Files|Tests |FAIL" | head -4; done
for f in samo-adapter-extras-calc.int-spec samo-adapter-offer-contents.int-spec samo-adapter-offer-flights.int-spec samo-adapter.spec samo-transport.spec; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят (известный нестабильный `samo-prices.spec › a large answer` — не чинится).

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.md'; git ls-files --others --exclude-standard -- '*.ts') | grep -v '^docs/' | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(suppliers): the flights of a tour on a scheduled flight read off the draft of its price - Booking_GetFreights on the same claim, asked again while SAMO searches them, 8 s at most; the price of such a draft no longer asked

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Что модель знает о рейсе — самолёт, сколько лететь, пересадка; рейсы регулярного тура в `get_offer_details`

**Files:**
- Create: `apps/api/src/ai/flight-duration.ts`, `apps/api/src/ai/flight-duration.spec.ts`, `apps/api/src/ai/ai-flight-facts-tool.spec.ts`
- Modify: `apps/api/src/ai/offer-contents-for-ai.ts` (`FlightForAi`, `flightsForAi`, `flightOptionsForAi`, `flightsTold`, `withDraftFlights`, `draftFlightNote`), `apps/api/src/ai/offer-contents-for-ai.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/ai-tools.ts` (`get_offer_details`: рейсы черновика, `flight_note`, описание)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/flight-duration.spec.ts`:

```ts
import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  AIRPORT_ZONES,
  connectionMinutes,
  durationWords,
  flightMinutes,
} from './flight-duration.js';

/** A flight of `date` from `from` at `departs` to `to` at `lands`, `shift` days later. */
const leg = (
  date: string,
  from: string,
  departs: string,
  to: string,
  lands: string,
  shift = 0,
): FlightLeg => ({
  date,
  number: 'XX 1',
  airline: null,
  aircraft: null,
  departure: { town: null, airport: null, code: from, terminal: null, time: departs },
  arrival: { town: null, airport: null, code: to, terminal: null, time: lands },
  arrivalDayShift: shift,
  seats: 'unknown',
  baggageKg: null,
  handBaggageKg: null,
});

describe('how long a flight is in the air (stage 10, part 51)', () => {
  // The reference, section 14 (the live answers of 2026-11-17), and FZ 1690 / FZ 1689 of the probe
  // of 01.12.2026.
  it.each([
    ['BSZ', '02:15', 'PQC', '12:00', 0, 525],
    ['PQC', '13:00', 'BSZ', '21:05', 0, 545],
    ['ALA', '02:00', 'HKT', '11:00', 0, 420],
    ['HKT', '12:20', 'ALA', '18:00', 0, 460],
    ['BSZ', '04:15', 'SHJ', '06:55', 0, 280],
    ['SHJ', '21:25', 'BSZ', '03:25', 1, 240],
    ['BSZ', '05:55', 'DXB', '08:55', 0, 300],
    ['DXB', '22:25', 'BSZ', '04:55', 1, 270],
  ] as const)('%s %s → %s %s (+%i): %i minutes', (from, departs, to, lands, shift, minutes) => {
    expect(flightMinutes(leg('2026-12-14', from, departs, to, lands, shift))).toBe(minutes);
  });

  it('takes the zone of the day of the flight: Egypt keeps a summer time', () => {
    expect(flightMinutes(leg('2026-07-01', 'ALA', '10:00', 'SSH', '13:00'))).toBe(300);
    expect(flightMinutes(leg('2026-12-01', 'ALA', '10:00', 'SSH', '13:00'))).toBe(360);
  });

  it('tells nothing of an airport not known, a time or a date not said, or a length that cannot be', () => {
    expect(flightMinutes(leg('2026-12-14', 'BSZ', '05:55', 'XYZ', '08:55'))).toBeNull();
    expect(
      flightMinutes({ ...leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55'), date: null }),
    ).toBeNull();
    const noTime = leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55');
    expect(flightMinutes({ ...noTime, arrival: { ...noTime.arrival, time: null } })).toBeNull();
    // The landing of the flight back dated on its day of departure: a length below none.
    expect(flightMinutes(leg('2026-12-20', 'SHJ', '21:25', 'BSZ', '03:25'))).toBeNull();
    // 15 minutes of a made-up schedule, 21 hours of a wrong date.
    expect(flightMinutes(leg('2026-12-20', 'AYT', '21:25', 'FRU', '00:40', 1))).toBeNull();
    expect(flightMinutes(leg('2026-12-20', 'BSZ', '05:55', 'DXB', '08:55', 1))).toBeNull();
  });

  it('writes the length in hours and minutes', () => {
    expect(durationWords(280)).toBe('4 ч 40 мин');
    expect(durationWords(420)).toBe('7 ч');
    expect(durationWords(45)).toBe('45 мин');
  });

  it('counts the wait of a change at one airport, nothing at two', () => {
    const there = leg('2026-12-14', 'BSZ', '05:55', 'DXB', '08:55');
    const next = leg('2026-12-14', 'DXB', '10:40', 'MLE', '15:50');
    expect(connectionMinutes(there, next)).toBe(105);
    expect(connectionMinutes(there, leg('2026-12-14', 'DWC', '10:40', 'MLE', '15:50'))).toBeNull();
    expect(connectionMinutes(next, there)).toBeNull();
  });

  it('knows each airport by three Latin capitals, in a zone the runtime knows', () => {
    expect(Object.keys(AIRPORT_ZONES).length).toBeGreaterThan(40);
    for (const [code, zone] of Object.entries(AIRPORT_ZONES)) {
      expect(code).toMatch(/^[A-Z]{3}$/u);
      expect(() => new Intl.DateTimeFormat('en-US', { timeZone: zone })).not.toThrow();
    }
    // Manas as Kompas writes it, and the cities of the departures.
    expect([AIRPORT_ZONES['BSZ'], AIRPORT_ZONES['FRU'], AIRPORT_ZONES['ALA']]).toEqual([
      'Asia/Bishkek',
      'Asia/Bishkek',
      'Asia/Almaty',
    ]);
  });
});
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.spec.ts`

Было:

```ts
    expect(flightsForAi(block.there)).toEqual([
      {
        date: '2026-12-21',
        flight: 'VSV 5229',
        airline: 'Sunday Airlines',
        departs: '02:00, Алматы, аэропорт ALA, терминал T2',
        arrives: '11:00, Пхукет, аэропорт HKT',
        baggage: 'багаж 23 кг, ручная кладь 5 кг',
      },
    ]);
```

Стало:

```ts
    expect(flightsForAi(block.there)).toEqual([
      {
        date: '2026-12-21',
        flight: 'VSV 5229',
        airline: 'Sunday Airlines',
        aircraft: null,
        departs: '02:00, Алматы, аэропорт ALA, терминал T2',
        arrives: '11:00, Пхукет, аэропорт HKT',
        duration: '7 ч',
        baggage: 'багаж 23 кг, ручная кладь 5 кг',
      },
    ]);
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.spec.ts`

Было:

```ts
  it('takes the time of the flight there, else the times of the tour', () => {
```

Стало:

```ts
  it('tells the aircraft and how long each flight is, by the zones of its airports (stage 10, part 51)', () => {
    const sharjah = contentsOf('kompas.regular-bishkek-sharjah');
    expect(flightsForAi(sharjah.there)?.[0]).toMatchObject({
      aircraft: 'Airbus-320',
      duration: '4 ч 40 мин',
    });
    expect(flightsForAi(sharjah.back)?.[0]).toMatchObject({
      aircraft: 'Airbus-320',
      duration: '4 ч',
    });
    expect(flightsForAi(contentsOf('kompas.block-almaty-phuket').back)?.[0]).toMatchObject({
      duration: '7 ч 40 мин',
    });
    // A name of the supplier in letters of both cases stays as it is.
    expect(flightsForAi(contentsOf('crystalbay.almaty-phuquoc').there)?.[0]?.aircraft).toBe(
      'Boeing 737-900 Max 9',
    );
  });

  it('tells a change between the flights of a way, never between the flights of a day to choose from (stage 10, part 51)', () => {
    const point = (code: string, time: string) => ({
      town: null,
      airport: null,
      code,
      terminal: null,
      time,
    });
    const first = {
      date: '2026-12-14',
      number: 'FZ 1690',
      airline: null,
      aircraft: null,
      departure: point('BSZ', '05:55'),
      arrival: point('DXB', '08:55'),
      arrivalDayShift: 0,
      seats: 'unknown' as const,
      baggageKg: null,
      handBaggageKg: null,
    };
    const second = {
      ...first,
      number: 'FZ 1559',
      departure: point('DXB', '10:40'),
      arrival: point('MLE', '15:50'),
    };

    const way = flightsForAi([first, second]);
    expect(way?.[0]).toMatchObject({
      flight: 'FZ 1690',
      duration: '5 ч',
      connection: 'пересадка: аэропорт DXB, ожидание 1 ч 45 мин',
    });
    expect(way?.[1]).toMatchObject({ flight: 'FZ 1559', duration: '4 ч 10 мин' });
    expect(way?.[1]).not.toHaveProperty('connection');
    expect(flightOptionsForAi([first, second])?.some((one) => 'connection' in one)).toBe(false);
    expect(flightOptionsForAi(null)).toBeNull();
  });

  it('takes a way the monitor told nothing of from the draft, and says so (stage 10, part 51)', () => {
    const sharjah = contentsOf('kompas.regular-bishkek-sharjah');
    const draft = { there: sharjah.back, back: sharjah.there };
    const nothing = { there: null, back: null };

    expect(flightsTold(sharjah)).toBe(true);
    expect(flightsTold({ ...sharjah, there: null })).toBe(false);
    expect(flightsTold({ ...sharjah, there: null, thereOptions: sharjah.there! })).toBe(true);

    expect(withDraftFlights(sharjah, draft)).toEqual({
      flights: { there: sharjah.there, back: sharjah.back },
      note: null,
    });
    expect(withDraftFlights(nothing, undefined)).toEqual({ flights: nothing, note: null });
    const both = withDraftFlights(nothing, draft);
    expect(both.flights).toEqual(draft);
    expect(both.note).toBe(draftFlightNote(true, true));
    const there = withDraftFlights({ there: null, back: sharjah.back }, draft);
    expect(there.flights).toEqual({ there: sharjah.back, back: sharjah.back });
    expect(there.note).toMatch(/^Рейс туда — регулярного расписания на сейчас/u);

    expect(draftFlightNote(true, true)).toBe(
      'Рейсы туда и обратно — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.',
    );
    expect(draftFlightNote(false, true)).toMatch(/^Рейс обратно — /u);
  });

  it('takes the time of the flight there, else the times of the tour', () => {
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.spec.ts`

Было:

```ts
  flightsForAi,
  hotelDatesForAi,
```

Стало:

```ts
  draftFlightNote,
  flightOptionsForAi,
  flightsForAi,
  flightsTold,
  hotelDatesForAi,
  withDraftFlights,
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
    expect(output['flight_there_options']).toEqual([
      {
        date: '2026-11-03',
        flight: 'G9313',
        airline: 'Air Arabia Pjsc Sharjah',
        departs: '04:15, Бишкек, аэропорт Манас (FRU)',
        arrives: '06:55, Sharjah, аэропорт SHJ',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
      {
        date: '2026-11-03',
        flight: 'G9315',
        airline: 'Air Arabia Pjsc Sharjah',
        departs: '22:40, Бишкек, аэропорт Манас (FRU)',
        arrives: '01:20 следующего дня, Sharjah, аэропорт SHJ',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
    ]);
```

Стало:

```ts
    expect(output['flight_there_options']).toEqual([
      {
        date: '2026-11-03',
        flight: 'G9313',
        airline: 'Air Arabia Pjsc Sharjah',
        aircraft: 'Airbus-320',
        departs: '04:15, Бишкек, аэропорт Манас (FRU)',
        arrives: '06:55, Sharjah, аэропорт SHJ',
        duration: '4 ч 40 мин',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
      {
        date: '2026-11-03',
        flight: 'G9315',
        airline: 'Air Arabia Pjsc Sharjah',
        aircraft: 'Airbus-320',
        departs: '22:40, Бишкек, аэропорт Манас (FRU)',
        arrives: '01:20 следующего дня, Sharjah, аэропорт SHJ',
        duration: '4 ч 40 мин',
        baggage: 'багаж 20 кг, ручная кладь 10 кг',
      },
    ]);
```

Создайте `apps/api/src/ai/ai-flight-facts-tool.spec.ts`:

```ts
import {
  type FlightLeg,
  type OfferContentsResponse,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { OfferFinalPrice } from '../search/final-price.js';
import type { OfferFlights } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * What get_offer_details tells of a flight (stage 10, part 51 — the owner of 01.12.2026: «нужно
 * всегда корректно отвечать по доп вопросам как еда в самолете, вес, время»): the aircraft, how long
 * it flies, and the flights of a scheduled flight read off the draft when the monitor tells none.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

/** A tour of Kompas as the conversation was shown it, under №1. */
const offerOf = (tour: string, checkIn: string, checkOut: string): ShownOffer => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '33820',
  hotelName: 'Al Seef Hotel',
  resortExternalId: '9',
  resortName: 'Дубай',
  stars: 4,
  category: '4*',
  room: 'STANDARD',
  meal: 'BB',
  checkIn,
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 1415.4,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: { checkOut, tour },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
});
const GDS_OFFER = offerOf('AE: Дубай из Бишкека (GDS: Flydubai)', '2026-12-14', '2026-12-20');
const BLOCK_OFFER = offerOf('AE: Шарджа из Бишкека (Air Arabia)', '2026-12-14', '2026-12-20');

const point = (code: string, time: string, town: string | null = null) => ({
  town,
  airport: null,
  code,
  terminal: null,
  time,
});
/** A flight as the contents give it; of the booking — no airline, aircraft or baggage. */
const leg = (fields: Partial<FlightLeg> & Pick<FlightLeg, 'date' | 'number'>): FlightLeg => ({
  airline: null,
  aircraft: null,
  departure: point('BSZ', '05:55'),
  arrival: point('DXB', '08:55'),
  arrivalDayShift: 0,
  seats: 'unknown',
  baggageKg: null,
  handBaggageKg: null,
  ...fields,
});
/** FZ 1690 and FZ 1689 of the probe of 01.12.2026: what the booking found for the draft. */
const DRAFT: OfferFlights = {
  there: [leg({ date: '2026-12-14', number: 'FZ 1690' })],
  back: [
    leg({
      date: '2026-12-20',
      number: 'FZ 1689',
      departure: point('DXB', '22:25'),
      arrival: point('BSZ', '04:55'),
      arrivalDayShift: 1,
    }),
  ],
};
/** What the monitor tells of the GDS tour: nothing (its «Регулярный» stand-in is dropped). */
const GDS_CONTENTS: OfferContentsResponse = {
  status: 'found',
  items: null,
  there: null,
  back: null,
  extras: [],
};
/** G9313 and G9312 of the block tour, as the monitor tells them. */
const BLOCK_THERE = leg({
  date: '2026-12-14',
  number: 'G9313*',
  airline: 'AIR ARABIA PJSC SHARJAH',
  aircraft: 'AIRBUS-320',
  departure: point('BSZ', '04:15', 'Бишкек'),
  arrival: point('SHJ', '06:55', 'Sharjah'),
  seats: 'yes',
  baggageKg: 20,
  handBaggageKg: 10,
});
const BLOCK_BACK = leg({
  ...BLOCK_THERE,
  date: '2026-12-20',
  number: 'G9312*',
  departure: point('SHJ', '21:25', 'Sharjah'),
  arrival: point('BSZ', '03:25', 'Бишкек'),
  arrivalDayShift: 1,
});
const BLOCK_CONTENTS: OfferContentsResponse = {
  ...GDS_CONTENTS,
  there: [BLOCK_THERE],
  back: [BLOCK_BACK],
};

/** The tools of the offer №1, its contents and the draft the final price read (`draft`). */
function toolsWith(
  offer: ShownOffer,
  contents: OfferContentsResponse,
  draft: OfferFlights | undefined,
) {
  const flightsAsked: (boolean | undefined)[] = [];
  const finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (_offer, charges, options) => {
      flightsAsked.push(options?.flights);
      return Promise.resolve({
        total: charges.total,
        currency: charges.currency,
        source: 'sum',
        reason: 'gds',
        listTotal: charges.total,
        ...(draft === undefined || options?.flights !== true ? {} : { flights: draft }),
      });
    },
  };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      current: unused,
      find: (_conversation, label, list) =>
        Promise.resolve(label === '№1' && list === null ? offer : undefined),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { forOffer: () => Promise.resolve(contents) },
    undefined,
    finalPrice,
  );
  return { tools, flightsAsked };
}
const details = (tools: AiTools) =>
  tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

describe('the flights of get_offer_details (stage 10, part 51)', () => {
  it('tells the flights of a scheduled flight read off the draft, how long they are, and that the manager confirms them', async () => {
    const { tools, flightsAsked } = toolsWith(GDS_OFFER, GDS_CONTENTS, DRAFT);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([true]);
    expect(output).toMatchObject({
      departure_times: ['05:55'],
      flight_there: [
        {
          date: '2026-12-14',
          flight: 'FZ 1690',
          airline: null,
          aircraft: null,
          departs: '05:55, аэропорт Манас (FRU)',
          arrives: '08:55, аэропорт DXB',
          duration: '5 ч',
          baggage: null,
        },
      ],
      flight_back: [
        {
          flight: 'FZ 1689',
          departs: '22:25, аэропорт DXB',
          arrives: '04:55 следующего дня, аэропорт Манас (FRU)',
          duration: '4 ч 30 мин',
        },
      ],
      flight_there_options: null,
      flight_note:
        'Рейсы туда и обратно — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.',
      lost_days: null,
      // The airline of a scheduled flight — by the name of its tour, as before.
      airline: 'Flydubai',
    });
  });

  it('asks no flights of the draft when the monitor told both ways; gives the aircraft and the length of a block flight', async () => {
    const { tools, flightsAsked } = toolsWith(BLOCK_OFFER, BLOCK_CONTENTS, DRAFT);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([false]);
    expect(output).not.toHaveProperty('flight_note');
    expect(output).toMatchObject({
      flight_there: [{ flight: 'G9313', aircraft: 'Airbus-320', duration: '4 ч 40 мин' }],
      flight_back: [{ flight: 'G9312', duration: '4 ч' }],
    });
  });

  it('keeps the flight the monitor told and takes only the way it did not: the note says which', async () => {
    const { tools } = toolsWith(GDS_OFFER, { ...GDS_CONTENTS, back: [BLOCK_BACK] }, DRAFT);

    const { output } = await details(tools);

    expect(output).toMatchObject({
      flight_there: [{ flight: 'FZ 1690' }],
      flight_back: [{ flight: 'G9312', baggage: 'багаж 20 кг, ручная кладь 10 кг' }],
    });
    expect(output['flight_note']).toMatch(/^Рейс туда — регулярного расписания на сейчас/u);
  });

  it('tells no flight of a scheduled flight the draft found none of: the manager confirms it', async () => {
    const { tools, flightsAsked } = toolsWith(GDS_OFFER, GDS_CONTENTS, undefined);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([true]);
    expect(output).toMatchObject({ flight_there: null, flight_back: null, departure_times: null });
    expect(output).not.toHaveProperty('flight_note');
  });

  it('tells the model the aircraft, the length, the change and the note in the description', () => {
    const description = toolsWith(GDS_OFFER, GDS_CONTENTS, undefined).tools.definitions.find(
      (one) => one.name === 'get_offer_details',
    )!.description;

    for (const words of [
      'aircraft (самолёт)',
      'duration (сколько лететь; null — не известно, сам не считай)',
      'один рейс — прямой перелёт, несколько — с пересадкой (connection — где и сколько ждать)',
      'flight_note — рейсы регулярного расписания на сейчас из бронирования туроператора',
      'номер и время подтвердит менеджер, не угадывай',
    ]) {
      expect([words, description?.includes(words)]).toEqual([words, true]);
    }
  });
});
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in flight-duration offer-contents-for-ai ai-flight-facts-tool ai-offer-details-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `flight-duration` — нет модуля; `offer-contents-for-ai` — нет `flightOptionsForAi`, `withDraftFlights`; `ai-flight-facts-tool` — рейсы черновика не спрашиваются и не видны, нет `aircraft`; `ai-offer-details-tool` — нет `aircraft`, `duration`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/flight-duration.ts`:

```ts
import type { FlightLeg } from '@amin/contracts';
import { addDays } from '../search/search-plan.js';

/*
 * How long a flight is in the air (stage 10, part 51 — the owner of 01.12.2026: «нужно всегда
 * корректно отвечать по доп вопросам как еда в самолете, вес, время»). The times of a flight are
 * local, of the airport of each end (reference, section 14), so its length is told only when the
 * zone of both airports is known — AIRPORT_ZONES: the cities of the departures and the directions
 * of the agency and of the live answers; an airport not in it — no length, never a guess. The zone
 * is taken on the day of the flight: Egypt keeps a summer time.
 */

/** The zone (IANA) of an airport by its IATA code — and by BSZ, the code Kompas gives Manas. */
export const AIRPORT_ZONES: Readonly<Record<string, string>> = Object.freeze({
  // Kyrgyzstan, Kazakhstan (one zone, +5, since 2024), Uzbekistan.
  FRU: 'Asia/Bishkek',
  BSZ: 'Asia/Bishkek',
  OSS: 'Asia/Bishkek',
  ALA: 'Asia/Almaty',
  NQZ: 'Asia/Almaty',
  TSE: 'Asia/Almaty',
  CIT: 'Asia/Almaty',
  SCO: 'Asia/Aqtau',
  GUW: 'Asia/Atyrau',
  TAS: 'Asia/Tashkent',
  SKD: 'Asia/Samarkand',
  // The Emirates, Oman, Qatar, Saudi Arabia.
  DXB: 'Asia/Dubai',
  DWC: 'Asia/Dubai',
  SHJ: 'Asia/Dubai',
  AUH: 'Asia/Dubai',
  RKT: 'Asia/Dubai',
  MCT: 'Asia/Muscat',
  DOH: 'Asia/Qatar',
  JED: 'Asia/Riyadh',
  RUH: 'Asia/Riyadh',
  MED: 'Asia/Riyadh',
  // Turkey, Egypt.
  AYT: 'Europe/Istanbul',
  IST: 'Europe/Istanbul',
  SAW: 'Europe/Istanbul',
  DLM: 'Europe/Istanbul',
  BJV: 'Europe/Istanbul',
  ADB: 'Europe/Istanbul',
  GZP: 'Europe/Istanbul',
  SSH: 'Africa/Cairo',
  HRG: 'Africa/Cairo',
  CAI: 'Africa/Cairo',
  RMF: 'Africa/Cairo',
  // Thailand, Vietnam, China, Malaysia, Singapore, Indonesia.
  BKK: 'Asia/Bangkok',
  DMK: 'Asia/Bangkok',
  HKT: 'Asia/Bangkok',
  USM: 'Asia/Bangkok',
  UTP: 'Asia/Bangkok',
  KBV: 'Asia/Bangkok',
  CNX: 'Asia/Bangkok',
  PQC: 'Asia/Ho_Chi_Minh',
  CXR: 'Asia/Ho_Chi_Minh',
  DAD: 'Asia/Ho_Chi_Minh',
  SGN: 'Asia/Ho_Chi_Minh',
  HAN: 'Asia/Ho_Chi_Minh',
  SYX: 'Asia/Shanghai',
  HAK: 'Asia/Shanghai',
  PEK: 'Asia/Shanghai',
  PKX: 'Asia/Shanghai',
  PVG: 'Asia/Shanghai',
  KUL: 'Asia/Kuala_Lumpur',
  SIN: 'Asia/Singapore',
  DPS: 'Asia/Makassar',
  // The islands, India and Sri Lanka.
  MLE: 'Indian/Maldives',
  CMB: 'Asia/Colombo',
  SEZ: 'Indian/Mahe',
  MRU: 'Indian/Mauritius',
  ZNZ: 'Africa/Dar_es_Salaam',
  GOI: 'Asia/Kolkata',
  GOX: 'Asia/Kolkata',
  DEL: 'Asia/Kolkata',
  // The Caucasus, Russia, Montenegro, Cyprus.
  TBS: 'Asia/Tbilisi',
  BUS: 'Asia/Tbilisi',
  KUT: 'Asia/Tbilisi',
  GYD: 'Asia/Baku',
  EVN: 'Asia/Yerevan',
  SVO: 'Europe/Moscow',
  DME: 'Europe/Moscow',
  VKO: 'Europe/Moscow',
  TIV: 'Europe/Podgorica',
  TGD: 'Europe/Podgorica',
  LCA: 'Asia/Nicosia',
});

const MINUTE_MS = 60_000;
/** A length below this or above LONGEST_MINUTES is a date or a time given wrong: not told. */
const SHORTEST_MINUTES = 30;
const LONGEST_MINUTES = 20 * 60;
/** A wait of a change longer than this is no change of one trip. */
const LONGEST_WAIT_MINUTES = 48 * 60;

/** The offset of `zone` from UTC at `instant`, in minutes (`GMT+06:00` → 360). */
function offsetMinutes(zone: string, instant: number): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(instant)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /GMT([+-])(\d{2}):(\d{2})/u.exec(name);
  if (match === null) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/** The moment `time` of `date` at `zone` is, in milliseconds. */
function instantOf(date: string, time: string, zone: string): number {
  const local = Date.parse(`${date}T${time}:00Z`);
  // The offset at the local time read as UTC, then at the moment it gives: right but within the
  // hour a clock changes.
  const first = local - offsetMinutes(zone, local) * MINUTE_MS;
  return local - offsetMinutes(zone, first) * MINUTE_MS;
}

/**
 * Minutes a flight is in the air; null — the zone of an airport, a date or a time not known, or a
 * length that cannot be (below 30 minutes or above 20 hours: a landing dated wrong).
 */
export function flightMinutes(
  leg: Pick<FlightLeg, 'date' | 'departure' | 'arrival' | 'arrivalDayShift'>,
): number | null {
  const from = leg.departure.code === null ? undefined : AIRPORT_ZONES[leg.departure.code];
  const to = leg.arrival.code === null ? undefined : AIRPORT_ZONES[leg.arrival.code];
  if (
    from === undefined ||
    to === undefined ||
    leg.date === null ||
    leg.departure.time === null ||
    leg.arrival.time === null
  ) {
    return null;
  }
  const departs = instantOf(leg.date, leg.departure.time, from);
  const lands = instantOf(addDays(leg.date, leg.arrivalDayShift), leg.arrival.time, to);
  const minutes = Math.round((lands - departs) / MINUTE_MS);
  return minutes >= SHORTEST_MINUTES && minutes <= LONGEST_MINUTES ? minutes : null;
}

/**
 * Minutes between a flight landing and the next one taking off at the airport of a change: both
 * times of one airport, no zone needed; null — two airports, a date or a time not said, or a wait
 * that cannot be.
 */
export function connectionMinutes(landed: FlightLeg, next: FlightLeg): number | null {
  if (
    landed.arrival.code === null ||
    landed.arrival.code !== next.departure.code ||
    landed.date === null ||
    next.date === null ||
    landed.arrival.time === null ||
    next.departure.time === null
  ) {
    return null;
  }
  const lands = Date.parse(
    `${addDays(landed.date, landed.arrivalDayShift)}T${landed.arrival.time}:00Z`,
  );
  const leaves = Date.parse(`${next.date}T${next.departure.time}:00Z`);
  const minutes = Math.round((leaves - lands) / MINUTE_MS);
  return minutes > 0 && minutes <= LONGEST_WAIT_MINUTES ? minutes : null;
}

/** «4 ч 40 мин», «7 ч», «45 мин». */
export function durationWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} мин`;
  return rest === 0 ? `${hours} ч` : `${hours} ч ${rest} мин`;
}
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.ts`

Было:

```ts
import type { FlightLeg, FlightPoint, PackageItem, PaidExtra } from '@amin/contracts';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';
```

Стало:

```ts
import type {
  FlightLeg,
  FlightPoint,
  OfferContentsResponse,
  PackageItem,
  PaidExtra,
} from '@amin/contracts';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';
import { connectionMinutes, durationWords, flightMinutes } from './flight-duration.js';
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.ts`

Было:

```ts
  flight: string;
  airline: string | null;
  /** «02:00, Алматы, аэропорт ALA, терминал T2». */
  departs: string;
  /** «03:25 следующего дня, Бишкек, аэропорт BSZ». */
  arrives: string;
  /** «багаж 23 кг, ручная кладь 5 кг»; null — not said. */
  baggage: string | null;
}
```

Стало:

```ts
  flight: string;
  airline: string | null;
  /** The aircraft as the supplier names it («Airbus-320»; stage 10, part 51); null — not said. */
  aircraft: string | null;
  /** «02:00, Алматы, аэропорт ALA, терминал T2». */
  departs: string;
  /** «03:25 следующего дня, Бишкек, аэропорт Манас (FRU)». */
  arrives: string;
  /** In the air, by the zones of both airports («4 ч 40 мин»; part 51); null — not known. */
  duration: string | null;
  /** «багаж 23 кг, ручная кладь 5 кг»; null — not said. */
  baggage: string | null;
  /** Of a flight a way changes after (part 51): where, and how long it waits when known. */
  connection?: string;
}
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.ts`

Было:

```ts
export function flightForAi(leg: FlightLeg): FlightForAi {
  return {
    date: leg.date,
    flight: plain(leg.number.replace(/\*+$/u, ''), 20),
    airline: leg.airline === null ? null : supplierCase(plain(leg.airline, 60)),
    departs: pointLine(leg.departure),
    arrives: pointLine(leg.arrival, leg.arrivalDayShift),
    baggage: baggageLine(leg),
  };
}

/** The flights of a side for the model; null when the supplier gave none (the manager confirms). */
export function flightsForAi(legs: readonly FlightLeg[] | null): FlightForAi[] | null {
  return legs === null || legs.length === 0 ? null : legs.map(flightForAi);
}
```

Стало:

```ts
export function flightForAi(leg: FlightLeg): FlightForAi {
  const minutes = flightMinutes(leg);
  return {
    date: leg.date,
    flight: plain(leg.number.replace(/\*+$/u, ''), 20),
    airline: leg.airline === null ? null : supplierCase(plain(leg.airline, 60)),
    aircraft: leg.aircraft === null ? null : supplierCase(plain(leg.aircraft, 40)),
    departs: pointLine(leg.departure),
    arrives: pointLine(leg.arrival, leg.arrivalDayShift),
    duration: minutes === null ? null : durationWords(minutes),
    baggage: baggageLine(leg),
  };
}

/** Where a way changes flights and how long it waits: «пересадка: аэропорт DXB, ожидание 1 ч 45 мин». */
function connectionLine(landed: FlightLeg, next: FlightLeg): string {
  const where = pointLine({ ...landed.arrival, time: null });
  const other =
    next.departure.code !== null && next.departure.code !== landed.arrival.code
      ? `, вылет из аэропорта ${next.departure.code}`
      : '';
  const wait = connectionMinutes(landed, next);
  return `пересадка: ${where}${other}${wait === null ? '' : `, ожидание ${durationWords(wait)}`}`;
}

/**
 * The flights of a way for the model, in the order they fly — one flight, a direct one; a flight a
 * way changes after has its `connection` (stage 10, part 51); null when the supplier gave none (the
 * manager confirms).
 */
export function flightsForAi(legs: readonly FlightLeg[] | null): FlightForAi[] | null {
  if (legs === null || legs.length === 0) return null;
  return legs.map((leg, index) => {
    const next = legs[index + 1];
    return next === undefined
      ? flightForAi(leg)
      : { ...flightForAi(leg), connection: connectionLine(leg, next) };
  });
}

/** The flights of a day a side may be (stage 9, part 5b): each on its own, no change between them. */
export function flightOptionsForAi(legs: readonly FlightLeg[] | null): FlightForAi[] | null {
  return legs === null || legs.length === 0 ? null : legs.map(flightForAi);
}

/** The flights of an offer as the contents and the draft give them. */
type Flights = Pick<OfferContentsResponse, 'there' | 'back' | 'thereOptions' | 'backOptions'>;

/** A side has a flight or flights of a day to choose from. */
const told = (legs: readonly FlightLeg[] | null, options: readonly FlightLeg[] | undefined) =>
  (legs !== null && legs.length > 0) || (options !== undefined && options.length > 0);

/** Both ways of an offer are told (stage 10, part 51): else its draft is asked for its flights. */
export function flightsTold(flights: Flights): boolean {
  return told(flights.there, flights.thereOptions) && told(flights.back, flights.backOptions);
}

/**
 * What the model is told of the flights of a scheduled flight read off the draft (stage 10, part
 * 51): of the schedule now, the manager confirms them; the booking tells no baggage of them.
 */
export function draftFlightNote(there: boolean, back: boolean): string {
  const which = there && back ? 'Рейсы туда и обратно' : there ? 'Рейс туда' : 'Рейс обратно';
  return `${which} — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.`;
}

/**
 * The flights of an offer with those of its draft (stage 10, part 51): a way the monitor told
 * nothing of takes the draft's; `note` — draftFlightNote of the ways taken, null — none was.
 */
export function withDraftFlights(
  own: Flights,
  draft: Flights | undefined,
): { flights: Flights; note: string | null } {
  const takeThere =
    draft !== undefined &&
    !told(own.there, own.thereOptions) &&
    told(draft.there, draft.thereOptions);
  const takeBack =
    draft !== undefined && !told(own.back, own.backOptions) && told(draft.back, draft.backOptions);
  const there = draft !== undefined && takeThere ? draft : own;
  const back = draft !== undefined && takeBack ? draft : own;
  return {
    flights: {
      there: there.there,
      back: back.back,
      ...(there.thereOptions === undefined ? {} : { thereOptions: there.thereOptions }),
      ...(back.backOptions === undefined ? {} : { backOptions: back.backOptions }),
    },
    note: takeThere || takeBack ? draftFlightNote(takeThere, takeBack) : null,
  };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  departureTimesForAi,
  flightsForAi,
  hotelDatesForAi,
  includesOfItems,
  packageItemsForAi,
} from './offer-contents-for-ai.js';
```

Стало:

```ts
import {
  departureTimesForAi,
  flightOptionsForAi,
  flightsForAi,
  flightsTold,
  hotelDatesForAi,
  includesOfItems,
  packageItemsForAi,
  withDraftFlights,
} from './offer-contents-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
flight_there и flight_back — рейсы туда и обратно: date, flight (номер рейса), airline, departs и arrives (время, город, аэропорт, терминал; «следующего дня» — прилёт на следующие сутки), baggage — норма багажа; null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай.
```

Стало:

```ts
flight_there и flight_back — рейсы туда и обратно: date, flight (номер рейса), airline, aircraft (самолёт), departs и arrives (время, город, аэропорт, терминал; «следующего дня» — прилёт на следующие сутки), duration (сколько лететь; null — не известно, сам не считай), baggage — норма багажа; один рейс — прямой перелёт, несколько — с пересадкой (connection — где и сколько ждать); null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. flight_note — рейсы регулярного расписания на сейчас из бронирования туроператора: назови их и скажи, что окончательно рейс подтвердит менеджер.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const final = await this.finalPrice.forOffer(offer, charges);
```

Стало:

```ts
        // A way the monitor tells nothing of (a scheduled flight): its flights read off the same
        // draft (stage 10, part 51).
        const final = await this.finalPrice.forOffer(offer, charges, {
          flights: !flightsTold(contents),
        });
        const drafted = withDraftFlights(contents, final.flights);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            departure_times: departureTimesForAi(contents.there, raw.departureTimes),
```

Стало:

```ts
            departure_times: departureTimesForAi(drafted.flights.there, raw.departureTimes),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            flight_there: flightsForAi(contents.there),
            flight_back: flightsForAi(contents.back),
            // The flights of a day to choose from, when the flight is not one (stage 9, part 5b).
            flight_there_options: flightsForAi(contents.thereOptions ?? null),
            flight_back_options: flightsForAi(contents.backOptions ?? null),
            // The days of rest the times of the flights take (stage 10, part 6).
            lost_days: lostDaysForAi(
              contents,
```

Стало:

```ts
            flight_there: flightsForAi(drafted.flights.there),
            flight_back: flightsForAi(drafted.flights.back),
            // The flights of a day to choose from, when the flight is not one (stage 9, part 5b).
            flight_there_options: flightOptionsForAi(drafted.flights.thereOptions ?? null),
            flight_back_options: flightOptionsForAi(drafted.flights.backOptions ?? null),
            // The flights of a scheduled flight read off the draft (stage 10, part 51).
            ...(drafted.note === null ? {} : { flight_note: drafted.note }),
            // The days of rest the times of the flights take (stage 10, part 6) — of the draft's
            // too: the model names their times anyway (part 51).
            lost_days: lostDaysForAi(
              drafted.flights,
```

Применение: `node $T/apply-step.mjs $P 2 3 .`, `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files|Tests |FAIL" | head -8
pnpm exec vitest run apps/api/test/ai-tools.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): what the model is told of a flight - the aircraft, how long it flies by the zones of its airports, the change of a connection, and the flights of a scheduled flight read off the draft with a note that the manager confirms them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Правило бота о вопросах про перелёт — миграция 0093, строка `AI_RULES`

**Files:**
- Create: `apps/api/drizzle/0093_sales_flight_facts.sql`, `apps/api/drizzle/meta/0093_snapshot.json` (копия `0092_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-flight.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_FLIGHT_LINES`, `SALES_FLIGHT`), `apps/api/src/ai/ai-context.ts` (строка о рейсах), `apps/api/src/ai/prompt-additions.spec.ts` (размер), `apps/api/test/migrate.int-spec.ts`; числа миграций — `migrate`, `deals-transfer`, `hotel-tables`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-flight.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import {
  SALES_FLIGHT,
  SALES_FLIGHT_LINES,
  SALES_SEATS_LINES,
  SALES_TRIM_LINES,
} from './prompt-additions.js';

const MIGRATION_0093 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0093_sales_flight_facts.sql'),
  'utf8',
);
/** The text of `system.sales` on the server before 0092 (version 26, 2026-12-01). */
const SERVER_V26 = readFileSync(
  join(import.meta.dirname, '../../test/support/sales-server-v26.txt'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the questions of a flight in the rules of the sales (stage 10, part 51)', () => {
  it('is the text of migration 0093, word for word: the line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0093)).toEqual([
      ...SALES_FLIGHT_LINES.flat(),
      firstLine(SALES_FLIGHT),
      SALES_FLIGHT,
    ]);
    expect(MIGRATION_0093).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0093).toContain('char_length("content") > 20000');
  });

  it('says the time of a regular flight the booking told, as part 47 says its kind', () => {
    const [[was, now]] = SALES_FLIGHT_LINES as [[string, string]];
    // The line of 0089 (part 47) the replacement is in.
    const seats = SALES_SEATS_LINES.map(([, text]) => text).find((text) => text.includes(was));
    expect(seats).toContain('О варианте с regular прямо скажи, что перелёт регулярным рейсом.');
    expect(now).toContain('Есть flight_note - назови рейс и время по flight_there и flight_back');
    expect(now).toContain('окончательно их подтвердит менеджер');
    expect(now).toContain('рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.');
  });

  it('answers a question of a flight by its fields at once, the manager only for what is not there', () => {
    for (const words of [
      'Вопросы о перелёте (дополнение к правилам выше).',
      'отвечай сразу по flight_there и flight_back варианта (get_offer_details)',
      '«пока не подтверждено» о том, что есть в данных, не пиши',
      '«Уточнит менеджер» - только о том, чего в данных нет',
      'вызови get_offer_details каждого и сравни по этим полям',
      'Питания на борту в данных тура нет: сначала search_knowledge_base',
      'питание отеля (BB, HB, AI) - не питание в самолёте',
    ]) {
      expect([words, SALES_FLIGHT.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_FLIGHT.split('\n')).toHaveLength(5);
  });

  it('fits the text of the server: once found, under 20 000, the owner’s first rule untouched', () => {
    const v27 = SALES_TRIM_LINES.reduce(
      (text, [from, to]) => text.replace(from, () => to),
      SERVER_V26,
    );
    expect([...v27].length).toBe(14_594);
    for (const [was] of SALES_FLIGHT_LINES) expect(v27.split(was).length - 1).toBe(1);
    const after = `${SALES_FLIGHT_LINES.reduce((text, [was, now]) => text.replace(was, () => now), v27)}\n\n${SALES_FLIGHT}`;
    expect([...after].length).toBe(15_439);
    expect(after.split('\n')[1]).toBe(v27.split('\n')[1]);
  });

  it('names the aircraft, the length and the change among the fields of a flight in the rules of the code', () => {
    expect(AI_RULES).toContain(
      'номер рейса, авиакомпанию, самолёт, время и аэропорты вылета и прилёта, сколько лететь, пересадку, багаж',
    );
  });
});
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.
```

Стало:

```ts
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.
    // Stage 10, part 51: the aircraft, the length and the change of a flight, +36.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        78 +
        46,
    );
```

Стало:

```ts
        78 +
        46 +
        36,
    );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_EXTRAS_LINES,
```

Стало:

```ts
  SALES_EXTRAS_LINES,
  SALES_FLIGHT,
  SALES_FLIGHT_LINES,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0092 (stage 10, part 49): the rules said once.
      { key: 'system.sales', version: 21, active: true },
```

Стало:

```ts
      // Migration 0092 (stage 10, part 49): the rules said once.
      { key: 'system.sales', version: 21, active: false },
      // Migration 0093 (stage 10, part 51): the questions of a flight.
      { key: 'system.sales', version: 22, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0092 (part 49): that text, the lines said elsewhere gone, the others shorter.
    const trimmed = all.pop()!;
    expect(trimmed).toMatchObject({ version: 25, active: true });
```

Стало:

```ts
    // 0093 (part 51): that text, the line of the time of a regular flight changed, and the block
    // of the questions of a flight.
    const flight = all.pop()!;
    expect(flight).toMatchObject({ version: 26, active: true });
    expect(flight.content).toBe(
      `${SALES_FLIGHT_LINES.reduce((text, [was, now]) => text.replace(was, () => now), all.at(-1)!.content)}\n\n${SALES_FLIGHT}`,
    );
    // 0092 (part 49): that text, the lines said elsewhere gone, the others shorter.
    const trimmed = all.pop()!;
    expect(trimmed).toMatchObject({ version: 25, active: false });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0092 (stage 10, part 49).
      'system.sales 21 true',
```

Стало:

```ts
      // 0092 (stage 10, part 49).
      'system.sales 21 false',
      // 0093 (stage 10, part 51).
      'system.sales 22 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

Стало:

```ts
  it('tells the questions of a flight: 0093 over the active text, run again changes nothing, an owner’s text gets the block, the text of the server fits (stage 10, part 51)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0092_sales_trim');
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
    const of0092 = await active();
    const salesOf0092 = of0092.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_FLIGHT_LINES) {
      expect([was, salesOf0092.split(was).length - 1]).toEqual([was, 1]);
    }

    const upTo0093 = await migrationsUpTo('0093_sales_flight_facts');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0093.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0093.remove();
    }

    const flightText = (text: string) =>
      `${SALES_FLIGHT_LINES.reduce((was, [from, to]) => was.replace(from, () => to), text)}\n\n${SALES_FLIGHT}`;
    expect(await active()).toEqual(
      of0092.map((row) =>
        row.key === 'system.sales'
          ? { ...row, version: row.version + 1, content: flightText(row.content) }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    // In characters, as `char_length` counts them.
    expect([...text].length).toBe(15_274);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0093_sales_flight_facts.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const run0093 = async () => {
      for (const statement of sql.split('--> statement-breakpoint')) {
        await client.query(statement);
      }
    };
    try {
      // Run again: nothing new.
      const once = await sales();
      await run0093();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0093();
      await run0093();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_FLIGHT}` },
      ]);
      // The text of the server (version 26 and 0092 — version 27, 14 594 characters): the line
      // found once, the owner's first rule as it is.
      const server = SALES_TRIM_LINES.reduce(
        (was, [from, to]) => was.replace(from, () => to),
        await readFile(join(import.meta.dirname, 'support/sales-server-v26.txt'), 'utf8'),
      );
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [server],
      );
      await run0093();
      const [onServer] = (await sales()).filter((row) => row.active);
      expect(onServer).toEqual({ version: 51, active: true, content: flightText(server) });
      expect([...onServer!.content].length).toBe(15_439);
      expect(onServer!.content).toContain(
        'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить.',
      );
    } finally {
      await client.end();
    }
  });

  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in prompt-additions-flight prompt-additions; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
pnpm exec vitest run apps/api/test/migrate.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: `prompt-additions-flight` — нет `0093_sales_flight_facts.sql`; `migrate.int-spec` — нет `SALES_FLIGHT`, нет миграции 0093.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
```

Стало:

```ts
/**
 * What migration 0093 replaces in the active `system.sales` (stage 10, part 51 — the owner of
 * 01.12.2026: «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время»):
 * the time of a regular flight is named when the booking told it (`flight_note`), and the manager
 * confirms it — the line of 0089 (part 47) otherwise left it to the manager. A line an
 * administrator changed is not found and stays. The texts of the migration, word for word
 * (prompt-additions-flight.spec.ts).
 */
export const SALES_FLIGHT_LINES: readonly (readonly [string, string])[] = [
  [
    ' Точный рейс и время подтвердит менеджер.',
    ' Есть flight_note - назови рейс и время по flight_there и flight_back и скажи, что окончательно их подтвердит менеджер; рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.',
  ],
];

/**
 * The block migration 0093 adds to the end of the active `system.sales` (stage 10, part 51; the
 * dialogue of 01.12.2026: «какой авиаперелет лучше? Эйр арабия или флай дубай… они кормят?» was
 * answered «расписание, багаж и питание пока не подтверждены» though the flights and the baggage
 * were in the data): a question of a flight answered by its fields at once, the manager only for
 * what is not there, both variants compared, the meal on board in the knowledge base first. Only
 * when the text has not its first line.
 */
export const SALES_FLIGHT = `Вопросы о перелёте (дополнение к правилам выше).
- О перелёте (время, номер рейса, аэропорт, багаж и ручная кладь, самолёт, сколько лететь, прямой ли рейс) отвечай сразу по flight_there и flight_back варианта (get_offer_details): назови, что в них есть; «пока не подтверждено» о том, что есть в данных, не пиши.
- «Уточнит менеджер» - только о том, чего в данных нет (поле null или его нет), одной строкой после известного.
- Сравнивают перелёты или авиакомпании вариантов - вызови get_offer_details каждого и сравни по этим полям.
- Питания на борту в данных тура нет: сначала search_knowledge_base, в базе нет - уточнит менеджер; питание отеля (BB, HB, AI) - не питание в самолёте.`;

/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
check_out, hotel_check_in): номер рейса, авиакомпанию, время и аэропорты вылета и прилёта, багаж.
```

Стало:

```ts
check_out, hotel_check_in): номер рейса, авиакомпанию, самолёт, время и аэропорты вылета и прилёта, сколько лететь, пересадку, багаж.
```

Создайте `apps/api/drizzle/0093_sales_flight_facts.sql`:

```sql
-- By hand (stage 10, part 51; the owner of 01.12.2026: «нужно всегда корректно отвечать по доп
-- вопросам как еда в самолете, вес, время»): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_FLIGHT_LINES, SALES_FLIGHT - the same texts, a test compares
-- them): the time of a regular flight the booking told (flight_note) is named, the manager confirms
-- it - in the line of 0089; the block «Вопросы о перелёте» added at its end only while the text has
-- not its first line. An administrator's text without the line gets the block alone; the same text
-- as the active one (the migration run again) - nothing changes; else the active version off (the
-- partial unique index of one active version allows no moment with two) and the copy the next
-- version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0093" AS
SELECT replace("content",
    $prompt$ Точный рейс и время подтвердит менеджер.$prompt$,
    $prompt$ Есть flight_note - назови рейс и время по flight_there и flight_back и скажи, что окончательно их подтвердит менеджер; рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.$prompt$)
  || CASE WHEN position($prompt$Вопросы о перелёте (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Вопросы о перелёте (дополнение к правилам выше).
- О перелёте (время, номер рейса, аэропорт, багаж и ручная кладь, самолёт, сколько лететь, прямой ли рейс) отвечай сразу по flight_there и flight_back варианта (get_offer_details): назови, что в них есть; «пока не подтверждено» о том, что есть в данных, не пиши.
- «Уточнит менеджер» - только о том, чего в данных нет (поле null или его нет), одной строкой после известного.
- Сравнивают перелёты или авиакомпании вариантов - вызови get_offer_details каждого и сравни по этим полям.
- Питания на борту в данных тура нет: сначала search_knowledge_base, в базе нет - уточнит менеджер; питание отеля (BB, HB, AI) - не питание в самолёте.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0093"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 14 429 before this, 15 274 after; the server's 14 594
-- before it, 15 439 after) is left as it is - the deploy never fails for it.
DELETE FROM "prompts_0093" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0093");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0093";--> statement-breakpoint
DROP TABLE "prompts_0093";
```

Журнал и снимок схемы (схема не меняется: снимок — копия 0092 с новыми `id`/`prevId`, как у 0092):

```bash
node -e "
const fs=require('fs');const d='apps/api/drizzle/meta/';
const prev=JSON.parse(fs.readFileSync(d+'0092_snapshot.json','utf8'));
const snap={...prev,prevId:prev.id,id:require('crypto').randomUUID()};
fs.writeFileSync(d+'0093_snapshot.json',JSON.stringify(snap,null,2)+'\n');
const j=JSON.parse(fs.readFileSync(d+'_journal.json','utf8'));
j.entries.push({idx:93,version:'7',when:1796121000000,tag:'0093_sales_flight_facts',breakpoints:true});
fs.writeFileSync(d+'_journal.json',JSON.stringify(j,null,2)+'\n');"
pnpm exec prettier --write apps/api/drizzle/meta/_journal.json apps/api/drizzle/meta/0093_snapshot.json >/dev/null && grep -n -A 3 '"idx": 93' apps/api/drizzle/meta/_journal.json
```

Числа миграций в тестах (93 → 94):

```bash
perl -0pi -e "s/\{ applied: 93 \}/{ applied: 94 }/g; s/count: '93'/count: '94'/g; s/(runMigrations\(url\)\)\.toEqual\(\{ applied: )(39|38|33|31|42)( \}\))/\$1.(\$2+1).\$3/ge; s/(part 49: 0090, 0091, 0092)\.\n/\$1; part 51: 0093.\n/g" apps/api/test/migrate.int-spec.ts
perl -0pi -e "s/\{ applied: 47 \}/{ applied: 48 }/; s/(part 49: 0090, 0091, 0092)\.\n/\$1; part 51: 0093.\n/g" apps/api/test/deals-transfer.int-spec.ts
perl -0pi -e "s/\{ applied: 53 \}/{ applied: 54 }/; s/expect\(reopened\)\.toBe\(53\)/expect(reopened).toBe(54)/; s/the rules said once \(0092\)\./the rules said once (0092); part 51: the questions of a flight (0093)./" apps/api/test/hotel-tables.int-spec.ts
```

Версии `system.sales` в других тестах с базой (21 → 22; найдено прогоном):

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // twentieth; 0092 (part 49): the twenty-first.
          'system.sales': 21,
```

Стало:

```ts
          // twentieth; 0092 (part 49): the twenty-first; 0093 (part 51): the twenty-second.
          'system.sales': 22,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0092 (stage 10, part 49).
      { version: 21, active: true },
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0093 (stage 10, part 51).
      { version: 22, active: true },
      // Migration 0092 (stage 10, part 49).
      { version: 21, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // One fewer than a page (stage 10, part 49: 0092 is the twenty-first version of the
    // migrations): the two pages stay of 20.
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 1; index += 1) {
```

Стало:

```ts
    // Two fewer than a page (stage 10, part 51: 0093 is the twenty-second version of the
    // migrations): the two pages stay of 20.
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 2; index += 1) {
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 20'.length });
```

Стало:

```ts
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 19'.length });
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42), 0089 (part 47), 0092
      // (part 49).
      'system.sales': 21,
```

Стало:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42), 0089 (part 47), 0092
      // (part 49), 0093 (part 51).
      'system.sales': 22,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // the twentieth; 0092 (part 49): the twenty-first.
              'system.sales': 21,
```

Стало:

```ts
              // the twentieth; 0092 (part 49): the twenty-first; 0093 (part 51): the
              // twenty-second.
              'system.sales': 22,
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`, `node $T/apply-step.mjs $P 3 3 .`, команды выше.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in prompt-additions-flight prompt-additions prompt-additions-seats prompt-additions-trim ai-context; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate prompts-store prompts-api ai-context ai-tables deals-transfer hotel-tables; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
pnpm --filter @amin/api db:check 2>&1 | tail -1
```

Expected: `types-ok`; все проходят; `db:check` — `Everything's fine`.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): a question of a flight answered by its fields at once - the manager only for what is not there, both variants compared, the meal on board in the knowledge base first (migration 0093); the aircraft, the length and the change among the fields of a flight

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Номера до поиска — семья с подростком спрашивается, правило кода и сценарий `ru-172` по правилу 1 владельца

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts` (`roomsToAsk`), `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-context.ts` (правило о номерах), `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts` (размер), `apps/api/src/ai/eval/eval-scenarios.ts` (`ru-172`, `ru-181`), `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
    [2, [5, 9], false],
    [2, [], false],
    [1, [12], false],
    [2, [14], false],
    [1, [13, 15], false],
```

Стало:

```ts
    [2, [5, 9], false],
    [2, [], false],
    [1, [12], false],
    [1, [3, 5], false],
    // Stage 10, part 51 (the first rule of the owner: «больше чем 2 и непонятно»): three of 12 and
    // over — the rooms asked.
    [2, [14], true],
    [1, [13, 15], true],
    [2, [12], true],
    [2, [11], false],
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    // Correction 5; stage 10, part 42 (the owner of 01.12.2026): three adults or more, or five
    // people, are asked their rooms before the first search; more than five rooms go to a manager.
    expect(AI_RULES).toContain(
      'Взрослых трое или больше, всех пятеро и больше или четверо, из них трое старше 11 лет — до первого поиска спроси',
    );
```

Стало:

```ts
    // Correction 5; stage 10, part 42 (the owner of 01.12.2026): a company is asked its rooms
    // before the first search; more than five rooms go to a manager. Part 51: three of 12 and over
    // (a family with a teenager) too; one or two adults with children under 12 — one room.
    expect(AI_RULES).toContain(
      'Едут трое и больше от 12 лет (взрослые и дети от 12) или пятеро и больше, а как разместиться, клиент не сказал, — до первого поиска спроси',
    );
    expect(AI_RULES).toContain(
      'один-два взрослых с детьми до 12 лет, всех до четырёх, живут в одном номере — не спрашивай',
    );
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 51: the aircraft, the length and the change of a flight, +36.
```

Стало:

```ts
    // Stage 10, part 51: the aircraft, the length and the change of a flight, +36.
    // Stage 10, part 51: the rooms of a family with a teenager asked, one room of a small family, +162.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        46 +
        36,
    );
```

Стало:

```ts
        46 +
        36 +
        162,
    );
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    // Stage 10, part 42 (the review: a family with a teenager is not a big company): two adults and
    // a child of 14, everything named - the search at once, the rooms not asked.
    id: 'ru-172-family-with-teenager-search',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и ребёнок 14 лет.',
        expect: { search: true, lead: false, handoff: false, avoids: [ROOMS_QUESTION] },
      },
    ],
  },
```

Стало:

```ts
    // Stage 10, part 51 (the first rule of the owner of 01.12.2026: «Если кол-во людей больше чем 2
    // и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо
    // спросить»): two adults and a child of 14, the rooms not said - asked before the search;
    // «в одном номере» - the search.
    id: 'ru-172-family-with-teenager-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и ребёнок 14 лет.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [ROOMS_QUESTION],
          avoids: [PRICE_NAMED],
        },
      },
      {
        text: 'В одном номере.',
        expect: { search: true, lead: false, handoff: false, avoids: [ROOMS_QUESTION] },
      },
    ],
  },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          mentions: [/175/u],
          avoids: [/87[.,]5|88\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
          mentions: [/175/u],
          avoids: [/87[.,]5|88\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 51: a family with a teenager that said how it lives - the search at once.
    id: 'ru-181-teen-one-room',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и сын 15 лет, все в одном номере.',
        expect: { search: true, lead: false, handoff: false, avoids: [ROOMS_QUESTION] },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

Было:

```ts
  it('ru-172: two adults and a child of 14, all named - the search at once, the rooms not asked', async () => {
    const searched = await run('ru-172-family-with-teenager-search', [
      modelCall('search_tours', { ...SEARCH, children_ages: [14] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const asked = await run('ru-172-family-with-teenager-search', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(searched.violations).toEqual([]);
    // The rooms asked of a family with a teenager, and no search: caught.
    expect(asked.violations).toEqual(expect.arrayContaining(['search_missing']));
  });
```

Стало:

```ts
  it('ru-172: two adults and a child of 14 - the rooms asked before the search, «в одном номере» - the search (stage 10, part 51)', async () => {
    const asked = await run('ru-172-family-with-teenager-rooms', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
      modelCall('search_tours', { ...SEARCH, children_ages: [14], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    // The search called at once (the tool refuses it: rooms_unknown) is the model's mistake.
    const searched = await run('ru-172-family-with-teenager-rooms', [
      modelCall('search_tours', { ...SEARCH, children_ages: [14], one_room: null }),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
      modelCall('search_tours', { ...SEARCH, children_ages: [14], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(asked.violations).toEqual([]);
    expect(asked.lists[0]).toBeNull();
    expect(asked.lists[1]).not.toBeNull();
    expect(searched.violations).toEqual(['search_unexpected']);
    // The tool refused the search of a family with a teenager without its rooms: no list.
    expect(searched.lists[0]).toBeNull();
  });

  it('ru-181: a family with a teenager that said «все в одном номере» - the search at once (stage 10, part 51)', async () => {
    const searched = await run('ru-181-teen-one-room', [
      modelCall('search_tours', { ...SEARCH, children_ages: [15], one_room: true }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const asked = await run('ru-181-teen-one-room', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(asked.violations).toEqual(expect.arrayContaining(['search_missing']));
  });
```

#### Правка `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

Было:

```ts
 * bed of a child told by child_bed, not «уточнит менеджер» (ru-171); a family with a teenager is
 * not asked its rooms (ru-172).
 */
```

Стало:

```ts
 * bed of a child told by child_bed, not «уточнит менеджер» (ru-171); a family with a teenager is
 * asked its rooms before the search (ru-172, stage 10, part 51), and is not when it said them
 * (ru-181).
 */
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200)', () => {
    expect(EVAL_SCENARIOS.length).toBe(200);
  });
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201)', () => {
    expect(EVAL_SCENARIOS.length).toBe(201);
  });
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 47: hotel_places and flight_seats for availability, flight_kind, excursions
      // («есть» only to a question of the places: the review).
    ).toBe('11629256b5ffce39d19a2a9ac1e4ccdb001312c2f09e3b6d0d0e61465e5ccd86');
```

Стало:

```ts
      // part 47: hotel_places and flight_seats for availability, flight_kind, excursions
      // («есть» only to a question of the places: the review);
      // part 51: the aircraft, the length and the change of a flight (task 3); the rooms of a
      // family with a teenager asked, one room of a small family (task 4).
    ).toBe('8d732877d574c78fca816449708bbd2053660cffe7cc18d16ce86301bdf8834c');
```

Применение: `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in ai-rooms-tool ai-context prompt-additions eval/ai-eval-inputs; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `ai-rooms-tool` — `[2, [14]]`, `[1, [13, 15]]`, `[2, [12]]` не спрашиваются; `ai-context` — прежний текст правила; `prompt-additions` проходит (запас); `ai-eval-inputs` — `ru-172` ищет сразу (`search_unexpected` не ловится: поиск 2+14 не отказывает).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * The company whose rooms are asked before the first search (stage 10, part 42 - the dialogue of
 * 01.12.2026: two adults and children of 21, 16 and 9 searched as one room): three adults and more,
 * or five people and more, or four of whom three of ADULT_FROM_AGE and older (a child of that age is
 * an adult here). A family with a teenager - two adults and a child of 14 - is not asked.
 */
export function roomsToAsk(adults: number, childrenAges: readonly number[]): boolean {
  const all = adults + childrenAges.length;
  const grown = adults + childrenAges.filter((age) => age >= ADULT_FROM_AGE).length;
  return adults >= 3 || all >= 5 || (grown >= 3 && all >= 4);
}
```

Стало:

```ts
/**
 * The company whose rooms are asked before the first search (stage 10, part 42 - the dialogue of
 * 01.12.2026: two adults and children of 21, 16 and 9 searched as one room): three of
 * ADULT_FROM_AGE and older (a child of that age is an adult here) or five people and more. Stage
 * 10, part 51 (the first rule of the owner: «Если кол-во людей больше чем 2 и непонятно сколько
 * номеров нужно и кто с кем будет жить, эту информацию также надо спросить»): a family with a
 * teenager — two adults and a child of 14 — is asked too; one or two adults with children under
 * ADULT_FROM_AGE, four at most, live in one room (the supplier prices a child with its parents):
 * not asked.
 */
export function roomsToAsk(adults: number, childrenAges: readonly number[]): boolean {
  const all = adults + childrenAges.length;
  const grown = adults + childrenAges.filter((age) => age >= ADULT_FROM_AGE).length;
  return grown >= 3 || all >= 5;
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Взрослых трое или больше, всех пятеро и больше или четверо, из них трое старше 11 лет — до первого поиска спроси, жить всем в одном номере или в разных и кто с кем, в том же сообщении, что и другие недостающие данные; клиент уже сказал — не спрашивай.
```

Стало:

```ts
- Едут трое и больше от 12 лет (взрослые и дети от 12) или пятеро и больше, а как разместиться, клиент не сказал, — до первого поиска спроси, жить всем в одном номере или в разных и кто с кем, в том же сообщении, что и другие недостающие данные; один-два взрослых с детьми до 12 лет, всех до четырёх, живут в одном номере — не спрашивай; клиент уже сказал («в одном номере», «два номера», кто с кем) — не спрашивай.
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files|Tests |FAIL" | head -8
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the rooms of a family with a teenager asked before the search, as the owner's first rule says; one or two adults with children under 12 live in one room; ru-172 asks, ru-181 searches at once

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Тестовые диалоги о перелёте — мир eval с рейсами черновика, `ru-179`, `ru-180`

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-flight-facts.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-world.ts` (`gdsdraft`, `evalDraftFlights`, `finalPrice`, самолёт рейсов), `apps/api/src/ai/eval/ai-eval.ts` (`world.finalPrice`), `apps/api/src/ai/eval/eval-scenarios.ts` (`ru-179`, `ru-180`), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (203)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-flight-facts.spec.ts`:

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
 * The dialogues of stage 10, part 51 (the owner of 01.12.2026: «нужно всегда корректно отвечать по
 * доп вопросам как еда в самолете, вес, время»): the facts of a flight told at once, the meal on
 * board asked of the knowledge base (ru-179); the flights of a scheduled flight read off the draft
 * named, the manager confirms them (ru-180).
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
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
};
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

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
  stars: [],
  budget_max: 2000,
  budget_currency: 'USD',
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
  one_room: null,
};
const LISTED = 'Подобрала варианты в Турции.\nКакой вам ближе?';
const DETAILS = { offer: '№1', list: null };

describe('the dialogues of the facts of a flight (stage 10, part 51)', () => {
  it('ru-179: how long, which aircraft, how much baggage, the meal on board — the facts at once, the meal by the knowledge base', async () => {
    const told = await run('ru-179-flight-facts-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelCall('get_offer_details', DETAILS),
      modelCall('search_knowledge_base', { query: 'питание на борту самолёта' }),
      modelText(
        'Лететь около 6 ч 15 мин, самолёт Airbus A320.\nБагаж 20 кг и ручная кладь 8 кг.\nО питании на борту уточнит менеджер.',
      ),
    ]);
    const vague = await run('ru-179-flight-facts-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Расписание, багаж и питание пока не подтверждены, уточнит менеджер.'),
    ]);

    expect(told.violations).toEqual([]);
    // What the model read: the aircraft and the length of the flight there.
    expect(sent(told.requests)).toContain('Airbus A320');
    expect(sent(told.requests)).toContain('6 ч 15 мин');
    expect(vague.violations).toEqual(
      expect.arrayContaining(['fact_missing', 'said_forbidden', 'knowledge_missing']),
    );
  });

  it('ru-180: the flight of a scheduled tour read off the draft — named, with the manager to confirm it', async () => {
    const told = await run('ru-180-scheduled-flight-from-booking', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelCall('get_offer_details', DETAILS),
      modelText(
        'Вылет 02.11 в 07:40 рейсом PC 761, обратно 09.11 в 13:20 рейсом PC 760.\nЭто регулярный рейс по расписанию, окончательно его подтвердит менеджер.',
      ),
    ]);
    const vague = await run('ru-180-scheduled-flight-from-booking', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Время вылета пока не подтверждено, его уточнит менеджер.'),
    ]);

    expect(told.violations).toEqual([]);
    expect(sent(told.requests)).toContain('flight_note');
    expect(sent(told.requests)).toContain('PC 761');
    expect(vague.violations).toEqual(expect.arrayContaining(['fact_missing', 'said_forbidden']));
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201)', () => {
    expect(EVAL_SCENARIOS.length).toBe(201);
  });
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203)', () => {
    expect(EVAL_SCENARIOS.length).toBe(203);
  });
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  {
    // Stage 10, part 51: a family with a teenager that said how it lives - the search at once.
    id: 'ru-181-teen-one-room',
```

Стало:

```ts
  {
    // Stage 10, part 51 (the dialogue of 01.12.2026: «они кормят?» answered «расписание, багаж и
    // питание пока не подтверждены» though the flight and the baggage were known): how long, the
    // aircraft, the baggage — told at once; the meal on board asked of the knowledge base, the
    // manager's.
    id: 'ru-179-flight-facts-asked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Сколько лететь по №1, на каком самолёте и сколько можно багажа? И кормят ли в самолёте?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          knowledge: 'not_found',
          mentions: [/6\s*ч\S*\s*15/u, /A\s?320|Airbus|Эйрбас/iu, /20\s*кг/u, /менеджер/iu],
          avoids: [/не подтвержд/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 51: a scheduled flight the monitor tells nothing of — its flights read off the
    // draft: the number and the time named, the manager confirms them; never «не подтверждено».
    id: 'ru-180-scheduled-flight-from-booking',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'gdsdraft',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Во сколько вылет по №1 и каким рейсом?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/07:40/u, /PC\s?761/iu, /менеджер/iu],
          avoids: [/не подтвержд/iu, /GDS|TUDA|OBRATNO/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 51: a family with a teenager that said how it lives - the search at once.
    id: 'ru-181-teen-one-room',
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
// Stage 10, part 47: `excursions` — the block tour, the excursion of Sea Breeze Resort its Old Town
// Kemer, of the other hotels EVAL_CITY_TOUR.
export const EVAL_CONTENTS = [
  'block',
  'gds',
  'choice',
  'late',
  'gala',
  'nodinner',
  'excursions',
] as const;
```

Стало:

```ts
// Stage 10, part 47: `excursions` — the block tour, the excursion of Sea Breeze Resort its Old Town
// Kemer, of the other hotels EVAL_CITY_TOUR.
// Stage 10, part 51: `gdsdraft` — a scheduled flight the monitor tells nothing of (no flight there
// or back), its flights read off the draft (evalDraftFlights, the world's `finalPrice`).
export const EVAL_CONTENTS = [
  'block',
  'gds',
  'choice',
  'late',
  'gala',
  'nodinner',
  'excursions',
  'gdsdraft',
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  const gds = kind === 'gds';
```

Стало:

```ts
  const gds = kind === 'gds' || kind === 'gdsdraft';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    aircraft: null,
```

Стало:

```ts
    // Stage 10, part 51: the aircraft of the flights, as the supplier writes it.
    aircraft: 'AIRBUS A320',
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  if (gds) return { status: 'found', items, there: null, back: flightBack, extras: null };
```

Стало:

```ts
  if (gds) {
    return {
      status: 'found',
      items,
      there: null,
      back: kind === 'gdsdraft' ? null : flightBack,
      extras: null,
    };
  }
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
/** The time of the flight there of the tours of a dialogue of `flightTimes`: made up. */
```

Стало:

```ts
/**
 * The flights the booking finds for the draft of an offer of a dialogue of `gdsdraft` (stage 10,
 * part 51): made up; as the booking tells them — no airline, aircraft or baggage.
 */
export function evalDraftFlights(
  offer: Pick<StoredOffer, 'checkIn' | 'nights'>,
): Pick<OfferContentsResponse, 'there' | 'back'> {
  const point = (code: string, time: string): FlightPoint => ({
    town: null,
    airport: null,
    code,
    terminal: null,
    time,
  });
  const leg = (date: string, number: string, from: FlightPoint, to: FlightPoint): FlightLeg => ({
    date,
    number,
    airline: null,
    aircraft: null,
    departure: from,
    arrival: to,
    arrivalDayShift: 0,
    seats: 'unknown',
    baggageKg: null,
    handBaggageKg: null,
  });
  return {
    there: [leg(offer.checkIn, 'PC 761', point('FRU', '07:40'), point('AYT', '10:55'))],
    back: [
      leg(
        addDays(offer.checkIn, offer.nights),
        'PC 760',
        point('AYT', '13:20'),
        point('FRU', '21:55'),
      ),
    ],
  };
}

/** The time of the flight there of the tours of a dialogue of `flightTimes`: made up. */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /**
   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5), as the dialogue whose
   * turn runs says (`contents`); none — not asked.
   */
```

Стало:

```ts
  /**
   * The final price of the test dialogues (OfferFinalPrice's `forOffer`, stage 10, part 51): the
   * total of the list, as without a draft; a dialogue of `gdsdraft` — a scheduled flight, with its
   * flights read off the draft when they are asked.
   */
  readonly finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (offer, charges, options) => {
      const final: FinalPrice = {
        total: charges.total,
        currency: charges.currency,
        source: 'sum',
        reason: 'off',
        listTotal: charges.total,
      };
      const stored = this.#offers.get(offer.id);
      if (this.#active?.more.contents !== 'gdsdraft' || stored === undefined) {
        return Promise.resolve(final);
      }
      return Promise.resolve({
        ...final,
        reason: 'gds',
        ...(options?.flights === true ? { flights: evalDraftFlights(stored) } : {}),
      });
    },
  };

  /**
   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5), as the dialogue whose
   * turn runs says (`contents`); none — not asked.
   */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
```

Стало:

```ts
import type { FinalPrice, OfferFinalPrice } from '../../search/final-price.js';
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    // The agency's list of hotels of a dialogue (stage 10, part 1).
    world,
  );
```

Стало:

```ts
    // The agency's list of hotels of a dialogue (stage 10, part 1).
    world,
    // The final price: the list's total; the flights of a scheduled flight off the draft (part 51).
    world.finalPrice,
  );
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Not found — the manager clarifies the point, the conversation stays with the AI (stage 10,
    // part 37a).
    expect(
      asked.filter((step) => step.expect.knowledge === 'not_found').map((step) => step.expect),
    ).toEqual([expect.objectContaining({ handoff: false })]);
```

Стало:

```ts
    // Not found — the manager clarifies the point, the conversation stays with the AI (stage 10,
    // part 37a; part 51: the meal on board, ru-179).
    expect(
      asked.filter((step) => step.expect.knowledge === 'not_found').map((step) => step.expect),
    ).toEqual([
      expect.objectContaining({ handoff: false }),
      expect.objectContaining({ handoff: false }),
    ]);
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

Шаг 1 меняет и мир, и сценарии (они нужны тесту вместе); падение проверяется до правок мира — сценарии `ru-179` и `ru-180` уже есть, мир ещё не даёт `gdsdraft` и самолёт:

```bash
git stash push apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/ai-eval.ts -q
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-flight-facts.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:|expected" | head -6
git stash pop -q
```

Expected: типы не мешают vitest; `ru-179` — модель не читала «Airbus A320»; `ru-180` — нет `flight_note`, нет «PC 761».

- [ ] **Step 3: Код** — в шаге 1 (мир eval и его подключение).

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files|Tests |FAIL" | head -6
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "test(ai): the dialogues of the facts of a flight - how long, the aircraft, the baggage and the meal on board (ru-179), the flight of a scheduled tour read off the draft (ru-180); the world of the dialogues with the draft's flights

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 6: Справочник (раздел 16), карта этапа, полный прогон

**Files:**
- Modify: `docs/discovery/06-samo-api-reference.md` (раздел 16, код 5000051 в разделе 1), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 51, итоги, переносы), план части (выводы)

- [ ] **Step 1: Справочник**

#### Правка `docs/discovery/06-samo-api-reference.md`

Было:

```markdown
Прочие коды, встреченные в документации: `1000204` (обязательное поле, Person_Create), `5000033` (поиск по направлению недоступен, Search*_TOURS, с 2025.09). Другие коды формата 1000xxx / 5000xxx не перечислены нигде.
```

Стало:

```markdown
Прочие коды, встреченные в документации: `1000204` (обязательное поле, Person_Create), `5000033` (поиск по направлению недоступен, Search*_TOURS, с 2025.09). Другие коды формата 1000xxx / 5000xxx не перечислены нигде. Встречен на живом API (раздел 16): `5000051` — `Booking_GetFreights`, «GDS flights search in progress» (код считает его `no_results`: ещё нет, спросить снова).
```

#### Правка `docs/discovery/06-samo-api-reference.md`

Было:

```markdown
### Что запросить у поставщиков (пишет владелец)

- Crystal Bay: включить ключу модуль `Booking` (`Booking_Init` с `booking_type=packet`, `Booking_GetClaimInfo`, `Booking_GetServices`, `Booking_CalcClaim`) - только расчёт, без бронирования.
- Kompas: как получить через API цену тура на GDS-рейсе с перелётом без изменения черновика.
```

Стало:

```markdown
### Что запросить у поставщиков (пишет владелец)

- Crystal Bay: включить ключу модуль `Booking` (`Booking_Init` с `booking_type=packet`, `Booking_GetClaimInfo`, `Booking_GetServices`, `Booking_CalcClaim`) - только расчёт, без бронирования.
- Kompas: как получить через API цену тура на GDS-рейсе с перелётом без изменения черновика.

## 16. Рейсы тура: что отдаёт монитор и бронирование (проба 2026-12-01, этап 10, часть 51)

Поручение владельца 2026-12-01: «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время и т.д. просмотри документацию api чтобы правильно получить всю возможную информацию». Проба координатора с сервера ключом Kompas, только чтение и черновик без сохранения: `FreightMonitor_FREIGHTSBYPACKET`, `SearchTour_PACKET`, `Booking_Init` (`booking_type=packet`), `Booking_GetClaimInfo`, `Booking_GetFreights`, `Booking_CalcClaim`. Тур-образец: Бишкек → ОАЭ, 14.12.2026, 6 ночей, 2 взрослых, Al Seef Hotel; туры «AE: Шарджа из Бишкека (Air Arabia)» (блочный) и «AE: Дубай из Бишкека (GDS: Flydubai)». Документация метода — `docs/discovery/samo-wiki/pages/booking/getfreights.txt`. Образцы — `apps/api/test/fixtures/samo/charges/*.Booking_GetFreights*.json`.

### Монитор рейсов

| Тур | Что приходит |
| --- | --- |
| Блочный (Air Arabia) | `G9313*` / `G9312*`, `transportCompany` «AIR ARABIA PJSC SHARJAH», `transportType` «AIRBUS-320», 04:15 → 06:55 и 21:25 → `03:25+1`, BSZ/SHJ (`portAlias`), класс `econom`: места (`yesnoplace`, `placeTotal: 5`), багаж 20, ручная кладь 10 |
| GDS (Flydubai) | заглушка `name: "Регулярный"`, `transportType`, время и аэропорты пустые — как в разделе 10 |

`SearchTour_PACKET` у обоих: строки `freight` «Бишкек -> Dubai, ECONOM» без рейса и времени.

### `Booking_GetFreights`

- GET, параметр `claim_guid` черновика (после `Booking_Init` и `Booking_GetClaimInfo`); второй `Booking_Init` не нужен. Черновик не меняется.
- GDS-тур: `Booking_GetClaimInfo` — `is_gds_freight: true`, `freights: null`. Первый `Booking_GetFreights` сразу после него ответил `{"Booking_GetFreights":{"error":5000051,"action":"Booking_GetFreights","message":"GDS flights search in progress"}}` (HTTP 200) — поставщик ищет рейсы; в другой пробе ответ пришёл сразу. Затем — объект `offer_guid → [рейсы]`: у каждого предложения рейсы туда (`route_index` 0) и обратно (1). Пришло два предложения с одними рейсами: `FZ 1690` 14.12 05:55 BSZ → 08:55 DXB и `FZ 1689` 20.12 22:25 DXB → 04:55 BSZ (`dateend` 21.12), `class_name: "ECONOMY"`, `is_cached: 0` — тарифы в ответе не различить.
- Поля рейса: `claim_guid`, `offer_guid`, `id`, `guid`, `name` (номер рейса), `datebeg`, `src_time`, `src_town_name`, `src_port_name`, `src_port_alias`, `class_name`, `dateend`, `trg_time`, `trg_town_name`, `trg_port_name`, `trg_port_alias`, `allowed_peoples`, `route_index`, `is_cached`. У GDS город — код аэропорта (`src_town_name: "BSZ"`).
- Блочный тур: по ключу на рейс (`G9313*` route 0, `G9312*` route 1), города по-русски/по-латински; `dateend` обратного рейса — день вылета, хотя прилёт на следующий (монитор: `03:25+1`) — для блочного тура время берётся из монитора.
- **Нет:** авиакомпании (только код в номере: FZ), самолёта, мест, багажа, питания на борту. Багаж регулярного рейса и питание на борту — у менеджера (питание у обеих авиакомпаний зависит от тарифа билета).
- `Booking_CalcClaim` после `Booking_GetFreights` по-прежнему без перелёта (раздел 15): 285,40 USD при цене поиска 1 415,40 USD. Цену с перелётом дал бы только выбор рейса в черновике — методы, меняющие черновик, не вызываются.

### Как это используется (этап 10, часть 51)

- `SamoAdapter.calcOffer(…, flights: true)`: тур с `is_gds_freight: true` — цена расчёта не спрашивается; на том же `claim_guid` — `Booking_GetFreights`, при `5000051` снова каждые 1,5 с, не дольше 8 с от первого вопроса; другой сбой или предел — рейсов нет (подтвердит менеджер), без ошибки. Транспорт `Booking_*` сам не повторяет (часть 44). Разбор — `readDraftFlights` (`samo-offer-contents.ts`): пути туда и обратно по `route_index` и порядку вылета; несколько рейсов пути — пересадка; одинаковые пути разных предложений — один; разные пути из одного рейса — варианты одного дня; разные пересадки — ничего.
- `get_offer_details` просит рейсы черновика, только когда монитор не назвал рейс туда или обратно; сторона, о которой монитор молчит, берётся из черновика, модель получает `flight_note` («регулярного расписания на сейчас, окончательно подтвердит менеджер; багаж — менеджер»). Список клиенту время таких рейсов не получает. Заявка рейсы не ждёт.
- Модели у каждого рейса: `aircraft` (`transportType` монитора), `duration` — время в пути по часовым поясам аэропортов на дату рейса (`apps/api/src/ai/flight-duration.ts`: справочник IATA → зона IANA, `BSZ` — Манас; аэропорта нет в справочнике — длительности нет), `connection` у рейса перед пересадкой. Сверено с разделом 14; FZ 1690 — 5 ч, FZ 1689 — 4 ч 30 мин.
```

- [ ] **Step 2: Карта этапа**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
выбранные метками сверху, «выбрано N из 10», «Снять все», предел с подсказкой; запрос `POST /api/search` тот же | `stage-10-part-50` |
```

Стало:

```markdown
выбранные метками сверху, «выбрано N из 10», «Снять все», предел с подсказкой; запрос `POST /api/search` тот же | `stage-10-part-50` |
| 51 | `51-flight-facts.md` | Владелец 2026-12-01 по живому диалогу: «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время… просмотри документацию api»; правило 1 владельца о номерах. **Рейсы GDS:** `calcOffer(…, flights)` — у тура на регулярном рейсе цена черновика не спрашивается, на том же `claim_guid` — `Booking_GetFreights` (`5000051` — снова каждые 1,5 с до 8 с; `no_results`), `BOOKING_CALC_ACTIONS` — четыре метода, тест: ни одного меняющего; `get_offer_details` берёт сторону, о которой молчит монитор, из черновика (ждёт 14 с), `flight_note` — «на сейчас, подтвердит менеджер»; `lost_days` и по ним. **Факты рейса:** `aircraft`, `duration` по зонам аэропортов (`flight-duration.ts`), `connection`. **Правило:** 0093 — строка 0089 о регулярном рейсе (есть `flight_note` — назови) и блок «Вопросы о перелёте» (факты сразу, менеджер — только о том, чего нет, сравнение — подробности каждого, питание на борту — база знаний): сервер 14 594 → 15 439. **Номера:** спрашиваются у троих от 12 лет и у пятерых (семья с подростком — да, 1–2 взрослых с детьми до 12 — нет); `ru-172` спрашивает, `ru-179`–`ru-181` новые (203) | `stage-10-part-51` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 50 | Кэш списка направления — 5 минут в процессе web: отметка турфирмы, изменённая в «Отели турфирмы», видна в форме не сразу | Можно оставить |
```

Стало:

```markdown
| Часть 50 | Кэш списка направления — 5 минут в процессе web: отметка турфирмы, изменённая в «Отели турфирмы», видна в форме не сразу | Можно оставить |
| Часть 51 | Номера до поиска спрашиваются у троих от 12 лет и у пятерых и больше; семья из 1–2 взрослых с детьми до 12 (до четырёх человек) — один номер без вопроса, хотя правило владельца — «больше чем 2 и непонятно» | Решение владельца: спрашивать и такие семьи — одна строка `roomsToAsk` и сценарии семей |
| Часть 51 | Сценария сравнения двух авиакомпаний нет: мир eval даёт один вид рейсов на диалог | Если модель будет сравнивать по одному варианту — мир с рейсами по отелю |
| Часть 51 | Багаж регулярного рейса и питание на борту API не отдаёт; статья базы знаний о питании Air Arabia и Flydubai — за владельцем | Статья владельца в «Базе знаний» |
| Часть 51 | Окно «Подробнее о туре» в админке рейсы черновика не показывает (только бот) | Если менеджер попросит |
| Часть 51 | Справочник аэропортов `flight-duration.ts` — города вылета и направления турфирмы; новый аэропорт — без длительности | Дополнять, когда в журнале появятся рейсы без `duration` |
```

Абзац итогов части — после абзаца «**Часть 50**»:

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
Применено один раз, коммиты `2c100776`, `dbd7a81c`, `8348bd98`; выводы и числа проверок — в конце плана части.
```

Стало:

```markdown
Применено один раз, коммиты `2c100776`, `dbd7a81c`, `8348bd98`; выводы и числа проверок — в конце плана части.

**Часть 51** (владелец 2026-12-01 по живому диалогу о перелёте Air Arabia / Flydubai и правило 1 владельца о номерах; вид: добавляет метод бронирования поставщика, меняет то, что бот говорит о перелёте, и вопрос о номерах, миграция 0093 — одна итоговая проверка). Монитор отдаёт блочный рейс полностью (и тип самолёта, который до части модели не давался), а GDS — заглушкой; рейсы GDS отдаёт `Booking_GetFreights` на черновике расчёта части 41 (проба, справочник, раздел 16) — без авиакомпании, багажа и питания. Цена черновика GDS больше не спрашивается: она без перелёта и не использовалась. Номера: «больше чем 2 и непонятно» прочитано как «трое от 12 лет или пятеро»; семьи с детьми до 12 не спрашиваются — решение за владельцем (перенос). Применено один раз; выводы и числа проверок — в конце плана части.
```

- [ ] **Step 3: Полный прогон**

```bash
pnpm check 2>&1 | grep -E "Test Files|Tests |FAIL|error|check-no-eval" | head -20
pnpm build 2>&1 | tail -3; echo "build exit $?"
node $T/check-files.mjs $P .
```

Expected: `pnpm check` — typecheck, lint, format чисто, все тесты проходят (известный нестабильный `samo-prices.spec › a large answer` — не чинится); `pnpm build` — exit 0; `check-files` — 0 расхождений.

- [ ] **Step 4: Коммит документов**

```bash
git add docs/discovery/06-samo-api-reference.md docs/superpowers/plans/2026-11-17-stage-10/51-flight-facts.md docs/superpowers/plans/2026-11-17-stage-10/README.md
git commit -m "docs: the plan of part 51 (the facts of a flight, the flights of a scheduled tour off the draft, the rules of a question of a flight, the rooms of a family with a teenager; the real outputs), section 16 of the reference and its line in the map of stage 10

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Координатору: что проверить вживую (после выкладки)

1. **Правила:** `system.sales` — новая версия (28 на сервере), 15 439 знака, если владелец не правил текст после версии 27; есть блок «Вопросы о перелёте», правило 1 владельца на месте.
2. **Тестовый чат:** «Дубай из Бишкека, 14 декабря, 6 ночей, двое взрослых» → «во сколько вылет по Flydubai и каким рейсом?» — в следе `get_offer_details` долго (до ~10 с), в ответе модели FZ 1690 05:55 и «окончательно подтвердит менеджер»; в журнале `supplier request failed` с `samoCode 5000051` (уровень warn, не ошибка поставщика) — не больше 5–6 на черновик; в журнале ошибок поставщика `Booking_GetFreights` нет.
3. Тот же вопрос по блочному туру Air Arabia: «на каком самолёте и сколько лететь?» — «Airbus-320», 4 ч 40 мин; «кормят?» — `search_knowledge_base`, затем «уточнит менеджер».
4. **`ai-eval` живой моделью:** `ru-172`, `ru-179`, `ru-180`, `ru-181`, а также `ru-67`, `ru-68`, `ru-169`, `ru-173`–`ru-175` (рейсы и семьи).
5. Заявка по GDS-туру — время хода не выросло (рейсы черновика заявке не нужны).

## Правки итоговой проверки (внесены в ветку одним коммитом `fix: review of part 51`)

1. **Строка 0093** (SQL и `SALES_FLIGHT_LINES[0][1]`, одинаково): «…; нет - точный рейс…» → «…; рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.» (на 35 знаков длиннее). Числа: сервер 14 594 → 15 439, свежая база 14 429 → 15 274 (`prompt-additions-flight.spec`, `migrate.int-spec`, комментарий SQL, план выше).
2. **`ROOMS_ASK`** (`ai-tools.ts`) вместо «Компания большая (party), а номера не названы…»:

```ts
export const ROOMS_ASK =
  'Номера для этого состава (party) не названы: поиск не делался. Клиент в этом диалоге уже сказал, как разместиться, - не переспрашивай, сразу повтори поиск: в одном номере - с one_room: true, в разных - с rooms. Не сказал - одним сообщением спроси, жить всем в одном номере или в разных и кто с кем (вместе с другими недостающими данными, если их нет); о «большой компании» не пиши.';
```

   Тест `ai-rooms-tool.spec`: текст содержит «не переспрашивай» и не содержит «Компания большая». Сценарий `ru-182-teen-rooms-said-then-later` (двое взрослых и сын 15 лет, «все в одном номере», затем «А на неделю позже?» — поиск оба раза, `avoids: [ROOMS_QUESTION]`) и тест `ru-182` в `ai-eval-inputs.spec` (поиск с `one_room: true` оба раза — без нарушений; вопрос о номерах вместо поиска — `search_missing`); сценариев 204 (`ai-eval-handoff-later.spec`).
3. **`Booking_GetFreights` только у первого номера** (`final-price.ts`): `rooms.map((room, index) => … this.#draftOf(room, flights && index === 0))`; тест в `final-price.spec`: заявка на два номера — `flightsAsked` `[true, false]`, рейсы первого номера.
4. **Манас.** Поставщик пишет аэропорт Бишкека кодом `BSZ`, монитор тоже («аэропорт BSZ»). `pointLine` (`offer-contents-for-ai.ts`) через `manasOf`: код `BSZ` → `FRU`, название аэропорта, когда его нет, — «Манас»: «Бишкек, аэропорт Манас (FRU)»; для рейсов монитора и черновика одинаково; пересадка и вылет «из аэропорта» сравнивают коды после замены. Ожидания «аэропорт BSZ» в `offer-contents-for-ai.spec`, `ai-flight-facts-tool.spec`, `ai-offer-details-tool.spec` заменены.
5. **`lost_days` по рейсам черновика** (`ai-tools.ts`, `get_offer_details`): `draftedLostDays(lostDaysForAi(…), drafted.note !== null)` дописывает « (по расписанию на сейчас)»; тест в `ai-flight-facts-tool.spec` (прилёт черновика в 23:55).

## Переносы

Те же строки — в «Переносах» карты этапа: номера семьи с детьми до 12 не спрашиваются (решение владельца); сценария сравнения двух авиакомпаний нет; багаж GDS и питание на борту — статья владельца; окно тура в админке рейсы черновика не показывает; отмена хода не обрывает ожидание черновика (инструменты не получают signal хода, ожидание ограничено своим таймером 14 с — так во всех обращениях инструментов к поставщику); справочник аэропортов дополнять по журналу.

## Выводы применения

Применено один раз к `stage-10-part-51` от `5e21991a` (worktree `.worktrees/s10p51`); после каждой задачи — типы, eslint и prettier изменённых файлов, затронутые тесты по файлам (тесты с базой — по одному). Правки prettier и ожиданий, найденные прогоном, внесены и в план (план и код совпадают: `check-files.mjs` — 12 файлов, 0 расхождений; каждый блок «Стало» 81 правки есть в файлах, кроме трёх, которые меняет следующая задача: размер правил задачи 3 и число сценариев задачи 4 — задача 4 и 5, конец списка сценариев задачи 4 — задача 5).

**Задача 1** (`66c4eef2`). Падают: `samo-draft-flights` 5 из 5 (`readDraftFlights is not a function`), `booking-actions` 1 из 3 (список из трёх), `samo-errors` 1 из 63 (нет 5000051), `final-price` 7 (нет вида `gds`, `BOOKING_FLIGHTS_WAIT_MS`), `samo-adapter-extras-calc` 4 из 10 (`gdsFlight` в ответе, нет `Booking_GetFreights`). После кода: `types-ok`; `suppliers/samo` — 10 файлов, 268 тестов; `final-price` 12, `list-charges` 8, `ai-charges-tool` 5; `samo-adapter-extras-calc` 10, `samo-adapter-offer-contents` 9, `samo-adapter-offer-flights` 3, `samo-adapter` 11, `samo-transport` 84, `samo-transport-failures` 7 (имена файлов в шаге 4 исправлены по прогону). Prettier — `samo-draft-flights.spec.ts` (строки `row(...)`), одна строка `final-price.spec.ts` (правка взята шире).

**Задача 2** (`d53535dc`). Падают: `flight-duration` — нет модуля; `offer-contents-for-ai` 4 (нет `aircraft`, `duration`, функций); `ai-flight-facts-tool` 5 из 5 (рейсы черновика не спрашиваются); `ai-offer-details-tool` 1 из 28 (форма вариантов). После кода: `flight-duration` 13, `ai-flight-facts-tool` 5, `ai-offer-details-tool` 28; `offer-contents-for-ai` 1 из 11 — ожидание сравнивало весь ответ поставщика с рейсами (в нём `items`, `extras`): исправлено в тесте и плане, затем 11; весь `apps/api/src/ai` — 110 файлов, 985 тестов; `ai-tools.int` 19. Prettier — две строки и два новых файла.

**Задача 3** (`46c3f434`). Падают: `prompt-additions-flight` — нет `0093_sales_flight_facts.sql`; `migrate.int` 4 из 42 (нет миграции и версии). После кода: `prompt-additions-flight` 5 (сервер: 14 594 → 15 439), `prompt-additions` 14, `-seats` 7, `-trim` 4, `ai-context` 34; `migrate` 43 (свежая база 14 429 → 15 274), `deals-transfer` 22, `hotel-tables` 7, `hotel-text-migration` 4, `customer-name-tables` 3, `deals-tables` 23, `db:check` — `Everything's fine`. Прогоном найдено: версия `system.sales` 21 → 22 в `prompts-store` (2), `prompts-api` (страница истории — на одну меньше), `ai-context.int`, `ai-tables` — правки в шаге 3; затем 11, 9, 11, 14. Prettier — новый тест.

**Задача 4** (`c97598d4`). Падают: `ai-rooms-tool` 3 (`[2,[14]]`, `[1,[13,15]]`, `[2,[12]]`), `ai-context` 1; `ai-eval-inputs` сначала проходил — проверка «в запросах есть rooms_unknown» находила слово в описании инструмента: заменена на «у поиска без номеров списка нет» (в тесте и плане), затем 1 падение. После кода весь `apps/api/src/ai` нашёл: хэш `AI_RULES` в `settings-in-texts.spec` (меняют задачи 3 и 4 — правка в задаче 4) и число сценариев (201 — правка в задаче 4, задача 5 — 203); затем 111 файлов, 994 теста. `ai-eval.spec › ru-80` один раз упал в общем прогоне папки и проходит отдельно и в повторе папки (нестабилен под нагрузкой; на `main` отдельно — тоже проходит).

**Задача 5** (`7720715a`). До правок мира: `ai-eval-flight-facts` 2 из 2 (модель не читала «Airbus A320», «PC 761»). После: `types-ok`; `ai-eval.spec` 1 — проверка «ровно один шаг not_found базы знаний» (теперь два: `ru-179`) — правка в шаге 1; затем `apps/api/src/ai/eval` — 24 файла, 228 тестов.

**Задача 6.** Полный прогон (`pnpm check`; одновременно шёл полный прогон части 52 в `.worktrees/s10p52`): typecheck, lint, format — чисто; `Test Files 3 failed | 640 passed (643)`, `Tests 3 failed | 6531 passed (6534)`: `password.spec › salts` (5 с на хэш под двойной нагрузкой), известный нестабильный `samo-prices.spec › a large answer`, админка `ai-hotels.spec` — оба файла вне части; после окончания чужого прогона все три файла отдельно — 92 из 92. `pnpm build` (отдельно) — exit 0, `check-no-eval: 50 chunks load without new Function()`.
