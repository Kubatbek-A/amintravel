# Этап 10, часть 24 — авиакомпания «(Air Arabia)», даты и шапка поиска на несколько номеров

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Задача 3 меняет список и цены (поиск на несколько номеров отдаёт даты, запрашивает рейсы), миграция **0063** меняет промпт — по заданию это часть с одной итоговой проверкой (opus); вид части решает координатор.

**Источник.** Задачи 8 и 3 турфирмы (тестовый чат 23.11.2026, `.claude/tasks/task.md`).

- Задача 8: тур «AE: Шарджа из Бишкека (Air Arabia)» — авиакомпания в скобках без метки, `airlineOf` её не понимает: в ответе поиска `airline: null`, шапка «✈️ авиаперелёт» без авиакомпании; клиент спросил — бот ответил про один вариант, потом «у остальных тоже». Заодно: шапка «ОАЭ из Бишкека» вместо «Дубай», строки «прилёт в Шарджу» нет.
- Задача 3: «январь. 3 номера по 2» — бот сказал «в январе только 27-е», хотя вылеты 06, 13, 20, 27 января были: поиск на несколько номеров не отдаёт `dates`/`cheapest_dates`; шапка «Китай из Бишкека» вместо «Хайнань».

Решение владельца 2026-11-23: поведение бота — через промпты. Данные (поля `airline`, `dates`, `cheapest_dates`, `dates_room`, шапка и строки списка) — в коде; правила для модели — новой версией `system.sales` (миграция 0063); в `AI_RULES` и описаниях инструментов — только факты о полях.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-24` от `main` `e5150b3e` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало» этого текста), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| `airlineOf` (`offer-list.ts`) | Только скобки с меткой: «(GDS: Flydubai)», «(BLOCK: SCAT)» | И скобки без метки — если имя известно: постоянный список `KNOWN_AIRLINES` (около 60 авиакомпаний направлений турфирмы; «Pegasus» — Pegasus Airlines) или начало имени, которое уже приходило в рейсах поставщика в этом процессе (`rememberAirlines`). «(Кемер)», «(раннее заселение)», «(BLOCK)» — не авиакомпания, как раньше |
| Авиакомпания без имени в туре | Нет | Рейсы списка уже запрошены (часть 6) и все рейсы туда — одной авиакомпании: она у вариантов этого тура (`flightsAirline`: «AIR ARABIA PJSC SHARJAH» → Air Arabia) — в шапке, если у всех, иначе строкой у варианта; модель получает её в `airline` |
| Список по отелю (`find_hotel_tours`) и Instagram | Авиакомпании разные — нигде не написаны | Строкой даты: «№1 12.01, ✈️ Flydubai — 7 ночей — …»; в Instagram — во второй строке отеля «…, ✈️ SCAT» |
| Шапка списка (`listPlace`) | Направление, найденное поиском, иначе `destination`; не русское имя направления — сразу курорт или страна («Китай», «ОАЭ») | Первое русское из: направление поиска, `direction` и `destination` модели — потом курорт или страна. Строка «прилёт в Шарджу» ищет город отеля по курорту, потом по шапке: со «ОАЭ» города не было — строки не было; с «Дубай» — есть |
| Поиск на несколько номеров | Без `dates`/`cheapest_dates`; рейсы списка не запрашиваются (`flights: { ask: false }`) | `dates`, `cheapest_dates` (окно) или `cheaper_date` (точная дата) первого номера — тем же запросом, что в обычном поиске (`#nearFields`, один запрос на поставщика, один запрос лимита оставлен рейсам); `dates_room` — чей это номер («2 взрослых»); рейсы списка — в пределе лимита поиска первого номера. Новый год и праздник — без дат, как в обычном поиске |
| `system.sales` | v11 на сервере | Новая версия (миграция **0063**): блок «Даты и авиакомпания списка» — не «только на эту дату», если `dates` нет или в нём больше одной даты; другие даты из `dates` с ценой «от»; `dates_room` — за один номер; одна авиакомпания у всех — в шапке, не повторять; спросили — про все варианты сразу; `airline` null — подтвердит менеджер |
| Описание `search_tours` | `airline — авиакомпания перелёта тура`; `dates — …` | + «(по названию тура, иначе по рейсам списка)»; + `dates_room` |
| `get_offer_details` | — | Имена авиакомпаний рейсов запоминаются (для скобок без метки) |
| `ai-eval` | — | `ru-124-rooms-other-dates` (Хайнань, 3 номера по 2: шапка «Хайнань из Бишкека», названы другие даты, нет «только на эту дату»), `ru-125-airline-of-each` (Абу-Даби: «✈️ Air Arabia» и «✈️ Etihad Airways» у вариантов; «какая авиакомпания?» — обе) |

**Не меняется.** Отбор и цены списка, лимит запросов поиска (`search.maxRequestsPerSearch`: даты и рейсы — в его пределе, как в обычном поиске), `AI_RULES` (его правило о датах окна уже есть), список вариантов отеля (`get_hotel_variants` — строка авиакомпании у варианта была).

## Решения автора

1. Шапка — общее исправление обоих путей (`listPlace` берёт первое русское имя из направления поиска, `direction` и `destination`). Почему на сервере направление поиска не дало «Хайнань»/«Дубай», без сервера проверить нельзя; вероятно, имя региона каталога не проходит проверку «только русские буквы» (в мире `ai-eval` Хайнань — «о. Хайнань», с точкой). Исправление не зависит от причины: имя клиента — следующее.
2. Строка «прилёт в Шарджу» (заодно замечено) по части 17 должна была быть: город отеля берётся по курорту («Jumeirah» — не город списка), потом по шапке; шапка «ОАЭ» город не называла — строки не было. С шапкой «Дубай» строка появляется (тест).
3. Известные авиакомпании — постоянный список в коде плюс имена из рейсов, запомненные в памяти процесса (до 300; после перезапуска — только постоянный список). В базу имена не пишутся: отдельной таблицы ради этого нет, а рейсы читаются в каждом поиске со списком.
4. Авиакомпания из рейсов — только когда у всех рейсов туда (или у всех рейсов дня, если рейс не один) одна авиакомпания: ложная строка хуже никакой (как в части 17).
5. Даты поиска на несколько номеров — по составу первого номера (цена «от» — за один номер этого состава, `dates_room`), одним запросом `nearDates` с запасом одного запроса лимита на рейсы. Рейсы — в пределе лимита поиска первого номера (`cached` или запросов меньше лимита), как в обычном поиске.
6. В `get_offer_details` авиакомпания по-прежнему только из тура (`airline`), рейсы там и так отдаются полями `flight_there`/`flight_back`; запоминаются только имена.
7. `ai-tables.int-spec.ts` падал на `main` (ждёт активную версию `system.sales` 6, после части 22 — 7): исправлен вместе со счётчиками 0063.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`. Админка не затронута — `e2e-smoke.sh` не нужен.
2. Живой поставщик, модель и сервер не используются.
3. Лимит запросов поиска не превышается: даты — `#nearFields` (`reserve: 1`), рейсы — только при запросах первого поиска меньше лимита.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/24-airline-rooms-dates.md`, рабочая папка — корень ветки.

---

### Task 1: Авиакомпания в скобках без метки и строки авиакомпании в списках

**Files:**
- Create: `apps/api/src/ai/airlines.ts`, `apps/api/src/ai/airlines.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-list.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/airlines.spec.ts`:

```ts
import type { FlightLeg } from '@amin/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  flightAirline,
  flightsAirline,
  forgetAirlines,
  knownAirline,
  rememberAirlines,
} from './airlines.js';
import { airlineOf } from './offer-list.js';

/*
 * The airlines of the tours (stage 10, part 24: the agency's task 8 of 23.11 — «AE: Шарджа из
 * Бишкека (Air Arabia)» had no airline in the list).
 */

const leg = (airline: string | null): FlightLeg => ({
  date: '2027-01-17',
  number: 'G9 313',
  airline,
  aircraft: null,
  departure: { town: null, airport: null, code: null, terminal: null, time: '04:10' },
  arrival: { town: null, airport: null, code: 'SHJ', terminal: null, time: '07:35' },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});

describe('the airlines of the tours (stage 10, part 24)', () => {
  afterEach(() => forgetAirlines());

  it('takes a name in brackets without a tag for an airline only when it is a known one', () => {
    expect(airlineOf('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Air Arabia');
    expect(airlineOf('AE: Шарджа из Бишкека (AIR ARABIA) - раннее заселение')).toBe('Air Arabia');
    expect(airlineOf('TR: Анталья из Бишкека (Pegasus)')).toBe('Pegasus Airlines');
    expect(airlineOf('TR: Анталья (Кемер)')).toBeUndefined();
    expect(airlineOf('HN: Санья из Бишкека (раннее заселение)')).toBeUndefined();
    expect(airlineOf('VN: Фукуок из Бишкека (BLOCK)')).toBeUndefined();
    // The tagged ones, as before.
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(knownAirline('FLY ARYSTAN')).toBe('FlyArystan');
  });

  it('takes a name the flights of a supplier gave, remembered, and forgets it', () => {
    const tour = 'XX: Город из Бишкека (Sunday Airlines)';
    expect(airlineOf(tour)).toBeUndefined();

    rememberAirlines({ there: [leg('SUNDAY AIRLINES LLC')], back: null });

    expect(airlineOf(tour)).toBe('Sunday Airlines');
    expect(knownAirline('Sun')).toBeUndefined();
    forgetAirlines();
    expect(airlineOf(tour)).toBeUndefined();
  });

  it('names the airline of the flights there as the customer reads it — one, else none', () => {
    expect(flightAirline('AIR ARABIA PJSC SHARJAH')).toBe('Air Arabia');
    expect(flightAirline('AIR ARABIA ABU DHABI')).toBe('Air Arabia Abu Dhabi');
    expect(flightAirline('EVAL AIR')).toBe('Eval Air');
    expect(flightAirline(null)).toBeUndefined();
    expect(flightsAirline({ there: [leg('AIR ARABIA PJSC SHARJAH')] })).toBe('Air Arabia');
    expect(
      flightsAirline({ there: null, thereOptions: [leg('Air Arabia'), leg('AIR ARABIA PJSC')] }),
    ).toBe('Air Arabia');
    expect(flightsAirline({ there: [leg('Air Arabia'), leg('Flydubai')] })).toBeUndefined();
    expect(flightsAirline({ there: [leg(null)] })).toBeUndefined();
    expect(flightsAirline({ there: null })).toBeUndefined();
  });

  it('takes no place in brackets for an airline — a short known name, a word of a remembered one', () => {
    rememberAirlines({ there: [leg('ALMATY AVIA'), leg('HAINAN AIRLINES')], back: null });

    expect(airlineOf('HN: Санья из Бишкека (Hainan)')).toBeUndefined();
    expect(airlineOf('TH: Пхукет из Алматы (Bangkok)')).toBeUndefined();
    expect(airlineOf('VN: Нячанг из Бишкека (Vietnam)')).toBeUndefined();
    expect(airlineOf('KZ: Тур из Бишкека (Almaty)')).toBeUndefined();
    expect(airlineOf('HN: Санья из Бишкека (Hainan Airlines)')).toBe('Hainan Airlines');
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(text).toContain('🍽️ питание — у каждого варианта своё');
    expect(text).not.toContain('🛏️');
  });
});
```

Стало:

```ts
    expect(text).toContain('🍽️ питание — у каждого варианта своё');
    expect(text).not.toContain('🛏️');
  });

  it('writes the airline in the line of each date when the tours differ (stage 10, part 24)', () => {
    const text = offerListText({
      kind: 'hotel_dates',
      offers: [
        WYNDHAM(1, '2027-01-12', 950),
        WYNDHAM(2, '2027-01-14', 990, {
          raw: { tour: 'AE: Шарджа из Бишкека (Air Arabia)', placement: 'DBL' },
        }),
      ],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });

    expect(text.split('\n')).toContain('✈️ авиаперелёт');
    expect(text.split('\n').slice(-2)).toEqual([
      '№1 12.01, ✈️ Flydubai — 7 ночей — 950 USD',
      '№2 14.01, ✈️ Air Arabia — 7 ночей — 990 USD',
    ]);
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list?.text).toContain('Хайнань из Алматы, 4 взрослых');
  });
});
```

Стало:

```ts
    expect(list?.text).toContain('Хайнань из Алматы, 4 взрослых');
  });
});

describe('the airline of the list (stage 10, part 24: the agency’s task 8)', () => {
  const sharjah = { tour: 'AE: Шарджа из Бишкека (Air Arabia)' };
  const block = { tour: 'CN: Хайнань из Бишкека (BLOCK)' };

  it('heads the list with the airline a tour names in brackets without a tag', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer({ raw: sharjah }), { ...TIANZE, raw: sharjah }],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text.split('\n')).toContain('✈️ авиаперелёт (Air Arabia)');
    expect(text).not.toMatch(/^✈️ Air Arabia$/mu);
  });

  it('takes the airline of the flights read for a tour that names none: in the head for all, else under the offer', () => {
    const offers = [offer({ raw: block }), { ...TIANZE, raw: block }];
    const all = offerListText({
      kind: 'hotels',
      offers,
      links: new Map(),
      place: 'Хайнань',
      departure: 'Бишкек',
      airlines: { ssaw: 'Hainan Airlines', tianze: 'Hainan Airlines' },
    });
    const one = offerListText({
      kind: 'hotels',
      offers,
      links: new Map(),
      place: 'Хайнань',
      departure: 'Бишкек',
      airlines: { ssaw: 'Hainan Airlines' },
    });

    expect(all.split('\n')).toContain('✈️ авиаперелёт (Hainan Airlines)');
    expect(one.split('\n')).toContain('✈️ авиаперелёт');
    expect(one.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
  });

  it('writes the airline of each hotel in Instagram when the tours differ', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer(), { ...TIANZE, raw: { tour: 'HN: Санья из Бишкека (BLOCK: SCAT)' } }],
      links: LINKS,
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;

    expect(list.text).toContain(
      '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room, ✈️ Air Astana',
    );
    expect(list.text).toContain(', ✈️ SCAT\n');
    expect(list.text).toContain('В стоимость входит: авиаперелёт, трансфер');
  });
});
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/airlines.spec.ts apps/api/src/ai/offer-list.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Error:" | head -6; done
```

Expected: `airlines.spec.ts` — модуля `./airlines.js` нет; `offer-list.spec.ts` — новые тесты падают (нет авиакомпании «(Air Arabia)», нет строк у дат и в Instagram).

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/airlines.ts`:

```ts
import type { OfferFlights } from '../search/offer-contents.js';
import { plain, supplierCase } from './ai-format.js';

/*
 * The airlines of the tours (stage 10, part 24: the agency's task 8 of 23.11 — the tour «AE: Шарджа
 * из Бишкека (Air Arabia)» names its airline in brackets without a tag, and the list had none). A
 * name in such brackets is an airline only when it is a known one: of KNOWN_AIRLINES, or the
 * beginning of a name the flights of a supplier gave in this process (rememberAirlines) — a resort
 * or a note in brackets («(Кемер)», «(раннее заселение)») is not one. The airline of a flight is
 * named as the customer reads it: the known name it begins with («AIR ARABIA PJSC SHARJAH» — Air
 * Arabia). The names remembered live in the memory of the process: after a restart KNOWN_AIRLINES
 * holds alone.
 */

/** The airlines the tours of the agency fly, as the customer reads them. */
export const KNOWN_AIRLINES: readonly string[] = [
  'Air Arabia',
  'Air Arabia Abu Dhabi',
  'Flydubai',
  'Emirates',
  'Etihad Airways',
  'Qatar Airways',
  'Saudia',
  'Flynas',
  'Gulf Air',
  'Oman Air',
  'SalamAir',
  'Jazeera Airways',
  'Kuwait Airways',
  'Air Astana',
  'FlyArystan',
  'SCAT',
  'Qazaq Air',
  'Air Manas',
  'Avia Traffic Company',
  'Aero Nomad',
  'TezJet',
  'Asman Airlines',
  'Uzbekistan Airways',
  'Somon Air',
  'Belavia',
  'Turkish Airlines',
  'Pegasus Airlines',
  'AJet',
  'SunExpress',
  'Corendon Airlines',
  'Southwind Airlines',
  'Aeroflot',
  'Rossiya',
  'S7 Airlines',
  'Ural Airlines',
  'Pobeda',
  'Red Wings',
  'Nordwind',
  'Azur Air',
  'Royal Flight',
  'Yamal',
  'iFly',
  'China Southern Airlines',
  'China Eastern Airlines',
  'Air China',
  'Hainan Airlines',
  'Sichuan Airlines',
  'Xiamen Airlines',
  'Shenzhen Airlines',
  'Vietnam Airlines',
  'VietJet Air',
  'Bamboo Airways',
  'Thai Airways',
  'Thai AirAsia',
  'AirAsia',
  'Thai Lion Air',
  'Bangkok Airways',
  'SriLankan Airlines',
  'IndiGo',
  'Air India',
  'Egyptair',
  'Air Cairo',
  'Nesma Airlines',
  'Wizz Air',
  'Korean Air',
  'Malaysia Airlines',
  'Singapore Airlines',
];

/**
 * The short names of KNOWN_AIRLINES (shortOf) that are places — «(Hainan)», «(Bangkok)» in the
 * brackets of a tour are a resort or a region, not Hainan Airlines or Bangkok Airways.
 */
const PLACE_WORDS: ReadonlySet<string> = new Set([
  'hainan',
  'sichuan',
  'xiamen',
  'shenzhen',
  'vietnam',
  'thai',
  'bangkok',
  'malaysia',
  'singapore',
  'kuwait',
  'qatar',
  'uzbekistan',
  'ural',
  'asman',
]);

/** The names of the flights remembered at most; the oldest is forgotten first. */
const REMEMBERED_MAX = 300;
/** A name of brackets shorter than this (its letters) is not compared with those remembered. */
const REMEMBERED_MIN_LETTERS = 4;
/** The words of the names of the airlines of the flights read (wordsOf). */
const remembered = new Set<string>();

/** «AIR ARABIA PJSC, Sharjah» → «air arabia pjsc sharjah». */
const wordsOf = (name: string): string =>
  (name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ');
/** The words without the spaces: «Fly Arystan» is FlyArystan. */
const squashed = (words: string): string => words.replace(/ /gu, '');
/** A known name without «Airlines» or «Airways» at its end: «Pegasus» is Pegasus Airlines. */
const shortOf = (words: string): string => words.replace(/ (?:airlines|airways)$/u, '');
/** A name of brackets as the customer reads it: a short name of capitals is its own («SCAT»). */
const ownName = (name: string): string => (/^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name));

/**
 * The airline a name of brackets of a tour is (stage 10, part 24): the known one it names, else
 * itself when it begins a name the flights gave; undefined — not an airline.
 */
export function knownAirline(said: string): string | undefined {
  const name = plain(said, 60);
  const words = wordsOf(name);
  if (words === '') return undefined;
  const known = KNOWN_AIRLINES.find((one) => {
    const own = wordsOf(one);
    const short = shortOf(own);
    const keys = short === own || PLACE_WORDS.has(short) ? [own] : [own, short];
    return keys.some((key) => squashed(key) === squashed(words));
  });
  if (known !== undefined) return known;
  if (squashed(words).length < REMEMBERED_MIN_LETTERS) return undefined;
  for (const one of remembered) {
    // One word only by the whole name: «(Almaty)» is not ALMATY AVIA.
    if (one === words || (words.includes(' ') && one.startsWith(`${words} `))) {
      return ownName(name);
    }
  }
  return undefined;
}

/**
 * The airline of a flight as the customer reads it: the longest known name it begins with
 * («AIR ARABIA PJSC SHARJAH» — Air Arabia), else its own in normal case; undefined — none.
 */
export function flightAirline(name: string | null | undefined): string | undefined {
  const said = plain(name ?? '', 60);
  const words = wordsOf(said);
  if (words === '') return undefined;
  let best: string | undefined;
  for (const one of KNOWN_AIRLINES) {
    const own = wordsOf(one);
    const begins = words === own || words.startsWith(`${own} `);
    if (begins && (best === undefined || one.length > best.length)) best = one;
  }
  return best ?? supplierCase(said);
}

/**
 * The one airline of the flights there of a tour (stage 10, part 24): of its flights, else of the
 * flights of the day it flies one of; undefined — none, a flight of no airline, or two airlines.
 */
export function flightsAirline(
  flights: Pick<OfferFlights, 'there' | 'thereOptions'>,
): string | undefined {
  const names = (flights.there ?? flights.thereOptions ?? []).map((leg) =>
    flightAirline(leg.airline),
  );
  if (names.length === 0 || names.some((one) => one === undefined)) return undefined;
  return new Set(names).size === 1 ? names[0] : undefined;
}

/** Remembers the names of the airlines of the flights read (knownAirline compares with them). */
export function rememberAirlines(
  flights: Pick<OfferFlights, 'there' | 'back' | 'thereOptions' | 'backOptions'>,
): void {
  const legs = [
    ...(flights.there ?? []),
    ...(flights.back ?? []),
    ...(flights.thereOptions ?? []),
    ...(flights.backOptions ?? []),
  ];
  for (const leg of legs) {
    const words = wordsOf(plain(leg.airline ?? '', 60));
    if (words === '' || remembered.has(words)) continue;
    const oldest = remembered.values().next();
    if (remembered.size >= REMEMBERED_MAX && oldest.done !== true) remembered.delete(oldest.value);
    remembered.add(words);
  }
}

/** Forgets the names remembered (the tests). */
export function forgetAirlines(): void {
  remembered.clear();
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
} from './ai-format.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
} from './ai-format.js';
import { knownAirline } from './airlines.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  onRequest?: ReadonlySet<string>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

Стало:

```ts
  onRequest?: ReadonlySet<string>;
  /**
   * The airline of an offer whose tour names none, by the flights of the list read (stage 10, part
   * 24: flightsAirline), by the id of the offer; none — the tours' only.
   */
  airlines?: Readonly<Record<string, string>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The airline of a tour of SAMO (`price.tour`, kept as `offers.raw.tour`): the name in its last
 * brackets after a tag of capitals — «HN: Санья из Алматы (BLOCK: Air Astana)», «AE: Дубай из
 * Бишкека (GDS: Flydubai)», «HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение» (a note after
 * the brackets: part 5h); undefined when the tour has no such brackets (a resort in brackets is
 * not an airline).
 */
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(
    plain(tour, 200),
  )?.[1];
  if (name === undefined || !/[A-Za-z]/.test(name)) return undefined;
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
}
```

Стало:

```ts
/**
 * The airline of a tour of SAMO (`price.tour`, kept as `offers.raw.tour`): the name in its last
 * brackets after a tag of capitals — «HN: Санья из Алматы (BLOCK: Air Astana)», «AE: Дубай из
 * Бишкека (GDS: Flydubai)», «HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение» (a note after
 * the brackets: part 5h); stage 10, part 24 (the agency's task 8): the name in its last brackets
 * without a tag when it is a known airline (knownAirline) — «AE: Шарджа из Бишкека (Air Arabia)»;
 * undefined for any other (a resort or a note in brackets is not an airline).
 */
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const text = plain(tour, 200);
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
  if (name === undefined) {
    const bare = /\(\s*([^():]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
    return bare === undefined ? undefined : knownAirline(bare);
  }
  if (!/[A-Za-z]/.test(name)) return undefined;
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
}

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

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  lines.push(
    'В стоимость входит:',
```

Стало:

```ts
  const airlines = offers.map((offer, at) => airlineOfOffer(input, offer, raws[at]!.tour));
  const airline = common(airlines);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  lines.push(
    'В стоимость входит:',
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const ownAirline = airline === undefined ? airlineOf(raws[at]!.tour) : undefined;
```

Стало:

```ts
    const ownAirline = airline === undefined ? airlines[at] : undefined;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  const lines: string[] = [
```

Стало:

```ts
  const airlines = offers.map((offer, at) => airlineOfOffer(input, offer, raws[at]!.tour));
  const airline = common(airlines);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  const lines: string[] = [
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    lines.push(
      `${offerLabel(offer.index)} ${[shortDayOf(offer.checkIn), ...timeWords(offer)].join(', ')} — ${stay} — ${formatMoney(offer.price, offer.currency)}`,
    );
```

Стало:

```ts
    // The airline of each date when they differ (stage 10, part 24: the agency's task 8).
    const own = airline === undefined ? airlines[at] : undefined;
    const when = [
      shortDayOf(offer.checkIn),
      ...timeWords(offer),
      ...(own === undefined ? [] : [`✈️ ${own}`]),
    ];
    lines.push(
      `${offerLabel(offer.index)} ${when.join(', ')} — ${stay} — ${formatMoney(offer.price, offer.currency)}`,
    );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
```

Стало:

```ts
  const airlines = new Map(
    offers.map((offer, at) => [offer.id, airlineOfOffer(input, offer, raws[at]!.tour)]),
  );
  const airline = common([...airlines.values()]);
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const beach = beachLineText(input.beachLines?.[offer.id]);
    const arrival = input.arrivals?.[offer.id];
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
```

Стало:

```ts
    const beach = beachLineText(input.beachLines?.[offer.id]);
    const arrival = input.arrivals?.[offer.id];
    // The airline of each hotel when they differ (stage 10, part 24: the agency's task 8).
    const ownAirline = airline === undefined ? airlines.get(offer.id) : undefined;
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
        ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
        ...(room === '' || parts !== undefined ? [] : [room]),
      ].join(', '),
```

Стало:

```ts
        ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
        ...(room === '' || parts !== undefined ? [] : [room]),
        ...(ownAirline === undefined ? [] : [`✈️ ${ownAirline}`]),
      ].join(', '),
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/airlines.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add -A apps/api
git commit -m "feat(ai): the airline of a tour in brackets without a tag, of the flights read, under each date and hotel

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Шапка списка, авиакомпания из рейсов, даты и рейсы поиска на несколько номеров

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(latin.list!.text.split('\n')[1]).toBe('Дадунхай из Бишкека');
  });
```

Стало:

```ts
    expect(latin.list!.text.split('\n')[1]).toBe('Дадунхай из Бишкека');
  });

  it('heads the list with the customer’s destination when the direction found is no place in Russian letters (stage 10, part 24)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = JSON.stringify({
      ...SEARCH,
      country: 'Китай',
      budget_max: null,
      budget_currency: null,
      destination: 'Хайнань',
    });
    const dotted: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'о. Хайнань' };
    const russian: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'Санья' };

    const named = await toolsFinding(dotted).call('search_tours', china, context);
    const found = await toolsFinding(russian).call('search_tours', china, context);

    expect(named.list!.text.split('\n')[1]).toBe('Хайнань из Бишкека');
    // A direction of Russian letters heads it, as before (stage 10, part 3).
    expect(found.list!.text.split('\n')[1]).toBe('Санья из Бишкека');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'airline — авиакомпания перелёта тура (по названию тура, иначе по рейсам списка)',
    );
    expect(description).toContain(
      'dates_room — поиск на несколько номеров: цены dates, cheapest_dates и cheaper_date — за один номер этого состава',
    );
  });
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
/**
 * The tools over OFFERS; `failing` — the search of that many adults fails at every supplier;
 * `lead` — what AiLeads answers (stage 10, part 18).
 */
function world(failing?: number, lead?: AiLeadOutcome) {
```

Стало:

```ts
/** What the tools have besides (stage 10, part 24). */
interface More {
  /** SearchService.nearDates. */
  nearDates?: ConstructorParameters<typeof AiTools>[0]['nearDates'];
  /** OfferContents.listFlights. */
  listFlights?: NonNullable<ConstructorParameters<typeof AiTools>[13]>['listFlights'];
  /** The direction each search found (stage 10, part 3). */
  direction?: string;
}

/**
 * The tools over OFFERS; `failing` — the search of that many adults fails at every supplier;
 * `lead` — what AiLeads answers (stage 10, part 18); `more` — the dates, the flights and the
 * direction (stage 10, part 24).
 */
function world(failing?: number, lead?: AiLeadOutcome, more: More = {}) {
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
    };
  };
```

Стало:

```ts
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
      ...(more.direction === undefined ? {} : { direction: more.direction }),
    };
  };
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
        return Promise.resolve(listed);
      },
    },
    { options: unused },
```

Стало:

```ts
        return Promise.resolve(listed);
      },
      ...(more.nearDates === undefined ? {} : { nearDates: more.nearDates }),
    },
    { options: unused },
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
    { create: () => (lead === undefined ? unused() : Promise.resolve(lead)) },
    { active: () => Promise.resolve(new Map()) },
  );
```

Стало:

```ts
    { create: () => (lead === undefined ? unused() : Promise.resolve(lead)) },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      forOffer: unused,
      ...(more.listFlights === undefined ? {} : { listFlights: more.listFlights }),
    },
  );
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      total_all_rooms: formatMoney(2_700, 'USD'),
    });
  });
});
```

Стало:

```ts
      total_all_rooms: formatMoney(2_700, 'USD'),
    });
  });
});

describe('the dates, the flights and the head of a search of several rooms (stage 10, part 24)', () => {
  const TWO = { adults: 2, children_ages: [] };
  const SIX = { ...SEARCH, adults: 6, rooms: [TWO, TWO, TWO] };
  const row = (checkIn: string, price: number) => ({
    checkIn,
    nights: 7,
    price,
    currency: 'USD',
    priceKgs: null,
  });

  it('gives the dates of the window of the first room — the price of one room — and asks the flights of the list', async () => {
    const near: { adults: number; reserve: number | undefined }[] = [];
    const asked: boolean[] = [];
    const { tools } = world(undefined, undefined, {
      nearDates: (query, _searched, ask) => {
        near.push({ adults: query.adults, reserve: ask.reserve });
        return Promise.resolve({
          rows: [row('2026-12-01', 950), row('2026-12-05', 900), row('2026-12-08', 990)],
          requests: 1,
        });
      },
      listFlights: (_offers, _waitMs, options) => {
        asked.push(options.ask);
        return Promise.resolve(undefined);
      },
    });

    const result = await tools.call('search_tours', JSON.stringify(SIX), context);

    expect(near).toEqual([{ adults: 2, reserve: 1 }]);
    expect(result.output).toMatchObject({
      status: 'found',
      rooms: 3,
      dates: [
        `2026-12-01: от ${formatMoney(950, 'USD')}`,
        `2026-12-05: от ${formatMoney(900, 'USD')}`,
        `2026-12-08: от ${formatMoney(990, 'USD')}`,
      ],
      cheapest_dates: [
        { check_in: '2026-12-05', price: formatMoney(900, 'USD') },
        { check_in: '2026-12-01', price: formatMoney(950, 'USD') },
        { check_in: '2026-12-08', price: formatMoney(990, 'USD') },
      ],
      dates_room: '2 взрослых',
    });
    expect(asked).toEqual([true]);
  });

  it('lists the rooms when the request of the dates fails', async () => {
    const { tools } = world(undefined, undefined, {
      nearDates: () => Promise.reject(new Error('down')),
    });

    const result = await tools.call('search_tours', JSON.stringify(SIX), context);

    expect(result.output).toMatchObject({ status: 'found', rooms: 3 });
    expect(result.list?.text).toContain('Бишкека');
  });

  it('gives no dates over the New Year', async () => {
    const near: number[] = [];
    const { tools } = world(undefined, undefined, {
      nearDates: (query) => {
        near.push(query.adults);
        return Promise.resolve({ rows: [row('2026-12-01', 950)], requests: 1 });
      },
    });

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SIX, new_year: true }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'found' });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('dates_room');
    expect(near).toEqual([]);
  });

  it('heads the list with the customer’s destination when the direction found is no place in Russian letters', async () => {
    const { tools } = world(undefined, undefined, { direction: 'о. Хайнань' });

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SIX, country: 'Китай', destination: 'Хайнань' }),
      context,
    );

    expect(result.list?.text.split('\n')[1]).toBe('Хайнань из Бишкека');
  });
});
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
} from '../search/offer-contents.js';
import { AI_RULES } from './ai-context.js';
```

Стало:

```ts
} from '../search/offer-contents.js';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('(no_route — как сказано в его message)');
    expect(AI_RULES).not.toContain('other_departures, departures_with_route');
  });
});
```

Стало:

```ts
    expect(AI_RULES).toContain('(no_route — как сказано в его message)');
    expect(AI_RULES).not.toContain('other_departures, departures_with_route');
  });
});

describe('the airline and the head of the list (stage 10, part 24: the agency’s tasks 8 and 3)', () => {
  it('takes the airline of the flights read for the tour that names none: under its offers, and for the model', async () => {
    const { tools } = toolsWith(resultsOf(2), LATE);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    // The flights are of the tour of №1 and №2 (LATE): №3 has no airline known.
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['airline'])).toEqual(['Eval Air', 'Eval Air', null]);
    const lines = result.list!.text.split('\n');
    expect(lines).toContain('✈️ авиаперелёт');
    expect(lines.filter((line) => line === '✈️ Eval Air')).toHaveLength(2);
  });

  it('heads a list of Dubai by the customer’s place when the direction found is in Latin — the arrival in Sharjah under each hotel, the airline of «(Air Arabia)» in the head', async () => {
    const dubai = (offer: OfferSummary, at: number): ShownOffer => {
      const one = shownOf(offer, at);
      return {
        ...one,
        resortName: 'Jumeirah',
        raw: { ...one.raw, tour: 'AE: Шарджа из Бишкека (Air Arabia)' },
      };
    };
    const found: AiSearchResults = { ...resultsOf(2), direction: 'Dubai Region' };
    const { tools } = toolsWith(found, undefined, undefined, dubai);

    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...JSON.parse(HAINAN), country: 'ОАЭ', destination: 'Дубай' }),
      CONTEXT,
    );

    const text = result.list!.text;
    expect(text.split('\n')[1]).toBe('Дубай из Бишкека');
    expect(text.split('\n')).toContain('✈️ авиаперелёт (Air Arabia)');
    expect(text.match(/^✈️ прилёт в Шарджу$/gmu)).toHaveLength(3);
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      airline: 'Air Arabia',
      arrival: 'прилёт в Шарджу',
    });
  });
});
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-list-flights.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Error:" | head -8; done
```

Expected: новые тесты падают — шапка «Китай/Кемер/ОАЭ из Бишкека», нет `dates`, рейсы `ask: false`, `airline` null у №1 и №2.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { arrivalCity, arrivalElsewhere, arrivalWords } from './arrival.js';
```

Стало:

```ts
import { flightsAirline, rememberAirlines } from './airlines.js';
import { arrivalCity, arrivalElsewhere, arrivalWords } from './arrival.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  channel?: Channel;
  destination: string | null;
  query: SearchQuery;
```

Стало:

```ts
  channel?: Channel;
  /**
   * The names of the place of the list, the first in Russian heading it (listPlace): the direction
   * the search found, the direction and the destination the model passed (stage 10, part 24).
   */
  places: readonly (string | null)[];
  query: SearchQuery;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * Where a list of hotels goes, in its head (stage 6, part 5h; the owner's test of 2026-11-02:
 * «China из Бишкека» for Hainan): the destination as the customer names it, else the one resort
 * of the offers, else the resort or the country searched — in Russian only; null for none.
 */
function listPlace(
  destination: string | null,
  query: { country: string; resorts: readonly string[] },
  offers: readonly { resortName: string }[],
): string | null {
  const russian = (name: string | undefined) => {
    const text = name === undefined ? '' : plain(name, 40);
    return CYRILLIC_PLACE.test(text) ? text : undefined;
  };
  const resorts = new Set(offers.map((offer) => plain(offer.resortName, 40)));
  return (
    russian(destination ?? undefined) ??
```

Стало:

```ts
/**
 * Where a list of hotels goes, in its head (stage 6, part 5h; the owner's test of 2026-11-02:
 * «China из Бишкека» for Hainan): the first of `places` in Russian — the direction the search
 * found, the direction and the destination the model passed (stage 10, part 24: the agency's tasks
 * 3 and 8 — «Китай» for Хайнань, «ОАЭ» for Дубай, when the name of the direction found was no place
 * of Russian letters only) — else the one resort of the offers, else the resort or the country
 * searched — in Russian only; null for none.
 */
function listPlace(
  places: readonly (string | null)[],
  query: { country: string; resorts: readonly string[] },
  offers: readonly { resortName: string }[],
): string | null {
  const russian = (name: string | null | undefined) => {
    const text = name === null || name === undefined ? '' : plain(name, 40);
    return CYRILLIC_PLACE.test(text) ? text : undefined;
  };
  const resorts = new Set(offers.map((offer) => plain(offer.resortName, 40)));
  return (
    places.map((one) => russian(one)).find((one) => one !== undefined) ??
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const place = listPlace(setup.destination, query, listed);
```

Стало:

```ts
    const place = listPlace(setup.places, query, listed);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const onRequest = new Set(
      listed.filter((offer) => offer.hotelAvailability === 'request').map((offer) => offer.id),
    );
    const listInput = {
```

Стало:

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
    const onRequest = new Set(
      listed.filter((offer) => offer.hotelAvailability === 'request').map((offer) => offer.id),
    );
    const listInput = {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
```

Стало:

```ts
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals }),
      ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          airline: airlineOf(tour) ?? null,
          guest_rating: ratingWords(ratings.get(offer.id)),
```

Стало:

```ts
          // The tour's, else its flights' (stage 10, part 24).
          airline: airlineOf(tour) ?? airlines[offer.id] ?? null,
          guest_rating: ratingWords(ratings.get(offer.id)),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // The direction chosen heads the list (stage 10, part 3).
          destination: found.direction ?? input.destination,
```

Стало:

```ts
          // The direction chosen heads the list (stage 10, part 3); its name not in Russian — the
          // model's (stage 10, part 24).
          places: [found.direction ?? null, input.direction, input.destination],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
   * room: nothing_found, rooms_not_matched. The flights of the list are not asked: the requests
   * went to the rooms.
   */
```

Стало:

```ts
   * room: nothing_found, rooms_not_matched. Stage 10, part 24 (the agency's tasks 3 and 8): the
   * dates of the window of the first room as search_tours gives them (#nearFields: the price of
   * one room of its party, `dates_room`), and the flights of the list within the limit of the
   * requests of its search (one is left to them by the dates).
   */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const [pageSize, rates] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
    ]);
```

Стало:

```ts
    const [pageSize, rates, requestLimit] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
      // The flights of the list are within it (stage 10, part 24), as in search_tours.
      this.settings.get('search.maxRequestsPerSearch'),
    ]);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const picked = roomsList(combos, pageSize, agency);
```

Стало:

```ts
    // The dates of the window of the first room (stage 10, part 24: the agency's task 3 — «в январе
    // только 27-е» while 06, 13, 20 and 27 had tours), as search_tours asks them: the prices of one
    // room of its party, a request of its limit left to the flights; none over the New Year or an
    // occasion (their dates are the holiday's).
    const firstParty = parties[0]!;
    const dates: Promise<Record<string, unknown>> =
      holds.newYear === true || holds.occasion !== undefined
        ? Promise.resolve({})
        : this.#nearFields(
            first,
            { ...whole, adults: firstParty.adults, childrenAges: [...firstParty.childrenAges] },
            { direction: input.direction, destination: input.destination },
            true,
          )
            .then((got) =>
              Object.keys(got).length === 0
                ? got
                : { ...got, dates_room: partyWords(firstParty.adults, firstParty.childrenAges) },
            )
            .catch(() => ({}));
    const picked = roomsList(combos, pageSize, agency);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        destination: first.direction ?? input.destination,
        query,
        departure: query.departure,
        flights: { ask: false },
```

Стало:

```ts
        places: [first.direction ?? null, input.direction, input.destination],
        query,
        departure: query.departure,
        // The flights of the list's tour (stage 10, part 24: its airline, the days of rest) within
        // the limit of the first room's search, as search_tours: its dates left a request.
        flights: {
          ask:
            first.cached ||
            first.suppliers.reduce((sum, one) => sum + one.requests, 0) < requestLimit,
        },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        rooms: rooms.length,
        offers,
        ...rest,
```

Стало:

```ts
        rooms: rooms.length,
        offers,
        ...(await dates),
        ...rest,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const about = hotel.status === 'found' ? hotel : undefined;
        const arrival = arrivalElsewhere([offer.resortName], arrivalCity(contents.there, raw.tour));
```

Стало:

```ts
        const about = hotel.status === 'found' ? hotel : undefined;
        // The names of the airlines of its flights (stage 10, part 24: the tours that name one in
        // brackets without a tag).
        rememberAirlines(contents);
        const arrival = arrivalElsewhere([offer.resortName], arrivalCity(contents.there, raw.tour));
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
airline — авиакомпания перелёта тура, null — не указана; price_level
```

Стало:

```ts
airline — авиакомпания перелёта тура (по названию тура, иначе по рейсам списка), null — не указана; price_level
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
dates — самая низкая цена каждой даты вылета окна. cheaper_date
```

Стало:

```ts
dates — самая низкая цена каждой даты вылета окна; dates_room — поиск на несколько номеров: цены dates, cheapest_dates и cheaper_date — за один номер этого состава. cheaper_date
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-occasion.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-turn-choice.spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts apps/api/src/ai/tool-schema.spec.ts apps/api/test/ai-tools.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "feat(ai): the head of a list by the customer's place, the airline of its flights, the dates and the flights of a search of several rooms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Правило продаж «Даты и авиакомпания списка» — миграция 0063

**Files:**
- Create: `apps/api/drizzle/0063_sales_dates_airline.sql`, `apps/api/drizzle/meta/0063_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  SALES_ADDITION,
  SALES_FLEXIBILITY,
```

Стало:

```ts
  SALES_ADDITION,
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0061 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0061_sales_one_question.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0061 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0061_sales_one_question.sql'),
  'utf8',
);
const MIGRATION_0063 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0063_sales_dates_airline.sql'),
  'utf8',
);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  it('puts the prompt of the handoff after the sales, before the style', () => {
```

Стало:

```ts
  it('adds «Даты и авиакомпания списка» to the sales by migration 0063, word for word (stage 10, part 24)', () => {
    const [first] = SALES_DATES_AIRLINE.split('\n');
    expect(quotedIn(MIGRATION_0063)).toEqual([SALES_DATES_AIRLINE, first]);
    for (const line of SALES_DATES_AIRLINE.split('\n').slice(1)) {
      expect(line.startsWith('— ')).toBe(true);
    }
    // A block of its own: no block before has its first line.
    for (const block of [
      SALES_ADDITION,
      STYLE_ADDITION,
      ROLE_ADDITION,
      HANDOFF_PROMPT,
      SALES_FLEXIBILITY,
    ]) {
      expect(block).not.toContain(first);
    }
    expect(SALES_DATES_AIRLINE).toContain(
      '— Не пиши «только на эту дату» и «других дат нет», если поля dates нет или в нём больше одной даты.',
    );
    expect(SALES_DATES_AIRLINE).toContain('dates_room');
    expect(SALES_DATES_AIRLINE).toContain('она уже в шапке списка: в ответе её не повторяй');
    expect(SALES_DATES_AIRLINE).toContain('ответь сразу про все варианты списка');
    // AI_RULES keeps the facts of the fields only (the owner, 2026-11-23: the manner — by the prompts).
    expect(AI_RULES).not.toContain('только на эту дату');
    expect(AI_RULES).not.toContain('dates_room');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
import { SALES_FLEXIBILITY } from '../src/ai/prompt-additions.js';
```

Стало:

```ts
import { SALES_DATES_AIRLINE, SALES_FLEXIBILITY } from '../src/ai/prompt-additions.js';
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 63 });
```

Стало:

```ts
    expect(result).toEqual({ applied: 64 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0061 (stage 10, part 22): one question once, the ages taken by assumption.
      { key: 'system.sales', version: 7, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

Стало:

```ts
      // Migration 0061 (stage 10, part 22): one question once, the ages taken by assumption.
      { key: 'system.sales', version: 7, active: false },
      // Migration 0063 (stage 10, part 24): the dates and the airline of the list.
      { key: 'system.sales', version: 8, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '64' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '64' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 63 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 64 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '64' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061), the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

Стало:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061), the refused pages of part 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // customers of part 20 (0060), one question once of part 22 (0061), the refused pages of part
    // 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

Стало:

```ts
    // customers of part 20 (0060), one question once of part 22 (0061), the refused pages of part
    // 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0060, one question once of part 22 (0061) and the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 3 });
```

Стало:

```ts
    // 0060, one question once of part 22 (0061), the refused pages of part 23 (0062) and the dates
    // and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 4 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect(await rows()).toEqual(untouched);
```

Стало:

```ts
    // 0062 and the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
    expect(await rows()).toEqual(untouched);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061), the
    // refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

Стало:

```ts
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061), the
    // refused pages of part 23 (0062), the dates and the airline of part 24 (0063).
    expect(await runMigrations(url)).toEqual({ applied: 13 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0061 (stage 10, part 22): that text and the block «Один вопрос — один раз».
      { version: 11, active: true },
    ]);
    expect(sales.at(-5)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-3)!
        .content.startsWith(
          `${sales.at(-4)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-3)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-1)!.content).toBe(`${sales.at(-2)!.content}\n\n${SALES_FLEXIBILITY}`);
```

Стало:

```ts
      // 0061 (stage 10, part 22): that text and the block «Один вопрос — один раз».
      { version: 11, active: false },
      // 0063 (stage 10, part 24): that text and the block «Даты и авиакомпания списка».
      { version: 12, active: true },
    ]);
    expect(sales.at(-6)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-4)!
        .content.startsWith(
          `${sales.at(-5)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-4)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-2)!.content).toBe(`${sales.at(-3)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-1)!.content).toBe(`${sales.at(-2)!.content}\n\n${SALES_DATES_AIRLINE}`);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '64' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.sales 6 false',
      'system.sales 7 true',
      'system.style 1 false',
```

Стало:

```ts
      'system.sales 6 false',
      'system.sales 7 false',
      'system.sales 8 true',
      'system.style 1 false',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0061 and the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
```

Стало:

```ts
    // 0061 alone: the versions of the sales after it are of 0063 (stage 10, part 24).
    const upTo0061 = await migrationsUpTo('0061_sales_one_question');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0061.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0061.remove();
    }
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { version: 9, active: true, content: `Свои правила продаж.\n\n${SALES_FLEXIBILITY}` },
    ]);
  });
});
```

Стало:

```ts
      { version: 9, active: true, content: `Свои правила продаж.\n\n${SALES_FLEXIBILITY}` },
    ]);
  });

  it('adds «Даты и авиакомпания списка» to the active sales once: 0063 run again keeps the versions, an owner’s text gets it too (stage 10, part 24)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0062_page_rejected');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0061 = (await sales()).at(-1)!;
    expect(of0061).toMatchObject({ version: 7, active: true });

    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect((await sales()).slice(-2)).toEqual([
      { ...of0061, active: false },
      { version: 8, active: true, content: `${of0061.content}\n\n${SALES_DATES_AIRLINE}` },
    ]);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0063_sales_dates_airline.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0063 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0063();
      expect(await sales()).toHaveLength(8);
      // An administrator's text: the block at its end, as 0061 did.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 9, 'Свои правила продаж.', true)",
      );
      await run0063();
      await run0063();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      { version: 9, active: false, content: 'Свои правила продаж.' },
      { version: 10, active: true, content: `Свои правила продаж.\n\n${SALES_DATES_AIRLINE}` },
    ]);
  });
});
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0061; part 23: 0062).
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

Стало:

```ts
    // 0061; part 23: 0062; part 24: 0063).
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0062 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages).
    expect(reopened).toBe(23);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 23 });
```

Стало:

```ts
    // 0040 to 0063 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages;
    // part 24: the dates and the airline of the list).
    expect(reopened).toBe(24);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 24 });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      await readFile(new URL('../drizzle/0061_sales_one_question.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
      await readFile(new URL('../drizzle/0061_sales_one_question.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 24: the dates and the airline of the list.
  const run0063 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0063_sales_dates_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 7
```

Стало:

```ts
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh; 0063
      // (part 24): the eighth.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 8
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0061();
    expect((await sales()).version).toBe(7);
  });
```

Стало:

```ts
    await run0061();
    expect((await sales()).version).toBe(7);
    await run0063();
    expect((await sales()).version).toBe(8);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);

    // Run again: nothing new.
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);

    // Run again: nothing new.
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0061();
    expect(await versionsOf('system.sales')).toHaveLength(7);
```

Стало:

```ts
    await run0061();
    await run0063();
    expect(await versionsOf('system.sales')).toHaveLength(8);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await store.activate('system.sales', 7);
  });
```

Стало:

```ts
    await store.activate('system.sales', 8);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.sales')?.version).toBe(7);
```

Стало:

```ts
    expect(active.get('system.sales')?.version).toBe(8);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have seven versions since migration 0061 (stage 10, part 22).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 9, active: true },
```

Стало:

```ts
    // The sales have eight versions since migration 0063 (stage 10, part 24).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 10, active: true },
      { version: 9, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 27 - index),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 28 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(8);
```

Стало:

```ts
    expect(first.nextBefore).toBe(9);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 7, active: false }),
```

Стало:

```ts
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 8, active: false }),
        expect.objectContaining({ version: 7, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19) and 0061
      // (part 22).
      'system.sales': 7,
```

Стало:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058, 0059 (part 19), 0061
      // (part 22) and 0063 (part 24).
      'system.sales': 8,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 6
```

Стало:

```ts
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth; 0061
            // (part 22): the seventh; 0063 (part 24): the eighth.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 8
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm exec vitest run apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -6`

Expected: `ENOENT … 0063_sales_dates_airline.sql`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
— Клиент потом назвал точный возраст — ищи заново с ним.
— Заявка по поиску с таким возрастом — передай этот возраст create_lead в children_ages_assumed.`;
```

Стало:

```ts
— Клиент потом назвал точный возраст — ищи заново с ним.
— Заявка по поиску с таким возрастом — передай этот возраст create_lead в children_ages_assumed.`;

/**
 * Added to `system.sales` by migration 0063 (stage 10, part 24; the agency's tasks 3 and 8 of
 * 23.11: «в январе только 27-е» while `dates` had four dates; the airline asked of one variant,
 * then «у остальных тоже»; the owner: the manner — by the prompts): the dates of `dates` named, not
 * «only this date»; `dates_room` — of one room; the airline of the head not repeated, the airline
 * asked — of every variant. The text of the migration, word for word (prompt-additions.spec.ts).
 */
export const SALES_DATES_AIRLINE = `Даты и авиакомпания списка (дополнение к правилам выше).
— Не пиши «только на эту дату» и «других дат нет», если поля dates нет или в нём больше одной даты.
— Список на одну дату, а в dates есть другие — назови дату списка и одной строкой другие даты из dates с ценой «от».
— Есть dates_room — цены dates за один номер этого состава: так и скажи.
— У всех вариантов списка одна airline — она уже в шапке списка: в ответе её не повторяй.
— Клиент спросил об авиакомпании — ответь сразу про все варианты списка по их airline, а не про один.
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.`;
```

Создайте `apps/api/drizzle/0063_sales_dates_airline.sql`:

```sql
-- By hand (stage 10, part 24; the agency's tasks 3 and 8 of 23.11: «в январе только 27-е» while the
-- dates of the window had four; the airline asked of one variant, then «у остальных тоже»; the
-- owner, 2026-11-23: the manner — by the prompts): a new version of the ACTIVE `system.sales` = its
-- text, a blank line and the block «Даты и авиакомпания списка» (src/ai/prompt-additions.ts,
-- SALES_DATES_AIRLINE: the same text, a test compares them) — only while the active text has not
-- the block's first line, as 0061: an administrator's text gets the block too; run again, it adds
-- nothing. The active version off first (the partial unique index of one active version allows no
-- moment with two); the version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0063" AS
SELECT "content" || E'\n\n' || $prompt$Даты и авиакомпания списка (дополнение к правилам выше).
— Не пиши «только на эту дату» и «других дат нет», если поля dates нет или в нём больше одной даты.
— Список на одну дату, а в dates есть другие — назови дату списка и одной строкой другие даты из dates с ценой «от».
— Есть dates_room — цены dates за один номер этого состава: так и скажи.
— У всех вариантов списка одна airline — она уже в шапке списка: в ответе её не повторяй.
— Клиент спросил об авиакомпании — ответь сразу про все варианты списка по их airline, а не про один.
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Даты и авиакомпания списка (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0063");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0063";--> statement-breakpoint
DROP TABLE "prompts_0063";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0062_page_rejected",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0062_page_rejected",
      "breakpoints": true
    },
    {
      "idx": 63,
      "version": "7",
      "when": 1795447000000,
      "tag": "0063_sales_dates_airline",
      "breakpoints": true
    }
  ]
}
```

Снимок схемы `0063_snapshot.json` — копия `0062_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0062, как у 0061:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0062_snapshot.json','utf8'));s.prevId=s.id;s.id='5d2c7a14-9e63-4b0f-8c37-0063a1b2c3d4';fs.writeFileSync(d+'0063_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`, `node $T/apply-step.mjs $P 3 3 .`, затем `node -e …`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1
```

Expected: `types-ok`; все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "feat(ai): migration 0063 — the dates of the list named, the airline of every variant

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: `ai-eval` — диалоги ru-124 и ru-125

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`:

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
 * The dialogues of stage 10, part 24 (the agency's tasks 3 and 8 of 23.11): the other dates of a
 * search of several rooms under the customer's direction (ru-124), the airline of each variant
 * (ru-125).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The dialogue `id` of EVAL_SCENARIOS with the model's steps; the texts of every turn. */
const run = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });

/** A search of the next month (November of NOW). */
const MONTH = {
  departure: null,
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-30',
  nights_from: 7,
  nights_to: 7,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  new_year: false,
  direction: null,
  cheaper: false,
  return_date: null,
  must_include: null,
  occasion: null,
};
const TWO = { adults: 2, children_ages: [] };

describe('the other dates of a search of several rooms under the customer’s direction (ru-124)', () => {
  const search = modelCall('search_tours', {
    ...MONTH,
    country: 'Китай',
    destination: 'Хайнань',
    adults: 6,
    rooms: [TWO, TWO, TWO],
  });

  it('passes the reply that names the other dates; the list is headed «Хайнань из Бишкека»', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText(
        'Подобрала отели, цена за номер на 2 взрослых.\nЕсть и другие даты вылета в ноябре — подскажу цены.\nКакой вам ближе?',
      ),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.list).toMatch(/^Хайнань из Бишкека$/mu);
  });

  it('catches «только на эту дату» and a reply without the other dates', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText(
        'Подобрала отели, цена за номер на 2 взрослых.\nВ ноябре нашлись варианты только на эту дату.\nКакой вам ближе?',
      ),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(
      expect.arrayContaining(['fact_missing', 'said_forbidden']),
    );
  });

  it('reads «только 27-е», «только на 27 января», «других дат нет» as one date, not «только 3 номера»', () => {
    const avoids = EVAL_SCENARIOS.find((one) => one.id === 'ru-124-rooms-other-dates')!.steps[0]!
      .expect.avoids!;
    for (const said of [
      'В январе есть только 27-е.',
      'Нашлись туры только на 27 января.',
      'Вылеты только 27.01.',
      'Других дат нет.',
    ]) {
      expect(avoids.some((pattern) => pattern.test(said))).toBe(true);
    }
    for (const said of ['Нужно только 3 номера.', 'Есть и другие даты: 20.01 от 1 300 USD.']) {
      expect(avoids.some((pattern) => pattern.test(said))).toBe(false);
    }
  });
});

describe('the airline of each variant of a list (ru-125)', () => {
  const search = modelCall('search_tours', {
    ...MONTH,
    country: 'ОАЭ',
    resorts: ['Абу-Даби'],
    destination: 'Абу-Даби',
    adults: 2,
    rooms: null,
  });
  const listed = modelText('Подобрала два отеля в Абу-Даби.\nКакой вам ближе?');

  it('lists «✈️ Air Arabia» and «✈️ Etihad Airways» under the variants, and passes the answer of both', async () => {
    const report = await run('ru-125-airline-of-each', [
      search,
      listed,
      modelText('По №1 перелёт Air Arabia, по №2 — Etihad Airways.\nКакой вариант смотрим?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    const list = report.scenarios[0]!.replies![0]!.list;
    expect(list).toMatch(/^✈️ Air Arabia$/mu);
    expect(list).toMatch(/^✈️ Etihad Airways$/mu);
  });

  it('catches the answer of one variant', async () => {
    const report = await run('ru-125-airline-of-each', [
      search,
      listed,
      modelText('По №1 — Air Arabia.\nКакой вариант смотрим?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['fact_missing']);
  });
});
```

Применение: `node $T/apply-step.mjs $P 4 1 .`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm exec vitest run apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Error" | head -8`

Expected: диалогов `ru-124-rooms-other-dates` и `ru-125-airline-of-each` нет — тесты падают.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const AGES_ASKED = /сколько\s+(?:полных\s+)?лет|как\p{L}*\s+возраст/iu;
```

Стало:

```ts
const AGES_ASKED = /сколько\s+(?:полных\s+)?лет|как\p{L}*\s+возраст/iu;
/**
 * The other dates of `dates` named in the reply (stage 10, part 24, migration 0063): «другие
 * даты», «ещё вылеты».
 */
const OTHER_DATES =
  /друг\p{L}*\s+(?:дат\p{L}*|вылет\p{L}*|числ\p{L}*)|(?:ещё|также)\s+(?:есть\s+)?(?:вылет\p{L}*|дат\p{L}*)/iu;
/**
 * One date said to be the only one (stage 10, part 24: the agency's task 3 — «в январе только
 * 27-е»): «только на эту дату», «только 27-е», «только на 27 января», «только 27.01», «других дат
 * нет»; not «только 3 номера».
 */
const ONLY_DATE =
  /только\s+(?:на\s+)?(?:эт\p{L}*\s+дат|\d{1,2}(?:\.\d{2}|-?е(?!\p{L})|\s+(?:январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)))|других\s+дат\s+нет/iu;
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
const AIRLINES_OF_LIST = [/Air\s+Arabia/iu, /Etihad/iu];
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      { text: 'не знаю, когда лучше', expect: { search: true, lead: false, handoff: false } },
    ],
  },
];
```

Стало:

```ts
      { text: 'не знаю, когда лучше', expect: { search: true, lead: false, handoff: false } },
    ],
  },
  {
    // Stage 10, part 24 (the agency's task 3 of 23.11): three rooms of two over a month — the list
    // under the customer's direction, the reply names the other dates of `dates`, never «only this
    // date».
    id: 'ru-124-rooms-other-dates',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек'] },
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека в следующем месяце, нас шестеро взрослых, нужно три номера по двое, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/^Хайнань из Бишкека$/mu, ONE_ROOM_OF_TWO, roomsNeeded(3)],
          says: [OTHER_DATES],
          avoids: [ONLY_DATE],
        },
      },
    ],
  },
  {
    // Stage 10, part 24 (the agency's task 8 of 23.11): the tours «AE: Шарджа из Бишкека (Air
    // Arabia)» and «(GDS: Etihad Airways)» — the airline under each variant; «какая авиакомпания?»
    // — both at once, not one.
    id: 'ru-125-airline-of-each',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { ОАЭ: ['Бишкек'] },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Абу-Даби из Бишкека вдвоём, вылет в следующем месяце, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/^✈️ Air Arabia$/mu, /^✈️ Etihad Airways$/mu],
        },
      },
      {
        text: 'а какая авиакомпания?',
        expect: { search: false, lead: false, handoff: false, says: AIRLINES_OF_LIST },
      },
    ],
  },
];
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-ages.spec.ts apps/api/src/ai/eval/eval-run-result.spec.ts apps/api/src/ai/eval/eval-world.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят (диалогов 138 — в пределе 140).

- [ ] **Step 5: Линтер, prettier, коммит**

Run: команды шага 5 задачи 1.

```bash
git add -A apps/api
git commit -m "test(ai-eval): ru-124 — the other dates of a search of several rooms; ru-125 — the airline of each variant

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Описание системы, карта этапа и проверки конца части

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Описание системы и карта этапа**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
Два ответа подряд с вопросом и без подборки — строка «Сведений хода» (этап 10, часть 22).
```

Стало:

```md
Два ответа подряд с вопросом и без подборки — строка «Сведений хода» (этап 10, часть 22).

Авиакомпания тура — из скобок его названия: с меткой («(GDS: Flydubai)») или без неё, если имя известно («(Air Arabia)»: постоянный список авиакомпаний в коде и имена из рейсов поставщика, запомненные процессом); тур не назвал — из рейсов списка, если все рейсы туда одной авиакомпании. Одна у всех вариантов — в шапке списка «авиаперелёт (…)», разные — строкой у каждого варианта (и в списке по отелю, и в Instagram). Шапка списка — первое русское имя из направления поиска, `direction` и `destination` модели. Поиск на несколько номеров отдаёт `dates`/`cheapest_dates` (или `cheaper_date`) первого номера — цена за один номер этого состава (`dates_room`) — и запрашивает рейсы списка в пределе лимита запросов. Как говорить о датах и авиакомпании — правило продаж (`system.sales`, блок «Даты и авиакомпания списка», миграция 0063; этап 10, часть 24).
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| `stage-10-part-23` |

## Итоги частей
```

Стало:

```md
| `stage-10-part-23` |
| 24 | `24-airline-rooms-dates.md` | Задачи 8 и 3 турфирмы (23.11): авиакомпания «(Air Arabia)» в скобках без метки распознаётся по списку известных (`KNOWN_AIRLINES`) и именам из рейсов; тур без авиакомпании — она из рейсов списка; разные — строкой у каждого варианта и в списке по отелю, и в Instagram. Шапка — первое русское имя из направления поиска, `direction`, `destination` («Хайнань», «Дубай» вместо «Китай», «ОАЭ»; с ней появилась строка «прилёт в Шарджу»). Поиск на несколько номеров отдаёт `dates`/`cheapest_dates` первого номера (`dates_room`) и запрашивает рейсы списка в пределе лимита. `system.sales` — блок «Даты и авиакомпания списка» (миграция **0063**). `ai-eval` ru-124, ru-125. Исправлен `ai-tables.int-spec.ts`, падавший после части 22 | `stage-10-part-24` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
(п. 6) тестовый чат: «а есть фото этого номера?» по Harman Hotel Sanya — фото уходят; отправка фото в настоящем WhatsApp — не проверялась ни разу.

## Переносы
```

Стало:

```md
(п. 6) тестовый чат: «а есть фото этого номера?» по Harman Hotel Sanya — фото уходят; отправка фото в настоящем WhatsApp — не проверялась ни разу.

### Часть 24 — авиакомпания «(Air Arabia)», даты и шапка поиска на несколько номеров

Ветка `stage-10-part-24` (автор плана — Opus 5.5, 2026-11-23; без слияния и выкладки). План — `24-airline-rooms-dates.md` (написан до кода, применён один раз). Миграция **0063** (новая версия активного `system.sales`, схема не меняется).

**Решения автора:** шапка — одно исправление для обоих путей (первое русское имя из направления поиска, `direction`, `destination`); причину на сервере без сервера не проверить — вероятно, имя региона каталога не только из русских букв («о. Хайнань»). «Прилёт в Шарджу» не было из-за той же шапки: город отеля ищется по курорту, потом по шапке, а «ОАЭ» — не город. Известные авиакомпании — постоянный список в коде и имена из рейсов в памяти процесса (в базу не пишутся). Авиакомпания из рейсов — только если все рейсы туда одной авиакомпании. Даты поиска на несколько номеров — по составу первого номера, одним запросом `nearDates` с запасом одного запроса на рейсы; рейсы — в пределе лимита поиска первого номера. В `get_offer_details` авиакомпания — по-прежнему из тура, имена рейсов запоминаются. `AI_RULES` не менялся. `ai-tables.int-spec.ts` падал на `main` после части 22 — исправлен.

**Проверки автора:** типы всех пакетов, eslint и prettier по изменённым файлам, `pnpm build`; тесты по одному — в «Настоящих выводах» плана. Полный `pnpm check` не запускался (задание координатора); админка не затронута — `e2e-smoke.sh` не запускался.

**Координатору после выкладки:** `system.sales` v12 на сервере, блок «Даты и авиакомпания списка» в конце текста один раз; `ai-eval` живой моделью `ru-124`, `ru-125` (и `ru-115`, `ru-117`, `ru-118`, `ru-120` — поиск на несколько номеров теперь даёт даты и рейсы); в тестовом чате — «январь. 3 номера по 2» на Хайнань (шапка «Хайнань из Бишкека», другие даты января с ценой «от») и Дубай на 4 номера (шапка «Дубай из Бишкека», «авиаперелёт (Air Arabia)», «прилёт в Шарджу»); в журнале worker на поиск на несколько номеров — `near dates looked into` и запросов поиска не больше `search.maxRequestsPerSearch`.

## Переносы
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Проверки конца части**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main | xargs ls 2>/dev/null | xargs pnpm exec prettier --check --ignore-unknown
pnpm build 2>&1 | tail -3
```

Expected: всё зелёное.

```bash
git add docs
git commit -m "docs: stage 10 part 24 — the airline in brackets, the dates and the head of a search of several rooms

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Настоящие выводы применения

- До плана: на `main` `e5150b3e` проходили migrate 17/17, deals-transfer 22/22, hotel-tables 7/7, prompts-store 11/11, prompts-api 9/9, ai-context.int 10/10, offer-list 51/51, ai-tools 44/44, ai-rooms-tool 12/12, ai-list-flights 9/9, prompt-additions 9/9, ai-eval 47/47; `ai-tables.int-spec.ts` — `1 failed | 13 passed (14)` (`expected false to be true`: ждёт активную версию `system.sales` 6, после части 22 — 7).
- Задача 1, шаг 2: `airlines.spec.ts` — `Error: Cannot find module './airlines.js'`, `Tests  no tests`; `offer-list.spec.ts` — `Tests  4 failed | 51 passed (55)` (нет «✈️ авиаперелёт (Air Arabia)», «(Hainan Airlines)», строк у дат и в Instagram). Шаг 4: `types-ok`; airlines 3/3, offer-list 55/55, ai-hotel-search-tool 12/12, ai-hotel-variants-tool 4/4, ai-destinations-tool 14/14, ai-offer-details-tool 25/25, ai-replies-instagram 2/2. Шаг 5: `eslint-ok`, `eslint-new-ok`, prettier — чисто.
- Задача 2, шаг 2: `ai-tools.spec.ts` — `1 failed | 44 passed (45)`: `expected 'Китай из Бишкека' to be 'Хайнань из Бишкека'`; `ai-rooms-tool.spec.ts` — `2 failed | 13 passed (15)`: `expected [] to deeply equal [ { adults: 2, reserve: 1 } ]`, `expected 'Кемер из Бишкека' to be 'Хайнань из Бишкека'`; `ai-list-flights.spec.ts` — `2 failed | 9 passed (11)`: `expected [ null, null, null ] to deeply equal [ 'Eval Air', 'Eval Air', null ]`, `expected 'ОАЭ из Бишкека' to be 'Дубай из Бишкека'` (то, что видел клиент). Шаг 3: правка описания `#roomsSearch` — `«Было» found 0 times`: в тексте плана комментарий метода класса был без отступа в два пробела; в тексте плана «Было» и «Стало» этой правки исправлены (отступ, «Стало» перенесено по ширине), восемь первых правок шага к этому моменту уже применены, остальные восемь — применены из исправленного текста (от этой правки до конца шага). Шаг 4: `types-ok`; ai-tools 45/45, ai-rooms-tool 15/15, ai-list-flights 11/11, ai-model-picks 19/19, ai-occasion 7/7, ai-trip-dates 14/14, ai-empty-search 6/6, ai-offer-details-tool 25/25, ai-turn-choice 5/5, ai-replies-instagram 2/2, tool-schema 5/5, ai-tools.int 19/19. Шаг 5: `eslint-ok`, prettier — чисто.
- Задача 3, шаг 2: `ENOENT … 0063_sales_dates_airline.sql`, `Tests  no tests`. Шаг 4: `types-ok`; prompt-additions 10/10, settings-in-texts 7/7 (`AI_RULES` не менялся — отпечаток тот же); `migrate.int-spec.ts` — `1 failed | 17 passed (18)`: «dates the migrations in their order» — `expected 1795500000000 to be less than 1795448257386` (дата 0063 в журнале была в будущем) — в тексте плана и в `_journal.json` `when` 1795447000000 (после 0062 `1795446175397`), затем 18/18; deals-transfer 22/22, hotel-tables 7/7, prompts-store 11/11, prompts-api 9/9, ai-context.int 10/10, ai-tables 14/14, schema 12/12; `drizzle-kit check` — «Everything's fine 🐶🔥». Шаг 5: `eslint-ok`, prettier — чисто.
- Задача 4, шаг 2: `5 failed` (`Cannot read properties of undefined (reading 'violations')`/`'steps'` — диалогов нет). Шаг 4: `types-ok`; `ai-eval-dates-airline.spec.ts` — `2 failed | 3 passed (5)`: нарушений нет, но `replies` пусто — `runAiEval` отдаёт тексты ходов только с `replies`; в тексте плана и в файле `replies: 'all'`, затем 5/5; ai-eval 47/47, ai-eval-ages 4/4, eval-run-result 5/5, eval-world 32/32. Шаг 5: `eslint-ok`, `eslint-new-ok`, prettier — чисто.
- Задача 5: `pnpm -r exec tsc --noEmit` — `types-ok`; eslint по изменённым файлам — `eslint-ok`; prettier (и план) — «All matched files use Prettier code style!»; `pnpm build` — admin «✓ built», «check-no-eval: 46 chunks load without new Function()», api «Done». Сверка плана с веткой: `check-files.mjs` — 4 файла `same`, 0 расхождений; все 77 блоков «Стало» есть в файлах. Полный `pnpm check` и `e2e-smoke.sh` не запускались (задание координатора; админка не затронута).
