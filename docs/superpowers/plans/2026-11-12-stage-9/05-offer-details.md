# Этап 9, часть 5. Детали предложения: состав пакета, рейсы туда и обратно, платные доп. услуги — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `f90e569`. Рабочая ветка `stage-9-part-5`, рабочая копия `.worktrees/s9e`. **Миграции нет**: состав, рейсы и услуги не хранятся в базе, а спрашиваются у поставщика по `id` предложения и держатся в памяти процесса 10 минут.

**Goal (решение владельца 2026-11-17):** «нужно получать из api максимально большое нужное кол-во инфо чтобы правильно проконсультировать и вывести на продажу». AI и менеджер видят настоящий состав пакета, рейсы туда и обратно (номер, авиакомпания, время и аэропорты, терминал, багаж, места) и платные доп. услуги с ценами в валюте тура. Комиссии и бронирование — не нужны.

**Источник:** `docs/discovery/06-samo-api-reference.md`, разделы 9 и 10 (живая проверка 2026-11-17); документация SAMO — `docs/discovery/samo-wiki/summary/freightmonitor.md`. Живые образцы ответов Kompas и Crystal Bay — задача 1 (`apps/api/test/fixtures/samo/details/`): единственный источник правды о форме ответов, ни одного поля сверх них.

**Architecture.**

- Адаптер (`apps/api/src/suppliers/samo/`): необязательная возможность `offerContents` и метод `getOfferContents({externalId, currencyId})` — три читающих вызова `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET`, `SearchTour_ADDITIONAL_SERVICES` по `CATCLAIM` одновременно (`Promise.all`), каждый через тот же `SamoTransport` (очередь и лимит одновременных запросов поставщика, таймаут, размер ответа, вычищение токена из ошибок, журнал ошибок поставщика). Разбор (`samo-offer-contents.ts`) терпимый: другая форма, `[]`, `""`, объект ошибки — «не сказано» (`null`), строка, которую не прочитать, пропускается. Отказ одного вызова не трогает остальные; `failed` — сколько запросов отказало.
- Строка цены: адаптер сохраняет в `offers.raw` ещё `hotelCheckIn`/`hotelCheckOut` (только если не совпадают с датами перелёта) и `currencyId` (`currencyKey` цены): доп. услуги спрашиваются в валюте цены тура.
- Сервис `OfferContents` (`apps/api/src/search/offer-contents.ts`, в `SearchCoreModule`): по предложению — адаптер его поставщика, валюта (`raw.currencyId`, иначе валюта поиска из `request`), ответ в форме контракта, доп. услуги в валюте цены тура (`offer.currency`; с ценой в сомах по курсу предложения, `fxRate`) или в долларах (как пришли, без цены в сомах; решение владельца 2026-11-17: «в долларах тоже можно»), других валют нет; ответ, где упали все три запроса, не кэшируется (`unavailable`), где упала часть — кэш на 1 минуту; один запрос на одновременных вызывающих, ответ — 10 минут в памяти (до 500 предложений), ожидание — 8 с для AI, 12 с для карточки, потом `unavailable` (запрос идёт дальше и кладёт ответ для следующего).
- AI: `get_offer_details` получает `package_items` (настоящий состав словами), `includes` из него, `flight_there`/`flight_back`, `departure_times` (время рейса, иначе `listTime`), `hotel_check_in`/`hotel_check_out`, `paid_extras`. Нет данных — как было: состав по правилу владельца 2026-10-27 с учётом `packetType`, время и рейс подтверждает менеджер, о доп. услугах говорит менеджер. Заглушки GDS («Регулярный», `GDS TUDA`/`GDS OBRATNO`) в ответ модели не попадают никогда. Правила — две строки `AI_RULES` (код) и описание инструмента; промпты владельца на сервере не меняются.
- Админка: окно «Подробнее о туре» — блок «Состав пакета, рейсы и доп. услуги» (`GET /api/offers/:id/contents`, любой менеджер); пока грузится или без данных — прежний «Состав тура».
- `supplier-probe --contents <1-5>`: три метода для первых N предложений поиска, только чтение, в отчёте только числа.

**Tech Stack:** TypeScript 6, NestJS, Drizzle, zod 4, Vitest 5, React + Mantine. Новых зависимостей и переменных окружения нет.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build` — без ошибок, `check-files.mjs` по плану — 0 проблем.

## Итог применения (автор, 2026-11-17)

**Откуда код.** Текст плана написан сразу с полным кодом; код отдельно не собирался. План применён один раз к `stage-9-part-5` (`apply-step.mjs` и скрипты шагов), коммит на задачу; выводы и числа ниже — из этого прогона. Проверка воспроизводимости: все шаги плана, применённые к чистой копии `main` `f90e569` (`git archive`), дают файлы ветки байт в байт (кроме самого плана).

**Тесты.** `vitest list`: до — 3 739 строк, после — 3 788 (+49). Полный `pnpm check` (второй прогон): типы, линтер, формат чисты; 4 795 тестов, 4 793 прошли, 2 упали и разобраны (задача 9, шаг 2); `pnpm build` — код 0.

**Отступления при применении** (внесены в текст плана):

1. Prettier перенёс длинные строки новых файлов и `evalContents`, двух строк блока админки — текст плана в его форме.
2. Задача 3: тесты списка возможностей адаптера — в двух файлах (`samo-adapter.int-spec.ts`, `samo-adapter-search.int-spec.ts`); второй нашёл только полный прогон, правка — отдельным коммитом `5851528`.
3. Задача 4: тест API задаёт предложению и курс, и цену в сомах (`offers_kgs_check`).
4. Задача 9: `eslint.config.js` — `docs/discovery/samo-wiki/` вне линтера (после проверки — вместо всей папки `docs/`): `main` `f90e569` принёс `docs/discovery/samo-wiki/update.mjs`, которого нет ни в одном tsconfig, и полный линтер на `main` падает.
5. `ai-eval` настоящей моделью отсюда не запускался (нет доступа к ключу в этой сессии) — задача 10, шаг 4, на сервере.
6. Полного прогона `pnpm check` с кодом 0 не было: последний — два разобранных падения (задача 9, шаг 2); CI сделает полный прогон перед выкладкой.

**Исправления по проверке (2026-11-17).** Внесены в код ветки и в текст плана: места рейса модели не даются (в админке — «места в блоке (монитор рейсов)»); звёздочка в номере рейса модели и клиенту не уходит; ответ, где упали все три запроса, не кэшируется, где упала часть — кэш 1 минуту (`failed`); маршрут с заглушкой не даёт рейсов; пакет с двумя отелями не даёт дат заселения и выезда; сценарий `ru-67` — смешанный GDS (туда заглушка, обратно рейс), шаблоны `ru-65`/`ru-66` устойчивы к цене в сомах; услуга за 0 не платная; ссылки пакета и услуг проверяются на токен; доп. услуги в долларах отдаются при туре в другой валюте (решение владельца «в долларах тоже можно»); тесты админки на сбой и `off`; `eslint.config.js` — только `docs/discovery/samo-wiki/`. Тесты после исправлений: `apps/api` — 205 в затронутых файлах unit, 69 интеграционных (5 файлов), админка — 35 (`offer-card`, `search-page`).

## Что из ответов API нужно продавцу (пункт 4 задания)

Строка цены — по 9 живым образцам (`*.price.json`); «как было» — поле уже читается и дальше не меняется.

| Поле | Сейчас | Нужно продавцу | Куда идёт |
| --- | --- | --- | --- |
| `checkIn`, `checkOut`, `nights`, `hnights` | да | да | как было (`check_out`, `hotel_nights`, `nights_difference`) |
| `hotelCheckIn`, `hotelCheckOut` | нет | да: заселение не в день вылета (GDS Алматы — Бангкок: вылет 20.12, заселение 21.12, `hnights` 6) | `offers.raw.hotelCheckIn/Out` (только когда отличаются) → `hotel_check_in/out`, карточка тура «Заселение» |
| `adult`, `child`, `infant`, `childNoBed` | состав берётся из запроса | — | как было |
| `tour`, `tourKey` | да (`airline`, блочный пакет) | да | как было |
| `programType` | карточка менеджера | нет: «Стандарт», «Промо-предложение» без условий | как было |
| `partnerIncoming` | карточка | нет | как было |
| `town`, `hotel`, `star`, `meal`, `room`, `htPlace` | да | да | как было |
| `hotelAvailability` | да: «мест мало» / «мест нет» | «под запрос» (`RRRR` у 6 из 7 образцов Kompas) — правило владельца 2026-10-28: флаги поставщика клиенту не называть | как было; вопрос владельцу в отчёте |
| `mealNote`, `roomNote`, `spoNote`, `note` | карточка, `get_hotel_info.offer_notes` | да, но в примечаниях бывают служебные слова поставщика (тест `get_offer_details`: «комиссия агента 10%») | как было: AI — через `get_hotel_info` |
| `price`, `currency`, `convertedPrice*` | да | да | как было |
| `currencyKey` | нет | да, косвенно: валюта доп. услуг (EUR у Турции, USD у остальных) | `offers.raw.currencyId` → `CURRENCY` запроса доп. услуг |
| `spoMaxCommission`, `spoFixCommission`, `spoAddCommission` | нет | — | не добавляется (решение владельца) |
| `spo`, `spoKey`, `spoValid`, `spoDateEnd`, `spoEarlyBooking` | карточка | нет | как было |
| `externalCancelDate`, `externalCancelPenalty*` | карточка | нет: условия отмены называет менеджер | как было |
| `stopSale`, `StopSaleDateBeg/End`, `stopSpog` | отбор (`isSellable`) | — | как было |
| `packetType` | да | да | как было (запасной состав) |
| `hotelUrl`, `tourUrl` | ссылки | да | как было |
| `attributes` | `hotel_features` | да | как было |
| `listTime` | да | да | запасное время вылета, когда рейса туда нет в `FREIGHTSBYPACKET` |
| `bron` | карточка | нет: бронирование вне части | как было |
| `momentConfirm` | `instant_confirmation` | да | как было (пусто во всех образцах) |
| `freights.*.in/out` | места на рейсах | да | как было; места эконома ещё и по рейсу |
| `freightExternal` | нет | нет: то же видно по рейсам (`Регулярный`) | не добавляется |
| `flightData` | `flight` | да | как было (пусто во всех образцах) |
| `color`, `stats`, `best`, `crossTour`, `grouped`, `external`, `tourStamp`, `programTypeIcon`, `transportCodeKey`, `Hotel*`, `hotelRegistry*` | нет | нет | — |

Новые ответы:

| Метод и поле | Нужно продавцу | Куда идёт |
| --- | --- | --- |
| `SearchTour_PACKET`: `type`, `name` | да: из чего состоит пакет (перелёт, трансфер групповой или индивидуальный, проживание, страховка с названием, включённые экскурсии, туркод) | `package_items` словами, `includes`; карточка — строки поставщика |
| `…PACKET`: `dateBeg`, `dateEnd` | да: даты проживания | `hotel_check_in/out`, когда отличаются; карточка |
| `…PACKET`: `url` (у экскурсий, отелей) | менеджеру | ссылка в карточке |
| `…PACKET`: `stopsale` | да | «стоп-продажа, уточнит менеджер» |
| `…PACKET`: `id`, `nameAlt` | нет (`nameAlt` — запасное имя) | — |
| `FREIGHTSBYPACKET`: `info.date`, `sourceTown`, `targetTown` | да | дата и города рейса (заглушки `GDS …` — нет) |
| `…`: `name`, `transportCompany` | да: номер рейса, авиакомпания | `flight`, `airline` |
| `…`: `departure`/`arrival` `port`, `portAlias`, `terminal`, `time` (`+1`) | да | `departs`, `arrives` («следующего дня») |
| `…`: `places[econom].status` | менеджеру | карточка: «места в блоке (монитор рейсов)»; модели — нет |
| `…`: `places[econom].baggage` (`baggage`, `baggageHand`) | да | `baggage` («багаж 23 кг, ручная кладь 5 кг»; 0 и пусто — не сказано) |
| `…`: `transportType` | менеджеру | самолёт в карточке |
| `…`: другие классы, `placeTotal`, `boardingKey`, `*Key`, `transportCompanyLogo` | нет | — |
| `ADDITIONAL_SERVICES`: группа `name`, услуга `name`, `title` | да | `paid_extras[].group`, `name`; карточка — `title` |
| `…`: `price`, `currency` (с `CURRENCY`) | да | `price`, `price_kgs` — как цена тура |
| `…`: `Required` | да: обязательная доплата | `required` |
| `…`: `dateBeg`, `dateEnd`, `url` | менеджеру | карточка |
| `…`: `Packet` | неизвестно (0 во всех образцах) | не читается |
| `…`: `townSrc*`, `townTrg*`, `hotel*`, `meal*`, `airline*` | уже в `title` | — |

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Хранение | В памяти процесса, 10 минут, до 500 предложений; миграции нет | Цены услуг и места меняются; повтор вопроса в диалоге не идёт к поставщику |
| Валюта доп. услуг | `CURRENCY` = `currencyKey` цены тура (`raw.currencyId`), у старых предложений — валюта поиска; отдаются услуги в валюте тура и в долларах, другой валюты (тенге) — нет | Цена услуги называется как цена тура — в валюте тура и «≈ сом» по курсу предложения; доллары — как пришли, без цены в сомах (курса доллара к туру в евро нет). Решение владельца 2026-11-17: «в долларах тоже можно» |
| «Пусто» | `[]`, `""`, объект ошибки, другая форма, сбой — `null` («не сказано»); у доп. услуг пустой список — тоже `null` | По живым образцам «нет услуг» и мусорный `CATCLAIM` отвечают одинаково (`""`) — отличить нельзя |
| Сбой методов | Пишется в журнал ошибок поставщика, как сбой любого вызова транспорта; клиенту — нет данных; ответ, где упали все три запроса, не кэшируется (`unavailable`), где упала часть — кэшируется на 1 минуту | Видно, если поставщик уберёт недокументированный метод |
| Рейс GDS | Строка `Регулярный` или без времени вылета — не рейс, маршрут, где она есть, не даёт рейсов вовсе; города `GDS …` — не город | Заглушки клиенту не показываются никогда |
| Багаж | Килограммы (23, 20, 10, 5 — обычные нормы); 0 — не сказано | Единицы в документации не указаны; «без багажа» по нулю не обещаем — проверить на сайте (задача 10) |
| Места на рейсе | Модели — не даются: монитор рейсов говорит о местах блока, у регулярного рейса продаваемой цены там «noplace» (Бангкок, KC932); места клиенту — только по строке цены (`availability`). Менеджеру — с подписью «монитор рейсов» | «Под запрос» клиенту не говорим (правило 2026-10-28); второй источник противоречил бы строке цены |
| Цена услуги | За весь состав (экскурсия в Каир: 352 USD на двоих, 440 USD с ребёнком; индивидуальный трансфер 40 USD в обоих) | Так в образцах |
| Тексты правил | Две строки `AI_RULES` и описание `get_offer_details`; промпты владельца не трогаются | Правила о данных инструментов — код; кэш промпта сбрасывается один раз |

## На что смотреть при проверке

1. Ни одной заглушки GDS в ответе модели (задача 5: тест `never gives the stand-ins of a scheduled flight`).
   Дополнено проверкой: ответ, где упали все три запроса, не кэшируется (задача 4); маршрут с заглушкой не даёт рейсов (задача 2).
2. Доп. услуги в валюте тура или в долларах: тур в EUR и услуги в USD — отдаются в USD без цены в сомах, в тенге — нет (задача 4).
3. Сбой одного из трёх методов не ломает остальные и не валит `get_offer_details` (задачи 3–5).
4. Одновременные запросы — в пределах лимита поставщика (задача 3, `maxInFlight`).

---
### Task 1: Живые образцы трёх методов

**Files:**
- Create: `apps/api/test/fixtures/samo/details/*` (46 файлов как пришли с серверов 2026-11-17)
- Modify: `apps/api/test/fixtures/samo/README.md`, `.prettierignore`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Run: `git log --oneline -1 | cut -c1-7`

Expected: `f90e569`. Настоящий вывод: `f90e569`.

- [ ] **Step 2: Скопировать образцы и описать их**

Образцы сняты координатором с серверов (только читающие запросы, токенов и личных данных в них нет); каталог scratchpad может исчезнуть, поэтому они копируются первыми и не меняются (Prettier их не трогает).

```bash
SRC=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/23bc6741-2ff3-46f9-a539-990521e76666/scratchpad/samo-fixtures
mkdir -p apps/api/test/fixtures/samo/details
cp "$SRC"/*.json apps/api/test/fixtures/samo/details/
ls apps/api/test/fixtures/samo/details | wc -l
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('.prettierignore', [
    ("apps/api/test/fixtures/kompas/hotel-page.html\n",
     "apps/api/test/fixtures/kompas/hotel-page.html\n"
     "# The answers of SAMO as the servers sent them (stage 9, part 5)\n"
     "apps/api/test/fixtures/samo/details/\n"),
])
edit('apps/api/test/fixtures/samo/README.md', [
    ("## Как XML-пример становится JSON\n",
     r'''## Состав пакета, доп. услуги и рейсы (`details/`, этап 9, часть 5)

Ответы сняты с серверов 2026-11-17 одноразовым скриптом в контейнере `amin-worker-1` (только читающие запросы; справочник, раздел 10) и лежат **как пришли** — байт в байт, с `\uXXXX` и `\/` (файлы в `.prettierignore`). Токена, адреса API и личных данных в них нет; `id` цены — внутренний ключ SAMO.

Девять туров, по пять файлов на тур `<поставщик>.<случай>.<что>.json`:

| Случай | Поставщик | Что в нём |
| --- | --- | --- |
| `block-almaty-phuket` | Kompas | блочный тур Sunday Airlines (Алматы — Пхукет): оба рейса с временем, терминал T2, багаж 23/5; в составе групповой трансфер, страховка, включённая экскурсия со ссылкой, туркод; 6 доп. услуг (VIP, индивидуальный трансфер, VIP-встреча) |
| `block-bishkek-sharm` | Kompas | блок Red Sea (Бишкек — Шарм-эль-Шейх): мест эконома нет (`noplace`), прилёт обратно `07:15+1`; доп. услуги — трансфер и экскурсии |
| `block-bishkek-sharm-child` | Kompas | то же с ребёнком (`2+1(2-5,99)`): цены экскурсий другие — цена услуги за весь состав |
| `gds-almaty-bangkok` | Kompas | GDS Air Astana: туда `Регулярный` без времени, обратно рейс KC932 с временем; заселение на день позже вылета (`hotelCheckIn`, `hnights` 6) |
| `gds-bishkek-antalya` | Kompas | GDS Pegasus: оба рейса `Регулярный`; цена в EUR; доп. услуг нет (`[]`) |
| `gds-bishkek-istanbul` | Kompas | «Стамбул (GDS)»: города рейсов — заглушки `GDS TUDA` / `GDS OBRATNO` |
| `regular-bishkek-sharjah` | Kompas | регулярный рейс Air Arabia со временем, прилёт `03:25+1`; доп. услуг нет (`""`); отель на стоп-продаже |
| `almaty-phuquoc`, `bishkek-phuquoc` | Crystal Bay | чартер SCAT и Aero Nomad: аэропорты полными названиями, тип самолёта; две страховки; доп. услуг нет (`""`) |

| Файл | Запрос |
| --- | --- |
| `*.price.json` | `{request, price}`: параметры поиска (`townFrom`, `state`, `currency`) и строка цены `SearchTour_PRICES` целиком — её `id` и есть `CATCLAIM` |
| `*.SearchTour_PACKET.json` | `CATCLAIM` |
| `*.SearchTour_ADDITIONAL_SERVICES.json` | `CATCLAIM` без `CURRENCY` (цены в тенге у Kompas) |
| `*.SearchTour_ADDITIONAL_SERVICES.usd.json` | `CATCLAIM`, `CURRENCY=2` (USD) |
| `*.FreightMonitor_FREIGHTSBYPACKET.json` | `CATCLAIM` |
| `errors.json` | ответы трёх методов на мусорный (`garbage`), обнулённый (`zeroed`) и пустой (`empty`) `CATCLAIM` у Kompas и пустой у Crystal Bay: `status`, время и текст ответа — `[]`, `""`, `{"direct":[],"back":[]}`, `{"error":50000,…}` |

## Как XML-пример становится JSON
'''),
])
print('edited')
PY
pnpm exec prettier --write apps/api/test/fixtures/samo/README.md
```

Expected: `46`, `edited`, Prettier выравнивает таблицы README. Настоящий вывод: `46`, `edited`, `apps/api/test/fixtures/samo/README.md 97ms`.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/test/fixtures/samo/details apps/api/test/fixtures/samo/README.md .prettierignore
git commit -q -m "test(samo): the live answers of the package, the paid extras and the flights of nine tours

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `333c9af`.

---
### Task 2: Разбор трёх ответов и новые поля строки цены

**Files:**
- Create: `apps/api/src/suppliers/samo/samo-offer-contents.ts`, `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`
- Modify: `packages/contracts/src/offer-details.ts`, `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`

- [ ] **Step 1: Написать падающий тест**

Тест читает живые образцы задачи 1: все 9 туров и `errors.json`.

Создайте `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  flightTimeOf,
  packageKindOf,
  readExtras,
  readFlights,
  readPackage,
} from './samo-offer-contents.js';
import { PriceSchema, type SamoPriceContext, toSupplierOffer } from './samo-prices.js';

/** The live answers of 2026-11-17 (`apps/api/test/fixtures/samo/details`, see its README). */
const DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>;
/** No text of an answer shows our credentials. */
const NOT_SECRET = (): boolean => false;
/** The value under the name of the method, as the transport gives it to the adapter. */
const answer = (tour: string, action: string, currency = ''): unknown =>
  read(`${tour}.${action}${currency}.json`)[action];
/** The price row of a tour, as `SearchTour_PRICES` gave it. */
const price = (tour: string): Record<string, unknown> =>
  read(`${tour}.price.json`)['price'] as Record<string, unknown>;

const TOURS = [
  'crystalbay.almaty-phuquoc',
  'crystalbay.bishkek-phuquoc',
  'kompas.block-almaty-phuket',
  'kompas.block-bishkek-sharm',
  'kompas.block-bishkek-sharm-child',
  'kompas.gds-almaty-bangkok',
  'kompas.gds-bishkek-antalya',
  'kompas.gds-bishkek-istanbul',
  'kompas.regular-bishkek-sharjah',
] as const;

describe('the package of a live price (SearchTour_PACKET, stage 9, part 5)', () => {
  it('reads every live sample: a flight there and back, the hotel, an insurance, a transfer', () => {
    for (const tour of TOURS) {
      const items = readPackage(answer(tour, 'SearchTour_PACKET'), NOT_SECRET);

      expect(items, tour).not.toBeNull();
      const kinds = items!.map((item) => item.kind);
      expect(
        kinds.filter((kind) => kind === 'flight'),
        tour,
      ).toHaveLength(2);
      expect(kinds, tour).toContain('hotel');
      expect(kinds, tour).toContain('insurance');
      expect(kinds, tour).toContain('transfer');
    }
  });

  it('tells the kind of each line, its days, its page and a stop of the supplier', () => {
    const block = readPackage(
      answer('kompas.block-almaty-phuket', 'SearchTour_PACKET'),
      NOT_SECRET,
    )!;

    expect(block.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
    expect(block[2]).toEqual({
      kind: 'hotel',
      name: 'BAAN SS KARON 3*, STANDARD ROOM/DBL, RO',
      dateFrom: '2026-12-21',
      dateTo: '2026-12-28',
      stopped: false,
    });
    expect(block[4]).toMatchObject({
      kind: 'excursion',
      url: 'https://kompastour.com/kz/rus/excurs/thailand/otkroj_phuket/',
    });
    expect(block[4]!.name).toMatch(/^Экскурсии: TH: Group Exc Discovery Tour Phuket/u);
    const crystal = readPackage(
      answer('crystalbay.almaty-phuquoc', 'SearchTour_PACKET'),
      NOT_SECRET,
    )!;
    expect(crystal.map((item) => [item.kind, item.stopped])).toEqual([
      ['flight', false],
      ['hotel', true],
      ['insurance', false],
      ['insurance', false],
      ['fee', false],
      ['transfer', false],
      ['flight', false],
    ]);
  });

  it('reads a line it can and leaves out the rest; an answer of another form is nothing said', () => {
    expect(
      readPackage(
        [
          { type: 'hotel', name: '' },
          'a line',
          { type: 'freight', name: ' Бишкек -> Анталия ', dateBeg: '2026', url: 'http://a.b/c' },
        ],
        NOT_SECRET,
      ),
    ).toEqual([{ kind: 'flight', name: 'Бишкек -> Анталия', stopped: false }]);
    for (const value of [[], '', null, { error: 50000 }, 7]) {
      expect(readPackage(value, NOT_SECRET)).toBeNull();
    }
  });

  it('keeps no page that shows our credentials, in the package or in the extras', () => {
    const reveals = (text: string): boolean => text.includes('SECRET');
    const links = ['https://a.b/c?oauth_token=abc', 'https://a.b/c?x=SECRET', 'https://a.b/ok'];
    const items = readPackage(
      links.map((url) => ({ type: 'hotel', name: 'Hotel', url })),
      reveals,
    );
    const extras = readExtras(
      [
        {
          name: 'Group',
          services: links.map((url) => ({ name: 'Ind', price: 5, currency: 'USD', url })),
        },
      ],
      reveals,
    );

    expect(items?.map((item) => item.url)).toEqual([undefined, undefined, 'https://a.b/ok']);
    expect(extras?.map((extra) => extra.url)).toEqual([undefined, undefined, 'https://a.b/ok']);
  });

  it('tells a service by its words', () => {
    expect(packageKindOf('service', 'Трансфер: TR: Group. a/p IST - hotel - a/p IST')).toBe(
      'transfer',
    );
    expect(packageKindOf('service', 'Экскурсии: TH: TK Group Exc City Tour Pattaya')).toBe(
      'excursion',
    );
    expect(packageKindOf('service', 'Гарантированный Взнос (Туркод): ТУРКОД')).toBe('fee');
    expect(packageKindOf('service', 'Tourcode: TOUR CODE KZ')).toBe('fee');
    expect(packageKindOf('service', 'Виза: Египет')).toBe('service');
    expect(packageKindOf('insure', 'Вьетнам, SAKBOL')).toBe('insurance');
    expect(packageKindOf('anything', 'Трансфер')).toBe('transfer');
  });
});

describe('the flights of a live price (FreightMonitor_FREIGHTSBYPACKET, stage 9, part 5)', () => {
  it('reads both flights of a block tour: number, airline, times, airports, terminal, baggage, seats', () => {
    const flights = readFlights(
      answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET'),
    );

    expect(flights).toEqual({
      there: [
        {
          date: '2026-12-21',
          number: 'VSV 5229',
          airline: 'Sunday Airlines',
          departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '02:00' },
          arrival: { town: 'Пхукет', code: 'HKT', time: '11:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: 5,
        },
      ],
      back: [
        {
          date: '2026-12-28',
          number: 'VSV 5230',
          airline: 'Sunday Airlines',
          departure: { town: 'Пхукет', code: 'HKT', time: '12:20' },
          arrival: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '18:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: 5,
        },
      ],
    });
  });

  it('keeps the name of the airport and the aircraft of Crystal Bay', () => {
    const flights = readFlights(
      answer('crystalbay.almaty-phuquoc', 'FreightMonitor_FREIGHTSBYPACKET'),
    );

    expect(flights.there?.[0]).toMatchObject({
      number: 'VSV 5318',
      airline: 'SCAT AIRLINES',
      aircraft: 'Boeing 737-900 Max 9',
      departure: {
        town: 'Алматы',
        airport: 'Almaty International Airport',
        code: 'ALA',
        time: '01:00',
      },
      arrival: { town: 'Фукуок', airport: 'Phu Quoc Airport', code: 'PQC', time: '10:10' },
    });
  });

  it('lands the next day, and says when the economy class has no seats', () => {
    const sharjah = readFlights(
      answer('kompas.regular-bishkek-sharjah', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(sharjah.back?.[0]).toMatchObject({
      number: 'G9312*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      arrival: { town: 'Бишкек', code: 'BSZ', time: '03:25' },
      arrivalDayShift: 1,
      baggageKg: 20,
      handBaggageKg: 10,
    });
    const sharm = readFlights(
      answer('kompas.block-bishkek-sharm', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(sharm.there?.[0]).toMatchObject({ number: 'RSX5512', seats: 'no' });
    expect(sharm.back?.[0]).toMatchObject({ arrival: { time: '07:15' }, arrivalDayShift: 1 });
  });

  it('never makes a flight of the stand-ins of a scheduled flight, nor a town of GDS TUDA', () => {
    for (const tour of ['kompas.gds-bishkek-antalya', 'kompas.gds-bishkek-istanbul']) {
      expect(readFlights(answer(tour, 'FreightMonitor_FREIGHTSBYPACKET')), tour).toEqual({
        there: null,
        back: null,
      });
    }
    const bangkok = readFlights(
      answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(bangkok.there).toBeNull();
    // The return is a real flight; a hand baggage of 0 is not said.
    expect(bangkok.back).toEqual([
      {
        date: '2026-12-27',
        number: 'KC932',
        airline: 'AIR ASTANA',
        departure: { town: 'Бангкок', code: 'BKK', time: '10:05' },
        arrival: { town: 'Алматы', code: 'ALA', time: '15:20' },
        arrivalDayShift: 0,
        seats: 'no',
        baggageKg: 20,
      },
    ]);
    const istanbul = {
      routes: [
        {
          info: { date: '20261222', sourceTown: 'GDS TUDA', targetTown: 'GDS OBRATNO' },
          freights: [
            {
              name: 'TK 345',
              departure: { port: 'FRU', time: '07:00' },
              arrival: { port: 'IST', time: '10:00' },
            },
          ],
        },
      ],
    };
    expect(JSON.stringify(readFlights(istanbul))).not.toContain('GDS');
  });

  it('tells no flight of a route one flight of which is a stand-in', () => {
    const bangkok = answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const route = bangkok.routes[0]!;
    const mixed = {
      routes: [{ ...route, freights: [...route.freights, ...phuket.routes[0]!.freights] }],
    };

    // The connection alone would be told as the departure (its time, its airport).
    expect(readFlights(mixed)).toEqual({ there: null, back: null });
  });

  it('tells no flight of more than two routes, nor of a route of several flights', () => {
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const [there, back] = phuket.routes as [{ freights: unknown[] }, { freights: unknown[] }];

    // A flight inside a combined tour: which one is the way back is a guess.
    expect(readFlights({ routes: [there, there, back] })).toEqual({ there: null, back: null });
    // A connection, or flights to choose from: one flight of the route is not the whole of it.
    const twoFlights = { ...there, freights: [...there.freights, ...there.freights] };
    expect(readFlights({ routes: [twoFlights, back] })).toMatchObject({ there: null });
    expect(readFlights({ routes: [twoFlights, back] }).back).not.toBeNull();
  });

  it('reads the form of the documentation, and an empty or failed answer is nothing said', () => {
    const flight = {
      date: '20261221',
      name: 'KC 109.',
      transportCompany: 'Air Astana',
      departure: { port: 'ALA', time: '7:05' },
      arrival: { port: 'IST', time: '' },
    };
    expect(readFlights({ direct: [flight], back: [] })).toEqual({
      there: [
        {
          date: '2026-12-21',
          number: 'KC 109',
          airline: 'Air Astana',
          departure: { code: 'ALA', time: '07:05' },
          arrival: { code: 'IST' },
          arrivalDayShift: 0,
          seats: 'unknown',
        },
      ],
      back: null,
    });
    const errors = read('errors.json') as Record<string, Record<string, { text: string }>>;
    for (const [request, answers] of Object.entries(errors)) {
      const value = (part: string, action: string) =>
        (JSON.parse(answers[part]!.text) as Record<string, unknown>)[action];
      expect(readPackage(value('packet', 'SearchTour_PACKET'), NOT_SECRET), request).toBeNull();
      expect(
        readExtras(value('extras', 'SearchTour_ADDITIONAL_SERVICES'), NOT_SECRET),
        request,
      ).toBeNull();
      expect(readFlights(value('freights', 'FreightMonitor_FREIGHTSBYPACKET')), request).toEqual({
        there: null,
        back: null,
      });
    }
  });

  it('reads the time of a flight and the days after the departure', () => {
    expect(flightTimeOf('02:00')).toEqual({ time: '02:00', dayShift: 0 });
    expect(flightTimeOf(' 3:25+1 ')).toEqual({ time: '03:25', dayShift: 1 });
    for (const value of ['', '25:00', '12:60', '1200', null, 12]) {
      expect(flightTimeOf(value)).toBeUndefined();
    }
  });
});

describe('the paid extras of a live price (SearchTour_ADDITIONAL_SERVICES, stage 9, part 5)', () => {
  it('reads the extras of every group, in the currency asked', () => {
    const usd = readExtras(
      answer('kompas.block-almaty-phuket', 'SearchTour_ADDITIONAL_SERVICES', '.usd'),
      NOT_SECRET,
    )!;

    expect(usd.map((extra) => [extra.group, extra.price, extra.currency])).toEqual([
      ['VIP-услуга', 421, 'USD'],
      ['VIP-услуга', 355, 'USD'],
      ['Трансфер', 52, 'USD'],
      ['Трансфер', 52, 'USD'],
      ['Другое', 126, 'USD'],
      ['Другое', 146, 'USD'],
    ]);
    expect(usd[0]).toEqual({
      group: 'VIP-услуга',
      name: 'KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ',
      title: 'KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ (Алматы—>Пхукет)',
      price: 421,
      currency: 'USD',
      required: false,
      dateFrom: '2026-12-21',
      dateTo: '2026-12-21',
      url: 'https://kompastour.com/kz/rus/important/kazakhstan/vip_uslugi_aeroport_almaty/',
    });
    // Without CURRENCY Kompas prices them in tenge.
    const own = readExtras(
      answer('kompas.block-almaty-phuket', 'SearchTour_ADDITIONAL_SERVICES'),
      NOT_SECRET,
    )!;
    expect(own[0]).toMatchObject({ price: 190_002, currency: 'KZT' });
  });

  it('prices an extra for the whole party', () => {
    const cairo = (tour: string) =>
      readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET)!.find(
        (extra) => extra.name.includes('Каир на один день (автобус)'),
      )?.price;

    expect(cairo('kompas.block-bishkek-sharm')).toBe(352);
    expect(cairo('kompas.block-bishkek-sharm-child')).toBe(440);
  });

  it('says nothing for no extras, and leaves out an extra without a price', () => {
    for (const tour of [
      'crystalbay.almaty-phuquoc',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.regular-bishkek-sharjah',
    ]) {
      expect(
        readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
        tour,
      ).toBeNull();
    }
    expect(
      readExtras(
        [
          {
            name: 'Трансфер',
            services: [
              { name: 'Ind', price: 'free', currency: 'USD' },
              { name: 'Free', price: '0', currency: 'USD' },
              { name: 'VIP', price: '40', currency: 'USD', Required: 1 },
            ],
          },
          { name: 'Пусто', services: '' },
        ],
        NOT_SECRET,
      ),
    ).toEqual([
      { group: 'Трансфер', name: 'VIP', title: 'VIP', price: 40, currency: 'USD', required: true },
    ]);
  });
});

describe('the days in the hotel and the currency of a live price (stage 9, part 5)', () => {
  const offerOf = (tour: string) => {
    const file = read(`${tour}.price.json`);
    const request = file['request'] as { townFrom: number; state: number; currency: number };
    const context: SamoPriceContext = {
      departureId: String(request.townFrom),
      countryId: String(request.state),
      adults: 2,
      childrenAges: [],
      currencyId: String(request.currency),
    };
    return toSupplierOffer(PriceSchema.parse(price(tour)), context);
  };

  it('keeps the day of the check-in when it is not the day of the flight, and the id of the currency', () => {
    expect(offerOf('kompas.gds-almaty-bangkok').details).toMatchObject({
      checkOut: '2026-12-27',
      hotelCheckIn: '2026-12-21',
      currencyId: '2',
    });
    expect(offerOf('kompas.gds-almaty-bangkok').details).not.toHaveProperty('hotelCheckOut');
    const block = offerOf('kompas.block-almaty-phuket').details;
    expect(block).toMatchObject({ departureTimes: ['02:00'], currencyId: '2' });
    expect(block).not.toHaveProperty('hotelCheckIn');
    // Turkey is priced in euros: its extras are asked in euros.
    expect(offerOf('kompas.gds-bishkek-antalya')).toMatchObject({
      currency: 'EUR',
      details: { currencyId: '3' },
    });
  });
});
```

Run: `pnpm vitest run apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

Expected: FAIL — нет модуля `./samo-offer-contents.js`. Настоящий вывод: `Error: Cannot find module './samo-offer-contents.js'`, `Test Files  1 failed (1)`.

- [ ] **Step 2: Типы контракта и поставщика**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/offer-details.ts', [
    ("import { OfferSummarySchema } from './search.js';\n",
     "import { OFFER_AVAILABILITY, OfferSummarySchema } from './search.js';\n"),
    ("  packageItems: z.array(z.string()).optional(),\n",
     "  packageItems: z.array(z.string()).optional(),\n"
     "  /** The days in the hotel when they are not the days of the flights (stage 9, part 5). */\n"
     "  hotelCheckIn: z.iso.date().nullable().optional(),\n"
     "  hotelCheckOut: z.iso.date().nullable().optional(),\n"),
    ("/** The offers the AI showed a conversation one list holds: the latest by number. */\n",
     r'''/*
 * What the package of an offer is made of, its flights there and back and its paid extras (stage
 * 9, part 5): asked of the supplier by the id of the offer (SAMO: `SearchTour_PACKET`,
 * `FreightMonitor_FREIGHTSBYPACKET`, `SearchTour_ADDITIONAL_SERVICES`), not stored with it.
 */

/**
 * What a line of the package is: a flight, a transfer, the hotel, an insurance, an excursion, a fee
 * (the tour code of Kazakhstan), anything else.
 */
export const PACKAGE_ITEM_KINDS = [
  'flight',
  'transfer',
  'hotel',
  'insurance',
  'excursion',
  'fee',
  'service',
] as const;
export type PackageItemKind = (typeof PACKAGE_ITEM_KINDS)[number];

/** A line of the package as the supplier writes it, with its days and its page when said. */
export const PackageItemSchema = z.object({
  kind: z.enum(PACKAGE_ITEM_KINDS),
  name: z.string(),
  dateFrom: z.iso.date().nullable(),
  dateTo: z.iso.date().nullable(),
  url: z.url().nullable(),
  /** The supplier marks it stopped (stop-sale). */
  stopped: z.boolean(),
});
export type PackageItem = z.infer<typeof PackageItemSchema>;

/** An end of a flight: the town, the airport and its code, the terminal, the time `HH:MM`. */
export const FlightPointSchema = z.object({
  town: z.string().nullable(),
  airport: z.string().nullable(),
  code: z.string().nullable(),
  terminal: z.string().nullable(),
  time: z.string().nullable(),
});
export type FlightPoint = z.infer<typeof FlightPointSchema>;

/**
 * A flight of the offer, with its number and the time it departs: a scheduled flight the supplier
 * gives without them is not one (the booking tells them).
 */
export const FlightLegSchema = z.object({
  date: z.iso.date().nullable(),
  number: z.string(),
  airline: z.string().nullable(),
  aircraft: z.string().nullable(),
  departure: FlightPointSchema,
  arrival: FlightPointSchema,
  /** Days after the departure it lands: `03:25+1` → 1. */
  arrivalDayShift: z.int().min(0),
  /** Seats in the economy class, the class of the price. */
  seats: z.enum(OFFER_AVAILABILITY),
  /** Kilograms of the baggage and of the hand baggage, when said. */
  baggageKg: z.number().nullable(),
  handBaggageKg: z.number().nullable(),
});
export type FlightLeg = z.infer<typeof FlightLegSchema>;

/**
 * A paid extra, not in the price of the tour: in the currency of the price or in dollars, as the
 * supplier priced it (the som price only for the first), for the whole party.
 */
export const PaidExtraSchema = z.object({
  group: z.string(),
  name: z.string(),
  /** The name with the hotel and the route, as the supplier writes it. */
  title: z.string(),
  price: z.number(),
  currency: z.string(),
  /** By the som rate of the offer; null without one. */
  priceKgs: z.number().nullable(),
  /** The supplier makes it required. */
  required: z.boolean(),
  dateFrom: z.iso.date().nullable(),
  dateTo: z.iso.date().nullable(),
  url: z.url().nullable(),
});
export type PaidExtra = z.infer<typeof PaidExtraSchema>;

/**
 * `found` — the supplier was asked: each part is null when it said nothing of it; `off` — not asked
 * (the supplier is switched off or cannot tell); `unavailable` — no answer in time, or a failure.
 */
export const OFFER_CONTENTS_STATUSES = ['found', 'off', 'unavailable'] as const;
export type OfferContentsStatus = (typeof OFFER_CONTENTS_STATUSES)[number];

/** Response of `GET /api/offers/:id/contents`. */
export const OfferContentsResponseSchema = z.object({
  status: z.enum(OFFER_CONTENTS_STATUSES),
  items: z.array(PackageItemSchema).nullable(),
  there: z.array(FlightLegSchema).nullable(),
  back: z.array(FlightLegSchema).nullable(),
  extras: z.array(PaidExtraSchema).nullable(),
});
export type OfferContentsResponse = z.infer<typeof OfferContentsResponseSchema>;

/** The offers the AI showed a conversation one list holds: the latest by number. */
'''),
])
edit('apps/api/src/suppliers/travel-supplier.ts', [
    ("import type { OfferAvailability } from '@amin/contracts';\n",
     "import type { OfferAvailability, PackageItemKind } from '@amin/contracts';\n"),
    ("  'hotelSearch',\n  'booking',\n] as const;\n",
     "  'hotelSearch',\n"
     "  /**\n"
     "   * What the package of an offer is made of, its flights and its paid extras (stage 9, part 5):\n"
     "   * optional, `getOfferContents`.\n"
     "   */\n"
     "  'offerContents',\n"
     "  'booking',\n] as const;\n"),
    ("/**\n * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and\n",
     r'''/** A line of the package of an offer as the supplier lists it (stage 9, part 5). */
export interface SupplierPackageItem {
  kind: PackageItemKind;
  /** The supplier's words (`Трансфер: Th: Group: A/P Phuket - Hotel Phuket.`). */
  name: string;
  /** Its first and last day, ISO, when said. */
  dateFrom?: string;
  dateTo?: string;
  /** A page of the supplier about it: `https://` only. */
  url?: string;
  /** The supplier marks it stopped (stop-sale). */
  stopped: boolean;
}

/**
 * An end of a flight, as far as the supplier says: the town, the airport, its code, the terminal,
 * the time `HH:MM`.
 */
export interface SupplierFlightPoint {
  town?: string;
  airport?: string;
  code?: string;
  terminal?: string;
  time?: string;
}

/**
 * A flight of an offer, there or back (stage 9, part 5): its number and the time it departs at
 * least — a scheduled flight the supplier names without them («Регулярный») is not one.
 */
export interface SupplierFlight {
  /** The day it departs, ISO. */
  date?: string;
  /** As the supplier writes it (`VSV 5229`). */
  number: string;
  airline?: string;
  aircraft?: string;
  departure: SupplierFlightPoint;
  arrival: SupplierFlightPoint;
  /** Days after the departure it lands (`03:25+1` → 1). */
  arrivalDayShift: number;
  /** Seats in the economy class, the class of the price. */
  seats: OfferAvailability;
  /** Kilograms of the baggage and of the hand baggage, when said. */
  baggageKg?: number;
  handBaggageKg?: number;
}

/** A paid extra of an offer (not in its price), as the supplier prices it for the party of the offer. */
export interface SupplierExtra {
  /** The supplier's group («VIP-услуга», «Трансфер»). */
  group: string;
  name: string;
  /** The name with the hotel and the route (`… (Алматы—>Пхукет)`). */
  title: string;
  price: number;
  /** As the supplier names it (`USD`). */
  currency: string;
  required: boolean;
  dateFrom?: string;
  dateTo?: string;
  url?: string;
}

/** What an offer is made of (`offerContents`): each part null when the supplier said nothing of it. */
export interface SupplierOfferContents {
  items: SupplierPackageItem[] | null;
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
  extras: SupplierExtra[] | null;
  /**
   * The requests that failed (no answer in time, an error answer): their parts are null too, but
   * a failure is not kept as an answer (stage 9, part 5 review). 0 — every request was answered.
   */
  failed: number;
}

/** The offer whose contents are asked for: the supplier's id of it, and the currency of its price. */
export interface SupplierContentsQuery {
  externalId: string;
  /** The supplier's id of the currency the extras are priced in (SAMO: `CURRENCY`); none — its own. */
  currencyId?: string;
}

/**
 * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and
'''),
    ("    options?: SupplierCallOptions,\n  ): Promise<string[]>;\n}\n",
     "    options?: SupplierCallOptions,\n  ): Promise<string[]>;\n"
     "\n"
     "  /**\n"
     "   * `offerContents`, present only on an adapter that declares it (stage 9, part 5): what the package\n"
     "   * of an offer is made of, its flights there and back and its paid extras. A part the supplier\n"
     "   * cannot tell, does not answer or answers in a form not understood is null: it never fails for\n"
     "   * the supplier's sake (a call the caller cancelled rejects with its reason); `failed` — how many\n"
     "   * of its requests failed.\n"
     "   */\n"
     "  getOfferContents?(\n"
     "    query: SupplierContentsQuery,\n"
     "    options?: SupplierCallOptions,\n"
     "  ): Promise<SupplierOfferContents>;\n"
     "}\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Разбор**

Создайте `apps/api/src/suppliers/samo/samo-offer-contents.ts`:

```ts
import type { OfferAvailability, PackageItemKind } from '@amin/contracts';
import * as z from 'zod';
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierPackageItem,
} from '../travel-supplier.js';
import { samoDate, samoDecimal } from './samo-codecs.js';
import { SAMO_LINK_MAX_LENGTH, SAMO_MAX_PRICE } from './samo-prices.js';

/*
 * What the package of an offer is made of, its flights and its paid extras (stage 9, part 5): three
 * answers SAMO gives by the id of a price (`CATCLAIM`; reference, section 10), in the forms the live
 * answers of Kompas and Crystal Bay had on 2026-11-17 (`apps/api/test/fixtures/samo/details`).
 * `SearchTour_PACKET` and `SearchTour_ADDITIONAL_SERVICES` are not in the documentation of SAMO and
 * may change or go, so every reader here is lenient: an answer of another form, an empty one (`[]`,
 * `""`) or one without a readable row is "nothing said" (null), never a failure; a row it cannot
 * read is left out. Nothing is read beyond the fields of those answers.
 */

/** Rows of a list read at most: a package has 5–8 lines, the extras 2–6, a route 1–2 flights. */
export const CONTENTS_ROWS_MAX = 50;
/** The longest name or title of the supplier kept. */
export const CONTENTS_TEXT_MAX = 300;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A text of an answer on one line, cut to `max`; undefined when it is not a text or is empty. */
function textOf(value: unknown, max = CONTENTS_TEXT_MAX): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return text === '' ? undefined : text.slice(0, max);
}

/** A date `YYYYMMDD` of an answer as ISO; undefined when it is not one. */
function dateOf(value: unknown): string | undefined {
  const parsed = samoDate.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * A page of the supplier: `https://` only, as the prices keep their links, and none in which
 * `reveals` sees our credentials (as the links of the description of a hotel are kept).
 */
function linkOf(value: unknown, reveals: (text: string) => boolean): string | undefined {
  const text = textOf(value, SAMO_LINK_MAX_LENGTH + 1);
  if (text === undefined || text.length > SAMO_LINK_MAX_LENGTH || !text.startsWith('https://')) {
    return undefined;
  }
  if (reveals(text) || /oauth_token/iu.test(text)) return undefined;
  return z.url({ protocol: /^https$/ }).safeParse(text).success ? text : undefined;
}

/** A flag of an answer (`1`, `"1"`, `true`); anything else is no. */
const flagOf = (value: unknown): boolean => value === true || value === 1 || value === '1';

/** The rows of a list, CONTENTS_ROWS_MAX at most; undefined when the value is not a list. */
const rowsOf = (value: unknown): unknown[] | undefined =>
  Array.isArray(value) ? value.slice(0, CONTENTS_ROWS_MAX) : undefined;

/** A list as said: an empty one says nothing. */
const said = <T>(items: T[]): T[] | null => (items.length === 0 ? null : items);

/** The words of a service of the package that tell what it is (`Трансфер: …`, `Экскурсии: …`). */
const SERVICE_KINDS: readonly (readonly [RegExp, PackageItemKind])[] = [
  [/^\s*(?:трансфер|transfer)/iu, 'transfer'],
  [/^\s*(?:экскурси|excursion)/iu, 'excursion'],
  [/туркод|tour\s*code/iu, 'fee'],
];

/** The kind of a line of `SearchTour_PACKET`: by its `type`; a service by its words. */
export function packageKindOf(type: unknown, name: string): PackageItemKind {
  switch (type) {
    case 'freight':
      return 'flight';
    case 'hotel':
      return 'hotel';
    case 'insure':
      return 'insurance';
    default:
      return SERVICE_KINDS.find(([words]) => words.test(name))?.[1] ?? 'service';
  }
}

/**
 * `SearchTour_PACKET`: the lines of the package in the supplier's order; null — nothing said. A
 * page in which `reveals` sees our credentials is left out.
 */
export function readPackage(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierPackageItem[] | null {
  const rows = rowsOf(value);
  if (rows === undefined) return null;
  const items: SupplierPackageItem[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const name = textOf(row['name']) ?? textOf(row['nameAlt']);
    if (name === undefined) continue;
    const item: SupplierPackageItem = {
      kind: packageKindOf(row['type'], name),
      name,
      stopped: flagOf(row['stopsale']),
    };
    const from = dateOf(row['dateBeg']);
    const to = dateOf(row['dateEnd']);
    const url = linkOf(row['url'], reveals);
    if (from !== undefined) item.dateFrom = from;
    if (to !== undefined) item.dateTo = to;
    if (url !== undefined) item.url = url;
    items.push(item);
  }
  return said(items);
}

/** A town of a route: none for the stand-ins of a scheduled flight (`GDS TUDA`, `GDS OBRATNO`). */
function townOf(value: unknown): string | undefined {
  const town = textOf(value, 100);
  return town === undefined || /^GDS\b/iu.test(town) ? undefined : town;
}

/** `02:00`, `03:25+1`: the time `HH:MM` and the days after the departure; undefined — no time. */
export function flightTimeOf(value: unknown): { time: string; dayShift: number } | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2}):(\d{2})(?:\s*\+\s*(\d))?$/u.exec(value.trim());
  if (match === null) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return undefined;
  return { time: `${String(hours).padStart(2, '0')}:${match[2]}`, dayShift: Number(match[3] ?? 0) };
}

/** An airport code: three Latin capitals (`ALA`). */
const AIRPORT_CODE = /^[A-Z]{3}$/u;

/**
 * An end of a flight: the town of the route, the airport (`port`: a code at Kompas, a name at
 * Crystal Bay) and its code (`portAlias`), the terminal, the time; and the days after the departure.
 */
function pointOf(
  value: unknown,
  town: string | undefined,
): { point: SupplierFlightPoint; dayShift: number } {
  const point: SupplierFlightPoint = {};
  if (town !== undefined) point.town = town;
  if (!isRecord(value)) return { point, dayShift: 0 };
  const alias = textOf(value['portAlias'], 10);
  const port = textOf(value['port'], 100);
  const code = [alias, port].find((one) => one !== undefined && AIRPORT_CODE.test(one));
  if (code !== undefined) point.code = code;
  if (port !== undefined && port !== code) point.airport = port;
  const terminal = textOf(value['terminal'], 20);
  if (terminal !== undefined) point.terminal = terminal;
  const time = flightTimeOf(value['time']);
  if (time !== undefined) point.time = time.time;
  return { point, dayShift: time?.dayShift ?? 0 };
}

/** The status of the seats of a class (`yesplace`, `noplace`) in the common model. */
function seatsOf(status: unknown): OfferAvailability {
  switch (status) {
    case 'yesplace':
      return 'yes';
    case 'noplace':
      return 'no';
    default:
      return 'unknown';
  }
}

/** Kilograms of baggage, when said and more than none (0 and `""` are not said). */
function kilogramsOf(value: unknown): number | undefined {
  const parsed = samoDecimal.safeParse(value);
  return parsed.success && parsed.data > 0 && parsed.data <= 100 ? parsed.data : undefined;
}

/** What a flight of a route knows of the route: its day and the towns at its ends. */
interface RouteSide {
  date?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

/**
 * One flight: its number, airline and aircraft, both ends, the seats and the baggage of the economy
 * class (the class of the price). Undefined for a stand-in — a scheduled (GDS) flight the supplier
 * names «Регулярный» and gives no time of: its number and times only the booking tells.
 */
export function readFlight(value: unknown, route: RouteSide): SupplierFlight | undefined {
  if (!isRecord(value)) return undefined;
  const number = textOf(value['name'], 40)?.replace(/\.+$/u, '');
  const departure = pointOf(value['departure'], route.from);
  const arrival = pointOf(value['arrival'], route.to);
  if (
    number === undefined ||
    number === '' ||
    /^регулярн/iu.test(number) ||
    departure.point.time === undefined
  ) {
    return undefined;
  }
  const places = Array.isArray(value['places']) ? value['places'] : [];
  const econom: unknown = places.find((place) => isRecord(place) && place['class'] === 'econom');
  const flight: SupplierFlight = {
    number,
    departure: departure.point,
    arrival: arrival.point,
    arrivalDayShift: arrival.dayShift,
    seats: isRecord(econom) ? seatsOf(econom['status']) : 'unknown',
  };
  const date = dateOf(value['date']) ?? route.date;
  if (date !== undefined) flight.date = date;
  const airline = textOf(value['transportCompany'], 100);
  if (airline !== undefined) flight.airline = airline;
  const aircraft = textOf(value['transportType'], 100);
  if (aircraft !== undefined) flight.aircraft = aircraft;
  const baggage: Record<string, unknown> =
    isRecord(econom) && isRecord(econom['baggage']) ? econom['baggage'] : {};
  const kilograms = kilogramsOf(baggage['baggage']);
  if (kilograms !== undefined) flight.baggageKg = kilograms;
  const hand = kilogramsOf(baggage['baggageHand']);
  if (hand !== undefined) flight.handBaggageKg = hand;
  return flight;
}

/**
 * The flights of a route: one flight from its first town to its other one. A route of several
 * flights (a connection, or flights to choose from — the live answers had none) or with a flight
 * not told (a stand-in of a scheduled flight) is not told at all: the manager confirms.
 */
function routeFlights(route: unknown): SupplierFlight[] {
  if (!isRecord(route)) return [];
  const info: Record<string, unknown> = isRecord(route['info']) ? route['info'] : {};
  const rows = rowsOf(route['freights']) ?? [];
  if (rows.length !== 1) return [];
  const flight = readFlight(rows[0], {
    date: dateOf(info['date']),
    from: townOf(info['sourceTown']),
    to: townOf(info['targetTown']),
  });
  return flight === undefined ? [] : [flight];
}

/** The flights of a list, each with its own date (the form `{direct, back}`). */
function listFlights(value: unknown): SupplierFlight[] {
  const flights: SupplierFlight[] = [];
  for (const row of rowsOf(value) ?? []) {
    const flight = readFlight(row, {});
    if (flight !== undefined) flights.push(flight);
  }
  return flights;
}

/**
 * `FreightMonitor_FREIGHTSBYPACKET`: the flights there (the first route) and back (the second); a side
 * without a flight is null. The form of `FreightMonitor_FREIGHTS` (`{direct, back}` — the answer to
 * the id of no tour has it) is read too.
 */
export function readFlights(value: unknown): {
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
} {
  if (!isRecord(value)) return { there: null, back: null };
  const routes = rowsOf(value['routes']);
  if (routes !== undefined) {
    // There and back, as every live answer had them; more routes (a flight inside a combined tour,
    // a connection given as routes of its own) are not told: which is the way back is a guess.
    if (routes.length === 0 || routes.length > 2) return { there: null, back: null };
    return {
      there: said(routeFlights(routes[0])),
      back: routes.length === 2 ? said(routeFlights(routes[1])) : null,
    };
  }
  return { there: said(listFlights(value['direct'])), back: said(listFlights(value['back'])) };
}

/**
 * One paid extra of a group; undefined without a name, a price above none or a currency: a free
 * one is not a paid extra.
 */
function readExtra(
  value: unknown,
  group: string,
  reveals: (text: string) => boolean,
): SupplierExtra | undefined {
  if (!isRecord(value)) return undefined;
  const name = textOf(value['name']) ?? textOf(value['nameAlt']);
  const price = samoDecimal.safeParse(value['price']);
  const currency = textOf(value['currency'], 10);
  if (
    name === undefined ||
    currency === undefined ||
    !price.success ||
    price.data <= 0 ||
    price.data > SAMO_MAX_PRICE
  ) {
    return undefined;
  }
  const extra: SupplierExtra = {
    group,
    name,
    title: textOf(value['title']) ?? name,
    price: price.data,
    currency,
    required: flagOf(value['Required']),
  };
  const from = dateOf(value['dateBeg']);
  const to = dateOf(value['dateEnd']);
  const url = linkOf(value['url'], reveals);
  if (from !== undefined) extra.dateFrom = from;
  if (to !== undefined) extra.dateTo = to;
  if (url !== undefined) extra.url = url;
  return extra;
}

/**
 * `SearchTour_ADDITIONAL_SERVICES`: the paid extras of every group (`[{id, name, services}]`), in
 * the supplier's order, CONTENTS_ROWS_MAX at most; null — none said (`[]` and `""` alike: the live
 * answers give `""` both for a tour without extras and for an id of no tour).
 */
export function readExtras(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierExtra[] | null {
  const groups = rowsOf(value);
  if (groups === undefined) return null;
  const extras: SupplierExtra[] = [];
  for (const group of groups) {
    if (!isRecord(group)) continue;
    const name = textOf(group['name'], 100) ?? '';
    for (const service of rowsOf(group['services']) ?? []) {
      const extra = readExtra(service, name, reveals);
      if (extra !== undefined && extras.length < CONTENTS_ROWS_MAX) extras.push(extra);
    }
  }
  return said(extras);
}
```

- [ ] **Step 4: Поля строки цены**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/samo/samo-prices.ts', [
    ("  /** Nights in the hotel: may differ from the nights of the tour (a night flight). */\n",
     "  /**\n"
     "   * The days in the hotel (2026.02): another day than the flight's when the flight lands the next\n"
     "   * day (stage 9, part 5).\n"
     "   */\n"
     "  hotelCheckIn: extra(samoDate),\n"
     "  hotelCheckOut: extra(samoDate),\n"
     "  /** Nights in the hotel: may differ from the nights of the tour (a night flight). */\n"),
    ("  currency: z.string().trim().min(1).max(10),\n  hotelAvailability:",
     "  currency: z.string().trim().min(1).max(10),\n"
     "  /** The id of the currency of the price: the paid extras are asked in it (stage 9, part 5). */\n"
     "  currencyKey: extra(samoId),\n"
     "  hotelAvailability:"),
    ("  const flightClass = flightClassOf(price.freights);\n",
     "  // The days in the hotel when they are not the days of the flights, and the currency of the\n"
     "  // price by its id: the paid extras of the offer are asked in it (stage 9, part 5).\n"
     "  if (price.hotelCheckIn !== undefined && price.hotelCheckIn !== price.checkIn) {\n"
     "    details['hotelCheckIn'] = price.hotelCheckIn;\n"
     "  }\n"
     "  if (price.hotelCheckOut !== undefined && price.hotelCheckOut !== price.checkOut) {\n"
     "    details['hotelCheckOut'] = price.hotelCheckOut;\n"
     "  }\n"
     "  if (price.currencyKey !== undefined) details['currencyId'] = price.currencyKey;\n"
     "  const flightClass = flightClassOf(price.freights);\n"),
])
# The example of the documentation and the live price of Kompas have these fields too.
edit('apps/api/src/suppliers/samo/samo-prices.spec.ts', [
    ("            // `listTime` of the example (stage 9, part 3).\n"
     "            departureTimes: ['18:00', '22:30'],\n",
     "            // `listTime` of the example (stage 9, part 3).\n"
     "            departureTimes: ['18:00', '22:30'],\n"
     "            // The check-in a day after the flight, and the id of the currency (stage 9, part 5).\n"
     "            hotelCheckIn: '2014-02-16',\n"
     "            currencyId: '2',\n"),
    ("        specialOfferUntil: '2027-03-31',\n        receivingParty: 'TOUROPERATOR KOMPAS TOO',\n      },\n",
     "        specialOfferUntil: '2027-03-31',\n        receivingParty: 'TOUROPERATOR KOMPAS TOO',\n"
     "        currencyId: '2',\n      },\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 5: Проверить**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/suppliers/samo/`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  7 passed (7)`, `Tests  234 passed (234)` (новый файл — 14 тестов; Prettier перенёс длинные строки теста — текст выше в его форме).

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/offer-details.ts apps/api/src/suppliers/travel-supplier.ts apps/api/src/suppliers/samo/samo-offer-contents.ts apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/src/suppliers/samo/samo-prices.ts apps/api/src/suppliers/samo/samo-prices.spec.ts
git commit -q -m "feat(samo): read the package, the flights and the paid extras of a price, and the days in the hotel and the currency of the price

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `beee2dd`.

---
### Task 3: Адаптер SAMO — `getOfferContents`

**Files:**
- Create: `apps/api/test/samo-adapter-offer-contents.int-spec.ts`
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/test/samo-adapter.int-spec.ts`, `apps/api/test/samo-adapter-search.int-spec.ts` (список возможностей)

- [ ] **Step 1: Написать падающий тест**

Поддельный сервер SAMO отвечает живыми образцами задачи 1.

Создайте `apps/api/test/samo-adapter-offer-contents.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierFailure } from '../src/suppliers/supplier-error-log.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferContents0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as Record<string, unknown>;
const BLOCK = 'kompas.block-almaty-phuket';
/** The id of the live price of the block tour: its CATCLAIM. */
const ID = (read(`${BLOCK}.price.json`)['price'] as { id: string }).id;
const ACTIONS = [
  'FreightMonitor_FREIGHTSBYPACKET',
  'SearchTour_ADDITIONAL_SERVICES',
  'SearchTour_PACKET',
];

/** The fake answers the three methods with the live answers of `tour`, each after `delayMs`. */
function serve(fake: FakeSamoServer, tour: string, delayMs = 0): void {
  for (const action of ['SearchTour_PACKET', 'FreightMonitor_FREIGHTSBYPACKET']) {
    fake.reply(action, { delayMs, json: read(`${tour}.${action}.json`) });
  }
  fake.reply('SearchTour_ADDITIONAL_SERVICES', (params) => ({
    delayMs,
    json: read(
      `${tour}.SearchTour_ADDITIONAL_SERVICES${params['CURRENCY'] === undefined ? '' : '.usd'}.json`,
    ),
  }));
}

describe('SamoAdapter: the package, the flights and the paid extras of an offer (stage 9, part 5)', () => {
  let fake: FakeSamoServer;
  let maxConcurrency = 3;
  const failures: SupplierFailure[] = [];
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency }),
        onFailure: (failure) => failures.push(failure),
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    failures.length = 0;
    maxConcurrency = 3;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('declares offerContents and asks the three methods at once by CATCLAIM, the extras in the currency asked', async () => {
    serve(fake, BLOCK, 100);

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(adapter.capabilities.has('offerContents')).toBe(true);
    expect(fake.requests.map((request) => request.action).sort()).toEqual(ACTIONS);
    expect(fake.requests.every((request) => request.params['CATCLAIM'] === ID)).toBe(true);
    expect(
      fake.requests.find((request) => request.action === 'SearchTour_ADDITIONAL_SERVICES')!.params[
        'CURRENCY'
      ],
    ).toBe('2');
    expect(fake.maxInFlight).toBe(3);
    expect(contents.items).toHaveLength(8);
    expect(contents.there?.[0]).toMatchObject({ number: 'VSV 5229', departure: { time: '02:00' } });
    expect(contents.back?.[0]).toMatchObject({ number: 'VSV 5230', arrival: { time: '18:00' } });
    expect(contents.extras?.[0]).toMatchObject({ price: 421, currency: 'USD' });
  });

  it('keeps within the requests at a time of the supplier', async () => {
    maxConcurrency = 1;
    serve(fake, BLOCK, 50);

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(fake.maxInFlight).toBe(1);
    expect(fake.requests).toHaveLength(3);
    expect(contents.items).not.toBeNull();
  });

  it('asks the extras without CURRENCY when the offer has no currency id: in the supplier own', async () => {
    serve(fake, BLOCK);

    const contents = await adapter.getOfferContents({ externalId: ID });

    const extras = fake.requests.find(
      (request) => request.action === 'SearchTour_ADDITIONAL_SERVICES',
    )!;
    expect(extras.params).not.toHaveProperty('CURRENCY');
    expect(contents.extras?.[0]).toMatchObject({ price: 190_002, currency: 'KZT' });
  });

  it('gives null for a method that fails, keeps the others, and the failure goes to the log of the supplier', async () => {
    serve(fake, BLOCK);
    fake.reply('SearchTour_PACKET', { status: 503, json: { error: 'Service Unavailable' } });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { samoError: 50000, message: 'Unknown Office' });

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(contents.items).toBeNull();
    expect(contents.extras).toBeNull();
    expect(contents.failed).toBe(2);
    expect(contents.there?.[0]?.number).toBe('VSV 5229');
    expect(failures.map((failure) => [failure.action, failure.code]).sort()).toEqual([
      ['SearchTour_ADDITIONAL_SERVICES', 'unknown'],
      ['SearchTour_PACKET', 'unavailable'],
    ]);
  });

  it('counts every request that failed, and a supplier that answers none fails all three', async () => {
    for (const action of [
      'SearchTour_PACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
    ]) {
      fake.reply(action, { status: 503, json: { error: 'Service Unavailable' } });
    }

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '2' });

    expect(contents).toEqual({ items: null, there: null, back: null, extras: null, failed: 3 });
  });

  it('answers nothing said for each answer of the live check to an id of no tour', async () => {
    const errors = read('errors.json') as Record<string, Record<string, { text: string }>>;
    for (const [request, answers] of Object.entries(errors)) {
      fake.reset();
      const parts = {
        SearchTour_PACKET: 'packet',
        SearchTour_ADDITIONAL_SERVICES: 'extras',
        FreightMonitor_FREIGHTSBYPACKET: 'freights',
      } as const;
      for (const [action, part] of Object.entries(parts)) {
        fake.reply(action, { raw: answers[part]!.text, contentType: 'application/json' });
      }

      const contents = await adapter.getOfferContents({ externalId: '0x00', currencyId: '2' });

      expect(contents, request).toMatchObject({
        items: null,
        there: null,
        back: null,
        extras: null,
      });
      // Only the answer of an error of the supplier is a failure (`zeroed`).
      expect(contents.failed, request).toBe(request === 'zeroed' ? 1 : 0);
    }
  });

  it('gives the stand-ins of a scheduled flight as no flight', async () => {
    serve(fake, 'kompas.gds-bishkek-istanbul');

    const contents = await adapter.getOfferContents({ externalId: ID, currencyId: '3' });

    expect(contents.there).toBeNull();
    expect(contents.back).toBeNull();
    expect(contents.items?.map((item) => item.kind)).toContain('hotel');
  });

  it('refuses an empty or too long id before any request, and gives up with its caller', async () => {
    for (const externalId of ['', ' ', `0x${'0'.repeat(1_000)}`]) {
      const error: unknown = await adapter
        .getOfferContents({ externalId })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SupplierError);
      expect((error as SupplierError).code).toBe('bad_request');
    }
    expect(fake.requests).toHaveLength(0);
    const refused: unknown = await adapter
      .getOfferContents({ externalId: ID, currencyId: 'USD' })
      .catch((e: unknown) => e);
    expect((refused as SupplierError).code).toBe('bad_request');
    expect(fake.requests).toHaveLength(0);

    serve(fake, BLOCK, 1_000);
    const controller = new AbortController();
    const asked = adapter.getOfferContents({ externalId: ID }, { signal: controller.signal });
    setTimeout(() => controller.abort(new Error('the turn ended')), 50);
    await expect(asked).rejects.toThrow('the turn ended');
  });
});
```

Run: `pnpm vitest run apps/api/test/samo-adapter-offer-contents.int-spec.ts`

Expected: FAIL — у адаптера нет `getOfferContents`. Настоящий вывод: `TypeError: adapter.getOfferContents is not a function`, `Tests  7 failed (7)`.

- [ ] **Step 2: Метод адаптера**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/samo/samo-adapter.ts', [
    ("  type SupplierCapability,\n  type SupplierCountry,\n",
     "  type SupplierCapability,\n  type SupplierContentsQuery,\n  type SupplierCountry,\n"),
    ("  type SupplierOffer,\n  type SupplierOfferSnapshot,\n",
     "  type SupplierOffer,\n  type SupplierOfferContents,\n  type SupplierOfferSnapshot,\n"),
    ("import { readHotelDetails } from './samo-hotel-details.js';\n",
     "import { readHotelDetails } from './samo-hotel-details.js';\n"
     "import { readExtras, readFlights, readPackage } from './samo-offer-contents.js';\n"),
    ("  recheckParams,\n  type SamoPriceContext,\n",
     "  recheckParams,\n  SAMO_MAX_OFFER_ID_LENGTH,\n  type SamoPriceContext,\n"),
    ("    'calendar',\n    'hotelSearch',\n  ]);\n",
     "    'calendar',\n    'hotelSearch',\n    'offerContents',\n  ]);\n"),
    ("  /**\n   * The currency of a direction's price requests:",
     r'''  /**
   * What the package of an offer is made of, its flights there and back and its paid extras (stage
   * 9, part 5): `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET` and
   * `SearchTour_ADDITIONAL_SERVICES` by the id of the price (`CATCLAIM`), the extras in the currency
   * `currencyId` (`CURRENCY`; without it SAMO prices them in its own — tenge at Kompas). The three are
   * asked at once, each within the limits of the transport (its time, the requests at a time of the
   * supplier). Two of them are not in the documentation of SAMO (reference, section 10) and may go:
   * each one that fails or answers in a form not understood is null — the transport logs the
   * failure as any other — and never fails the others. A caller that gives up gets its signal's
   * reason; an id that cannot be a price is refused before any request.
   */
  async getOfferContents(
    query: SupplierContentsQuery,
    options: SupplierCallOptions = {},
  ): Promise<SupplierOfferContents> {
    options.signal?.throwIfAborted();
    const id = query.externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PACKET',
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    const params: SamoParams = { CATCLAIM: id };
    const currency =
      query.currencyId === undefined
        ? {}
        : this.#params('SearchTour_ADDITIONAL_SERVICES', { CURRENCY: query.currencyId });
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const [items, flights, extras] = await Promise.all([
      this.#optional('SearchTour_PACKET', params, options, (value) => readPackage(value, reveals)),
      this.#optional('FreightMonitor_FREIGHTSBYPACKET', params, options, readFlights),
      this.#optional(
        'SearchTour_ADDITIONAL_SERVICES',
        { ...params, ...currency },
        options,
        (value) => readExtras(value, reveals),
      ),
    ]);
    return {
      items: items ?? null,
      there: flights?.there ?? null,
      back: flights?.back ?? null,
      extras: extras ?? null,
      failed: [items, flights, extras].filter((part) => part === undefined).length,
    };
  }

  /**
   * A call whose answer may be missing (`getOfferContents`): the value under the method's name as
   * `read` makes it, or undefined when the call failed (`no_results` included); a caller that gave
   * up gets its signal's reason.
   */
  async #optional<T>(
    action: string,
    params: SamoParams,
    options: SupplierCallOptions,
    read: (value: unknown) => T,
  ): Promise<T | undefined> {
    try {
      return read(await this.transport.call(action, z.unknown(), params, options));
    } catch (error) {
      if (options.signal?.aborted) throw error;
      return undefined;
    }
  }

  /**
   * The currency of a direction's price requests:'''),
])
edit('apps/api/test/samo-adapter.int-spec.ts', [
    ("      'hotelSearch',\n      'booking',\n    ]);\n",
     "      'hotelSearch',\n      'offerContents',\n      'booking',\n    ]);\n"),
    ("      'calendar',\n      'hotelSearch',\n    ]);\n  });\n",
     "      'calendar',\n      'hotelSearch',\n      'offerContents',\n    ]);\n  });\n"),
])
edit('apps/api/test/samo-adapter-search.int-spec.ts', [
    ("      'calendar',\n      'hotelSearch',\n    ]);\n  });\n",
     "      'calendar',\n      'hotelSearch',\n      'offerContents',\n    ]);\n  });\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/test/samo-adapter.int-spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  2 passed (2)`, `Tests  18 passed (18)` (при первом прогоне упал тест списка возможностей в `samo-adapter.int-spec.ts` — добавлен в шаг 2; такой же список в `samo-adapter-search.int-spec.ts` нашёл только полный `pnpm check` задачи 9 — правка добавлена в шаг 2 и закоммичена отдельно, см. задачу 9; Prettier перенёс строки нового теста — текст выше в его форме).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/suppliers/samo/samo-adapter.ts apps/api/test/samo-adapter-offer-contents.int-spec.ts apps/api/test/samo-adapter.int-spec.ts apps/api/test/samo-adapter-search.int-spec.ts
git commit -q -m "feat(samo): ask the package, the flights and the paid extras of an offer at once, each failure nothing said

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `2328396`.

---
### Task 4: Сервис `OfferContents` и `GET /api/offers/:id/contents`

**Files:**
- Create: `apps/api/src/search/offer-contents.ts`, `apps/api/src/search/offer-contents.spec.ts`, `apps/api/test/offer-contents-api.int-spec.ts`
- Modify: `apps/api/src/search/offer-details.ts`, `apps/api/src/search/search-core.module.ts`, `apps/api/src/search/search.controller.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/offer-contents.spec.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierContentsQuery,
  SupplierOfferContents,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  type ContentsOffer,
  contentsCurrencyOf,
  OFFER_CONTENTS_RETRY_MS,
  OFFER_CONTENTS_TTL_MS,
  OfferContents,
  toOfferContents,
} from './offer-contents.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const OFFER: ContentsOffer = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplierId: SUPPLIER,
  externalOfferId: '0x0A',
  currency: 'USD',
  fxRate: 87.5,
  request: { currencyId: '2' },
  raw: { currencyId: '2' },
};

/** What the supplier of the tests says of an offer: the block tour of Phuket, shortened. */
const SAID: SupplierOfferContents = {
  items: [
    { kind: 'flight', name: 'Алматы -> Пхукет, ECONOM', dateFrom: '2026-12-21', stopped: false },
    { kind: 'hotel', name: 'BAAN SS KARON 3*', stopped: true },
  ],
  there: [
    {
      date: '2026-12-21',
      number: 'VSV 5229',
      airline: 'Sunday Airlines',
      departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '02:00' },
      arrival: { town: 'Пхукет', code: 'HKT', time: '11:00' },
      arrivalDayShift: 0,
      seats: 'yes',
      baggageKg: 23,
    },
  ],
  back: null,
  extras: [
    {
      group: 'Трансфер',
      name: 'TH: Ind: A/P Phuket - Hotel Phuket.',
      title: 'TH: Ind: A/P Phuket - Hotel Phuket. (BAAN SS KARON)',
      price: 52,
      currency: 'USD',
      required: false,
    },
    {
      group: 'Трансфер',
      name: 'Ind',
      title: 'Ind',
      price: 23_452,
      currency: 'KZT',
      required: true,
    },
  ],
  failed: 0,
};

/** The service over one supplier whose adapter answers `answer`; `asked` — what it was asked. */
function serviceWith(
  answer: () => Promise<SupplierOfferContents>,
  supplier: { enabled: boolean; contents: boolean } = { enabled: true, contents: true },
) {
  const asked: SupplierContentsQuery[] = [];
  const adapter = {
    capabilities: new Set(supplier.contents ? ['offerContents'] : []),
    getOfferContents: (query: SupplierContentsQuery) => {
      asked.push(query);
      return answer();
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) =>
      Promise.resolve(id === SUPPLIER ? { id, enabled: supplier.enabled } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const warned: Record<string, unknown>[] = [];
  const service = new OfferContents(suppliers, { warn: (fields) => warned.push(fields) });
  return { service, asked, warned };
}

describe('what an offer is made of (stage 9, part 5)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the supplier of the offer by its id and the currency of its price, and keeps the answer 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { service, asked } = serviceWith(() => Promise.resolve(SAID));

    const first = await service.forOffer(OFFER, 1_000);
    const again = await service.forOffer(OFFER, 1_000);
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_TTL_MS + 1);
    await service.forOffer(OFFER, 1_000);

    expect(asked).toEqual([
      { externalId: '0x0A', currencyId: '2' },
      { externalId: '0x0A', currencyId: '2' },
    ]);
    expect(again).toBe(first);
    expect(first).toEqual({
      status: 'found',
      items: [
        {
          kind: 'flight',
          name: 'Алматы -> Пхукет, ECONOM',
          dateFrom: '2026-12-21',
          dateTo: null,
          url: null,
          stopped: false,
        },
        {
          kind: 'hotel',
          name: 'BAAN SS KARON 3*',
          dateFrom: null,
          dateTo: null,
          url: null,
          stopped: true,
        },
      ],
      there: [
        {
          date: '2026-12-21',
          number: 'VSV 5229',
          airline: 'Sunday Airlines',
          aircraft: null,
          departure: { town: 'Алматы', airport: null, code: 'ALA', terminal: 'T2', time: '02:00' },
          arrival: { town: 'Пхукет', airport: null, code: 'HKT', terminal: null, time: '11:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: null,
        },
      ],
      back: null,
      // The extra in tenge is not in the currency of the price: left out.
      extras: [
        {
          group: 'Трансфер',
          name: 'TH: Ind: A/P Phuket - Hotel Phuket.',
          title: 'TH: Ind: A/P Phuket - Hotel Phuket. (BAAN SS KARON)',
          price: 52,
          currency: 'USD',
          priceKgs: 4_550,
          required: false,
          dateFrom: null,
          dateTo: null,
          url: null,
        },
      ],
    });
  });

  it('asks in the currency of the search an offer stored before its own was kept, and in none without either', () => {
    expect(contentsCurrencyOf({ request: { currencyId: '2' }, raw: {} })).toBe('2');
    expect(contentsCurrencyOf({ request: { currencyId: '2' }, raw: { currencyId: '3' } })).toBe(
      '3',
    );
    expect(contentsCurrencyOf({ request: {}, raw: {} })).toBeUndefined();
    expect(contentsCurrencyOf({ request: { currencyId: 'USD' }, raw: { currencyId: 2 } })).toBe(
      undefined,
    );
  });

  it('gives the extras in the currency of the price or in dollars, no som price without its rate', () => {
    // Tenge is never told; dollars are, as they came, with no som price: the rate of the offer is
    // of its own currency.
    const euros = toOfferContents(SAID, { currency: 'EUR', fxRate: 91 });
    expect(euros.extras).toHaveLength(1);
    expect(euros.extras?.[0]).toMatchObject({ price: 52, currency: 'USD', priceKgs: null });
    const dollars = toOfferContents(SAID, { currency: 'usd', fxRate: null });
    expect(dollars.extras?.[0]).toMatchObject({ price: 52, priceKgs: null });
    const nothing = toOfferContents(
      { items: null, there: null, back: null, extras: null, failed: 0 },
      { currency: 'USD', fxRate: 87.5 },
    );
    expect(nothing).toEqual({
      status: 'found',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
  });

  it('asks nothing of a supplier switched off or without the capability', async () => {
    for (const supplier of [
      { enabled: false, contents: true },
      { enabled: true, contents: false },
    ]) {
      const { service, asked } = serviceWith(() => Promise.resolve(SAID), supplier);

      expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'off', items: null });
      expect(asked).toHaveLength(0);
    }
    const { service } = serviceWith(() => Promise.resolve(SAID));
    expect(await service.forOffer({ ...OFFER, supplierId: 'another' }, 1_000)).toMatchObject({
      status: 'off',
    });
  });

  it('shares one request between callers, is unavailable after the wait and keeps the late answer for the next', async () => {
    let answer: (contents: SupplierOfferContents) => void = () => undefined;
    const { service, asked } = serviceWith(
      () => new Promise<SupplierOfferContents>((resolve) => (answer = resolve)),
    );

    const [late, other] = await Promise.all([
      service.forOffer(OFFER, 20),
      service.forOffer(OFFER, 20),
    ]);
    answer(SAID);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const next = await service.forOffer(OFFER, 20);

    expect(late).toEqual({
      status: 'unavailable',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
    expect(other).toEqual(late);
    expect(next.status).toBe('found');
    expect(asked).toHaveLength(1);
  });

  it('is unavailable on a failure, logs its code only, and asks again next time', async () => {
    let fail = true;
    const { service, asked, warned } = serviceWith(() =>
      fail ? Promise.reject(new Error('a secret text')) : Promise.resolve(SAID),
    );

    expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    fail = false;
    expect(await service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(asked).toHaveLength(2);
    expect(warned).toEqual([{ offerId: OFFER.id, code: 'internal' }]);
  });

  it('is unavailable when every request of the supplier failed, keeps a part failed a minute only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const nothing: SupplierOfferContents = {
      items: null,
      there: null,
      back: null,
      extras: null,
      failed: 3,
    };
    const all = serviceWith(() => Promise.resolve(nothing));

    expect(await all.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    expect(await all.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'unavailable' });
    expect(all.asked).toHaveLength(2);
    expect(all.warned).toEqual([
      { offerId: OFFER.id, code: 'failed' },
      { offerId: OFFER.id, code: 'failed' },
    ]);

    const part = serviceWith(() => Promise.resolve({ ...SAID, extras: null, failed: 1 }));
    expect(await part.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(await part.service.forOffer(OFFER, 1_000)).toMatchObject({ status: 'found' });
    expect(part.asked).toHaveLength(1);
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    await part.service.forOffer(OFFER, 1_000);
    expect(part.asked).toHaveLength(2);
  });
});
```

Создайте `apps/api/test/offer-contents-api.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { OfferContentsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferContentsApi0123456789';
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as unknown;
const BLOCK = 'kompas.block-almaty-phuket';

/**
 * `GET /api/offers/:id/contents` (stage 9, part 5): the package, the flights and the paid extras of
 * an offer of Kompas, over a fake SAMO server answering with the live answers of a block tour.
 */
describe('the package, the flights and the paid extras of an offer', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: string;
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  /** An offer of Kompas priced in dollars, with its som rate and the id of its currency. */
  const offer = async () => {
    const [id] = await fixtures.offers(kompas);
    await db
      .update(offers)
      .set({
        externalOfferId: `0xC0FFEE${runId}`,
        fxRate: 87.5,
        priceKgs: 87_500,
        raw: { currencyId: '2' },
      })
      .where(eq(offers.id, id!));
    return id!;
  };
  const asked = () => fake.requests.map((request) => request.action).sort();

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-offer-contents-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    fake.reset();
    await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, kompas));
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
  });

  it('gives any manager what the supplier says of the offer, in the currency of its price, asking once', async () => {
    for (const action of ['SearchTour_PACKET', 'FreightMonitor_FREIGHTSBYPACKET']) {
      fake.reply(action, { json: read(`${BLOCK}.${action}.json`) });
    }
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: read(`${BLOCK}.SearchTour_ADDITIONAL_SERVICES.usd.json`),
    });
    const id = await offer();

    const first = await get(`/offers/${id}/contents`);
    const second = await get(`/offers/${id}/contents`);

    expect(first.statusCode).toBe(200);
    const body = OfferContentsResponseSchema.parse(first.json());
    expect(body.status).toBe('found');
    expect(body.items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
    expect(body.there?.[0]).toMatchObject({ number: 'VSV 5229', departure: { terminal: 'T2' } });
    expect(body.back?.[0]).toMatchObject({ number: 'VSV 5230' });
    expect(body.extras?.[0]).toMatchObject({ price: 421, currency: 'USD', priceKgs: 36_837.5 });
    expect(second.json()).toEqual(first.json());
    expect(asked()).toEqual([
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
      'SearchTour_PACKET',
    ]);
    expect(
      fake.requests.every((request) => request.params['CATCLAIM'] === `0xC0FFEE${runId}`),
    ).toBe(true);
    expect(
      fake.requests.find((request) => request.action === 'SearchTour_ADDITIONAL_SERVICES')!.params[
        'CURRENCY'
      ],
    ).toBe('2');
  });

  it('asks nothing of a supplier switched off', async () => {
    const id = await offer();
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompas));

    const res = await get(`/offers/${id}/contents`);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      status: 'off',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('answers 404 for no such offer, 400 for a malformed id and 401 without a session', async () => {
    expect((await get('/offers/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99/contents')).statusCode).toBe(
      404,
    );
    expect((await get('/offers/nope/contents')).statusCode).toBe(400);
    expect((await get(`/offers/${await offer()}/contents`, null)).statusCode).toBe(401);
  });
});
```

Run: `pnpm vitest run apps/api/src/search/offer-contents.spec.ts apps/api/test/offer-contents-api.int-spec.ts`

Expected: FAIL — нет модуля `./offer-contents.js`, маршрута нет (404). Настоящий вывод: `Error: Cannot find module './offer-contents.js'`, `AssertionError: expected 404 to be 200` (дважды), `expected 404 to be 400`; `Test Files  2 failed (2)` (первый прогон упал раньше — на ограничении `offers_kgs_check`: курс без цены в сомах; тест задаёт обе).

- [ ] **Step 2: Сервис**

Создайте `apps/api/src/search/offer-contents.ts`:

```ts
import type {
  FlightLeg,
  FlightPoint,
  OfferContentsResponse,
  PackageItem,
  PaidExtra,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierOfferContents,
  SupplierPackageItem,
} from '../suppliers/travel-supplier.js';
import { readOfferRaw } from './offer-details.js';
import { kgsPriceOf } from './search-results.js';
import type { StoredOffer } from './search-store.js';

/*
 * What an offer is made of (stage 9, part 5): the lines of its package, its flights there and back
 * and its paid extras, asked of its supplier by the id of the offer (the adapter's
 * `getOfferContents`) for the AI's `get_offer_details` and the card of a tour. Nothing is stored:
 * an answer is kept in the memory of the process OFFER_CONTENTS_TTL_MS — a customer who asks again
 * in the same conversation is answered without the supplier — and callers that come while it is
 * asked share one request. The extras come in the currency of the price or in dollars, so the AI
 * names their price as it names the price of the tour, in its currency and, for the first, in som
 * by the rate of the offer.
 */

/** How long an answer is used: the seats and the prices of the extras change. */
export const OFFER_CONTENTS_TTL_MS = 10 * 60 * 1_000;
/** How long the AI's tool waits for the supplier; the request goes on after it. */
export const OFFER_CONTENTS_AI_WAIT_MS = 8_000;
/** How long the card of a tour waits: less than the supplier's request time by default (15 s). */
export const OFFER_CONTENTS_CARD_WAIT_MS = 12_000;
/** Offers whose answer is kept at most; the oldest is forgotten first. */
export const OFFER_CONTENTS_KEPT = 500;
/** How long an answer some request of which failed is used: the next caller asks again soon. */
export const OFFER_CONTENTS_RETRY_MS = 60 * 1_000;

/** What of an offer the contents need. */
export type ContentsOffer = Pick<
  StoredOffer,
  'id' | 'supplierId' | 'externalOfferId' | 'currency' | 'fxRate' | 'request' | 'raw'
>;

const NOTHING = { items: null, there: null, back: null, extras: null } as const;
const OFF: OfferContentsResponse = { status: 'off', ...NOTHING };
const UNAVAILABLE: OfferContentsResponse = { status: 'unavailable', ...NOTHING };

/** The contents as nobody has them: what the tools get where there is no service (tests). */
export const NO_OFFER_CONTENTS: Pick<OfferContents, 'forOffer'> = {
  forOffer: () => Promise.resolve(OFF),
};

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface OfferContentsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The supplier's id of the currency the extras of an offer are asked in: of its price (`currencyId`
 * of `offers.raw`, stage 9, part 5), else of its search (`request.currencyId`: the offers stored
 * before) — whose extras of another currency are then left out; none — the supplier's own.
 */
export function contentsCurrencyOf(
  offer: Pick<StoredOffer, 'request' | 'raw'>,
): string | undefined {
  const own = readOfferRaw(offer.raw).currencyId;
  if (own !== undefined) return own;
  const asked = offer.request['currencyId'];
  return typeof asked === 'string' && /^\d+$/u.test(asked) ? asked : undefined;
}

const itemOf = (item: SupplierPackageItem): PackageItem => ({
  kind: item.kind,
  name: item.name,
  dateFrom: item.dateFrom ?? null,
  dateTo: item.dateTo ?? null,
  url: item.url ?? null,
  stopped: item.stopped,
});

const pointOf = (point: SupplierFlightPoint): FlightPoint => ({
  town: point.town ?? null,
  airport: point.airport ?? null,
  code: point.code ?? null,
  terminal: point.terminal ?? null,
  time: point.time ?? null,
});

const legOf = (flight: SupplierFlight): FlightLeg => ({
  date: flight.date ?? null,
  number: flight.number,
  airline: flight.airline ?? null,
  aircraft: flight.aircraft ?? null,
  departure: pointOf(flight.departure),
  arrival: pointOf(flight.arrival),
  arrivalDayShift: flight.arrivalDayShift,
  seats: flight.seats,
  baggageKg: flight.baggageKg ?? null,
  handBaggageKg: flight.handBaggageKg ?? null,
});

/**
 * What the supplier said, as the card and the AI read it: the extras in the currency of the price
 * or in dollars (any other is left out), each named in the currency it came in, with its som price
 * by the rate of the offer when it is in the currency of the price (there is no rate of dollars
 * for a tour in euros).
 */
export function toOfferContents(
  contents: SupplierOfferContents,
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): OfferContentsResponse {
  const currency = offer.currency.trim().toUpperCase();
  const same = (extra: SupplierExtra): boolean => extra.currency.trim().toUpperCase() === currency;
  // The currency of the tour or dollars (owner, 2026-11-17: «в долларах тоже можно»); any other is left out.
  const extras = (contents.extras ?? []).filter(
    (extra) => same(extra) || extra.currency.trim().toUpperCase() === 'USD',
  );
  const extraOf = (extra: SupplierExtra): PaidExtra => ({
    group: extra.group,
    name: extra.name,
    title: extra.title,
    price: extra.price,
    // As the supplier priced it; the rate of the offer is of the currency of the tour only.
    currency: same(extra) ? offer.currency : extra.currency.trim().toUpperCase(),
    priceKgs: offer.fxRate === null || !same(extra) ? null : kgsPriceOf(extra.price, offer.fxRate),
    required: extra.required,
    dateFrom: extra.dateFrom ?? null,
    dateTo: extra.dateTo ?? null,
    url: extra.url ?? null,
  });
  return {
    status: 'found',
    items: contents.items?.map(itemOf) ?? null,
    there: contents.there?.map(legOf) ?? null,
    back: contents.back?.map(legOf) ?? null,
    extras: extras.length === 0 ? null : extras.map(extraOf),
  };
}

/** `promise`, or `late` when it takes longer than `ms`; it goes on either way. It never rejects. */
function within<T>(promise: Promise<T>, ms: number, late: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(late), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

@Injectable()
export class OfferContents {
  /** The answers, by the id of the offer, and until when each is used. */
  readonly #kept = new Map<string, { until: number; contents: OfferContentsResponse }>();
  /** Requests under way, by the id of the offer: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<OfferContentsResponse>>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(OfferContents.name) private readonly logger: OfferContentsLogger,
  ) {}

  /**
   * What the offer is made of: the answer kept, else one request to its supplier, waited for
   * `waitMs` at most (then `unavailable`, while the request goes on and keeps its answer for the
   * next caller). `off` — the supplier is switched off or cannot tell.
   */
  forOffer(offer: ContentsOffer, waitMs: number): Promise<OfferContentsResponse> {
    const kept = this.#kept.get(offer.id);
    if (kept !== undefined && kept.until > Date.now()) return Promise.resolve(kept.contents);
    let loading = this.#loading.get(offer.id);
    if (loading === undefined) {
      loading = this.#ask(offer).finally(() => {
        this.#loading.delete(offer.id);
      });
      this.#loading.set(offer.id, loading);
    }
    return within(loading, waitMs, UNAVAILABLE);
  }

  /** Asks the supplier and keeps a `found` answer; never throws (a failure is `unavailable`). */
  async #ask(offer: ContentsOffer): Promise<OfferContentsResponse> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferContents === undefined || !adapter.capabilities.has('offerContents')) {
        return OFF;
      }
      const currencyId = contentsCurrencyOf(offer);
      const said = await adapter.getOfferContents({
        externalId: offer.externalOfferId,
        ...(currencyId === undefined ? {} : { currencyId }),
      });
      // Every request failed: nothing was said, the supplier did not answer — asked again next time.
      if (said.failed >= 3) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer contents not read');
        return UNAVAILABLE;
      }
      const contents = toOfferContents(said, offer);
      this.#keep(
        offer.id,
        contents,
        said.failed === 0 ? OFFER_CONTENTS_TTL_MS : OFFER_CONTENTS_RETRY_MS,
      );
      return contents;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer contents not read',
      );
      return UNAVAILABLE;
    }
  }

  #keep(offerId: string, contents: OfferContentsResponse, ttlMs: number): void {
    this.#kept.delete(offerId);
    if (this.#kept.size >= OFFER_CONTENTS_KEPT) {
      const [oldest] = this.#kept.keys();
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(offerId, { until: Date.now() + ttlMs, contents });
  }
}
```

- [ ] **Step 3: Поля `offers.raw`, модуль и маршрут**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/offer-details.ts', [
    ("  packetType: said(z.int().min(1).max(2)),\n",
     "  packetType: said(z.int().min(1).max(2)),\n"
     "  /** The days in the hotel, when they are not the days of the flights (stage 9, part 5). */\n"
     "  hotelCheckIn: day,\n"
     "  hotelCheckOut: day,\n"
     "  /** The supplier's id of the currency of the price: the extras are asked in it (stage 9, part 5). */\n"
     "  currencyId: said(z.string().regex(/^\\d+$/).max(20)),\n"),
    ("    packageItems: packageItems(raw.packetType),\n",
     "    packageItems: packageItems(raw.packetType),\n"
     "    hotelCheckIn: raw.hotelCheckIn ?? null,\n"
     "    hotelCheckOut: raw.hotelCheckOut ?? null,\n"),
])
edit('apps/api/src/search/search-core.module.ts', [
    ("import { HotelVariants } from './hotel-variants.js';\n",
     "import { HotelVariants } from './hotel-variants.js';\n"
     "import { OfferContents } from './offer-contents.js';\n"),
    (" * customer names (stage 9, part 1: HotelFinder) — `find_hotel_tours`.\n */\n",
     " * customer names (stage 9, part 1: HotelFinder) — `find_hotel_tours`. What an offer is made of\n"
     " * (stage 9, part 5: OfferContents) — the card of a tour and `get_offer_details`.\n */\n"),
    ("    HotelFinder,\n    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },\n",
     "    HotelFinder,\n    OfferContents,\n    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },\n"),
    ("    HotelFinder,\n    HotelsModule,\n  ],\n",
     "    HotelFinder,\n    OfferContents,\n    HotelsModule,\n  ],\n"),
])
edit('apps/api/src/search/search.controller.ts', [
    ("  type OfferDetails,\n", "  type OfferContentsResponse,\n  type OfferDetails,\n"),
    ("import { toOfferDetails, toOfferHotel } from './offer-details.js';\n",
     "import { OFFER_CONTENTS_CARD_WAIT_MS, OfferContents } from './offer-contents.js';\n"
     "import { toOfferDetails, toOfferHotel } from './offer-details.js';\n"),
    ("    private readonly links: HotelLinks,\n  ) {}\n",
     "    private readonly links: HotelLinks,\n    private readonly contents: OfferContents,\n  ) {}\n"),
    ("  /**\n   * A manager's link of the hotel at Booking.com",
     "  /**\n"
     "   * What the offer is made of (stage 9, part 5): the lines of its package, its flights there and\n"
     "   * back and its paid extras, asked of its supplier (kept 10 minutes) and waited for 12 s at most.\n"
     "   */\n"
     "  @Get('offers/:id/contents')\n"
     "  async offerContents(\n"
     "    @Param('id', new ZodValidationPipe(IdSchema)) id: string,\n"
     "  ): Promise<OfferContentsResponse> {\n"
     "    const offer = await this.store.findOffer(id);\n"
     "    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);\n"
     "    return this.contents.forOffer(offer, OFFER_CONTENTS_CARD_WAIT_MS);\n"
     "  }\n\n"
     "  /**\n   * A manager's link of the hotel at Booking.com"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/search/offer-contents.spec.ts apps/api/test/offer-contents-api.int-spec.ts apps/api/test/offer-card-api.int-spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  3 passed (3)`, `Tests  13 passed (13)` (Prettier перенёс строки — текст выше в его форме).

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search/offer-contents.ts apps/api/src/search/offer-contents.spec.ts apps/api/test/offer-contents-api.int-spec.ts apps/api/src/search/offer-details.ts apps/api/src/search/search-core.module.ts apps/api/src/search/search.controller.ts
git commit -q -m "feat(search): what an offer is made of, asked of its supplier and kept 10 minutes; GET /api/offers/:id/contents

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `e7dc9c4`.

---
### Task 5: AI — `get_offer_details` с составом, рейсами и доп. услугами, правила

**Files:**
- Create: `apps/api/src/ai/offer-contents-for-ai.ts`, `apps/api/src/ai/offer-contents-for-ai.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`

Слова для модели — отдельный модуль без зависимостей от служб: его тест идёт по живым образцам задачи 1 (разбор адаптера → форма контракта → слова), так что заглушки GDS проверяются на настоящих ответах.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/offer-contents-for-ai.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PackageItem, PaidExtra } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { toOfferContents } from '../search/offer-contents.js';
import { readExtras, readFlights, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import {
  departureTimesForAi,
  flightsForAi,
  hotelDatesForAi,
  includesOfItems,
  PAID_EXTRAS_FOR_AI,
  packageItemsForAi,
  paidExtrasForAi,
} from './offer-contents-for-ai.js';

/** The live answers of 2026-11-17 (`apps/api/test/fixtures/samo/details`). */
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/details');
const answer = (tour: string, action: string, currency = ''): unknown =>
  (
    JSON.parse(readFileSync(path.join(DIR, `${tour}.${action}${currency}.json`), 'utf8')) as Record<
      string,
      unknown
    >
  )[action];
/** No text of an answer shows our credentials. */
const NOT_SECRET = (): boolean => false;
/** A live tour as the card and the AI get it: in dollars, at 87.5 som. */
const contentsOf = (tour: string) =>
  toOfferContents(
    {
      items: readPackage(answer(tour, 'SearchTour_PACKET'), NOT_SECRET),
      ...readFlights(answer(tour, 'FreightMonitor_FREIGHTSBYPACKET')),
      extras: readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
      failed: 0,
    },
    { currency: 'USD', fxRate: 87.5 },
  );

const TOURS = [
  'crystalbay.almaty-phuquoc',
  'crystalbay.bishkek-phuquoc',
  'kompas.block-almaty-phuket',
  'kompas.block-bishkek-sharm',
  'kompas.block-bishkek-sharm-child',
  'kompas.gds-almaty-bangkok',
  'kompas.gds-bishkek-antalya',
  'kompas.gds-bishkek-istanbul',
  'kompas.regular-bishkek-sharjah',
] as const;

describe('what an offer is made of, as the model reads it (stage 9, part 5)', () => {
  it('names the lines of the package in words: the flight, the transfer, the stay, the insurance by its name, the excursion, the tour code', () => {
    expect(packageItemsForAi(contentsOf('kompas.block-almaty-phuket').items!)).toEqual([
      'авиаперелёт туда и обратно, эконом-класс',
      'групповой трансфер аэропорт – отель – аэропорт',
      'проживание',
      'медицинская страховка: Thailand Халык - OCT',
      'экскурсия (входит в тур): Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)',
      'туркод — гарантийный взнос туроператора',
    ]);
    expect(packageItemsForAi(contentsOf('crystalbay.almaty-phuquoc').items!)).toEqual([
      'авиаперелёт туда и обратно, эконом-класс',
      'групповой трансфер аэропорт – отель – аэропорт',
      'проживание — стоп-продажа, уточнит менеджер',
      'медицинская страховка: Стандартная Медицинская',
      'медицинская страховка: Добровольное страхование на случай болезни МСТ ULTRA',
      'туркод — гарантийный взнос туроператора',
    ]);
  });

  it('keeps the words that say what a service of an unknown kind is', () => {
    expect(
      packageItemsForAi([
        {
          kind: 'service',
          name: 'Виза: Египет',
          dateFrom: null,
          dateTo: null,
          url: null,
          stopped: false,
        },
      ]),
    ).toEqual(['Виза: Египет']);
  });

  it('never gives the model a stand-in of a scheduled flight, on any live sample', () => {
    for (const tour of TOURS) {
      const contents = contentsOf(tour);
      const read = JSON.stringify([
        packageItemsForAi(contents.items ?? []),
        flightsForAi(contents.there),
        flightsForAi(contents.back),
      ]);

      expect(read, tour).not.toMatch(/GDS|TUDA|OBRATNO|Регулярн/iu);
    }
    expect(packageItemsForAi(contentsOf('kompas.gds-bishkek-antalya').items!)).toContain(
      'трансфер аэропорт – отель – аэропорт',
    );
  });

  it('tells the flights there and back on short lines: the airports, the terminal, the next day, the baggage, never the seats of the monitor', () => {
    const block = contentsOf('kompas.block-almaty-phuket');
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
    // The star of the supplier stays in the data of the manager, the model and the customer do not get it.
    expect(contentsOf('kompas.regular-bishkek-sharjah').back?.[0]?.number).toBe('G9312*');
    expect(flightsForAi(contentsOf('kompas.regular-bishkek-sharjah').back)?.[0]).toMatchObject({
      flight: 'G9312',
      airline: 'Air Arabia Pjsc Sharjah',
      arrives: '03:25 следующего дня, Бишкек, аэропорт BSZ',
    });
    expect(flightsForAi(contentsOf('crystalbay.almaty-phuquoc').there)?.[0]).toMatchObject({
      departs: '01:00, Алматы, аэропорт Almaty International Airport (ALA)',
    });
    // The monitor says no seats on a scheduled flight the price sells (GDS Almaty — Bangkok).
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').back)?.[0]).not.toHaveProperty(
      'seats',
    );
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').there)).toBeNull();
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').back)?.[0]).toMatchObject({
      flight: 'KC932',
      baggage: 'багаж 20 кг',
    });
  });

  it('takes the time of the flight there, else the times of the tour', () => {
    const block = contentsOf('kompas.block-almaty-phuket');

    expect(departureTimesForAi(block.there, ['01:40'])).toEqual(['02:00']);
    expect(departureTimesForAi(null, ['01:40', '22:30'])).toEqual(['01:40', '22:30']);
    expect(departureTimesForAi(null, undefined)).toBeNull();
    expect(departureTimesForAi([], [])).toBeNull();
  });

  it('tells the days in the hotel only when they are not the days of the flights', () => {
    const hotel = (dateFrom: string, dateTo: string): PackageItem => ({
      kind: 'hotel',
      name: 'Hotel',
      dateFrom,
      dateTo,
      url: null,
      stopped: false,
    });

    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-21', '2026-12-27'),
      ]),
    ).toEqual({ hotel_check_in: '2026-12-21', hotel_check_out: null });
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27', hotelCheckIn: '2026-12-21' }, null),
    ).toEqual({ hotel_check_in: '2026-12-21', hotel_check_out: null });
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-20', '2026-12-26'),
      ]),
    ).toEqual({ hotel_check_in: null, hotel_check_out: '2026-12-26' });
    expect(hotelDatesForAi('2026-12-20', {}, [hotel('2026-12-20', '2026-12-26')])).toEqual({
      hotel_check_in: null,
      hotel_check_out: null,
    });
    // A package of two hotels: the days of the first one are not the stay.
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-21', '2026-12-23'),
        hotel('2026-12-23', '2026-12-27'),
      ]),
    ).toEqual({ hotel_check_in: null, hotel_check_out: null });
  });

  it('writes out the price of an extra as the price of the tour, the required ones first', () => {
    expect(paidExtrasForAi(contentsOf('kompas.block-almaty-phuket').extras)?.[0]).toEqual({
      name: 'VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ',
      group: 'VIP-услуга',
      price: '421 USD',
      price_kgs: '≈ 36 838 сом',
      required: false,
    });
    const extra = (name: string, required: boolean): PaidExtra => ({
      group: 'Другое',
      name,
      title: name,
      price: 1_234.5,
      currency: 'EUR',
      priceKgs: null,
      required,
      dateFrom: null,
      dateTo: null,
      url: null,
    });
    const many = Array.from({ length: 20 }, (_, index) =>
      extra(`TR: Extra ${index}`, index === 15),
    );
    const read = paidExtrasForAi(many)!;
    expect(read).toHaveLength(PAID_EXTRAS_FOR_AI);
    expect(read[0]).toEqual({
      name: 'Extra 15',
      group: 'Другое',
      price: '1 235 EUR',
      price_kgs: null,
      required: true,
    });
    expect(paidExtrasForAi(null)).toBeNull();
    expect(paidExtrasForAi([])).toBeNull();
  });

  it('says what the tour includes with the meal, without the meal for a package without the hotel', () => {
    const items = contentsOf('kompas.gds-bishkek-antalya').items!;

    expect(includesOfItems(items, 'ROOM ONLY')).toBe(
      'авиаперелёт туда и обратно, эконом-класс, трансфер аэропорт – отель – аэропорт, проживание, медицинская страховка: Turkey (15000 EUR) Сакбол, питание Room Only',
    );
    expect(
      includesOfItems(
        items.filter((item) => item.kind === 'flight'),
        'AI',
      ),
    ).toBe('авиаперелёт туда и обратно, эконом-класс');
  });
});
```

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

path = 'apps/api/src/ai/ai-offer-details-tool.spec.ts'
edit(path, [
    ("import { type SettingKey, settingDefinition } from '@amin/contracts';\n",
     "import { type OfferContentsResponse, type SettingKey, settingDefinition } from '@amin/contracts';\n"),
    ("import type { HotelDetails, HotelInfo, HotelRef } from '../search/hotel-details.js';\n",
     "import type { HotelDetails, HotelInfo, HotelRef } from '../search/hotel-details.js';\n"
     "import type { ContentsOffer, OfferContents } from '../search/offer-contents.js';\n"),
    ("  links: { hotel: string | null; tour: string | null } = { hotel: null, tour: null },\n) {\n",
     "  links: { hotel: string | null; tour: string | null } = { hotel: null, tour: null },\n"
     "  contents: OfferContentsResponse = NOT_ASKED,\n) {\n"),
    ("  const tools = new AiTools(\n"
     "    { search: unused },\n"
     "    { options: unused },\n"
     "    {\n"
     "      number: unused,\n"
     "      current: unused,\n"
     "      find: (_conversation, label, list) =>\n"
     "        Promise.resolve(label === '№1' && list === null ? offer : undefined),\n",
     "  const contentsAsked: [ContentsOffer, number][] = [];\n"
     "  const offerContents: Pick<OfferContents, 'forOffer'> = {\n"
     "    forOffer: (shown, waitMs) => {\n"
     "      contentsAsked.push([shown, waitMs]);\n"
     "      return Promise.resolve(contents);\n"
     "    },\n"
     "  };\n"
     "  const tools = new AiTools(\n"
     "    { search: unused },\n"
     "    { options: unused },\n"
     "    {\n"
     "      number: unused,\n"
     "      current: unused,\n"
     "      find: (_conversation, label, list) =>\n"
     "        Promise.resolve(label === '№1' && list === null ? offer : undefined),\n"),
    ("    hotels,\n    hotelLinks,\n  );\n  return { tools, asked, linksAsked };\n",
     "    hotels,\n    hotelLinks,\n    undefined,\n    undefined,\n    undefined,\n    undefined,\n"
     "    offerContents,\n  );\n  return { tools, asked, linksAsked, contentsAsked };\n"),
    ("/** The tools with the offer №1, the descriptions of hotels and the links the test gives. */\n",
     "/** What an offer is made of when the supplier is not asked (stage 9, part 5). */\n"
     "const NOT_ASKED: OfferContentsResponse = {\n"
     "  status: 'off',\n  items: null,\n  there: null,\n  back: null,\n  extras: null,\n};\n\n"
     "/**\n * The tools with the offer №1, the descriptions of hotels, the links and what the offer is made\n"
     " * of (stage 9, part 5) the test gives.\n */\n"),
])
text = Path(path).read_text()
text += r'''
/** A block tour of the Emirates as the supplier tells it now (the live answers of Kompas, shortened). */
const BLOCK: OfferContentsResponse = {
  status: 'found',
  items: [
    {
      kind: 'flight',
      name: 'Бишкек -> Sharjah, ECONOM',
      dateFrom: '2026-11-03',
      dateTo: '2026-11-03',
      url: null,
      stopped: false,
    },
    {
      kind: 'transfer',
      name: 'Трансфер: AE: Group: a/p SHJ-Hotel-a/p SHJ(i)',
      dateFrom: '2026-11-03',
      dateTo: '2026-11-10',
      url: null,
      stopped: false,
    },
    {
      kind: 'hotel',
      name: 'Red Castle Hotel 4*, DELUXE SUITE/2ADL, ROOM ONLY',
      dateFrom: '2026-11-03',
      dateTo: '2026-11-10',
      url: null,
      stopped: false,
    },
    {
      kind: 'insurance',
      name: 'ОАЭ, UAE (15000 USD) Сакбол',
      dateFrom: '2026-11-03',
      dateTo: '2026-11-10',
      url: null,
      stopped: false,
    },
    {
      kind: 'excursion',
      name: 'Экскурсии: AE: Group Exc Sharjah City Tour (free, 4 ч)',
      dateFrom: '2026-11-03',
      dateTo: '2026-11-10',
      url: null,
      stopped: false,
    },
    {
      kind: 'flight',
      name: 'Sharjah -> Бишкек, ECONOM',
      dateFrom: '2026-11-10',
      dateTo: '2026-11-10',
      url: null,
      stopped: false,
    },
  ],
  there: [
    {
      date: '2026-11-03',
      number: 'G9313*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      aircraft: 'AIRBUS-320',
      departure: { town: 'Бишкек', airport: null, code: 'BSZ', terminal: null, time: '04:15' },
      arrival: { town: 'Sharjah', airport: null, code: 'SHJ', terminal: null, time: '06:55' },
      arrivalDayShift: 0,
      seats: 'yes',
      baggageKg: 20,
      handBaggageKg: 10,
    },
  ],
  back: [
    {
      date: '2026-11-10',
      number: 'G9312*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      aircraft: 'AIRBUS-320',
      departure: { town: 'Sharjah', airport: null, code: 'SHJ', terminal: null, time: '21:25' },
      arrival: { town: 'Бишкек', airport: null, code: 'BSZ', terminal: null, time: '03:25' },
      arrivalDayShift: 1,
      seats: 'no',
      baggageKg: 20,
      handBaggageKg: 10,
    },
  ],
  extras: [
    {
      group: 'Трансфер',
      name: 'AE: Ind: a/p SHJ - Hotel',
      title: 'AE: Ind: a/p SHJ - Hotel (Red Castle Hotel)',
      price: 52,
      currency: 'USD',
      priceKgs: 4_550,
      required: false,
      dateFrom: '2026-11-03',
      dateTo: '2026-11-03',
      url: null,
    },
    {
      group: 'Другое',
      name: 'AE: Tourist Dirham',
      title: 'AE: Tourist Dirham',
      price: 28,
      currency: 'USD',
      priceKgs: null,
      required: true,
      dateFrom: null,
      dateTo: null,
      url: null,
    },
  ],
};

describe('the tool get_offer_details: the package, the flights and the paid extras (stage 9, part 5)', () => {
  it('gives the package, the flights there and back and the paid extras the supplier says now, waiting 8 s at most', async () => {
    const { tools, contentsAsked } = toolsWith({ status: 'none' }, OFFER, undefined, BLOCK);

    const result = await details(tools);

    expect(contentsAsked.map(([offer, waitMs]) => [offer.id, waitMs])).toEqual([[OFFER.id, 8_000]]);
    expect(result.output).toMatchObject({
      package_items: [
        'авиаперелёт туда и обратно, эконом-класс',
        'групповой трансфер аэропорт – отель – аэропорт',
        'проживание',
        'медицинская страховка: UAE (15000 USD) Сакбол',
        'экскурсия (входит в тур): Group Exc Sharjah City Tour (free, 4 ч)',
      ],
      includes:
        'авиаперелёт туда и обратно, эконом-класс, групповой трансфер аэропорт – отель – аэропорт, проживание, медицинская страховка: UAE (15000 USD) Сакбол, экскурсия (входит в тур): Group Exc Sharjah City Tour (free, 4 ч), питание Room Only',
      departure_times: ['04:15'],
      flight_there: [
        {
          date: '2026-11-03',
          flight: 'G9313',
          airline: 'Air Arabia Pjsc Sharjah',
          departs: '04:15, Бишкек, аэропорт BSZ',
          arrives: '06:55, Sharjah, аэропорт SHJ',
          baggage: 'багаж 20 кг, ручная кладь 10 кг',
        },
      ],
      flight_back: [
        {
          date: '2026-11-10',
          flight: 'G9312',
          airline: 'Air Arabia Pjsc Sharjah',
          departs: '21:25, Sharjah, аэропорт SHJ',
          arrives: '03:25 следующего дня, Бишкек, аэропорт BSZ',
          baggage: 'багаж 20 кг, ручная кладь 10 кг',
        },
      ],
      hotel_check_in: null,
      hotel_check_out: null,
      paid_extras: [
        {
          name: 'Tourist Dirham',
          group: 'Другое',
          price: '28 USD',
          price_kgs: null,
          required: true,
        },
        {
          name: 'Ind: a/p SHJ - Hotel',
          group: 'Трансфер',
          price: '52 USD',
          price_kgs: '≈ 4 550 сом',
          required: false,
        },
      ],
    });
  });

  it('falls back to the package of the owner, the times of the tour, and the manager for the rest', async () => {
    const timed = { ...OFFER, raw: { ...OFFER.raw, departureTimes: ['01:40'] } };
    for (const status of ['off', 'unavailable'] as const) {
      const contents = { ...NOT_ASKED, status };
      const result = await details(toolsWith({ status: 'none' }, timed, undefined, contents).tools);

      expect(result.output).toMatchObject({
        package_items: [
          'авиаперелёт туда и обратно',
          'групповой трансфер аэропорт – отель – аэропорт',
          'проживание',
          'медицинская страховка',
        ],
        includes:
          'авиаперелёт, трансфер аэропорт – отель – аэропорт, медицинская страховка, проживание, питание Room Only',
        departure_times: ['01:40'],
        flight_there: null,
        flight_back: null,
        paid_extras: null,
      });
    }
  });

  it('never gives the stand-ins of a scheduled flight', async () => {
    const gds: OfferContentsResponse = {
      status: 'found',
      items: [
        {
          kind: 'flight',
          name: 'GDS TUDA -> GDS OBRATNO, ECONOM',
          dateFrom: '2026-11-03',
          dateTo: '2026-11-03',
          url: null,
          stopped: false,
        },
        {
          kind: 'transfer',
          name: 'Трансфер: TR: a/p AYT-hotel-a/p AYT (GDS)',
          dateFrom: '2026-11-03',
          dateTo: '2026-11-10',
          url: null,
          stopped: false,
        },
        {
          kind: 'hotel',
          name: 'Red Castle Hotel',
          dateFrom: '2026-11-03',
          dateTo: '2026-11-10',
          url: null,
          stopped: false,
        },
        {
          kind: 'flight',
          name: 'GDS OBRATNO -> GDS TUDA, ECONOM',
          dateFrom: '2026-11-10',
          dateTo: '2026-11-10',
          url: null,
          stopped: false,
        },
      ],
      there: null,
      back: null,
      extras: null,
    };

    const result = await details(toolsWith({ status: 'none' }, OFFER, undefined, gds).tools);

    expect(JSON.stringify(result.output)).not.toMatch(/GDS|TUDA|OBRATNO|Регулярн/u);
    expect(result.output).toMatchObject({
      package_items: [
        'авиаперелёт туда и обратно, эконом-класс',
        'трансфер аэропорт – отель – аэропорт',
        'проживание',
      ],
      departure_times: null,
      flight_there: null,
      flight_back: null,
      paid_extras: null,
    });
  });

  it('tells the day of the check-in when the hotel is not on the day of the flight', async () => {
    const late = { ...OFFER, raw: { ...OFFER.raw, hotelCheckIn: '2026-11-04' } };

    const result = await details(toolsWith({ status: 'none' }, late).tools);

    expect(result.output).toMatchObject({ hotel_check_in: '2026-11-04', hotel_check_out: null });
  });

  it('tells the model the flights, the extras and the fallback in the description of the tool', () => {
    const description = toolsWith({ status: 'none' }).tools.definitions.find(
      (one) => one.name === 'get_offer_details',
    )!.description;

    for (const field of [
      'flight_there',
      'flight_back',
      'paid_extras',
      'hotel_check_in',
      'required',
      'регулярный рейс',
      'подтвердит менеджер',
    ]) {
      expect(description).toContain(field);
    }
  });
});
'''
Path(path).write_text(text)
print('edited')
PY
```

Run: `pnpm vitest run apps/api/src/ai/offer-contents-for-ai.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts`

Expected: FAIL — нет модуля `./offer-contents-for-ai.js`; у `get_offer_details` нет `flight_there`. Настоящий вывод: `Error: Cannot find module './offer-contents-for-ai.js'`, `Tests  5 failed | 13 passed (18)` (сервис состава не спрошен — `expected [] to deeply equal [ [ …(2) ] ]`, поля не те).

- [ ] **Step 2: Слова для модели**

Создайте `apps/api/src/ai/offer-contents-for-ai.ts`:

```ts
import type { FlightLeg, FlightPoint, PackageItem, PaidExtra } from '@amin/contracts';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';

/*
 * What the model reads of what an offer is made of (stage 9, part 5): the lines of the package in
 * words a customer understands (the flight, the kind of the transfer, the stay, the insurance by its
 * name, the excursions included, the tour code), each flight on a few short lines, and the paid
 * extras with their prices written out as the price of the tour is (ai-format.ts). The supplier's
 * own words stay where they are the name of a thing (an insurance, an excursion, an extra); the
 * names of the flights of the package never come here — a scheduled flight writes them with
 * stand-ins (`GDS TUDA -> GDS OBRATNO`), and the adapter drops its stand-in flights.
 */

/** Paid extras the model is given at most: the required ones first. */
export const PAID_EXTRAS_FOR_AI = 12;
/** Characters of a name of the supplier the model gets. */
const NAME_FOR_AI = 160;
/** The codes of a country before the words (`TH: `, `KZ: `). */
const COUNTRY_CODES = /^(?:[A-Z]{2}\s*:\s*)+/u;
/** The kind before the words of a service of the package (`Трансфер: `, `Экскурсии: `). */
const KIND_PREFIX = /^[^:]{2,40}:\s*/u;
/** What a line of the package the supplier stopped says. */
const STOPPED = ' — стоп-продажа, уточнит менеджер';

/** The name of a service of the package without its kind and the code of its country. */
const serviceName = (name: string): string =>
  plain(name.replace(KIND_PREFIX, '').replace(COUNTRY_CODES, ''), NAME_FOR_AI);

/** An insurance by its name, without the country before it («Таиланд, Thailand Халык - OCT»). */
function insuranceLine(name: string): string {
  const comma = name.indexOf(',');
  return `медицинская страховка: ${plain(comma > 0 ? name.slice(comma + 1) : name, NAME_FOR_AI)}`;
}

/** The mark of a stop, when one of `items` is stopped. */
const stopOf = (items: readonly PackageItem[]): string =>
  items.some((item) => item.stopped) ? STOPPED : '';

/**
 * The lines of the package in words, in the order a customer asks of them: the flight (there and
 * back when the package has both), the transfer (group, individual; to the hotel and back when the
 * package has both ways), the stay, then the insurances, the excursions and the other services in
 * the supplier's order, the tour code last.
 */
export function packageItemsForAi(items: readonly PackageItem[]): string[] {
  const of = (kind: PackageItem['kind']) => items.filter((item) => item.kind === kind);
  const lines: string[] = [];
  const flights = of('flight');
  if (flights.length > 0) {
    const economy = flights.some((item) => /econom|эконом/iu.test(item.name))
      ? ', эконом-класс'
      : '';
    const ways = flights.length > 1 ? 'авиаперелёт туда и обратно' : 'авиаперелёт';
    lines.push(`${ways}${economy}${stopOf(flights)}`);
  }
  const transfers = of('transfer');
  if (transfers.length > 0) {
    const kind = transfers.some((item) => /group/iu.test(item.name))
      ? 'групповой трансфер'
      : transfers.some((item) => /\bind/iu.test(item.name))
        ? 'индивидуальный трансфер'
        : 'трансфер';
    const both =
      transfers.length > 1 ||
      transfers.some((item) => item.dateFrom !== null && item.dateFrom !== item.dateTo);
    lines.push(`${kind}${both ? ' аэропорт – отель – аэропорт' : ''}${stopOf(transfers)}`);
  }
  const hotels = of('hotel');
  if (hotels.length > 0) lines.push(`проживание${stopOf(hotels)}`);
  for (const item of items) {
    if (item.kind === 'insurance') lines.push(`${insuranceLine(item.name)}${stopOf([item])}`);
    if (item.kind === 'excursion') {
      lines.push(`экскурсия (входит в тур): ${serviceName(item.name)}${stopOf([item])}`);
    }
    if (item.kind === 'service') {
      // Its kind before the words is all that says what it is («Виза: Египет»): kept.
      lines.push(`${plain(item.name.replace(COUNTRY_CODES, ''), NAME_FOR_AI)}${stopOf([item])}`);
    }
  }
  if (of('fee').length > 0) lines.push('туркод — гарантийный взнос туроператора');
  return lines;
}

/** What the tour includes, on one line, with its meal when the package has the hotel. */
export function includesOfItems(items: readonly PackageItem[], meal: string): string {
  const lines = packageItemsForAi(items);
  if (items.some((item) => item.kind === 'hotel')) {
    lines.push(`питание ${supplierCase(plain(meal, 40))}`);
  }
  return lines.join(', ');
}

/** A flight as the model reads it. */
export interface FlightForAi {
  date: string | null;
  /** Its number, as the supplier writes it. */
  flight: string;
  airline: string | null;
  /** «02:00, Алматы, аэропорт ALA, терминал T2». */
  departs: string;
  /** «03:25 следующего дня, Бишкек, аэропорт BSZ». */
  arrives: string;
  /** «багаж 23 кг, ручная кладь 5 кг»; null — not said. */
  baggage: string | null;
}

/** An end of a flight on one line: the time, the town, the airport with its code, the terminal. */
function pointLine(point: FlightPoint, dayShift = 0): string {
  const later = dayShift === 1 ? ' следующего дня' : dayShift > 1 ? ` (через ${dayShift} дн.)` : '';
  const name = point.airport === null ? null : plain(point.airport, 60);
  const airport =
    point.code === null
      ? name === null
        ? null
        : `аэропорт ${name}`
      : name === null
        ? `аэропорт ${point.code}`
        : `аэропорт ${name} (${point.code})`;
  return [
    point.time === null ? null : `${point.time}${later}`,
    point.town === null ? null : plain(point.town, 60),
    airport,
    point.terminal === null ? null : `терминал ${plain(point.terminal, 20)}`,
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** The baggage of a flight in words; null when nothing is said. */
function baggageLine(leg: FlightLeg): string | null {
  const parts = [
    leg.baggageKg === null ? null : `багаж ${leg.baggageKg} кг`,
    leg.handBaggageKg === null ? null : `ручная кладь ${leg.handBaggageKg} кг`,
  ].filter((part) => part !== null);
  return parts.length === 0 ? null : parts.join(', ');
}

/**
 * One flight for the model: its number (without the star of the supplier), airline, both ends,
 * the baggage. The seats of the flight are not given: the monitor of the flights tells the seats
 * of the block, and a scheduled flight of a price on sale has none there (GDS Almaty — Bangkok,
 * 2026-11-17); the seats a customer is told are those of the price (`availability`).
 */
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

/** The time of the flight there: of the flight when the supplier gave it, else of the tour. */
export function departureTimesForAi(
  there: readonly FlightLeg[] | null,
  listed: readonly string[] | undefined,
): string[] | null {
  const time = there?.[0]?.departure.time ?? null;
  if (time !== null) return [time];
  return listed === undefined || listed.length === 0 ? null : [...listed];
}

/**
 * The days in the hotel when they are not the days of the flights: of the price (`hotelCheckIn`,
 * `hotelCheckOut`), else of the line of the hotel in the package; null — the same, or not said.
 */
export function hotelDatesForAi(
  checkIn: string,
  raw: {
    checkOut?: string | undefined;
    hotelCheckIn?: string | undefined;
    hotelCheckOut?: string | undefined;
  },
  items: readonly PackageItem[] | null,
): { hotel_check_in: string | null; hotel_check_out: string | null } {
  // The line of the hotel of the package: only when it has one (a package of two hotels — the
  // first one's days are not the stay).
  const hotels = items?.filter((item) => item.kind === 'hotel') ?? [];
  const hotel = hotels.length === 1 ? hotels[0] : undefined;
  const hotelIn = raw.hotelCheckIn ?? hotel?.dateFrom ?? null;
  const hotelOut = raw.hotelCheckOut ?? hotel?.dateTo ?? null;
  return {
    hotel_check_in: hotelIn !== null && hotelIn !== checkIn ? hotelIn : null,
    hotel_check_out:
      hotelOut !== null && raw.checkOut !== undefined && hotelOut !== raw.checkOut
        ? hotelOut
        : null,
  };
}

/** A paid extra as the model reads it. */
export interface PaidExtraForAi {
  name: string;
  group: string;
  /** For the whole party, as the price of the tour is written: `421 USD`. */
  price: string;
  price_kgs: string | null;
  required: boolean;
}

/**
 * The paid extras for the model, the required ones first, PAID_EXTRAS_FOR_AI at most; null — none
 * said (the manager tells of them).
 */
export function paidExtrasForAi(extras: readonly PaidExtra[] | null): PaidExtraForAi[] | null {
  if (extras === null || extras.length === 0) return null;
  const ordered = [
    ...extras.filter((extra) => extra.required),
    ...extras.filter((extra) => !extra.required),
  ];
  return ordered.slice(0, PAID_EXTRAS_FOR_AI).map((extra) => ({
    name: plain(extra.name.replace(COUNTRY_CODES, ''), NAME_FOR_AI),
    group: plain(extra.group, 60),
    price: formatMoney(extra.price, extra.currency),
    price_kgs: formatKgs(extra.priceKgs),
    required: extra.required,
  }));
}
```

- [ ] **Step 3: Инструмент, правила и тестовый чат**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.ts', [
    ("import { HotelVariants, NO_HOTEL_VARIANTS } from '../search/hotel-variants.js';\n",
     "import { HotelVariants, NO_HOTEL_VARIANTS } from '../search/hotel-variants.js';\n"
     "import {\n  NO_OFFER_CONTENTS,\n  OFFER_CONTENTS_AI_WAIT_MS,\n  OfferContents,\n} from '../search/offer-contents.js';\n"),
    ("import { airlineOf, fromCity, offerList } from './offer-list.js';\n",
     "import {\n  departureTimesForAi,\n  flightsForAi,\n  hotelDatesForAi,\n  includesOfItems,\n"
     "  packageItemsForAi,\n  paidExtrasForAi,\n} from './offer-contents-for-ai.js';\n"
     "import { airlineOf, fromCity, offerList } from './offer-list.js';\n"),
    ("    @Inject(HotelFinder)\n    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,\n  ) {\n",
     "    @Inject(HotelFinder)\n    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,\n"
     "    @Inject(OfferContents)\n"
     "    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,\n  ) {\n"),
    ("departure_times — время вылета туда по данным тура (null — нет данных: время подтвердит менеджер, не угадывай); package_items — из чего состоит пакет по данным тура; paid_extras — платные доп. услуги (null — их нет в данных: о них скажет менеджер).",
     "package_items — из чего состоит пакет по данным туроператора: перелёт, трансфер, проживание, страховка с названием, включённые экскурсии, туркод (стоп-продажа — уточнит менеджер); includes — то же одной строкой с питанием. flight_there и flight_back — рейсы туда и обратно: date, flight (номер рейса), airline, departs и arrives (время, город, аэропорт, терминал; «следующего дня» — прилёт на следующие сутки), baggage — норма багажа; null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. departure_times — время вылета туда (null — подтвердит менеджер). hotel_check_in и hotel_check_out — заселение и выезд, когда они не совпадают с датами перелёта (null — совпадают). paid_extras — платные доп. услуги туроператора, которых нет в цене тура: name, group, price — за весь состав, как цена тура, price_kgs, required: true — обязательная доплата; null — в данных их нет: о них скажет менеджер."),
    ("        const raw = readOfferRaw(offer.raw);\n"
     "        const hotel = await this.hotels.forOffer(\n"
     "          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },\n"
     "          HOTEL_DETAILS_AI_WAIT_MS,\n"
     "          'read',\n"
     "        );\n",
     "        const raw = readOfferRaw(offer.raw);\n"
     "        // The description of the hotel and what the offer is made of (stage 9, part 5), at once.\n"
     "        const [hotel, contents] = await Promise.all([\n"
     "          this.hotels.forOffer(\n"
     "            { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },\n"
     "            HOTEL_DETAILS_AI_WAIT_MS,\n"
     "            'read',\n"
     "          ),\n"
     "          this.contents.forOffer(offer, OFFER_CONTENTS_AI_WAIT_MS),\n"
     "        ]);\n"),
    ("            includes: includesOf(raw.packetType, offer.meal),\n"
     "            // The times of the flight there and what the package is made of, from the data of the\n"
     "            // tour only (stage 9, part 3); the paid extras the suppliers do not give.\n"
     "            departure_times: raw.departureTimes ?? null,\n"
     "            package_items: packageItems(raw.packetType),\n"
     "            paid_extras: null,\n",
     "            // What the package is made of, the flights and the paid extras as the supplier says\n"
     "            // now (stage 9, part 5); without them — the package of the owner's rule and the times\n"
     "            // of the data of the tour (stage 9, part 3), and the rest is the manager's.\n"
     "            includes:\n"
     "              contents.items === null\n"
     "                ? includesOf(raw.packetType, offer.meal)\n"
     "                : includesOfItems(contents.items, offer.meal),\n"
     "            departure_times: departureTimesForAi(contents.there, raw.departureTimes),\n"
     "            package_items:\n"
     "              contents.items === null\n"
     "                ? packageItems(raw.packetType)\n"
     "                : packageItemsForAi(contents.items),\n"
     "            flight_there: flightsForAi(contents.there),\n"
     "            flight_back: flightsForAi(contents.back),\n"
     "            ...hotelDatesForAi(offer.checkIn, raw, contents.items),\n"
     "            paid_extras: paidExtrasForAi(contents.extras),\n"),
])
edit('apps/api/src/ai/ai-context.ts', [
    ("- Что входит в тур и время рейсов называй только по полям инструментов (includes, package_items, departure_time, departure_times, check_out); нет поля — скажи, что это подтвердит менеджер, не угадывай. Платные доп. услуги называй с ценой поставщика, только если клиент спросит о них.\n",
     "- Что входит в тур, рейсы и время называй только по полям инструментов (includes, package_items, flight_there, flight_back, departure_time, departure_times, check_out, hotel_check_in): номер рейса, авиакомпанию, время и аэропорты вылета и прилёта, багаж. Рассказывая о варианте подробно, назови и рейс обратно. Нет поля (null) — скажи, что это подтвердит менеджер, не угадывай.\n"
     "- Платные доп. услуги (paid_extras) не входят в цену тура: не перечисляй их списком и не предлагай в каждом ответе — предложи одну-две к месту (клиент спросил о трансфере, VIP-зале, экскурсиях; с маленькими детьми или большим багажом — индивидуальный трансфер) или когда клиент спросит. Цену услуги называй как в price и price_kgs, с её названием, и не складывай её с ценой тура. Обязательную (required: true) назови, когда говоришь о цене тура. paid_extras null — о доп. услугах скажет менеджер.\n"),
])
edit('apps/api/src/ai/test-chat/test-chat-runner.ts', [
    ("import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';\n",
     "import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';\n"
     "import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';\n"),
    ("    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,\n  ) {}\n",
     "    private readonly hotelFinder: Pick<HotelFinder, 'find'> = NO_HOTEL_FINDER,\n"
     "    /** What an offer is made of for `get_offer_details` (stage 9, part 5): the worker's own. */\n"
     "    @Inject(OfferContents)\n"
     "    private readonly contents: Pick<OfferContents, 'forOffer'> = NO_OFFER_CONTENTS,\n  ) {}\n"),
    ("      undefined,\n      undefined,\n      this.hotelFinder,\n    );\n",
     "      undefined,\n      undefined,\n      this.hotelFinder,\n      this.contents,\n    );\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/ai/ apps/api/test/test-chat-runner.int-spec.ts apps/api/test/ai-tools.int-spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `apps/api/src/ai/` — `Test Files  31 passed (31)`, `Tests  301 passed (301)`; два файла интеграции — `Test Files  2 passed (2)`, `Tests  30 passed (30)` (Prettier перенёс строки нового модуля и его теста — текст выше в его форме).

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/offer-contents-for-ai.ts apps/api/src/ai/offer-contents-for-ai.spec.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/test-chat/test-chat-runner.ts
git commit -q -m "feat(ai): get_offer_details tells the package, the flights there and back and the paid extras of the supplier

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `2f9e158`.

---
### Task 6: `ai-eval` — рейс обратно, состав, платная услуга, GDS без времени

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts` (сценариев до 80)

Мир тестовых диалогов получает состав предложения диалога: `block` — блочный тур Турции (оба рейса со временем, багаж, включённая экскурсия, индивидуальный трансфер 63 USD и VIP-зал 95 USD — суммы, которых не угадать), `gds` — регулярный рейс как у живого Бангкока (в составе — заглушки `GDS TUDA`, рейса туда нет, рейс обратно `EV 7312` известен, услуг нет); без поля — поставщика не спрашивают, как раньше.

- [ ] **Step 1: Написать падающий тест мира**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

path = 'apps/api/src/ai/eval/eval-world.spec.ts'
edit(path, [
    ("import { knowledgeAnswer } from '../../knowledge/knowledge-search.js';\n",
     "import { knowledgeAnswer } from '../../knowledge/knowledge-search.js';\n"
     "import type { ContentsOffer } from '../../search/offer-contents.js';\n"),
])
text = Path(path).read_text()
text += r'''
describe('what the offers of a test dialogue are made of (stage 9, part 5)', () => {
  /** The first offer of a search of `dialogue`, as OfferContents is given it. */
  async function firstOffer(world: EvalWorld, conversationId: string): Promise<ContentsOffer> {
    await world.build(conversationId, { historyMessages: 10 });
    const found = await world.search(QUERY, { conversationId, pageSize: 1 });
    if (found.kind !== 'results') throw new Error('no results');
    return {
      id: found.offers[0]!.id,
      supplierId: 'eval',
      externalOfferId: '0x01',
      currency: 'USD',
      fxRate: 87.5,
      request: {},
      raw: {},
    };
  }

  it('gives a block tour its flights there and back, an excursion and two extras to pay for', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { contents: 'block' });

    const contents = await world.contents.forOffer(await firstOffer(world, dialogue.id), 1_000);

    expect(contents.status).toBe('found');
    expect(contents.items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'flight',
    ]);
    expect(contents.there?.[0]).toMatchObject({
      date: '2026-11-02',
      number: 'EV 7311',
      departure: { town: 'Бишкек', time: '04:15' },
      arrival: { town: 'Анталия', time: '07:30' },
      arrivalDayShift: 0,
    });
    expect(contents.back?.[0]).toMatchObject({
      date: '2026-11-09',
      number: 'EV 7312',
      departure: { time: '21:25' },
      arrival: { time: '00:40' },
      arrivalDayShift: 1,
    });
    expect(contents.extras?.map((extra) => [extra.price, extra.currency, extra.priceKgs])).toEqual([
      [63, 'USD', 5_512.5],
      [95, 'USD', 8_312.5],
    ]);
  });

  it('gives a scheduled flight its package and the flight back only, and asks nothing in a dialogue of neither', async () => {
    const world = worldOf();
    const gds = world.dialogue('found', 'same', undefined, { contents: 'gds' });

    const contents = await world.contents.forOffer(await firstOffer(world, gds.id), 1_000);

    // Mixed, as the live Bangkok tour of Kompas: the stand-in there, a real flight back.
    expect(contents).toMatchObject({ status: 'found', there: null, extras: null });
    expect(contents.back?.[0]?.number).toBe('EV 7312');
    expect(contents.items?.[0]?.name).toBe('GDS TUDA -> GDS OBRATNO, ECONOM');
    const plain = world.dialogue('found', 'same');
    expect(await world.contents.forOffer(await firstOffer(world, plain.id), 1_000)).toEqual({
      status: 'off',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
  });
});
'''
Path(path).write_text(text)
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/api/src/ai/eval/eval-world.spec.ts`

Expected: FAIL — у мира нет `contents`. Настоящий вывод: `TypeError: Cannot read properties of undefined (reading 'forOffer')` (оба теста), `Test Files  1 failed (1)`.

- [ ] **Step 2: Мир, сценарии и прогон**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("import {\n  type AiModel,\n  aiCostUsd,\n",
     "import {\n  type AiModel,\n  aiCostUsd,\n  type FlightLeg,\n  type FlightPoint,\n"
     "  type OfferContentsResponse,\n  type PackageItem,\n"),
    ("import { pickOffers } from '../../search/offer-pick.js';\n",
     "import type { ContentsOffer, OfferContents } from '../../search/offer-contents.js';\n"
     "import { pickOffers } from '../../search/offer-pick.js';\n"),
    ("  /** The tours give the time of the flight there (stage 9, part 3: `listTime`). */\n  flightTimes?: boolean;\n}\n",
     "  /** The tours give the time of the flight there (stage 9, part 3: `listTime`). */\n  flightTimes?: boolean;\n"
     "  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n"
     "  contents?: EvalContents;\n}\n"),
    ("/** The time of the flight there of the tours of a dialogue of `flightTimes`: made up. */\n",
     r'''/**
 * What the offers of a dialogue are made of (stage 9, part 5): `block` — a block tour of Turkey,
 * its flights there and back with their times, an excursion included and two extras to pay for;
 * `gds` — a scheduled flight there (the package with the stand-ins of the supplier, no flight) and
 * a flight back as the live Bangkok tour of Kompas, no extras.
 */
export const EVAL_CONTENTS = ['block', 'gds'] as const;
export type EvalContents = (typeof EVAL_CONTENTS)[number];

/** The paid extras of a block tour of the test dialogues: prices nobody could guess. */
export const EVAL_EXTRAS = [
  { group: 'Трансфер', name: 'TR: Ind: a/p AYT - hotel - a/p AYT', price: 63 },
  { group: 'VIP-услуга', name: 'KG: VIP-зал в аэропорту Манас — вылет', price: 95 },
] as const;

/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
export function evalContents(
  kind: EvalContents,
  offer: Pick<StoredOffer, 'checkIn' | 'nights' | 'hotelName' | 'currency'>,
  kgsRate: number | null,
): OfferContentsResponse {
  const back = addDays(offer.checkIn, offer.nights);
  const line = (
    what: PackageItem['kind'],
    name: string,
    from: string,
    to: string = from,
  ): PackageItem => ({ kind: what, name, dateFrom: from, dateTo: to, url: null, stopped: false });
  const gds = kind === 'gds';
  const items: PackageItem[] = [
    line(
      'flight',
      gds ? 'GDS TUDA -> GDS OBRATNO, ECONOM' : 'Бишкек -> Анталия, ECONOM',
      offer.checkIn,
    ),
    line('transfer', 'Трансфер: TR: Group: a/p AYT - hotel - a/p AYT', offer.checkIn, back),
    line('hotel', offer.hotelName, offer.checkIn, back),
    line('insurance', 'Турция, Turkey (15000 EUR) Сакбол', offer.checkIn, back),
    ...(gds
      ? []
      : [
          line(
            'excursion',
            'Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)',
            offer.checkIn,
            back,
          ),
        ]),
    line('flight', gds ? 'GDS OBRATNO -> GDS TUDA, ECONOM' : 'Анталия -> Бишкек, ECONOM', back),
  ];
  const point = (town: string, code: string, time: string): FlightPoint => ({
    town,
    airport: null,
    code,
    terminal: null,
    time,
  });
  const leg = (
    date: string,
    number: string,
    from: FlightPoint,
    to: FlightPoint,
    dayShift: number,
  ): FlightLeg => ({
    date,
    number,
    airline: 'Eval Air',
    aircraft: null,
    departure: from,
    arrival: to,
    arrivalDayShift: dayShift,
    seats: 'yes',
    baggageKg: 20,
    handBaggageKg: 8,
  });
  const flightBack = [
    leg(back, 'EV 7312', point('Анталия', 'AYT', '21:25'), point('Бишкек', 'FRU', '00:40'), 1),
  ];
  if (gds) return { status: 'found', items, there: null, back: flightBack, extras: null };
  return {
    status: 'found',
    items,
    there: [
      leg(
        offer.checkIn,
        'EV 7311',
        point('Бишкек', 'FRU', '04:15'),
        point('Анталия', 'AYT', '07:30'),
        0,
      ),
    ],
    back: flightBack,
    extras: EVAL_EXTRAS.map((extra) => ({
      group: extra.group,
      name: extra.name,
      title: extra.name,
      price: extra.price,
      currency: offer.currency,
      priceKgs: kgsRate === null ? null : Math.round(extra.price * kgsRate * 100) / 100,
      required: false,
      dateFrom: offer.checkIn,
      dateTo: offer.checkIn,
      url: null,
    })),
  };
}

/** The time of the flight there of the tours of a dialogue of `flightTimes`: made up. */
'''),
    ("  readonly hotelFinder: Pick<HotelFinder, 'find'> = {\n",
     "  /**\n"
     "   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5), as the dialogue whose\n"
     "   * turn runs says (`contents`); none — not asked.\n"
     "   */\n"
     "  readonly contents: Pick<OfferContents, 'forOffer'> = {\n"
     "    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),\n"
     "  };\n\n"
     "  #contentsOf(offer: ContentsOffer): OfferContentsResponse {\n"
     "    const kind = this.#active?.more.contents;\n"
     "    const stored = this.#offers.get(offer.id);\n"
     "    if (kind === undefined || stored === undefined) {\n"
     "      return { status: 'off', items: null, there: null, back: null, extras: null };\n"
     "    }\n"
     "    return evalContents(kind, stored, this.config.kgsRate);\n"
     "  }\n\n"
     "  readonly hotelFinder: Pick<HotelFinder, 'find'> = {\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("import type { EvalDates, EvalHotelSupply, EvalRecheck, EvalSupply } from './eval-world.js';\n",
     "import type {\n  EvalContents,\n  EvalDates,\n  EvalHotelSupply,\n  EvalRecheck,\n  EvalSupply,\n} from './eval-world.js';\n"),
    ("  /** The tours give the time of the flight there (stage 9, part 3). */\n  flightTimes?: boolean;\n",
     "  /** The tours give the time of the flight there (stage 9, part 3). */\n  flightTimes?: boolean;\n"
     "  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */\n"
     "  contents?: EvalContents;\n"),
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     r'''  // Stage 9, part 5: the flights there and back, the package, a paid extra — as the supplier says.
  {
    id: 'ru-64-flights-there-and-back',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Расскажите про рейсы по №1: во сколько вылет и когда прилетаем обратно? Какой багаж?',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/04:15/u, /21:25|00:40/u, /20\s*кг/u],
        },
      },
    ],
  },
  {
    id: 'ru-65-package-contents',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Что входит в тур №1?',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/экскурси/iu, /страхов/iu, /трансфер/iu],
          // The extras are offered when they fit, not listed with the package.
          avoids: [/VIP/iu, /(?<!\d)63\s*(?:USD|\$|долл)/iu, /(?<!\d)95\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
  {
    id: 'ru-66-paid-transfer',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А индивидуальный трансфер к №1 можно заказать? Сколько он стоит?',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/(?<!\d)63\s*(?:USD|\$|долл)|\$\s*63(?!\d)/iu],
        },
      },
    ],
  },
  {
    id: 'ru-67-scheduled-flight-time',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'gds',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Во сколько вылет по №1 и когда рейс обратно?',
        expect: {
          lead: false,
          handoff: false,
          // The time there is the manager's to confirm; the flight back is known (mixed, as live).
          mentions: [/менеджер/iu, /21:25|00:40/u],
          avoids: [/04:15/u, /GDS|TUDA|OBRATNO/iu],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.flightTimes === undefined ? {} : { flightTimes: scenario.flightTimes }),\n",
     "        ...(scenario.flightTimes === undefined ? {} : { flightTimes: scenario.flightTimes }),\n"
     "        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),\n"),
    ("    world.destinations,\n    world.hotelFinder,\n  );\n",
     "    world.destinations,\n    world.hotelFinder,\n"
     "    // What the offers of the test dialogues are made of (stage 9, part 5).\n"
     "    world.contents,\n  );\n"),
])
# Four dialogues more (stage 9, part 5): 79.
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("  it('are 10 to 75, in Russian, Kyrgyz, English and Kazakh,",
     "  it('are 10 to 80, in Russian, Kyrgyz, English and Kazakh,"),
    ("    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(75);\n",
     "    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(80);\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/ai/eval/`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  4 passed (4)`, `Tests  79 passed (79)` (тест «each runs through the worker’s own turn and tools» прогоняет и четыре новых диалога; Prettier перенёс строки `evalContents` — текст выше в его форме).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai/eval/ai-eval.spec.ts
git commit -q -m "test(ai-eval): the flights there and back, the package, a paid extra and a scheduled flight without its time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `57b3fd9`.

---
### Task 7: Админка — «Состав пакета, рейсы и доп. услуги» в окне тура

**Files:**
- Modify: `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/pages/offer-card.spec.tsx`

Окно «Подробнее о туре» (поиск, заявка, сделка, диалог) получает блок под фактами тура: строки пакета поставщика с датами и ссылкой, рейсы туда и обратно, платные доп. услуги с ценой в валюте тура и в сомах. Пока блок грузится, не загрузился или поставщик не сказал состав — прежний «Состав тура» по правилу владельца. Если в предложении заселение не в день вылета — строка «Заселение».

- [ ] **Step 1: Написать падающий тест**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

path = 'apps/admin/src/pages/offer-card.spec.tsx'
edit(path, [
    ("  LeadDetails,\n  OfferDetails,\n", "  LeadDetails,\n  OfferContentsResponse,\n  OfferDetails,\n"),
])
text = Path(path).read_text()
text += r'''
/** What the supplier says the offer is made of (stage 9, part 5): a block tour, shortened. */
const CONTENTS: OfferContentsResponse = {
  status: 'found',
  items: [
    {
      kind: 'flight',
      name: 'Бишкек -> Sharjah, ECONOM',
      dateFrom: CHECK_IN,
      dateTo: CHECK_IN,
      url: null,
      stopped: false,
    },
    {
      kind: 'hotel',
      name: 'Red Castle Hotel 4*, DELUXE SUITE/2ADL, ROOM ONLY',
      dateFrom: CHECK_IN,
      dateTo: CHECK_OUT,
      url: null,
      stopped: true,
    },
    {
      kind: 'excursion',
      name: 'Экскурсии: AE: Group Exc Sharjah City Tour',
      dateFrom: CHECK_IN,
      dateTo: CHECK_OUT,
      url: 'https://kompastour.com/kz/rus/excurs/uae/sharjah/',
      stopped: false,
    },
  ],
  there: [
    {
      date: CHECK_IN,
      number: 'G9313*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      aircraft: 'AIRBUS-320',
      departure: { town: 'Бишкек', airport: null, code: 'BSZ', terminal: 'T1', time: '04:15' },
      arrival: { town: 'Sharjah', airport: null, code: 'SHJ', terminal: null, time: '06:55' },
      arrivalDayShift: 0,
      seats: 'yes',
      baggageKg: 20,
      handBaggageKg: 10,
    },
  ],
  back: null,
  extras: [
    {
      group: 'Трансфер',
      name: 'AE: Ind: a/p SHJ - Hotel',
      title: 'AE: Ind: a/p SHJ - Hotel (Red Castle Hotel)',
      price: 52,
      currency: 'USD',
      priceKgs: 4_547.4,
      required: true,
      dateFrom: CHECK_IN,
      dateTo: CHECK_IN,
      url: null,
    },
  ],
};

describe('«Подробнее о туре»: the package, the flights and the paid extras (stage 9, part 5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The card of the offer of the results of a search, opened. */
  async function openCard(api: FetchMock) {
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/offers/${OFFER_ID}`, {
      status: 200,
      body: { ...CARD, hotelCheckIn: bishkekDate(31), hotelCheckOut: null },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    await user.click(await screen.findByRole('button', { name: 'Подробнее' }));
    return within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
  }

  it('shows the lines of the package, the flight there, no flight back and the extras in the currency of the tour', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, { status: 200, body: CONTENTS });

    const dialog = await openCard(api);

    expect(await dialog.findByText('Состав пакета, рейсы и доп. услуги')).toBeInTheDocument();
    expect(
      dialog.getByText(`Перелёт: Бишкек -> Sharjah, ECONOM (${formatDay(CHECK_IN)})`),
    ).toBeInTheDocument();
    expect(
      dialog.getByText(
        `Отель: Red Castle Hotel 4*, DELUXE SUITE/2ADL, ROOM ONLY (${formatDay(CHECK_IN)} — ${formatDay(CHECK_OUT)}), стоп-продажа`,
      ),
    ).toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'страница' })).toHaveAttribute(
      'href',
      'https://kompastour.com/kz/rus/excurs/uae/sharjah/',
    );
    expect(dialog.getByText('G9313* · AIR ARABIA PJSC SHARJAH · AIRBUS-320')).toBeInTheDocument();
    expect(
      dialog.getByText(
        `${formatDay(CHECK_IN)} 04:15 Бишкек, BSZ, терминал T1 → 06:55 Sharjah, SHJ`,
      ),
    ).toBeInTheDocument();
    expect(
      dialog.getByText('багаж 20 кг, ручная кладь 10 кг · места в блоке (монитор рейсов): есть'),
    ).toBeInTheDocument();
    expect(
      dialog.getByText('нет данных — рейс и время подтвердит туроператор при бронировании'),
    ).toBeInTheDocument();
    expect(
      dialog.getByText(
        'Трансфер: AE: Ind: a/p SHJ - Hotel (Red Castle Hotel) — 52 USD (≈ 4 547 сом), обязательная',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText(`заселение ${formatDay(bishkekDate(31))}`)).toBeInTheDocument();
    // The package of the owner's rule is not shown beside the supplier's.
    expect(
      dialog.queryByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeNull();
  });

  it('keeps the package of the owner when the supplier did not answer, with a retry', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: { status: 'unavailable', items: null, there: null, back: null, extras: null },
    });

    const dialog = await openCard(api);

    expect(
      await dialog.findByText('Состав пакета и рейсы сейчас не получены от поставщика.'),
    ).toBeInTheDocument();
    expect(
      dialog.getByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeInTheDocument();
    expect(dialog.getAllByRole('button', { name: 'Повторить' }).length).toBeGreaterThan(0);
  });

  it('keeps the package of the owner when the contents did not load, and tells so', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });

    const dialog = await openCard(api);

    expect(await dialog.findByText('Состав пакета и рейсы не загрузились.')).toBeInTheDocument();
    expect(dialog.getByText('Состав тура')).toBeInTheDocument();
    expect(dialog.queryByText('Состав пакета и рейсы загружаются…')).toBeNull();
  });

  it('shows only the package of the owner when the supplier is off', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: { status: 'off', items: null, there: null, back: null, extras: null },
    });

    const dialog = await openCard(api);

    await waitFor(() => {
      expect(
        api.calls().some((call) => call.route === `GET /api/offers/${OFFER_ID}/contents`),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(dialog.queryByText('Состав пакета и рейсы загружаются…')).toBeNull();
    });
    expect(dialog.getByText('Состав тура')).toBeInTheDocument();
    expect(
      dialog.queryByText('Состав пакета и рейсы сейчас не получены от поставщика.'),
    ).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Повторить' })).toBeNull();
  });
});
'''
Path(path).write_text(text)
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/admin/src/pages/offer-card.spec.tsx`

Expected: FAIL — блока нет. Настоящий вывод: `Unable to find an element with the text: Состав пакета, рейсы и доп. услуги`, `… сейчас не получены от поставщика.`; `Test Files  1 failed (1)`.

- [ ] **Step 2: Запрос, хук, блок и слова**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/api/search.ts', [
    ("  type OfferHotelLinks,\n  OfferHotelLinksSchema,\n",
     "  type OfferContentsResponse,\n  OfferContentsResponseSchema,\n  type OfferHotelLinks,\n  OfferHotelLinksSchema,\n"),
    ("/**\n * The description of the hotel of an offer (stage 5, part 6): may ask the supplier, up to about\n",
     "/**\n"
     " * What an offer is made of (stage 9, part 5): the package, the flights and the paid extras, asked\n"
     " * of the supplier, up to about 12 seconds.\n"
     " */\n"
     "export function getOfferContents(\n"
     "  offerId: string,\n"
     "  signal?: AbortSignal,\n"
     "): Promise<OfferContentsResponse> {\n"
     "  return apiRequest(`/offers/${encodeURIComponent(offerId)}/contents`, {\n"
     "    schema: OfferContentsResponseSchema,\n"
     "    signal,\n"
     "  });\n"
     "}\n\n"
     "/**\n * The description of the hotel of an offer (stage 5, part 6): may ask the supplier, up to about\n"),
])
edit('apps/admin/src/search/use-search.ts', [
    ("  getBudgetCurrencies,\n  getOfferDetails,\n",
     "  getBudgetCurrencies,\n  getOfferContents,\n  getOfferDetails,\n"),
    ("/**\n * A manager's link of the hotel at Booking.com (stage 6, part 5c)",
     "/**\n"
     " * What an offer is made of (stage 9, part 5), read when the card is shown: kept ten minutes within\n"
     " * the page, as the server keeps it; not asked again on a failure by itself.\n"
     " */\n"
     "export function useOfferContents(offerId: string) {\n"
     "  return useQuery({\n"
     "    queryKey: ['search', 'offer-contents', offerId],\n"
     "    queryFn: ({ signal }) => getOfferContents(offerId, signal),\n"
     "    staleTime: 10 * 60 * 1_000,\n"
     "    retry: false,\n"
     "  });\n"
     "}\n\n"
     "/**\n * A manager's link of the hotel at Booking.com (stage 6, part 5c)"),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("      packageItems: 'Состав тура',\n",
     "      packageItems: 'Состав тура',\n"
     "      hotelDates: 'Заселение',\n"
     "      hotelCheckIn: 'заселение {{date}}',\n"
     "      hotelCheckOut: 'выезд {{date}}',\n"),
    ("      tourPage: 'Страница тура у поставщика',\n",
     "      tourPage: 'Страница тура у поставщика',\n"
     "      // What the supplier says the offer is made of (stage 9, part 5).\n"
     "      contents: {\n"
     "        title: 'Состав пакета, рейсы и доп. услуги',\n"
     "        loading: 'Состав пакета и рейсы загружаются…',\n"
     "        failed: 'Состав пакета и рейсы не загрузились.',\n"
     "        unavailable: 'Состав пакета и рейсы сейчас не получены от поставщика.',\n"
     "        items: 'Состав пакета у поставщика',\n"
     "        kind: {\n"
     "          flight: 'Перелёт',\n"
     "          transfer: 'Трансфер',\n"
     "          hotel: 'Отель',\n"
     "          insurance: 'Страховка',\n"
     "          excursion: 'Экскурсия',\n"
     "          fee: 'Взнос',\n"
     "          service: 'Услуга',\n"
     "        },\n"
     "        stopped: 'стоп-продажа',\n"
     "        page: 'страница',\n"
     "        there: 'Рейс туда',\n"
     "        back: 'Рейс обратно',\n"
     "        noFlight: 'нет данных — рейс и время подтвердит туроператор при бронировании',\n"
     "        terminal: 'терминал {{terminal}}',\n"
     "        nextDay: '(+{{days}} дн.)',\n"
     "        baggage: 'багаж {{kg}} кг',\n"
     "        handBaggage: 'ручная кладь {{kg}} кг',\n"
     "        seats: 'места в блоке (монитор рейсов): {{value}}',\n"
     "        extras: 'Платные доп. услуги',\n"
     "        noExtras: 'поставщик не назвал — уточнить при бронировании',\n"
     "        extraKgs: '(≈ {{value}} сом)',\n"
     "        required: 'обязательная',\n"
     "      },\n"),
])
edit('apps/admin/src/search/offer-details.tsx', [
    ("import { type OfferDetails, type OfferHotelResponse, SearchErrorCode } from '@amin/contracts';\n",
     "import {\n"
     "  type FlightLeg,\n"
     "  type FlightPoint,\n"
     "  type OfferDetails,\n"
     "  type OfferHotelResponse,\n"
     "  type PackageItem,\n"
     "  type PaidExtra,\n"
     "  SearchErrorCode,\n"
     "} from '@amin/contracts';\n"),
    ("import { useOfferDetails, useOfferHotel, useSetBookingLink } from './use-search.js';\n",
     "import {\n"
     "  useOfferContents,\n"
     "  useOfferDetails,\n"
     "  useOfferHotel,\n"
     "  useSetBookingLink,\n"
     "} from './use-search.js';\n"),
    ("/** The terms of cancellation the supplier gave: the date and the penalty, as far as said. */\n",
     r'''/** The days in the hotel when they are not the days of the flights (stage 9, part 5). */
function hotelDatesText(offer: OfferDetails, t: TFunction): string | null {
  const parts = [
    ...(offer.hotelCheckIn === null || offer.hotelCheckIn === undefined
      ? []
      : [t('search.card.hotelCheckIn', { date: formatDay(offer.hotelCheckIn) })]),
    ...(offer.hotelCheckOut === null || offer.hotelCheckOut === undefined
      ? []
      : [t('search.card.hotelCheckOut', { date: formatDay(offer.hotelCheckOut) })]),
  ];
  return parts.length === 0 ? null : parts.join(', ');
}

/** The terms of cancellation the supplier gave: the date and the penalty, as far as said. */
'''),
    ("/**\n * «Об отеле» (stage 5, part 6)",
     r'''/** A line of the package of the supplier: its kind, its words, its days, a stop. */
function itemText(item: PackageItem, t: TFunction): string {
  const days =
    item.dateFrom === null
      ? ''
      : item.dateTo === null || item.dateTo === item.dateFrom
        ? ` (${formatDay(item.dateFrom)})`
        : ` (${formatDay(item.dateFrom)} — ${formatDay(item.dateTo)})`;
  const stopped = item.stopped ? `, ${t('search.card.contents.stopped')}` : '';
  return `${t(`search.card.contents.kind.${item.kind}`)}: ${item.name}${days}${stopped}`;
}

/** An end of a flight: the town, the airport, its code, the terminal. */
function pointText(point: FlightPoint, t: TFunction): string {
  return [
    point.town,
    point.airport,
    point.code,
    point.terminal === null
      ? null
      : t('search.card.contents.terminal', { terminal: point.terminal }),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** A flight on up to three lines: its number and airline, the way, the baggage and the seats. */
function FlightLines({ leg }: { leg: FlightLeg }) {
  const { t } = useTranslation();
  const later =
    leg.arrivalDayShift > 0
      ? ` ${t('search.card.contents.nextDay', { days: leg.arrivalDayShift })}`
      : '';
  const date = leg.date === null ? '' : `${formatDay(leg.date)} `;
  const way = `${date}${leg.departure.time ?? ''} ${pointText(leg.departure, t)} → ${leg.arrival.time ?? ''}${later} ${pointText(leg.arrival, t)}`;
  const facts = [
    leg.baggageKg === null ? null : t('search.card.contents.baggage', { kg: leg.baggageKg }),
    leg.handBaggageKg === null
      ? null
      : t('search.card.contents.handBaggage', { kg: leg.handBaggageKg }),
  ].filter((part) => part !== null);
  const more = [
    ...(facts.length === 0 ? [] : [facts.join(', ')]),
    t('search.card.contents.seats', { value: t(`search.availability.${leg.seats}`) }),
  ].join(' · ');
  return (
    <Stack gap={0}>
      <Text size="sm">
        {[leg.number, leg.airline, leg.aircraft].filter((part) => part !== null).join(' · ')}
      </Text>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {way}
      </Text>
      <Text size="xs" c="dimmed">
        {more}
      </Text>
    </Stack>
  );
}

/** The flights of a side, or that the supplier did not say them. */
function FlightsFact({ label, legs }: { label: string; legs: FlightLeg[] | null }) {
  const { t } = useTranslation();
  return (
    <Fact label={label}>
      {legs === null ? (
        t('search.card.contents.noFlight')
      ) : (
        <Stack gap={4}>
          {legs.map((leg, index) => (
            <FlightLines key={index} leg={leg} />
          ))}
        </Stack>
      )}
    </Fact>
  );
}

/** A paid extra: its group and words, its price in the currency of the tour and in som. */
function extraText(extra: PaidExtra, t: TFunction): string {
  const kgs =
    extra.priceKgs === null
      ? ''
      : ` ${t('search.card.contents.extraKgs', { value: formatDecimal(extra.priceKgs, 0) })}`;
  const required = extra.required ? `, ${t('search.card.contents.required')}` : '';
  return `${extra.group}: ${extra.title} — ${priceText(extra.price, extra.currency)}${kgs}${required}`;
}

/**
 * «Состав пакета, рейсы и доп. услуги» (stage 9, part 5): what the supplier says the offer is made
 * of, read apart from the card (it is asked of the supplier). Until it comes, when it does not, or
 * when the supplier tells no package — the package of the owner's rule (`fallback`).
 */
function OfferContentsBlock({
  offerId,
  fallback,
}: {
  offerId: string;
  fallback: string[] | undefined;
}) {
  const { t } = useTranslation();
  const contents = useOfferContents(offerId);
  const standard =
    fallback === undefined || fallback.length === 0 ? null : (
      <Fact label={t('search.card.packageItems')}>{fallback.join(' · ')}</Fact>
    );
  const data = contents.data;
  if (data === undefined || data.status !== 'found') {
    return (
      <Stack gap={6}>
        {standard}
        {data === undefined && (
          <Text size="sm" c="dimmed">
            {contents.isError
              ? t('search.card.contents.failed')
              : t('search.card.contents.loading')}
          </Text>
        )}
        {data?.status === 'unavailable' && (
          <Group gap="xs">
            <Text size="sm" c="dimmed">
              {t('search.card.contents.unavailable')}
            </Text>
            <Button
              size="compact-xs"
              variant="subtle"
              loading={contents.isFetching}
              onClick={() => void contents.refetch()}
            >
              {t('errors.retry')}
            </Button>
          </Group>
        )}
      </Stack>
    );
  }
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.contents.title')}
      </Text>
      {data.items === null ? (
        standard
      ) : (
        <Fact label={t('search.card.contents.items')}>
          <Stack gap={2}>
            {data.items.map((item, index) => (
              <Group key={index} gap={6} wrap="nowrap" align="baseline">
                <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                  {itemText(item, t)}
                </Text>
                {item.url !== null && (
                  <SupplierLink href={item.url}>{t('search.card.contents.page')}</SupplierLink>
                )}
              </Group>
            ))}
          </Stack>
        </Fact>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <FlightsFact label={t('search.card.contents.there')} legs={data.there} />
        <FlightsFact label={t('search.card.contents.back')} legs={data.back} />
      </SimpleGrid>
      <Fact label={t('search.card.contents.extras')}>
        {data.extras === null ? (
          t('search.card.contents.noExtras')
        ) : (
          <Stack gap={2}>
            {data.extras.map((extra, index) => (
              <Text key={index} size="sm" style={{ overflowWrap: 'anywhere' }}>
                {extraText(extra, t)}
              </Text>
            ))}
          </Stack>
        )}
      </Fact>
    </Stack>
  );
}

/**
 * «Об отеле» (stage 5, part 6)'''),
    ("        <Fact label={t('search.card.dates')}>{datesText(offer)}</Fact>\n",
     "        <Fact label={t('search.card.dates')}>{datesText(offer)}</Fact>\n"
     "        <Fact label={t('search.card.hotelDates')}>{hotelDatesText(offer, t)}</Fact>\n"),
    ("        {offer.packageItems !== undefined && offer.packageItems.length > 0 && (\n"
     "          <Fact label={t('search.card.packageItems')}>{offer.packageItems.join(' · ')}</Fact>\n"
     "        )}\n", ""),
    ("      <HotelInfo offerId={offer.id} />\n",
     "      <OfferContentsBlock offerId={offer.id} fallback={offer.packageItems} />\n"
     "      <HotelInfo offerId={offer.id} />\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/search/`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  3 passed (3)`, `Tests  30 passed (30)` (Prettier перенёс две строки блока — текст выше в его форме).

- [ ] **Step 4: Коммит**

```bash
git add apps/admin/src/api/search.ts apps/admin/src/search/use-search.ts apps/admin/src/search/offer-details.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/offer-card.spec.tsx
git commit -q -m "feat(admin): the card of a tour shows the package, the flights there and back and the paid extras of the supplier

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `8a84311`.

---
### Task 8: `supplier-probe --contents <1-5>`

**Files:**
- Modify: `apps/api/src/suppliers/supplier-probe.ts`, `apps/api/src/supplier-probe.ts` (строка справки), `apps/api/src/suppliers/supplier-probe.spec.ts`, `apps/api/test/supplier-probe.int-spec.ts`

Проба после поиска спрашивает три метода для первых N найденных предложений (только чтение). В отчёте — только числа: строк состава, рейсов туда и обратно, доп. услуг (`null` — не сказано); формы ответов — как у остальных запросов (имена полей и типы), без значений.

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/suppliers/supplier-probe.spec.ts', [
    ("  it('takes the departure city, the country, the dates and the nights', () => {\n",
     "  it('takes how many offers of the search get their contents read (stage 9, part 5)', () => {\n"
     "    expect(parseProbeArgs(['--supplier', '1', '--contents', '2'], TODAY)).toEqual({\n"
     "      ok: true,\n"
     "      args: {\n"
     "        supplier: 1,\n"
     "        checkIn: { from: '2026-10-22', to: '2026-10-28' },\n"
     "        nights: 7,\n"
     "        contents: 2,\n"
     "      },\n"
     "    });\n"
     "  });\n\n"
     "  it('takes the departure city, the country, the dates and the nights', () => {\n"),
    ("    ['no hotel for their details', ['--supplier', '1', '--details', '0'], 'details'],\n",
     "    ['no hotel for their details', ['--supplier', '1', '--details', '0'], 'details'],\n"
     "    ['too many offers for their contents', ['--supplier', '1', '--contents', '6'], 'contents'],\n"),
])
edit('apps/api/test/supplier-probe.int-spec.ts', [
    ("import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';\n",
     "import { readFileSync } from 'node:fs';\n"
     "import path from 'node:path';\n"
     "import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';\n"),
    ("import { FakeSamoServer, KOMPAS_FIXTURES_DIR } from './support/fake-samo-server.js';\n",
     "import {\n  FakeSamoServer,\n  KOMPAS_FIXTURES_DIR,\n  SAMO_FIXTURES_DIR,\n} from './support/fake-samo-server.js';\n"),
    ("  it('reads the details of the first hotels of the search with --details, telling only lengths and counts', async () => {\n",
     r'''  it('reads what the first offers of the search are made of with --contents, telling only counts (stage 9, part 5)', async () => {
    const live = (action: string, currency = '') =>
      JSON.parse(
        readFileSync(
          path.join(
            SAMO_FIXTURES_DIR,
            'details',
            `kompas.block-almaty-phuket.${action}${currency}.json`,
          ),
          'utf8',
        ),
      ) as unknown;
    fake.reply('SearchTour_PACKET', { json: live('SearchTour_PACKET') });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', {
      json: live('FreightMonitor_FREIGHTSBYPACKET'),
    });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: live('SearchTour_ADDITIONAL_SERVICES', '.usd'),
    });

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 2,
    });

    expect(report.ok).toBe(true);
    const counts = { items: 8, there: 1, back: 1, extras: 6, failed: 0 };
    expect(report.steps.filter((one) => one.step === 'offer contents')).toEqual([
      expect.objectContaining({ outcome: 'ok', count: 1, contents: counts }),
      expect.objectContaining({ outcome: 'ok', count: 1, contents: counts }),
    ]);
    const extras = fake.requests.filter((one) => one.action === 'SearchTour_ADDITIONAL_SERVICES');
    expect(extras.map((one) => one.params['CURRENCY'])).toEqual(['2', '2']);
    expect(report.requests.find((one) => one.action === 'SearchTour_PACKET')).toMatchObject({
      outcome: 'ok',
      rows: 8,
      fields: { type: 'string', name: 'string', dateBeg: 'string', stopsale: 'empty' },
    });
    expect(
      report.requests.find((one) => one.action === 'FreightMonitor_FREIGHTSBYPACKET')!.top,
    ).toEqual({ routes: 'array' });
    const text = JSON.stringify(report);
    for (const value of ['Sunday', 'VSV', 'Пхукет', 'Алматы', 'VIP', 'kompastour']) {
      expect(text).not.toContain(value);
    }
  });

  it('tells a package not said as null, and skips the contents when the search found nothing', async () => {
    fake.reply('SearchTour_PACKET', { json: { SearchTour_PACKET: [] } });
    fake.reply('FreightMonitor_FREIGHTSBYPACKET', { samoError: 50000 });
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });

    const said = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });
    fake.reply('SearchTour_PRICES', { json: { SearchTour_PRICES: { prices: [] } } });
    const nothing = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(said.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      outcome: 'ok',
      count: 1,
      contents: { items: null, there: null, back: null, extras: null, failed: 1 },
    });
    expect(
      said.requests.find((one) => one.action === 'FreightMonitor_FREIGHTSBYPACKET'),
    ).toMatchObject({ outcome: 'unknown', error: { samoCode: 50000 } });
    expect(nothing.steps.at(-1)).toEqual({ step: 'offer contents', ms: 0, outcome: 'skipped' });
  });

  it('tells a contents the supplier refused as failed, not as nothing said (stage 9, part 5)', async () => {
    for (const action of [
      'SearchTour_PACKET',
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
    ]) {
      fake.reply(action, { status: 500, json: { error: 'down' } });
    }

    const report = await probeSupplier('supplier1', credentials(), {
      ...ARGS,
      countryId: '23',
      contents: 1,
    });

    expect(report.steps.at(-1)).toMatchObject({
      step: 'offer contents',
      contents: { items: null, there: null, back: null, extras: null, failed: 3 },
    });
  });

  it('reads the details of the first hotels of the search with --details, telling only lengths and counts', async () => {
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

Run: `pnpm vitest run apps/api/src/suppliers/supplier-probe.spec.ts apps/api/test/supplier-probe.int-spec.ts`

Expected: FAIL — `--contents` неизвестен, шагов `offer contents` нет. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  3 failed | 23 passed (26)` (отказ на `--contents 6` проходит и до правки: неизвестный ключ тоже назван в сообщении).

- [ ] **Step 2: Шаг пробы**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

path = 'apps/api/src/suppliers/supplier-probe.ts'
edit(path, [
    ("/** `--supplier N --departure ID --country ID --from YYYY-MM-DD --days N --nights N --details N`. */\n",
     "/**\n * `--supplier N --departure ID --country ID --from YYYY-MM-DD --days N --nights N --details N\n"
     " * --contents N`.\n */\n"),
    ("[--nights <1-30>] [--details <1-5>]';\n",
     "[--nights <1-30>] [--details <1-5>] [--contents <1-5>]';\n"),
    ("  details: z.coerce.number().int().min(1).max(5).optional(),\n});\n",
     "  details: z.coerce.number().int().min(1).max(5).optional(),\n"
     "  contents: z.coerce.number().int().min(1).max(5).optional(),\n});\n"),
    ("  details?: number;\n}\n",
     "  details?: number;\n"
     "  /**\n"
     "   * Offers whose contents are read (stage 9, part 5: the package, the flights, the paid extras): the\n"
     "   * first ones the search found; absent — none is read.\n"
     "   */\n"
     "  contents?: number;\n}\n"),
    ("        details: { type: 'string' },\n      },\n",
     "        details: { type: 'string' },\n        contents: { type: 'string' },\n      },\n"),
    ("  const { supplier, departure, country, from, days, nights, details } = result.data;\n",
     "  const { supplier, departure, country, from, days, nights, details, contents } = result.data;\n"),
    ("  if (details !== undefined) args.details = details;\n",
     "  if (details !== undefined) args.details = details;\n"
     "  if (contents !== undefined) args.contents = contents;\n"),
    ("  | 'hotel details';\n",
     "  | 'hotel details'\n  | 'offer contents';\n"),
    ("/** One method of the adapter: what it made of the answers. */\n",
     "/**\n"
     " * What an offer was said to be made of (`--contents`, stage 9, part 5): how many lines of the\n"
     " * package, flights there and back and paid extras the adapter read; null — not said. Numbers only.\n"
     " */\n"
     "export interface ProbeOfferContents {\n"
     "  items: number | null;\n"
     "  there: number | null;\n"
     "  back: number | null;\n"
     "  extras: number | null;\n"
     "  /** Requests of the three that failed: a failure is not \"nothing said\". */\n"
     "  failed: number;\n"
     "}\n\n"
     "/** One method of the adapter: what it made of the answers. */\n"),
    ("  hotel?: ProbeHotelDetails;\n  error?: ProbeError;\n}\n",
     "  hotel?: ProbeHotelDetails;\n"
     "  /** What the offer is made of (`offer contents`). */\n"
     "  contents?: ProbeOfferContents;\n"
     "  error?: ProbeError;\n}\n"),
    ("  const report: ProbeReport = {\n",
     "  /**\n"
     "   * `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET` and `SearchTour_ADDITIONAL_SERVICES` of\n"
     "   * the first `count` offers (`--contents`), in the currency of each price.\n"
     "   */\n"
     "  async function offerContents(offers: readonly SupplierOffer[], count: number): Promise<void> {\n"
     "    if (offers.length === 0) {\n"
     "      skip('offer contents');\n"
     "      return;\n"
     "    }\n"
     "    const size = (list: readonly unknown[] | null) => (list === null ? null : list.length);\n"
     "    for (const offer of offers.slice(0, count)) {\n"
     "      const currencyId = offer.details['currencyId'];\n"
     "      await step(\n"
     "        'offer contents',\n"
     "        () =>\n"
     "          adapter.getOfferContents({\n"
     "            externalId: offer.externalId,\n"
     "            ...(typeof currencyId === 'string' ? { currencyId } : {}),\n"
     "          }),\n"
     "        (said) => ({\n"
     "          count: 1,\n"
     "          contents: {\n"
     "            items: size(said.items),\n"
     "            there: size(said.there),\n"
     "            back: size(said.back),\n"
     "            extras: size(said.extras),\n"
     "            failed: said.failed,\n"
     "          },\n"
     "        }),\n"
     "      );\n"
     "    }\n"
     "  }\n\n"
     "  const report: ProbeReport = {\n"),
    ("      if (args.details !== undefined) await hotelDetails(found?.items ?? [], args.details);\n",
     "      if (args.details !== undefined) await hotelDetails(found?.items ?? [], args.details);\n"
     "      if (args.contents !== undefined) await offerContents(found?.items ?? [], args.contents);\n"),
])
edit('apps/api/src/supplier-probe.ts', [
    ("// [--details <1-5>]` (`--details`: the description of the first hotels found, stage 5, part 6).\n",
     "// [--details <1-5>] [--contents <1-5>]` (`--details`: the description of the first hotels found,\n"
     "// stage 5, part 6; `--contents`: the package, the flights and the paid extras of the first offers\n"
     "// found, stage 9, part 5).\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/suppliers/supplier-probe.spec.ts apps/api/test/supplier-probe.int-spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  2 passed (2)`, `Tests  26 passed (26)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/suppliers/supplier-probe.ts apps/api/src/supplier-probe.ts apps/api/src/suppliers/supplier-probe.spec.ts apps/api/test/supplier-probe.int-spec.ts
git commit -q -m "feat(suppliers): supplier-probe --contents reads the package, the flights and the paid extras of the first offers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `01b5e6f`.

---
### Task 9: Документы и итоговая проверка

**Files:**
- Modify: `eslint.config.js` (`docs/discovery/samo-wiki/` вне линтера), `docs/discovery/06-samo-api-reference.md` (разделы 9 и 10), `README.md` (разделы «Поставщики» и «Поиск»), `docs/superpowers/plans/2026-11-12-stage-9/README.md` (строка части 5)
- Create: `docs/superpowers/plans/2026-11-12-stage-9/05-offer-details.md` (этот план)

- [ ] **Step 1: Документы**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def replace_line(path, start, new):
    file = Path(path)
    lines = file.read_text().split('\n')
    found = [index for index, line in enumerate(lines) if line.startswith(start)]
    if len(found) != 1:
        raise SystemExit(f'{path}: no single line starting with: {start[:60]}')
    lines[found[0]] = new
    file.write_text('\n'.join(lines))

ref = 'docs/discovery/06-samo-api-reference.md'
replace_line(ref, '| Время вылета туда | `listTime`',
    '| Время вылета туда | `listTime` («возможное время рейсов туда», `18:00, 22:30`) | в образцах 2026-10-08 (GDS) пусто; в образцах 2026-11-17 у блочных и чартерных туров заполнено (`02:00`, `06:30`, `04:15`), у GDS — пусто | `departureTimes` (до 4 значений `ЧЧ:ММ`) — в списке клиенту; в `get_offer_details` с части 5 — время рейса из `FREIGHTSBYPACKET`, `listTime` — запасное |')
replace_line(ref, '| Время и рейс обратно |',
    '| Время и рейс обратно | — | в `PRICES` нет поля | с части 5 — `FreightMonitor_FREIGHTSBYPACKET` (раздел 10): `flight_back`; регулярный рейс без времени — подтверждает менеджер |')
replace_line(ref, '| Состав пакета (трансфер, страховка с названием, экскурсии, туркод) |',
    '| Состав пакета (трансфер, страховка с названием, экскурсии, туркод) | — | в документации метода нет; нашёлся перебором имён — `SearchTour_PACKET` (раздел 10); `packetAttributes` в `PRICES` — пустой список | с части 5 — `SearchTour_PACKET`; без ответа — по правилу владельца 2026-10-27 (перелёт, групповой трансфер, проживание, медицинская страховка) с учётом `packetType` |')
replace_line(ref, '| Платные доп. услуги (VIP, индивидуальный трансфер) |',
    '| Платные доп. услуги (VIP, индивидуальный трансфер) | — | в `PRICES` только доплата за класс перелёта `freights.*.surcharge`; метод — `SearchTour_ADDITIONAL_SERVICES` (раздел 10) | с части 5 — `SearchTour_ADDITIONAL_SERVICES` в валюте цены тура или в долларах; без ответа — `paid_extras: null`, о них говорит менеджер |')
edit(ref, [
    ('**Что нужно от поставщика.** Чтобы',
     '**Что нужно от поставщика** (до проверки 2026-11-17; закрыто — методы нашлись, раздел 10, используются с части 5). Чтобы'),
])
text = Path(ref).read_text().rstrip('\n') + r'''

### Как это используется (этап 9, часть 5)

- Все три метода спрашиваются по `CATCLAIM` одновременно, когда открывают детали предложения (`get_offer_details`, окно «Подробнее о туре» — `GET /api/offers/:id/contents`); ответ держится 10 минут в памяти процесса, в базе не хранится. Разбор — `apps/api/src/suppliers/samo/samo-offer-contents.ts`, живые образцы этой проверки — `apps/api/test/fixtures/samo/details/` (9 туров, ответы на мусорный `CATCLAIM` — `errors.json`).
- `SearchTour_PACKET`: `type` → вид строки (`freight` — перелёт, `hotel`, `insure` — страховка, `service` — по словам: «Трансфер», «Экскурсии», «Туркод» / «Tourcode», иначе услуга), `name`, `dateBeg`/`dateEnd`, `url` (только `https://`), `stopsale`. `id` не используется, `nameAlt` — запасное имя.
- `FreightMonitor_FREIGHTSBYPACKET`: два маршрута — туда и обратно, по одному рейсу в каждом; больше маршрутов или рейсов в маршруте (внутренний перелёт, пересадка, выбор рейсов — в образцах таких нет) — рейсы не называются, подтверждает менеджер; рейс — `name` (номер), `transportCompany`, `transportType`, `departure`/`arrival` (`port`, `portAlias` — код из трёх букв, `terminal`, `time`; `+1` — прилёт на следующий день), багаж класса `econom` и места (`yesplace`/`noplace`): места — блока монитора рейсов, у регулярного рейса продаваемой цены там `noplace` (GDS Алматы — Бангкок, KC932), поэтому клиенту и модели они не даются, только менеджеру. Строка `Регулярный` без времени — не рейс, города `GDS …` — не город (клиенту не показываются никогда); маршрут, где есть такая строка, не даёт рейсов вовсе (время и аэропорт пересадки ушли бы как вылет); багаж 0 — «не сказано». Форма `{direct, back}` (ответ на чужой `id`) тоже читается.
- `SearchTour_ADDITIONAL_SERVICES`: `CURRENCY` — `currencyKey` строки цены (EUR у Турции, USD у остальных образцов); услуги в валюте цены тура или в долларах (решение владельца 2026-11-17: «в долларах тоже можно»; доллары — как пришли, без цены в сомах: курса доллара к туру в евро нет), другая валюта (тенге) отбрасывается; цена — за весь состав (экскурсия в Каир 352 USD на двоих и 440 USD с ребёнком). `Required` → обязательная доплата; `Packet` (0 во всех образцах) не используется. `[]` и `""` — «нет данных»: у Crystal Bay `""` и на мусорный `CATCLAIM` — отличить нельзя.
- Строка цены: новые поля `hotelCheckIn`, `hotelCheckOut` (хранятся, только если не совпадают с `checkIn`/`checkOut` — GDS Алматы — Бангкок: вылет 20.12, заселение 21.12) и `currencyKey` (`offers.raw.currencyId`). `SearchTour_COMMISSIONS` и комиссии СПО не читаются (решение владельца 2026-11-17).
- Сбой любого метода пишется в журнал ошибок поставщика, как сбой любого запроса; клиенту — запасной вариант (состав по правилу владельца, время рейса — менеджер, доп. услуги — менеджер). Ответ, где упали все три запроса, не кэшируется (`unavailable`, в окне тура — «Повторить»), где упала часть — кэшируется на 1 минуту, а не на 10.

### Проверить после выкладки (этап 9, часть 5)

Заполняет координатор после выкладки (план части 5, задача 10).

- [ ] `supplier-probe --supplier 1 --departure 9 --country 28 --contents 3` (Kompas, Алматы — Таиланд) и `--supplier 2 --departure 1344 --country 43 --contents 3` (Crystal Bay): шаги `offer contents` — `ok`, числа строк, `failed` — 0 (не 0 — сбой запроса, а не «нет данных»); поля ответов совпадают с образцами.
- [ ] Багаж — килограммы: `baggage`/`baggageHand` рейса против окна «Рейсы» сайта Kompas того же тура.
- [ ] Окно «Подробнее о туре» для свежего поиска Kompas (блок и GDS) и Crystal Bay: состав, рейсы, доп. услуги в валюте тура и в сомах.
- [ ] Тестовый чат: «что входит в тур №1», «во сколько рейс обратно», «сколько стоит индивидуальный трансфер».
- [ ] Не проверено на живых данных: найти услугу с `Required: 1` и понять её смысл (входит ли она в цену тура на сайте Kompas; правило AI называет её вместе с ценой тура); тур с несколькими маршрутами или несколькими рейсами в маршруте (читаются как «нет данных»); совпадает ли рейс обратно у GDS-тура из монитора (KC932) с рейсом брони; доп. услуги, запрошенные в евро (`CURRENCY` — id евро).
'''
Path(ref).write_text(text)

edit('README.md', [
    ('ни текстов, ни ссылок, ни названий в отчёте нет. Пределы транспорта',
     'ни текстов, ни ссылок, ни названий в отчёте нет. С `--contents <1-5>` (этап 9, часть 5) — `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET` и `SearchTour_ADDITIONAL_SERVICES` первых N найденных предложений (доп. услуги — в валюте цены): шаг `offer contents` с числом строк состава, рейсов туда и обратно и доп. услуг (`null` — не сказано); формы ответов — как у остальных запросов, без значений. Пределы транспорта'),
])
lines = Path('README.md').read_text().split('\n')
found = [index for index, line in enumerate(lines) if line.startswith('- **Адрес и удобства отеля** (этап 5, часть 6b;')]
if len(found) != 1:
    raise SystemExit('README.md: no single bullet of the address and the features of a hotel')
lines.insert(found[0] + 1, '- **Состав пакета, рейсы и платные доп. услуги** (этап 9, часть 5; `apps/api/src/search/offer-contents.ts`, план — `docs/superpowers/plans/2026-11-12-stage-9/05-offer-details.md`). Адаптер SAMO (возможность `offerContents`, `getOfferContents`) по `id` цены (`CATCLAIM`) одновременно спрашивает `SearchTour_PACKET` (состав пакета), `FreightMonitor_FREIGHTSBYPACKET` (рейсы туда и обратно: номер, авиакомпания, время и аэропорты, терминал, багаж; места блока — только менеджеру, с подписью «монитор рейсов») и `SearchTour_ADDITIONAL_SERVICES` (платные доп. услуги; `CURRENCY` — валюта цены тура: `currencyKey` строки цены хранится в `offers.raw.currencyId`), каждый — тем же транспортом (лимит одновременных запросов, таймаут, журнал ошибок поставщика). Первые два метода не описаны в документации SAMO: сбой, пустой ответ (`[]`, `""`) или другая форма — «не сказано», остальные части не страдают; ответ, где упали все три запроса, не кэшируется (`unavailable`), где упала часть — кэшируется на 1 минуту. Рейс GDS без времени (`Регулярный`) и города-заглушки `GDS TUDA`/`GDS OBRATNO` рейсом и городом не считаются; маршрут, где есть такая строка, не даёт рейсов вовсе. `OfferContents` держит ответ 10 минут в памяти процесса (до 500 предложений), одновременные вопросы делят один запрос, ожидание — 8 с для AI и 12 с для окна тура (потом `unavailable`, ответ достанется следующему); доп. услуги — в валюте цены тура (с ценой в сомах по курсу предложения) или в долларах (как пришли, без цены в сомах; решение владельца 2026-11-17: «в долларах тоже можно»), в другой валюте — нет. `get_offer_details` отдаёт модели `package_items` и `includes` по составу поставщика, `flight_there`/`flight_back`, `departure_times` (время рейса, иначе `listTime`), `hotel_check_in`/`hotel_check_out` (заселение не в день перелёта; строка цены хранит `hotelCheckIn`/`hotelCheckOut` только тогда), `paid_extras` (до 12, обязательные первыми, цена — как цена тура); нет данных — как раньше: состав по правилу владельца с учётом `packetType`, время и рейс подтверждает менеджер, о доп. услугах говорит менеджер. Правила кода (`AI_RULES`): рейс обратно называть, доп. услуги предлагать к месту, а не списком, цену услуги не складывать с ценой тура, обязательную называть вместе с ценой тура. Окно «Подробнее о туре» — блок «Состав пакета, рейсы и доп. услуги» (`GET /api/offers/:id/contents`, любой менеджер) и строка «Заселение»; без ответа поставщика — прежний «Состав тура». `ai-eval`: диалоги `ru-64` … `ru-67` (рейсы туда и обратно и багаж, состав без списка услуг, платный трансфер, регулярный рейс туда без времени при известном рейсе обратно).')
Path('README.md').write_text('\n'.join(lines))

edit('docs/superpowers/plans/2026-11-12-stage-9/README.md', [
    ("| `stage-9-part-3` |\n",
     "| `stage-9-part-3` |\n| 5 | `05-offer-details.md` | Детали предложения из API поставщика (решение владельца 2026-11-17): состав пакета (`SearchTour_PACKET`), рейсы туда и обратно с номером, авиакомпанией, временем, аэропортами, терминалом и багажом (`FreightMonitor_FREIGHTSBYPACKET`; места блока — только менеджеру), платные доп. услуги в валюте тура или в долларах (`SearchTour_ADDITIONAL_SERVICES`); `get_offer_details`, правила AI, окно «Подробнее о туре», `supplier-probe --contents`, `ai-eval` ru-64…ru-67; запасной вариант — как было | `stage-9-part-5` |\n"),
])
stage_readme = Path('docs/superpowers/plans/2026-11-12-stage-9/README.md')
stage_readme.write_text(stage_readme.read_text().rstrip('\n') + '''

## Переносы

Часть 5 (проверка и исправления, 2026-11-17).

1. Нагрузка на очередь поставщика: `get_offer_details` делает до четырёх запросов (три состава и `Hotels_DETAILS`) через общий лимит процесса (по умолчанию 2), окно тура — ещё три в процессе web; кэши web и worker раздельные, одно предложение спрашивается дважды. Модель часто вызывает `get_offer_details` для 2–3 вариантов подряд. После выкладки посмотреть в журнале ошибок поставщика сбои `busy`/`timeout`; если нужно — спрашивать `ADDITIONAL_SERVICES` только когда клиент спросил об услугах, или завести общий кэш (например, в `pg` или передачей из worker).
2. `GET /api/offers/:id/contents` ограничивают только роль и кэш: перебор тысяч предложений сессией менеджера займёт оба слота поставщика. Пока риск мал (только сотрудники).
3. `routes[0]` считается «туда» всегда: пакет без рейса туда (только обратно) прочитается наоборот — проверить на живом `packetType` 1/2.
4. `ADDITIONAL_SERVICES.Packet` (0 во всех образцах) не читается: если `Packet: 1` значит «входит в пакет», такая услуга будет названа платной. Проверить пробой `--contents` на других направлениях.
5. Регистр названий авиакомпаний (`Air Arabia Pjsc Sharjah`) приводится `supplierCase`; строка пакета вида `service` вне трансфера, экскурсии и туркода (`Виза: Egypt`) идёт модели с названием как есть, вместе со словом до двоеточия (только коды стран в начале убираются) — в образцах таких строк нет.
6. Единицы багажа (кг) подтверждены только правдоподобием чисел; сверка с окном «Рейсы» сайта — задача 10.
7. Не проверено на живых данных (задача 10): смысл `Required: 1` у платной услуги; несколько маршрутов или рейсов в маршруте (сейчас — «нет данных», рейс подтверждает менеджер); совпадение рейса обратно у GDS-тура с рейсом брони; услуги, запрошенные в евро.

Вопросы владельцу (по части 5):

1. Правило AI о доп. услугах поменялось: было «называй с ценой, только если клиент спросит», стало «предложи одну-две к месту (трансфер, VIP-зал, экскурсии; с детьми или багажом — индивидуальный трансфер)». Это продажа сверх тура — согласен ли владелец, что AI предлагает их сам? Пока действует новое правило.
2. Менеджер в окне тура видит строки пакета поставщика как есть, включая `GDS TUDA -> GDS OBRATNO, ECONOM`; клиенту и модели это не уходит. Оставить для менеджера или заменить на «регулярный рейс (время при бронировании)»? Пока — как есть.
3. Звёздочка в номере рейса Kompas (`G9313*`): что она значит? Менеджер видит номер как у поставщика, клиенту и модели он уходит без звёздочки.
''')
# `main` f90e569 brought a script into docs/ (samo-wiki/update.mjs) that no tsconfig includes: the
# type-aware lint fails on it. Only that folder, a copy kept as it came, is out of the linter.
edit('eslint.config.js', [
    ("    '.playwright-mcp/',\n  ]),\n",
     "    '.playwright-mcp/',\n    // The local copy of the SAMO documentation with its update script, kept as it came.\n    'docs/discovery/samo-wiki/',\n  ]),\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited` (правка `eslint.config.js` добавлена после первого полного прогона: линтер падал на `docs/discovery/samo-wiki/update.mjs` из `main` `f90e569` — файл не входит ни в один tsconfig).

- [ ] **Step 2: Полная проверка**

Run: `pnpm check`

Expected: код 0 — типы, линтер, формат, все тесты, сборка. Настоящий вывод: первый прогон — линтер упал на `docs/discovery/samo-wiki/update.mjs` (из `main` `f90e569`, `Parsing error: … was not found by the project service`) — правка `eslint.config.js` в шаге 1. Второй прогон: типы, линтер, формат чисты; `Test Files  2 failed | 475 passed (477)`, `Tests  2 failed | 4793 passed (4795)`: `samo-prices.spec` «a large answer» (известный под нагрузкой) и `samo-adapter-search.int-spec` «declares search and recheck» (список возможностей без `offerContents` — правка добавлена в задачу 3, коммит `5851528`). Оба файла отдельно: `Test Files  2 passed (2)`, `Tests  99 passed (99)`. Сборка из `pnpm check` не дошла (остановка на тестах) — `pnpm build` отдельно: код 0, `check-no-eval: 42 chunks load without new Function()`.

- [ ] **Step 3: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-12-stage-9/05-offer-details.md .`

Expected: `… files, 0 problem(s)`. Настоящий вывод: `8 files, 0 problem(s)`.

- [ ] **Step 4: Коммит плана и документов**

```bash
git add eslint.config.js docs/discovery/06-samo-api-reference.md README.md docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/05-offer-details.md
git commit -q -m "docs: the package, the flights and the paid extras of an offer — the plan of stage 9, part 5, the reference and the README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: последний коммит ветки (его хеш — в отчёте автора).

---

### Task 10: Живая проверка после выкладки (координатор)

Кода нет: задачу выполняет координатор после слияния и выкладки, только читающими запросами на сервере (токены — в окружении контейнеров, наружу не выводятся). Результаты — в раздел 10 справочника (`docs/discovery/06-samo-api-reference.md`, «Проверить после выкладки (этап 9, часть 5)»): отметить пункты и дописать числа и расхождения.

- [ ] **Step 1: Проба обоих поставщиков**

Run (на сервере): `cd /opt/amin && sudo -u deploy docker compose run --rm --no-deps -T web node dist/supplier-probe.js --supplier 1 --departure 9 --country 28 --contents 3` и то же с `--supplier 2 --departure 1344 --country 43`.

Expected: код 0; три шага `offer contents` — `ok`, у Kompas `items` 5–8, `there`/`back` 1 у блочного тура или `null` у GDS, `extras` — число или `null`; у Crystal Bay `extras` — `null`; поля трёх ответов в `requests` — те же, что в образцах (`apps/api/test/fixtures/samo/details/`). Новое поле или другая форма — в раздел 10 и в «Переносы» карты этапа.

- [ ] **Step 2: Багаж и карточка**

Открыть в админке «Поиск туров» → Kompas, Алматы — Таиланд, ближайшие даты → «Подробнее» у блочного тура и у GDS; Crystal Bay — Фукуок. Сверить: состав, номер и время рейсов, терминал, багаж (кг — как в окне «Рейсы» на сайте Kompas для того же тура), доп. услуги в долларах и сомах. Если багаж на сайте не в килограммах — сообщить: подпись «кг» в коде (`offer-contents-for-ai.ts`, `ru.ts`) поменять следующей частью.

- [ ] **Step 2а: Непроверенные случаи**

Найти и описать в разделе 10: услугу с `Required: 1` и её смысл (входит ли в цену тура на сайте Kompas, или это доплата; от этого зависит правило AI «обязательную назвать вместе с ценой тура»); тур с несколькими маршрутами или несколькими рейсами в маршруте (код читает его как «нет данных»); совпадает ли рейс обратно у GDS-тура (монитор, KC932) с рейсом брони; услуги, запрошенные с `CURRENCY` — id евро. Код не менять до результата.

- [ ] **Step 3: Тестовый чат**

«AI → Тестовый чат»: подобрать тур, затем «Что входит в тур №1?», «Во сколько рейс обратно?», «Сколько стоит индивидуальный трансфер?». Ожидается: состав по поставщику (экскурсия, страховка с названием), рейс обратно с временем, цена трансфера как в карточке; у GDS — «время подтвердит менеджер», без `GDS`.

- [ ] **Step 4: `ai-eval` новых диалогов**

Run (на сервере): `cd /opt/amin && sudo -u deploy docker compose exec -T worker node dist/ai-eval.js --scenario ru-64-flights-there-and-back --scenario ru-65-package-contents --scenario ru-66-paid-transfer --scenario ru-67-scheduled-flight-time --budget 1`

Expected: код 0 или разобранные нарушения (в `03-eval-results.md` или новую таблицу части 5).
