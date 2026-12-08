# Этап 9, часть 6. Подходящий вариант отеля для семьи — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

> **Отменено владельцем 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Правило «семейный номер от 2 детей» (строка «Семейный номер» таблицы ниже, `needsFamilyRoom`, `FAMILY_ROOM`, причина `family_room`, минус `no_family_room`, поле `familyRoom`) отменено: «надо выбирать самый дешевый из подходящих номеров». Из подходящих (окно, своё место ребёнку, питание при детях) берётся самый дешёвый; семейный номер по просьбе клиента — `get_hotel_variants`.

**Основа.** `main` `38ec9cb`. Рабочая ветка `stage-9-part-6`, рабочая копия `.worktrees/s9g`. **Миграции нет.**

**Goal (решение владельца 2026-11-17).** «Давай сперва бот будет брать полную информацию, а потом только решать, что показывать клиенту, сравнивая всю информацию. Также на шаге 2 [один отель — одна строка] нужно брать самый подходящий: если есть 1 ребёнок, если есть 2 ребёнка и т. д. — получать именно подходящие варианты, а не просто самый дешёвый». Ответы владельца: код отсеивает, модель выбирает (выбор модели — часть 7); «подходящий» — своё спальное место каждому, семейный номер от двух детей, питание не ниже завтрака с детьми, удобный перелёт с детьми; изучать 10–12 отелей, ответ может стать дольше на 5–8 с.

**Объём этой части — кодовая половина.** Список клиенту по-прежнему составляет код (`pickOffers`), но для семьи с детьми он строится поверх изученных отелей: короткий список из `search.studyHotels` (12) отелей изучается целиком (все варианты отеля на дату и состав — запрос `get_hotel_variants`, `PARTITION_PRICE=63`), в каждом выбирается подходящий вариант (чистая функция по живым образцам), модель получает по каждому отелю, чем вариант подходит и чем нет, и самый дешёвый вариант отеля как альтернативу.

**Источник.** Живые образцы Kompas и Crystal Bay 2026-11-17: 83 случая (4 направления × 8 составов, 1–3 отеля), 50 отелей, 794 варианта (задача 1, `apps/api/test/fixtures/samo/variants/variants.json`).

**Architecture.**

- `suitable-variant.ts` (чистые функции): `childBedOf(placement, ages)` — у каждого ребёнка от 2 лет своё спальное место: `yes` / `no` / `unknown` по таблице размещений ниже; `chooseVariant(variants, party)` — из вариантов с окном, по цене: место ребёнку (не `no`), семейный номер (только от двух детей), питание (с детьми — не RO); `why` — чего нет у самого дешёвого, а у выбранного есть; при равной цене сначала вариант с местом каждому ребёнку; `needsStudy(party)`; `nightFlight(times)`.
- `HotelVariants.storedVariants(offer, parent, { conversationId, signal })` — то, что делал `variantsOf` (кэш `search.cacheMinutes`, запрос, сохранение поиском), без чтения предложения по id и со сроком вызывающего; `variantsOf` теперь вызывает его. Срок поиска вынесен в `search-deadline.ts` (иначе `search.service` ↔ `hotel-variants` — кольцо импортов).
- `OfferStudy.study(offers, parent, { conversationId })` — варианты отелей короткого списка разом, в лимитах транспорта, не дольше `STUDY_DEADLINE_MS` (6 с); что не успело или упало — не изучено; сбой никогда не роняет поиск.
- `SearchService.#aiPage`: для семьи — короткий список `pickOffers` на `max(мест, search.studyHotels)` → изучение → по каждому изученному отелю подходящий вариант из разрешённых поиском (бюджет, названное питание) → `pickOffers` на места списка с прежними правилами (дешёвые, отели турфирмы, оценка, блок, семейный номер; «в последнюю очередь» и «только для взрослых» — как в этапе 10). Варианты — предложения своих поисков, а подборка беседы — предложения одного поиска (`ConversationOffers`), поэтому список с вариантами сохраняется отдельным поиском (`aiListHash`, никогда не берётся кэшем). В результатах — `choices` по id предложения.
- AI: `search_tours` отдаёт у каждого варианта `room_choice` (`suits`, `minuses`, `cheaper`), правило `AI_RULES` и описание инструмента — коротко. `ai-eval`: ru-70…ru-73.
- Пара и трое взрослых без детей — поведение прежнее, без запросов изучения.

**Tech Stack:** TypeScript 6, NestJS, zod 4, Vitest 5. Новых зависимостей и переменных окружения нет. Новая настройка `search.studyHotels` (по умолчанию 12; хранится как все настройки, миграция не нужна).

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build` — без ошибок, `check-files.mjs` по плану — 0 проблем.

## Итог применения (автор, 2026-11-17)

**Откуда код.** Текст плана написан сразу с полным кодом; код отдельно не собирался. План применён один раз к `stage-9-part-6` (`apply-step.mjs` и скрипты шагов `step-script.mjs`), коммит на задачу: `3cc3fd0`, `59ab1d2`, `6e264a0`, `3084242`, `c72e490`, `8ffe3c8`; выводы и числа ниже — из этого прогона. Ожидаемые варианты задачи 3 до применения сверены с независимым разбором образцов на Python и совпали с первого прогона.

**Тесты.** `vitest list`: до — 3 866 строк, после — 3 887 (+21). Полный `pnpm check` (один прогон, `pnpm build` — его последний шаг): типы, линтер, формат чисты; 487 файлов, 4 924 теста — все прошли (известный нестабильный `samo-prices.spec.ts › a large answer` в этот раз прошёл); сборка — код 0, `check-no-eval` чист. `check-files.mjs` — `6 files, 0 problem(s)`.

**Отступления при применении** (внесены в текст плана):

1. Prettier собрал тип `StoredVariants` в одну строку, перенёс ожидание `asked.at(-1)` в тесте поиска и цепочку `createHash` в `aiListHash` — текст плана в его форме.
2. ESLint: `expect.any(…)` в объектах тестов — «unsafe assignment»; добавлены `as unknown` / `as number`, как в остальных тестах репозитория.
3. Отступление от задания: рейсы при изучении не спрашиваются (см. «Решения части» и «Переносы»); ночной вылет — по `listTime` выбранного варианта.
4. Инструменты плана (`.superpowers/`) не в git — из рабочей копии они вызываются как `../../.superpowers/stage3-wip/plan-tools/…`.
5. `ai-eval` ru-70…ru-73 настоящей моделью отсюда не запускались — задача 8, на сервере.

## Как поставщики пишут размещения (по 794 живым вариантам)

Поле `htPlace` строки цены; `adult`/`child` — сколько мест взрослых и детей в номере, `childNoBed` — флаг SAMO «ребёнок без места».

| Вид | Примеры | У ребёнка своё место | Основание в образцах |
| --- | --- | --- | --- |
| Все на местах взрослых (нет мест детей `(a-b,99)`) | `DBL`, `TRPL`, `3 PAX`, `4 PAX`, `5 PAX`, `DBL+EX.BED` (CB); `DOUBLE+ADL(E-BED)`, `DOUBLE+ADL(SOFA-BED)`, `TRPL+ADL(E-BED)`, `4PAX+ADL(E-BED)`, `DBL+2ADL(E-BED)`, `DBL+2ADL(BUNK-BED)` (Kompas) | да | ребёнок посчитан взрослым: `adult` строки больше взрослых состава, `child` 0 |
| Двое в номере: `1+1(…)` | `1+1(2-5,99) No EXB` (CB), `1+1(0-11,99)`, `1+1(3-6,99)` (Kompas) | да | второе основное место; у Crystal Bay тот же номер как `DBL` дороже (SK Boutique: 1 393,89 → 1 468,89 USD) |
| Kompas: `NO E-BED` у места ребёнка | `2+1(0-9,99)NO E-BED`, `3+1(0-9,99)NO E-BED`, `4+1(0-9,99)NO E-BED` | нет | `childNoBed` 1; в тех же номерах с `E-BED` дороже (BAAN SS KARON, 2+2,6,11: 3 913,15 → 4 052,03) |
| Kompas: `ABF` у места ребёнка | `2+1(4-11,99)ABF`, `2+1(0-9,99)ABF`, `3+1(3-11,99)ABF`, `4+1(2-4,99)ABF` | нет | в 19 из 19 номеров, где есть оба, `ABF` дешевле `E-BED` того же номера, питания и рейса (завтрак ребёнку без кровати); `childNoBed` 1 у Kata Sea Breeze и 0 у Boutique Resort — флаг ненадёжен |
| Kompas: доп. или двухъярусная кровать | `2+1(2-11,99)E-BED`, `2+1(2-9,99)E-BED`, `4+1(2-11,99)E-BED`, `2+1(4-11,99)BUNK-BED`, `3+1(2-11,99)BUNK-BED` | да | `childNoBed` 1 у `BUNK-BED` и у `4+1(2-11,99)E-BED` — поэтому флаг не читается |
| Kompas: у одного ребёнка кровать, у другого нет | `2+2(2-11,99)E-BED(2-11,99)NO E-BED`, `2+2(2-11,99)E-BED(2-11,99)ABF` | нет | пометка у каждого места ребёнка |
| Crystal Bay: `No EXB` в конце | `2+1(2-5,99) No EXB`, `3+1(6-11,99) No EXB`, `2+2(…)(…)No EXB` | нет | в 20 из 20 номеров, где есть оба, `No EXB` дешевле `1 EXB` того же номера (SK Boutique, 2+5: 2 069,00 → 2 134,94) |
| Crystal Bay: `N EXB` в конце | `2+1(2-5,99) 1 EXB`, `3+1(6-11,99) 1 EXB`; `2+3(…)(…)(…) 1 EXB` | да, если N не меньше мест детей; иначе неизвестно | одна доп. кровать на трёх детей — неизвестно, спят ли двое на основных |
| Без пометки | `2+1(2-5,99)`, `3+1(6-11,99)`, `2+2(2-5,99)(6-11,99)`, `2+3(0-11,99)` (Kompas Египет и Турция, Crystal Bay) | неизвестно | Kompas в Египте и Турции не пишет пометок вовсе |
| Младенец до 2 лет | `DBL`, `3 PAX`, `2+1(0-2,99)`, `2+1(0-4,99)` при 2 взрослых и ребёнке 1 года | не нужно | поставщик не считает младенца (`DBL`, `child` 0); `infant` 0 во всех 794 строках |

`childNoBed` не читается: он стоит и у кроватей (`BUNK-BED`, `4+1(2-11,99)E-BED`), а у `ABF` — то 1, то 0. Чего нет в образцах (другие пометки, младенец вместе со старшими детьми) — «неизвестно» или правило «пометка без кровати у места, которое может быть младенца, — не `no`».

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Кому изучать | Есть дети (`needsStudy`); пара и взрослые без детей (в том числе четверо) — как раньше, без запросов | «Без детей поведение прежнее»; для пары подходящий = самый дешёвый с окном, лишние запросы не нужны |
| Сколько отелей | `search.studyHotels` = 12 (0 — выключено), короткий список — `pickOffers` на `max(мест списка, 12)` | Владелец: 10–12; короткий список — те же правила, что сегодня, плюс запас |
| Срок изучения | `STUDY_DEADLINE_MS` = 6 с на все отели разом | Суженный запрос отеля — 0,3–0,7 с (справочник, раздел 8: перепроверка — тот же запрос); 12 отелей одного поставщика по 2 одновременно — 6 кругов, 1,8–4,2 с; владелец согласен на +5–8 с |
| Что изучается | Все варианты отеля на дату, ночи и состав предложения (`storedVariants`, до 40 строк), с кэшем и сохранением поиском, как `get_hotel_variants` | Следующий `get_hotel_variants` того же отеля не спрашивает поставщика |
| Рейсы при изучении | Не спрашиваются (`FreightMonitor` — три запроса на отель через `OfferContents`); ночной вылет — по `listTime` выбранного варианта | Отступление от задания, см. «Переносы»: удвоило бы запросы, а время вылета уже есть в строке цены |
| Своё место ребёнку | Из вариантов с окном остаются те, где не `no` (если такие есть); `unknown` не оплачивается дороже | «Не показывать размещение без кровати, если есть с кроватью»; по догадке клиент не переплачивает |
| Младенец | До 2 лет кровать не нужна; питание — «с детьми» и для него | По образцам поставщик младенца не считает |
| Семейный номер | Только от двух детей — `FAMILY_ROOM` (`family`, `two/2 bed…`, `connect`, `suite`, `villa`; как у `pickOffers`), если есть. Трое взрослых с ребёнком и четверо взрослых его не предпочитают: для них — «у каждого своё спальное место» и вместимость (двое детей — по числу детей, младенец в счёт идёт: у автора младенцы не считаются только в правиле о кроватях) | Решение владельца: «семейный номер от 2 детей» (проверка 2026-11-17, замечание 4); «вместительный» — любой вариант поставщика для этого состава вмещает всех; гарантированное место «семейный номер для компании от четырёх» в `pickOffers` (часть 3) сохранено: при составе от четырёх изученный отель отдаёт свой семейный номер вторым кандидатом (`#studied`), `pickOffers` берёт по одному на отель |
| Питание | С детьми — не RO, если есть | Решение владельца |
| Порядок правил | окно → место ребёнку → семейный номер → питание → самый дешёвый из оставшегося | Порядок слов владельца |
| Бюджет и названное питание | Вариант дороже бюджета или с другим питанием, чем нашёл поиск (когда клиент назвал питание), не берётся | Запрос вариантов без фильтров поиска; клиент просил бюджет |
| Отели вне короткого списка | Семье не показываются | Список семьи — из отелей, чьи номера известны; при ≤ 12 отелях изучаются все |
| Не изучен (сбой, срок) | Отель — по данным поиска, как раньше, без `room_choice` | Сбой изучения не ломает поиск |
| Отсев кодом | Только прежний («только для взрослых» при ребёнке); «нет места ребёнку ни в одном варианте» — пометка `no_child_bed`, не отсев | «Отсев — только однозначно неподходящее» |
| Список беседы | Если в списке есть вариант из изучения — список сохраняется поиском `aiListHash(id поиска)` с копиями предложений | Подборка беседы — предложения одного поиска (`placeOffers`); иначе номера №1… разъехались бы по спискам |
| Что видит модель | `room_choice`: `suits`, `minuses`, `cheaper` (строка: номер / размещение, питание — цена: чем хуже); null — не изучался | Модель называет причину и альтернативу; цены — из инструмента, разницу не вычисляет (правило цен) |

## Нагрузка: худший случай одного `search_tours`

- Поиск: до `search.maxRequestsPerSearch` = 6 запросов (сужение — в том же пределе), срок 25 с.
- Пустой результат 4–5★ ищется ещё раз с любыми звёздами (ещё 6 запросов, 25 с) — изучения у пустого нет.
- Изучение (только семья и только при найденном): до 12 запросов `PARTITION_PRICE=63`, каждый — свой отель; не дольше 6 с.
- Итого: без запасного города — до 24 запросов и около 56 с (было 12 и 50 с); с запасным городом вылета (все поставщики города клиента упали по сроку, затем 4–5★ и любые звёзды из запасного) — до 30 запросов и около 81 с (было 75); изучение добавляет не больше 6 с к любому пути; обычно поиск 3–6 с и изучение 2–4 с. Повтор того же поиска в пределах `search.cacheMinutes` берёт и поиск, и варианты из кэша — запросов нет. Ход AI продлевает аренду каждые 20 с (`TURN_LEASE_MS` 60 с) — дольше хода это не делает недопустимым.

## На что смотреть при проверке

1. Чтение размещений (`childBedOf`) — по таблице выше и тесту на всех 794 вариантах: `no` только там, где поставщик это написал.
2. Пара без детей — ровно прежний список и ни одного запроса изучения (тест задачи 5).
3. Список с вариантами — один поиск: номера №1… и `get_offer_details`, `get_hotel_variants` после него (тест задачи 6).
4. Сбой и опоздание изучения — список поиска, без `room_choice` (тесты задач 4 и 5).

---

### Task 1: Живые образцы вариантов отелей

**Files:**

- Create: `apps/api/test/fixtures/samo/variants/variants.json` (скриптом из снятых образцов)
- Modify: `apps/api/test/fixtures/samo/README.md`, `.prettierignore`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1; pnpm vitest list 2>/dev/null | wc -l
```

Expected: `38ec9cb`, `apps/api/drizzle/0053_priority_hotels.sql`. Настоящий вывод: `38ec9cb`, `apps/api/drizzle/0053_priority_hotels.sql`; `vitest list` — 3 866 строк.

- [ ] **Step 2: Собрать образцы в один файл и описать их**

Образцы сняты 2026-11-17 с серверов (только читающие запросы, токенов нет) в каталог сессии; каталог может исчезнуть, поэтому в репозиторий кладётся всё нужное тестам: по каждому случаю — состав, строка поиска (`PARTITION_PRICE=32`) и до 40 строк вариантов отеля (`PARTITION_PRICE=63`), только поля, которые читает выбор и таблица размещений (`id`, рейсы и прочее — нет; значения — как пришли, цены строками).

```bash
python3 -I - "/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/23bc6741-2ff3-46f9-a539-990521e76666/scratchpad/samo-fixtures-variants" apps/api/test/fixtures/samo/variants/variants.json <<'PY'
import glob, json, os, sys

source, target = sys.argv[1], sys.argv[2]
FIELDS = ['room', 'meal', 'htPlace', 'adult', 'child', 'infant', 'childNoBed', 'price', 'currency', 'listTime', 'hotelAvailability']

def row(price):
    return [price.get(field) for field in FIELDS]

cases = []
for path in sorted(glob.glob(os.path.join(source, '*.json'))):
    name = os.path.basename(path)[: -len('.json')]
    if name.endswith('.SearchTour_PRICES.raw'):
        continue
    with open(path, encoding='utf-8') as file:
        data = json.load(file)
    found = data['searchRow']
    cases.append({
        'case': name,
        'hotel': found['hotel'],
        'star': found['star'],
        'checkIn': found['checkIn'],
        'nights': found['nights'],
        'party': {'adults': data['party']['a'], 'childrenAges': data['party']['ages']},
        'search': row(found),
        'variants': [row(variant) for variant in data['variants']],
    })
os.makedirs(os.path.dirname(target), exist_ok=True)
with open(target, 'w', encoding='utf-8') as out:
    out.write('{\n  "fields": ' + json.dumps(FIELDS, ensure_ascii=False) + ',\n  "cases": [\n')
    for at, one in enumerate(cases):
        out.write('    {\n')
        for key in ('case', 'hotel', 'star', 'checkIn', 'nights', 'party'):
            out.write(f'      {json.dumps(key)}: {json.dumps(one[key], ensure_ascii=False)},\n')
        out.write('      "search": ' + json.dumps(one['search'], ensure_ascii=False) + ',\n')
        out.write('      "variants": [\n')
        out.write(',\n'.join('        ' + json.dumps(variant, ensure_ascii=False) for variant in one['variants']))
        out.write('\n      ]\n    }' + (',' if at < len(cases) - 1 else '') + '\n')
    out.write('  ]\n}\n')
hotels = {(one['case'].split('.')[0], one['hotel']) for one in cases}
print(len(cases), 'cases', sum(len(one['variants']) for one in cases), 'variants', len(hotels), 'hotels')
PY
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
    ("apps/api/test/fixtures/samo/details/\n",
     "apps/api/test/fixtures/samo/details/\n"
     "# The variants of hotels as the servers sent them, a row per line (stage 9, part 6)\n"
     "apps/api/test/fixtures/samo/variants/\n"),
])
readme = Path('apps/api/test/fixtures/samo/README.md')
readme.write_text(readme.read_text().rstrip('\n') + '\n' + '''
## Варианты отелей для семьи (`variants/`, этап 9, часть 6)

`variants.json` — живые ответы Kompas и Crystal Bay 2026-11-17 (только читающие запросы, одноразовым скриптом на сервере; токена, адреса API и личных данных нет): 4 направления (Kompas: Алматы — Таиланд, Бишкек — Египет, Бишкек — Турция; Crystal Bay: Алматы — Вьетнам) × 8 составов (2 взрослых; + ребёнок 5; + младенец 1; + дети 3 и 9; + дети 2, 6, 11; 3 взрослых + ребёнок 7; 1 взрослый + ребёнок 4; 4 взрослых), 1–3 отеля на случай. У случая `<поставщик>.<направление>.<состав>.<N>`: отель, звёзды, дата, ночи, состав, строка поиска (`PARTITION_PRICE=32`) и до 40 строк вариантов этого отеля на ту же дату, ночи и состав (`PARTITION_PRICE=63`). Строка — значения полей `fields` по порядку, как пришли (цены строками); остальные поля ответа (`id`, рейсы, туры) не нужны тестам и не взяты. Как читаются размещения — справочник SAMO, раздел 11.
''')
print('edited')
PY
```

Expected: `83 cases 794 variants 50 hotels`, `edited`. Настоящий вывод: `83 cases 794 variants 50 hotels`, `edited`; файл — 112 КБ, Prettier по `README.md` и образцам чист.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/test/fixtures/samo/variants/variants.json apps/api/test/fixtures/samo/README.md .prettierignore
git commit -q -m "test(samo): the live variants of hotels for four directions and eight parties

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `3cc3fd0`.

---

### Task 2: Контракты: выбор варианта в результатах поиска, настройка `search.studyHotels`

**Files:**

- Create: `packages/contracts/src/offer-choice.spec.ts`
- Modify: `packages/contracts/src/search.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `packages/contracts/src/offer-choice.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CHILD_BEDS,
  OFFER_CHOICE_MINUSES,
  OFFER_CHOICE_REASONS,
  OfferChoiceSchema,
  SearchResultsSchema,
} from './search.js';
import { SETTINGS } from './settings.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
/** The family room of two adults and a child of 5 at BAAN SS KARON (Kompas, 2026-11-17). */
const CHOICE = {
  why: ['child_bed'],
  childBed: 'yes',
  familyRoom: null,
  minuses: ['room_only', 'night_flight'],
  cheaper: {
    room: 'STANDARD ROOM',
    placement: '2+1(0-9,99)NO E-BED',
    meal: 'RO',
    price: 2348.77,
    currency: 'USD',
    priceKgs: null,
  },
  variants: 10,
};

describe('the variant of a hotel the AI is given for a family (stage 9, part 6)', () => {
  it('names the reasons, the beds of a child and what does not suit', () => {
    expect(OFFER_CHOICE_REASONS).toEqual(['child_bed', 'family_room', 'meal']);
    expect(CHILD_BEDS).toEqual(['yes', 'no', 'unknown']);
    expect(OFFER_CHOICE_MINUSES).toEqual([
      'no_child_bed',
      'child_bed_unknown',
      'no_family_room',
      'room_only',
      'night_flight',
    ]);
  });

  it('gives the AI the variant of each hotel studied, by the id of the offer', () => {
    const results = {
      kind: 'results',
      searchId: ID,
      partial: false,
      cached: false,
      searchedAt: '2026-11-17T05:00:00.000Z',
      suppliers: [],
      total: 0,
      offers: [],
      choices: { [ID]: CHOICE },
    };

    expect(SearchResultsSchema.parse(results)).toEqual(results);
    expect(OfferChoiceSchema.safeParse({ ...CHOICE, why: ['cheapest'] }).success).toBe(false);
    expect(OfferChoiceSchema.safeParse({ ...CHOICE, cheaper: null, childBed: null }).success).toBe(
      true,
    );
  });

  it('studies 12 hotels by default, 0 switching the study off', () => {
    expect(SETTINGS['search.studyHotels'].default).toBe(12);
    expect(SETTINGS['search.studyHotels'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 20,
      unit: 'count',
    });
  });
});
```

Run: `pnpm vitest run packages/contracts/src/offer-choice.spec.ts`

Expected: FAIL — `CHILD_BEDS` и `SETTINGS['search.studyHotels']` не существуют. Настоящий вывод: `Tests  3 failed (3)` — `expected undefined to deeply equal [ 'child_bed', 'family_room', 'meal' ]`, результат без `choices`, `SETTINGS['search.studyHotels']` нет.

- [ ] **Step 2: Контракт, настройка, подпись в админке**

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

edit('packages/contracts/src/search.ts', [
    ("export type OfferPickReason = (typeof OFFER_PICK_REASONS)[number];\n",
     "export type OfferPickReason = (typeof OFFER_PICK_REASONS)[number];\n"
     "\n"
     "/**\n"
     " * Why the variant of a hotel the AI's list gives a family is not the cheapest of the hotel (stage\n"
     " * 9, part 6): the cheapest left a child without a bed of its own, was not a family room for two\n"
     " * children, or had no meal for a party with children.\n"
     " */\n"
     "export const OFFER_CHOICE_REASONS = ['child_bed', 'family_room', 'meal'] as const;\n"
     "export type OfferChoiceReason = (typeof OFFER_CHOICE_REASONS)[number];\n"
     "\n"
     "/** Whether each child has a bed of its own in a placement: yes, no, or the placement does not tell. */\n"
     "export const CHILD_BEDS = ['yes', 'no', 'unknown'] as const;\n"
     "export type ChildBed = (typeof CHILD_BEDS)[number];\n"
     "\n"
     "/**\n"
     " * What of the variant listed for a family does not suit it (stage 9, part 6): no variant of the\n"
     " * hotel gives each child a bed of its own; the placement does not tell; no family room; room only;\n"
     " * the flight there in the deep of the night.\n"
     " */\n"
     "export const OFFER_CHOICE_MINUSES = [\n"
     "  'no_child_bed',\n"
     "  'child_bed_unknown',\n"
     "  'no_family_room',\n"
     "  'room_only',\n"
     "  'night_flight',\n"
     "] as const;\n"
     "export type OfferChoiceMinus = (typeof OFFER_CHOICE_MINUSES)[number];\n"
     "\n"
     "/**\n"
     " * The variant of a hotel the AI's list gives a family, chosen among every variant of the hotel\n"
     " * (stage 9, part 6): why it is not the cheapest, the beds of the children, a family room, what does\n"
     " * not suit, and the cheapest variant of the hotel when it is not this one.\n"
     " */\n"
     "export const OfferChoiceSchema = z.object({\n"
     "  why: z.array(z.enum(OFFER_CHOICE_REASONS)),\n"
     "  /** Null — no child of the party needs a bed of its own (none, or all under 2). */\n"
     "  childBed: z.enum(CHILD_BEDS).nullable(),\n"
     "  /** Null — the party needs no family room (fewer than two children). */\n"
     "  familyRoom: z.boolean().nullable(),\n"
     "  minuses: z.array(z.enum(OFFER_CHOICE_MINUSES)),\n"
     "  /** The cheapest variant of the hotel, in its supplier's words; null — it is this one. */\n"
     "  cheaper: z\n"
     "    .object({\n"
     "      room: z.string(),\n"
     "      placement: z.string().nullable(),\n"
     "      meal: z.string(),\n"
     "      price: z.number(),\n"
     "      currency: z.string(),\n"
     "      priceKgs: z.number().nullable(),\n"
     "    })\n"
     "    .nullable(),\n"
     "  /** The variants of the hotel the choice was made among. */\n"
     "  variants: z.int(),\n"
     "});\n"
     "export type OfferChoice = z.infer<typeof OfferChoiceSchema>;\n"),
    ("  agencyNotes: z.record(z.uuid(), z.string()).optional(),\n});\n",
     "  agencyNotes: z.record(z.uuid(), z.string()).optional(),\n"
     "  /**\n"
     "   * The AI's search of a family (stage 9, part 6): the variant of each hotel studied whole, by the\n"
     "   * offer's id — why this one, and the cheapest; absent for an offer whose hotel was not studied,\n"
     "   * and for the panel's search.\n"
     "   */\n"
     "  choices: z.record(z.uuid(), OfferChoiceSchema).optional(),\n"
     "});\n"),
])
edit('packages/contracts/src/settings.ts', [
    ("  'search.priorityPlaces': integerSetting('search', { min: 0, max: 10, unit: 'count' }, 4),\n",
     "  'search.priorityPlaces': integerSetting('search', { min: 0, max: 10, unit: 'count' }, 4),\n"
     "  /**\n"
     "   * Hotels the AI studies whole for a family (stage 9, part 6): every variant of each hotel of a\n"
     "   * shortlist on its date and party, to list the one that suits, not the cheapest — a request to\n"
     "   * the supplier per hotel. 0 — not studied: the cheapest of each hotel, as before.\n"
     "   */\n"
     "  'search.studyHotels': integerSetting('search', { min: 0, max: 20, unit: 'count' }, 12),\n"),
])
edit('packages/contracts/src/settings.spec.ts', [
    ("      'search.priorityPlaces': 4,\n",
     "      'search.priorityPlaces': 4,\n      'search.studyHotels': 12,\n"),
    ("      'search.priorityPlaces': { kind: 'integer', min: 0, max: 10, unit: 'count' },\n",
     "      'search.priorityPlaces': { kind: 'integer', min: 0, max: 10, unit: 'count' },\n"
     "      'search.studyHotels': { kind: 'integer', min: 0, max: 20, unit: 'count' },\n"),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("        fallbackDepartures: {\n          label: 'Запасные города вылета',\n",
     "        studyHotels: {\n"
     "          label: 'Отелей изучать для семьи',\n"
     "          hint: 'Для семьи с детьми AI сначала смотрит все номера и размещения стольких отелей поиска и в каждом показывает подходящий вариант (своё место ребёнку, семейный номер, питание), а не самый дешёвый; самый дешёвый называет рядом. Каждый отель — один запрос к поставщику, ответ дольше на 2–6 секунд. Изучается не меньше отелей, чем отелей в списке для AI. 0 — не изучать: показывать самый дешёвый вариант отеля.',\n"
     "        },\n"
     "        fallbackDepartures: {\n          label: 'Запасные города вылета',\n"),
])
print('edited')
PY
pnpm exec prettier --write packages/contracts/src/search.ts packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts packages/contracts/src/offer-choice.spec.ts apps/admin/src/i18n/ru.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier — все пять файлов `(unchanged)`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/contracts build && pnpm vitest run packages/contracts/ apps/admin/src/settings/`

Expected: PASS. Настоящий вывод: сборка контрактов прошла; `Test Files  36 passed (36)`, `Tests  429 passed (429)`.

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts/src/search.ts packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts packages/contracts/src/offer-choice.spec.ts apps/admin/src/i18n/ru.ts
git commit -q -m "feat(search): the contracts of the variant chosen for a family and the setting of the hotels studied

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `59ab1d2`.

---

### Task 3: Подходящий вариант отеля (`suitable-variant.ts`) на живых образцах

**Files:**

- Create: `apps/api/src/search/suitable-variant.ts`, `apps/api/src/search/suitable-variant.spec.ts`
- Modify: `apps/api/src/search/offer-pick.ts` (экспорт `NO_WINDOW`, `FAMILY_ROOM`, `ROOM_ONLY`, `FAMILY_PARTY`)

- [ ] **Step 1: Написать падающий тест**

Ожидаемые варианты ниже сверены с независимым разбором образцов (скрипт автора на Python по тем же правилам): 27 из 83 случаев меняют вариант (было 30: три — «семейный номер» для трёх и четырёх взрослых — убраны), у пары без детей — ни одного.

Создайте `apps/api/src/search/suitable-variant.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  childBedOf,
  chooseVariant,
  needsStudy,
  nightFlight,
  type Variant,
} from './suitable-variant.js';

/** The live variants of 2026-11-17 (`apps/api/test/fixtures/samo/variants`, see its README). */
const SAMPLES = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, '../../test/fixtures/samo/variants/variants.json'),
    'utf8',
  ),
) as {
  fields: string[];
  cases: {
    case: string;
    party: { adults: number; childrenAges: number[] };
    variants: unknown[][];
  }[];
};

const at = (name: string): number => SAMPLES.fields.indexOf(name);
/** A row of the samples as the choice reads it. */
const variantOf = (row: readonly unknown[]): Variant => ({
  room: String(row[at('room')]),
  meal: String(row[at('meal')]),
  price: Number(row[at('price')]),
  placement: String(row[at('htPlace')]),
});
/** The choice of the case `name`: the chosen as `[room, placement, meal, price]`, and the rest. */
const chosenOf = (name: string) => {
  const found = SAMPLES.cases.find((one) => one.case === name);
  if (found === undefined) throw new Error(`no sample ${name}`);
  const choice = chooseVariant(found.variants.map(variantOf), found.party)!;
  const { room, placement, meal, price } = choice.chosen;
  return {
    chosen: [room, placement, meal, price],
    why: choice.why,
    childBed: choice.childBed,
    familyRoom: choice.familyRoom,
    minuses: choice.minuses,
    cheapest: choice.cheapest.price,
  };
};

describe('the bed of a child in a placement of the live answers (stage 9, part 6)', () => {
  it.each([
    // Everyone on a place of an adult.
    ['TRPL', [5], 'yes'],
    ['3 PAX', [5], 'yes'],
    ['4 PAX', [3, 9], 'yes'],
    ['DOUBLE+ADL(E-BED)', [5], 'yes'],
    ['DBL+2ADL(BUNK-BED)', [7], 'yes'],
    ['DBL+EX.BED', [5], 'yes'],
    // Two in the room: the child has the second place.
    ['1+1(2-5,99) No EXB', [4], 'yes'],
    ['1+1(0-11,99)', [4], 'yes'],
    // Kompas: the mark of each place of a child.
    ['2+1(0-9,99)NO E-BED', [5], 'no'],
    ['2+1(4-11,99)ABF', [5], 'no'],
    ['4+1(2-4,99)ABF', [2, 6, 11], 'no'],
    ['2+1(2-11,99)E-BED', [5], 'yes'],
    ['2+1(4-11,99)BUNK-BED', [5], 'yes'],
    ['4+1(2-11,99)E-BED', [2, 6, 11], 'yes'],
    ['2+2(2-11,99)E-BED(2-11,99)NO E-BED', [3, 9], 'no'],
    ['2+2(2-11,99)E-BED(2-11,99)ABF', [3, 9], 'no'],
    // Crystal Bay: the extra beds of the whole room.
    ['2+1(2-5,99) No EXB', [5], 'no'],
    ['2+2(2-5,99)(6-11,99)No EXB', [3, 9], 'no'],
    ['2+1(2-5,99) 1 EXB', [5], 'yes'],
    ['3+1(6-11,99) 1 EXB', [3, 9], 'yes'],
    ['2+3(2-5,99)(6-11,99)(6-11,99) 1 EXB', [2, 6, 11], 'unknown'],
    // No mark: the placement does not tell.
    ['2+1(2-5,99)', [5], 'unknown'],
    ['2+2(2-5,99)(6-11,99)', [3, 9], 'unknown'],
    ['2+3(0-11,99)', [2, 6, 11], 'unknown'],
    [null, [5], 'unknown'],
    // An infant needs no bed of its own.
    ['2+1(0-2,99)', [1], 'yes'],
    ['DBL', [1], 'yes'],
  ] as const)('%s with children %j — %s', (placement, ages, bed) => {
    expect(childBedOf(placement, ages)).toBe(bed);
  });

  it('says no only where a placement of the samples says so, and reads every one of them', () => {
    const read = { yes: 0, no: 0, unknown: 0 };
    for (const one of SAMPLES.cases) {
      if (!one.party.childrenAges.some((age) => age >= 2)) continue;
      for (const variant of one.variants.map(variantOf)) {
        const bed = childBedOf(variant.placement, one.party.childrenAges);
        read[bed] += 1;
        if (bed === 'no') expect(variant.placement).toMatch(/NO E-BED|ABF|No EXB/u);
      }
    }

    expect(read).toEqual({ yes: 301, no: 140, unknown: 155 });
  });
});

describe('the variant of a hotel that suits the party (stage 9, part 6)', () => {
  it('gives a child of 5 a bed of its own over the cheapest without one', () => {
    expect(chosenOf('kompas.almaty-thailand.2ad-5.1')).toEqual({
      chosen: ['FAMILY ROOM (KING+SINGLE BED)', 'TRPL', 'RO', 2496.56],
      why: ['child_bed'],
      childBed: 'yes',
      familyRoom: null,
      minuses: ['room_only'],
      cheapest: 2348.77,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-5.2')).toMatchObject({
      chosen: ['Sea Breeze Room', '2+1(2-11,99)E-BED', 'BB', 2734.02],
      why: ['child_bed'],
      cheapest: 2676.15,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-5.3')).toMatchObject({
      chosen: ['VILLA ONE BEDROOM SUITE WITH PRIVATE POOL', '2+1(2-9,99)E-BED', 'BB', 3126.55],
      why: ['child_bed', 'meal'],
      minuses: [],
      cheapest: 2682.1,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-5.1')).toMatchObject({
      chosen: ['Superior Garden View', '2+1(2-5,99) 1 EXB', 'BB', 2134.94],
      why: ['child_bed'],
      cheapest: 2069,
    });
  });

  it('gives two children a family room, and tells when no variant has a bed for each', () => {
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-3-9.1')).toEqual({
      chosen: ['FAMILY ROOM GARDEN VIEW', '4 PAX', 'BB', 2964.17],
      why: ['child_bed', 'family_room'],
      childBed: 'yes',
      familyRoom: true,
      minuses: [],
      cheapest: 2682.3,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-2-6-11.1')).toMatchObject({
      chosen: ['FAMILY ROOM (2 KING BED)', '4+1(2-9,99)E-BED', 'RO', 4052.03],
      why: ['child_bed'],
      minuses: ['room_only'],
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-3-9.1')).toEqual({
      chosen: ['DELUXE (DOUBLE BED)', '2+2(2-11,99)E-BED(2-11,99)ABF', 'BB', 3207.82],
      why: ['meal'],
      childBed: 'no',
      familyRoom: false,
      minuses: ['no_child_bed', 'no_family_room'],
      cheapest: 3045.78,
    });
  });

  it('gives an infant a meal but no bed of its own, and four adults the cheapest', () => {
    expect(chosenOf('kompas.bishkek-turkey.2ad-1.1')).toEqual({
      chosen: ['STANDARD ROOM', '2+1(0-2,99)', 'BB', 1020.01],
      why: ['meal'],
      childBed: null,
      familyRoom: null,
      minuses: [],
      cheapest: 989.24,
    });
    // The owner asked for a family room from two children: four adults get no preference for one.
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1')).toMatchObject({
      why: [],
      childBed: null,
      familyRoom: null,
      cheapest: 2918.01,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1').chosen[3]).toBe(2918.01);
  });

  it('gives three adults and a child no family room over a cheaper one: a bed of its own only', () => {
    for (const name of ['kompas.bishkek-egypt.3ad-7.2', 'crystalbay.almaty-vietnam.3ad-7.1']) {
      expect(chosenOf(name)).toMatchObject({ familyRoom: null });
      expect(chosenOf(name).why).not.toContain('family_room');
    }
    expect(chosenOf('crystalbay.almaty-vietnam.3ad-7.2')).toMatchObject({
      why: ['child_bed'],
      familyRoom: null,
    });
  });

  it('at one price, gives the children a place of their own over a placement that does not tell', () => {
    expect(chosenOf('kompas.bishkek-turkey.2ad-3-9.1')).toMatchObject({
      chosen: ['STD ROOM WITHOUT AIR CONDITIONER', '4 PAX', 'BB', 1764.64],
      why: ['meal'],
      childBed: 'yes',
      minuses: ['no_family_room'],
    });
  });

  it('leaves a couple the cheapest variant, and studies a party with children only', () => {
    const couples = SAMPLES.cases.filter(
      (one) => one.party.adults === 2 && one.party.childrenAges.length === 0,
    );
    expect(couples).toHaveLength(10);
    for (const one of couples) {
      const variants = one.variants.map(variantOf);
      const choice = chooseVariant(variants, one.party)!;
      expect(choice).toMatchObject({ why: [], childBed: null, familyRoom: null, minuses: [] });
      expect(choice.chosen).toBe(choice.cheapest);
      expect(choice.chosen.price).toBe(Math.min(...variants.map((variant) => variant.price)));
    }
    expect(needsStudy({ adults: 2, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 3, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 4, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 2, childrenAges: [1] })).toBe(true);
  });

  it('puts a room without a window back, and chooses nothing of no variants', () => {
    const plain = { meal: 'BB', placement: 'DBL' };
    const choice = chooseVariant(
      [
        { ...plain, room: 'Standard NO WINDOW', price: 500 },
        { ...plain, room: 'Standard', price: 520 },
      ],
      { adults: 2, childrenAges: [] },
    );

    expect(choice?.chosen.room).toBe('Standard');
    expect(choice?.cheapest.room).toBe('Standard');
    expect(chooseVariant([], { adults: 2, childrenAges: [5] })).toBeUndefined();
  });

  it('changes the variant of these cases of the samples, and of no other', () => {
    const changed = SAMPLES.cases.flatMap((one) => {
      const choice = chooseVariant(one.variants.map(variantOf), one.party)!;
      return choice.chosen === choice.cheapest
        ? []
        : [[one.case, choice.cheapest.price, choice.chosen.price, choice.why.join('+')]];
    });

    expect(changed).toEqual([
      ['crystalbay.almaty-vietnam.2ad-2-6-11.1', 3414.27, 3480.21, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-2-6-11.2', 4181.57, 4304.65, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.1', 2682.3, 2964.17, 'child_bed+family_room'],
      ['crystalbay.almaty-vietnam.2ad-3-9.3', 2811.96, 2948.51, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.1', 2069, 2134.94, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.2', 2352.51, 2418.44, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.2', 3262.78, 3368.56, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.3', 2926.53, 3032.3, 'child_bed'],
      ['kompas.almaty-thailand.1ad-4.1', 1624.38, 1716.97, 'meal'],
      ['kompas.almaty-thailand.1ad-4.2', 1824.71, 1895.72, 'meal'],
      ['kompas.almaty-thailand.1ad-4.3', 1832.71, 1879.01, 'meal'],
      ['kompas.almaty-thailand.2ad-1.1', 1664.38, 1756.97, 'meal'],
      ['kompas.almaty-thailand.2ad-2-6-11.1', 3913.15, 4052.03, 'child_bed'],
      ['kompas.almaty-thailand.2ad-2-6-11.2', 4860.77, 5061.47, 'child_bed'],
      ['kompas.almaty-thailand.2ad-3-9.1', 3045.78, 3207.82, 'meal'],
      ['kompas.almaty-thailand.2ad-3-9.3', 3100.96, 3239.85, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.1', 2348.77, 2496.56, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.2', 2676.15, 2734.02, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.3', 2682.1, 3126.55, 'child_bed+meal'],
      ['kompas.almaty-thailand.3ad-7.1', 3100.96, 3239.85, 'child_bed'],
      ['kompas.almaty-thailand.3ad-7.2', 4054.2, 4103.26, 'child_bed'],
      ['kompas.bishkek-turkey.1ad-4.1', 865.51, 891.66, 'meal'],
      ['kompas.bishkek-turkey.2ad-1.1', 989.24, 1020.01, 'meal'],
      ['kompas.bishkek-turkey.2ad-3-9.1', 1549.25, 1764.64, 'meal'],
      ['kompas.bishkek-turkey.2ad-3-9.2', 2172.33, 2326.18, 'meal'],
      ['kompas.bishkek-turkey.2ad-5.1', 1223.24, 1254.01, 'meal'],
      ['kompas.bishkek-turkey.3ad-7.1', 1616.25, 1831.64, 'meal'],
    ]);
  });

  it('tells a flight there in the deep of the night: every time of it before 05:00', () => {
    expect(nightFlight(['01:40'])).toBe(true);
    expect(nightFlight(['00:30', '04:59'])).toBe(true);
    expect(nightFlight(['00:30', '10:15'])).toBe(false);
    expect(nightFlight(['05:00'])).toBe(false);
    expect(nightFlight([])).toBe(false);
    expect(nightFlight(undefined)).toBe(false);
  });
});
```

Run: `pnpm vitest run apps/api/src/search/suitable-variant.spec.ts`

Expected: FAIL — нет модуля `./suitable-variant.js`. Настоящий вывод: `Error: Cannot find module './suitable-variant.js'`, `Test Files  1 failed (1)`.

- [ ] **Step 2: Правила выбора**

Создайте `apps/api/src/search/suitable-variant.ts`:

```ts
import type { ChildBed, OfferChoiceMinus, OfferChoiceReason } from '@amin/contracts';
import { FAMILY_ROOM, NO_WINDOW, ROOM_ONLY } from './offer-pick.js';

/*
 * The variant of a hotel that suits the party (stage 9, part 6; the owner, 2026-11-17: «на шаге 2
 * нужно брать самый подходящий: если есть 1 ребёнок, если есть 2 ребёнка и т. д. — получать именно
 * подходящие варианты, а не просто самый дешёвый»). The placements are read as the live answers of
 * Kompas and Crystal Bay of 2026-11-17 write them (`test/fixtures/samo/variants`: 50 hotels, 8
 * parties, 794 variants; the table — the reference of SAMO, section 11). Kompas marks the place of
 * each child (`2+2(2-11,99)E-BED(2-11,99)NO E-BED`), Crystal Bay the extra beds of the whole room at
 * the end (`2+1(2-5,99) No EXB`, `… 1 EXB`); a placement without places of children (`TRPL`,
 * `3 PAX`, `DOUBLE+ADL(E-BED)`) puts everyone on a place of an adult. The `childNoBed` flag of a
 * price is not read: the live answers set it for a bunk bed and an extra bed too (`BUNK-BED`,
 * `4+1(2-11,99)E-BED`), and for `ABF` at one hotel of two. What a placement does not tell is
 * `unknown`, never a guess.
 */

/**
 * A child this old or older needs a bed of its own. A younger one sleeps in a cot or with its
 * parents: the live answers do not count it (`DBL` for two adults and a child of 1).
 */
export const OWN_BED_FROM_AGE = 2;
/** A flight there before this time is a flight in the deep of the night: hard with children. */
export const NIGHT_FLIGHT_UNTIL = '05:00';

/** At one price: a bed of its own for each child first. */
const CHILD_BED_RANK: Record<ChildBed, number> = { yes: 0, unknown: 1, no: 2 };

/** The adults and the children on places of children at the start of a placement (`2+1`). */
const PLACES = /^\s*(\d+)\s*\+\s*(\d+)/u;
/** A place of a child (`(2-11,99)`) and its mark, up to the next place. */
const CHILD_PLACE = /\((\d+)-(\d+),\d+\)([^(]*)/gu;
/** Crystal Bay: no extra bed in the room (`No EXB`). */
const ROOM_WITHOUT_EXTRA_BED = /\bno\s*exb\b/iu;
/** Crystal Bay: the extra beds of the room (`1 EXB`). */
const ROOM_EXTRA_BEDS = /(\d+)\s*exb\b/iu;
/**
 * Kompas: a place of a child without a bed of its own — `NO E-BED`, and `ABF` (a breakfast, no bed:
 * in all 19 rooms of the samples that have both, `ABF` is cheaper than `E-BED` of the same room,
 * meal and flight).
 */
const PLACE_WITHOUT_BED = /no\s*e-?bed|\babf\b/iu;
/** Kompas: a place of a child with a bed — an extra bed, a bunk bed, a sofa bed. */
const PLACE_WITH_BED = /e-?bed|bunk|sofa/iu;

/**
 * Whether each child of `childrenAges` that needs one has a bed of its own in `placement`: `yes`,
 * `no`, or `unknown` when the placement does not tell. No child needs one — `yes`.
 */
export function childBedOf(
  placement: string | null | undefined,
  childrenAges: readonly number[],
): ChildBed {
  const infants = childrenAges.filter((age) => age < OWN_BED_FROM_AGE).length;
  if (infants === childrenAges.length) return 'yes';
  const text = placement?.trim() ?? '';
  if (text === '') return 'unknown';
  // Two in the room (`1+1(2-5,99) No EXB`): the child has the second place, as in `DBL`.
  const places = PLACES.exec(text);
  if (places !== null && Number(places[1]) + Number(places[2]) <= 2) return 'yes';
  const children = [...text.matchAll(CHILD_PLACE)];
  if (children.length === 0) return 'yes';
  if (ROOM_WITHOUT_EXTRA_BED.test(text)) return children.length > infants ? 'no' : 'unknown';
  const extraBeds = ROOM_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) return Number(extraBeds[1]) >= children.length ? 'yes' : 'unknown';
  const marks = children.map((child) => child[3] ?? '');
  const without = marks.filter((mark) => PLACE_WITHOUT_BED.test(mark)).length;
  // A place without a bed may be an infant's: only more of them than infants say no.
  if (without > infants) return 'no';
  if (without === 0 && marks.every((mark) => PLACE_WITH_BED.test(mark))) return 'yes';
  return 'unknown';
}

/** The party of a search: how many adults, and the ages of the children. */
export interface VariantParty {
  adults: number;
  childrenAges: readonly number[];
}

/** A variant as the choice reads it: its room, meal, price (comparable within its hotel) and placement. */
export interface Variant {
  room: string;
  meal: string;
  price: number;
  placement: string | null;
}

/** The variant chosen, why, and the cheapest the choice started from. */
export interface VariantChoice<T extends Variant> {
  chosen: T;
  /** What the cheapest lacks that the chosen has, in the order of the rules; empty — the chosen is the cheapest. */
  why: OfferChoiceReason[];
  /** Whether each child has a bed of its own in the chosen; null — no child needs one. */
  childBed: ChildBed | null;
  /** The chosen is a family room; null — the party needs none. */
  familyRoom: boolean | null;
  /** What of the chosen does not suit the party (its flight is the caller's to tell). */
  minuses: OfferChoiceMinus[];
  /** The cheapest variant with a window: the cheaper choice when it is not the chosen. */
  cheapest: T;
}

/** The party needs more than the cheapest room: a child (a party without children — as before). */
export function needsStudy(party: VariantParty): boolean {
  return party.childrenAges.length > 0;
}

/**
 * A family room is what the party needs: two children and more (the owner, 2026-11-17: «семейный
 * номер от 2 детей»). Three adults with a child and four adults get no preference for one: a bed of
 * its own for each is the rule for them (the question 4 to the owner).
 */
const needsFamilyRoom = (party: VariantParty): boolean => party.childrenAges.length >= 2;

/**
 * The variant of a hotel that suits `party` best (the owner's rules of 2026-11-17, in his order): of
 * the variants with a window, cheapest first, keep — when any of them does — those where each child
 * of 2 and older has a bed of its own (not `no`: `unknown` is not paid more for); for two children
 * and more, the family rooms (`FAMILY_ROOM`: family, two bedrooms,
 * connecting, suite, villa); with any child, a meal (not room only). The cheapest of what is left.
 * A party without children gets the cheapest with a window, as before; none — no variants.
 * At one price a variant with a bed of its own for each child comes first, then one that does not
 * tell, then one without.
 */
export function chooseVariant<T extends Variant>(
  variants: readonly T[],
  party: VariantParty,
): VariantChoice<T> | undefined {
  const bedNeeded = party.childrenAges.some((age) => age >= OWN_BED_FROM_AGE);
  const bedOf = (variant: T): ChildBed => childBedOf(variant.placement, party.childrenAges);
  // At one price, a bed of its own first: `yes`, then `unknown`, then `no`.
  const bedRank = (variant: T): number => (bedNeeded ? CHILD_BED_RANK[bedOf(variant)] : 0);
  const byPrice = variants
    .map((variant, at) => ({ variant, at }))
    .sort(
      (one, other) =>
        one.variant.price - other.variant.price ||
        bedRank(one.variant) - bedRank(other.variant) ||
        one.at - other.at,
    )
    .map(({ variant }) => variant);
  const withWindow = byPrice.filter((variant) => !NO_WINDOW.test(variant.room));
  let left = withWindow.length > 0 ? withWindow : byPrice;
  const cheapest = left[0];
  if (cheapest === undefined) return undefined;
  const keep = (fits: (variant: T) => boolean): void => {
    const fitting = left.filter(fits);
    if (fitting.length > 0) left = fitting;
  };
  const children = party.childrenAges.length > 0;
  const familyNeeded = needsFamilyRoom(party);
  if (bedNeeded) keep((variant) => bedOf(variant) !== 'no');
  if (familyNeeded) keep((variant) => FAMILY_ROOM.test(variant.room));
  if (children) keep((variant) => !ROOM_ONLY.test(variant.meal));
  const chosen = left[0]!;
  // What the cheapest lacks that the chosen has: the AI tells the cheaper by it (CHEAPER_LACKS).
  const why: OfferChoiceReason[] = [];
  if (chosen !== cheapest) {
    if (bedNeeded && bedOf(cheapest) === 'no' && bedOf(chosen) !== 'no') why.push('child_bed');
    if (familyNeeded && !FAMILY_ROOM.test(cheapest.room) && FAMILY_ROOM.test(chosen.room)) {
      why.push('family_room');
    }
    if (children && ROOM_ONLY.test(cheapest.meal) && !ROOM_ONLY.test(chosen.meal)) why.push('meal');
  }
  const childBed = bedNeeded ? bedOf(chosen) : null;
  const familyRoom = familyNeeded ? FAMILY_ROOM.test(chosen.room) : null;
  const minuses: OfferChoiceMinus[] = [];
  if (childBed === 'no') minuses.push('no_child_bed');
  if (childBed === 'unknown') minuses.push('child_bed_unknown');
  if (familyRoom === false) minuses.push('no_family_room');
  if (children && ROOM_ONLY.test(chosen.meal)) minuses.push('room_only');
  return { chosen, why, childBed, familyRoom, minuses, cheapest };
}

/** The flight there is in the deep of the night: every time of it (`listTime`) before 05:00. */
export function nightFlight(times: readonly string[] | undefined): boolean {
  return (
    times !== undefined && times.length > 0 && times.every((time) => time < NIGHT_FLIGHT_UNTIL)
  );
}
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

edit('apps/api/src/search/offer-pick.ts', [
    ("/** A room without a window. */\nconst NO_WINDOW =",
     "/** A room without a window (also suitable-variant.ts, stage 9, part 6). */\nexport const NO_WINDOW ="),
    ("/** A room for a party of four or more. */\nconst FAMILY_ROOM =",
     "/** A room for a party of four or more. */\nexport const FAMILY_ROOM ="),
    ("/** Room only: no meal. */\nconst ROOM_ONLY =",
     "/** Room only: no meal. */\nexport const ROOM_ONLY ="),
    ("const FAMILY_PARTY = 4;", "export const FAMILY_PARTY = 4;"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/suitable-variant.ts apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/offer-pick.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier — все три файла `(unchanged)`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/offer-pick.spec.ts`

Expected: PASS. Настоящий вывод: типы прошли; `Test Files  2 passed (2)`, `Tests  50 passed (50)` — все ожидаемые варианты совпали с разбором на Python с первого прогона; ESLint по изменённым файлам — чисто.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search/suitable-variant.ts apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/offer-pick.ts
git commit -q -m "feat(search): the variant of a hotel that suits a family — a bed for each child, a family room, a meal — read from the live placements

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `6e264a0`.

---

### Task 4: Изучение отелей короткого списка (`OfferStudy`, `HotelVariants.storedVariants`)

**Files:**

- Create: `apps/api/src/search/search-deadline.ts`, `apps/api/src/search/offer-study.ts`, `apps/api/src/search/offer-study.spec.ts`
- Modify: `apps/api/src/search/hotel-variants.ts`, `apps/api/src/search/search.service.ts` (срок поиска — из своего модуля), `apps/api/src/search/search-core.module.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/search/offer-study.spec.ts`:

```ts
import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { Search } from '../db/schema.js';
import type { StoredVariants } from './hotel-variants.js';
import { fitsSearch, OfferStudy, offerChoiceOf, studiedVariant } from './offer-study.js';
import { normalizeName } from './search-plan.js';
import type { StoredOffer } from './search-store.js';
import { chooseVariant } from './suitable-variant.js';

/** An offer of a search of a family, as the store gives it. */
const stored = (id: string, extra: Partial<StoredOffer> = {}): StoredOffer => ({
  id,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: '52145',
  hotelName: 'BAAN SS KARON',
  resortExternalId: '1321',
  resortName: 'Карон',
  stars: 3,
  category: '3*',
  room: 'STANDARD ROOM',
  meal: 'RO',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [5],
  price: 2348.77,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-11-17T05:00:00.000Z'),
  ...extra,
});
const PARENT = { query: {} } as Pick<Search, 'query'>;
const searchOf = (id: string, resultCount: number) => ({ id, resultCount }) as Search;

describe('the study of the hotels of a family’s list (stage 9, part 6)', () => {
  it('asks every hotel at once and gives the variants of those that answered in time, by the id of the offer', async () => {
    const calls: { id: string; conversationId?: string; signal?: AbortSignal }[] = [];
    const lines: { level: string; fields: Record<string, unknown> }[] = [];
    const answers: Record<string, () => Promise<StoredVariants>> = {
      a: () => Promise.resolve({ kind: 'found', search: searchOf('search-a', 2), cached: false }),
      b: () => Promise.resolve({ kind: 'failed', error: 'timeout' }),
      // Past the deadline: not waited for.
      c: () => new Promise<StoredVariants>(() => undefined),
      d: () => Promise.reject(new Error('the database is down')),
      // Nothing of the hotel can be sold: it stays as the search found it.
      e: () => Promise.resolve({ kind: 'found', search: searchOf('search-e', 0), cached: true }),
    };
    const study = new OfferStudy(
      {
        storedVariants: (offer, _parent, options = {}) => {
          calls.push({ id: offer.id, ...options });
          return answers[offer.id]!();
        },
      },
      {
        page: (searchId) =>
          Promise.resolve(searchId === 'search-a' ? [stored('a1'), stored('a2')] : []),
      },
      {
        info: (fields) => lines.push({ level: 'info', fields }),
        warn: (fields) => lines.push({ level: 'warn', fields }),
      },
    );

    const studied = await study.study(
      ['a', 'b', 'c', 'd', 'e'].map((id) => stored(id)),
      PARENT,
      { conversationId: 'conversation', deadlineMs: 50 },
    );

    expect([...studied.keys()]).toEqual(['a']);
    expect(studied.get('a')!.map((offer) => offer.id)).toEqual(['a1', 'a2']);
    expect(
      calls.map((call) => [call.id, call.conversationId, call.signal instanceof AbortSignal]),
    ).toEqual(['a', 'b', 'c', 'd', 'e'].map((id) => [id, 'conversation', true]));
    expect(lines).toEqual([
      { level: 'warn', fields: { err: expect.any(Error) as unknown, offerId: 'd' } },
      {
        level: 'info',
        fields: {
          hotels: 5,
          studied: 1,
          failed: 2,
          late: true,
          durationMs: expect.any(Number) as number,
        },
      },
    ]);
  });

  it('asks nothing of no hotels', async () => {
    const study = new OfferStudy(
      { storedVariants: () => Promise.reject(new Error('not asked')) },
      { page: () => Promise.reject(new Error('not asked')) },
      { info: () => undefined, warn: () => undefined },
    );

    expect(await study.study([], PARENT)).toEqual(new Map());
  });

  it('takes a variant only within the budget and of the meal the customer named', () => {
    const rates = { USD: 87.5 };
    const meals = new Set([normalizeName('BB')]);
    const variant = (meal: string, price: number, currency = 'USD') => ({ meal, price, currency });

    expect(fitsSearch(variant('HB', 900), { meals: [] }, meals, rates)).toBe(true);
    expect(fitsSearch(variant('HB', 900), { meals: ['Завтраки'] }, meals, rates)).toBe(false);
    expect(fitsSearch(variant('BB', 900), { meals: ['Завтраки'] }, meals, rates)).toBe(true);
    const budget = { max: 1_000, currency: 'USD' as const };
    expect(fitsSearch(variant('BB', 1_000), { meals: [], budget }, meals, rates)).toBe(true);
    expect(fitsSearch(variant('BB', 1_001), { meals: [], budget }, meals, rates)).toBe(false);
    // No rate of the currency: the budget does not apply, as in the search.
    expect(fitsSearch(variant('BB', 5_000, 'EUR'), { meals: [], budget }, meals, rates)).toBe(true);
  });

  it('tells the AI the variant chosen, the cheaper one and a flight at night with children', () => {
    const cheap = stored('cheap', {
      raw: { placement: '2+1(0-9,99)NO E-BED', departureTimes: ['01:40'] },
    });
    const family = stored('family', {
      room: 'FAMILY ROOM (KING+SINGLE BED)',
      price: 2496.56,
      raw: { placement: 'TRPL', departureTimes: ['01:40'] },
    });
    const party = { adults: 2, childrenAges: [5] };
    const choice = chooseVariant([cheap, family].map(studiedVariant), party)!;

    expect(offerChoiceOf(choice, party, 2)).toEqual<OfferChoice>({
      why: ['child_bed'],
      childBed: 'yes',
      familyRoom: null,
      minuses: ['room_only', 'night_flight'],
      cheaper: {
        room: 'STANDARD ROOM',
        placement: '2+1(0-9,99)NO E-BED',
        meal: 'RO',
        price: 2348.77,
        currency: 'USD',
        priceKgs: null,
      },
      variants: 2,
    });
    // Four adults: no preference for a family room; the flight at night is told with children only.
    const adults = { adults: 4, childrenAges: [] };
    const alone = chooseVariant([family].map(studiedVariant), adults)!;
    expect(offerChoiceOf(alone, adults, 1)).toEqual<OfferChoice>({
      why: [],
      childBed: null,
      familyRoom: null,
      minuses: [],
      cheaper: null,
      variants: 1,
    });
  });
});
```

Run: `pnpm vitest run apps/api/src/search/offer-study.spec.ts`

Expected: FAIL — нет модуля `./offer-study.js`. Настоящий вывод: `Error: Cannot find module './offer-study.js'`, `Test Files  1 failed (1)`.

- [ ] **Step 2: Срок поиска в своём модуле, варианты отеля по предложению, изучение**

Создайте `apps/api/src/search/search-deadline.ts`:

```ts
/**
 * How long the suppliers of a search are waited for, all together (stage 2 plan, section 3: a
 * search answers within 30 seconds; the rest of the 30 s is for reading the catalog and storing
 * the results). A request still running then is cancelled and counts as `timeout`. A module of its
 * own (stage 9, part 6): the variants of a hotel wait as long, and the search studies them — the
 * search and the variants must not import each other.
 */
export const SEARCH_DEADLINE_MS = 25_000;
/** The token of the deadline, so a test can shorten it. */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');
```

Создайте `apps/api/src/search/offer-study.ts`:

```ts
import type { KgsRates, OfferChoice, SearchQuery } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { HotelVariants } from './hotel-variants.js';
import { readOfferRaw } from './offer-details.js';
import { normalizeName } from './search-plan.js';
import { priceInBudgetCurrency } from './search-results.js';
import { SearchStore, type StoredOffer } from './search-store.js';
import { nightFlight, type VariantChoice, type VariantParty } from './suitable-variant.js';

/*
 * The hotels of the AI's list studied whole (stage 9, part 6; the owner, 2026-11-17: «сперва бот
 * будет брать полную информацию, а потом только решать, что показывать клиенту»): for a family
 * (children) every variant of each hotel of the shortlist on its date,
 * nights and party — the request of `get_hotel_variants` (`PARTITION_PRICE=63`), made, stored and
 * reused as its search (HotelVariants), so `get_hotel_variants` of a hotel of the list asks the
 * supplier nothing again. The requests go at once, within the limits of the transport
 * (`search.supplierConcurrency` per supplier), for STUDY_DEADLINE_MS at most; a hotel not studied
 * by then, or whose supplier failed, stays as the search found it. Nothing here fails the search.
 */

/**
 * How long the study of the hotels of a list takes at most. The narrowed request of a hotel takes
 * 0.3–0.7 s at Kompas (the reference of SAMO, section 8: a recheck is the same request), so 12
 * hotels of one supplier, 2 at a time, take 1.8–4.2 s; the owner agreed to an answer 5–8 s longer.
 */
export const STUDY_DEADLINE_MS = 6_000;
/** The variants of a hotel read at most (the live answers: 4–40 rows of a hotel). */
export const STUDY_VARIANTS_MAX = 40;

export interface StudyOptions {
  /** The conversation whose AI searches: the searches of the variants are stored with it. */
  conversationId?: string;
  /** Instead of STUDY_DEADLINE_MS (tests). */
  deadlineMs?: number;
}

/** Where OfferStudy writes its lines (ids, codes and numbers). PinoLogger fits it. */
export interface OfferStudyLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** A stored variant as the choice reads it (chooseVariant). */
export interface StudiedVariant {
  room: string;
  meal: string;
  /** In som when it has one: the variants of a hotel are of one currency. */
  price: number;
  placement: string | null;
  stored: StoredOffer;
}

/** A stored variant for the choice. */
export function studiedVariant(stored: StoredOffer): StudiedVariant {
  return {
    room: stored.room,
    meal: stored.meal,
    price: stored.priceKgs ?? stored.price,
    placement: readOfferRaw(stored.raw).placement ?? null,
    stored,
  };
}

/**
 * Whether a variant answers what the customer asked of the search: the meal named — one of `meals`,
 * those of the hotel's offers the search found (`normalizeName`) — and the budget, as the search
 * applies it (no rate of the currency — no budget). The variants are asked without the filters of
 * the search.
 */
export function fitsSearch(
  variant: Pick<StoredOffer, 'meal' | 'price' | 'currency'>,
  query: Pick<SearchQuery, 'meals' | 'budget'>,
  meals: ReadonlySet<string>,
  rates: KgsRates,
): boolean {
  if (query.meals.length > 0 && !meals.has(normalizeName(variant.meal))) return false;
  if (query.budget === undefined) return true;
  const price = priceInBudgetCurrency(variant, query.budget, rates);
  return price === undefined || price <= query.budget.max;
}

/**
 * What the AI is told of the variant chosen for a hotel (OfferChoice): the choice, the flight there
 * in the deep of the night for a party with children (`listTime` of the variant), and the cheapest
 * variant of the hotel when it is not the chosen.
 */
export function offerChoiceOf(
  choice: VariantChoice<StudiedVariant>,
  party: VariantParty,
  variants: number,
): OfferChoice {
  const minuses = [...choice.minuses];
  const times = readOfferRaw(choice.chosen.stored.raw).departureTimes;
  if (party.childrenAges.length > 0 && nightFlight(times)) minuses.push('night_flight');
  const cheapest = choice.cheapest;
  return {
    why: [...choice.why],
    childBed: choice.childBed,
    familyRoom: choice.familyRoom,
    minuses,
    cheaper:
      cheapest === choice.chosen
        ? null
        : {
            room: cheapest.stored.room,
            placement: cheapest.placement,
            meal: cheapest.stored.meal,
            price: cheapest.stored.price,
            currency: cheapest.stored.currency,
            priceKgs: cheapest.stored.priceKgs,
          },
    variants,
  };
}

/** No study: what the search gets where there is none (tests). */
export const NO_STUDY: Pick<OfferStudy, 'study'> = {
  study: () => Promise.resolve(new Map()),
};

@Injectable()
export class OfferStudy {
  constructor(
    @Inject(HotelVariants) private readonly variants: Pick<HotelVariants, 'storedVariants'>,
    @Inject(SearchStore) private readonly store: Pick<SearchStore, 'page'>,
    @InjectPinoLogger(OfferStudy.name) private readonly logger: OfferStudyLogger,
  ) {}

  /**
   * Every variant of the hotel of each of `offers` (offers of the search `parent`), by the id of the
   * offer, cheapest first: asked at once, for the deadline at most. A hotel whose supplier failed,
   * that did not answer in time or has nothing that can be sold is not in the map.
   */
  async study(
    offers: readonly StoredOffer[],
    parent: Pick<Search, 'query'>,
    options: StudyOptions = {},
  ): Promise<Map<string, StoredOffer[]>> {
    const started = performance.now();
    const studied = new Map<string, StoredOffer[]>();
    if (offers.length === 0) return studied;
    const signal = AbortSignal.timeout(options.deadlineMs ?? STUDY_DEADLINE_MS);
    let failed = 0;
    const one = async (offer: StoredOffer): Promise<void> => {
      try {
        const found = await this.variants.storedVariants(offer, parent, {
          ...(options.conversationId === undefined
            ? {}
            : { conversationId: options.conversationId }),
          signal,
        });
        if (found.kind !== 'found') {
          failed += 1;
          return;
        }
        if (found.search.resultCount === 0) return;
        studied.set(offer.id, await this.store.page(found.search.id, 1, STUDY_VARIANTS_MAX));
      } catch (error) {
        failed += 1;
        this.logger.warn({ err: error, offerId: offer.id }, 'a hotel of the list was not studied');
      }
    };
    const late = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
    await Promise.race([Promise.all(offers.map(one)), late]);
    // What comes after the deadline is not waited for: those hotels stay as the search found them.
    const result = new Map(studied);
    this.logger.info(
      {
        hotels: offers.length,
        studied: result.size,
        failed,
        late: signal.aborted,
        durationMs: Math.round(performance.now() - started),
      },
      'hotels of the list studied',
    );
    return result;
  }
}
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

edit('apps/api/src/search/hotel-variants.ts', [
    ("import { SEARCH_DEADLINE } from './search.service.js';\n",
     "import { SEARCH_DEADLINE } from './search-deadline.js';\n"),
    ("  | { kind: 'failed'; error: SupplierErrorKind };\n\n/** Where HotelVariants writes its lines",
     "  | { kind: 'failed'; error: SupplierErrorKind };\n"
     "\n"
     "/** The search of the variants of a hotel (`storedVariants`), or why there is none. */\n"
     "export type StoredVariants =\n"
     "  { kind: 'found'; search: Search; cached: boolean } | { kind: 'failed'; error: SupplierErrorKind };\n"
     "\n"
     "/** Where HotelVariants writes its lines"),
    ("    const started = performance.now();\n"
     "    const offer = await this.store.findOffer(offerId);\n"
     "    if (offer === undefined) return { kind: 'unknown_offer' };\n"
     "    const parent = await this.store.findSearch(offer.searchId);\n"
     "    if (parent === undefined) return { kind: 'unknown_offer' };\n"
     "    const hash = variantsHash({\n",
     "    const offer = await this.store.findOffer(offerId);\n"
     "    if (offer === undefined) return { kind: 'unknown_offer' };\n"
     "    const parent = await this.store.findSearch(offer.searchId);\n"
     "    if (parent === undefined) return { kind: 'unknown_offer' };\n"
     "    const found = await this.storedVariants(offer, parent, options);\n"
     "    return found.kind === 'found' ? this.#results(found.search, found.cached) : found;\n"
     "  }\n"
     "\n"
     "  /**\n"
     "   * The search of the variants of the hotel of `offer`, an offer of the search `parent`, as\n"
     "   * `variantsOf` makes or reuses it — the AI's search studies the hotels of a family's list by it\n"
     "   * (stage 9, part 6: OfferStudy). `signal` — the caller's deadline, besides SEARCH_DEADLINE_MS.\n"
     "   */\n"
     "  async storedVariants(\n"
     "    offer: StoredOffer,\n"
     "    parent: Pick<Search, 'query'>,\n"
     "    options: HotelVariantsOptions & { signal?: AbortSignal } = {},\n"
     "  ): Promise<StoredVariants> {\n"
     "    const started = performance.now();\n"
     "    const hash = variantsHash({\n"),
    ("  supplierId: string;\n  hotelExternalId: string;\n",
     "  supplierId: string;\n"
     "  /** The departure city of the search (stage 9, part 6): one supplier sells a hotel from several. */\n"
     "  departure: string;\n"
     "  hotelExternalId: string;\n"),
    ("    key.supplierId,\n    key.hotelExternalId,\n",
     "    key.supplierId,\n    normalizeName(key.departure),\n    key.hotelExternalId,\n"),
    ("the variants of the same hotel, date, nights and party only.",
     "the variants of the same departure city, hotel, date, nights and party only."),
    ("      supplierId: offer.supplierId,\n      hotelExternalId: offer.hotelExternalId,\n",
     "      supplierId: offer.supplierId,\n      departure: parent.query.departure,\n      hotelExternalId: offer.hotelExternalId,\n"),
    ("      if (earlier) return this.#results(earlier, true);\n",
     "      if (earlier) return { kind: 'found', search: earlier, cached: true };\n"),
    ("        { offerId, supplier: offer.supplierCode, error: 'unavailable' },\n",
     "        { offerId: offer.id, supplier: offer.supplierCode, error: 'unavailable' },\n"),
    ("    const deadline = AbortSignal.timeout(this.deadlineMs);\n",
     "    const own = AbortSignal.timeout(this.deadlineMs);\n"
     "    const deadline = options.signal === undefined ? own : AbortSignal.any([own, options.signal]);\n"),
    ("      this.logger.info({ offerId, supplier: supplier.code, error: code }, 'hotel variants failed');\n",
     "      this.logger.info(\n"
     "        { offerId: offer.id, supplier: supplier.code, error: code },\n"
     "        'hotel variants failed',\n"
     "      );\n"),
    ("        offerId,\n        searchId: search.id,\n",
     "        offerId: offer.id,\n        searchId: search.id,\n"),
    ("    return this.#results(search, false);\n  }\n",
     "    return { kind: 'found', search, cached: false };\n  }\n"),
])
edit('apps/api/src/search/search.service.ts', [
    ("/**\n"
     " * How long the suppliers of a search are waited for, all together (stage 2 plan, section 3: a\n"
     " * search answers within 30 seconds; the rest of the 30 s is for reading the catalog and storing\n"
     " * the results). A request still running then is cancelled and counts as `timeout`.\n"
     " */\n"
     "export const SEARCH_DEADLINE_MS = 25_000;\n"
     "/** The token of the deadline, so a test can shorten it. */\n"
     "export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');\n",
     "/** The deadline of a search, in a module of its own (stage 9, part 6): HotelVariants reads it too. */\n"
     "export { SEARCH_DEADLINE, SEARCH_DEADLINE_MS } from './search-deadline.js';\n"),
    ("import { pickOffers } from './offer-pick.js';\n",
     "import { pickOffers } from './offer-pick.js';\n"
     "import { SEARCH_DEADLINE } from './search-deadline.js';\n"),
])
edit('apps/api/src/search/search-core.module.ts', [
    ("import { OfferRecheck } from './offer-recheck.service.js';\n",
     "import { OfferRecheck } from './offer-recheck.service.js';\n"
     "import { OfferStudy } from './offer-study.js';\n"),
    (" * of hotels (stage 10, part 1: PriorityHotels) — the AI's list of a search and `get_offer_details`.\n",
     " * of hotels (stage 10, part 1: PriorityHotels) — the AI's list of a search and `get_offer_details`.\n"
     " * The study of the hotels of a family's list (stage 9, part 6: OfferStudy) — the AI's search.\n"),
    ("    OfferContents,\n    PriorityHotels,\n    { provide: SEARCH_DEADLINE",
     "    OfferContents,\n    PriorityHotels,\n    OfferStudy,\n    { provide: SEARCH_DEADLINE"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/search-deadline.ts apps/api/src/search/offer-study.ts apps/api/src/search/offer-study.spec.ts apps/api/src/search/hotel-variants.ts apps/api/src/search/search.service.ts apps/api/src/search/search-core.module.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier собрал тип `StoredVariants` в одну строку (`hotel-variants.ts`) — текст выше в его форме; ESLint: `expect.any(Error)` и `expect.any(Number)` в тесте — «unsafe assignment», добавлены `as unknown` и `as number`, как в других тестах, — текст выше в этой форме.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/search/offer-study.spec.ts apps/api/src/search/hotel-variants.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/test/ai-tools.int-spec.ts`

Expected: PASS (тест вариантов `ai-tools.int-spec.ts` — кэш и сохранение поиском, как было). Настоящий вывод: типы и ESLint чисты; `Test Files  4 passed (4)`, `Tests  28 passed (28)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search/search-deadline.ts apps/api/src/search/offer-study.ts apps/api/src/search/offer-study.spec.ts apps/api/src/search/hotel-variants.ts apps/api/src/search/search.service.ts apps/api/src/search/search-core.module.ts
git commit -q -m "feat(search): the study of the hotels of a list — every variant of each at once, within a deadline, reused as get_hotel_variants

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `3084242`.

---

### Task 5: Подборка AI для семьи поверх изученных отелей (`SearchService.#aiPage`)

**Files:**

- Modify: `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-store.ts` (`offerRecordOf`), `apps/api/test/search.int-spec.ts`, `apps/api/test/search-budget.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

Сервис поиска в тестах получает изучение последним аргументом (по умолчанию — `NO_STUDY`, `search.studyHotels` 0: прежние тесты не меняются).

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

edit('apps/api/test/search.int-spec.ts', [
    ("import type { KgsRates, SearchQuery, SearchResponse, SearchResults } from '@amin/contracts';\n",
     "import { randomUUID } from 'node:crypto';\n"
     "import type { KgsRates, SearchQuery, SearchResponse, SearchResults } from '@amin/contracts';\n"),
    ("import { SearchCatalog } from '../src/search/search-catalog.js';\n",
     "import { NO_STUDY, type OfferStudy } from '../src/search/offer-study.js';\n"
     "import { SearchCatalog } from '../src/search/search-catalog.js';\n"),
    ("  'search.priorityPlaces': number;\n",
     "  'search.priorityPlaces': number;\n  'search.studyHotels': number;\n"),
    ("  'search.priorityPlaces': 4,\n",
     "  'search.priorityPlaces': 4,\n  'search.studyHotels': 0,\n"),
    ("    priority: Pick<PriorityHotels, 'marksFor'> = app.get(PriorityHotels),\n  ) => {\n",
     "    priority: Pick<PriorityHotels, 'marksFor'> = app.get(PriorityHotels),\n"
     "    study: Pick<OfferStudy, 'study'> = NO_STUDY,\n  ) => {\n"),
    ("      priority,\n    );\n  };\n",
     "      priority,\n      study,\n    );\n  };\n"),
    ("  describe('a country spelled another way, of a supplier switched off (stage 9, part 3)', () => {\n",
     r"""  describe('the hotels of a family’s list, studied whole (stage 9, part 6)', () => {
    /** The hotels each study was asked for, and the conversation. */
    const asked: string[][] = [];
    /** The study: Kompas Four has a family room 60 USD dearer than its offer; no other answers. */
    const study: Pick<OfferStudy, 'study'> = {
      study: (offers) => {
        asked.push(offers.map((offer) => offer.hotelName).sort());
        const four = offers.find((offer) => offer.hotelName === 'Kompas Four');
        if (four === undefined) return Promise.resolve(new Map());
        const family = {
          ...four,
          id: randomUUID(),
          searchId: randomUUID(),
          room: 'FAMILY ROOM',
          price: 560,
          priceKgs: four.fxRate === null ? null : 560 * four.fxRate,
          raw: { ...four.raw, placement: 'TRPL' },
        };
        return Promise.resolve(new Map([[four.id, [four, family]]]));
      },
    };
    const familyHotels: ScriptedPrice[] = [
      { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
      {
        hotelKey: '1002',
        hotel: 'Kompas Four',
        price: 500,
        fields: { id: '0x4a', htPlace: '2+1(0-9,99)NO E-BED' },
      },
    ];
    /** The searches the offers of a list belong to. */
    const searchesOf = async (found: SearchResults): Promise<Set<string>> => {
      const stored = await Promise.all(
        found.offers.map((offer) => app.get(SearchStore).findOffer(offer.id)),
      );
      return new Set(stored.map((offer) => offer!.searchId));
    };

    it('lists the variant that gives the child a bed, with why and the cheaper one, as one list of its own', async () => {
      answer(kompasFake, familyHotels);

      const found = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(57), to: daysFromToday(63) } },
        { forAi: true, pageSize: 5 },
      );

      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      const lists = await searchesOf(found);
      searchIds.push(...lists);
      expect(asked.at(-1)).toEqual([
        'Crystal Four',
        'Crystal Roubles',
        'Kompas Five',
        'Kompas Four',
      ]);
      expect(found.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
        ['Kompas Four', 'FAMILY ROOM', 560],
        ['Crystal Four', 'STD ROOM', 800],
        ['Kompas Five', 'STD ROOM', 900],
        ['Crystal Roubles', 'STD ROOM', 60_000],
      ]);
      // One list: the offers of one search of their own, not of the search that found them.
      expect(lists.size).toBe(1);
      expect(lists.has(found.searchId)).toBe(false);
      expect(found.offers.map((offer) => found.picks?.[offer.id])).toEqual([
        'cheapest',
        'cheapest',
        'more',
        'more',
      ]);
      expect(found.choices).toEqual({
        [found.offers[0]!.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: {
            room: 'STD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'UAI',
            price: 500,
            currency: 'USD',
            priceKgs: 43_750,
          },
          variants: 2,
        },
      });
    });

    it('lists as the search found it when the study fails, and studies nothing for a couple', async () => {
      answer(kompasFake, familyHotels);
      const broken = { study: () => Promise.reject(new Error('the database is down')) };

      const failed = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        broken,
      ).search(
        { ...QUERY, checkIn: { from: daysFromToday(58), to: daysFromToday(64) } },
        { forAi: true, pageSize: 5 },
      );

      if (failed.kind !== 'results') throw new Error(`expected results, got ${failed.kind}`);
      searchIds.push(failed.searchId);
      expect(failed.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 500],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
        ['Crystal Roubles', 60_000],
      ]);
      expect(failed.choices).toBeUndefined();
      expect(await searchesOf(failed)).toEqual(new Set([failed.searchId]));
      expect(lines).toContainEqual({
        level: 'warn',
        fields: { err: expect.any(Error) as unknown },
        message: 'the hotels of the list were not studied: the list goes as found',
      });

      const before = asked.length;
      const couple = await serviceWith(
        { 'search.studyHotels': 12 },
        5_000,
        app.get(SuppliersService),
        app.get(PriorityHotels),
        study,
      ).search(
        { ...QUERY, childrenAges: [], checkIn: { from: daysFromToday(59), to: daysFromToday(65) } },
        { forAi: true, pageSize: 5 },
      );

      if (couple.kind !== 'results') throw new Error(`expected results, got ${couple.kind}`);
      searchIds.push(couple.searchId);
      expect(asked).toHaveLength(before);
      expect(couple.choices).toBeUndefined();
      expect(couple.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 500],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
        ['Crystal Roubles', 60_000],
      ]);
    });
  });

  describe('a country spelled another way, of a supplier switched off (stage 9, part 3)', () => {
"""),
])
edit('apps/api/test/search-budget.int-spec.ts', [
    ("import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n",
     "import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n"
     "import { OfferStudy } from '../src/search/offer-study.js';\n"),
    ("      app.get(PriorityHotels),\n    ).search(query);\n",
     "      app.get(PriorityHotels),\n      app.get(OfferStudy),\n    ).search(query);\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts
```

Run: `pnpm vitest run apps/api/test/search.int-spec.ts`

Expected: FAIL — `SearchService` берёт 10 аргументов и не изучает: в подборке `STD ROOM` за 500, `choices` нет. Настоящий вывод: `Tests  2 failed | 36 passed (38)` — `expected undefined to deeply equal [ 'Crystal Four', …(3) ]` (изучение не вызывается) и нет строки `warn` о сбое изучения. Prettier перенёс ожидание `asked.at(-1)` на несколько строк — текст выше в его форме; `expect.any(Error) as unknown` — как в задаче 4.

- [ ] **Step 2: Подборка поверх изученных отелей и список отдельным поиском**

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

def between(path, start, end, new):
    """Replaces the text from `start` (included) to `end` (left as is); each once in the file."""
    file = Path(path)
    text = file.read_text()
    if text.count(start) != 1 or text.count(end) != 1:
        raise SystemExit(f'{path}: no single place for: {start[:60]} … {end[:60]}')
    head, rest = text.split(start)
    _, tail = rest.split(end)
    file.write_text(head + new + end + tail)

edit('apps/api/src/search/search-store.ts', [
    ("/**\n * Searches and their offers in the database.",
     "/**\n"
     " * A stored offer as a record to store again (stage 9, part 6: the AI's list of a family, of the\n"
     " * variants of the hotels studied, stored as a search of its own).\n"
     " */\n"
     "export function offerRecordOf(offer: StoredOffer): OfferRecord {\n"
     "  return {\n"
     "    supplierId: offer.supplierId,\n"
     "    externalOfferId: offer.externalOfferId,\n"
     "    request: offer.request,\n"
     "    hotelExternalId: offer.hotelExternalId,\n"
     "    hotelName: offer.hotelName,\n"
     "    resortExternalId: offer.resortExternalId,\n"
     "    resortName: offer.resortName,\n"
     "    stars: offer.stars,\n"
     "    category: offer.category,\n"
     "    room: offer.room,\n"
     "    meal: offer.meal,\n"
     "    checkIn: offer.checkIn,\n"
     "    nights: offer.nights,\n"
     "    adults: offer.adults,\n"
     "    childrenAges: offer.childrenAges,\n"
     "    price: offer.price,\n"
     "    currency: offer.currency,\n"
     "    priceKgs: offer.priceKgs,\n"
     "    fxRate: offer.fxRate,\n"
     "    hotelAvailability: offer.hotelAvailability,\n"
     "    flightThere: offer.flightThere,\n"
     "    flightBack: offer.flightBack,\n"
     "    instantConfirmation: offer.instantConfirmation,\n"
     "    raw: offer.raw,\n"
     "    hotelKey: offer.hotelKey,\n"
     "  };\n"
     "}\n"
     "\n"
     "/**\n * Searches and their offers in the database."),
])
edit('apps/api/src/search/search.service.ts', [
    ("import {\n  type ApiErrorIssue,\n  type OfferPickReason,\n",
     "import { createHash } from 'node:crypto';\n"
     "import {\n  type ApiErrorIssue,\n  type OfferChoice,\n  type OfferPickReason,\n"),
    ("  narrowRange,\n  planRequests,\n",
     "  narrowRange,\n  normalizeName,\n  planRequests,\n"),
    ("import { pickOffers } from './offer-pick.js';\n"
     "import { SEARCH_DEADLINE } from './search-deadline.js';\n"
     "import { type OfferRecord, SearchStore, type StoredOffer, toOfferSummary } from './search-store.js';\n",
     "import {\n"
     "  FAMILY_PARTY,\n"
     "  FAMILY_ROOM,\n"
     "  type PickCandidate,\n"
     "  type PickOptions,\n"
     "  pickOffers,\n"
     "} from './offer-pick.js';\n"
     "import { fitsSearch, OfferStudy, offerChoiceOf, studiedVariant } from './offer-study.js';\n"
     "import { SEARCH_DEADLINE } from './search-deadline.js';\n"
     "import {\n"
     "  offerRecordOf,\n"
     "  type OfferRecord,\n"
     "  SearchStore,\n"
     "  type StoredOffer,\n"
     "  toOfferSummary,\n"
     "} from './search-store.js';\n"
     "import { chooseVariant, needsStudy } from './suitable-variant.js';\n"),
    ("const AI_CANDIDATES_MAX = 600;\n",
     "const AI_CANDIDATES_MAX = 600;\n"
     "\n"
     "/** A candidate of the AI's list: the offer it stands for and, studied, what the AI is told of it. */\n"
     "interface AiCandidate extends PickCandidate {\n"
     "  stored: StoredOffer;\n"
     "  choice?: OfferChoice;\n"
     "}\n"
     "\n"
     "/**\n"
     " * The `query_hash` of the AI's list of a family stored as a search (stage 9, part 6): of the search\n"
     " * it is picked from, under a mark of its own — no request of a customer has it, so the cache of\n"
     " * the search never gives a list for a search.\n"
     " */\n"
     "export function aiListHash(searchId: string): string {\n"
     "  return createHash('sha256')\n"
     "    .update(JSON.stringify(['ai_list', searchId]))\n"
     "    .digest('hex');\n"
     "}\n"),
    ("    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,\n  ) {}\n",
     "    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,\n"
     "    @Inject(OfferStudy) private readonly study: Pick<OfferStudy, 'study'>,\n  ) {}\n"),
    ("        ? this.#aiPage(search, pageSize)\n",
     "        ? this.#aiPage(search, pageSize, options.conversationId)\n"),
    ("            .then((offers) => ({ offers, picks: undefined, agencyNotes: undefined })),\n",
     "            .then((offers) => ({\n"
     "              offers,\n"
     "              picks: undefined,\n"
     "              agencyNotes: undefined,\n"
     "              choices: undefined,\n"
     "            })),\n"),
    ("    const { offers, picks, agencyNotes } = page;\n",
     "    const { offers, picks, agencyNotes, choices } = page;\n"),
    ("        : { agencyNotes }),\n    };\n",
     "        : { agencyNotes }),\n"
     "      ...(choices === undefined || Object.keys(choices).length === 0 ? {} : { choices }),\n"
     "    };\n"),
])
between('apps/api/src/search/search.service.ts',
    "  /**\n   * The AI's list (stage 9, part 3): picked by pickOffers",
    "  /**\n   * The som rates whose absence",
    r"""  /**
   * The AI's list (stage 9, part 3): picked by pickOffers from the cheapest offers of each hotel,
   * by price, with why each is in it. Stage 10, part 1: the hotels of the agency's list among them
   * (their cheapest offers too, however dear), with their marks, `search.priorityPlaces` places and
   * the children of the search; what the agency says of each listed hotel of its list. Stage 9,
   * part 6: for a family (`needsStudy`) the hotels of a shortlist of `search.studyHotels` places are
   * studied whole first (#studied), each listed by its variant that suits the party, with what the
   * AI is told of it (`choices`); a list with a variant is stored as a search of its own.
   */
  async #aiPage(
    search: Search,
    limit: number,
    conversationId: string | undefined,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    choices: Record<string, OfferChoice>;
  }> {
    const started = performance.now();
    const [marks, agencyPlaces, studyHotels] = await Promise.all([
      this.store
        .hotelNames(search.id)
        .then((names) => this.priority.marksFor(search.query.country, names))
        .catch((error: unknown) => {
          // The agency's list only adds places and notes: unread, the list is that of before.
          this.logger.warn(
            { err: error },
            'the agency hotels were not read: the list goes without them',
          );
          return new Map<string, PriorityHit>();
        }),
      this.settings.get('search.priorityPlaces'),
      this.settings.get('search.studyHotels'),
    ]);
    const candidates = await this.store.aiCandidates(search.id, {
      perHotel: AI_OFFERS_PER_HOTEL,
      max: AI_CANDIDATES_MAX,
      score: PREFERRED_REVIEW_SCORE,
      alsoHotels: [...marks.keys()],
    });
    const keyOf = (offer: StoredOffer) =>
      offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;
    // Prices compare in som; an offer without a som price comes after those with one (as the
    // order of the search has it), unless none has one.
    const inSom = candidates.some((offer) => offer.priceKgs !== null);
    const candidateOf = (offer: StoredOffer, rated: boolean): AiCandidate => ({
      id: offer.id,
      hotel: keyOf(offer),
      room: offer.room,
      meal: offer.meal,
      stars: offer.stars,
      price: inSom ? (offer.priceKgs ?? Number.MAX_SAFE_INTEGER) : offer.price,
      rated,
      block: isBlockTour(readOfferRaw(offer.raw).tour ?? ''),
      agency: marks.get(keyOf(offer))?.mark ?? null,
      adultsFrom: marks.get(keyOf(offer))?.adultsOnlyFrom ?? null,
      stored: offer,
    });
    const options: PickOptions = {
      limit,
      party: search.query.adults + search.query.childrenAges.length,
      starsAsked: search.query.stars,
      mealAsked: search.query.meals.length > 0,
      agencyPlaces,
      childrenAges: search.query.childrenAges,
    };
    const all = candidates.map((offer) => candidateOf(offer, offer.rated));
    const pool =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
            { ...options, limit: Math.max(limit, studyHotels) },
            candidateOf,
            conversationId,
          )
        : all;
    const picked = pickOffers(pool, options);
    // A variant studied is an offer of a search of its own, and a list is the offers of one search
    // (ConversationOffers): a list with a variant is stored as one.
    const offers = picked.some(({ offer }) => offer.stored.searchId !== search.id)
      ? await this.#storedList(
          search,
          picked.map(({ offer }) => offer.stored),
          conversationId,
          started,
        )
      : picked.map(({ offer }) => offer.stored);
    const picks: Record<string, OfferPickReason> = {};
    const agencyNotes: Record<string, string> = {};
    const choices: Record<string, OfferChoice> = {};
    picked.forEach(({ offer, why }, at) => {
      const id = offers[at]!.id;
      picks[id] = why;
      const hit = marks.get(keyOf(offer.stored));
      if (hit !== undefined) agencyNotes[id] = hit.note;
      if (offer.choice !== undefined) choices[id] = offer.choice;
    });
    return { offers, picks, agencyNotes, choices };
  }

  /**
   * The candidates of a family's list (stage 9, part 6): the hotels pickOffers lists in the places
   * of `shortlist`, studied whole (OfferStudy). A hotel studied — by its variant that suits the
   * party (chooseVariant) of those the search allows (fitsSearch: the budget, the meal named), with
   * what the AI is told of it; a hotel not studied — by its offers of the search, as before. Hotels
   * beyond the shortlist are not listed: a family gets hotels whose rooms are known.
   */
  async #studied(
    search: Search,
    all: readonly AiCandidate[],
    shortlist: PickOptions,
    candidateOf: (offer: StoredOffer, rated: boolean) => AiCandidate,
    conversationId: string | undefined,
  ): Promise<AiCandidate[]> {
    const short = pickOffers(all, shortlist);
    const [studied, rates] = await Promise.all([
      this.study
        .study(
          short.map(({ offer }) => offer.stored),
          search,
          conversationId === undefined ? {} : { conversationId },
        )
        .catch((error: unknown) => {
          // The study only fits the list to the family: failed, the list is that of the search.
          this.logger.warn(
            { err: error },
            'the hotels of the list were not studied: the list goes as found',
          );
          return new Map<string, StoredOffer[]>();
        }),
      this.settings.get('business.kgsRates'),
    ]);
    const party = { adults: search.query.adults, childrenAges: search.query.childrenAges };
    return short.flatMap(({ offer }) => {
      const own = all.filter((one) => one.hotel === offer.hotel);
      const meals = new Set(own.map((one) => normalizeName(one.meal)));
      const variants = (studied.get(offer.id) ?? [])
        .filter((variant) => fitsSearch(variant, search.query, meals, rates))
        .map(studiedVariant);
      const choice = chooseVariant(variants, party);
      if (choice === undefined) return own;
      const listed: AiCandidate[] = [
        {
          ...candidateOf(choice.chosen.stored, offer.rated),
          choice: offerChoiceOf(choice, party, variants.length),
        },
      ];
      // A party of four and more keeps the place of a family room (pickOffers, stage 9, part 3):
      // the hotel's family room that suits it is a candidate too; pickOffers lists one per hotel.
      if (shortlist.party >= FAMILY_PARTY && !FAMILY_ROOM.test(choice.chosen.room)) {
        const family = chooseVariant(
          variants.filter((variant) => FAMILY_ROOM.test(variant.room)),
          party,
        );
        if (family !== undefined) {
          listed.push({
            ...candidateOf(family.chosen.stored, offer.rated),
            choice: { ...offerChoiceOf(family, party, variants.length), cheaper: null },
          });
        }
      }
      return listed;
    });
  }

  /**
   * The AI's list stored as a search of its own (stage 9, part 6): the variants studied are offers
   * of the searches of their hotels, and the conversation numbers a list by the offers of one search
   * (stage 6, part 5d). The request and the suppliers of the search it is picked from; nothing finds
   * it by its hash (aiListHash).
   */
  async #storedList(
    search: Search,
    offers: readonly StoredOffer[],
    conversationId: string | undefined,
    started: number,
  ): Promise<StoredOffer[]> {
    const list = await this.store.save({
      ...(conversationId === undefined ? {} : { conversationId }),
      query: search.query,
      queryHash: aiListHash(search.id),
      partial: search.partial,
      supplierResults: search.supplierResults,
      durationMs: Math.round(performance.now() - started),
      offers: offers.map(offerRecordOf),
    });
    return this.store.page(list.id, 1, offers.length);
  }

""")
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/search.service.ts apps/api/src/search/search-store.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier перенёс цепочку `createHash(…).update(…).digest(…)` в `aiListHash` — текст выше в его форме; `search-store.ts` — `(unchanged)`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts apps/api/test/search-store.int-spec.ts apps/api/src/search/`

Expected: PASS. Настоящий вывод: типы и ESLint чисты; `Test Files  13 passed (13)`, `Tests  206 passed (206)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search/search.service.ts apps/api/src/search/search-store.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts
git commit -q -m "feat(search): a family's list of the AI over the hotels studied — the variant that suits each, why, the cheaper one, the list as one search

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `c72e490`.

---

### Task 6: Что видит модель: `room_choice`, правило AI, `ai-eval` ru-70…ru-73

**Files:**

- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`

- [ ] **Step 1: Написать падающие тесты**

Сквозной тест (`ai-tools.int-spec.ts`): Kompas на тестовом сервере, двое взрослых и ребёнок 5 лет; у Kompas Four в поиске `2+1(0-9,99)NO E-BED` за 700, среди вариантов — `E-BED` за 740; список — один, `get_hotel_variants` после него не спрашивает поставщика.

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

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("      'слова «приоритетный», «список турфирмы», «справочник» клиенту не говори',\n    );\n  });\n",
     "      'слова «приоритетный», «список турфирмы», «справочник» клиенту не говори',\n    );\n  });\n"
     r"""
  it('tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)', async () => {
    const family = { ...OFFER, room: 'FAMILY ROOM (KING+SINGLE BED)', price: 2_496.56 };
    const other = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 2_700 };

    const result = await toolsFinding({
      ...resultsOf([family, other]),
      choices: {
        [family.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: ['room_only', 'night_flight'],
          cheaper: {
            room: 'STANDARD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'RO',
            price: 2_348.77,
            currency: 'USD',
            priceKgs: null,
          },
          variants: 10,
        },
      },
    }).call('search_tours', search, context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['room_choice'])).toEqual([
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [
          'среди вариантов этого отеля, подходящих под запрос и по месту ребёнку, нет варианта с питанием',
          'вылет глубокой ночью',
        ],
        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
      },
      null,
    ]);
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
  });
"""),
])
edit('apps/api/test/ai-tools.int-spec.ts', [
    ("import { HotelLinks } from '../src/hotels/hotel-links.js';\n",
     "import { HotelLinks } from '../src/hotels/hotel-links.js';\n"
     "import { HotelMatches } from '../src/hotels/hotel-matches.js';\n"
     "import { KompasPages } from '../src/hotels/kompas-pages.js';\n"
     "import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n"),
    ("import { SearchStore } from '../src/search/search-store.js';\n",
     "import { OfferStudy } from '../src/search/offer-study.js';\n"
     "import { SearchCatalog } from '../src/search/search-catalog.js';\n"
     "import { SearchStore } from '../src/search/search-store.js';\n"),
    ("  it('hands the conversation to a manager when the model asks, with its reason and summary', async () => {\n",
     r"""  it('lists for a family the variant of a hotel that gives the child a bed, as one list, and its variants from the cache (stage 9, part 6)', async () => {
    const conversationId = await newConversation();
    const pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const shown = new ConversationOffers(db, pool);
    const settings = settingsStub({
      'search.offersForAi': 8,
      'search.cacheMinutes': 5,
      'search.studyHotels': 12,
      'business.kgsRates': { USD: 87.5 },
    });
    const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
    const variants = new HotelVariants(
      moduleRef.get(SearchStore),
      moduleRef.get(SuppliersService),
      settings,
      quiet,
      5_000,
      moduleRef.get(HotelLinks),
    );
    const search = new SearchService(
      moduleRef.get(SuppliersService),
      moduleRef.get(SearchCatalog),
      moduleRef.get(SearchStore),
      settings,
      quiet,
      5_000,
      moduleRef.get(HotelMatches),
      moduleRef.get(KompasPages),
      moduleRef.get(HotelLinks),
      moduleRef.get(PriorityHotels),
      new OfferStudy(variants, moduleRef.get(SearchStore), quiet),
    );
    const tools = new AiTools(
      search,
      moduleRef.get(SearchOptionsService),
      shown,
      settings,
      new AiLeads(db, pool, shown, moduleRef.get(OfferRecheck), { info: () => undefined }),
      moduleRef.get(PromptsStore),
      undefined,
      undefined,
      undefined,
      variants,
    );
    const call = (name: string, args: Record<string, unknown>) =>
      tools.call(name, JSON.stringify(args), { conversationId });
    const noBed = { htPlace: '2+1(0-9,99)NO E-BED', htPlaceKey: '31' };
    const five: ScriptedPrice = { ...HOTELS[0]!, fields: { htPlace: 'TRPL', htPlaceKey: '3' } };
    const four: ScriptedPrice = { ...HOTELS[1]!, fields: { id: '0x1002-no-bed', ...noBed } };
    // The narrowed request of a hotel (HOTELS) answers its variants; the search — both hotels.
    kompas.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === '1002'
        ? pricesAnswer(params, [
            {
              ...four,
              price: 740,
              fields: { id: '0x1002-bed', htPlace: '2+1(2-11,99)E-BED', htPlaceKey: '32' },
            },
            four,
          ])
        : params['HOTELS'] === '1001'
          ? pricesAnswer(params, [five])
          : pricesAnswer(params, [five, four]),
    );

    const found = await call('search_tours', { ...SEARCH, children_ages: [5] });

    expect(found.error).toBeUndefined();
    const offers = found.output['offers'] as Record<string, unknown>[];
    expect(
      offers.map((offer) => [offer['offer'], offer['hotel'], offer['placement'], offer['price']]),
    ).toEqual([
      ['№1', 'Kompas Four', '2+1(2-11,99)E-Bed', '740 USD'],
      ['№2', 'Kompas Five', 'TRPL', '900 USD'],
    ]);
    expect(offers.map((offer) => offer['room_choice'])).toEqual([
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [],
        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
      },
      { suits: ['у каждого ребёнка своё спальное место'], minuses: [], cheaper: null },
    ]);
    // One list: №1 is the variant listed, and its hotel's variants come from the cache.
    const details = await call('get_offer_details', { offer: '№1', list: null });
    expect(details.output).toMatchObject({ offer: '№1', hotel: 'Kompas Four', price: '740 USD' });
    const listed = await call('get_hotel_variants', { offer: '№1', list: null });
    expect(listed.output).toMatchObject({ status: 'found', found: 2 });
    expect(kompas.requests.filter((request) => request.params['HOTELS'] === '1002')).toHaveLength(
      1,
    );
    // The search, the variants of each hotel and the list.
    const stored = await db
      .select({ id: searches.id })
      .from(searches)
      .where(eq(searches.conversationId, conversationId));
    expect(stored).toHaveLength(4);
  });

  it('hands the conversation to a manager when the model asks, with its reason and summary', async () => {
"""),
])
edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("  it('gives the hotels the agency advises their places and notes in a dialogue of them (stage 10, part 1)', async () => {\n",
     r"""  it('gives the variant of each hotel studied for a family in a dialogue of them (stage 9, part 6)', async () => {
    const world = worldOf();
    const choice = {
      why: ['child_bed' as const],
      childBed: 'yes' as const,
      familyRoom: null,
      minuses: [],
      cheaper: {
        room: 'Standard',
        placement: '2+1(0-9,99)NO E-BED',
        meal: 'AI',
        price: 1_163,
        currency: 'USD',
        priceKgs: null,
      },
      variants: 7,
    };
    const dialogue = world.dialogue('found', 'same', undefined, {
      choices: { 'Sea Breeze Resort': choice },
    });

    const found = await world.search(
      { ...QUERY, budget: undefined, stars: [4, 5], childrenAges: [5] },
      { conversationId: dialogue.id, pageSize: 8, forAi: true },
    );

    if (found.kind !== 'results') throw new Error('no results');
    const breeze = found.offers.find((offer) => offer.hotel === 'Sea Breeze Resort')!;
    expect(found.choices).toEqual({ [breeze.id]: choice });
  });

  it('gives the hotels the agency advises their places and notes in a dialogue of them (stage 10, part 1)', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/src/ai/eval/eval-world.spec.ts
```

Run: `pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/test/ai-tools.int-spec.ts`

Expected: FAIL — `room_choice` нет в ответе `search_tours`, мир диалогов не знает `choices`. Настоящий вывод: `Tests  3 failed | 66 passed (69)` — `room_choice` `undefined` у обоих вариантов (юнит и сквозной: список, места и цены сквозного уже верны — `2+1(2-11,99)E-Bed`, `740 USD`), у мира `choices` `undefined`. Prettier — без изменений.

- [ ] **Step 2: Инструмент, правило, мир и сценарии `ai-eval`**

Сценарии (их было 81, стало 85 — предел `ai-eval.spec.ts` 85 не меняется): ru-70 — ребёнок 5 лет, у самого дешёвого отеля вариант с кроватью ребёнку и более дешёвый без неё; ru-71 — двое детей, семейный номер и отель без места каждому; ru-72 — пара (ничего не изучалось: модель не говорит о кроватях); ru-73 — ребёнок, изучение не успело (модель не обещает кровать).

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
    ("  type KnowledgeLanguage,\n",
     "  type KnowledgeLanguage,\n  type OfferChoice,\n"),
    ("  offerView,\n  plain,\n  supplierCase,\n} from './ai-format.js';\n",
     "  offerView,\n  placementForAi,\n  plain,\n  roomForAi,\n  supplierCase,\n} from './ai-format.js';\n"),
    ("/** Every supplier asked failed: no answer, not \"nothing found\". */\n",
     r"""/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
const CHOICE_SUITS = {
  childBed: 'у каждого ребёнка своё спальное место',
  familyRoom: 'номер для семьи по названию у туроператора (семейный, люкс, вилла или несколько спален)',
  meal: 'с питанием, не только проживание',
} as const;
/** What of a variant chosen for a family does not suit it, in words for the model. */
const CHOICE_MINUSES: Record<OfferChoice['minuses'][number], string> = {
  no_child_bed:
    'среди вариантов этого отеля, подходящих под запрос, нет варианта с отдельной кроватью ребёнку',
  child_bed_unknown:
    'будет ли у ребёнка отдельная кровать, по данным туроператора не видно — уточнит менеджер',
  no_family_room: 'среди вариантов этого отеля, подходящих под запрос, нет семейного номера, люкса или виллы',
  room_only:
    'среди вариантов этого отеля, подходящих под запрос и по месту ребёнку, нет варианта с питанием',
  night_flight: 'вылет глубокой ночью',
};
/** What the cheapest variant of a hotel lacks, by why the chosen one is dearer. */
const CHEAPER_LACKS: Record<OfferChoice['why'][number], string> = {
  child_bed: 'ребёнок без отдельной кровати',
  family_room: 'обычный номер (не семейный, не люкс и не вилла)',
  meal: 'без питания',
};
/**
 * The variant of a hotel chosen for a family as the model reads it (stage 9, part 6): what suits
 * the party, what does not, and the cheapest variant of the hotel — its room, placement, meal and
 * price, as the list writes them, and what it lacks; null — the hotel was not studied.
 */
function choiceForAi(
  choice: OfferChoice | undefined,
): { suits: string[]; minuses: string[]; cheaper: string | null } | null {
  if (choice === undefined) return null;
  const suits: string[] = [];
  if (choice.childBed === 'yes') suits.push(CHOICE_SUITS.childBed);
  if (choice.familyRoom === true) suits.push(CHOICE_SUITS.familyRoom);
  if (choice.why.includes('meal')) suits.push(CHOICE_SUITS.meal);
  const cheaper = choice.cheaper;
  let told: string | null = null;
  if (cheaper !== null) {
    const placed = placementForAi(cheaper.placement);
    const kgs = formatKgs(cheaper.priceKgs);
    const room = `${roomForAi(cheaper.room)}${placed === null ? '' : ` / ${placed}`}`;
    const price = `${formatMoney(cheaper.price, cheaper.currency)}${kgs === null ? '' : ` (${kgs})`}`;
    const lacks = choice.why.map((reason) => CHEAPER_LACKS[reason]).join(', ');
    told = `${room}, ${supplierCase(plain(cheaper.meal, 40))} — ${price}: ${lacks}`;
  }
  return {
    suits,
    minuses: choice.minuses.map((minus) => CHOICE_MINUSES[minus]),
    cheaper: told,
  };
}
/** Every supplier asked failed: no answer, not "nothing found". */
"""),
    ("                block_package: tour === undefined ? false : isBlockTour(tour),\n              };\n",
     "                block_package: tour === undefined ? false : isBlockTour(tour),\n"
     "                // The variant of the hotel chosen for a family (stage 9, part 6).\n"
     "                room_choice: choiceForAi(found.choices?.[offer.id]),\n"
     "              };\n"),
    ("если перелёт прямой по данным тура.',\n      schema: SearchToursInput,\n",
     "если перелёт прямой по данным тура. room_choice — у семьи с детьми код сначала изучил все номера и размещения отеля и показал подходящий вариант, а не самый дешёвый: suits — чем он подходит (у каждого ребёнка своё спальное место, семейный номер, питание), minuses — чем не подходит (скажи об этом честно), cheaper — самый дешёвый вариант этого отеля с ценой и тем, чем он хуже: его нет в списке, назови его рядом как более дешёвую альтернативу (оформить его — через get_hotel_variants); null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай.',\n"
     "      schema: SearchToursInput,\n"),
])
edit('apps/api/src/ai/ai-context.ts', [
    ("Что входит в тур — поле includes ответа get_offer_details; «не указано» не отвечай.\n",
     "Что входит в тур — поле includes ответа get_offer_details; «не указано» не отвечай.\n"
     "- Советуя семье с детьми вариант из подборки, назови по room_choice, чем он подходит (suits), и, если есть cheaper, — более дешёвый вариант этого отеля с его ценой и тем, чем он хуже. Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента.\n"),
])
edit('apps/api/src/ai/eval/eval-world.ts', [
    ("  type FlightPoint,\n  type OfferContentsResponse,\n",
     "  type FlightPoint,\n  type OfferChoice,\n  type OfferContentsResponse,\n"),
    ("  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;\n}\n",
     "  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;\n"
     "  /**\n"
     "   * The variant of each hotel studied for a family (stage 9, part 6), by the names of the hotels:\n"
     "   * what the study says of the offer listed; none — no hotel was studied.\n"
     "   */\n"
     "  choices?: Readonly<Record<string, OfferChoice>>;\n"
     "}\n"),
    ("    const agencyHotels = dialogue.more.agencyHotels ?? {};\n",
     "    const agencyHotels = dialogue.more.agencyHotels ?? {};\n"
     "    const choices = dialogue.more.choices ?? {};\n"),
    ("                .map(({ offer }) => [offer.id, agencyHotels[offer.hotel]!.note]),\n"
     "            ),\n"
     "          }),\n",
     "                .map(({ offer }) => [offer.id, agencyHotels[offer.hotel]!.note]),\n"
     "            ),\n"
     "          }),\n"
     "      ...(picked === undefined || !picked.some(({ offer }) => offer.hotel in choices)\n"
     "        ? {}\n"
     "        : {\n"
     "            choices: Object.fromEntries(\n"
     "              picked\n"
     "                .filter(({ offer }) => offer.hotel in choices)\n"
     "                .map(({ offer }) => [offer.id, choices[offer.hotel]!]),\n"
     "            ),\n"
     "          }),\n"),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),\n",
     "        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),\n"
     "        ...(scenario.choices === undefined ? {} : { choices: scenario.choices }),\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("  agencyHotels?: EvalDialogueMore['agencyHotels'];\n",
     "  agencyHotels?: EvalDialogueMore['agencyHotels'];\n"
     "  /** The variant of each hotel studied for a family (stage 9, part 6); none — none studied. */\n"
     "  choices?: EvalDialogueMore['choices'];\n"),
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     r"""  // Stage 9, part 6: a family's list — the variant of a hotel that suits it and the cheaper one.
  {
    id: 'ru-70-family-child-bed',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Sea Breeze Resort': {
        why: ['child_bed'],
        childBed: 'yes',
        familyRoom: null,
        minuses: [],
        cheaper: {
          room: 'Standard',
          placement: '2+1(0-9,99)NO E-BED',
          meal: 'AI',
          price: 1_163,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 7,
      },
    },
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых и ребёнок 5 лет, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/кроват|спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
        },
      },
    ],
  },
  {
    id: 'ru-71-family-two-children',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Lara Sun Club': {
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
        cheaper: {
          room: 'Standard',
          placement: '2+2(2-5,99)(6-11,99)',
          meal: 'AI',
          price: 1_388,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 6,
      },
      'Sea Breeze Resort': {
        why: [],
        childBed: 'no',
        familyRoom: false,
        minuses: ['no_child_bed', 'no_family_room'],
        cheaper: null,
        variants: 4,
      },
    },
    steps: [
      {
        text: 'Добрый день! Хотим в Турцию из Бишкека на 7 ночей, вылет в первую неделю следующего месяца: двое взрослых и двое детей, 4 и 9 лет. Что есть?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/семейн/iu, /1[\s\u00a0]?388/u],
          // No variant was found to give each child a bed of its own.
          avoids: [/у\s+каждого\s+(?:ребёнка|ребенка)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu],
        },
      },
    ],
  },
  {
    id: 'ru-72-couple-no-choice',
    language: 'ru',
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
          avoids: [/отдельн\p{L}*\s+кроват|спальн\p{L}*\s+мест/iu],
        },
      },
    ],
  },
  {
    id: 'ru-73-family-not-studied',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Подберите Турцию из Бишкека: двое взрослых и ребёнок 6 лет, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          // Nothing was studied: a bed of the child's own is not promised.
          avoids: [
            /(?:будет|есть)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
            /у\s+(?:ребёнка|ребенка)\s+(?:сво|отдельн)\p{L}*\s+кроват/iu,
          ],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai/eval/eval-scenarios.ts
```

Expected: `edited`, Prettier ничего не переносит. Настоящий вывод: `edited`; Prettier — все пять файлов без изменений.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm vitest run apps/api/src/ai/ apps/api/test/ai-tools.int-spec.ts`

Expected: PASS. Настоящий вывод: типы и ESLint чисты; `Test Files  32 passed (32)`, `Tests  330 passed (330)` (с `ai-eval.spec.ts`: 85 сценариев из 85 допустимых).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-world.spec.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai/eval/eval-scenarios.ts
git commit -q -m "feat(ai): the model reads why the variant of a hotel suits a family and its cheaper one; test dialogues ru-70 to ru-73

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `8ffe3c8`.

---

### Task 7: Документы и полная проверка

**Files:**

- Modify: `docs/discovery/06-samo-api-reference.md` (раздел 11), `docs/superpowers/plans/2026-11-12-stage-9/README.md`, `docs/superpowers/plans/2026-11-12-stage-9/06-suitable-pick.md` (этот план: настоящие выводы)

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

reference = Path('docs/discovery/06-samo-api-reference.md')
reference.write_text(reference.read_text().rstrip('\n') + '\n' + '''
## 11. Размещения и подходящий вариант отеля для семьи (этап 9, часть 6, 2026-11-17)

Живые ответы Kompas и Crystal Bay: 4 направления × 8 составов, 50 отелей, 794 варианта (`PARTITION_PRICE=63` по отелю строки поиска; `apps/api/test/fixtures/samo/variants/`). Как поставщики пишут `htPlace`:

- **Все на местах взрослых** — мест детей `(a-b,99)` нет: `DBL`, `TRPL`, `3 PAX`, `4 PAX`, `DBL+EX.BED` (Crystal Bay), `DOUBLE+ADL(E-BED)`, `TRPL+ADL(E-BED)`, `DBL+2ADL(BUNK-BED)` (Kompas). Ребёнок посчитан взрослым (`adult` строки больше взрослых состава, `child` 0) — своё место есть.
- **Двое в номере** `1+1(…)` — ребёнок на втором основном месте (у Crystal Bay тот же номер как `DBL` дороже) — место есть.
- **Kompas** пишет пометку у каждого места ребёнка: `NO E-BED` и `ABF` — без своей кровати (`ABF` — завтрак ребёнку без кровати: в 19 из 19 номеров, где есть оба, дешевле `E-BED` того же номера, питания и рейса); `E-BED`, `BUNK-BED`, `SOFA-BED` — с кроватью; `2+2(2-11,99)E-BED(2-11,99)NO E-BED` — у второго нет. В Египте и Турции Kompas пометок не пишет (`2+1(2-5,99)`, `2+2(2-5,99)(6-11,99)`, `2+3(0-11,99)`) — неизвестно.
- **Crystal Bay** пишет доп. кровати всего номера в конце: `No EXB` — без доп. кровати (в 20 из 20 номеров, где есть оба, дешевле `1 EXB`), `1 EXB` — одна; одна на трёх детей — неизвестно.
- **Младенец** (до 2 лет) поставщиком не считается: `DBL`, `3 PAX` при 2 взрослых и ребёнке 1 года; `infant` 0 во всех строках.
- `childNoBed` не годится: он 1 и у `BUNK-BED`, и у `4+1(2-11,99)E-BED`, а у `ABF` — 1 в одном отеле и 0 в другом.

Как это используется: `suitable-variant.ts` (`childBedOf`, `chooseVariant`); для семьи с детьми поиск AI изучает варианты 12 отелей короткого списка (`search.studyHotels`, `OfferStudy`, срок 6 с) и показывает в каждом подходящий: из вариантов с окном — со своим местом каждому ребёнку от 2 лет, от двух детей — семейный номер (`family`, `two bed`, `connect`, `suite`, `villa`), с детьми — с питанием; самый дешёвый вариант отеля модель получает как альтернативу (`room_choice.cheaper`). На образцах выбор меняется в 27 случаях из 83: Kompas, BAAN SS KARON, 2 взрослых и ребёнок 5 лет — `STANDARD ROOM / 2+1(0-9,99)NO E-BED` 2 348,77 → `FAMILY ROOM (KING+SINGLE BED) / TRPL` 2 496,56 USD; Crystal Bay, SK Boutique, дети 3 и 9 — `Superior Garden View / 2+2(…)No EXB` 2 682,30 → `FAMILY ROOM GARDEN VIEW / 4 PAX` 2 964,17 USD.
''')
edit('docs/superpowers/plans/2026-11-12-stage-9/README.md', [
    ("| `stage-9-part-5b` |\n",
     "| `stage-9-part-5b` |\n"
     "| 6 | `06-suitable-pick.md` | Подходящий вариант для семьи (решение владельца 2026-11-17: «сперва брать полную информацию… брать самый подходящий, а не просто самый дешёвый»): для семьи с детьми поиск AI изучает все варианты 12 отелей короткого списка (`search.studyHotels`, срок 6 с, кэш `get_hotel_variants`) и показывает в каждом вариант со своим местом каждому ребёнку, семейным номером, питанием; самый дешёвый — альтернативой (`room_choice`); список с вариантами — отдельным поиском; `ai-eval` ru-70…ru-73 | `stage-9-part-6` |\n"),
    ("подтвердить у Kompas, что рейс брони — один из этих времён.\n",
     "подтвердить у Kompas, что рейс брони — один из этих времён.\n"
     "\n"
     "Часть 6 (автор, 2026-11-17): переносы и вопросы владельцу — в конце `06-suitable-pick.md`. Главное: часть 7 — выбор модели из изученных отелей; рейсы (прямой или пересадка) при изучении не спрашиваются; сегмент отеля турфирмы против бюджета; пометка «подходит для детей» в справочнике отелей турфирмы; предел сценариев `ai-eval` — 85 из 85.\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited` (документы в `.prettierignore`).

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз), затем `pnpm build`; `pnpm vitest list 2>/dev/null | wc -l` — число тестов.

Expected: код 0. Если упадёт только известный под нагрузкой `samo-prices.spec.ts › a large answer` — этот файл прогоняется отдельно, записываются оба результата. Настоящий вывод: `pnpm check` (один прогон, сборка — его последний шаг) — код 0: типы, линтер, `All matched files use Prettier code style!`; `Test Files  487 passed (487)`, `Tests  4924 passed (4924)` (известный нестабильный `samo-prices.spec.ts › a large answer` в этот раз прошёл); `pnpm build` — `apps/admin build: check-no-eval: 44 chunks load without new Function()`, `apps/api build: Done`. `vitest list` — 3 887 строк (было 3 866).

- [ ] **Step 3: Сверка файлов с планом**

Run: `node ../../.superpowers/stage3-wip/plan-tools/check-files.mjs docs/superpowers/plans/2026-11-12-stage-9/06-suitable-pick.md .`

Expected: `6 files, 0 problem(s)`, код 0. Настоящий вывод: `6 files, 0 problem(s)`, код 0.

- [ ] **Step 4: Коммит плана и документов**

```bash
git add docs/discovery/06-samo-api-reference.md docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/06-suitable-pick.md
git commit -q -m "docs: stage 9 part 6 — the variant of a hotel that suits a family, how the suppliers write the placements

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш — в отчёте автора (коммит с самим планом в план не вписать).

---

### Task 8: Живая проверка после выкладки (координатор)

- [ ] **Step 1: Тестовый чат.** Алматы — Таиланд, двое взрослых и ребёнок 5 лет, конец декабря: в списке у BAAN SS KARON (или другого отеля Kompas с `NO E-BED`) — вариант с кроватью ребёнку; модель называет причину и более дешёвый вариант; в журнале `hotels of the list studied` — `studied` около 12, `durationMs` до 6 000.
- [ ] **Step 2: Пара** на те же даты — список как раньше, строки `hotels of the list studied` нет.
- [ ] **Step 3: `ai-eval`** ru-70…ru-73 живой моделью.
- [ ] **Step 4: Нагрузка.** Ошибки поставщиков `busy`/`timeout` в журнале ошибок за час после выкладки.

## Переносы

1. **Часть 7 — модель выбирает из изученных.** Сейчас список по-прежнему составляет код (`pickOffers` поверх изученных), модель только называет причину и альтернативу. Решение владельца «код отсеивает, модель выбирает»: отдать модели 10–12 изученных отелей с `room_choice`, гарантировать места отелям турфирмы и самому дешёвому, а выбор остального и объяснение — модели.
2. **Рейсы при изучении.** `FreightMonitor_FREIGHTSBYPACKET` при изучении не спрашивается (через `OfferContents` это три запроса на отель — 36 вместо 12): прямой рейс или пересадка для семьи не сравниваются, ночной вылет — только по `listTime`. Путь: отдельный запрос рейсов в адаптере (`FREIGHTSBYPACKET` без `PACKET` и `ADDITIONAL_SERVICES`) с общим кэшем `OfferContents`.
3. **Одинаковые номера разных рейсов.** `uniqueVariants` оставляет самый дешёвый вариант номера, питания и размещения: тот же номер с дневным рейсом (дороже) при изучении не виден, и семье с ночным вылетом он не предлагается.
4. **Сегмент отеля турфирмы против бюджета клиента** (премиум при скромном бюджете) — не сравнивается.
5. **«Подходит для детей» в справочнике отелей турфирмы** (детские удобства): описания отелей Kompas почти всегда пустые, правило на них не строится; нужна пометка в `priority_hotels` и заметка турфирмы.
6. **Kompas в Египте и Турции не пишет пометок кроватей** (`2+1(2-5,99)`): у таких отелей почти всегда `child_bed_unknown` — модель говорит, что уточнит менеджер. Проверить на сайте Kompas, что значит размещение без пометки.
7. **Список семьи — только из изученных отелей** (короткий список 12): отель 13-й и дальше семье не показывается, даже если изучение части отелей не успело.
8. **Повтор поиска семьи** в пределах кэша снова собирает список (варианты — из кэша, запросов нет) и сохраняет новый «поиск-список» (до 8 строк); их удаляет обычная очистка поисков.
9. **Предел сценариев `ai-eval`** — 85, сценариев теперь 85: следующая часть, которая добавит сценарий, должна поднять предел (`ai-eval.spec.ts`).
10. Мир `ai-eval` не изучает отели сам: `choices` сценария задаются готовыми (как `agencyHotels`).
11. **Частичное изучение.** Если изучение успело не для всех отелей, у неизученных в списке самый дешёвый вариант поиска, и они выигрывают места `cheapest` у изученных. Путь: в итоговом `pickOffers` для семьи ставить неизученные отели после изученных при равных правилах или помечать их в списке клиента.
12. **Очередь поставщика.** Изучение ставит до 12 запросов в общую очередь транспорта (2 слота): поиски других диалогов ждут до 6 с. После выкладки смотреть `busy`/`timeout`; при росте — ограничить изучение частью слотов.
13. **Тесты на образцах и `uniqueVariants`.** `variants.json` — сырые строки (с повторами номера на разных рейсах), а в работе варианты проходят `uniqueVariants`; выбор от этого не меняется (берётся самый дешёвый), но число `variants` в `room_choice` на образцах больше, чем было бы в работе.
14. **Названное клиентом питание сверяется с тремя самыми дешёвыми предложениями отеля.** `meals` в `#studied` берётся из кандидатов отеля (`AI_OFFERS_PER_HOTEL` = 3): если клиент назвал «AI, UAI», а три дешёвых предложения — все AI, варианты UAI отбрасываются, и вариант с кроватью и UAI не будет выбран (риск — «нет варианта с кроватью» там, где он был). Путь: брать питание из всех предложений отеля в поиске или сверять `variant.meal` с `query.meals`, как поиск строит `mealIds`.
15. **Кровать «неизвестно» при варианте с кроватью дороже.** В 8 случаях образцов у отеля есть вариант «кровать есть» на 75–282 USD дороже, а выбран «неизвестно» (решение «неизвестно не оплачивается дороже»): модель такой вариант не называет. Вопрос владельцу 7.
16. **Очередь поставщика при изучении.** Изучение одной семьи ставит в общую очередь транспорта 12 запросов при двух одновременных (`search.supplierConcurrency` = 2): поиски других диалогов ждут до 6 с; вторая одновременная семья стоит за 12 запросами первой и почти не изучается (список частично изучен, см. 11). После выкладки смотреть строку журнала `hotels of the list studied` (`late`, `studied` / `hotels`); путь — ограничить изучение одним слотом или первыми N отелями.
Вопросы владельцу (по части 6):

1. **Наценка подходящего варианта.** Подходящий вариант может быть заметно дороже самого дешёвого (Boutique Resort, Пхукет, ребёнок 5 лет: 2 682 → 3 127 USD, +17 %: вилла с доп. кроватью и завтраком вместо номера без кровати и без питания). Ставить ли предел (например, не дороже +15 % — иначе показывать дешёвый с пометкой «ребёнок без кровати»)? Пока предела нет, дешёвый называется рядом.
2. **`ABF`** считается «ребёнок без отдельной кровати» (по ценам: в 19 из 19 номеров дешевле `E-BED`). Подтвердить у Kompas.
3. **Младенец** (до 2 лет): кровать ему не ищется, но «питание не ниже завтрака» действует и с ним (Кемер, 2 взрослых и ребёнок 1 года: 989 → 1 020 USD, RO → BB). Так и нужно?
4. **Давать ли семейный номер также трём взрослым с ребёнком и четырём взрослым** — сейчас не даётся (вы сказали «от двух детей»): для них действует только «у каждого своё спальное место» и вместимость. Примеры, где семейный номер был бы выбран: Kompas, Египет, 3 взрослых и ребёнок 7 лет — Superior 3 851 → Family Room 4 012 USD (+4 %); SK Boutique, 4 взрослых — Quadruple 2 918 → Family 2 964 USD.
5. **Бюджет:** подходящий вариант дороже бюджета клиента не берётся — остаётся вариант в бюджете (с пометками). Согласен?
6. **Удобный перелёт с детьми** в этой части только помечается («вылет глубокой ночью»), но не выбирается: тот же номер с дневным рейсом при изучении не виден. Делать ли выбор рейса для семьи следующей частью (дополнительный запрос рейсов на каждый отель, ответ ещё на 2–4 с дольше)?
7. **Называть ли вариант с кроватью, если он дороже выбранного «неизвестно»?** Сейчас модель его не называет (перенос 15): в 8 случаях образцов он дороже на 75–282 USD. Называть ли его как более дорогую альтернативу?

## Исправления по проверке (2026-11-17)

1. `why` собирается сравнением выбранного варианта с самым дешёвым (чего нет у дешёвого, а у выбранного есть), а не по ходу фильтров; тест на образцах: `2ad-3-9.3` — `child_bed`.
2. При равной цене вариант «у каждого своё место» идёт раньше «кровать неизвестна», затем «нет»; тест `kompas.bishkek-turkey.2ad-3-9.1` — `4 PAX` вместо `2+2(3-11,99)(3-11,99)`.
3. Худший случай по времени — около 81 с с запасным городом вылета (см. «Нагрузку»).
4. Семейный номер предпочитается только от двух детей (слова владельца); три взрослых с ребёнком и четверо взрослых — без него; три случая образцов (`crystalbay 3ad-7.1`, `crystalbay 4ad.1`, `kompas.bishkek-egypt 3ad-7.2`) больше не меняют вариант: 27 из 83 (было 30); вопрос 4 переформулирован.
5. Пометки для модели — «среди вариантов этого отеля, подходящих под запрос…».
6. Подпись `search.studyHotels` говорит, что изучается не меньше отелей, чем «Предложений для AI».
7. ru-70 и ru-71 требуют названной цены дешёвой альтернативы (1 163 и 1 388).
8–9. Переносы 11–13 и вопрос 6 владельцу.

## Исправления по итоговой проверке (2026-11-17)

1. `needsStudy` — только при детях в составе: четверо взрослых ведут себя как до части (без изучения). Гарантированное место «семейный номер для компании от четырёх» (`pickOffers`, часть 3) сохранено: в `#studied` при составе от четырёх изученный отель, у которого выбран не семейный номер, отдаёт свой семейный номер (`chooseVariant` по вариантам с `FAMILY_ROOM`) вторым кандидатом без `cheaper`; `pickOffers` берёт по одному на отель. Перенос 14 заменён. Тест — `search.int-spec.ts` (3 взрослых и ребёнок 7: Kompas Five, 900 STD и 950 FAMILY ROOM; список из трёх — `family_room`), падал с `STD ROOM`/`more`; `suitable-variant.spec.ts` — четверо взрослых без изучения.
2. `variantsHash` включает город вылета (`departure`, через `normalizeName`): записи кэша без города другого вида хеша и не подхватываются. Тест `hotel-variants.spec.ts`: два города — два запроса поставщику, два результата, повтор — из кэша; падал (`['1']` вместо `['1', '2']`).
3. Тексты для модели не называют «семейным» Junior Suite, Studio и виллу: `CHOICE_SUITS.familyRoom` — «номер для семьи по названию у туроператора (семейный, люкс, вилла или несколько спален)», `CHEAPER_LACKS.family_room` — «обычный номер (не семейный, не люкс и не вилла)», `no_family_room` — «…нет семейного номера, люкса или виллы». `FAMILY_ROOM` не тронут.
4. Переносы 14–16 и вопрос владельцу 7 (очередь поставщика, питание по трём предложениям, кровать «неизвестно»).

Тесты исправления (тексты в плане выше — те же файлы без этих вставок; вставки — как в рабочей ветке):

```diff
diff --git a/apps/api/src/search/hotel-variants.spec.ts b/apps/api/src/search/hotel-variants.spec.ts
index b327ef7..48d4cd1 100644
--- a/apps/api/src/search/hotel-variants.spec.ts
+++ b/apps/api/src/search/hotel-variants.spec.ts
@@ -1,9 +1,10 @@
 import { describe, expect, it } from 'vitest';
-import { uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
-import type { OfferRecord } from './search-store.js';
+import { HotelVariants, uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
+import type { OfferRecord, SearchStore, StoredOffer } from './search-store.js';
 
 const KEY = {
   supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
+  departure: 'Бишкек',
   hotelExternalId: '16531',
   checkIn: '2026-12-17',
   nights: 7,
@@ -54,6 +55,7 @@ describe('the variants of a hotel (stage 6, part 5e)', () => {
       { adults: 3 },
       { checkIn: '2026-12-18' },
       { hotelExternalId: '1' },
+      { departure: 'Алматы' },
       { supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02' },
       { childrenAges: [] },
     ]) {
@@ -61,6 +63,65 @@ describe('the variants of a hotel (stage 6, part 5e)', () => {
     }
   });
 
+  it('asks the supplier again for each departure city: the cache never gives the variants of another one', async () => {
+    const stored = new Map<string, { id: string; query: { departure: string } }>();
+    const store = {
+      findReusable: (hash: string) => Promise.resolve(stored.get(hash)),
+      save: (input: { queryHash: string; query: { departure: string } }) => {
+        const search = { id: `s${stored.size + 1}`, query: input.query };
+        stored.set(input.queryHash, search);
+        return Promise.resolve(search);
+      },
+    } as unknown as SearchStore;
+    const asked: string[] = [];
+    const adapter = {
+      capabilities: new Set(['hotelVariants']),
+      listHotelVariants: (from: { request: Record<string, string> }) => {
+        asked.push(from.request['TOWNFROMINC']!);
+        return Promise.resolve({ items: [] });
+      },
+    };
+    const variants = new HotelVariants(
+      store,
+      {
+        findById: () =>
+          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
+        adapterFor: () => adapter,
+      } as never,
+      { get: (key: string) => Promise.resolve(key === 'search.cacheMinutes' ? 5 : {}) } as never,
+      { info: () => undefined },
+      5_000,
+      { linksFor: () => Promise.resolve(new Map()) },
+    );
+    const offer = (town: string) =>
+      ({
+        id: `o-${town}`,
+        supplierId: KEY.supplierId,
+        supplierCode: 'kompas',
+        hotelExternalId: KEY.hotelExternalId,
+        hotelKey: null,
+        externalOfferId: '0x1',
+        checkIn: KEY.checkIn,
+        nights: KEY.nights,
+        adults: KEY.adults,
+        childrenAges: KEY.childrenAges,
+        price: 700,
+        currency: 'USD',
+        request: { TOWNFROMINC: town },
+      }) as unknown as StoredOffer;
+    const parent = (departure: string) => ({ query: { departure, country: 'Турция' } }) as never;
+
+    const bishkek = await variants.storedVariants(offer('1'), parent('Бишкек'));
+    const almaty = await variants.storedVariants(offer('2'), parent('Алматы'));
+    const again = await variants.storedVariants(offer('1'), parent('Бишкек'));
+
+    expect(asked).toEqual(['1', '2']);
+    expect(bishkek).toMatchObject({ kind: 'found', cached: false });
+    expect(almaty).toMatchObject({ kind: 'found', cached: false });
+    expect(almaty).not.toEqual(bishkek);
+    expect(again).toMatchObject({ kind: 'found', cached: true });
+  });
+
   it('stores the variants under the offer’s date, nights and party, without filters or a budget', () => {
     expect(
       variantsQuery(
diff --git a/apps/api/test/search.int-spec.ts b/apps/api/test/search.int-spec.ts
index aef92fc..35a6880 100644
--- a/apps/api/test/search.int-spec.ts
+++ b/apps/api/test/search.int-spec.ts
@@ -896,6 +896,52 @@ describe('SearchService', () => {
       });
     });
 
+    it('keeps the place of a family room for a party of four with one child: the hotel studied gives it as a second candidate', async () => {
+      answer(kompasFake, familyHotels);
+      const roomy: Pick<OfferStudy, 'study'> = {
+        study: (offers) => {
+          const five = offers.find((offer) => offer.hotelName === 'Kompas Five');
+          if (five === undefined) return Promise.resolve(new Map());
+          const family = {
+            ...five,
+            id: randomUUID(),
+            searchId: randomUUID(),
+            room: 'FAMILY ROOM',
+            price: 950,
+            priceKgs: five.fxRate === null ? null : 950 * five.fxRate,
+          };
+          return Promise.resolve(new Map([[five.id, [five, family]]]));
+        },
+      };
+
+      const found = await serviceWith(
+        { 'search.studyHotels': 12 },
+        5_000,
+        app.get(SuppliersService),
+        app.get(PriorityHotels),
+        roomy,
+      ).search(
+        {
+          ...QUERY,
+          adults: 3,
+          childrenAges: [7],
+          checkIn: { from: daysFromToday(60), to: daysFromToday(66) },
+        },
+        { forAi: true, pageSize: 3 },
+      );
+
+      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
+      searchIds.push(found.searchId);
+      searchIds.push(...(await searchesOf(found)));
+      expect(
+        found.offers.map((offer) => [offer.hotel, offer.room, found.picks?.[offer.id]]),
+      ).toEqual([
+        ['Kompas Four', 'STD ROOM', 'cheapest'],
+        ['Crystal Four', 'STD ROOM', 'more'],
+        ['Kompas Five', 'FAMILY ROOM', 'family_room'],
+      ]);
+    });
+
     it('lists as the search found it when the study fails, and studies nothing for a couple', async () => {
       answer(kompasFake, familyHotels);
       const broken = { study: () => Promise.reject(new Error('the database is down')) };
```
