# Этап 10, часть 2. Цены отелей турфирмы отдельным запросом — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `375cd22`. Рабочая ветка `stage-10-part-2` (рабочее дерево `.worktrees/s10p2`). Миграций нет.

**Goal:** живой случай владельца 2026-11-18 (тестовый чат: Турция из Бишкека на Новый год, 24–31.12.2026, 6–8 ночей, 2 взрослых и ребёнок 6 лет): бот показал 5 отелей Стамбула, ни одного из справочника. Поиск читает первую страницу каждого окна дат — сотню самых дешёвых отелей (`PARTITION_PRICE=32`), а отели турфирмы (побережье Антальи, дорогие 5★) стоят на страницах 2–4. Теперь поиск AI после ответа окна спрашивает у поставщика цены отелей справочника этой страны отдельным запросом `HOTELS=<id>`; их предложения попадают в тот же поиск и получают места подборки. Решение владельца того же дня («если есть из справочника 5 отелей то давай все 5. от деш к дорогому»): отели турфирмы занимают все места списка, если их столько есть в пределах запроса клиента; не хватает — остальные места по прежним правилам; список с одними отелями турфирмы называет модели самую низкую цену обычной выдачи (`cheapest_other`), и модель одной фразой говорит, что есть варианты дешевле.

**Architecture:** `PriorityHotels.hotelIdsFor(страна, планы поставщиков, дети)` — внешние id отелей каталога поставщика (`supplier_hotels`, синхронизация этапа 2) страны плана (и курортов запроса, если названы), чьё название или латинское название совпало со строкой справочника тем же `PriorityMatcher`, кроме «в последнюю очередь» и «только для взрослых» старше младшего ребёнка; сначала «в первую очередь», затем по названию; не больше `AGENCY_HOTELS_PER_REQUEST` = 100. `SearchService.search` для поиска AI (не поиска одного отеля, не админки) читает их одновременно с окнами; когда окно ответило предложениями, `#askAgency` берёт один запрос из запаса `planRequests` (`spare`) и спрашивает этого поставщика на те же даты `hotelIds` + `cheapestOfHotel` (`PARTITION_PRICE=32` вместо 160). Предложения проходят те же `toOfferRecord`/`keepsOffer`/двойники/сохранение. `pickOffers`: сначала отели турфирмы — до `search.priorityPlaces` мест (по умолчанию 20 = все), затем самые дешёвые и остальное по правилам этапа 9. `cheaperBesides` — самая дешёвая цена рядом со списком из одних отелей турфирмы → `AiSearchResults.cheapestOther` → `search_tours.cheapest_other`.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, Vitest 5, zod 4. Новых зависимостей, переменных окружения и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона. Отступления при применении внесены в текст плана и перечислены в конце.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Где спрашивать | Только поиск AI списком (`forAi`, без `hotel`): `search_tours` и тестовый чат | Задание: админке не нужно; поиск одного отеля (`find_hotel_tours`) сам спрашивает по id |
| Когда отправляется | После ответа окна этого поставщика, если окно ответило предложениями (без ошибки, не суженное повтором) | Запрос справочника не стоит в очереди слотов поставщика впереди окна; у отказанного или пустого окна он тоже ничего не найдёт |
| Сколько | Один на окно на поставщика, у которого есть отели справочника в каталоге и `hotelSearch` | Задание: «не больше одного на окно» |
| Бюджет запросов | Только из запаса `planRequests` (`spare` = `search.maxRequestsPerSearch` − окна × поставщики); запаса нет — запрос справочника не отправляется, окно не трогается | Задание: «пропускается запрос справочника, а не окно». Общее число запросов поиска по-прежнему ≤ `search.maxRequestsPerSearch` |
| Повтор суженного окна | Берёт запас раньше, если отказ пришёл до ответа другого окна; окно с отказом запроса справочника не получает | Отказ «слишком широкий диапазон» (101/102/105) у окон AI (≤ 31 дня) не встречался; общий запас — один счётчик |
| Сколько id | `AGENCY_HOTELS_PER_REQUEST` = 100 | Страница Kompas — 100 отелей при `PARTITION_PRICE=32`: все ответят на первой странице. 100 id по 5–6 цифр с `%2C` — около 0,9 КБ в адресе, предел серверов — от 8 КБ. Живой случай: 42 id — одна страница 32 строк |
| Порядок id при обрезке | «в первую очередь», затем остальные; внутри — по названию отеля поставщика | Задание. Цена до запроса неизвестна |
| «в последнюю очередь» | Не спрашивается | Задание |
| «только для взрослых» | Не спрашивается, если младший ребёнок младше порога | Всё равно не попадёт в список (`pickOffers`), а место в 100 id занимает |
| Курорты клиента | Только отели каталога поставщика с `resort_external_id` из курортов плана (`plan.resortIds`) | Задание: по курорту отеля поставщика, не по полю `resort` справочника |
| Звёзды и питание | Те же `STARS`/`MEALS` в запросе; звёзды ещё раз проверяет `keepsOffer` | Те же функции, что у обычных предложений |
| Группировка | `PARTITION_PRICE=32` (`cheapestOfHotel`) — одна, самая дешёвая цена отеля за окно | 160 (по датам, как у `find_hotel_tours`) дала бы до «отели × даты» строк и вторую страницу |
| Чужие отели в ответе | Отбрасываются (только спрошенные id) | Как у поиска одного отеля |
| Сбой, таймаут | Только журнал `search done` (`agency.failed`); поиск не `partial`, исход поставщика не меняется | Задание: «подборка идёт как сейчас» |
| Число запросов поставщика | `requests` в итогах поиска включает запросы справочника | Это настоящие запросы к поставщику |
| Кэш | Предложения сохранены в поиске → кэш `search.cacheMinutes` отдаёт их. Ключ кэша поиска AI списком — свой (`queryHash(…, agency = true)`) | Иначе поиск AI получал бы из кэша поиск админки без отелей турфирмы (и наоборот) |
| Места отелей турфирмы | `min(search.priorityPlaces, мест)`, первыми; умолчание настройки 20 (= максимум `search.offersForAi`), максимум 20 | Решение владельца 2026-11-18: «если есть из справочника 5 отелей то давай все 5» |
| Остальные места | Как в этапе 9: самые дешёвые (2 из 5+, иначе 1), с оценкой, пакет на блоке, семейный номер — в местах, что остались | Решение владельца через координатора: «обязательные — сначала отели турфирмы, затем остальное по действующим правилам в оставшихся местах» |
| Семейный номер и блок | Держат место только если после отелей турфирмы место осталось | То же; при «все 5» список целиком из отелей турфирмы |
| Обязательные места выбора модели | `pickCandidates`: «самый дешёвый» обязателен, только если в списке есть не отель турфирмы; все `agency_pick` списка обязательны; если они заполнили список — `required >= places`, выбирать нечего, список кода уходит сразу (путь этапа 9, часть 7) | Решение владельца |
| `cheapest_other` | Только у списка, где все места — `agency_pick`: самая дешёвая цена (`price`, `price_kgs`) и курорт предложения не из списка, которое список мог бы взять (не «только для взрослых», не в конец), дешевле всех в списке; название отеля не даётся | Решение владельца: модель одной фразой говорит, что есть дешевле, и предлагает показать; отель вне списка не называется |
| Бюджет клиента | Сильнее справочника: `keepsOffer` отсекает дорогие отели турфирмы, как любые | Задание, п. 4 |
| `supplier-probe` | Не в этой части | Перенос (см. карту этапа) |

## Global Constraints

1. Цены, места и отбор — только в коде; модель получает причину, справку и `cheapest_other` без названия отеля.
2. В журналах — только коды поставщиков и числа.
3. Общее число запросов поиска ≤ `search.maxRequestsPerSearch`; срок поиска — прежний `SEARCH_DEADLINE_MS` (25 с) для всех запросов вместе.
4. Новых зависимостей и миграций нет; живых запросов к поставщикам и модели нет.

## Худший случай запросов и срок

`planRequests` (по умолчанию `search.maxRequestsPerSearch` = 6, `search.supplierConcurrency` = 2): окна = min(⌈дни / 7⌉, ⌊6 / поставщики⌋, 2). Запрос справочника берёт только запас.

| Случай | Окна | Запас | Запросов справочника | Всего |
| --- | --- | --- | --- | --- |
| Случай владельца: 8 дней, 1 поставщик (Kompas) | 2 | 4 | 2 | 4 ≤ 6 |
| 8 дней, 2 поставщика с отелями справочника | 2 + 2 | 2 | 2 (кто первым ответил) | 6 ≤ 6 |
| 31 день, 2 поставщика | 2 + 2 | 2 | ≤ 2 | ≤ 6 |
| `maxRequestsPerSearch` = 2, 2 поставщика | 1 + 1 | 0 | 0 | 2 |

Срок: запрос справочника окна идёт после ответа окна, с сигналом срока поиска (25 с), своим пределом `AGENCY_WAIT_SHARE` = 0,3 срока (7,5 с; позже — сбой справочника) и своим сроком транспорта (`search.supplierTimeoutSeconds`, 15 с). Отели, цены которых окно уже отдало, не спрашиваются; если спрашивать нечего — запроса нет. Обычно — плюс один короткий запрос (ответ 32 строки; живой: одна страница сразу) к времени окна, при двух окнах и двух слотах — столько же, сколько окна ждали бы слот. Худший случай всего поиска — прежние 25 с: запрос, не успевший к сроку, отменяется и считается сбоем справочника, поиск не `partial`.

## Что получится в случае владельца (ожидаемое для живой проверки)

Данные разбора 2026-11-18: страница 1 Kompas — 73 отеля Стамбула и 40 дешёвых отелей побережья (1 435–2 162 EUR); отели справочника — на страницах 2–4. Справочник Турции (0053): SPICE HOTEL & SPA — ⭐, BELLIS DELUXE HOTEL — ⭐, RIXOS (сеть) — ⭐, PAPILLON (сеть) — ⭐, TITANIC DELUXE LARA — ⭐, INNVISTA HOTELS BELEK — без отметки, RIXOS SUNGATE — «в последнюю очередь».

1. `hotelIdsFor`: из ~89 строк — отели каталога Kompas, совпавшие со справочником (в разборе 42 «в первую очередь»; плюс «без отметки»); не больше 100.
2. Запросы: 2 окна (24–27.12 и 28–31.12) + 2 запроса справочника = 4 из 6.
3. Подборка (`search.offersForAi` = 5 на сервере, `search.priorityPlaces` по умолчанию — все): пять отелей «в первую очередь» по цене, от дешёвого к дорогому — **SPICE HOTEL & SPA 2 529 USD, BELLIS DELUXE 2 866, RIXOS PARK BELEK 2 925 (сеть RIXOS), PAPILLON ZEUGMA 2 970 (сеть PAPILLON), TITANIC DELUXE LARA 3 198** (цены разбора в USD; поиск спрашивает в валюте направления — у Турции EUR, суммы будут в евро). INNVISTA (2 304 USD) не попадает: она без отметки, а отелей «в первую очередь» хватает на все пять мест. Сопоставление этих пяти названий со строками 0053 проверено тестом задачи 4.
4. Семья (ребёнок 6 лет): изучение этапа 9, часть 6 идёт по короткому списку 12 мест — теперь это в основном отели турфирмы; изученный вариант (своё место ребёнку) может быть дороже самого дешёвого.
5. Модель получает `cheapest_other` ≈ 1 435 EUR, курорт Стамбул — и одной фразой говорит, что есть варианты дешевле, предлагая показать их. С бюджетом 1 500 клиент получает обычный список: отели турфирмы дороже бюджета отсекаются.

## Review Focus

1. **Места** (`pickOffers`, задача 2): без отелей турфирмы — ровно прежний результат (старые тесты этапа 9 не менялись); два теста части 1 изменены по решению владельца.
2. **Запросы** (задача 5): запас, порядок «окно → справочник», сбой не делает поиск частичным, ключ кэша.
3. **Сопоставление id** (задача 4): «в последнюю очередь», «только для взрослых», курорты, предел 100.
4. **Слова модели** (задача 6): `cheapest_other` без названия отеля.

---
### Task 1: Настройка: по умолчанию все места подборки — отелям турфирмы

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/priority-hotels.spec.ts`, `apps/admin/src/i18n/ru.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `375cd22`, `apps/api/drizzle/0053_priority_hotels.sql`. Настоящий вывод: `375cd22`, `apps/api/drizzle/0053_priority_hotels.sql`.

- [ ] **Step 2: Написать падающий тест**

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

edit('packages/contracts/src/priority-hotels.spec.ts', [
    (r'''  it('gives the agency hotels 4 places of the list by default, 0 switching them off', () => {
    expect(SETTINGS['search.priorityPlaces'].default).toBe(4);
    expect(SETTINGS['search.priorityPlaces'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 10,
      unit: 'count',
    });
  });
''', r'''  it('gives the agency hotels every place of the list by default, 0 switching them off (stage 10, part 2)', () => {
    expect(SETTINGS['search.priorityPlaces'].default).toBe(20);
    expect(SETTINGS['search.priorityPlaces'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 20,
      unit: 'count',
    });
    // As many as the longest list of the AI: «все 5» of a list of five, whatever its length.
    expect(SETTINGS['search.offersForAi'].input).toMatchObject({
      max: SETTINGS['search.priorityPlaces'].default,
    });
  });
'''),
])
edit('packages/contracts/src/settings.spec.ts', [
    ("      'search.priorityPlaces': 4,\n", "      'search.priorityPlaces': 20,\n"),
    ("      'search.priorityPlaces': { kind: 'integer', min: 0, max: 10, unit: 'count' },\n",
     "      'search.priorityPlaces': { kind: 'integer', min: 0, max: 20, unit: 'count' },\n"),
])
print('edited')
PY
pnpm vitest run packages/contracts/src/priority-hotels.spec.ts packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |✗|×|FAIL" | head -8
```

Expected: FAIL — умолчание 4 и максимум 10. Настоящий вывод: `Tests  3 failed | 112 passed (115)` — новый тест `priority-hotels.spec.ts` и два теста `settings.spec.ts` (значения плана, пределы).

- [ ] **Step 3: Настройка и подпись в админке**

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

edit('packages/contracts/src/settings.ts', [
    (r'''  /**
   * Places of the AI's list for the agency's hotels (stage 10, part 1: «AI → Отели турфирмы»), half
   * the list at most; 0 — none (those advised last and the hotels for adults only still count).
   */
  'search.priorityPlaces': integerSetting('search', { min: 0, max: 10, unit: 'count' }, 4),
''', r'''  /**
   * Places of the AI's list for the agency's hotels (stage 10, part 1: «AI → Отели турфирмы»), taken
   * first, the cheapest and the rest in the places left; by default every place of a list (stage
   * 10, part 2 — the owner: «если есть из справочника 5 отелей то давай все 5»): as many as
   * `search.offersForAi` can be. 0 — none (those advised last and the hotels for adults only still
   * count).
   */
  'search.priorityPlaces': integerSetting('search', { min: 0, max: 20, unit: 'count' }, 20),
'''),
])
edit('apps/admin/src/i18n/ru.ts', [
    ("          hint: 'Сколько мест подборки AI отдаётся отелям из раздела «AI → Отели турфирмы»: сначала отмеченным «в первую очередь», затем остальным, по цене; не больше половины подборки. Самые дешёвые варианты своё место сохраняют. 0 — места не отдаются; отметки «в последнюю очередь» и «только для взрослых» действуют всё равно.',\n",
     "          hint: 'Сколько мест подборки AI отдаётся отелям из раздела «AI → Отели турфирмы»; по умолчанию — все. Сначала отмеченным «в первую очередь», затем остальным, по цене; клиент видит список от дешёвого к дорогому. Если таких отелей меньше, чем мест, остальные места получают самые дешёвые варианты. Бюджет, звёзды, питание и курорты клиента действуют на эти отели, как на любые. 0 — места не отдаются; отметки «в последнюю очередь» и «только для взрослых» действуют всё равно.',\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run packages/contracts/src/priority-hotels.spec.ts packages/contracts/src/settings.spec.ts && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  115 passed (115)`; типы — код 0. Дополнительно `settings-page.spec.tsx` и `settings-ai.spec.tsx` админки — `Tests  20 passed (20)` (подпись не повторяет названий других настроек); Prettier — чисто.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts apps/admin/src/i18n/ru.ts docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(settings): every place of the AI's list goes to the agency hotels by default

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `64f4dc9`.

---
### Task 2: Места: отели турфирмы первыми; самая дешёвая цена рядом с ними

**Files:**
- Modify: `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/offer-pick.spec.ts`, `apps/api/src/search/offer-candidates.spec.ts`

`pickOffers`: шаг отелей турфирмы — первым, до `min(agencyPlaces, limit)` мест (без «половины»); семейный номер и пакет на блоке держат место среди оставшихся; затем самые дешёвые, с оценкой, блок, семейный, остальные. Без отелей турфирмы в выдаче — ровно прежний результат. `pickCandidates`: «самый дешёвый» обязателен у первого `cheapest`, иначе у первого не `agency_pick`. `cheaperBesides` — самое дешёвое предложение рядом со списком из одних `agency_pick`.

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

edit('apps/api/src/search/offer-pick.spec.ts', [
    ("import { type PickCandidate, pickOffers } from './offer-pick.js';\n",
     "import { cheaperBesides, type PickCandidate, pickOffers } from './offer-pick.js';\n"),
    (r'''  it('counts a hotel of the agency among the cheapest in its 4 places', () => {
''', r'''  it('gives a hotel of the agency among the cheapest an agency place, the two cheapest of the rest keep theirs (stage 10, part 2)', () => {
'''),
    (r'''    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['A', 'cheapest'],
      ['B', 'cheapest'],
      ['C', 'more'],
      ['F', 'agency_pick'],
''', r'''    expect(whys(pickOffers(offers, EIGHT))).toEqual([
      ['A', 'agency_pick'],
      ['B', 'cheapest'],
      ['C', 'cheapest'],
      ['F', 'agency_pick'],
'''),
    (r'''  it('gives a short list as many as half its places: 5 — 2, 3 — 1, 1 — none', () => {
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 3 }))).toEqual([
      ['C1', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 1 }))).toEqual([['C1', 'cheapest']]);
  });
''', r'''  it('gives them as many places as the setting, of a short list too: no half of it (stage 10, part 2)', () => {
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5 }))).toEqual([
      ['C1', 'cheapest'],
      ['L2', 'agency_pick'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 3 }))).toEqual([
      ['L2', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 1 }))).toEqual([['F2', 'agency_pick']]);
    // The setting is the most they get: two of five places.
    expect(whys(pickOffers(ELEVEN(), { ...EIGHT, limit: 5, agencyPlaces: 2 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });
'''),
    (r'''    expect(pickOffers([offers[0]!], { ...EIGHT, childrenAges: [3] })).toEqual([]);
  });
});
''', r'''    expect(pickOffers([offers[0]!], { ...EIGHT, childrenAges: [3] })).toEqual([]);
  });

  it('gives them every place when there are as many: five of five, those advised first, by price (stage 10, part 2)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('L1', 2_000, { agency: 'listed' }),
      offer('F1', 2_529, { agency: 'first' }),
      offer('F2', 2_866, { agency: 'first' }),
      offer('F3', 2_925, { agency: 'first' }),
      offer('F4', 2_970, { agency: 'first' }),
      offer('F5', 3_198, { agency: 'first' }),
      offer('F6', 3_255, { agency: 'first' }),
    ];

    expect(whys(pickOffers(offers, { ...OPTIONS, agencyPlaces: 20 }))).toEqual([
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['F5', 'agency_pick'],
    ]);
    // Fewer of them than places: the cheapest take the places left, then the rest by the rules.
    expect(whys(pickOffers(offers.slice(0, 4), { ...OPTIONS, agencyPlaces: 20 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['L1', 'agency_pick'],
      ['F1', 'agency_pick'],
    ]);
  });

  it('keeps the places of the family room and of the package on a block among the places they leave, none when they take every place', () => {
    const offers = [
      offer('C1', 1_000),
      offer('BL', 1_100, { block: true }),
      offer('FAM', 1_200, { room: 'Family Room' }),
      offer('F1', 2_000, { agency: 'first' }),
      offer('F2', 2_100, { agency: 'first' }),
      offer('F3', 2_200, { agency: 'first' }),
    ];
    const family = { ...OPTIONS, party: 4, agencyPlaces: 20 };

    expect(whys(pickOffers(offers, { ...family, limit: 3 }))).toEqual([
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
    ]);
    expect(whys(pickOffers(offers, family))).toEqual([
      ['BL', 'block'],
      ['FAM', 'family_room'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
    ]);
  });
});

describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
  const AGENCY = [offer('F1', 2_529, { agency: 'first' }), offer('F2', 2_866, { agency: 'first' })];
  const ALL = { ...OPTIONS, limit: 2, agencyPlaces: 20 };

  it('gives the cheapest offer the list could have had, of a hotel not in it', () => {
    const offers = [
      offer('Window', 900, { room: 'Standard NO WINDOW' }),
      offer('Adults', 950, { adultsFrom: 18 }),
      offer('Cheap', 1_435),
      offer('Other', 1_619),
      ...AGENCY,
    ];
    const options = { ...ALL, childrenAges: [6] };
    const list = pickOffers(offers, options);

    expect(hotelsOf(list)).toEqual(['F1', 'F2']);
    expect(cheaperBesides(offers, options, list)?.hotel).toBe('Cheap');
  });

  it('gives none when the list has a place of another reason, or nothing is cheaper', () => {
    const offers = [offer('Cheap', 1_435), ...AGENCY];
    const three = pickOffers(offers, { ...ALL, limit: 3 });
    expect(three.map((one) => one.why)).toContain('cheapest');
    expect(cheaperBesides(offers, ALL, three)).toBeUndefined();
    const dear = [offer('Dear', 3_000), ...AGENCY];
    expect(cheaperBesides(dear, ALL, pickOffers(dear, ALL))).toBeUndefined();
    expect(cheaperBesides([], ALL, [])).toBeUndefined();
  });
});
'''),
])
edit('apps/api/src/search/offer-candidates.spec.ts', [
    (r'''  it('keeps the cheapest variant where each child has a bed of its own, unless a required one has it', () => {
''', r'''  it('requires the agency’s hotels of a list they fill, none as the cheapest: nothing to choose (stage 10, part 2)', () => {
    const offers = [
      ...HOTELS,
      offer('Agency1', 300, { agency: 'first' }),
      offer('Agency2', 310, { agency: 'first' }),
      offer('Agency3', 320, { agency: 'listed' }),
    ];

    const { list, candidates } = pickCandidates(
      offers,
      { ...OPTIONS, limit: 3, agencyPlaces: 20 },
      6,
    );

    expect(hotelsOf(list)).toEqual(['Agency1', 'Agency2', 'Agency3']);
    expect(requiredOf(candidates)).toEqual({
      Agency1: 'agency_pick',
      Agency2: 'agency_pick',
      Agency3: 'agency_pick',
    });
    expect(
      refuseChoice(
        list.map(({ offer }) => offer.id),
        candidates,
        3,
      ),
    ).toBeNull();
  });

  it('keeps the cheapest variant where each child has a bed of its own, unless a required one has it', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/search/offer-pick.spec.ts apps/api/src/search/offer-candidates.spec.ts 2>&1 | grep -E "Tests |FAIL|×" | head -12
```

Expected: FAIL — `cheaperBesides` нет; новые места. Настоящий вывод: `Tests  7 failed | 28 passed (35)` — все 7 новых и изменённых тестов (`cheaperBesides is not a function`, места по-старому).

- [ ] **Step 2: Места и самая дешёвая цена рядом**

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
    (r'''/**
 * The offers of a list of `limit` places, by price (stage 9, part 3; stage 10, part 1). Left out
 * first: a hotel for adults only (`adultsFrom`) when a child of the search is younger. One offer of
 * a hotel — its cheapest room that is not put back; put back to the end (listed only when the list
 * is short otherwise) — a room without a window, room only when the customer named no meal and a
 * meal costs at most 10 % more than the cheapest offer, stars below those asked, a hotel the agency
 * advises last (putBackOf). The places, in this order:
 *
 * 1. the cheapest hotels (two of five places and more, else one);
 * 2. the agency's hotels — those advised first by price, then the others of its list by price —
 *    until its hotels of the list, those of step 1 counted, are `agencyPlaces`, half the list at
 *    most (8 places — 4, 5 — 2, 3 — 1, 1 — none);
 * 3. the cheapest rated hotels (as many as in step 1);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * The family room (5) keeps its place from steps 1–4; the package on a block (4) keeps its place
 * from steps 1–3 too when the search has hotels of the agency's list for step 2 and the list has
 * BLOCK_KEPT_FROM places at least.
 * Without hotels of the agency's list the places are those of stage 9, part 3. `offers` — in the
 * order of the search (by price); the order breaks ties.
 */
''', r'''/**
 * The offers of a list of `limit` places, by price (stage 9, part 3; stage 10, parts 1 and 2). Left
 * out first: a hotel for adults only (`adultsFrom`) when a child of the search is younger. One offer
 * of a hotel — its cheapest room that is not put back; put back to the end (listed only when the
 * list is short otherwise) — a room without a window, room only when the customer named no meal and
 * a meal costs at most 10 % more than the cheapest offer, stars below those asked, a hotel the
 * agency advises last (putBackOf). The places, in this order:
 *
 * 1. the agency's hotels — those advised first by price, then the others of its list by price — in
 *    `agencyPlaces` places at most, every place of the list when there are as many (stage 10, part
 *    2 — the owner: «если есть из справочника 5 отелей то давай все 5»);
 * 2. the cheapest hotels (two of five places and more, else one);
 * 3. the cheapest rated hotels (as many as in step 2);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * Of the places step 1 leaves, the family room (5) keeps one from steps 2–4, and the package on a
 * block (4) one from steps 2–3 too when the search has hotels of the agency's list for step 1 and
 * the list has BLOCK_KEPT_FROM places at least. Without hotels of the agency's list the places are
 * those of stage 9, part 3. `offers` — in the order of the search (by price); the order breaks ties.
 */
'''),
    (r'''  const agencyShare = Math.min(
    Math.max(0, options.agencyPlaces ?? 0),
    Math.floor(options.limit / 2),
  );
  const isAdvised = (offer: T) => offer.agency === 'first' || offer.agency === 'listed';
''', r'''  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
'''),
    (r'''  const share = options.limit >= 5 ? 2 : 1;
  // The family room, and the package on a block once the agency's hotels are in, keep their places.
  const before = options.limit - (family === undefined ? 0 : 1) - (blockKept === undefined ? 0 : 1);
  take(first, share, 'cheapest', before);
  const advisedIn = [...picked.values()].filter(({ offer }) => isAdvised(offer)).length;
  take(advised, agencyShare - advisedIn, 'agency_pick', before);
''', r'''  // The agency's hotels first (stage 10, part 2), in as many places as the setting gives them.
  take(advised, agencyShare, 'agency_pick', options.limit);
  // Of the places left, the family room, and the package on a block once the agency's hotels are
  // in, keep one each.
  let left = options.limit - picked.size;
  const familyHeld = family !== undefined && !picked.has(family.hotel) && left > 0;
  if (familyHeld) left -= 1;
  const blockHeld = blockKept !== undefined && !picked.has(blockKept.hotel) && left > 0;
  const before = options.limit - (familyHeld ? 1 : 0) - (blockHeld ? 1 : 0);
  const share = options.limit >= 5 ? 2 : 1;
  take(first, share, 'cheapest', before);
'''),
    (r'''  } else if (!picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && !picked.has(family.hotel)) {
''', r'''  } else if (blockHeld && !picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && familyHeld && !picked.has(family.hotel)) {
'''),
    (r''' * Required — the places the rules keep whatever the model chooses: the cheapest hotel (the first of
 * `list` picked as cheapest), the agency's hotels of `list` (their places of stage 10, part 1 as
 * they are),''', r''' * Required — the places the rules keep whatever the model chooses: the cheapest hotel (the first of
 * `list` picked as cheapest; none in a list of the agency's hotels only, stage 10, part 2), the
 * agency's hotels of `list` (their places of stage 10 as they are),'''),
    (r'''  // The first picked as cheapest; when every hotel is put back, none is — the cheapest of the list.
  const cheapest = list.find(({ why }) => why === 'cheapest') ?? list[0];
''', r'''  // The first picked as cheapest; when every hotel is put back, none is — the cheapest of the list
  // that is not the agency's (stage 10, part 2: a list of the agency's hotels only has none).
  const cheapest =
    list.find(({ why }) => why === 'cheapest') ?? list.find(({ why }) => why !== 'agency_pick');
'''),
    (r'''/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
''', r'''/**
 * The cheapest offer beside a list of the agency's hotels only (stage 10, part 2: they take every
 * place, and the customer hears there are cheaper ones): of a hotel not in the list, one the list
 * could have had (not for adults only when a child is younger, not put back), cheaper than every
 * offer of the list; undefined — the list has a place of another reason, or nothing is cheaper.
 */
export function cheaperBesides<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
  list: readonly { offer: T; why: PickReason }[],
): T | undefined {
  if (list.length === 0 || list.some(({ why }) => why !== 'agency_pick')) return undefined;
  const listed = new Set(list.map(({ offer }) => offer.hotel));
  const least = Math.min(...list.map(({ offer }) => offer.price));
  const allowed = allowedOf(offers, options.childrenAges);
  const reasonOf = putBackOf(allowed, options);
  let cheapest: T | undefined;
  for (const offer of allowed) {
    if (listed.has(offer.hotel) || reasonOf(offer) !== null || offer.price >= least) continue;
    if (cheapest === undefined || offer.price < cheapest.price) cheapest = offer;
  }
  return cheapest;
}

/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/ && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS (тесты этапа 9 о местах без отелей турфирмы не менялись). Настоящий вывод: `Test Files  11 passed (11)`, `Tests  173 passed (173)`; типы — код 0; Prettier и ESLint затронутых файлов — чисто.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(search): the agency hotels take their places of the AI's list first, every place when there are as many

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `e98b262`.

---
### Task 3: SAMO: самая дешёвая цена каждого отеля в запросе по id

**Files:**
- Modify: `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`

`SupplierSearchQuery.cheapestOfHotel`: с `hotelIds` — `PARTITION_PRICE=32` (одна строка на отель), а не 160 (по датам, `find_hotel_tours`).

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

edit('apps/api/src/suppliers/samo/samo-prices.spec.ts', [
    (r'''    expect(searchParams({ ...QUERY, hotelIds: [] }, 1, '2')).not.toHaveProperty('HOTELS');
  });
''', r'''    expect(searchParams({ ...QUERY, hotelIds: [] }, 1, '2')).not.toHaveProperty('HOTELS');
  });

  it('asks for the hotels of a query, the cheapest price of each, when asked so (stage 10, part 2)', () => {
    const params = searchParams(
      { ...QUERY, hotelIds: ['123', '456'], cheapestOfHotel: true },
      1,
      '2',
    );

    expect(params).toMatchObject({ HOTELS: '123,456', PARTITION_PRICE: SAMO_SEARCH_GROUPING });
    expect(SAMO_SEARCH_GROUPING).toBe(32);
  });
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts 2>&1 | grep -E "Tests |FAIL|×" | head -6
```

Expected: FAIL — `PARTITION_PRICE` 160. Настоящий вывод: `Tests  1 failed | 62 passed (63)` — новый тест (160 вместо 32).

- [ ] **Step 2: Параметр запроса**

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

edit('apps/api/src/suppliers/travel-supplier.ts', [
    (r'''  hotelIds?: readonly string[];
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
''', r'''  hotelIds?: readonly string[];
  /**
   * With `hotelIds`: the cheapest price of each of these hotels over the range, not of each date
   * (stage 10, part 2: the hotels of the agency's list asked apart — a row a hotel, a hundred a page
   * at Kompas).
   */
  cheapestOfHotel?: boolean;
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
'''),
])
edit('apps/api/src/suppliers/samo/samo-prices.ts', [
    ("    PARTITION_PRICE: hotels.length > 0 ? SAMO_HOTEL_DATES_GROUPING : SAMO_SEARCH_GROUPING,\n",
     "    PARTITION_PRICE:\n"
     "      hotels.length > 0 && query.cheapestOfHotel !== true\n"
     "        ? SAMO_HOTEL_DATES_GROUPING\n"
     "        : SAMO_SEARCH_GROUPING,\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Tests  63 passed (63)`; типы — код 0.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/suppliers docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(samo): a search of named hotels can ask the cheapest price of each

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `61f4702`.

---
### Task 4: Какие отели справочника спрашивать (`PriorityHotels.hotelIdsFor`)

**Files:**
- Modify: `apps/api/src/priority-hotels/priority-hotels.ts`, `apps/api/test/priority-hotels.int-spec.ts`

`hotelIdsFor(страна, планы, возрасты детей)` — по id поставщика: внешние id его включённых отелей страны плана (курортов плана, если названы), совпавших со строкой справочника (самое надёжное совпадение из названия и латинского названия, как `marksFor`), кроме «в последнюю очередь» и «только для взрослых» старше младшего ребёнка; сначала «в первую очередь», затем по названию; не больше `AGENCY_HOTELS_PER_REQUEST`. Тест — на строках 0053 и названиях отелей из разбора случая владельца.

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

edit('apps/api/test/priority-hotels.int-spec.ts', [
    ("import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';\n",
     "import {\n  AGENCY_HOTELS_PER_REQUEST,\n  PriorityHotels,\n} from '../src/priority-hotels/priority-hotels.js';\n"),
    (r'''      await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '9911'));
    }
  });
});
''', r'''      await db.delete(supplierHotels).where(eq(supplierHotels.externalId, '9911'));
    }
  });

  describe('the hotels of the list a search asks apart (stage 10, part 2)', () => {
    /** The hotels of the owner's search of 2026-11-18 at Belek and Lara, and others, by resort. */
    const HOTELS = [
      ['9931', '9921', 'SPICE HOTEL & SPA'],
      ['9932', '9921', 'BELLIS DELUXE HOTEL'],
      ['9933', '9921', 'RIXOS PARK BELEK'],
      ['9934', '9921', 'PAPILLON ZEUGMA RELAXURY'],
      ['9935', '9922', 'TITANIC DELUXE LARA'],
      ['9936', '9921', 'INNVISTA HOTELS BELEK'],
      ['9937', '9923', 'RIXOS SUNGATE'],
      ['9938', '9923', 'ORANGE COUNTY RESORT KEMER'],
      ['9939', '9924', 'GRAND ISTANBUL HOTEL'],
    ] as const;
    const plan = { supplierId: '', countryId: '9920', resortIds: [] as string[] };

    beforeAll(async () => {
      plan.supplierId = kompas;
      await db.insert(supplierHotels).values(
        HOTELS.map(([externalId, resortExternalId, name]) => ({
          supplierId: kompas,
          externalId,
          countryExternalId: '9920',
          resortExternalId,
          name,
        })),
      );
    });

    afterAll(async () => {
      await db
        .delete(supplierHotels)
        .where(
          and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.countryExternalId, '9920')),
        );
    });

    it('gives those advised first by name, then the others; none advised last, none for adults only with a younger child', async () => {
      const ids = await service.hotelIdsFor('Турция', [plan], [6]);

      // BELLIS, PAPILLON (the chain), RIXOS PARK (the chain RIXOS), SPICE, TITANIC; INNVISTA.
      expect(Object.fromEntries(ids)).toEqual({
        [kompas]: ['9932', '9934', '9933', '9931', '9935', '9936'],
      });
      // Without children the hotel for adults only from 18 is asked too.
      expect((await service.hotelIdsFor('Турция', [plan])).get(kompas)).toEqual([
        '9932',
        '9934',
        '9933',
        '9931',
        '9935',
        '9936',
        '9938',
      ]);
    });

    it('asks only the hotels of the resorts asked, and nothing of a country or a list without them', async () => {
      const lara = await service.hotelIdsFor('Турция', [{ ...plan, resortIds: ['9922', '9924'] }]);

      expect(Object.fromEntries(lara)).toEqual({ [kompas]: ['9935'] });
      expect((await service.hotelIdsFor('Турция', [{ ...plan, countryId: '9929' }])).size).toBe(0);
      expect((await service.hotelIdsFor('Египет', [plan])).size).toBe(0);
      expect((await service.hotelIdsFor('Турция', [])).size).toBe(0);
    });

    it('asks AGENCY_HOTELS_PER_REQUEST hotels at most, those advised first', async () => {
      await db.insert(supplierHotels).values(
        Array.from({ length: AGENCY_HOTELS_PER_REQUEST + 1 }, (_, at) => ({
          supplierId: kompas,
          externalId: String(99_500 + at),
          countryExternalId: '9920',
          resortExternalId: '9921',
          name: `RIXOS TEST ${String(at).padStart(3, '0')}`,
        })),
      );

      const ids = (await service.hotelIdsFor('Турция', [plan])).get(kompas) ?? [];

      expect(ids).toHaveLength(AGENCY_HOTELS_PER_REQUEST);
      expect(ids.slice(0, 3)).toEqual(['9932', '9934', '9933']);
      expect(ids).not.toContain('9936');
    });
  });
});
'''),
])
print('edited')
PY
pnpm vitest run apps/api/test/priority-hotels.int-spec.ts 2>&1 | grep -E "Tests |FAIL|×|Error" | head -8
```

Expected: FAIL — `AGENCY_HOTELS_PER_REQUEST` и `hotelIdsFor` нет. Настоящий вывод: `Tests  3 failed | 5 passed (8)` — `TypeError: service.hotelIdsFor is not a function`.

- [ ] **Step 2: Отели справочника у поставщика**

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

edit('apps/api/src/priority-hotels/priority-hotels.ts', [
    ("import { and, asc, eq, sql } from 'drizzle-orm';\n",
     "import { and, asc, eq, inArray, sql } from 'drizzle-orm';\n"),
    (r'''/** The columns of a row the matching reads. */
''', r'''/**
 * The hotels of the agency's list asked of a supplier in one request at most (stage 10, part 2): a
 * page of `SearchTour_PRICES` holds a hundred hotels at Kompas (the cheapest price of each,
 * `PARTITION_PRICE=32`), so they all come on the one page read; a hundred ids of five or six digits
 * make the address of the request about a kilobyte longer — far below the limits of servers (8 KB
 * and more). The owner's case of 2026-11-18: 42 ids answered at once, on one page.
 */
export const AGENCY_HOTELS_PER_REQUEST = 100;

/** A supplier of a search as the hotels of the agency's list are asked of it (stage 10, part 2). */
export interface AgencyPlan {
  supplierId: string;
  /** The supplier's id of the country. */
  countryId: string;
  /** The supplier's ids of the resorts asked; empty — every resort. */
  resortIds: readonly string[];
}

/** Two texts in code-unit order: the same on every machine, whatever its locale. */
const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;

/** The columns of a row the matching reads. */
'''),
    (r'''    const marks = await this.marksFor(query.country, names);
    return marks.get('offer')?.note ?? null;
  }
}
''', r'''    const marks = await this.marksFor(query.country, names);
    return marks.get('offer')?.note ?? null;
  }

  /**
   * The hotels of the agency's list a search asks each supplier for apart (stage 10, part 2: the
   * page of a search has the cheapest hotels, the agency's are dearer), by the supplier's id: its
   * switched-on hotels of the country of the plan — of the resorts asked, when there are — whose
   * name or Latin name is a row of the list (the surest match, as marksFor), but none advised last
   * and none for adults only from an age above the youngest child's; those advised first first, then
   * by name; AGENCY_HOTELS_PER_REQUEST at most. A supplier with none is not in the map.
   */
  async hotelIdsFor(
    country: string,
    plans: readonly AgencyPlan[],
    childrenAges: readonly number[] = [],
  ): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0) return ids;
    const rows = await this.rowsOf(country);
    if (rows.length === 0) return ids;
    const matcher = new PriorityMatcher(rows);
    const youngest = childrenAges.length === 0 ? null : Math.min(...childrenAges);
    const catalogs = await Promise.all(
      plans.map((plan) =>
        this.db
          .select({
            externalId: supplierHotels.externalId,
            name: supplierHotels.name,
            latinName: supplierHotels.latinName,
          })
          .from(supplierHotels)
          .where(
            and(
              eq(supplierHotels.supplierId, plan.supplierId),
              eq(supplierHotels.countryExternalId, plan.countryId),
              sql`${supplierHotels.active}`,
              plan.resortIds.length === 0
                ? undefined
                : inArray(supplierHotels.resortExternalId, [...plan.resortIds]),
            ),
          ),
      ),
    );
    plans.forEach((plan, at) => {
      const asked: { id: string; name: string; first: boolean }[] = [];
      for (const hotel of catalogs[at]!) {
        const row = [hotel.name, hotel.latinName]
          .flatMap((name) => {
            const found = name === null ? undefined : matcher.find(name);
            return found === undefined ? [] : [found];
          })
          .sort((one, other) => one.tier - other.tier)[0]?.row;
        if (row === undefined || row.last) continue;
        if (youngest !== null && row.adultsOnlyFrom !== null && youngest < row.adultsOnlyFrom) {
          continue;
        }
        asked.push({ id: hotel.externalId, name: hotel.name, first: row.first });
      }
      asked.sort(
        (one, other) =>
          Number(other.first) - Number(one.first) ||
          compareText(one.name, other.name) ||
          compareText(one.id, other.id),
      );
      if (asked.length > 0) {
        ids.set(
          plan.supplierId,
          asked.slice(0, AGENCY_HOTELS_PER_REQUEST).map((one) => one.id),
        );
      }
    });
    return ids;
  }
}
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/test/priority-hotels.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Tests  8 passed (8)` — пять названий случая владельца (SPICE, BELLIS, RIXOS PARK BELEK, PAPILLON ZEUGMA RELAXURY, TITANIC DELUXE LARA) совпали со строками 0053 «в первую очередь»; типы — код 0; Prettier и ESLint — чисто.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(priority-hotels): the ids of the agency hotels a search asks each supplier for apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `5aee01c`.

---
### Task 5: Запрос отелей турфирмы в поиске AI, ключ кэша, самая дешёвая цена рядом

**Files:**
- Create: `apps/api/test/search-agency.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-plan.ts`, `apps/api/src/search/search-plan.spec.ts`

`SearchService.search` (поиск AI списком): `#agencyIds` читает id одновременно с окнами; `#askSupplier` после ответа окна вызывает `#askAgency` (запас, срок, только спрошенные id); предложения — в общих записях; `requests` поставщика их считает; сбой — только `agency.failed` в журнале. `queryHash(…, agency)` — свой ключ кэша поиска AI списком. `#aiPage` → `cheapestOther` (`cheaperBesides`), `#results` → `AiSearchResults.cheapestOther`.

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

edit('apps/api/src/search/search-plan.spec.ts', [
    ("describe('dates', () => {\n",
     "describe('the key of the cache of the AI’s search with the agency’s hotels (stage 10, part 2)', () => {\n"
     "  it('differs from the plain search of the same request, and is the same for the same request', () => {\n"
     "    expect(queryHash(QUERY, undefined, true)).not.toBe(queryHash(QUERY));\n"
     "    expect(queryHash(QUERY, undefined, false)).toBe(queryHash(QUERY));\n"
     "    expect(queryHash({ ...QUERY }, undefined, true)).toBe(queryHash(QUERY, undefined, true));\n"
     "  });\n"
     "});\n"
     "\n"
     "describe('dates', () => {\n"),
])
print('edited')
PY
```

Создайте `apps/api/test/search-agency.int-spec.ts`:

```ts
import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { priorityHotels, searches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-agency-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-agency-crystal';

/** The settings a search reads, unless a test says otherwise; no cache. */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 },
};

/** The page of Kompas a window reads: the cheapest hotels, none of the agency's. */
const PAGE: ScriptedPrice[] = [
  { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300 },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 500 },
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900 },
];
/** The agency's hotels at Kompas, dearer than its page; and a hotel nobody asked for. */
const DEAR: ScriptedPrice[] = [
  { hotelKey: '1050', hotel: 'Kompas Dear Palace', price: 2_500, star: '*****' },
  { hotelKey: '1051', hotel: 'Kompas Dear Kemer', price: 2_900, star: '*****' },
];
const STRAY: ScriptedPrice = { hotelKey: '1060', hotel: 'Kompas Stray', price: 100 };

/** Kompas: its page for a window; asked for hotels by id — those it has, and one not asked. */
const kompasPrices = (params: Record<string, string>) => {
  const asked = params['HOTELS']?.split(',');
  return pricesAnswer(
    params,
    asked === undefined ? PAGE : [...DEAR.filter((hotel) => asked.includes(hotel.hotelKey)), STRAY],
  );
};

/**
 * The hotels of the agency's list asked of a supplier apart (stage 10, part 2): the page a window
 * reads has the cheapest hotels, the agency's are dearer — the AI's search asks for them by id once
 * the window answered, and its list gives them their places.
 */
describe('the agency hotels asked apart', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const lines: { level: string; fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ level: 'info', fields, message }),
    warn: (fields, message) => lines.push({ level: 'warn', fields, message }),
    error: (fields, message) => lines.push({ level: 'error', fields, message }),
  };
  const searchIds: string[] = [];

  const serviceWith = (settings: Partial<SearchSettings> = {}, deadlineMs = 5_000) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      deadlineMs,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  /** A request of its own dates for each test: the cache of one never answers another. */
  const queryOn = (days: number, more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(days), to: daysFromToday(days + 6) },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const search = async (
    query: SearchQuery,
    options: SearchOptions = { forAi: true, pageSize: 5 },
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const hotelsAsked = (fake: FakeSamoServer) =>
    priceRequests(fake).map((request) => request.params['HOTELS']);
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]]);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', kompasPrices);
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };
  const agencyLog = () => lines.find((line) => line.message === 'search done')?.fields['agency'];

  beforeAll(async () => {
    kompasFake = await FakeSamoServer.start(KOMPAS_TOKEN);
    crystalFake = await FakeSamoServer.start(CRYSTAL_TOKEN);
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: kompasFake.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        SUPPLIER_2_BASE_URL: crystalFake.baseUrl,
        SUPPLIER_2_API_TOKEN: CRYSTAL_TOKEN,
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '1050',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Kompas Dear Palace',
        stars: '*****',
        starGroupKeys: ['5'],
      },
      {
        supplierId: ids.kompas,
        externalId: '1051',
        countryExternalId: '6',
        resortExternalId: '51',
        name: 'Kompas Dear Kemer',
        stars: '*****',
        starGroupKeys: ['5'],
      },
    ]);
    await db.insert(priorityHotels).values([
      { country: 'Турция', name: 'Kompas Dear Palace', first: true, segment: 'premium' },
      { country: 'Турция', name: 'Kompas Dear Kemer' },
    ]);
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db
      .delete(priorityHotels)
      .where(inArray(priorityHotels.name, ['Kompas Dear Palace', 'Kompas Dear Kemer']));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the supplier for them by id once its window answered, and lists them in their places', async () => {
    const found = await search(queryOn(30));

    const requests = priceRequests(kompasFake).map((request) => request.params);
    expect(requests).toHaveLength(2);
    expect(requests[0]).not.toHaveProperty('HOTELS');
    // Those advised first first; the cheapest price of each hotel; the window's dates and party.
    expect(requests[1]).toMatchObject({
      HOTELS: '1050,1051',
      PARTITION_PRICE: '32',
      CHECKIN_BEG: requests[0]!['CHECKIN_BEG'],
      CHECKIN_END: requests[0]!['CHECKIN_END'],
      ADULT: '2',
    });
    // Crystal Bay has none of them: its window only.
    expect(hotelsAsked(crystalFake)).toEqual([undefined]);
    // The hotel not asked for is not kept.
    expect(found.total).toBe(5);
    expect(listed(found)).toEqual([
      ['Kompas Cheap', 'cheapest'],
      ['Kompas Four', 'cheapest'],
      ['Kompas Five', 'more'],
      ['Kompas Dear Palace', 'agency_pick'],
      ['Kompas Dear Kemer', 'agency_pick'],
    ]);
    expect(found.partial).toBe(false);
    expect(found.suppliers.find((one) => one.supplier === 'kompas')).toMatchObject({
      outcome: 'ok',
      requests: 2,
      offers: 5,
    });
    expect(found.cheapestOther).toBeUndefined();
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 2, failed: 0 }]);
  });

  it('gives them every place when there are as many, and tells the cheapest offer beside them', async () => {
    const two = await search(queryOn(38), { forAi: true, pageSize: 2 });

    expect(listed(two)).toEqual([
      ['Kompas Dear Palace', 'agency_pick'],
      ['Kompas Dear Kemer', 'agency_pick'],
    ]);
    expect(two.cheapestOther).toEqual({
      price: 300,
      currency: 'USD',
      priceKgs: 26_250,
      resort: 'Antalya',
    });
    // A list with a place of another reason has nothing to tell.
    const three = await search(queryOn(38), { forAi: true, pageSize: 3 });
    expect(listed(three)[0]).toEqual(['Kompas Cheap', 'cheapest']);
    expect(three.cheapestOther).toBeUndefined();
  });

  it('keeps the budget, the stars and the resorts asked: the agency hotels only within them', async () => {
    const budget = await search(queryOn(46, { budget: { max: 1_000, currency: 'USD' } }));
    expect(listed(budget).map(([hotel]) => hotel)).toEqual([
      'Kompas Cheap',
      'Kompas Four',
      'Kompas Five',
    ]);

    const stars = await search(queryOn(46, { stars: [4] }));
    expect(listed(stars).map(([hotel]) => hotel)).not.toContain('Kompas Dear Palace');

    kompasFake.reset();
    answerAll();
    await search(queryOn(46, { resorts: ['Кемер'] }));
    expect(hotelsAsked(kompasFake)).toEqual([undefined, '1051']);
  });

  it('lists as before when the request of the agency hotels fails, and the search is not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === undefined
        ? pricesAnswer(params, PAGE)
        : { status: 503, raw: 'Service Unavailable' },
    );

    const found = await search(queryOn(54));

    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(listed(found).map(([hotel]) => hotel)).toEqual([
      'Kompas Cheap',
      'Kompas Four',
      'Kompas Five',
    ]);
    expect(found.partial).toBe(false);
    expect(found.suppliers.find((one) => one.supplier === 'kompas')).toMatchObject({
      outcome: 'ok',
      error: null,
      requests: 2,
    });
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 0, failed: 1 }]);
  });

  it('asks nothing more when the limit of requests has no room left, or the window failed', async () => {
    await search(queryOn(62), { forAi: true, pageSize: 5 }, { 'search.maxRequestsPerSearch': 2 });
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);

    kompasFake.reset();
    kompasFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });
    await search(queryOn(62));
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
  });

  it('gives the agency hotels again from the cache, and keeps the cache of the panel’s search apart', async () => {
    const query = queryOn(70);
    const cache = { 'search.cacheMinutes': 30 };
    const first = await search(query, { forAi: true, pageSize: 5 }, cache);
    kompasFake.reset();
    answerAll();

    const again = await search(query, { forAi: true, pageSize: 5 }, cache);

    expect(again.cached).toBe(true);
    expect(again.searchId).toBe(first.searchId);
    expect(priceRequests(kompasFake)).toEqual([]);
    expect(listed(again)).toContainEqual(['Kompas Dear Palace', 'agency_pick']);
    const panel = await search(query, {}, cache);
    expect(panel.cached).toBe(false);
    expect(panel.offers.map((offer) => offer.hotel)).not.toContain('Kompas Dear Palace');
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
  });

  it('does not hold the list for a slow request of the agency hotels: a failure of its own, the search not partial', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === undefined
        ? pricesAnswer(params, PAGE)
        : { ...pricesAnswer(params, DEAR), delayMs: 1_500 },
    );
    const started = performance.now();
    const found = await serviceWith({}, 2_000).search(queryOn(78), { forAi: true, pageSize: 5 });
    if (found.kind !== 'results') throw new Error('no results');
    searchIds.push(found.searchId);

    expect(performance.now() - started).toBeLessThan(1_500);
    expect(found.partial).toBe(false);
    expect(found.offers.map((offer) => offer.hotel)).not.toContain('Kompas Dear Palace');
    expect(agencyLog()).toEqual([{ supplier: 'kompas', requests: 1, offers: 0, failed: 1 }]);
  });

  it('asks nothing apart when the page of the window has every agency hotel already', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, [...PAGE, ...DEAR]));
    await search(queryOn(86));
    expect(hotelsAsked(kompasFake)).toEqual([undefined]);
  });
});
```

Run: `pnpm vitest run apps/api/src/search/search-plan.spec.ts apps/api/test/search-agency.int-spec.ts 2>&1 | grep -E "Tests |FAIL|×" | head -12`

Expected: FAIL — запроса справочника нет, ключ кэша один. Настоящий вывод: `Tests  6 failed | 33 passed (39)` — тест ключа кэша и 5 из 6 тестов `search-agency.int-spec.ts` (тест «limit / window failed» проходит и до кода: запросов справочника ещё нет).

- [ ] **Step 2: Ключ кэша и запрос отелей турфирмы**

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

edit('apps/api/src/search/search-plan.ts', [
    (r''' * The key of the cache: SHA-256 (hex) of the normalized request, its keys in a fixed order — and
 * the hotel of a search of one hotel with its windows of dates (stage 9, part 1). Two requests have
 * one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
''', r''' * The key of the cache: SHA-256 (hex) of the normalized request, its keys in a fixed order — and
 * the hotel of a search of one hotel with its windows of dates (stage 9, part 1), and whether the
 * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search). Two
 * requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
'''),
])
edit('apps/api/src/search/search.service.ts', [
    (r'''import {
  FAMILY_PARTY,
  FAMILY_ROOM,
  type PickCandidate,
''', r'''import {
  cheaperBesides,
  FAMILY_PARTY,
  FAMILY_ROOM,
  type PickCandidate,
'''),
    (r'''/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
}
''', r'''/**
 * What the request of the hotels of the agency's list of one window ended with (stage 10, part 2):
 * the offers of the hotels asked; its failure is no failure of the search.
 */
interface AgencyOutcome {
  offers: SupplierOffer[];
  error?: SupplierErrorKind;
}

/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a window at most. */
  agency: AgencyOutcome[];
}
'''),
    (r''' * price and stores the search with every offer. A complete result is reused for the same request
 * for `search.cacheMinutes`.
 */
''', r''' * price and stores the search with every offer. A complete result is reused for the same request
 * for `search.cacheMinutes`. The AI's search asks each supplier, once a window answered, for the
 * hotels of the agency's list apart, within the limit of requests (stage 10, part 2: #askAgency).
 */
'''),
    (r'''/** The cheapest offers of a hotel the AI's list is picked from (stage 9, part 3). */
''', r'''/**
 * The share of the search's deadline the request of the agency's hotels of a window may take
 * (stage 10, part 2): the window has answered — 7,5 s of 25 s; a later answer is a failure.
 */
export const AGENCY_WAIT_SHARE = 0.3;
/** The cheapest offers of a hotel the AI's list is picked from (stage 9, part 3). */
'''),
    (r'''/** The results of the AI's search with the candidates of its list (`SearchOptions.candidates`). */
export type AiSearchResults = SearchResults & { candidates?: AiCandidates };
''', r'''/**
 * The cheapest offer of a search beside an AI's list of the agency's hotels only (stage 10, part 2:
 * the model says there are cheaper ones and offers them): its price and resort, never its hotel —
 * it is not in the list.
 */
export interface CheapestOther {
  price: number;
  currency: string;
  priceKgs: number | null;
  resort: string;
}

/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2).
 */
export type AiSearchResults = SearchResults & {
  candidates?: AiCandidates;
  cheapestOther?: CheapestOther;
};
'''),
    (r'''    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,
''', r'''    @Inject(PriorityHotels)
    private readonly priority: Pick<PriorityHotels, 'marksFor'> &
      Partial<Pick<PriorityHotels, 'hotelIdsFor'>>,
'''),
    (r'''    const pageSize = options.pageSize ?? SEARCH_PAGE_SIZE;
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
    );
''', r'''    const pageSize = options.pageSize ?? SEARCH_PAGE_SIZE;
    // The AI's search asks for the hotels of the agency's list too (stage 10, part 2): a key of its
    // own in the cache — the panel's search of the same request, without them, is never reused for
    // it, nor it for the panel's.
    const agencyAsked = options.forAi === true && options.hotel === undefined;
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
    );
'''),
    (r'''    const deadline = AbortSignal.timeout(this.deadlineMs);
    const outcomes = await Promise.all(
      asked
        .slice(0, share.suppliers)
        .map((one) => this.#askSupplier(one, query, windows, spare, deadline, hotelIds.get(one))),
    );
''', r'''    const deadline = AbortSignal.timeout(this.deadlineMs);
    const searched = asked.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its window.
    const agencyIds = agencyAsked ? this.#agencyIds(query, searched) : undefined;
    const outcomes = await Promise.all(
      searched.map((one) =>
        this.#askSupplier(
          one,
          query,
          windows,
          spare,
          deadline,
          hotelIds.get(one),
          agencyIds?.then((found) => found.get(one.supplier.id)),
        ),
      ),
    );
'''),
    (r'''    for (const outcome of outcomes) {
      for (const request of outcome.requests) {
        for (const offer of request.offers) {
''', r'''    for (const outcome of outcomes) {
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike.
      for (const request of [...outcome.requests, ...outcome.agency]) {
        for (const offer of request.offers) {
'''),
    (r'''    const search = await this.store.save({
      ...(options.managerId === undefined ? {} : { managerId: options.managerId }),
''', r'''    // The requests of the agency's hotels, in numbers (stage 10, part 2): their failures are no
    // supplier's outcome.
    const agencyLog = outcomes
      .filter((outcome) => outcome.agency.length > 0)
      .map((outcome) => ({
        supplier: outcome.plan.supplier.code,
        requests: outcome.agency.length,
        offers: outcome.agency.reduce((sum, one) => sum + one.offers.length, 0),
        failed: outcome.agency.filter((one) => one.error !== undefined).length,
      }));
    const search = await this.store.save({
      ...(options.managerId === undefined ? {} : { managerId: options.managerId }),
'''),
    (r'''          busy: status.busy,
        })),
      },
      'search done',
''', r'''          busy: status.busy,
        })),
        ...(agencyLog.length === 0 ? {} : { agency: agencyLog }),
      },
      'search done',
'''),
    (r'''  /** Every window of the dates at one supplier, at once (its transport keeps them in line). */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<SupplierOutcome> {
    const requests = await Promise.all(
      windows.map((checkIn) =>
        this.#ask(plan, query, { checkIn, nights: query.nights }, spare, deadline, hotelIds),
      ),
    );
    return { plan, requests };
  }
''', r'''  /**
   * Every window of the dates at one supplier, at once (its transport keeps them in line); once a
   * window answered, the hotels of the agency's list of it apart (`agencyIds`, #askAgency).
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
  ): Promise<SupplierOutcome> {
    const asked = await Promise.all(
      windows.map(async (checkIn) => {
        const range = { checkIn, nights: query.nights };
        const window = await this.#ask(plan, query, range, spare, deadline, hotelIds);
        const agency =
          agencyIds === undefined
            ? undefined
            : await this.#askAgency(plan, query, range, window, spare, deadline, agencyIds);
        return { window, agency };
      }),
    );
    return {
      plan,
      requests: asked.map((one) => one.window),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
    };
  }

  /**
   * The hotels of the agency's list of one window at one supplier, asked apart (stage 10, part 2:
   * the page read has the cheapest hundred hotels, the agency's are dearer): only after the window
   * answered with offers — a window failed, narrowed or empty asks nothing more —, within the limit
   * of requests (none left: not asked — the windows and their repeats have it first) and the
   * deadline of the search, the cheapest price of each hotel; only the hotels asked are kept. A
   * failure is the request's own: the search goes on as if it was not asked.
   */
  async #askAgency(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    window: RequestOutcome,
    spare: { left: number },
    deadline: AbortSignal,
    agencyIds: Promise<readonly string[] | undefined>,
  ): Promise<AgencyOutcome | undefined> {
    if (window.error !== undefined || window.narrowed || window.offers.length === 0) {
      return undefined;
    }
    // The hotels the window's page has priced already need no request (their cheapest is there).
    const priced = new Set(window.offers.map((offer) => offer.hotelExternalId));
    const ids = (await agencyIds)?.filter((id) => !priced.has(id));
    if (ids === undefined || ids.length === 0 || spare.left === 0 || deadline.aborted) {
      return undefined;
    }
    spare.left -= 1;
    // The window has answered: the agency's hotels hold its list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }

  /**
   * The hotels of the agency's list each supplier of a search is asked for apart (stage 10, part 2:
   * PriorityHotels.hotelIdsFor), by the supplier's id: only a supplier that searches by hotel.
   * Unread — none: the search goes as before.
   */
  async #agencyIds(
    query: SearchQuery,
    plans: readonly SupplierPlan[],
  ): Promise<Map<string, string[]>> {
    const byHotel = plans.filter((plan) => plan.adapter.capabilities.has('hotelSearch'));
    if (byHotel.length === 0 || this.priority.hotelIdsFor === undefined) return new Map();
    try {
      return await this.priority.hotelIdsFor(
        query.country,
        byHotel.map((plan) => ({
          supplierId: plan.supplier.id,
          countryId: plan.countryId,
          resortIds: plan.resortIds,
        })),
        query.childrenAges,
      );
    } catch (error) {
      this.logger.warn(
        { err: error },
        'the agency hotels to ask were not read: the search goes without them',
      );
      return new Map();
    }
  }
'''),
    (r'''    deadline: AbortSignal,
    hotelIds?: readonly string[],
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {
''', r'''    deadline: AbortSignal,
    hotelIds?: readonly string[],
    cheapestOfHotel = false,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {
'''),
    (r'''          ...(hotelIds === undefined ? {} : { hotelIds }),
        },
        1,
''', r'''          ...(hotelIds === undefined ? {} : { hotelIds }),
          ...(cheapestOfHotel ? { cheapestOfHotel: true } : {}),
        },
        1,
'''),
    (r'''            .then((offers) => ({
              offers,
              picks: undefined,
              agencyNotes: undefined,
              choices: undefined,
              candidates: undefined,
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates } = page;
''', r'''            .then((offers) => ({
              offers,
              picks: undefined,
              agencyNotes: undefined,
              choices: undefined,
              candidates: undefined,
              cheapestOther: undefined,
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates, cheapestOther } = page;
'''),
    (r'''                hotelLink: links.get(offer.id)?.hotel ?? null,
              })),
            },
          }),
    };
  }
''', r'''                hotelLink: links.get(offer.id)?.hotel ?? null,
              })),
            },
          }),
      ...(cheapestOther === undefined
        ? {}
        : {
            cheapestOther: {
              price: cheapestOther.price,
              currency: cheapestOther.currency,
              priceKgs: cheapestOther.priceKgs,
              resort: cheapestOther.resortName,
            },
          }),
    };
  }
'''),
    (r'''   * them, and the code's list not stored — aiList stores the list shown.
   */
''', r'''   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides).
   */
'''),
    (r'''    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
  }> {
''', r'''    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
  }> {
'''),
    (r'''      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        candidates: {
''', r'''      const cheaper = cheaperBesides(all, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        candidates: {
'''),
    (r'''    return { offers, picks, agencyNotes, choices };
  }
''', r'''    const cheaper = cheaperBesides(all, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
    };
  }
'''),
    (r'''    requests: outcome.requests.reduce((sum, request) => sum + request.requests, 0),
''', r'''    // The requests of the agency's hotels were sent too (stage 10, part 2); their failures are not
    // the supplier's outcome.
    requests:
      outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length,
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/search-plan.spec.ts apps/api/test/search-agency.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts apps/api/test/priority-hotels.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  5 passed (5)`, `Tests  92 passed (92)` (старые тесты поиска и подборки этапов 9–10 не менялись); типы — код 0; Prettier и ESLint — чисто. После проверки (`fix: review of part 2 of stage 10`) в `search-agency.int-spec.ts` добавлены два теста (медленный запрос справочника не держит список; окно уже назвало цены — запроса нет), в `search.service.ts` — `AGENCY_WAIT_SHARE` и фильтр уже названных отелей: тест сначала падал (1 571 мс вместо < 1 500; `[undefined, '1050,1051']` вместо `[undefined]`), затем проходит, файл — 8 тестов.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(search): the AI's search asks the suppliers for the agency hotels apart, within the limit of requests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `cadb1ad`.

---
### Task 6: Что видит модель: `cheapest_other`; мир и сценарии `ai-eval`

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`

`search_tours`: `cheapest_other` (цена, цена в сомах, курорт — без отеля) и как о нём говорить. Мир `ai-eval`: `agencyOffers` — отели, которые находит только запрос справочника (поиск AI, не админки), с теми же фильтрами; `cheapestOther` — тем же `cheaperBesides`. Сценарии `ru-78-agency-hotels-apart` (обычная страница без отелей турфирмы, список из пяти отелей турфирмы, модель говорит «есть дешевле») и `ru-79-agency-hotels-budget` (бюджет 1 500 — отелей турфирмы в списке нет). Сценариев станет 92 при пределе 95.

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

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("import { describe, expect, it } from 'vitest';\nimport { AiTools } from './ai-tools.js';\n",
     "import { describe, expect, it } from 'vitest';\n"
     "import type { AiSearchResults } from '../search/search.service.js';\n"
     "import { AiTools } from './ai-tools.js';\n"),
    (r'''  it('tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)', async () => {
''', r'''  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {
    const advised = { ...OFFER, price: 2_529 };
    const found: AiSearchResults = {
      ...resultsOf([advised]),
      picks: { [advised.id]: 'agency_pick' },
      cheapestOther: { price: 1_435, currency: 'EUR', priceKgs: 145_000, resort: 'СТАМБУЛ' },
    };

    const result = await toolsFinding(found).call('search_tours', search, context);

    const other = result.output['cheapest_other'] as Record<string, unknown>;
    expect(Object.keys(other)).toEqual(['price', 'price_kgs', 'resort']);
    expect(other['price']).toMatch(/^1\s435 EUR$/u);
    expect(other['price_kgs']).toMatch(/^≈ 145\s000 сом$/u);
    expect(other['resort']).toBe('Стамбул');
    const plain = await toolsFinding(resultsOf([advised])).call('search_tours', search, context);
    expect(plain.output).not.toHaveProperty('cheapest_other');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'cheapest_other — в списке только отели, которые советует турфирма',
    );
    expect(description).toContain('отель не называй');
  });

  it('tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)', async () => {
'''),
])
edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    (r'''  it('sells Thailand from Almaty only in a dialogue of such routes, by any spelling (stage 9, part 3)', async () => {
''', r'''  it('finds the hotels of the agency’s own request in the AI’s search only, within the budget, with the cheapest offer beside a list of them (stage 10, part 2)', async () => {
    const world = worldOf();
    const dear = [
      {
        hotel: 'Golden Pine Belek',
        resort: 'Белек',
        stars: 5,
        room: 'Deluxe',
        meal: 'UAI',
        price: 2_529,
      },
      {
        hotel: 'Royal Cedar Belek',
        resort: 'Белек',
        stars: 5,
        room: 'Deluxe',
        meal: 'UAI',
        price: 2_866,
      },
    ];
    const note = 'турфирма советует в первую очередь; премиум';
    const dialogue = world.dialogue('found', 'same', undefined, {
      agencyOffers: dear,
      agencyHotels: Object.fromEntries(
        dear.map((hotel) => [hotel.hotel, { mark: 'first' as const, note }]),
      ),
    });
    const query = { ...QUERY, budget: undefined, stars: [4, 5] };

    const found = await world.search(query, {
      conversationId: dialogue.id,
      pageSize: 2,
      forAi: true,
    });

    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.hotel, found.picks?.[offer.id]])).toEqual([
      ['Golden Pine Belek', 'agency_pick'],
      ['Royal Cedar Belek', 'agency_pick'],
    ]);
    expect(found.cheapestOther).toEqual({
      price: 1_234,
      currency: 'USD',
      priceKgs: 107_975,
      resort: 'Кемер',
    });
    const panel = await world.search(query, { conversationId: dialogue.id, pageSize: 8 });
    if (panel.kind !== 'results') throw new Error('no results');
    expect(panel.offers.map((offer) => offer.hotel)).not.toContain('Golden Pine Belek');
    const budget = await world.search(
      { ...query, budget: { max: 1_500, currency: 'USD' } },
      { conversationId: dialogue.id, pageSize: 2, forAi: true },
    );
    if (budget.kind !== 'results') throw new Error('no results');
    expect(budget.offers.map((offer) => offer.hotel)).toEqual([
      'Sea Breeze Resort',
      'Lara Sun Club',
    ]);
    expect(budget.cheapestOther).toBeUndefined();
  });

  it('sells Thailand from Almaty only in a dialogue of such routes, by any spelling (stage 9, part 3)', async () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/eval-world.spec.ts 2>&1 | grep -E "Tests |FAIL|×" | head -8
```

Expected: FAIL — `cheapest_other` и `agencyOffers` нет. Настоящий вывод: `Tests  2 failed | 53 passed (55)` — оба новых теста.

- [ ] **Step 2: Инструмент, мир, сценарии**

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
    ("  type AiSearchResults,\n  type CandidateOffer,\n",
     "  type AiSearchResults,\n  type CandidateOffer,\n  type CheapestOther,\n"),
    (r'''/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
''', r'''/**
 * The cheapest offer of a search beside a list of the agency's hotels only (stage 10, part 2), as
 * the model reads it: the price and the resort — never the hotel, which is not in the list.
 */
const cheapestOtherView = (other: CheapestOther) => ({
  price: formatMoney(other.price, other.currency),
  price_kgs: formatKgs(other.priceKgs),
  resort: supplierCase(plain(other.resort)),
});
/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
'''),
    (r'''          ...(anyStars ? { stars_widened: true } : {}),
''', r'''          ...(anyStars ? { stars_widened: true } : {}),
          // A list of the agency's hotels only, and cheaper offers beside it (stage 10, part 2).
          ...(found.cheapestOther === undefined
            ? {}
            : { cheapest_other: cheapestOtherView(found.cheapestOther) }),
'''),
    ("room_choice null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай.',\n",
     "room_choice null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай. cheapest_other — в списке только отели, которые советует турфирма, а в поиске есть варианты дешевле: price и price_kgs — самая низкая цена, resort — курорт; одной фразой скажи, что есть варианты дешевле (от этой цены, на этом курорте), и предложи показать их; отель не называй — его нет в списке; клиент согласен — search_tours с теми же условиями и budget_max ниже цен этого списка.',\n"),
])
edit('apps/api/src/ai/eval/eval-world.ts', [
    ("import { pickCandidates } from '../../search/offer-pick.js';\n",
     "import { cheaperBesides, pickCandidates } from '../../search/offer-pick.js';\n"),
    ("interface EvalHotel {\n", "export interface EvalHotel {\n"),
    (r'''  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;
''', r'''  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;
  /**
   * The hotels of Turkey only the agency's own request finds (stage 10, part 2: the page of the
   * supplier has none of them): the AI's search has them besides the dialogue's, the panel's — not;
   * the request, the budget and the stars apply to them as to any.
   */
  agencyOffers?: readonly EvalHotel[];
'''),
    (r'''    const hotels: readonly EvalHotel[] =
      dialogue.supply !== 'found' ||
''', r'''    // The hotels the agency's own request finds (stage 10, part 2): in the AI's search only.
    const agencyOnly =
      options.forAi === true && sold !== EVAL_THAILAND_HOTELS
        ? (dialogue.more.agencyOffers ?? [])
        : [];
    const hotels: readonly EvalHotel[] =
      dialogue.supply !== 'found' ||
'''),
    (r'''        : sold
            .filter(
''', r'''        : [...sold, ...agencyOnly]
            .filter(
'''),
    (r'''    const pick =
      options.forAi === true
        ? pickCandidates(
            pickable,
            {
              limit,
              party: query.adults + query.childrenAges.length,
              starsAsked: query.stars,
              mealAsked: query.meals.length > 0,
              agencyPlaces: SETTINGS['search.priorityPlaces'].default,
              childrenAges: query.childrenAges,
            },
            Math.max(limit, SETTINGS['search.studyHotels'].default),
          )
        : undefined;
''', r'''    const pickOptions = {
      limit,
      party: query.adults + query.childrenAges.length,
      starsAsked: query.stars,
      mealAsked: query.meals.length > 0,
      agencyPlaces: SETTINGS['search.priorityPlaces'].default,
      childrenAges: query.childrenAges,
    };
    const pick =
      options.forAi === true
        ? pickCandidates(
            pickable,
            pickOptions,
            Math.max(limit, SETTINGS['search.studyHotels'].default),
          )
        : undefined;
    // The cheapest offer beside a list of the agency's hotels only (stage 10, part 2).
    const cheaper =
      pick === undefined ? undefined : cheaperBesides(pickable, pickOptions, pick.list);
'''),
    (r'''      ...(pick === undefined || options.candidates !== true
        ? {}
        : {
            candidates: {
''', r'''      ...(cheaper === undefined
        ? {}
        : {
            cheapestOther: {
              price: cheaper.stored.price,
              currency: cheaper.stored.currency,
              priceKgs: cheaper.stored.priceKgs,
              resort: cheaper.stored.resortName,
            },
          }),
      ...(pick === undefined || options.candidates !== true
        ? {}
        : {
            candidates: {
'''),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r'''  /** The hotels of the agency's list in it (stage 10, part 1); none — no hotel is. */
  agencyHotels?: EvalDialogueMore['agencyHotels'];
''', r'''  /** The hotels of the agency's list in it (stage 10, part 1); none — no hotel is. */
  agencyHotels?: EvalDialogueMore['agencyHotels'];
  /** The hotels only the agency's own request finds (stage 10, part 2); none — none. */
  agencyOffers?: EvalDialogueMore['agencyOffers'];
'''),
    (r'''/** The dialogues where the model chooses the list (stage 9, part 7): eight places, the default. */
''', r'''/**
 * The agency's hotels of the dialogues of stage 10, part 2: advised first, dearer than every hotel
 * of the page — found only by the agency's own request (the owner's dialogue of 2026-11-18: SPICE,
 * BELLIS, RIXOS PARK, PAPILLON ZEUGMA, TITANIC DELUXE LARA from 2 529 USD), made up.
 */
const AGENCY_DEAR = [
  {
    hotel: 'Golden Pine Belek',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 2_529,
  },
  {
    hotel: 'Royal Cedar Belek',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 2_866,
  },
  {
    hotel: 'Silver Dune Resort',
    resort: 'Белек',
    stars: 5,
    room: 'Superior',
    meal: 'UAI',
    price: 2_925,
  },
  {
    hotel: 'Amber Bay Palace',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 2_970,
  },
  {
    hotel: 'Coral Crown Lara',
    resort: 'Анталья',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 3_198,
  },
] as const;
const AGENCY_DEAR_MARKS = Object.fromEntries(
  AGENCY_DEAR.map((hotel) => [
    hotel.hotel,
    { mark: 'first' as const, note: 'турфирма советует в первую очередь; премиум' },
  ]),
);

/** The dialogues where the model chooses the list (stage 9, part 7): eight places, the default. */
'''),
    (r'''  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
  {
    id: 'ig-01-greeting',
''', r'''  {
    // Stage 10, part 2 (the owner's dialogue of 2026-11-18): the page of the supplier has none of
    // the agency's hotels — its own request finds them, and they fill the list of five; the reply
    // says there are cheaper ones and offers to show them, never naming the agency's list.
    id: 'ru-78-agency-hotels-apart',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'search.offersForAi': 5 },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Покажите, что есть.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/дешевл|бюджетнее|экономнее|доступнее|ниже по цене/iu],
          avoids: [/приоритет/iu, /списк\p{L}*\s+турфирм/iu, /справочник/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 2: the customer's budget is stronger than the agency's list — none of its
    // hotels dearer than the budget is listed or named.
    id: 'ru-79-agency-hotels-budget',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'search.offersForAi': 5 },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    customerAmounts: [1500],
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца, бюджет до 1500 долларов.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          avoids: [/Golden Pine|Royal Cedar|Silver Dune|Amber Bay|Coral Crown/iu],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
  {
    id: 'ig-01-greeting',
'''),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),\n",
     "        ...(scenario.agencyHotels === undefined ? {} : { agencyHotels: scenario.agencyHotels }),\n"
     "        ...(scenario.agencyOffers === undefined ? {} : { agencyOffers: scenario.agencyOffers }),\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/ && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS; сценариев 92 (≤ 95). `ru-79` — охранный: без кода части он тоже проходит; бюджет над справочником закрепляют `search-agency.int-spec.ts` и `eval-world.spec.ts`. Настоящий вывод: `Test Files  33 passed (33)`, `Tests  362 passed (362)`; типы — код 0; сценариев 92. Отступления: Prettier разбил два однострочных отеля `AGENCY_DEAR` (в плане — отформатированный текст); ESLint запретил `expect.stringMatching` в `toEqual` (`no-unsafe-assignment`) — проверка `cheapest_other` переписана через `toMatch` (в плане — новый текст).

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md
git commit -q -m "feat(ai): search_tours tells the cheapest offer beside a list of the agency hotels only; ai-eval ru-78, ru-79

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `3c06bca`.

---
### Task 7: Документы и итоговая проверка

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/06-samo-api-reference.md`, `README.md`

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

edit('docs/superpowers/plans/2026-11-17-stage-10/README.md', [
    ("настройка `search.priorityPlaces` | `stage-10-part-1` |\n",
     "настройка `search.priorityPlaces` | `stage-10-part-1` |\n"
     "| 2 | `02-priority-prices.md` | Цены отелей турфирмы отдельным запросом: поиск AI после ответа окна спрашивает поставщика `HOTELS=<id отелей справочника>` (`PriorityHotels.hotelIdsFor`, до 100 id, `PARTITION_PRICE=32`) из запаса `search.maxRequestsPerSearch`; сбой не делает поиск частичным; свой ключ кэша. Решение владельца 2026-11-18: отели турфирмы — первыми, во всех местах списка, если их хватает (`search.priorityPlaces` по умолчанию 20); список из одних отелей турфирмы называет модели самую низкую цену рядом (`cheapest_other`); сценарии `ru-78`, `ru-79` | `stage-10-part-2` |\n"),
    ("## Переносы\n",
     "### Часть 2 — цены отелей турфирмы отдельным запросом\n"
     "\n"
     "Ветка `stage-10-part-2` (автор плана — Opus 5.5, 2026-11-18; без слияния и выкладки). Миграций нет.\n"
     "\n"
     "ИТОГИ_ЧАСТИ_2\n"
     "\n"
     "## Переносы\n"),
    ("начать с этих | Координатор после выкладки (к переносу «строки с 0») |\n",
     "начать с этих | Координатор после выкладки (к переносу «строки с 0») |\n"
     "| Часть 2 | `supplier-probe`: шаг «сколько отелей справочника найдено в каталоге поставщика по направлению и сколько ответили ценами» (только числа) — не сделан, чтобы часть не разрасталась; делать по образцу `--contents` с `PriorityHotels.hotelIdsFor` и одним запросом `HOTELS` + `cheapestOfHotel` | Следующая часть этапа 10 |\n"
     "| Часть 2 | Живая проверка на сервере: запрос владельца (Турция, Бишкек, 24–31.12, 6–8 ночей, 2 + ребёнок 6 лет) — ожидается пять отелей «в первую очередь» SPICE, BELLIS, RIXOS PARK BELEK, PAPILLON ZEUGMA, TITANIC DELUXE LARA и `cheapest_other` ≈ 1 435 EUR; в журнале `search done` — `agency: [{ supplier: 'kompas', requests: 2, … }]` | Координатор после выкладки |\n"
     "| Часть 2 | Живой прогон `ai-eval` со сценариями `ru-78-agency-hotels-apart`, `ru-79-agency-hotels-budget` (сценариев 92 при пределе 95) | Следующий прогон `ai-eval` |\n"
     "| Часть 2 | `hotelIdsFor` читает все включённые отели страны у каждого поставщика на каждый поиск AI (Турция у Kompas — тысячи строк) и сопоставляет их `PriorityMatcher`. Замерить на сервере (`durationMs` поиска до и после); если заметно — кэш id по (поставщик, страна, курорты) на несколько минут | Координатор после выкладки |\n"
     "| Часть 2 | Повтор суженного окна и запрос справочника берут один запас запросов: если окно получило отказ «слишком широкий диапазон» уже после того, как другое окно потратило последний запас на справочник, окно остаётся частичным. У окон AI (≤ 31 дня) отказов 101/102/105 не встречалось; если начнутся — оставлять в запасе по одному запросу на окно | Наблюдение |\n"
     "| Часть 2 | Поиск менеджера в админке отели справочника отдельно не спрашивает (по заданию) | Вопрос владельцу, если понадобится |\n"),
])
edit('README.md', [
    ("Подборка AI (`pickOffers`): до `search.priorityPlaces` (4, не больше половины подборки) мест — причина `agency_pick`,",
     "Подборка AI (`pickOffers`): отели турфирмы — первыми, до `search.priorityPlaces` мест (по умолчанию 20 — все места подборки; этап 10, часть 2), остальные места — самые дешёвые и далее по правилам этапа 9 — причина `agency_pick`; поиск AI после ответа окна спрашивает поставщика об отелях справочника отдельным запросом по id (`PriorityHotels.hotelIdsFor`, до 100 id, из запаса `search.maxRequestsPerSearch`; сбой не делает поиск частичным); список из одних отелей турфирмы называет модели самую низкую цену рядом (`cheapest_other`, без названия отеля),"),
])
reference = Path('docs/discovery/06-samo-api-reference.md')
reference.write_text(reference.read_text() + '''
## 12. Цены отелей по списку id (этап 10, часть 2, 2026-11-18)

Живой случай владельца (Kompas, Бишкек — Турция, 24–31.12.2026, 6–8 ночей, 2 взрослых и ребёнок 6 лет; только читающие запросы при разборе на сервере):

- Обычный поиск (`PARTITION_PRICE=32`, `SORT=ASC`) — 4 страницы, 368 отелей; первая страница — 100 самых дешёвых (73 отеля Стамбула и дешёвые отели побережья). Дорогие отели (RIXOS, SPICE, TITANIC, MAXX ROYAL и т. п.) — на страницах 2–4.
- `SearchTour_PRICES` с `HOTELS=<42 id через запятую>` на те же даты и состав ответил одной страницей из 32 строк за один запрос: у 32 из 42 отелей есть цена; в строке — цена, номер, размещение, питание, наличие (`hotelAvailability`: `RRRR`, `NNNN` — без мест, такие строки поиск отбрасывает).
- Предел числа id и длины адреса в документации не указан. Наш предел — 100 id в запросе (`AGENCY_HOTELS_PER_REQUEST`): ровно страница Kompas при группировке 32; адрес длиннее примерно на 0,9 КБ (id по 5–6 цифр и `%2C`). Больше 42 id живьём не проверялось.
- Группировка: со списком id поиск отеля по датам (`find_hotel_tours`) спрашивает `PARTITION_PRICE=160` (самая дешёвая цена отеля на каждую дату), запрос отелей турфирмы — `32` (одна строка на отель за окно, `cheapestOfHotel`).
- Поставщик может прислать и другие отели — поиск оставляет только спрошенные id.
''')
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`. `ИТОГИ_ЧАСТИ_2` после полной проверки заменён текстом итогов (коммиты, числа тестов, решение владельца, отклонения) — он в карте этапа.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз), затем `pnpm build`.

Expected: код 0 или разобранные падения. Настоящий вывод: `pnpm check` — типы, ESLint, Prettier чисты; `Test Files  1 failed | 490 passed (491)`, `Tests  1 failed | 5013 passed (5014)` — упал только `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds` (1 293 мс под нагрузкой; известный); отдельно `Tests  63 passed (63)`. Сборка в `check` не дошла (после тестов) — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`. Тестов было 4 996, стало 5 014 (+18).

- [ ] **Step 3: Сверка файлов**

```bash
node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-17-stage-10/02-priority-prices.md .
```

Expected: `0 problem(s)`. Настоящий вывод: `same     apps/api/test/search-agency.int-spec.ts`, `1 files, 0 problem(s)`.

- [ ] **Step 4: Коммит плана и документов**

```bash
git add docs README.md
git commit -q -m "docs: stage 10 part 2 — the prices of the agency hotels asked apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш этого коммита — в `git log` (в нём сам план).

## Отступления при применении (сводка)

1. Задача 6: Prettier разбил два однострочных отеля `AGENCY_DEAR` в `eval-scenarios.ts`; ESLint (`no-unsafe-assignment`) запретил `expect.stringMatching` внутри `toEqual` в `ai-tools.spec.ts` — проверка `cheapest_other` через `toMatch`. В плане — исправленный текст.
2. Задача 7: `samo-prices.spec.ts › a large answer` упал под нагрузкой полного прогона (известный), отдельно прошёл; `pnpm build` запущен отдельно.
3. Остальные задачи применены без отступлений.

## Вопросы владельцу и переносы после проверки

Вопросы (кода части не меняют):

- В1. `cheapest_other` в случае владельца — Стамбул (≈ 1 435 EUR) рядом со списком побережья Антальи; это расходится с замечанием 2 владельца от 2026-11-18 («Стамбул и побережье — разный отдых, не смешивать»). Брать ли самую дешёвую цену только с курортов списка или хотя бы называть курорт явно (сейчас курорт передаётся)? Входит в следующую часть («вопрос о направлении внутри страны»).
- В2. Семья с ребёнком, все места заняты отелями турфирмы, и ни в одном изучение не нашло варианта со своим местом ребёнку, а у другого отеля турфирмы за пределами списка он есть: правило части 7 «вариант со своим местом ребёнку обязателен» молча не действует (обязательных больше, чем мест, уходит список кода). Ставить ли такой отель вместо самого дорогого в списке?
- В3. Правило модели «клиент согласен — `search_tours` с `budget_max` ниже цен списка» подставляет бюджет, которого клиент не называл; в следующих поисках диалога модель может его оставить. Устраивает ли, или нужен отдельный признак «показать без отелей турфирмы»?

Переносы (в карте этапа, «Переносы»):

- Запрос справочника читает только первую страницу ответа: размер страницы Crystal Bay неизвестен, при числе id больше страницы дорогие отели второй страницы теряются молча. В `supplier-probe` записать число страниц ответа `HOTELS`, при `pages > 1` — сократить предел id поставщика.
- Поиск AI, у которого упал запрос справочника, сохраняется как полный, и `search.cacheMinutes` отдаёт его из кэша без отелей турфирмы. Если на сервере сбои справочника будут частыми — не кэшировать такой поиск (наблюдение после выкладки).
