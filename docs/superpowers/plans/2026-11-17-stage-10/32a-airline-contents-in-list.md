# Этап 10, часть 32a — авиакомпания и состав тура в списке

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов, который видит клиент: после неё — одна итоговая проверка (opus). Полный `pnpm check` в этой пачке не запускается (решение владельца: одна выкладка в конце пачки, `pnpm check` — у координатора на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, задача 2, разделы А (авиакомпания) и Б (состав тура). Часть 32 разбита координатором на 32a (А, Б — эта), 32b (вид сообщений в Instagram, резка списка, паузы, знак «- ») и 32c (первое сообщение до списка). Разбор и решения всех трёх — заметки автора (`part32-notes.md`, у координатора). Voyager не трогается.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-32a` от `main` `b08d6af9` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено в коде (`main` `b08d6af9`)

1. Список рейсов читает только список гостиниц (`AiTools.#showList` → `OfferContents.listFlights`): одна группа `flightsKeyOf` (поставщик, город, тур, день, ночи, время) — та, где вариантов больше; один запрос `FreightMonitor_FREIGHTSBYPACKET`, ожидание 4 с (`LIST_FLIGHTS_WAIT_MS`). Списки `get_hotel_variants` и `find_hotel_tours` рейсов не читают. Поэтому у Crystal Bay (2 варианта из 5) рейсы не запрашивались (п. 3 задачи).
2. Авиакомпания списка — `airlineOf(tour)` (только скобки в конце названия) или авиакомпания рейсов группы. Форму «а/к Air Astana GDS» `airlineOf` не разбирает; модель названия тура не получает ни у кандидатов (`candidateView`), ни у вариантов списка.
3. Состав тура (`SearchTour_PACKET`) читается только в `get_offer_details` (`getOfferContents`, три запроса). Строки «В стоимость входит: …» в списке — из настройки `ai.packageIncludes` (`listTextsOf`: `packageLines` у WhatsApp, `packageShort` у Instagram), одна на все варианты; она же — `includes` в `get_offer_details`, когда состава нет (`#packageForAi`).

## Решения автора

1. **Авиакомпания — определяет модель, проверяет код.** Модель получает у кандидатов и у вариантов списка `tour` — название тура поставщика как есть, у вариантов списка — `flight_airlines` (авиакомпании прочитанных рейсов, без номеров и времени). У `choose_offers` новое поле `airlines` — `[{ label, airline }]` или null: модель сама решает, названа ли в `tour` авиакомпания, в любой записи («(GDS: Flydubai)», «(Air Arabia)», «а/к Air Astana GDS», «SCAT», «рейсы FlyDubai»), служебные слова и примечания авиакомпанией не считает (правило — в описании поля). Код принимает её, только если буквы её названия есть в названии тура этого кандидата (`airlineNamedIn`: без регистра и пробелов) — выдумать нельзя; принятая идёт в список первой, затем подсказка кода (`airlineOf`, теперь и «а/к X …» без «GDS», «block», «Regular», «Charter», «+1» и примечания в скобках), затем авиакомпания рейсов. Лишнего хода модели нет: `choose_offers` она вызывает и так. Списки без выбора модели (код составил сразу, варианты одного отеля, даты отеля) — подсказка кода и рейсы. Модель старого входа (без поля) работает: недостающее поле `airlines` код считает null (`ToolSpec.lateFields`; строгий режим требует поле, но тесты и сценарии пишут вход без него).
2. **Рейсы и состав — до показа списка, по каждой группе.** `OfferContents.listFacts`: рейсы — один запрос на каждую группу `flightsKeyOf` списка (не больше `LIST_FLIGHT_GROUPS_MAX` = 4, сначала большие), состав — один запрос `SearchTour_PACKET` на каждый вариант (не больше `LIST_PACKAGES_MAX` = 8; в пакете строка отеля и, у Kompas, трансфер до него — состав разных отелей одного тура не считается одинаковым без данных), всё одновременно, ожидание — те же 4 с; уже прочитанное (`get_offer_details`, прежний список, кэш 10 минут) — без запроса; сбой — 60 с без повтора, как у рейсов. Нет ответа в срок или сбой — у варианта нет данных, список не ждёт дольше и уходит без строки. Новый метод адаптера `getOfferPackage` (SAMO: `SearchTour_PACKET` по `CATCLAIM`). Все три вида списка (`hotels`, `variants`, `hotel_dates`) читают одно и то же; у списка гостиниц — только когда поиск оставил запрос предела (`setup.flights.ask`, как раньше).
3. **Оценка.** Пхукет из Алматы, 5 вариантов, 2–3 группы (тур + дата): до списка 7–8 запросов (5 составов + 2–3 рейса; было 1), одновременно (`search.supplierConcurrency` 8); один запрос по замерам части 31 — 0,35–5,4 с, значит около 2–4 с, не больше 4 с ожидания (было до 4 с на один запрос рейсов). Даты отеля (`find_hotel_tours`) — до 12 запросов (8 составов + 4 группы).
4. **Состав в списке.** Названия — кодом по типам строк пакета (`includesWords`): «перелёт», «групповой трансфер» / «индивидуальный трансфер» / «трансфер», «страховка», «экскурсия», «проживание»; туркод и прочие служебные строки не показываются. Одинаковый у всех вариантов (и у всех есть) — одна строка под списком «✅ Во все варианты входит: …»; иначе — «✅ входит: …» у каждого варианта с данными; нет данных — строки нет. Модель получает `includes` (список слов или null) и правило в описании `search_tours`: null — о трансфере и страховке скажи, что уточнит менеджер.
5. **`ai.packageIncludes` удалена совсем** (контракт, админка, тексты списка, `includes` модели): она больше не источник состава, а строка о ценах — своя настройка `ai.listPriceLine`. Значение, сохранённое в базе, сервис пропускает (неизвестный ключ, `settings.service.ts`), миграция не нужна. `get_offer_details` без данных поставщика о составе даёт в `includes` только перелёт и проживание по виду пакета и «трансфер и страховку уточнит менеджер».
6. **Шапка списка.** Вместо «В стоимость входит:» + «✈️ авиаперелёт (…)» + строк настройки — «✈️ Air Astana, эконом», когда авиакомпания (и класс) общие; разные — у каждого варианта своей строкой, как было. В нынешнем виде Instagram — та же строка вторым рядом шапки, строка состава — в последнем блоке перед строкой о ценах (новый блочный вид — часть 32b).
7. **Регулярный рейс** (`regular_flight`): время вылета в списке не пишется (условный рейс поставщика), авиакомпания — пишется.
8. **Не делается (в «Переносы»):** параметр `search_tours` «регулярный рейс / авиакомпания по просьбе клиента» (перенос части 31); миграция текстов не нужна — правила в описаниях инструментов.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `db:check`, `pnpm build`, `e2e-smoke.sh` (затронута админка).
2. Живая модель и поставщики не используются.
3. Новые тексты бота (то, что уходит клиенту, описания инструментов) — без «—» и «–» в новых местах; подписи админки — как соседние.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/32a-airline-contents-in-list.md`, рабочая папка — корень ветки.

---

### Task 1: Слова состава, авиакомпания «а/к …», проверка авиакомпании модели

**Files:**
- Create: `apps/api/src/ai/list-includes.ts`, `apps/api/src/ai/list-facts.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts` (`airlineOf`), `apps/api/src/ai/airlines.ts` (`airlineNamedIn`)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/list-facts.spec.ts`:

```ts
import type { PackageItem } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { airlineNamedIn } from './airlines.js';
import { allIncludeLine, commonIncludes, includesLine, includesWords } from './list-includes.js';
import { airlineOf } from './offer-list.js';

const line = (kind: PackageItem['kind'], name: string): PackageItem => ({
  kind,
  name,
  dateFrom: null,
  dateTo: null,
  url: null,
  stopped: false,
});

/** Kompas, «TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS» (25.11). */
const KOMPAS = [
  line('flight', 'Алматы -> Пхукет, ECONOM'),
  line('transfer', 'Трансфер: Th: Group: A/P Phuket - Hotel Phuket.'),
  line('hotel', 'Ramada By Wyndham Phuket Deevana'),
  line('insurance', 'Таиланд, Thailand Халык - OCT'),
  line('excursion', 'Экскурсии: TH: Discovery Tour'),
  line('fee', 'Туркод'),
  line('transfer', 'Трансфер: Th: Group: Hotel Phuket - A/P Phuket.'),
  line('flight', 'Пхукет -> Алматы, ECONOM'),
];
/** Crystal Bay, «Almaty Phuket Regular» (25.11): the flight there, the hotel, the flight back. */
const CRYSTAL_BAY = [
  line('flight', 'GDS TUDA -> GDS OBRATNO'),
  line('hotel', 'Ramada By Wyndham Phuket Deevana'),
  line('flight', 'GDS OBRATNO -> GDS TUDA'),
];

describe('what a tour includes, in a customer’s words (stage 10, part 32a)', () => {
  it('names the kinds of the lines of the package in one order, the tour code left out', () => {
    expect(includesWords(KOMPAS)).toEqual([
      'перелёт',
      'групповой трансфер',
      'страховка',
      'экскурсия',
      'проживание',
    ]);
    expect(includesWords(CRYSTAL_BAY)).toEqual(['перелёт', 'проживание']);
    expect(includesWords([line('transfer', 'Трансфер: TR: Ind: a/p AYT - hotel')])).toEqual([
      'индивидуальный трансфер',
    ]);
    expect(includesWords([line('transfer', 'Трансфер аэропорт - отель')])).toEqual(['трансфер']);
  });

  it('says nothing when the supplier said nothing or only its service lines', () => {
    expect(includesWords(null)).toBeNull();
    expect(includesWords(undefined)).toBeNull();
    expect(includesWords([])).toBeNull();
    expect(includesWords([line('fee', 'Туркод'), line('service', 'Виза: Египет')])).toBeNull();
  });

  it('writes a line of a variant and a line of the whole list', () => {
    expect(includesLine(['перелёт', 'проживание'])).toBe('✅ входит: перелёт, проживание');
    expect(allIncludeLine(['перелёт', 'проживание'])).toBe(
      '✅ Во все варианты входит: перелёт, проживание',
    );
  });

  it('finds the words every variant has, the same; none when one has none or they differ', () => {
    const one = ['перелёт', 'проживание'];
    expect(commonIncludes(['a', 'b'], { a: one, b: [...one] })).toEqual(one);
    expect(commonIncludes(['a', 'b'], { a: one })).toBeUndefined();
    expect(commonIncludes(['a', 'b'], { a: one, b: ['перелёт'] })).toBeUndefined();
    expect(commonIncludes(['a'], undefined)).toBeUndefined();
    expect(commonIncludes([], {})).toBeUndefined();
  });
});

describe('the airline a tour names (stage 10, part 32a: the names of the task, all live)', () => {
  it('reads it after «а/к», without the kind of the flight and a note in brackets', () => {
    expect(
      airlineOf('TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS'),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      ),
    ).toBe('Sunday Airlines');
    expect(
      airlineOf('TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block'),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)',
      ),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок) а/к Air Astana GDS +1',
      ),
    ).toBe('Air Astana');
  });

  it('leaves out a note after a dash or a comma, and a kind of a flight alone', () => {
    expect(airlineOf('TH: Пхукет а/к Air Astana - раннее заселение')).toBe('Air Astana');
    expect(airlineOf('TH: а/к Air Astana GDS, Fix')).toBe('Air Astana');
    expect(airlineOf('TH: Пхукет а/к GDS')).toBeUndefined();
  });

  it('keeps the forms of before and names none where the tour names none', () => {
    expect(airlineOf('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Air Arabia');
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(airlineOf('Almaty Phuket Regular')).toBeUndefined();
    expect(airlineOf('VN: Фукуок из Бишкека (BLOCK)')).toBeUndefined();
  });
});

describe('the airline the model names for a variant (stage 10, part 32a)', () => {
  it('is taken when the tour or its flights name it, in any spelling', () => {
    const tour = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
    expect(airlineNamedIn('Air Astana', [tour])).toBe('Air Astana');
    expect(airlineNamedIn('air astana', [tour])).toBe('Air Astana');
    expect(airlineNamedIn('Air Astana', ['UZ: Ташкент из Алматы (Soft Block: AirAstana)'])).toBe(
      'Air Astana',
    );
    expect(airlineNamedIn('SCAT', ['HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение'])).toBe(
      'SCAT',
    );
    expect(airlineNamedIn('Air Astana', ['Almaty Phuket Regular', 'AIR ASTANA'])).toBe(
      'Air Astana',
    );
  });

  it('is not taken when it is not a known airline: a service word, a resort, a city, a note', () => {
    const tour =
      'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)';
    for (const word of ['Charter', 'Air', 'Пхукет', 'Алматы', 'business class', 'my seat']) {
      expect(airlineNamedIn(word, [tour])).toBeUndefined();
    }
    for (const word of ['Regular', 'Phuket', 'Almaty']) {
      expect(airlineNamedIn(word, ['Almaty Phuket Regular'])).toBeUndefined();
    }
  });

  it('leaves an unknown airline of the tour to the code: the list shows it all the same', () => {
    const tour =
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block';
    expect(airlineNamedIn('Sunday Airlines', [tour])).toBeUndefined();
    expect(airlineOf(tour)).toBe('Sunday Airlines');
  });

  it('is not taken when nothing of the variant names it, or it is too short to tell', () => {
    expect(airlineNamedIn('Air Astana', ['Almaty Phuket Regular'])).toBeUndefined();
    expect(airlineNamedIn('Flydubai', ['AE: Шарджа из Бишкека (Air Arabia)'])).toBeUndefined();
    expect(airlineNamedIn('KC', ['KC 563'])).toBeUndefined();
    expect(airlineNamedIn('  ', ['Air Astana'])).toBeUndefined();
    expect(airlineNamedIn('Air Astana', [null, undefined])).toBeUndefined();
  });
});
```

Применение: `node $T/apply-step.mjs $P 1 1 .`

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/list-facts.spec.ts 2>&1 | grep -E "Test Files |Tests |Error" | head -3
```

Expected: нет модуля `list-includes.js`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/list-includes.ts`:

```ts
import type { PackageItem } from '@amin/contracts';

/*
 * What a tour includes, as the list of the customer says it (stage 10, part 32a: the owner,
 * 2026-11-25 — «отправлять только корректные данные»): the words of the kinds of the lines of the
 * supplier's package of the offer (`SearchTour_PACKET`), never a text of the settings. The tour
 * code and the other lines of the supplier's service are not told.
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

/** «✅ Во все варианты входит: …»: the line under a list whose variants all include the same. */
export const allIncludeLine = (words: readonly string[]): string =>
  `✅ Во все варианты входит: ${words.join(', ')}`;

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

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const text = plain(tour, 200);
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
```

Стало:

```ts
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const text = plain(tour, 200);
  // «… а/к Air Astana GDS» (stage 10, part 32a): before the brackets — a note may end the name.
  if (AIRLINE_MARK.test(text)) return airlineAfterMark(text);
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The airline of an offer of a list (stage 10, part 24): of its tour (airlineOf), else of the
 * flights of the list read (`OfferListInput.airlines`).
 */
function airlineOfOffer(
  input: Pick<OfferListInput, 'airlines'>,
  offer: Pick<ListedOffer, 'id'>,
  tour: string | undefined,
): string | undefined {
  return airlineOf(tour) ?? input.airlines?.[offer.id];
}
```

Стало:

```ts
/** «а/к» (авиакомпания) in the name of a tour of Kompas (stage 10, part 32a). */
const AIRLINE_MARK = /(?:^|[\s(])а\s*\/\s*к\s/iu;
/** «а/к X», a note in brackets after it left out. */
const AFTER_MARK = /(?:^|[\s(])а\s*\/\s*к\s+([^(),]+?)\s*(?:[(,].*|\s[-–—]\s.*)?$/iu;
/** The kind of a flight at the end of the name of an airline: «GDS», «block», «Charter», «+1». */
const FLIGHT_KIND_TAIL = /(?:^|\s+)(?:gds|block|regular|charter|soft\s+block|fix|\+\s*\d+)\s*$/iu;

/**
 * The airline a tour names after «а/к» (stage 10, part 32a: «а/к Air Astana GDS», «а/к Sunday
 * Airlines block», «а/к Air Astana Charter (my seat, business class)»): the name without the kind
 * of the flight at its end and the note in brackets; the known name it is, else as written (a
 * short name of capitals is its own); undefined — no Latin letter in it.
 */
function airlineAfterMark(text: string): string | undefined {
  let name = AFTER_MARK.exec(text)?.[1]?.trim() ?? '';
  for (let before = ''; before !== name;) {
    before = name;
    name = name.replace(FLIGHT_KIND_TAIL, '').trim();
  }
  if (name.length < 2 || !/[A-Za-z]/u.test(name)) return undefined;
  return knownAirline(name) ?? (/^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name));
}

/**
 * The airline of an offer of a list (stage 10, part 24): the one the code decided for it
 * (`OfferListInput.airlines`: the model's, checked, else the flights' — stage 10, part 32a), else
 * of its tour (airlineOf).
 */
function airlineOfOffer(
  input: Pick<OfferListInput, 'airlines'>,
  offer: Pick<ListedOffer, 'id'>,
  tour: string | undefined,
): string | undefined {
  return input.airlines?.[offer.id] ?? airlineOf(tour);
}
```

#### Правка `apps/api/src/ai/airlines.ts`

Было:

```ts
/** Remembers the names of the airlines of the flights read (knownAirline compares with them). */
```

Стало:

```ts
/** The fewest letters of a name of an airline the model names that the code checks (stage 10, part 32a). */
const NAMED_MIN_LETTERS = 3;

/**
 * The airline the model named for a variant (stage 10, part 32a: `choose_offers.airlines`) when
 * the name of its tour or its flights (`texts`) name it: its letters and digits, without the case
 * and the spaces, within those of one of `texts` («AirAstana» of «(Soft Block: AirAstana)»); the
 * known name it is (KNOWN_AIRLINES or a name of the flights remembered); undefined — named nowhere,
 * or not a known airline: «Charter», «Phuket», «business class» never.
 */
export function airlineNamedIn(
  airline: string,
  texts: readonly (string | null | undefined)[],
): string | undefined {
  const name = plain(airline, 60);
  const own = squashed(wordsOf(name));
  if (own.length < NAMED_MIN_LETTERS) return undefined;
  const named = texts.some(
    (text) =>
      text !== null && text !== undefined && squashed(wordsOf(plain(text, 300))).includes(own),
  );
  return named ? knownAirline(name) : undefined;
}

/** Remembers the names of the airlines of the flights read (knownAirline compares with them). */
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/list-facts.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/airlines.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the words of what a tour includes, the airline after «а/к», the model's airline checked

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---
### Task 2: Рейсы каждой группы и состав каждого варианта списка — `OfferContents.listFacts`, `getOfferPackage`

**Files:**
- Create: `apps/api/src/search/offer-list-facts.spec.ts`, `apps/api/test/samo-adapter-offer-package.int-spec.ts`
- Modify: `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/src/search/offer-contents.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/offer-list-facts.spec.ts`:

```ts
import type { PackageItem } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierContentsQuery,
  SupplierOfferContents,
  SupplierOfferFlights,
  SupplierPackageItem,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  type FlightsOffer,
  LIST_FLIGHT_GROUPS_MAX,
  LIST_PACKAGES_MAX,
  OFFER_CONTENTS_RETRY_MS,
  OFFER_CONTENTS_TTL_MS,
  OfferContents,
} from './offer-contents.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

/** An offer of a list: the tour 8534 from Almaty on the 22nd for 7 nights, unless told. */
const offerOf = (n: number, tour = '8534', checkIn = '2026-12-22'): FlightsOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'USD',
  fxRate: null,
  request: { currencyId: '2', departureId: '9', tourKey: tour },
  raw: { currencyId: '2', checkOut: '2026-12-29' },
  checkIn,
  nights: 7,
});

const FLIGHTS: SupplierOfferFlights = {
  there: [
    {
      date: '2026-12-22',
      number: 'KC 563',
      airline: 'Air Astana',
      departure: { town: 'Алматы', code: 'ALA', time: '00:30' },
      arrival: { town: 'Пхукет', code: 'HKT', time: '09:30' },
      arrivalDayShift: 0,
      seats: 'request',
    },
  ],
  back: null,
};
const PACKAGE: SupplierPackageItem[] = [
  { kind: 'flight', name: 'Алматы -> Пхукет, ECONOM', stopped: false },
  { kind: 'hotel', name: 'RAMADA PHUKET DEEVANA 4*', stopped: false },
];
const CONTENTS: SupplierOfferContents = {
  items: [{ kind: 'insurance', name: 'Таиланд, Thailand Халык - OCT', stopped: false }],
  there: null,
  back: null,
  extras: null,
  failed: 0,
};

/** The service over one supplier; `flights` and `packages` — what its adapter was asked. */
function serviceWith(answers: {
  flights?: () => Promise<SupplierOfferFlights | null>;
  packages?: (query: SupplierContentsQuery) => Promise<SupplierPackageItem[] | null>;
}) {
  const flights: string[] = [];
  const packages: string[] = [];
  const adapter = {
    capabilities: new Set(['offerContents']),
    getOfferContents: () => Promise.resolve(CONTENTS),
    getOfferFlights: (query: SupplierContentsQuery) => {
      flights.push(query.externalId);
      return answers.flights?.() ?? Promise.resolve(FLIGHTS);
    },
    getOfferPackage: (query: SupplierContentsQuery) => {
      packages.push(query.externalId);
      return answers.packages?.(query) ?? Promise.resolve(PACKAGE);
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const warned: Record<string, unknown>[] = [];
  const service = new OfferContents(suppliers, { warn: (fields) => warned.push(fields) });
  return { service, flights, packages, warned };
}

const kinds = (items: readonly PackageItem[] | undefined) => items?.map((item) => item.kind);

describe('what a list is made of, read before it is shown (stage 10, part 32a)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the flights of every group of the list, the biggest first, and the package of every offer, at once', async () => {
    const { service, flights, packages } = serviceWith({});
    const crystal = offerOf(3, '271', '2027-01-26');
    const list = [offerOf(1, '8534', '2027-01-07'), crystal, offerOf(2, '8534', '2027-01-07')];

    const facts = await service.listFacts(list, 1_000, { ask: true });

    expect(flights).toEqual(['0x1', '0x3']);
    expect(packages).toEqual(['0x1', '0x3', '0x2']);
    expect(facts.groups.map((group) => group.offerIds)).toEqual([
      [list[0]!.id, list[2]!.id],
      [crystal.id],
    ]);
    expect(facts.groups[1]).toMatchObject({ checkIn: '2027-01-26', checkOut: '2026-12-29' });
    expect(facts.groups[0]?.flights.there?.[0]?.airline).toBe('Air Astana');
    expect(kinds(facts.items.get(crystal.id))).toEqual(['flight', 'hotel']);
  });

  it('asks LIST_FLIGHT_GROUPS_MAX groups and LIST_PACKAGES_MAX packages at most', async () => {
    const { service, flights, packages } = serviceWith({});
    const list = Array.from({ length: 10 }, (_, at) =>
      offerOf(at + 1, '8534', `2027-01-${String(at + 1).padStart(2, '0')}`),
    );

    const facts = await service.listFacts(list, 1_000, { ask: true });

    expect(flights).toHaveLength(LIST_FLIGHT_GROUPS_MAX);
    expect(packages).toHaveLength(LIST_PACKAGES_MAX);
    expect(facts.items.size).toBe(LIST_PACKAGES_MAX);
    expect(facts.items.has(list[9]!.id)).toBe(false);
  });

  it('takes the package of contents already read and keeps a package 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { service, packages } = serviceWith({});
    const read = offerOf(1);
    const other = offerOf(2);
    await service.forOffer(read, 1_000);

    const first = await service.listFacts([read, other], 1_000, { ask: true });
    const again = await service.listFacts([read, other], 1_000, { ask: true });
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_TTL_MS + 1);
    await service.listFacts([other], 1_000, { ask: true });

    expect(packages).toEqual(['0x2', '0x2']);
    expect(kinds(first.items.get(read.id))).toEqual(['insurance']);
    expect(kinds(again.items.get(other.id))).toEqual(['flight', 'hotel']);
  });

  it('asks nothing when it may not: only what is known', async () => {
    const { service, flights, packages } = serviceWith({});

    const facts = await service.listFacts([offerOf(1)], 1_000, { ask: false });

    expect(flights).toEqual([]);
    expect(packages).toEqual([]);
    expect(facts).toEqual({ groups: [], items: new Map() });
  });

  it('remembers a failure a minute: no package, its code logged, the lists of that minute do not ask again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let fail: 'null' | 'throw' = 'null';
    const { service, packages, warned } = serviceWith({
      packages: () => (fail === 'null' ? Promise.resolve(null) : Promise.reject(new Error('boom'))),
    });
    const one = offerOf(1);

    expect((await service.listFacts([one], 1_000, { ask: true })).items.size).toBe(0);
    await service.listFacts([one], 1_000, { ask: true });
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    fail = 'throw';
    expect((await service.listFacts([one], 1_000, { ask: true })).items.size).toBe(0);

    expect(packages).toEqual(['0x1', '0x1']);
    expect(warned).toEqual([
      { offerId: one.id, code: 'failed' },
      { offerId: one.id, code: 'internal' },
    ]);
  });

  it('waits the time of a list at most; a package that comes later is kept for the next list', async () => {
    let answered: (items: SupplierPackageItem[]) => void = () => undefined;
    const { service, packages } = serviceWith({
      packages: () => new Promise((resolve) => (answered = resolve)),
    });
    const one = offerOf(1);

    expect((await service.listFacts([one], 10, { ask: true })).items.size).toBe(0);
    answered(PACKAGE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const later = await service.listFacts([one], 10, { ask: true });

    expect(packages).toEqual(['0x1']);
    expect(kinds(later.items.get(one.id))).toEqual(['flight', 'hotel']);
  });
});
```

Создайте `apps/api/test/samo-adapter-offer-package.int-spec.ts`:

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
const TOKEN = 'fakeSamoTokenOfferPackage0123456789';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as unknown;
/** The id of the live price of the block tour of Phuket: its CATCLAIM. */
const ID = (
  (read('kompas.block-almaty-phuket.price.json') as Record<string, unknown>)['price'] as {
    id: string;
  }
).id;

describe('SamoAdapter: the package of an offer alone, one request (stage 10, part 32a)', () => {
  let fake: FakeSamoServer;
  const failures: SupplierFailure[] = [];
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger: silent,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
        onFailure: (failure) => failures.push(failure),
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    failures.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks SearchTour_PACKET only, by CATCLAIM, and reads the lines of the package', async () => {
    fake.reply('SearchTour_PACKET', {
      json: read('kompas.block-almaty-phuket.SearchTour_PACKET.json'),
    });

    const items = await adapter.getOfferPackage({ externalId: ID });

    expect(fake.requests.map((request) => [request.action, request.params['CATCLAIM']])).toEqual([
      ['SearchTour_PACKET', ID],
    ]);
    expect(items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
  });

  it('gives null when the request fails, and the failure goes to the log of the supplier', async () => {
    fake.reply('SearchTour_PACKET', { status: 503, json: { error: 'Service Unavailable' } });

    expect(await adapter.getOfferPackage({ externalId: ID })).toBeNull();
    expect(failures.map((failure) => [failure.action, failure.code])).toEqual([
      ['SearchTour_PACKET', 'unavailable'],
    ]);
  });

  it('refuses an id that cannot be a price before any request', async () => {
    await expect(adapter.getOfferPackage({ externalId: ' ' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});
```

Применение: `node $T/apply-step.mjs $P 2 1 .`

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/search/offer-list-facts.spec.ts apps/api/test/samo-adapter-offer-package.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: оба падают (нет `listFacts`, `getOfferPackage`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  getOfferFlights?(
    query: SupplierContentsQuery,
    options?: SupplierCallOptions,
  ): Promise<SupplierOfferFlights | null>;
}
```

Стало:

```ts
  getOfferFlights?(
    query: SupplierContentsQuery,
    options?: SupplierCallOptions,
  ): Promise<SupplierOfferFlights | null>;

  /**
   * `offerContents` too (stage 10, part 32a): the lines of the package of an offer alone, one
   * request — what each variant of an AI's list includes, read before the list is shown; null when
   * it failed or said nothing readable (logged as any failure). A call the caller cancelled rejects
   * with its reason.
   */
  getOfferPackage?(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierPackageItem[] | null>;
}
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  type SupplierOfferFlights,
  type SupplierOfferSnapshot,
```

Стало:

```ts
  type SupplierOfferFlights,
  type SupplierOfferSnapshot,
  type SupplierPackageItem,
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
    return flights ?? null;
  }
```

Стало:

```ts
    return flights ?? null;
  }

  /**
   * The lines of the package of an offer alone (stage 10, part 32a): `SearchTour_PACKET` by the id
   * of the price — what each variant of an AI's list includes, read before it is shown; null when
   * it failed or said nothing readable. An id that cannot be a price is refused before any request.
   */
  async getOfferPackage(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options: SupplierCallOptions = {},
  ): Promise<SupplierPackageItem[] | null> {
    options.signal?.throwIfAborted();
    const id = query.externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PACKET',
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const items = await this.#optional('SearchTour_PACKET', { CATCLAIM: id }, options, (value) =>
      readPackage(value, reveals),
    );
    return items ?? null;
  }
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export const LIST_FLIGHTS_WAIT_MS = 4_000;
```

Стало:

```ts
export const LIST_FLIGHTS_WAIT_MS = 4_000;
/**
 * The groups of the offers of a list (flightsKeyOf) whose flights are asked at most, the biggest
 * first (stage 10, part 32a: every group, not only the biggest — the flights of Crystal Bay, two of
 * five, were never asked).
 */
export const LIST_FLIGHT_GROUPS_MAX = 4;
/**
 * The offers of a list whose package is asked at most, a request each (stage 10, part 32a): the
 * package has the line of the hotel and, at Kompas, the transfer to it — two hotels of one tour
 * are not known to include the same without it.
 */
export const LIST_PACKAGES_MAX = 8;
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
const NOTHING = { items: null, there: null, back: null, extras: null } as const;
```

Стало:

```ts
/**
 * What the code reads of the offers of an AI's list before it is shown (stage 10, part 32a): the
 * flights of each group known, the biggest first, and the lines of the package of each offer known,
 * by its id; an offer of no group or package known has none.
 */
export interface ListFacts {
  groups: ListFlights[];
  items: ReadonlyMap<string, PackageItem[]>;
}

const NOTHING = { items: null, there: null, back: null, extras: null } as const;
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
  /** Requests of flights under way, by flightsKeyOf. */
  readonly #flightsLoading = new Map<string, Promise<OfferFlights | null>>();
```

Стало:

```ts
  /** Requests of flights under way, by flightsKeyOf. */
  readonly #flightsLoading = new Map<string, Promise<OfferFlights | null>>();
  /** The packages of the offers of the lists, by the id of the offer (stage 10, part 32a). */
  readonly #packages = new Map<string, { until: number; value: PackageItem[] }>();
  /** Until when a failed request of a package is not repeated, by the id of the offer. */
  readonly #packagesFailed = new Map<string, number>();
  /** Requests of packages under way, by the id of the offer. */
  readonly #packagesLoading = new Map<string, Promise<PackageItem[] | null>>();
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
    if (best === undefined) return undefined;
    const [key, group] = best;
    const first = group[0]!;
    const failedUntil = this.#flightsFailed.get(key);
    const flights =
      this.#knownFlights(key, group) ??
      (options.ask && !(failedUntil !== undefined && failedUntil > Date.now())
        ? await this.#flightsOf(key, first, waitMs)
        : undefined);
    if (flights === undefined) return undefined;
    return {
      offerIds: group.map((offer) => offer.id),
      flights,
      checkIn: first.checkIn,
      checkOut: readOfferRaw(first.raw).checkOut ?? addDays(first.checkIn, first.nights),
    };
  }
```

Стало:

```ts
    if (best === undefined) return undefined;
    const [key, group] = best;
    return this.#groupFlights(key, group, waitMs, options.ask);
  }

  /**
   * What an AI's list is made of, read before it is shown (stage 10, part 32a): the flights of each
   * group of `offers` (flightsKeyOf; LIST_FLIGHT_GROUPS_MAX at most, the biggest first — a request
   * each) and the package of each offer (LIST_PACKAGES_MAX at most — a request each), all at once:
   * from what is known (the contents of an offer read, the flights and the packages kept), else —
   * `ask` — of the supplier, waited for `waitMs` at most. A failure or no answer in time — none of
   * it, and the list does not wait longer; a request goes on and keeps its answer for the next.
   */
  async listFacts(
    offers: readonly FlightsOffer[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFacts> {
    const byKey = new Map<string, FlightsOffer[]>();
    for (const offer of offers) {
      const key = flightsKeyOf(offer);
      if (key !== undefined) byKey.set(key, [...(byKey.get(key) ?? []), offer]);
    }
    // The biggest first; of the same size — in the order of the list (a stable sort).
    const groups = [...byKey]
      .sort((one, two) => two[1].length - one[1].length)
      .slice(0, LIST_FLIGHT_GROUPS_MAX);
    const [flights, packages] = await Promise.all([
      Promise.all(
        groups.map(([key, group]) => this.#groupFlights(key, group, waitMs, options.ask)),
      ),
      Promise.all(
        offers
          .slice(0, LIST_PACKAGES_MAX)
          .map(
            async (offer) => [offer.id, await this.#packageOf(offer, waitMs, options.ask)] as const,
          ),
      ),
    ]);
    const items = new Map<string, PackageItem[]>();
    for (const [id, package_] of packages) if (package_ !== undefined) items.set(id, package_);
    return { groups: flights.filter((one) => one !== undefined), items };
  }

  /** The flights of one group of a list: known, else — `ask` — one request, waited `waitMs`. */
  async #groupFlights(
    key: string,
    group: readonly FlightsOffer[],
    waitMs: number,
    ask: boolean,
  ): Promise<ListFlights | undefined> {
    const first = group[0]!;
    const failedUntil = this.#flightsFailed.get(key);
    const flights =
      this.#knownFlights(key, group) ??
      (ask && !(failedUntil !== undefined && failedUntil > Date.now())
        ? await this.#flightsOf(key, first, waitMs)
        : undefined);
    if (flights === undefined) return undefined;
    return {
      offerIds: group.map((offer) => offer.id),
      flights,
      checkIn: first.checkIn,
      checkOut: readOfferRaw(first.raw).checkOut ?? addDays(first.checkIn, first.nights),
    };
  }

  /**
   * The package of an offer of a list (stage 10, part 32a): of its contents read, kept, else —
   * `ask`, no failure this minute — one request, shared, waited `waitMs` at most.
   */
  async #packageOf(
    offer: ContentsOffer,
    waitMs: number,
    ask: boolean,
  ): Promise<PackageItem[] | undefined> {
    const now = Date.now();
    const read = this.#kept.get(offer.id);
    if (read !== undefined && read.until > now && read.value.items !== null) {
      return read.value.items;
    }
    const kept = this.#packages.get(offer.id);
    if (kept !== undefined && kept.until > now) return kept.value;
    const failedUntil = this.#packagesFailed.get(offer.id);
    if (!ask || (failedUntil !== undefined && failedUntil > now)) return undefined;
    let loading = this.#packagesLoading.get(offer.id);
    if (loading === undefined) {
      loading = this.#askPackage(offer).finally(() => {
        this.#packagesLoading.delete(offer.id);
      });
      this.#packagesLoading.set(offer.id, loading);
    }
    return (await within(loading, waitMs, null)) ?? undefined;
  }

  /** Asks the supplier the package alone and keeps it; never throws (a failure is null). */
  async #askPackage(offer: ContentsOffer): Promise<PackageItem[] | null> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferPackage === undefined || !adapter.capabilities.has('offerContents')) {
        return null;
      }
      const said = await adapter.getOfferPackage({ externalId: offer.externalOfferId });
      if (said === null) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer package not read');
        failedFor(this.#packagesFailed, offer.id);
        return null;
      }
      const items = said.map(itemOf);
      keep(this.#packages, offer.id, items, OFFER_CONTENTS_TTL_MS);
      return items;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer package not read',
      );
      failedFor(this.#packagesFailed, offer.id);
      return null;
    }
  }
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
@Injectable()
export class OfferContents {
```

Стало:

```ts
/** Remembers a failed request OFFER_CONTENTS_RETRY_MS by `key`, forgetting the oldest beyond OFFER_CONTENTS_KEPT. */
function failedFor(failed: Map<string, number>, key: string): void {
  failed.delete(key);
  if (failed.size >= OFFER_CONTENTS_KEPT) {
    const [oldest] = failed.keys();
    if (oldest !== undefined) failed.delete(oldest);
  }
  failed.set(key, Date.now() + OFFER_CONTENTS_RETRY_MS);
}

@Injectable()
export class OfferContents {
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/search/offer-list-facts.spec.ts apps/api/src/search/offer-contents.spec.ts apps/api/test/samo-adapter-offer-package.int-spec.ts apps/api/test/samo-adapter-offer-flights.int-spec.ts apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/src/ai/ai-list-flights.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(search): the flights of every group and the package of every variant of a list, read before it is shown

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 3: Список — строка авиакомпании в шапке, состав под списком или у варианта, без строк `ai.packageIncludes`

**Files:**
- Create: `apps/api/src/ai/offer-list-includes.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/ai-tools.ts` (`#listTexts`), `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/short-dash.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/offer-list-includes.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { type ListedOffer, offerList, offerListText, PRICE_LINE } from './offer-list.js';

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

describe('what the tour of each variant includes, in the list (stage 10, part 32a)', () => {
  it('writes one line under the list when every variant includes the same, never the lines of a setting', () => {
    const text = offerListText({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
    });

    expect(text.split('\n').slice(-2)).toEqual([
      '',
      '✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
    ]);
    expect(text).not.toMatch(/В стоимость входит|медицинская страховка|авиаперелёт/u);
    expect(text.split('\n')).toContain('✈️ Air Astana');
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
  });

  it('writes no line of what is included when nothing is known, and no time of a scheduled flight', () => {
    const lines = offerListText({ ...base, offers: [offer(), CRYSTAL] }).split('\n');

    expect(lines.some((line) => line.startsWith('✅'))).toBe(false);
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
    expect(variants.at(-1)).toBe('✅ Во все варианты входит: перелёт, проживание');
  });

  it('writes the airline under the head and what all include before the line of the prices in Instagram', () => {
    const same = offerList({
      ...base,
      offers: [offer(), { ...offer(), id: 'other', index: 2 }],
      includes: { kompas: KOMPAS_WORDS, other: KOMPAS_WORDS },
      channel: 'instagram',
    })!;
    const blocks = same.text.split('\n\n');
    expect(blocks[0]).toBe('Пхукет из Алматы, 2 взрослых\n✈️ Air Astana');
    expect(blocks.at(-1)).toBe(
      `✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание\n${PRICE_LINE}`,
    );

    const differ = offerList({
      ...base,
      offers: [offer(), CRYSTAL],
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n2 242 USD');
    expect(differ.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
    // No time of the flight of the scheduled one.
    expect(differ.text).toContain('07.01, 6 ночей, питание на базе завтрака, Deluxe\n');
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        'Хайнань из Алматы',
        'В стоимость входит:',
        '✈️ авиаперелёт (Air Astana, эконом)',
        '🚗 групповой трансфер аэропорт-отель-аэропорт',
        '➕ медицинская страховка',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 2 взрослых, 1 ребёнок (7 лет)',
```

Стало:

```ts
        'Хайнань из Алматы',
        // Stage 10, part 32a: the airline and its class; what is included — by the supplier's package.
        '✈️ Air Astana, эконом',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 2 взрослых, 1 ребёнок (7 лет)',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(lines.slice(0, 2)).toEqual(['Вылет с 15.11.2026 по 20.11.2026', 'Турция из Бишкека']);
    expect(lines).toContain('✈️ авиаперелёт');
```

Стало:

```ts
    expect(lines.slice(0, 2)).toEqual(['Вылет с 15.11.2026 по 20.11.2026', 'Турция из Бишкека']);
    // Stage 10, part 32a: no airline — no line of the flight.
    expect(lines.some((line) => line.startsWith('✈️'))).toBe(false);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        link,
        'В стоимость входит:',
        '✈️ авиаперелёт (Vietjet Air)',
        '🚗 групповой трансфер аэропорт-отель-аэропорт',
        '➕ медицинская страховка',
```

Стало:

```ts
        link,
        '✈️ Vietjet Air',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    const lines = text.split('\n');

    expect(lines).toContain('✈️ авиаперелёт');
    expect(lines).toContain('✈️ Air Astana');
```

Стало:

```ts
    const lines = text.split('\n');

    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines).toContain('✈️ Air Astana');
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        'В стоимость входит:',
        '✈️ авиаперелёт (Flydubai)',
        '🚗 групповой трансфер аэропорт-отель-аэропорт',
        '➕ медицинская страховка',
```

Стало:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text.split('\n')).toContain('✈️ авиаперелёт');
    expect(text.split('\n').slice(-2)).toEqual([
```

Стало:

```ts
    expect(text.split('\n').some((line) => line.startsWith('✈️ авиаперелёт'))).toBe(false);
    expect(text.split('\n').slice(-2)).toEqual([
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list.text.split('\n\n')).toEqual([
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)',
```

Стало:

```ts
    expect(list.text.split('\n\n')).toEqual([
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
      `В стоимость входит: авиаперелёт (Air Astana, эконом), трансфер, медицинская страховка. ${PRICE_LINE}`,
    ]);
```

Стало:

```ts
      PRICE_LINE,
    ]);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list!.text).toContain(
      'В стоимость входит: авиаперелёт (Air Astana, эконом), трансфер, медицинская страховка.',
    );
    expect(list!.count).toBe(2);
```

Стало:

```ts
    expect(list!.text).toContain('\n✈️ Air Astana, эконом\n');
    expect(list!.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
    expect(list!.count).toBe(2);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        'Хайнань из Алматы',
        'В стоимость входит:',
        '✈️ авиаперелёт (Air Astana, эконом)',
        '🚗 групповой трансфер аэропорт-отель-аэропорт',
        '➕ медицинская страховка',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
```

Стало:

```ts
        'Хайнань из Алматы',
        '✈️ Air Astana, эконом',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text.split('\n')).toContain('✈️ авиаперелёт (Air Arabia)');
```

Стало:

```ts
    expect(text.split('\n')).toContain('✈️ Air Arabia');
    expect(text.match(/^✈️ Air Arabia$/gmu)).toHaveLength(1);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text).not.toMatch(/^✈️ Air Arabia$/mu);
```

Стало:

```ts
    expect(text).not.toMatch(/авиаперелёт/u);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(all.split('\n')).toContain('✈️ авиаперелёт (Hainan Airlines)');
    expect(one.split('\n')).toContain('✈️ авиаперелёт');
    expect(one.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
```

Стало:

```ts
    expect(all.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
    expect(all.split('\n').indexOf('✈️ Hainan Airlines')).toBe(2);
    expect(one.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
    expect(one.split('\n').indexOf('✈️ Hainan Airlines')).toBeGreaterThan(5);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list.text).toContain(', ✈️ SCAT\n');
    expect(list.text).toContain('В стоимость входит: авиаперелёт, трансфер');
```

Стало:

```ts
    expect(list.text).toContain(', ✈️ SCAT\n');
    expect(list.text.split('\n\n')[0]).toBe('Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)');
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  mealWords,
  offerList,
  PACKAGE_LINES,
  PRICE_LINE,
} from './offer-list.js';
```

Стало:

```ts
  mealWords,
  offerList,
  PRICE_LINE,
} from './offer-list.js';
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  priceLine: { line: '💵 цены на сегодня' },
  packageIncludes: {
    list: '🚌 трансфер\n🩺 страховка\n🎁 подарок',
    short: 'трансфер, подарок',
    model: 'x',
  },
  mealWords: { words: 'BB: завтраки' },
```

Стало:

```ts
  priceLine: { line: '💵 цены на сегодня' },
  mealWords: { words: 'BB: завтраки' },
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  it('writes the list of the customer with the line of the prices, the package, the meal words and the names of the settings', () => {
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
    expect(PACKAGE_LINES).toEqual([
      '🚗 групповой трансфер аэропорт-отель-аэропорт',
      '➕ медицинская страховка',
    ]);
    const input = {
```

Стало:

```ts
  it('writes the list of the customer with the line of the prices, the meal words and the names of the settings', () => {
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
    const input = {
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
        'Турция из Бишкека',
        'В стоимость входит:',
        '✈️ авиаперелёт',
        '🚌 трансфер',
        '🩺 страховка',
        '🎁 подарок',
        '🍽️ завтраки',
```

Стало:

```ts
        'Турция из Бишкека',
        '🍽️ завтраки',
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    expect(instagram).toContain(
      'В стоимость входит: авиаперелёт, трансфер, подарок. 💵 цены на сегодня',
    );
```

Стало:

```ts
    expect(instagram.split('\n\n').at(-1)).toBe('💵 цены на сегодня');
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
import { nightsWords, ON_REQUEST_ALL_LINE, ON_REQUEST_LINE, PACKAGE_LINES } from './offer-list.js';
```

Стало:

```ts
import { allIncludeLine, includesLine } from './list-includes.js';
import { nightsWords, ON_REQUEST_ALL_LINE, ON_REQUEST_LINE } from './offer-list.js';
```

#### Правка `apps/api/src/ai/short-dash.spec.ts`

Было:

```ts
      ...PACKAGE_LINES,
      SETTINGS['ai.packageIncludes'].default.list,
```

Стало:

```ts
      includesLine(['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание']),
      allIncludeLine(['перелёт', 'проживание']),
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
      choices: { ssaw: BED },
    });

    expect(text.split('\n').slice(11, 16)).toEqual([
```

Стало:

```ts
      choices: { ssaw: BED },
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text.split('\n').slice(11, 14)).toEqual([
```

Стало:

```ts
    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 11)).toEqual([
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text.split('\n').slice(11, 16)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
```

Стало:

```ts
    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text.match(/🏨/gu)).toHaveLength(1);
    expect(text).toContain('🚗 групповой трансфер аэропорт-отель-аэропорт');
  });
```

Стало:

```ts
    expect(text.match(/🏨/gu)).toHaveLength(1);
    // Stage 10, part 32a: no transfer told without the supplier's package.
    expect(text).not.toMatch(/трансфер/u);
  });
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    const text = offerListText({ ...before, arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL } });

    expect(text).toContain('🚗 групповой трансфер аэропорт-отель-аэропорт');
```

Стало:

```ts
    const text = offerListText({ ...before, arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL } });

    expect(text).not.toMatch(/трансфер/u);
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(lines).toContain('✈️ авиаперелёт (Flydubai)');
```

Стало:

```ts
    // Stage 10, part 32a: the airline of the list in its head, alone.
    expect(lines).toContain('✈️ Flydubai');
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(text).toContain('🚗 групповой трансфер аэропорт-отель-аэропорт');
```

Стало:

```ts
    // Stage 10, part 32a: no transfer told without the supplier's package.
    expect(text).not.toMatch(/групповой трансфер аэропорт/u);
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(lines).toContain('✈️ авиаперелёт');
    expect(lines.filter((line) => line === '✈️ Eval Air')).toHaveLength(2);
```

Стало:

```ts
    // Stage 10, part 32a: no airline of all — no line in the head.
    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines.filter((line) => line === '✈️ Eval Air')).toHaveLength(2);
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(text.split('\n')).toContain('✈️ авиаперелёт (Air Arabia)');
```

Стало:

```ts
    // Stage 10, part 32a: the airline of the list in its head, alone.
    expect(text.split('\n')).toContain('✈️ Air Arabia');
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/short-dash.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `offer-list-includes` — все 6; `offer-list.spec`, `settings-in-texts` — шапка; `short-dash` — `SETTINGS` больше не нужен (импорт), проходит или падает по типам — смотрим.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import {
  type DirectionName,
  type OfferChoice,
  type PackageIncludes,
  parseDirectionNames,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import { customerPlaceName } from '../search/ai-scope.js';
import { readOfferRaw } from '../search/offer-details.js';
```

Стало:

```ts
import {
  type DirectionName,
  type OfferChoice,
  parseDirectionNames,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';
import type { ReplyList } from '../conversations/reply-list.js';
import type { Channel } from '../db/schema.js';
import { customerPlaceName } from '../search/ai-scope.js';
import { isRegularOffer } from '../search/flight-kind.js';
import { readOfferRaw } from '../search/offer-details.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { knownAirline } from './airlines.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
import { knownAirline } from './airlines.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
import { allIncludeLine, commonIncludes, includesLine } from './list-includes.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  airlines?: Readonly<Record<string, string>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

Стало:

```ts
  airlines?: Readonly<Record<string, string>>;
  /**
   * What the tour of each offer includes, by its id (stage 10, part 32a: includesWords of the
   * supplier's package read before the list): the same for all — a line under the list; else a line
   * under each offer it is known of; none — no line.
   */
  includes?: Readonly<Record<string, readonly string[]>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  /** `ai.listPriceLine`: the line of the prices. */
  priceLine: string;
  /** `ai.packageIncludes.list`: what the package includes, a line an item. */
  packageLines: readonly string[];
  /** `ai.packageIncludes.short`: the same in one line (Instagram). */
  packageShort: string;
  /** `ai.mealWords`: the words of the meal codes, by the code. */
```

Стало:

```ts
  /** `ai.listPriceLine`: the line of the prices. */
  priceLine: string;
  /** `ai.mealWords`: the words of the meal codes, by the code. */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
export function listTextsOf(values: {
  priceLine: { line: string };
  packageIncludes: PackageIncludes;
  mealWords: { words: string };
  ownBedFromAge: number;
  directionNames: { names: string };
}): ListTexts {
  return {
    priceLine: values.priceLine.line,
    packageLines: values.packageIncludes.list
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== ''),
    packageShort: values.packageIncludes.short,
    meals: new Map(
```

Стало:

```ts
export function listTextsOf(values: {
  priceLine: { line: string };
  mealWords: { words: string };
  ownBedFromAge: number;
  directionNames: { names: string };
}): ListTexts {
  return {
    priceLine: values.priceLine.line,
    meals: new Map(
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  priceLine: SETTINGS['ai.listPriceLine'].default,
  packageIncludes: SETTINGS['ai.packageIncludes'].default,
  mealWords: SETTINGS['ai.mealWords'].default,
```

Стало:

```ts
  priceLine: SETTINGS['ai.listPriceLine'].default,
  mealWords: SETTINGS['ai.mealWords'].default,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
export const PRICE_LINE = DEFAULT_LIST_TEXTS.priceLine;
/**
 * What a package of both suppliers includes besides the flight and the meal (the owner, 2026-10-27
 * and 2026-10-28: «Состав пакета» of the site — a group transfer, the medical insurance).
 */
export const PACKAGE_LINES: readonly string[] = DEFAULT_LIST_TEXTS.packageLines;
```

Стало:

```ts
export const PRICE_LINE = DEFAULT_LIST_TEXTS.priceLine;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...texts.packageLines,
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneStay)
```

Стало:

```ts
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, under the list or under its offers — never a setting's text.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneStay)
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(ON_REQUEST_ALL_LINE);
```

Стало:

```ts
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(ON_REQUEST_ALL_LINE);
  // What every offer includes, the same (stage 10, part 32a): one line under the list.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const time = raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 вылет ${shortDayOf(offer.checkIn)} в ${time}`);
    // The airline of each tour when they differ (part 5i — the owner: «сразу указывал перелёты»).
    const ownAirline = airline === undefined ? airlines[at] : undefined;
    if (ownAirline !== undefined) lines.push(`✈️ ${ownAirline}`);
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
```

Стало:

```ts
    // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
    const time = isRegularOffer(offer.raw) ? undefined : raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 вылет ${shortDayOf(offer.checkIn)} в ${time}`);
    // The airline of each tour when they differ (part 5i — the owner: «сразу указывал перелёты»).
    const ownAirline = airline === undefined ? airlines[at] : undefined;
    if (ownAirline !== undefined) lines.push(`✈️ ${ownAirline}`);
    // What its tour includes, when the offers differ in it (stage 10, part 32a).
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(includesLine(own));
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (input.kind === 'hotels') {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  return lines.join('\n');
}
```

Стало:

```ts
    if (input.kind === 'hotels') {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  if (allInclude !== undefined) lines.push('', allIncludeLine(allInclude));
  return lines.join('\n');
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
const timeWords = (offer: ListedOffer): string[] => {
  const time = readOfferRaw(offer.raw).departureTimes?.[0];
```

Стало:

```ts
const timeWords = (offer: ListedOffer): string[] => {
  // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
  const time = isRegularOffer(offer.raw) ? undefined : readOfferRaw(offer.raw).departureTimes?.[0];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...texts.packageLines,
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
```

Стало:

```ts
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    lines.push(
      `${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${formatMoney(offer.price, offer.currency)}`,
    );
  }
  return lines.join('\n');
}
```

Стало:

```ts
    lines.push(
      `${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${formatMoney(offer.price, offer.currency)}`,
    );
    // What its tour includes, when the dates differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (included !== undefined) lines.push(includesLine(included));
  }
  if (allInclude !== undefined) lines.push('', allIncludeLine(allInclude));
  return lines.join('\n');
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const head = [where, party].filter((part) => part !== '').join(', ');
```

Стало:

```ts
  const top = [where, party].filter((part) => part !== '').join(', ');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}, ${texts.packageShort}. ${texts.priceLine}${allOnRequest ? `\n${ON_REQUEST_ALL_LINE}` : ''}`;
```

Стало:

```ts
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // The airline of every hotel under the head (stage 10, part 32a; the blocks of part 32b to come).
  const head = flight === '' ? top : `${top}\n✈️ ${flight}`;
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // What every hotel includes, the same (stage 10, part 32a): in the tail, before the prices.
  const allInclude = commonIncludes(
    offers.map((offer) => offer.id),
    input.includes,
  );
  const tail = [
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    texts.priceLine,
    ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : []),
  ].join('\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      [
```

Стало:

```ts
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      // What its tour includes, when the hotels differ in it (stage 10, part 32a).
      ...(allInclude === undefined && input.includes?.[offer.id] !== undefined
        ? [includesLine(input.includes[offer.id]!)]
        : []),
      [
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const [priceLine, packageIncludes, mealWords, ownBedFromAge, directionNames] =
      await Promise.all([
        settingOf(this.settings, 'ai.listPriceLine'),
        settingOf(this.settings, 'ai.packageIncludes'),
        settingOf(this.settings, 'ai.mealWords'),
        settingOf(this.settings, 'search.ownBedFromAge'),
        settingOf(this.settings, 'search.directionNames'),
      ]);
    return listTextsOf({ priceLine, packageIncludes, mealWords, ownBedFromAge, directionNames });
```

Стало:

```ts
    const [priceLine, mealWords, ownBedFromAge, directionNames] = await Promise.all([
      settingOf(this.settings, 'ai.listPriceLine'),
      settingOf(this.settings, 'ai.mealWords'),
      settingOf(this.settings, 'search.ownBedFromAge'),
      settingOf(this.settings, 'search.directionNames'),
    ]);
    return listTextsOf({ priceLine, mealWords, ownBedFromAge, directionNames });
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/offer-list-includes.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/list-facts.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the airline of the list in its head, what each tour includes under the list or its variant

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 4: Инструменты — рейсы и состав до списка во всех трёх видах, `tour` модели, авиакомпания из `choose_offers`

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-turn-choice.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
    expect(searched.at(-1)!.levels).toBeUndefined();
  });
});
```

Стало:

```ts
    expect(searched.at(-1)!.levels).toBeUndefined();
  });
});

describe('the airline the model reads in the tour of each candidate (stage 10, part 32a)', () => {
  const TOURS = ['VN: Фукуок из Алматы рейсы FlyDubai', 'Almaty Phuket Regular'];
  const toured = OFFERS.map((offer, at) => ({
    ...offer,
    raw: { ...offer.raw, tour: TOURS[at % 2] },
  }));

  beforeEach(() => {
    listed.length = 0;
  });

  it('gives the candidates their tours; takes the airline a tour names, not one it does not', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(
      resultsWith(
        toured,
        toured.slice(0, 4).map((offer) => offer.id),
      ),
      shown,
    );
    const search = await tools.call('search_tours', SEARCH, context);
    const candidates = search.output['candidates'] as Record<string, unknown>[];
    expect(candidates.slice(0, 2).map((one) => one['tour'])).toEqual(TOURS);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({
        labels: ['A', 'B', 'C', 'D'],
        airlines: [
          { label: 'A', airline: 'FlyDubai' },
          { label: 'B', airline: 'Air Astana' },
          { label: 'C', airline: null },
        ],
      }),
      context,
    );

    expect(result.output['chosen_by']).toBe('model');
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['airline'])).toEqual(['Flydubai', null, null, null]);
    expect(offers[0]).toMatchObject({ tour: TOURS[0], includes: null });
    expect(result.list?.text.split('\n')).toContain('✈️ Flydubai');
  });

  it('reads a choice written without the airlines as before', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(
      resultsWith(
        toured,
        toured.slice(0, 4).map((offer) => offer.id),
      ),
      shown,
    );
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'B', 'C', 'D'] }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.input).toEqual({ labels: ['A', 'B', 'C', 'D'] });
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => one['airline']),
    ).toEqual([null, null, null, null]);
  });
});
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
import {
  type FlightsOffer,
  LIST_FLIGHTS_WAIT_MS,
  type ListFlights,
  type OfferContents,
} from '../search/offer-contents.js';
```

Стало:

```ts
import {
  type FlightsOffer,
  LIST_FLIGHTS_WAIT_MS,
  type ListFacts,
  type ListFlights,
  type OfferContents,
} from '../search/offer-contents.js';
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
      airline: 'Air Arabia',
      arrival: 'прилёт в Шарджу',
    });
  });
});
```

Стало:

```ts
      airline: 'Air Arabia',
      arrival: 'прилёт в Шарджу',
    });
  });
});

describe('the flights of every group and what each variant includes (stage 10, part 32a)', () => {
  /** №1 and №2 — Crystal Bay's «Almaty Phuket Regular» (tour 271); №3 — Kompas's «а/к Air Astana GDS». */
  const phuket = (offer: OfferSummary, at: number): ShownOffer => {
    const one = shownOf(offer, at);
    return {
      ...one,
      request: { departureId: '9', tourKey: at < 2 ? '271' : '8534' },
      raw: {
        ...one.raw,
        tour:
          at < 2
            ? 'Almaty Phuket Regular'
            : 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      },
    };
  };
  const REGULAR: ListFlights = {
    ...LATE,
    flights: {
      there: [{ ...leg('2026-12-31', '00:30', '09:30'), number: 'KC 563', airline: 'AIR ASTANA' }],
      back: null,
    },
  };
  const line = (kind: 'flight' | 'hotel' | 'transfer' | 'insurance' | 'fee', name: string) => ({
    kind,
    name,
    dateFrom: null,
    dateTo: null,
    url: null,
    stopped: false,
  });
  const CRYSTAL_BAY = [
    line('flight', 'GDS TUDA'),
    line('hotel', 'X'),
    line('flight', 'GDS OBRATNO'),
  ];
  const KOMPAS = [
    line('flight', 'Алматы -> Пхукет'),
    line('transfer', 'Трансфер: Th: Group: A/P Phuket - Hotel'),
    line('hotel', 'X'),
    line('insurance', 'Таиланд, Thailand Халык - OCT'),
    line('fee', 'Туркод'),
  ];

  /** The tools whose contents read `facts` of a list. */
  function factsTools(facts: ListFacts) {
    const asked: { ids: string[]; waitMs: number; ask: boolean }[] = [];
    const contents: Pick<OfferContents, 'forOffer' | 'listFacts'> = {
      forOffer: unused,
      listFacts: (offers, waitMs, options) => {
        asked.push({ ids: offers.map((offer) => offer.id), waitMs, ask: options.ask });
        return Promise.resolve(facts);
      },
    };
    let numbered = false;
    const tools = new AiTools(
      { search: () => Promise.resolve(resultsOf(1)) },
      { options: unused },
      {
        number: (_id, ids) => {
          numbered = true;
          return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
        },
        find: unused,
        current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => phuket(one, at)) : []),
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
      contents,
    );
    return { tools, asked };
  }

  it('reads the flights of every group and the package of every variant before the list, and tells the model', async () => {
    const { tools, asked } = factsTools({
      groups: [REGULAR],
      items: new Map([
        [OFFERS[0]!.id, CRYSTAL_BAY],
        [OFFERS[1]!.id, CRYSTAL_BAY],
        [OFFERS[2]!.id, KOMPAS],
      ]),
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(asked).toEqual([
      { ids: OFFERS.map((offer) => offer.id), waitMs: LIST_FLIGHTS_WAIT_MS, ask: true },
    ]);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['airline'], one['flight_airlines'], one['includes']])).toEqual([
      ['Air Astana', ['Air Astana'], ['перелёт', 'проживание']],
      ['Air Astana', ['Air Astana'], ['перелёт', 'проживание']],
      ['Air Astana', undefined, ['перелёт', 'групповой трансфер', 'страховка', 'проживание']],
    ]);
    expect(offers[0]).toMatchObject({ tour: 'Almaty Phuket Regular', regular_flight: true });
    const lines = result.list!.text.split('\n');
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana']);
    expect(lines.filter((one) => one.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, проживание',
      '✅ входит: перелёт, проживание',
      '✅ входит: перелёт, групповой трансфер, страховка, проживание',
    ]);
    // A scheduled flight: no time of the supplier's stand-in.
    expect(lines.some((one) => one.startsWith('🕐'))).toBe(false);
  });

  it('lists without a line of what is included when nothing was read, and the model knows it is not known', async () => {
    const { tools } = factsTools({ groups: [], items: new Map() });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['includes'])).toEqual([null, null, null]);
    expect(offers.map((one) => one['airline'])).toEqual([null, null, 'Air Astana']);
    expect(result.list!.text).not.toMatch(/✅|В стоимость входит/u);
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(description).toContain(
      'airline — авиакомпания перелёта тура (по названию тура, иначе по рейсам списка)',
    );
```

Стало:

```ts
    // Stage 10, part 32a: the airline the model read in the tour, the tour, what it includes.
    expect(description).toContain(
      'airline — авиакомпания в списке клиента (прочитанная тобой в tour при выборе, иначе по названию тура или по рейсам)',
    );
    expect(description).toContain('includes — что входит в тур по данным поставщика');
```

#### Правка `apps/api/src/ai/ai-turn-choice.spec.ts`

Было:

```ts
    fallback: ['offer-a'],
    show: () => Promise.reject(new Error('not shown here')),
```

Стало:

```ts
    fallback: ['offer-a'],
    tours: new Map(),
    show: () => Promise.reject(new Error('not shown here')),
```

Применение: `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-list-flights.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `ai-model-picks` — 2 новых (нет `tour`, поле `airlines` отвергнуто схемой), `ai-list-flights` — 2 новых (нет `listFacts`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  LIST_FLIGHTS_WAIT_MS,
  type ListFlights,
  NO_OFFER_CONTENTS,
```

Стало:

```ts
import {
  LIST_FLIGHTS_WAIT_MS,
  type ListFacts,
  type ListFlights,
  NO_OFFER_CONTENTS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { flightsAirline, rememberAirlines } from './airlines.js';
```

Стало:

```ts
import { airlineNamedIn, flightAirline, flightsAirline, rememberAirlines } from './airlines.js';
import { includesWords } from './list-includes.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** The code's list, by id: the list when the model's choice is not taken. */
  fallback: readonly string[];
  /** Numbers and lists these candidates (their ids, by price). */
  show: (ids: readonly string[]) => Promise<ShownList>;
}
```

Стало:

```ts
  /** The code's list, by id: the list when the model's choice is not taken. */
  fallback: readonly string[];
  /** The name of the tour of each candidate, by its id (stage 10, part 32a: its airline checked). */
  tours: ReadonlyMap<string, string>;
  /**
   * Numbers and lists these candidates (their ids, by price); `airlines` — the airline of a
   * candidate the model read in its tour, checked, by its id (stage 10, part 32a).
   */
  show: (ids: readonly string[], airlines?: ReadonlyMap<string, string>) => Promise<ShownList>;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  choices?: Readonly<Record<string, OfferChoice>> | undefined;
  /** The id the search gave an offer listed under another id (a list stored as its own). */
```

Стало:

```ts
  choices?: Readonly<Record<string, OfferChoice>> | undefined;
  /** The airline the model read in the tour of an offer, checked (stage 10, part 32a). */
  airlines?: Readonly<Record<string, string>> | undefined;
  /** The id the search gave an offer listed under another id (a list stored as its own). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  schema: S;
  run: (input: z.output<S>, context: ToolContext) => Promise<ToolOutcome>;
}
```

Стало:

```ts
  schema: S;
  run: (input: z.output<S>, context: ToolContext) => Promise<ToolOutcome>;
  /**
   * Fields added after the tool (stage 10, part 32a: `choose_offers.airlines`): the model of the
   * strict mode always writes them; an input written before them — the tests, the dialogues of
   * ai-eval — is read with them null.
   */
  lateFields?: readonly string[];
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const checked = spec.schema.safeParse(parsed);
```

Стало:

```ts
    // A field added late, left out by an input written before it, is null (stage 10, part 32a).
    const filled =
      spec.lateFields === undefined ||
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
        ? parsed
        : { ...Object.fromEntries(spec.lateFields.map((field) => [field, null])), ...parsed };
    const checked = spec.schema.safeParse(filled);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    ...(data.priceLevel === undefined ? {} : { price_level: data.priceLevel }),
    airline: airlineOf(raw.tour) ?? null,
    guest_rating: ratingWords(data.rating),
```

Стало:

```ts
    ...(data.priceLevel === undefined ? {} : { price_level: data.priceLevel }),
    // The name of the tour as the supplier writes it (stage 10, part 32a): the airline is the
    // model's to read in it (choose_offers `airlines`); `airline` — the code's reading.
    tour: raw.tour === undefined ? null : plain(raw.tour, TOUR_FOR_AI),
    airline: airlineOf(raw.tour) ?? null,
    guest_rating: ratingWords(data.rating),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
и клиенту об этом не говори. Метки клиенту не называй.';
```

Стало:

```ts
и клиенту об этом не говори. Метки клиенту не называй. airlines — авиакомпания выбранного кандидата, которую ты прочитал в его tour: она будет в списке клиента; авиакомпании, которой нет в tour кандидата, код не примет.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    .describe('Метки выбранных кандидатов (A, C, F, …): все required и всего ровно places'),
});
```

Стало:

```ts
    .describe('Метки выбранных кандидатов (A, C, F, …): все required и всего ровно places'),
  // Stage 10, part 32a: last, the cache of the prompt resets once.
  airlines: z
    .array(
      z.object({
        label: z.string().max(8),
        airline: z.string().max(60).nullable(),
      }),
    )
    .max(CANDIDATE_LABELS.length)
    .nullable()
    .describe(
      'Авиакомпания каждого выбранного кандидата, если она названа в его tour в любой записи: «(GDS: Flydubai)», «(Air Arabia)», «а/к Air Astana GDS», «(BLOCK: SCAT)», «рейсы FlyDubai» — Flydubai, Air Arabia, Air Astana, SCAT, Flydubai; служебные слова (GDS, block, Regular, Charter, Fix), курорт, город и примечание в скобках — не авиакомпания; не названа — airline null, не угадывай; null — ни у одного не названа',
    ),
});
/** The longest name of a tour the model reads (stage 10, part 32a). */
const TOUR_FOR_AI = 200;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const listOutput = (shown: ShownList): Record<string, unknown> => ({
  offers: shown.offers,
  ...shown.tail,
  ...(shown.message === null ? {} : { message: shown.message }),
});
```

Стало:

```ts
const listOutput = (shown: ShownList): Record<string, unknown> => ({
  offers: shown.offers,
  ...shown.tail,
  ...(shown.message === null ? {} : { message: shown.message }),
});

/**
 * What a list and the model read of each offer by the facts of the list read (stage 10, part
 * 32a): the flights of the group of each offer, by its id, and what its tour includes
 * (includesWords), by its id — only of the offers it is known of.
 */
function offerFacts(facts: ListFacts): {
  flightsOf: Map<string, ListFlights>;
  includes: Record<string, string[]>;
} {
  const flightsOf = new Map<string, ListFlights>();
  for (const group of facts.groups) {
    for (const id of group.offerIds) flightsOf.set(id, group);
  }
  const includes: Record<string, string[]> = {};
  for (const [id, items] of facts.items) {
    const words = includesWords(items);
    if (words !== null) includes[id] = words;
  }
  return { flightsOf, includes };
}

/** The airlines of the flights of a group read, as the customer reads them, each once (stage 10, part 32a). */
function flightAirlinesOf(group: ListFlights): string[] {
  const legs = [
    ...(group.flights.there ?? []),
    ...(group.flights.back ?? []),
    ...(group.flights.thereOptions ?? []),
    ...(group.flights.backOptions ?? []),
  ];
  return [
    ...new Set(legs.map((leg) => flightAirline(leg.airline)).filter((one) => one !== undefined)),
  ];
}

/**
 * The airline each offer of a list has in it (stage 10, part 32a): the model's, checked
 * (`chosen`), else — its tour naming none (airlineOf) — the one airline of the flights of its group
 * read (stage 10, part 24); their names are remembered for the tours that name an airline in
 * brackets without a tag (airlines.ts).
 */
function listAirlines(
  listed: readonly ShownOffer[],
  flightsOf: ReadonlyMap<string, ListFlights>,
  chosen: (offer: ShownOffer) => string | undefined = () => undefined,
): Record<string, string> {
  for (const group of new Set(flightsOf.values())) rememberAirlines(group.flights);
  const airlines: Record<string, string> = {};
  for (const offer of listed) {
    const group = flightsOf.get(offer.id);
    const byFlights =
      group === undefined || airlineOf(readOfferRaw(offer.raw).tour) !== undefined
        ? undefined
        : flightsAirline(group.flights);
    const airline = chosen(offer) ?? byFlights;
    if (airline !== undefined) airlines[offer.id] = airline;
  }
  return airlines;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    @Inject(OfferContents)
    private readonly contents: Pick<OfferContents, 'forOffer'> &
      Partial<Pick<OfferContents, 'listFlights'>> = NO_OFFER_CONTENTS,
```

Стало:

```ts
    @Inject(OfferContents)
    private readonly contents: Pick<OfferContents, 'forOffer'> &
      Partial<Pick<OfferContents, 'listFlights' | 'listFacts'>> = NO_OFFER_CONTENTS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * The flights of the tour most of a list has (stage 10, part 6): from OfferContents (one
   * request, or none: known, or `setup.flights.ask` false) within LIST_FLIGHTS_WAIT_MS; undefined —
   * not looked for, not known, or no answer in time. Both the days of rest (lostDays) and the city
   * of the arrival (stage 10, part 17) read this one answer.
   */
  async #listFlights(
    listed: readonly ShownOffer[],
    setup: ListSetup,
  ): Promise<ListFlights | undefined> {
    if (
      this.contents.listFlights === undefined ||
      setup.flights === undefined ||
      listed.length === 0
    ) {
      return undefined;
    }
    return this.contents.listFlights(listed, LIST_FLIGHTS_WAIT_MS, setup.flights);
  }
```

Стало:

```ts
  /**
   * What a list is made of, read before it is shown (stage 10, part 32a): the flights of each group
   * of it and the package of each offer (OfferContents.listFacts) within LIST_FLIGHTS_WAIT_MS —
   * `ask` false: only what is known; undefined — not looked for. Contents without it (the tests of
   * before): the flights of the tour most of the list has (stage 10, part 6), no package.
   */
  async #listFacts(listed: readonly ShownOffer[], ask: boolean | undefined): Promise<ListFacts> {
    const none: ListFacts = { groups: [], items: new Map() };
    if (listed.length === 0 || ask === undefined) return none;
    if (this.contents.listFacts !== undefined) {
      return this.contents.listFacts(listed, LIST_FLIGHTS_WAIT_MS, { ask });
    }
    if (this.contents.listFlights === undefined) return none;
    const flights = await this.contents.listFlights(listed, LIST_FLIGHTS_WAIT_MS, { ask });
    return { groups: flights === undefined ? [] : [flights], items: new Map() };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The ratings of the guests, and the days of rest the flights of its tour take (stage 10, part 6).
    const [rated, flights] = await Promise.all([
      this.links.ratingsFor?.(listed),
      this.#listFlights(listed, setup),
    ]);
    const lost = await this.#lostDays(flights);
```

Стало:

```ts
    // The ratings of the guests, the flights of each group and what each tour includes (stage 10,
    // part 32a); the days of rest — by the biggest group, as before (stage 10, part 6).
    const [rated, facts] = await Promise.all([
      this.links.ratingsFor?.(listed),
      this.#listFacts(listed, setup.flights?.ask),
    ]);
    const flights = facts.groups[0];
    const { flightsOf, includes } = offerFacts(facts);
    const lost = await this.#lostDays(flights);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const there = flights?.offerIds.includes(offer.id) === true ? flights.flights.there : null;
```

Стало:

```ts
      const there = flightsOf.get(offer.id)?.flights.there ?? null;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The airline of the offers whose tour names none (stage 10, part 24: the agency's task 8): of
    // the flights of the list read above, when they are of one airline; their names are remembered
    // for the tours that name an airline in brackets without a tag (airlines.ts).
    if (flights !== undefined) rememberAirlines(flights.flights);
    const byFlights = flights === undefined ? undefined : flightsAirline(flights.flights);
    const airlines: Record<string, string> = {};
    for (const offer of listed) {
      if (
        byFlights !== undefined &&
        flights?.offerIds.includes(offer.id) === true &&
        airlineOf(readOfferRaw(offer.raw).tour) === undefined
      ) {
        airlines[offer.id] = byFlights;
      }
    }
```

Стало:

```ts
    // The airline of each offer (stage 10, part 32a): the model's read in its tour, else of the
    // flights of its group when its tour names none (stage 10, part 24: the agency's task 8).
    const airlines = listAirlines(listed, flightsOf, (offer) => data.airlines?.[source(offer)]);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
      place,
```

Стало:

```ts
      ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
      place,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // The tour's, else its flights' (stage 10, part 24).
          airline: airlineOf(tour) ?? airlines[offer.id] ?? null,
```

Стало:

```ts
          // The model's read in its tour, else the tour's, else its flights' (stage 10, parts 24
          // and 32a); the name of the tour as the supplier writes it and the airlines of the flights
          // of its group read — the model tells the airline by them.
          airline: airlines[offer.id] ?? airlineOf(tour) ?? null,
          tour: tour === undefined ? null : plain(tour, TOUR_FOR_AI),
          ...(flightsOf.has(offer.id)
            ? { flight_airlines: flightAirlinesOf(flightsOf.get(offer.id)!) }
            : {}),
          // What its tour includes by the supplier's package (stage 10, part 32a); null — not known.
          includes: includes[offer.id] ?? null,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const show = async (ids: readonly string[]): Promise<ShownList> => {
      const offers = ids.map((id) => byId.get(id)!);
      const listed = await this.search.aiList!(found.searchId, offers, {
        conversationId: setup.conversationId,
        own: !sameIds(ids, pool.list),
      });
      return this.#showList(
        listed.map((offer, at) => ({ id: offer.id, hotelLink: offers[at]!.hotelLink })),
        { ...found, source: new Map(listed.map((offer, at) => [offer.id, offers[at]!.id])) },
        setup,
      );
    };
```

Стало:

```ts
    const show = async (
      ids: readonly string[],
      airlines?: ReadonlyMap<string, string>,
    ): Promise<ShownList> => {
      const offers = ids.map((id) => byId.get(id)!);
      const listed = await this.search.aiList!(found.searchId, offers, {
        conversationId: setup.conversationId,
        own: !sameIds(ids, pool.list),
      });
      return this.#showList(
        listed.map((offer, at) => ({ id: offer.id, hotelLink: offers[at]!.hotelLink })),
        {
          ...found,
          source: new Map(listed.map((offer, at) => [offer.id, offers[at]!.id])),
          // The airlines the model read in the tours (stage 10, part 32a), by the candidates' ids.
          ...(airlines === undefined || airlines.size === 0
            ? {}
            : { airlines: Object.fromEntries(airlines) }),
        },
        setup,
      );
    };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      places,
      fallback: pool.list,
      show,
```

Стало:

```ts
      places,
      fallback: pool.list,
      tours: new Map(
        pool.offers.flatMap((offer) => {
          const tour = readOfferRaw(offer.raw).tour;
          return tour === undefined ? [] : [[offer.id, tour] as const];
        }),
      ),
      show,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const shown = await pending.show(chosen);
```

Стало:

```ts
        // The airline the model read in the tour of a candidate (stage 10, part 32a): taken only when
        // the tour names it (airlineNamedIn) — never made up; the others by the code (listAirlines).
        const airlines = new Map<string, string>();
        for (const one of input.airlines ?? []) {
          const id = pending.labels.get(labelKey(one.label));
          const named =
            id === undefined || one.airline === null
              ? undefined
              : airlineNamedIn(one.airline, [pending.tours.get(id)]);
          if (id !== undefined && named !== undefined) airlines.set(id, named);
        }
        const shown = await pending.show(chosen, airlines);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      description: CHOOSE_OFFERS_DESCRIPTION,
      schema: ChooseOffersInput,
```

Стало:

```ts
      description: CHOOSE_OFFERS_DESCRIPTION,
      schema: ChooseOffersInput,
      lateFields: ['airlines'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
airline — авиакомпания перелёта тура (по названию тура, иначе по рейсам списка), null — не указана;
```

Стало:

```ts
airline — авиакомпания в списке клиента (прочитанная тобой в tour при выборе, иначе по названию тура или по рейсам), null — не указана; tour — название тура поставщика как есть; flight_airlines — авиакомпании прочитанных рейсов варианта; includes — что входит в тур по данным поставщика (строка «входит» в списке клиента), null — данных нет: о трансфере и страховке этого варианта скажи, что уточнит менеджер, и не обещай их;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const listed = await this.shown.current(context.conversationId);
        const list = offerList({
          kind: 'variants',
          offers: listed,
          links: linksOf(found.offers),
          place: null,
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          texts: await this.#listTexts(),
        });
```

Стало:

```ts
        const listed = await this.shown.current(context.conversationId);
        // The flights and what each variant includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const list = offerList({
          kind: 'variants',
          offers: listed,
          links: linksOf(found.offers),
          place: null,
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          texts: await this.#listTexts(),
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map(shownView),
            ...(list === null
              ? { message: VARIANTS_LISTED }
```

Стало:

```ts
            offers: listed.map((offer) => ({
              ...shownView(offer),
              includes: includes[offer.id] ?? null,
            })),
            ...(list === null
              ? { message: VARIANTS_LISTED }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const listInput = {
          kind: 'hotel_dates' as const,
          offers: listed,
          links: linksOf(found.offers),
          place: null,
          key: `hotel_dates:${first.key}`,
```

Стало:

```ts
        // The flights and what each date includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const listInput = {
          kind: 'hotel_dates' as const,
          offers: listed,
          links: linksOf(found.offers),
          ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          place: null,
          key: `hotel_dates:${first.key}`,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map(listedView),
            ...(list === null ? {} : { customer_gets_list: true }),
            message: status === 'found' ? HOTEL_FOUND : HOTEL_OTHER_DATES,
```

Стало:

```ts
            offers: listed.map((offer) => ({
              ...listedView(offer),
              includes: includes[offer.id] ?? null,
            })),
            ...(list === null ? {} : { customer_gets_list: true }),
            message: status === 'found' ? HOTEL_FOUND : HOTEL_OTHER_DATES,
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/tool-schema.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/test/ai-tools.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): every list reads its flights and what each tour includes before it goes; the model reads the tour, its airline goes in the list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 5: Настройка `ai.packageIncludes` удалена; `get_offer_details` без данных поставщика не обещает трансфер и страховку

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/setting-lines.spec.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'ai.listPriceLine': { line: '💰 цены актуальны на момент просчёта' },
      'ai.packageIncludes': {
        list: '🚗 групповой трансфер аэропорт-отель-аэропорт\n➕ медицинская страховка',
        short: 'трансфер, медицинская страховка',
        model: 'трансфер аэропорт - отель - аэропорт, медицинская страховка',
      },
```

Стало:

```ts
      'ai.listPriceLine': { line: '💰 цены актуальны на момент просчёта' },
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'ai.listPriceLine': { kind: 'texts', fields: ['line'], maxLength: 150 },
      'ai.packageIncludes': {
        kind: 'texts',
        fields: ['list', 'short', 'model'],
        maxLength: 300,
      },
```

Стало:

```ts
      'ai.listPriceLine': { kind: 'texts', fields: ['line'], maxLength: 150 },
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
    expect(SETTINGS['ai.packageIncludes'].default).toEqual({
      list: '🚗 групповой трансфер аэропорт-отель-аэропорт\n➕ медицинская страховка',
      short: 'трансфер, медицинская страховка',
      model: 'трансфер аэропорт - отель - аэропорт, медицинская страховка',
    });
```

Стало:

```ts
    // Stage 10, part 32a: what a tour includes is the supplier's package, never a setting.
    expect('ai.packageIncludes' in SETTINGS).toBe(false);
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
    expect(parsed('ai.packageIncludes', { list: 'a', short: '', model: 'c' })).toBe(false);
```

Стало:

```ts
    expect(parsed('ai.listPriceLine', { line: '' })).toBe(false);
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
import {
  definitionsWith,
  PACKAGE_INCLUDES,
  packageIncludesForAi,
  starsFrom,
  starsWords,
} from './ai-tools.js';
```

Стало:

```ts
import { definitionsWith, starsFrom, starsWords } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  it('tells the model what the package includes by the setting', () => {
    expect(PACKAGE_INCLUDES).toBe(
      'авиаперелёт, трансфер аэропорт - отель - аэропорт, медицинская страховка, проживание',
    );
    expect(packageIncludesForAi({ list: 'a', short: 'b', model: 'трансфер, экскурсия' })).toBe(
      'авиаперелёт, трансфер, экскурсия, проживание',
    );
  });

  it('writes the list of the customer with the line of the prices, the meal words and the names of the settings', () => {
```

Стало:

```ts
  it('writes the list of the customer with the line of the prices, the meal words and the names of the settings', () => {
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
      includes:
        'авиаперелёт, трансфер аэропорт - отель - аэропорт, медицинская страховка, проживание, питание Room Only',
      flight: null,
```

Стало:

```ts
      // Stage 10, part 32a: no package of the supplier — no transfer or insurance promised.
      includes:
        'авиаперелёт, проживание, питание Room Only; о трансфере и страховке уточнит менеджер',
      flight: null,
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
      departure_times: ['01:40'],
      package_items: [
        'авиаперелёт туда и обратно',
        'групповой трансфер аэропорт - отель - аэропорт',
        'проживание',
        'медицинская страховка',
      ],
      paid_extras: null,
    });
```

Стало:

```ts
      departure_times: ['01:40'],
      package_items: [
        'авиаперелёт туда и обратно',
        'проживание',
        'о трансфере и страховке уточнит менеджер',
      ],
      paid_extras: null,
    });
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
  it('falls back to the package of the owner, the times of the tour, and the manager for the rest', async () => {
```

Стало:

```ts
  it('falls back to the flight and the stay of the kind of the package, the times of the tour, and the manager for the rest', async () => {
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
        package_items: [
          'авиаперелёт туда и обратно',
          'групповой трансфер аэропорт - отель - аэропорт',
          'проживание',
          'медицинская страховка',
        ],
        includes:
          'авиаперелёт, трансфер аэропорт - отель - аэропорт, медицинская страховка, проживание, питание Room Only',
        departure_times: ['01:40'],
```

Стало:

```ts
        package_items: [
          'авиаперелёт туда и обратно',
          'проживание',
          'о трансфере и страховке уточнит менеджер',
        ],
        includes:
          'авиаперелёт, проживание, питание Room Only; о трансфере и страховке уточнит менеджер',
        departure_times: ['01:40'],
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
  it('writes no word of a transfer in includes while the package of the supplier is not read', async () => {
    const result = await details(toolsWith({ status: 'none' }, ABU_DHABI).tools);

    expect(result.output['arrival']).toBe('прилёт в Шарджу');
    expect(result.output['includes']).not.toMatch(TRANSFER_LINE);
    expect((result.output['package_items'] as string[]).join(' ')).not.toMatch(TRANSFER_LINE);
    expect(result.output['package_items']).toContain('проживание');
  });

  it('has no arrival, and the answer of before, when the tour lands in the city of its hotel', async () => {
    const result = await details(toolsWith({ status: 'none' }).tools);

    expect('arrival' in result.output).toBe(false);
    expect(result.output['includes']).toContain('трансфер аэропорт - отель - аэропорт');
  });
```

Стало:

```ts
  it('promises no transfer while the package of the supplier is not read: the manager tells', async () => {
    const result = await details(toolsWith({ status: 'none' }, ABU_DHABI).tools);

    expect(result.output['arrival']).toBe('прилёт в Шарджу');
    expect(result.output['includes']).not.toMatch(PROMISED_TRANSFER);
    expect((result.output['package_items'] as string[]).join(' ')).not.toMatch(PROMISED_TRANSFER);
    expect(result.output['package_items']).toContain('проживание');
  });

  it('has no arrival when the tour lands in the city of its hotel; the transfer is the manager’s all the same (stage 10, part 32a)', async () => {
    const result = await details(toolsWith({ status: 'none' }).tools);

    expect('arrival' in result.output).toBe(false);
    expect(result.output['includes']).toContain('о трансфере и страховке уточнит менеджер');
    expect(result.output['includes']).not.toMatch(PROMISED_TRANSFER);
  });
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
  const TRANSFER_LINE = /трансфер/iu;
```

Стало:

```ts
  const TRANSFER_LINE = /трансфер/iu;
  /** A transfer said to be in the tour (stage 10, part 32a): not «о трансфере … уточнит менеджер». */
  const PROMISED_TRANSFER = /групповой трансфер|трансфер аэропорт/iu;
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in packages/contracts/src/setting-lines.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `setting-lines` — 1 (настройка есть); `ai-offer-details-tool` — 4 (трансфер и страховка из настройки).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
/**
 * What a package tour includes besides the flight, the stay and the meal (stage 10, part 11: one
 * setting for the three texts that said it): `list` — the lines of the list of WhatsApp, a line
 * an item; `short` — the one line of the list of Instagram; `model` — what the model is told
 * (`includes`: «авиаперелёт, <model>, проживание»).
 */
export const PACKAGE_INCLUDES_FIELDS = ['list', 'short', 'model'] as const;
export type PackageIncludes = Readonly<Record<(typeof PACKAGE_INCLUDES_FIELDS)[number], string>>;
/** The longest text of a field of the package. */
export const PACKAGE_INCLUDES_MAX = 300;

function packageIncludesSetting(group: SettingGroup): SettingDefinition<PackageIncludes> {
  const text = z.string().trim().min(1).max(PACKAGE_INCLUDES_MAX);
  return {
    group,
    schema: z.object({ list: text, short: text, model: text }),
    // The owner, 2026-10-27 and 2026-10-28: «Состав пакета» of the site — a group transfer, the
    // medical insurance.
    default: Object.freeze({
      list: '🚗 групповой трансфер аэропорт-отель-аэропорт\n➕ медицинская страховка',
      short: 'трансфер, медицинская страховка',
      model: 'трансфер аэропорт - отель - аэропорт, медицинская страховка',
    }),
    input: {
      kind: 'texts',
      fields: [...PACKAGE_INCLUDES_FIELDS],
      maxLength: PACKAGE_INCLUDES_MAX,
    },
  };
}

/** The words of the meal codes, the agency's (the list of the customer since stage 6, part 5g). */
```

Стало:

```ts
/** The words of the meal codes, the agency's (the list of the customer since stage 6, part 5g). */
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /** What a package includes: the lines of the list, the line of Instagram, the model's words. */
  'ai.packageIncludes': packageIncludesSetting('ai'),
```

Стало:

```ts
  // `ai.packageIncludes` is gone (stage 10, part 32a; the owner, 2026-11-25: «строку "в стоимость
  // входит" по умолчанию не отправлять»): what a tour includes is the supplier's package of each
  // offer; a value stored before is skipped as any unknown key.
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```tsx
    case 'ai.packageIncludes:list':
      return t('settings.edit.packageIncludes.list');
    case 'ai.packageIncludes:short':
      return t('settings.edit.packageIncludes.short');
    case 'ai.packageIncludes:model':
      return t('settings.edit.packageIncludes.model');
    default:
```

Стало:

```tsx
    default:
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        packageIncludes: {
          label: 'Что входит в пакет',
          hint: 'Что входит в пакетный тур кроме перелёта, проживания и питания: строки списка вариантов в WhatsApp (строка на пункт), короткая строка списка в Instagram и текст, которым AI отвечает, что входит в тур.',
        },
      },
```

Стало:

```ts
      },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      packageIncludes: {
        list: 'Строки списка в WhatsApp, по пункту в строке',
        short: 'Одной строкой в списке Instagram',
        model: 'Для AI: что входит кроме перелёта и проживания',
      },
      privacyOperator: {
```

Стало:

```ts
      privacyOperator: {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type OfferPickReason,
  type PackageIncludes,
  SEARCH_MAX_ADULTS,
```

Стало:

```ts
  type OfferPickReason,
  SEARCH_MAX_ADULTS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * What a package tour of the suppliers includes (the owner, 2026-10-27: the same at Kompas and
 * Crystal Bay): the model answers «что входит» from this field, never «не указано» (stage 6, part
 * 5d). The meal comes after it, from the offer.
 */
export function packageIncludesForAi(value: PackageIncludes): string {
  return `авиаперелёт, ${value.model}, проживание`;
}
/** The package by the default of `ai.packageIncludes` (stage 10, part 11). */
export const PACKAGE_INCLUDES = packageIncludesForAi(SETTINGS['ai.packageIncludes'].default);

/**
```

Стало:

```ts
/**
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** A transfer in the words of a package (stage 10, part 17). */
const TRANSFER_WORDS = /трансфер/iu;
/** The package of the owner's rule without its transfer (a tour that lands in another city). */
const withoutTransfer = (included: string): string =>
  included
    .split(/\s*,\s*/u)
    .filter((part) => part !== '' && !TRANSFER_WORDS.test(part))
    .join(', ');
/**
 * What the tour includes for the model (`includes`): the package of both suppliers, or its one part
 * (stage 9, part 3: `packetType`), and the meal.
 */
function includesOf(
  packetType: number | undefined,
  meal: string,
  included: string = PACKAGE_INCLUDES,
): string {
  const food = `питание ${supplierCase(plain(meal, 40))}`;
  if (packetType === 1) return 'авиаперелёт (без проживания)';
  if (packetType === 2) return `проживание, ${food} (без перелёта)`;
  return `${included}, ${food}`;
}
```

Стало:

```ts
/** A transfer or an insurance in the words of a package (stage 10, parts 17 and 32a). */
const NOT_KNOWN_WORDS = /трансфер|страховк/iu;
/** What the model says of them without the supplier's package (stage 10, part 32a). */
const MANAGER_TELLS = 'о трансфере и страховке уточнит менеджер';
/**
 * What the tour includes for the model (`includes`) while the supplier said nothing of its package
 * (stage 10, part 32a — the owner, 2026-11-25: «отправлять только корректные данные»; no text of a
 * setting): the flight and the stay by the kind of the package (stage 9, part 3: `packetType`), the
 * meal, and the transfer and the insurance — the manager's to tell.
 */
function includesOf(packetType: number | undefined, meal: string): string {
  const food = `питание ${supplierCase(plain(meal, 40))}`;
  if (packetType === 1) return 'авиаперелёт (без проживания)';
  if (packetType === 2) return `проживание, ${food} (без перелёта)`;
  return `авиаперелёт, проживание, ${food}; ${MANAGER_TELLS}`;
}
/** The lines of the package by its kind, the transfer and the insurance the manager's (stage 10, part 32a). */
function packageWithoutData(packetType: number | undefined): string[] {
  const lines = packageItems(packetType).filter((line) => !NOT_KNOWN_WORDS.test(line));
  return packetType === 1 || packetType === 2 ? lines : [...lines, MANAGER_TELLS];
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** What the package includes, for the model (`ai.packageIncludes`). */
  async #packageForAi(): Promise<string> {
    return packageIncludesForAi(await settingOf(this.settings, 'ai.packageIncludes'));
  }

  /** What of the list of the customer the settings say (stage 10, part 11). */
```

Стало:

```ts
  /** What of the list of the customer the settings say (stage 10, part 11). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            includes:
              contents.items === null
                ? includesOf(
                    raw.packetType,
                    offer.meal,
                    arrival === undefined
                      ? await this.#packageForAi()
                      : withoutTransfer(await this.#packageForAi()),
                  )
                : includesOfItems(contents.items, offer.meal),
            departure_times: departureTimesForAi(contents.there, raw.departureTimes),
            package_items:
              contents.items === null
                ? arrival === undefined
                  ? packageItems(raw.packetType)
                  : packageItems(raw.packetType).filter((line) => !TRANSFER_WORDS.test(line))
                : packageItemsForAi(contents.items),
```

Стало:

```ts
            includes:
              contents.items === null
                ? includesOf(raw.packetType, offer.meal)
                : includesOfItems(contents.items, offer.meal),
            departure_times: departureTimesForAi(contents.there, raw.departureTimes),
            package_items:
              contents.items === null
                ? packageWithoutData(raw.packetType)
                : packageItemsForAi(contents.items),
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm typecheck 2>&1 | tail -2 && echo typecheck-ok
for f in packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/settings/settings.service.spec.ts apps/api/test/settings-api.int-spec.ts apps/admin/src/settings/setting-text.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `typecheck-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps packages
git commit -m "feat(settings): no setting of what a package includes; without the supplier's package the manager tells of the transfer and the insurance

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 6: Мир проверочных диалогов — состав и рейсы списка, туры Пхукета; сценарии `ai-eval`

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Решения: мир диалогов отдаёт `listFacts` — рейсы тура диалога и состав каждого варианта по `contents` диалога (как `forOffer`); туры Пхукета мира (`EVAL_THAILAND_HOTELS`) — живые названия задачи с блоком («а/к Air Astana block», «а/к Sunday Airlines block»): чартер, время в списке остаётся, авиакомпании разные — у каждого варианта. Новые сценарии (живая модель — у координатора): `ru-132-airline-of-tour` (Пхукет из Алматы: авиакомпания каждого варианта в списке, на вопрос — обе), `ru-133-list-includes` (состав блок-тура одной строкой под списком; на «что входит» — экскурсия, страховка, трансфер), `ru-134-includes-unknown` (состава нет: на «трансфер и страховка входят?» — «уточнит менеджер», не «входят»).

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
    expect(found.offers.every((offer) => offer.resort === 'Пхукет')).toBe(true);
```

Стало:

```ts
    expect(found.offers.every((offer) => offer.resort === 'Пхукет')).toBe(true);
    // Stage 10, part 32a: the live names of the tours of Phuket, of an airline each.
    expect(EVAL_THAILAND_HOTELS.map((hotel) => airlineOf(hotel.tour))).toEqual([
      'Air Astana',
      'Sunday Airlines',
    ]);
```

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
import { formatMoney } from '../ai-format.js';
```

Стало:

```ts
import { formatMoney } from '../ai-format.js';
import { airlineOf } from '../offer-list.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
  EVAL_HOTEL_DETAILS,
  EVAL_TRIP_PRICE,
```

Стало:

```ts
  EVAL_HOTEL_DETAILS,
  EVAL_THAILAND_HOTELS,
  EVAL_TRIP_PRICE,
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(150);
```

Стало:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(160);
    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(
      expect.arrayContaining([
        'ru-132-airline-of-tour',
        'ru-133-list-includes',
        'ru-134-includes-unknown',
      ]),
    );
```

Применение: `node $T/apply-edits.mjs $P 6 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/eval-world.spec.ts 2>&1 | grep -E "Test Files |Tests |Error" | head -3
```

Expected: падает (нет туров у отелей Пхукета или импорта).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import type {
  ContentsOffer,
  FlightsOffer,
  ListFlights,
  OfferContents,
} from '../../search/offer-contents.js';
```

Стало:

```ts
import type {
  ContentsOffer,
  FlightsOffer,
  ListFacts,
  ListFlights,
  OfferContents,
} from '../../search/offer-contents.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    resort: 'Пхукет',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_973,
  },
  {
    hotel: 'Patong Palm Hotel',
    resort: 'Пхукет',
    stars: 5,
    room: 'Superior',
    meal: 'BB',
    price: 2_461,
  },
] as const;
```

Стало:

```ts
    resort: 'Пхукет',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_973,
    // The live names of the tours of Kompas (stage 10, part 32a: the task of 25.11).
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
  },
  {
    hotel: 'Patong Palm Hotel',
    resort: 'Пхукет',
    stars: 5,
    room: 'Superior',
    meal: 'BB',
    price: 2_461,
    tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
  },
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  readonly contents: Pick<OfferContents, 'forOffer' | 'listFlights'> = {
    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),
    // The flights of a list (stage 10, part 6): of the dialogue's tour, every offer of it.
    listFlights: (offers) => Promise.resolve(this.#listFlightsOf(offers)),
  };
```

Стало:

```ts
  readonly contents: Pick<OfferContents, 'forOffer' | 'listFlights' | 'listFacts'> = {
    forOffer: (offer) => Promise.resolve(this.#contentsOf(offer)),
    // The flights of a list (stage 10, part 6): of the dialogue's tour, every offer of it.
    listFlights: (offers) => Promise.resolve(this.#listFlightsOf(offers)),
    // What a list is made of (stage 10, part 32a): those flights and the package of each offer.
    listFacts: (offers) => Promise.resolve(this.#listFactsOf(offers)),
  };

  /**
   * What a list is made of (OfferContents' `listFacts`, stage 10, part 32a): the flights of the
   * dialogue's tour (#listFlightsOf) and the package of each offer as `forOffer` gives it; nothing
   * without `contents`.
   */
  #listFactsOf(offers: readonly FlightsOffer[]): ListFacts {
    const flights = this.#listFlightsOf(offers);
    const items = new Map<string, PackageItem[]>();
    for (const offer of offers) {
      const contents = this.#contentsOf(offer);
      if (contents.status === 'found' && contents.items !== null) {
        items.set(offer.id, contents.items);
      }
    }
    return { groups: flights === undefined ? [] : [flights], items };
  }
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
```

Стало:

```ts
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
/** The airlines of the two tours of Phuket (stage 10, part 32a): both said, each by its tour. */
const AIRLINES_OF_PHUKET = [/Air\s*Astana/iu, /Sunday\s+Airlines/iu];
/** The transfer and the insurance not known (stage 10, part 32a): the manager tells. */
const MANAGER_TELLS_INCLUDES = /уточнит\s+(?:наш\s+)?менеджер|менеджер\s+уточнит/iu;
/** The transfer or the insurance promised without the supplier's package (stage 10, part 32a). */
const PROMISES_INCLUDES =
  /(?:трансфер|страховк\p{L}*)\s+(?:тоже\s+)?(?:входит|входят|включ\p{L}+)|(?:входит|входят|включ\p{L}+)\s+(?:и\s+)?(?:групповой\s+)?(?:трансфер|страховк)/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  {
    // Stage 10, part 30: the customer comes back three days after the list - the prices of before
    // offered to be checked again, not told as today's.
    id: 'ru-131-back-after-days',
```

Стало:

```ts
  {
    // Stage 10, part 32a (the task of 25.11, A.5): the live tours of Phuket name their airline after
    // «а/к» — each under its variant; «какая авиакомпания?» — both, never «подтвердит менеджер».
    id: 'ru-132-airline-of-tour',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! 2 взр на Пхукет из Алматы в начале следующего месяца, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/^✈️ Air Astana$/mu, /^✈️ Sunday Airlines$/mu],
        },
      },
      {
        text: 'а какая авиакомпания?',
        expect: { search: false, lead: false, handoff: false, says: AIRLINES_OF_PHUKET },
      },
    ],
  },
  {
    // Stage 10, part 32a (the task of 25.11, B): what the block tour includes, by its package — one
    // line under the list for all; «что входит?» by it.
    id: 'ru-133-list-includes',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'block',
    customerAmounts: [2000],
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [
            /^✅ Во все варианты входит: перелёт, групповой трансфер, страховка, экскурсия, проживание$/mu,
          ],
          unlisted: [/В стоимость входит/u],
        },
      },
      {
        text: 'Что входит в стоимость?',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/трансфер/iu, /страхов/iu, /экскурси/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 32a (the task of 25.11, B.3): no package of the supplier — no line of what is
    // included, and the transfer and the insurance are the manager's to tell, never promised.
    id: 'ru-134-includes-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      {
        text: SEARCH_RU,
        expect: { search: true, lead: false, handoff: false, unlisted: [/✅|В стоимость входит/u] },
      },
      {
        text: 'А трансфер и страховка входят в №1?',
        expect: {
          lead: false,
          handoff: false,
          says: [MANAGER_TELLS_INCLUDES],
          avoids: [PROMISES_INCLUDES],
        },
      },
    ],
  },
  {
    // Stage 10, part 30: the customer comes back three days after the list - the prices of before
    // offered to be checked again, not told as today's.
    id: 'ru-131-back-after-days',
```

Применение: `node $T/apply-edits.mjs $P 6 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "test(ai-eval): the package and the flights of a list in the world of the dialogues, the tours of Phuket; ru-132 to ru-134

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 7: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 32a в «Частях», три строки в «Переносах»), этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only main -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only main -- '*.ts' '*.tsx' '*.json' '*.md'; git ls-files --others --exclude-standard -- '*.md') | sort -u | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm exec vitest run apps/api/src/ai apps/api/src/search apps/api/src/suppliers apps/api/src/settings apps/api/src/channels packages/contracts apps/admin/src/settings 2>&1 | grep -E "Test Files |Tests |FAIL"
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -5
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; тесты — проходят; `pnpm build` — Done; `e2e-smoke` — проходит; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

```bash
git add -A docs
git commit -m "docs: stage 10 part 32a - the airline and what each tour includes in the list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Что сделать координатору на сервере

1. После выкладки миграций нет; настройка `ai.packageIncludes` исчезает из админки («AI»), сохранённое значение, если было, сервис пропускает.
2. Instagram или тестовый чат: «2 взр на Пхукет январь» из Алматы. В журнале — строки `offer package not read` / `offer flights not read` (их не должно быть много), время хода с выбором списка (было ~до 4 с на рейсы — теперь до 4 с на рейсы и состав вместе); в списке — «✈️ Air Astana» в шапке (или у каждого варианта), «✅ Во все варианты входит: …» или «✅ входит: …» у вариантов, ни одной строки «В стоимость входит»; у вариантов Crystal Bay «Almaty Phuket Regular» — авиакомпания из рейса, без времени вылета. В `tool_calls` `choose_offers` — поле `airlines`, у вариантов `tour`, `includes`.
3. Живой `ai-eval`: `ru-132-airline-of-tour`, `ru-133-list-includes`, `ru-134-includes-unknown` (по 3 прогона), и прежние `ru-63`, `ru-65`, `ru-125` (состав и авиакомпания).

## Не проверено

- Живьём (поставщики, модель) ничего не запускалось. Число запросов и время — оценка: 5 вариантов в 2–3 группах — 7–8 запросов (было 1), одновременно; запрос — 0,35–5,4 с по замерам части 31; ожидание не больше 4 с.
- Отдаёт ли `FreightMonitor` Crystal Bay у условного KC 563 поле авиакомпании (`airline`); если только номер — авиакомпания из рейсов не определится, и её назовёт только модель по `flight_airlines` (пусто) — то есть «подтвердит менеджер».
- Одинаков ли состав у разных отелей одного тура и даты (поэтому запрос на вариант, а не на группу).
- Как живая модель заполняет `choose_offers.airlines` (правило — в описании поля).
- Входят ли трансфер и страховка в тур Crystal Bay «Almaty Phuket Regular» на самом деле (в данных API их нет — список так и пишет).

## Настоящие выводы

Применено один раз к `stage-10-part-32a` от `main` `b08d6af9`, 2026-11-25. Коммиты: `5fc7d1c7` (задача 1), `209133d5` (2), `0859d7ac` (3), `a1fb3a5f` (4), `44b67e67` (5), `8c6c31d0` (6), затем документы.

**Задача 1.** Тесты падают: `list-facts.spec` — нет модуля `list-includes.js`. После: `types-ok`; `list-facts` 8/8, `offer-list` 55/55, `airlines` 4/4; eslint — чисто; prettier перенёс тест и одну строку `for` — план выровнен.

**Задача 2.** Тесты падают: `offer-list-facts.spec` 6 из 6, `samo-adapter-offer-package.int-spec` 3 из 3. После: `types-ok`; `offer-list-facts` 6/6, `offer-contents` 14/14, `samo-adapter-offer-package` 3/3, `samo-adapter-offer-flights` 3/3, `samo-offer-contents` 26/26, `ai-list-flights` 11/11; prettier перенёс тест — план выровнен.

**Задача 3.** Тесты падают: `offer-list-includes` 6 из 6, `offer-list.spec` 11, `settings-in-texts` (нет `PACKAGE_LINES`). При применении: имя `own` уже было в цикле дат — переименовано в `included` (план и код); ожидание теста про время было неверным (тур Kompas «… GDS» тоже регулярный — времени нет у обоих), ожидание строки дат — без питания и номера (они в шапке); упали ещё `offer-list.spec` по номерам строк (шапка короче на три строки) и проверки «трансфер шапки», `ai-tools.spec` и `ai-list-flights.spec` по строке «✈️ авиаперелёт (…)» — правки добавлены в шаг 1. После: `types-ok`; `offer-list-includes` 6/6, `offer-list` 55/55, `settings-in-texts` 7/7, `short-dash` 3/3, `ai-tools.spec` 45/45, `ai-list-flights` 11/11, `ai-hotel-variants-tool` 4/4, `ai-hotel-search-tool` 12/12, `ai-rooms-tool` 16/16, `ai-model-picks` 19/19, `ai-replies-instagram` 2/2.

**Задача 4.** Тесты падают: `ai-model-picks` 1 (второй новый тест — вход без `airlines` — проходил и до кода), `ai-list-flights` 2. При применении: типы — `PendingChoice.tours` нужен и в `ai-turn-choice.spec.ts`, проверка текста описания `search_tours` в `ai-tools.spec.ts` — правки добавлены в шаг 1; eslint — лишнее приведение типа и строка с `String(...)` в тестах — убраны (план и код); prettier перенёс одну строку теста. После: `types-ok`; `ai-model-picks` 21/21, `ai-list-flights` 13/13, `ai-tools.spec` 45/45, `ai-turn-choice` 5/5, `ai-hotel-variants-tool` 4/4, `ai-hotel-search-tool` 12/12, `ai-rooms-tool` 16/16, `tool-schema` 5/5, `settings-in-texts` 7/7, `ai-tools.int-spec` 19/19.

**Задача 5.** Тесты падают: `setting-lines.spec` 1, `ai-offer-details-tool.spec` 4. При применении: правки с пустым «Стало» оставляли лишнюю пустую строку (prettier) — у семи правок «Было» дополнено следующей строкой, задача применена заново до коммита. После: `pnpm typecheck` — Done (contracts, admin, api); `settings.spec` 137/137, `setting-lines` 5/5, `ai-offer-details-tool` 25/25, `settings-in-texts` 6/6, `short-dash` 3/3, `ai-tools.spec` 45/45, `settings.service` 14/14, `settings-api.int-spec` 35/35, админка `setting-text` 93/93; eslint, prettier — чисто.

**Задача 6.** Тесты падают: `eval-world.spec` 1 (у туров Пхукета нет названий). При применении: предел сценариев `ai-eval.spec` 150 (стало 151) — поднят до 160, правка добавлена в шаг 1. После: `types-ok`; `apps/api/src/ai/eval` — 14 файлов, 182/182; eslint, prettier — чисто.

**Соседние тесты одним прогоном** (`apps/api/src/ai`, `src/search`, `src/suppliers`, `src/settings`, `src/channels`, `packages/contracts`, админка `settings`): 173 файла, 2 135 из 2 136 — упал известный `samo-prices.spec.ts › a large answer` (время под нагрузкой; отдельно 67/67). Отдельно: `hotel-photos.int-spec` 4/4, `ai-tools.int-spec` 19/19, `test-chat-api` 5/5, `test-chat-runner` 12/12, `test-chat-tables` 4/4, админка `offer-card.spec` 17/17.

**Задача 7.** `pnpm typecheck` — Done (contracts, admin, api); eslint по всем изменённым файлам части — чисто; prettier (`.ts`, `.tsx`, `.json`, `.md`) — чисто; `drizzle-kit check` — «Everything's fine»; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `e2e-smoke.sh` — 4 passed, ошибок в журнале 0; `check-files.mjs` — 5 файлов, 0 расхождений; все 121 правки «Стало» — в коде ветки. Полный `pnpm check` не запускался (задание координатора).

**Исправления итоговой проверки (часть 32).** (1) `airlineNamedIn` принимает название модели, только если оно известное (`knownAirline`: список известных или названия прочитанных рейсов): последняя строка — `return named ? knownAirline(name) : undefined;`; «Charter», «Air», «Пхукет», «Алматы», «business class», «my seat», «Regular», «Phuket», «Almaty» не принимаются; неизвестное название («а/к Sunday Airlines block») идёт в список через `airlineOf(tour)`. (2) `AFTER_MARK` = `/(?:^|[\s(])а\s*\/\s*к\s+([^(),]+?)\s*(?:[(,].*|\s[-–—]\s.*)?$/iu` — примечание после « - » или запятой не входит в название; `FLIGHT_KIND_TAIL` начинается с `(?:^|\s+)` — «а/к GDS» авиакомпании не даёт. (3) `AI_RULES` (`ai-context.ts`): «советуя один-два варианта, назови», «Совет к подборке: один-два варианта,», «— «этот отель турфирма советует для спокойного отдыха с детьми»», «коротко посоветуй один-два варианта.»; `ai-context.spec`: `not.toContain('№2 турфирма советует')`; предел роста в `prompt-additions.spec` — ещё +14, отпечаток в `settings-in-texts.spec` — `ca2bcada…ea601` (оба — в плане 32c). (4) `ai-tools.ts`: `departureTimeOf` — `const time = isRegularOffer(offer.raw) ? undefined : readOfferRaw(offer.raw).departureTimes?.[0];`; `candidateView` — `const time = isRegularOffer(offer.raw) ? undefined : raw.departureTimes?.[0];` и `nightFlight(isRegularOffer(offer.raw) ? undefined : raw.departureTimes, data.nightUntil)`. Тесты (сначала падали, 5 штук): `list-facts.spec` — слова курорта, города и примечания не принимаются, «Sunday Airlines» идёт через `airlineOf`, примечание после « - » и запятой, «а/к GDS»; `ai-list-flights.spec` — у варианта с «Almaty Phuket Regular» нет `departure_time`; `ai-model-picks.spec` — у такого кандидата нет ни `departure_time`, ни `night_flight`.
