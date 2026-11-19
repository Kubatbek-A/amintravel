# Этап 10, часть 17 — прилёт в другой город и отель под запрос

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет список клиента — после автора одна итоговая проверка (opus) и одно исправление.

**Источник.** `.claude/tasks/task.md` (по `main` `87d24fcf`): «Задача 8», пункты 1, 2 и 4 «Что сделать». Пункт 3 (входит ли трансфер Шарджа — Абу-Даби) — вопрос к турфирме; до ответа — решение координатора (ниже, «Трансфер»).

**Как сделан план.** Текст плана написан целиком до кода; затем применён ОДИН раз к ветке `stage-10-part-17` от `main` `87d24fcf` задача за задачей: новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs <план> <задача> <каталог> <шаг>` (тот же каталог `.superpowers/stage3-wip/plan-tools/`: блок «Было» должен найтись в файле ровно один раз и заменяется блоком «Стало»), коммит на задачу. Второго прогона нет.

## Город прилёта

**Откуда.** (1) Рейсы тура, которые список уже читает (часть 6 этапа 10: `OfferContents.listFlights` — один запрос рейсов на самую большую группу вариантов одного тура, дня и ночей; ответ SAMO `FreightMonitor_FREIGHTSBYPACKET`): у последнего рейса «туда» — код аэропорта прилёта (`arrival.code`, у Kompas — `port`: `SHJ`) и город маршрута (`arrival.town` — `targetTown`: «Шарджа»). Код важнее города. (2) Вариантам вне этой группы и когда рейсов нет (поставщик не ответил за 4 с, GDS без рейсов) — название тура поставщика (`raw.tour`): «AE: Шарджа из Бишкека (Air Arabia)» → «Шарджа» (`<КОД>: <город> из <город вылета>`, код страны может не быть: «Санья из Алматы (BLOCK: Air Astana)»). Ни там, ни там — строки нет. **Запросов к поставщику сверх существующего запроса рейсов списка: 0.**

**Правило.** Строка «✈️ прилёт в <город>» — только когда и город прилёта, и город отеля — **разные** города из короткого списка `OWN_AIRPORT_CITIES` (`apps/api/src/ai/arrival.ts`): направления, которые клиент выбирает как город и у каждого из которых свой аэропорт. Сейчас в нём эмираты ОАЭ с аэропортами: Дубай (DXB, DWC), Абу-Даби (AUH), Шарджа (SHJ), Рас-эль-Хайма (RKT), Фуджейра (FJR). Город отеля — курорт варианта (`resortName`), а если он не из списка (район Дубая: «Deira», «Jumeirah», «Dubai Marina») — направление шапки списка (`place`, «Абу-Даби»). Написания сравниваются `namesAgree` (по-русски и латиницей: «Шарджа» = «Sharjah», «Абу-Даби» = «Abu Dhabi»). Всё прочее — молчать: ложная строка хуже отсутствующей.

| Пример | Прилёт | Отель | Строка |
| --- | --- | --- | --- |
| ОАЭ, тур Компаса 9501 | Шарджа (SHJ) | Абу-Даби | ✈️ прилёт в Шарджу — трансфер уточнит менеджер |
| ОАЭ | Шарджа | Дубай / «Deira» при шапке «Дубай» | ✈️ прилёт в Шарджу … |
| ОАЭ | Дубай (DXB) | Рас-эль-Хайма | ✈️ прилёт в Дубай … |
| ОАЭ | Дубай | «Deira», «Jumeirah» (шапка «Дубай») | нет — тот же город |
| ОАЭ | Шарджа | Аджман, шапка «ОАЭ» | нет — Аджман не в списке, шапка не город |
| Турция | Анталья (AYT) | Кемер, Белек, Сиде, Аланья | нет — не в списке (обычный случай) |
| Таиланд | Пхукет / Бангкок | Као Лак / Паттайя | нет |
| Египет | Шарм-эль-Шейх | Шарм-эль-Шейх | нет |
| Вьетнам | Камрань / Нячанг | Нячанг | нет |
| Китай | Санья / Хайкоу | Санья, Дадунхай | нет |

Расширить правило на другую страну — добавить её города с аэропортами в `OWN_AIRPORT_CITIES` (только те, куда клиент выбирает лететь как в город).

## Отель под запрос

`hotel_availability = request` у предложения. Модель: поле `availability` теперь говорит об отеле отдельно от мест на рейсе — «отель под запрос — менеджер подтвердит» (вместе с «мест мало …» — через «; »). «Мест нет» — как раньше, без добавки. Заявка на такой отель не меняется.

## Список клиента

Под вариантом (после строк 👪 и 🏖, в WhatsApp и в Instagram):

```
✈️ прилёт в Шарджу — трансфер уточнит менеджер
🏨 отель под запрос — менеджер подтвердит
```

**Трансфер** (пункт 3, решение координатора до ответа турфирмы): в вариантах с прилётом в другой город трансфер не обещается — строка прилёта говорит «трансфер уточнит менеджер»; если так летят **все** варианты списка, из шапки «В стоимость входит» убирается строка с «трансфер» (`ai.packageIncludes.list`; в Instagram — часть с «трансфер» из `short`). Вариантов с такими строками нет — список побайтно прежний (тест).

## Тексты для модели

Поле варианта `search_tours` / `choose_offers`: `arrival` — «прилёт в Шарджу — трансфер уточнит менеджер» (только у таких вариантов).

`AI_RULES`, новая строка (после правила о времени рейсов):

> - Советуешь вариант с arrival — одной строкой скажи, куда прилёт (не в город отеля) и что трансфер уточнит менеджер; трансфер сам не обещай. В availability «отель под запрос» — скажи, что отель под запрос и менеджер подтвердит.

**Промпт:** `AI_RULES` было 20 161 знак (с добавками промптов, как считает `prompt-additions.spec`), стало 20 389 — **+228** (предел +300); описание `search_tours` не меняется. Предел в `prompt-additions.spec` поднят ровно на +228; отпечаток `AI_RULES` — `ef4dcfc2…ac2d`.

## Сценарий `ai-eval`

`ru-115-arrival-elsewhere`: ОАЭ из Бишкека (`routes: { ОАЭ: ['Бишкек'] }` — в мире сценариев новые отели Абу-Даби `EVAL_EMIRATES_HOTELS`: один на туре «AE: Шарджа из Бишкека (Air Arabia)» под запрос, другой на туре в Абу-Даби). В списке — обе строки, в ответе бота названы Шарджа и «под запрос».

---
### Task 1: feat(ai): the city a tour lands in, and the hotel on request for the model

- [ ] **Step 1: тесты**

Создайте `apps/api/src/ai/arrival.spec.ts`:

```ts
import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  arrivalCity,
  arrivalElsewhere,
  arrivalWords,
  OWN_AIRPORT_CITIES,
  tourCity,
} from './arrival.js';

/** A flight there landing at `code` in `town`. */
const landing = (code: string | null, town: string | null): FlightLeg => ({
  date: '2026-12-18',
  number: 'G9 561',
  airline: 'Air Arabia',
  aircraft: null,
  departure: { town: 'Бишкек', airport: null, code: 'FRU', terminal: null, time: '04:10' },
  arrival: { town, airport: null, code, terminal: null, time: '06:55' },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});
const city = (name: string) => OWN_AIRPORT_CITIES.find((one) => one.names.includes(name)) ?? null;

describe('the city of a tour of SAMO by its name (stage 10, part 17)', () => {
  it('reads «<code>: <city> из <city>», with no code too', () => {
    expect(tourCity('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Шарджа');
    expect(tourCity('AE: Шарджа из Бишкека (GDS: Air Arabia)')).toBe('Шарджа');
    expect(tourCity('Санья из Алматы (BLOCK: Air Astana)')).toBe('Санья');
    expect(tourCity('AE: Рас-эль-Хайма из Алматы (GDS: Flydubai)')).toBe('Рас-эль-Хайма');
    expect(tourCity('Экскурсионный тур')).toBeUndefined();
    expect(tourCity(undefined)).toBeUndefined();
  });
});

describe('the city a tour lands in (stage 10, part 17)', () => {
  it('takes the code of the airport of the last flight there first, then its town', () => {
    expect(arrivalCity([landing('SHJ', null)], undefined)).toBe(city('Шарджа'));
    expect(arrivalCity([landing(null, 'Sharjah')], undefined)).toBe(city('Шарджа'));
    // A change of planes: the last flight there.
    expect(arrivalCity([landing('DXB', 'Дубай'), landing('AUH', null)], undefined)).toBe(
      city('Абу-Даби'),
    );
    // The flights win over the name of the tour.
    expect(arrivalCity([landing('AUH', 'Абу-Даби')], 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(
      city('Абу-Даби'),
    );
  });

  it('takes the name of the tour without flights, or with a flight of neither code nor town', () => {
    expect(arrivalCity(undefined, 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(city('Шарджа'));
    expect(arrivalCity(null, 'AE: Дубай из Бишкека (BLOCK: Flydubai)')).toBe(city('Дубай'));
    expect(arrivalCity([landing(null, null)], 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(
      city('Шарджа'),
    );
  });

  it('knows no city out of the list: an airport of a resort nearby is not one', () => {
    expect(arrivalCity([landing('AYT', 'Анталья')], undefined)).toBeUndefined();
    expect(
      arrivalCity(undefined, 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)'),
    ).toBeUndefined();
    expect(arrivalCity(undefined, 'HN: Санья из Алматы (BLOCK: Air Astana)')).toBeUndefined();
    expect(arrivalCity(undefined, undefined)).toBeUndefined();
  });
});

describe('a tour that lands away from the city of its hotel (stage 10, part 17)', () => {
  const sharjah = city('Шарджа')!;
  const dubai = city('Дубай')!;

  it('is one between two different cities of the list, the hotel by its resort, else by the place of the list', () => {
    expect(arrivalElsewhere(['Abu Dhabi', 'Абу-Даби'], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Абу Даби', null], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Deira', 'Дубай'], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Ras Al Khaimah', 'ОАЭ'], dubai)).toBe(dubai);
    expect(arrivalWords(sharjah)).toBe('прилёт в Шарджу — трансфер уточнит менеджер');
    expect(arrivalWords(dubai)).toBe('прилёт в Дубай — трансфер уточнит менеджер');
  });

  it('is none in the same city, a city out of the list, or one not known', () => {
    expect(arrivalElsewhere(['Sharjah', 'Шарджа'], sharjah)).toBeUndefined();
    expect(arrivalElsewhere(['Deira', 'Дубай'], dubai)).toBeUndefined();
    expect(arrivalElsewhere(['Jumeirah', 'Дубай'], dubai)).toBeUndefined();
    expect(arrivalElsewhere(['Аджман', 'ОАЭ'], sharjah)).toBeUndefined();
    expect(arrivalElsewhere(['Кемер', 'Кемер'], undefined)).toBeUndefined();
    expect(arrivalElsewhere(['Abu Dhabi', 'Абу-Даби'], undefined)).toBeUndefined();
    expect(arrivalElsewhere([null, undefined], sharjah)).toBeUndefined();
  });
});
```

#### Правка `apps/api/src/ai/ai-format.spec.ts`

Было:

```ts
    for (const flag of ['yes', 'request', 'unknown'] as const) {
      expect(
        availabilityNote({
          ...OFFER,
          hotelAvailability: flag,
          flightThere: flag,
          flightBack: flag,
        }),
      ).toBeNull();
    }
  });
```

Стало:

```ts
    for (const flag of ['yes', 'unknown'] as const) {
      expect(
        availabilityNote({
          ...OFFER,
          hotelAvailability: flag,
          flightThere: flag,
          flightBack: flag,
        }),
      ).toBeNull();
    }
    // Stage 10, part 17: the hotel on request is said apart from the seats of the flights.
    const onRequest = { ...OFFER, hotelAvailability: 'request' as const };
    expect(availabilityNote({ ...onRequest, flightThere: 'yes', flightBack: 'yes' })).toBe(
      'отель под запрос — менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'request', flightBack: 'request' })).toBe(
      'отель под запрос — менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'few', flightBack: 'yes' })).toBe(
      'мест мало — если вариант нравится, стоит бронировать быстрее; отель под запрос — менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'no', flightBack: 'yes' })).toBe(
      'мест нет — этот вариант не предлагай',
    );
  });
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/arrival.spec.ts src/ai/ai-format.spec.ts`:

```
 FAIL  |unit| src/ai/arrival.spec.ts
Error: Cannot find module './arrival.js'
 FAIL  |unit| src/ai/ai-format.spec.ts > … > says few or no places in words, and nothing of «по запросу»
AssertionError: expected null to be 'отель под запрос — менеджер подтвердит'
      Tests  1 failed | 10 passed (11)
```

- [ ] **Step 3: код**

Создайте `apps/api/src/ai/arrival.ts`:

```ts
import type { FlightLeg } from '@amin/contracts';
import { namesAgree } from '../search/ai-scope.js';
import { plain } from './ai-format.js';

/*
 * The city a tour lands in when it is not the city of its hotel (stage 10, part 17: the agency's
 * task 8 of 19.11 — a hotel of Abu Dhabi listed under «Абу-Даби из Бишкека» on a tour to Sharjah).
 * The line is written only between two different cities of OWN_AIRPORT_CITIES — each a direction
 * a customer chooses as a city, with an airport of its own: who chose one and lands in another
 * does not expect it. A resort reached by the airport of a city nearby — Kemer, Belek, Side,
 * Alanya by Antalya, Khao Lak by Phuket, Nha Trang by Cam Ranh — is the ordinary case: none of
 * them is in the list, and nothing is written. The city of the arrival is the one of the flights
 * of the tour (the last flight there: the code of its airport, else its town), else the one of
 * the name of the supplier's tour («AE: Шарджа из Бишкека (Air Arabia)»); not known — nothing.
 * A false line is worse than none. Pure functions.
 */

/** A city of an airport of its own a customer chooses as a direction. */
export interface AirportCity {
  /** Its names, in Russian and in Latin, as namesAgree compares them. */
  names: readonly string[];
  /** The codes of its airports. */
  codes: readonly string[];
  /** After «прилёт»: «в Шарджу». */
  to: string;
}

/** The cities of the line (stage 10, part 17): the emirates of an airport of their own. */
export const OWN_AIRPORT_CITIES: readonly AirportCity[] = [
  { names: ['Дубай', 'Dubai'], codes: ['DXB', 'DWC'], to: 'в Дубай' },
  { names: ['Абу-Даби', 'Abu Dhabi'], codes: ['AUH'], to: 'в Абу-Даби' },
  { names: ['Шарджа', 'Sharjah'], codes: ['SHJ'], to: 'в Шарджу' },
  {
    names: ['Рас-эль-Хайма', 'Рас-аль-Хайма', 'Ras Al Khaimah'],
    codes: ['RKT'],
    to: 'в Рас-эль-Хайму',
  },
  { names: ['Фуджейра', 'Фуджайра', 'Fujairah'], codes: ['FJR'], to: 'в Фуджейру' },
];

/** The city of the list a name is of; undefined — none. */
function cityNamed(name: string | null | undefined): AirportCity | undefined {
  const said = plain(name ?? '', 80);
  if (said === '') return undefined;
  return OWN_AIRPORT_CITIES.find((city) => city.names.some((one) => namesAgree(one, said)));
}

/** «AE: Шарджа из Бишкека (Air Arabia)», «Санья из Алматы (BLOCK: Air Astana)»: the city. */
const TOUR_CITY = /^(?:[A-Z]{2,3}\s*:\s*)?([^():]+?)\s+из\s+\S/u;

/** The city a tour of SAMO is named by (`offers.raw.tour`); undefined — not of that form. */
export function tourCity(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  return TOUR_CITY.exec(plain(tour, 200))?.[1]?.trim();
}

/**
 * The city of the list the tour lands in: by its flights there (the last one: its code, else its
 * town), else by the name of the tour; undefined — not known, or a city out of the list.
 */
export function arrivalCity(
  there: readonly FlightLeg[] | null | undefined,
  tour: string | null | undefined,
): AirportCity | undefined {
  const last = there?.at(-1);
  if (last !== undefined && (last.arrival.code !== null || last.arrival.town !== null)) {
    const code = last.arrival.code;
    return (
      OWN_AIRPORT_CITIES.find((city) => code !== null && city.codes.includes(code)) ??
      cityNamed(last.arrival.town)
    );
  }
  return cityNamed(tourCity(tour));
}

/**
 * The city of the arrival when the hotel is in another city of the list: the hotel's by the first
 * of `hotelPlaces` of the list (its resort, then the place of the list); undefined — the same
 * city, or one of them not known.
 */
export function arrivalElsewhere(
  hotelPlaces: readonly (string | null | undefined)[],
  arrival: AirportCity | undefined,
): AirportCity | undefined {
  if (arrival === undefined) return undefined;
  const hotel = hotelPlaces.map(cityNamed).find((one) => one !== undefined);
  return hotel === undefined || hotel === arrival ? undefined : arrival;
}

/** What the list and the model say of it: «прилёт в Шарджу — трансфер уточнит менеджер». */
export const arrivalWords = (city: AirportCity): string =>
  `прилёт ${city.to} — трансфер уточнит менеджер`;
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
/**
 * What the model may tell of the places of an offer, in words (stage 6, part 5d): the supplier's
 * flags («наличие по запросу») are not for a customer. `few` of the hotel or a flight — few places;
 * `no` — none; `yes`, `request` and `unknown` — nothing to say (a manager checks at the booking).
 */
export function availabilityNote(offer: OfferSummary): string | null {
  const flags = [offer.hotelAvailability, offer.flightThere, offer.flightBack];
  if (flags.includes('no')) return 'мест нет — этот вариант не предлагай';
  if (flags.includes('few')) return 'мест мало — если вариант нравится, стоит бронировать быстрее';
  return null;
}
```

Стало:

```ts
/** The hotel of an offer is on request (stage 10, part 17): what the model and the list say. */
export const HOTEL_ON_REQUEST = 'отель под запрос — менеджер подтвердит';

/**
 * What the model may tell of the places of an offer, in words (stage 6, part 5d): the supplier's
 * flags («наличие по запросу») are not for a customer. `few` of the hotel or a flight — few places;
 * `no` — none; `yes`, `unknown` and a flight on request — nothing to say (a manager checks at the
 * booking). The hotel on request (stage 10, part 17: the agency's task 8) — said apart from the
 * seats of the flights: HOTEL_ON_REQUEST.
 */
export function availabilityNote(offer: OfferSummary): string | null {
  const flags = [offer.hotelAvailability, offer.flightThere, offer.flightBack];
  if (flags.includes('no')) return 'мест нет — этот вариант не предлагай';
  const said: string[] = [];
  if (flags.includes('few')) {
    said.push('мест мало — если вариант нравится, стоит бронировать быстрее');
  }
  if (offer.hotelAvailability === 'request') said.push(HOTEL_ON_REQUEST);
  return said.length === 0 ? null : said.join('; ');
}
```

- [ ] **Step 4: тесты проходят; типы**

`Tests  17 passed (17)`; `tsc --noEmit` — без ошибок.

- [ ] **Step 5: коммит** `feat(ai): the city a tour lands in, and the hotel on request for the model` — `10a795c2`; prettier тестов — `252f50ee` (см. «Проверка»).

---
### Task 2: feat(ai): the lines of the arrival elsewhere and of the hotel on request in the list

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
describe('the list of the variants of several rooms (stage 10, part 13)', () => {
```

Стало:

```ts
describe('the city of the arrival and the hotel on request under an offer (stage 10, part 17)', () => {
  const ARRIVAL = 'прилёт в Шарджу — трансфер уточнит менеджер';
  const before = {
    kind: 'hotels' as const,
    offers: [offer(), TIANZE],
    links: LINKS,
    place: 'хайнань',
    departure: 'Алматы',
  };

  it('writes «✈️ прилёт в …» and «🏨 отель под запрос …» under the room, the transfer of the head kept while a tour lands in its city', () => {
    const text = offerListText({
      ...before,
      beachLines: { ssaw: 1 },
      arrivals: { ssaw: ARRIVAL },
      onRequest: new Set(['ssaw']),
    });

    expect(text.split('\n').slice(11, 16)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
      '✈️ прилёт в Шарджу — трансфер уточнит менеджер',
      '🏨 отель под запрос — менеджер подтвердит',
    ]);
    expect(text.match(/✈️ прилёт/gu)).toHaveLength(1);
    expect(text.match(/🏨/gu)).toHaveLength(1);
    expect(text).toContain('🚗 групповой трансфер аэропорт–отель–аэропорт');
  });

  it('promises no transfer in the head when every tour lands away from its hotel', () => {
    const text = offerListText({ ...before, arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL } });

    expect(text).not.toContain('групповой трансфер');
    expect(text).toContain('➕ медицинская страховка');
    expect(text.match(/трансфер уточнит менеджер/gu)).toHaveLength(2);
  });

  it('keeps the list of before, byte for byte, when no offer has them', () => {
    expect(offerListText({ ...before, arrivals: {}, onRequest: new Set() })).toBe(
      offerListText(before),
    );
    const instagram = { ...before, channel: 'instagram' as const };
    expect(offerList({ ...instagram, arrivals: {}, onRequest: new Set() })).toEqual(
      offerList(instagram),
    );
  });

  it('writes them in the list of Instagram, and no transfer in its tail when every tour lands elsewhere', () => {
    const list = offerList({
      ...before,
      channel: 'instagram',
      arrivals: { ssaw: ARRIVAL, tianze: ARRIVAL },
      onRequest: new Set(['tianze']),
    });

    expect(list!.text.match(/✈️ прилёт в Шарджу — трансфер уточнит менеджер/gu)).toHaveLength(2);
    expect(list!.text.match(/🏨 отель под запрос — менеджер подтвердит/gu)).toHaveLength(1);
    expect(list!.text).toContain(
      'В стоимость входит: авиаперелёт (Air Astana, эконом), медицинская страховка.',
    );
    expect(list!.count).toBe(2);
  });
});

describe('the list of the variants of several rooms (stage 10, part 13)', () => {
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/offer-list.spec.ts`:

```
 FAIL … > writes «✈️ прилёт в …» and «🏨 отель под запрос …» under the room, …
AssertionError: expected [ …(5) ] to deeply equal [ …(5) ]
 FAIL … > promises no transfer in the head when every tour lands away from its hotel
AssertionError: expected '28.12.2026-05.01.2027\nХайнань из Алм…' not to contain 'групповой трансфер'
 FAIL … > writes them in the list of Instagram, …
AssertionError: Target cannot be null or undefined.
      Tests  3 failed | 41 passed (44)
```

(Тест «побайтно прежний» проходит и до кода — это его смысл.)

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import {
  formatMoney,
  hotelNameForAi,
```

Стало:

```ts
import {
  formatMoney,
  HOTEL_ON_REQUEST,
  hotelNameForAi,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  beachLines?: Readonly<Record<string, number>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

Стало:

```ts
  beachLines?: Readonly<Record<string, number>>;
  /**
   * Where the tour of each offer lands, away from the city of its hotel (stage 10, part 17:
   * arrival.ts), by the id of the offer: «прилёт в Шарджу — трансфер уточнит менеджер», a line
   * under its room (arrivalLineText); none — none. Every offer of the list has one — the head
   * promises no transfer.
   */
  arrivals?: Readonly<Record<string, string>>;
  /** The ids of the offers whose hotel is on request (stage 10, part 17): ON_REQUEST_LINE. */
  onRequest?: ReadonlySet<string>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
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
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
```

Стало:

```ts
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    // Every tour lands away from the city of its hotel (stage 10, part 17): no transfer promised.
    ...(landsElsewhere(input, offers)
      ? texts.packageLines.filter((line) => !TRANSFER.test(line))
      : texts.packageLines),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      const beach = beachLineText(input.beachLines?.[offer.id]);
      if (beach !== null) lines.push(beach);
    }
```

Стало:

```ts
      const beach = beachLineText(input.beachLines?.[offer.id]);
      if (beach !== null) lines.push(beach);
      // Where the tour lands, away from the city of the hotel, and the hotel on request (part 17).
      const arrival = input.arrivals?.[offer.id];
      if (arrival !== undefined) lines.push(arrivalLineText(arrival));
      if (input.onRequest?.has(offer.id) === true) lines.push(ON_REQUEST_LINE);
    }
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}, ${texts.packageShort}. ${texts.priceLine}`;
```

Стало:

```ts
  // Every tour lands away from the city of its hotel (stage 10, part 17): no transfer promised.
  const includes = landsElsewhere(input, offers)
    ? texts.packageShort
        .split(/\s*,\s*/u)
        .filter((part) => part !== '' && !TRANSFER.test(part))
        .map((part) => `, ${part}`)
        .join('')
    : `, ${texts.packageShort}`;
  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}${includes}. ${texts.priceLine}`;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const beach = beachLineText(input.beachLines?.[offer.id]);
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
```

Стало:

```ts
    const beach = beachLineText(input.beachLines?.[offer.id]);
    const arrival = input.arrivals?.[offer.id];
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      ...(beach === null ? [] : [beach]),
      [
```

Стало:

```ts
      ...(beach === null ? [] : [beach]),
      // Where the tour lands and the hotel on request (stage 10, part 17).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
      ...(input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      [
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
export function beachLineText(line: number | undefined): string | null {
  return line === 1 || line === 2 ? `${BEACH_MARK} ${line}-я линия` : null;
}
```

Стало:

```ts
export function beachLineText(line: number | undefined): string | null {
  return line === 1 || line === 2 ? `${BEACH_MARK} ${line}-я линия` : null;
}

/** The mark of the line of the city a tour lands in, away from its hotel (stage 10, part 17). */
const ARRIVAL_MARK = '✈️';
/** The line under an offer whose hotel is on request (stage 10, part 17): the code writes it. */
export const ON_REQUEST_LINE = `🏨 ${HOTEL_ON_REQUEST}`;
/** A transfer of the package (`ai.packageIncludes`): not promised when every tour lands elsewhere. */
const TRANSFER = /трансфер/iu;

/** «✈️ прилёт в Шарджу — трансфер уточнит менеджер» (arrivalWords) under an offer (part 17). */
export const arrivalLineText = (words: string): string => `${ARRIVAL_MARK} ${words}`;

/** Every offer of the list lands away from the city of its hotel (stage 10, part 17). */
const landsElsewhere = (
  input: Pick<OfferListInput, 'arrivals'>,
  offers: readonly ListedOffer[],
): boolean => offers.every((offer) => input.arrivals?.[offer.id] !== undefined);
```

- [ ] **Step 4: тесты проходят; типы**

`Tests  44 passed (44)`; `tsc --noEmit` — без ошибок.

- [ ] **Step 5: коммит** `feat(ai): the lines of the arrival elsewhere and of the hotel on request in the list` — `f288269f`.

---
### Task 3: feat(ai): search_tours tells the city of the arrival and lists both lines

Город прилёта считается в `#showList` из того же ответа `listFlights`, что и `lost_days` (тот же один запрос — `#listFlights`), а вариантам вне его группы — по названию тура. Модель получает у такого варианта `arrival`.

- [ ] **Step 1: тест**

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
function toolsWith(
  results: SearchResults,
  flights: ListFlights | undefined,
  departuresTo?: string[],
) {
```

Стало:

```ts
function toolsWith(
  results: SearchResults,
  flights: ListFlights | undefined,
  departuresTo?: string[],
  shown: (offer: OfferSummary, at: number) => ShownOffer = shownOf,
) {
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
      current: () => Promise.resolve(numbered ? OFFERS.map(shownOf) : []),
```

Стало:

```ts
      current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => shown(one, at)) : []),
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
describe('the days of rest the flights of a list take (stage 10, part 6)', () => {
```

Стало:

```ts
describe('the city of the arrival and the hotel on request (stage 10, part 17)', () => {
  /**
   * Hotels of Abu Dhabi: №1 on request, on a tour named for Abu Dhabi whose flights land in
   * Sharjah; №2 on a tour to Sharjah of no flights known; №3 in Sharjah itself.
   */
  const emirates = (offer: OfferSummary, at: number): ShownOffer => {
    const one = shownOf(offer, at);
    return {
      ...one,
      resortName: at === 2 ? 'Sharjah' : 'Abu Dhabi',
      hotelAvailability: at === 0 ? 'request' : 'yes',
      raw: {
        ...one.raw,
        tour:
          at === 0 ? 'AE: Абу-Даби из Бишкека (GDS: Etihad)' : 'AE: Шарджа из Бишкека (Air Arabia)',
      },
    };
  };
  const TO_SHARJAH: ListFlights = {
    ...DAY,
    offerIds: [OFFERS[0]!.id],
    flights: {
      there: [
        {
          ...leg('2026-12-31', '07:40', '14:30'),
          arrival: { town: 'Шарджа', airport: null, code: 'SHJ', terminal: null, time: '14:30' },
        },
      ],
      back: DAY.flights.back,
    },
  };
  const ARRIVAL = 'прилёт в Шарджу — трансфер уточнит менеджер';

  it('tells the model where a tour lands away from its hotel, by its flights, else by its tour, and the hotel on request', async () => {
    const { tools, asked } = toolsWith(resultsOf(2), TO_SHARJAH, undefined, emirates);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    // The one request of the flights of the list, as before.
    expect(asked).toHaveLength(1);
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['arrival'] ?? null)).toEqual([ARRIVAL, ARRIVAL, null]);
    expect(offers.map((offer) => offer['availability'])).toEqual([
      'отель под запрос — менеджер подтвердит',
      null,
      null,
    ]);
    const text = result.list!.text;
    expect(text.match(/✈️ прилёт в Шарджу — трансфер уточнит менеджер/gu)).toHaveLength(2);
    expect(text.match(/🏨 отель под запрос — менеджер подтвердит/gu)).toHaveLength(1);
    // №3 lands in its own city: the transfer of the head stays.
    expect(text).toContain('🚗 групповой трансфер аэропорт–отель–аэропорт');
  });

  it('tells nothing of an arrival in the city of the hotel or out of the list', async () => {
    const result = await toolsWith(resultsOf(2), DAY).tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.some((offer) => 'arrival' in offer)).toBe(false);
    expect(result.list!.text).not.toContain('прилёт в');
    expect(result.list!.text).not.toContain('🏨');
  });
});

describe('the days of rest the flights of a list take (stage 10, part 6)', () => {
```

- [ ] **Step 2: тест падает**

`pnpm --filter @amin/api exec vitest run src/ai/ai-list-flights.spec.ts`:

```
 FAIL … > tells the model where a tour lands away from its hotel, by its flights, else by its tour, and the hotel on request
AssertionError: expected [ null, null, null ] to deeply equal [ …(3) ]
      Tests  1 failed | 8 passed (9)
```

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  LIST_FLIGHTS_WAIT_MS,
  NO_OFFER_CONTENTS,
  OFFER_CONTENTS_AI_WAIT_MS,
  OfferContents,
} from '../search/offer-contents.js';
```

Стало:

```ts
import {
  LIST_FLIGHTS_WAIT_MS,
  type ListFlights,
  NO_OFFER_CONTENTS,
  OFFER_CONTENTS_AI_WAIT_MS,
  OfferContents,
} from '../search/offer-contents.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { type FlightLimits, lostDaysForAi } from './flight-days.js';
```

Стало:

```ts
import { type FlightLimits, lostDaysForAi } from './flight-days.js';
import { arrivalCity, arrivalElsewhere, arrivalWords } from './arrival.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * The days of rest the flights of the tour most of a list has take (stage 10, part 6): their
   * flights from OfferContents (one request, or none: known, or `setup.flights.ask` false) within
   * LIST_FLIGHTS_WAIT_MS, the words for the model and the offers of that tour; undefined — not
   * looked for, nothing lost, not known, or no answer in time.
   */
  async #lostDays(
    listed: readonly ShownOffer[],
    setup: ListSetup,
  ): Promise<{ say: string; ids: ReadonlySet<string> } | undefined> {
    if (
      this.contents.listFlights === undefined ||
      setup.flights === undefined ||
      listed.length === 0
    ) {
      return undefined;
    }
    const got = await this.contents.listFlights(listed, LIST_FLIGHTS_WAIT_MS, setup.flights);
    if (got === undefined) return undefined;
    const say = lostDaysForAi(got.flights, got, await this.#flightLimits());
    return say === null ? undefined : { say, ids: new Set(got.offerIds) };
  }
```

Стало:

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

  /**
   * The days of rest the flights of the list take (stage 10, part 6): the words for the model and
   * the offers of that tour; undefined — not known, or nothing lost.
   */
  async #lostDays(
    got: ListFlights | undefined,
  ): Promise<{ say: string; ids: ReadonlySet<string> } | undefined> {
    if (got === undefined) return undefined;
    const say = lostDaysForAi(got.flights, got, await this.#flightLimits());
    return say === null ? undefined : { say, ids: new Set(got.offerIds) };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const [rated, lost] = await Promise.all([
      this.links.ratingsFor?.(listed),
      this.#lostDays(listed, setup),
    ]);
```

Стало:

```ts
    const [rated, flights] = await Promise.all([
      this.links.ratingsFor?.(listed),
      this.#listFlights(listed, setup),
    ]);
    const lost = await this.#lostDays(flights);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      if (line !== undefined) beachLines[offer.id] = line;
    }
    const listInput = {
```

Стало:

```ts
      if (line !== undefined) beachLines[offer.id] = line;
    }
    // Where a tour lands away from the city of its hotel (stage 10, part 17: arrival.ts): by the
    // flights of the list read above, else by the name of its tour — no request more; and the
    // hotels on request.
    const place = listPlace(setup.destination, query, listed);
    const arrivals: Record<string, string> = {};
    for (const offer of listed) {
      const there = flights?.offerIds.includes(offer.id) === true ? flights.flights.there : null;
      const city = arrivalElsewhere(
        [offer.resortName, place],
        arrivalCity(there, readOfferRaw(offer.raw).tour),
      );
      if (city !== undefined) arrivals[offer.id] = arrivalWords(city);
    }
    const onRequest = new Set(
      listed.filter((offer) => offer.hotelAvailability === 'request').map((offer) => offer.id),
    );
    const listInput = {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(beachLines).length === 0 ? {} : { beachLines }),
      place: listPlace(setup.destination, query, listed),
```

Стало:

```ts
      ...(Object.keys(beachLines).length === 0 ? {} : { beachLines }),
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
      place,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(lost?.ids.has(offer.id) === true ? { lost_days: true } : {}),
        };
```

Стало:

```ts
          ...(lost?.ids.has(offer.id) === true ? { lost_days: true } : {}),
          // The tour lands away from the city of the hotel (stage 10, part 17).
          ...(arrivals[offer.id] === undefined ? {} : { arrival: arrivals[offer.id] }),
        };
```

- [ ] **Step 4: тесты проходят; типы**

`Tests  9 passed (9)`; `tsc --noEmit` — без ошибок.

- [ ] **Step 5: коммит** `feat(ai): search_tours tells the city of the arrival and lists both lines` — `d24b7d7b`.

---
### Task 4: feat(ai): the rule of the arrival elsewhere and of the hotel on request

- [ ] **Step 1: правило**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Платные доп. услуги (paid_extras) не входят в цену тура.
```

Стало:

```ts
- Советуешь вариант с arrival — одной строкой скажи, куда прилёт (не в город отеля) и что трансфер уточнит менеджер; трансфер сам не обещай. В availability «отель под запрос» — скажи, что отель под запрос и менеджер подтвердит.
- Платные доп. услуги (paid_extras) не входят в цену тура.
```

- [ ] **Step 2: отпечаток и предел падают**

`pnpm --filter @amin/api exec vitest run src/ai/settings-in-texts.spec.ts src/ai/prompt-additions.spec.ts`:

```
 FAIL … > keeps the instructions within 5 % of their size before
AssertionError: expected 20389 to be less than or equal to 20170.65
 FAIL … > keeps the rules of before at the defaults, …
Received: "ef4dcfc2a726935521fbbe16733a00af9d73606d726ea3731872b96fe526ac2d"
      Tests  2 failed | 12 passed (14)
```

- [ ] **Step 3: отпечаток и предел — ровно на прирост**

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // Stage 10, part 15: the dates of a window, other_lengths, cheaper_date; part 16: the occasions, the long ones.
    ).toBe('dec0b642f83cb3c4072e394ddfc5c204c9b2ef4ff3f71b03195e89cd69d9cd96');
```

Стало:

```ts
      // Stage 10, part 15: the dates of a window, other_lengths, cheaper_date; part 16: the occasions, the long ones;
      // part 17: the arrival elsewhere and the hotel on request.
    ).toBe('ef4dcfc2a726935521fbbe16733a00af9d73606d726ea3731872b96fe526ac2d');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 16 (final review): holidays longer than a month, +141.
    expect(now).toBeLessThanOrEqual(AI_RULES_BEFORE * 1.05 + 242 + 328 + 141);
```

Стало:

```ts
    // Stage 10, part 16 (final review): holidays longer than a month, +141.
    // Stage 10, part 17: the arrival elsewhere and the hotel on request, +228.
    expect(now).toBeLessThanOrEqual(AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228);
```

(Отпечаток и прирост — из вывода Step 2: `expected 20389 to be less than or equal to 20170.65` — прирост ровно длина новой строки с переводом строки, 228; `Received: "ef4dcfc2…ac2d"`.)

- [ ] **Step 4: тесты проходят** — те же два файла и `src/ai/ai-context.spec.ts`: `Tests  41 passed (41)`.

- [ ] **Step 5: коммит** `feat(ai): the rule of the arrival elsewhere and of the hotel on request` — `b28c7424`.

---
### Task 5: test(ai-eval): a hotel of Abu Dhabi on a tour to Sharjah, on request

- [ ] **Step 1: мир сценариев и тест мира**

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
}
```

Стало:

```ts
  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
  /** The supplier's name of its tour (`raw.tour`, stage 10, part 17); none — none. */
  tour?: string;
  /** Its hotel is on request (stage 10, part 17); none — there are places. */
  onRequest?: boolean;
}
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  {
    hotel: 'Haitang Garden Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Garden View',
    meal: 'HB',
    price: 1_738,
  },
];
```

Стало:

```ts
  {
    hotel: 'Haitang Garden Resort',
    resort: 'Санья',
    stars: 5,
    room: 'Garden View',
    meal: 'HB',
    price: 1_738,
  },
];
/** The country of the Emirates in the world of the dialogues (stage 10, part 17). */
export const EVAL_EMIRATES = 'ОАЭ';
/**
 * The hotels of Abu Dhabi of a dialogue of routes of the Emirates (stage 10, part 17: the agency's
 * task 8 — a hotel of Abu Dhabi on Kompas's tour to Sharjah, on request): made up.
 */
export const EVAL_EMIRATES_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Corniche Garden Hotel',
    resort: 'Абу-Даби',
    stars: 4,
    room: 'Deluxe',
    meal: 'BB',
    price: 2_387,
    tour: 'AE: Шарджа из Бишкека (Air Arabia)',
    onRequest: true,
  },
  {
    hotel: 'Saadiyat Pearl Resort',
    resort: 'Абу-Даби',
    stars: 5,
    room: 'Superior',
    meal: 'BB',
    price: 2_734,
    tour: 'AE: Абу-Даби из Бишкека (GDS: Etihad Airways)',
  },
];
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      ...EVAL_SRI_LANKA_HOTELS.map((hotel) => [hotel.resort, EVAL_SRI_LANKA] as const),
    ];
```

Стало:

```ts
      ...EVAL_SRI_LANKA_HOTELS.map((hotel) => [hotel.resort, EVAL_SRI_LANKA] as const),
      ...EVAL_EMIRATES_HOTELS.map((hotel) => [hotel.resort, EVAL_EMIRATES] as const),
    ];
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
        ? sameLoosely(routed[0], EVAL_CHINA)
          ? EVAL_HAINAN_HOTELS
          : EVAL_THAILAND_HOTELS
```

Стало:

```ts
        ? sameLoosely(routed[0], EVAL_CHINA)
          ? EVAL_HAINAN_HOTELS
          : sameLoosely(routed[0], EVAL_EMIRATES)
            ? EVAL_EMIRATES_HOTELS
            : EVAL_THAILAND_HOTELS
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      sold === EVAL_SRI_LANKA_HOTELS ||
      sold === EVAL_HAINAN_HOTELS;
```

Стало:

```ts
      sold === EVAL_SRI_LANKA_HOTELS ||
      sold === EVAL_HAINAN_HOTELS ||
      sold === EVAL_EMIRATES_HOTELS;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      const offer =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
      this.#offers.set(offer.id, offer);
```

Стало:

```ts
      const timed =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
      // The supplier's name of the tour and the hotel on request (stage 10, part 17).
      const offer: StoredOffer =
        hotel.tour === undefined && hotel.onRequest !== true
          ? timed
          : {
              ...timed,
              ...(hotel.onRequest === true ? { hotelAvailability: 'request' as const } : {}),
              raw: { ...timed.raw, ...(hotel.tour === undefined ? {} : { tour: hotel.tour }) },
            };
      this.#offers.set(offer.id, offer);
```

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
  it('gives the other rooms of a hotel shown as a list of their own, dearer by the sums of the script (stage 6, part 5e)', async () => {
```

Стало:

```ts
  it('sells the hotels of Abu Dhabi in a dialogue of routes of the Emirates, one on request (stage 10, part 17)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, {
      routes: { ОАЭ: ['Бишкек'] },
    });
    await world.build(dialogue.id, { historyMessages: 10 });

    const found = await world.search(
      { ...QUERY, country: 'ОАЭ', resorts: ['Абу-Даби'], budget: undefined },
      { conversationId: dialogue.id },
    );
    if (found.kind !== 'results') throw new Error('no results');
    expect(found.offers.map((offer) => [offer.resort, offer.hotelAvailability])).toEqual([
      ['Абу-Даби', 'request'],
      ['Абу-Даби', 'yes'],
    ]);
    expect(await world.countriesOfPlace('Абу-Даби')).toEqual(['ОАЭ']);
  });

  it('gives the other rooms of a hotel shown as a list of their own, dearer by the sums of the script (stage 6, part 5e)', async () => {
```

- [ ] **Step 2: тест мира падает** — `pnpm --filter @amin/api exec vitest run src/ai/eval/eval-world.spec.ts` при `eval-world.ts` без правок (`git stash` одного файла на время прогона):

```
 FAIL … > sells the hotels of Abu Dhabi in a dialogue of routes of the Emirates, one on request (stage 10, part 17)
Error: no results
      Tests  1 failed | 29 passed (30)
```

- [ ] **Step 3: сценарий**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          occasion: { within: { from: `${MARCH_YEAR}-03-08`, to: `${MARCH_YEAR}-03-08` } },
          mentions: [/не\s+нашл|нет|не\s+попада|не\s+будет|ближайш/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
          occasion: { within: { from: `${MARCH_YEAR}-03-08`, to: `${MARCH_YEAR}-03-08` } },
          mentions: [/не\s+нашл|нет|не\s+попада|не\s+будет|ближайш/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 17 (the agency's task 8 of 19.11): a hotel of Abu Dhabi on a tour to Sharjah,
    // on request — the list writes both lines under it, and the reply names them.
    id: 'ru-115-arrival-elsewhere',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { ОАЭ: ['Бишкек'] },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Абу-Даби из Бишкека: один взрослый и двое детей 6 и 8 лет, вылет в середине следующего месяца, 6 ночей. Бюджет до 3000 долларов. Что посоветуете подешевле?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [
            /✈️ прилёт в Шарджу — трансфер уточнит менеджер/u,
            /🏨 отель под запрос — менеджер подтвердит/u,
          ],
          says: [/Шардж/iu, /под\s+запрос|подтверд/iu],
        },
      },
    ],
  },
];
```

- [ ] **Step 4: тесты проходят** — `src/ai/eval/eval-world.spec.ts` `30 passed`, `src/ai/eval/ai-eval.spec.ts` `46 passed`, `src/ai/eval/eval-run-result.spec.ts` `5 passed`; `tsc --noEmit` — без ошибок.

- [ ] **Step 5: коммит** `test(ai-eval): a hotel of Abu Dhabi on a tour to Sharjah, on request` — `aa5d259c`.

---
## Проверка (без полного `pnpm check`, решение владельца 2026-11-19)

- `pnpm -r exec tsc --noEmit` — без ошибок.
- `eslint` по изменённым `.ts` — без замечаний; `prettier --check` — замечание только к `arrival.spec.ts` (две строки длиннее/короче 100 знаков): исправлено `prettier --write` и одинаково в тексте плана (Task 1, Step 1), коммит `252f50ee`.
- Unit, по одному файлу: все 47 файлов `src/ai/**/*.spec.ts` и `src/search/ai-scope.spec.ts` — 554 теста, 0 падений (тем же набором одной командой `src/ai`: `Test Files 47 passed`, `Tests 520 passed`).
- Интеграционные с базой, по одному: `test/ai-tools.int-spec.ts` `19 passed`, `test/ai-turn.int-spec.ts` `12 passed`, `test/ai-turn-lead.int-spec.ts` `5 passed`.
- `pnpm build`: `apps/admin build: Done`, `apps/api build: Done`.
- Полный `pnpm check` не запускался (решение владельца 2026-11-19) — его делает CI.

## Исправления итоговой проверки

Причина: живые данные сервера (2026-11-20, предложения за 3 дня): у Kompas `hotel_availability = request` у 2 395 из 2 826 предложений (85 %); тур «AE: Шарджа из Бишкека (Air Arabia)» продаёт в основном отели Абу-Даби и районов Дубая, «AE: Дубай из Бишкека (GDS: Flydubai)» — 508 предложений отелей Абу-Даби. В прежнем виде новые строки стояли бы почти под каждым вариантом, а обещание трансфера пропадало бы из шапки без оснований. Решения координатора (владелец может изменить):

1. **Строка о прилёте — только факт.** `arrivalWords` (`apps/api/src/ai/arrival.ts`) возвращает «прилёт в Шарджу» (без «— трансфер уточнит менеджер»); поле `arrival` для модели — то же. Шапка «В стоимость входит» не меняется никогда: из `offer-list.ts` убраны `landsElsewhere` и фильтр `TRANSFER` (WhatsApp и Instagram). Тесты: `arrival.spec`, `offer-list.spec` (шапка и подвал Instagram с трансфером при любом прилёте), `ai-list-flights.spec`.
2. **Трансфер — по составу пакета поставщика.** `get_offer_details` (`ai-tools.ts`) добавляет поле `arrival` (`arrivalElsewhere([resortName], arrivalCity(contents.there, raw.tour))` — те же функции, что в `search_tours`) только для варианта с прилётом в другой город; для остальных ответ побайтно прежний. «Трансфер в составе» определяется так: состав пакета получен (`contents.items`) — `includes` и `package_items` строятся из него, и слова о трансфере есть, только если среди услуг есть `kind: 'transfer'` (как `packageItemsForAi`); состава нет — из общего текста `ai.packageIncludes.model` (`withoutTransfer`: части по запятой со словом «трансфер» убираются) и из `package_items` по `packetType` слова о трансфере убираются. Правило `AI_RULES` заменено на: «- Советуешь вариант с arrival — одной строкой скажи, куда прилёт (это не город отеля). О трансфере для него говори только по get_offer_details: есть в составе — входит, нет — уточнит менеджер. В availability «отель под запрос» — скажи, что отель под запрос и менеджер подтвердит.» (+52 знака: предел в `prompt-additions.spec` +52, отпечаток sha256 в `settings-in-texts.spec` обновлён). Описание `get_offer_details` — фраза про `arrival`. Тесты: `ai-offer-details-tool.spec` (трансфер в составе; нет в составе; состав не получен; без прилёта — как раньше; фикстура `OFFER` теперь с городом отеля «Дубай», чтобы не иметь прилёта).
3. **Отель под запрос.** Если под запрос все варианты списка и их больше одного — одна строка `ON_REQUEST_ALL_LINE` «🏨 отели под запрос — наличие подтвердит менеджер» сразу после строки цен (в шапке WhatsApp; в подвале Instagram с новой строки), под вариантами её нет; иначе (часть или один вариант) — строка `ON_REQUEST_LINE` под вариантом, как было. Поле `availability` модели не менялось. Тесты `offer-list.spec`: все — одна строка; часть и один — под вариантами; Instagram то же; ни одного — побайтно прежний.
4. **Описание `search_tours`:** «availability — «мест мало», «мест нет» или «отель под запрос» своими словами» (+21 знак).
5. **Сценарий `ru-115-arrival-elsewhere`:** ожидание списка `/✈️ прилёт в Шарджу$/mu` (без хвоста); строка об отеле под запрос остаётся под вариантом (в мире под запрос один из двух отелей); ответ — «Шардж…» и «под запрос/подтверд…» (прежние).
