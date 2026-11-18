# Этап 10, часть 13. Подбор нескольких номеров для компании — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть меняет список отелей, цены и заявки — после автора одна итоговая проверка, opus, и одно исправление). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** Локальный `main` `17b1c4b` (слияние части 12). Рабочая ветка `stage-10-part-13` (рабочее дерево `.worktrees/s10p13`). Миграции нет.

**Goal:** корректировка турфирмы 5 (`docs/discovery/11-agency-corrections.md`): «Если едут 3–5 человек и более — уточнять, в одном номере или в разных». Часть 5 сделала только вопрос, на «в разных» бот отдавал расчёт менеджеру. Теперь бот сам ищет и считает несколько номеров: `search_tours` с `rooms`, список с строкой на номер и суммой, заявка на такой вариант с перепроверкой каждого номера.

**Architecture:** новый чистый модуль `apps/api/src/ai/room-search.ts` (проверка `rooms`, составы для поиска, сборка вариантов по отелю, список, перепроверка нескольких номеров). `search_tours` с `rooms` (`AiTools.#roomsSearch`): для каждого разного состава номера — обычный поиск AI (одинаковые составы — один раз, без бюджета; кеш обычный), затем первые 500 предложений каждого поиска (`SearchService.searchOffers` = `SearchStore.page`) собираются по отелю: тот же поставщик, отель (`hotelKey`), дата, ночи и валюта; питание — одинаковое во всех номерах, если в отеле оно есть у всех составов (самая дешёвая сумма), иначе самый дешёвый номер каждого состава; тип номера может отличаться; цена — сумма (в сомах — если у всех номеров есть). Отели без номера на каждый состав не показываются; бюджет — к сумме. Один вариант на отель — самый дешёвый. Список (`search.offersForAi` мест): самый дешёвый, затем отели турфирмы, затем по цене; порядок — по сумме. Вариант хранится как поиск со своим списком (`aiList` с `own: true`, как список выбора модели): предложение первого номера (его id поставщика, тур, запрос — по нему работают `get_offer_details`, `get_hotel_variants`, `get_hotel_info`, `send_hotel_photos`) со всем составом, суммой и номерами в `raw.aminRooms`. Пока `rooms` = null, всё идёт прежним путём (`#roomsSearch` не вызывается; список, модель и заявка читают `aminRooms` только когда он есть).

**Tech Stack:** NestJS, drizzle, zod, Vitest. Новых зависимостей и миграций нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs`, `step-script.mjs`), коммит на задачу; выводы — в итогах части карты этапа.

## Решения части

| Что | Значение | Кто |
| --- | --- | --- |
| Параметр | `search_tours.rooms`: 2–3 номера `{adults, children_ages}`, в каждом взрослый, вместе — весь состав (`roomsProblem`; иначе `bad_request` `rooms`); null — прежний поиск | Координатор (1) |
| Когда модель передаёт `rooms` | Клиент сказал «в разных»; кто с кем — как сказал, не сказал — очевидное деление (4 → 2+2, 3 → 2+1) и вопрос «так ли поселить» в ответе со списком | Координатор (1), формулировка — автор |
| Поиск | Каждый разный состав — обычный поиск AI одновременно (общее время — как у одного поиска), без бюджета (бюджет — к сумме); одинаковые составы — один поиск; до 3 поисков (не больше 2 дополнительных); рейсы списка не запрашиваются (`flights.ask: false`) | Координатор (2); «рейсы не спрашивать» — автор |
| Сбой | Любой поиск номера не ответил (все поставщики — сбой, поиск недоступен) — `rooms_failed` с текстом «Не удалось собрать номера…», сумм нет; неполный ответ (`partial`) — список с `partial: true` | Координатор (2); `partial` — автор |
| Нет отеля со всеми номерами | `nothing_found`, `rooms_not_matched: true`, совет: другие даты, другое деление, один номер | Автор |
| Отбор списка | Самый дешёвый, отели турфирмы (`agency_pick` или справка турфирмы в поиске любого состава), остальные по сумме; места — `search.offersForAi`; порядок — по сумме. Выбор подборки моделью (`choose_offers`) и подбор семейного номера (`room_choice`) для номеров не делаются | Автор (упрощение «прежних правил» к суммам) |
| Список клиенту | WhatsApp: под отелем строка на номер «🛏 2 взрослых: Standard Room, BB — 1 000 USD» вместо строки номера, вместо цены — «Всего за 2 номера: 2 100 USD»; в шапке «👫» — весь состав. Instagram: «🛏 2 взр.: Standard Room — 1 000 USD» (питание — во второй строке, если у номеров одно, иначе в строке номера), «Всего за 2 номера: 2 100 USD · ⭐ … · ссылка» | Координатор (3), вид — автор |
| Модель | В варианте `rooms` (`party`, `room`, `meal`, `price` каждого) и общая `price`; то же в `get_offer_details` | Координатор (4) |
| Заявка | Одна заявка на вариант (его цена — сумма); `create_lead` перепроверяет предложение каждого номера (один раз на разное предложение), складывает: номер пропал — `unavailable`; новая цена в другой валюте — `other_currency`; новая цена номера — `price_changed` с новой суммой, «только с согласия»; номер не подтверждён — `unconfirmed`. Номера пишутся в `leads.note` | Координатор (5), без миграции |
| Что видит менеджер | Карточка заявки: предложение — отель, тип номера первого номера, весь состав, цена — сумма; «Заметка» — «Номера (2), всего 2 000 USD:» и строка на номер «1) 2 взрослых — Standard, AI — 1 000 USD» (при новой цене — «(после перепроверки; цены номеров — при подборе)») | Автор |
| `get_offer_details`, `get_hotel_variants`, `get_hotel_info` | По первому номеру (предложение варианта — копия его предложения), не падают; `get_hotel_variants` считает весь состав варианта | Координатор (6) |
| Правило | «Компания и номера» в `AI_RULES`: «в разных» — `search_tours` с `rooms`, сумма — системы | Координатор (7) |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, `pnpm build`.
2. Живая модель и сервер не используются.
3. Промпт (`AI_RULES` + описания инструментов) — не больше +450 знаков.
4. Пока `rooms` не передан, поиск, список и заявка — побайтно прежние: прежние тесты списка, поиска и заявок проходят без правки ожиданий (кроме `rooms: null` в аргументах и порядка полей схемы); `ai-rooms-tool.spec` и `ai-leads.int-spec` проверяют прежний путь явно.

---
### Task 1: Номера компании — сборка вариантов (чистые функции)

**Files:**
- Create: `apps/api/src/ai/room-search.ts`, `apps/api/src/ai/room-search.spec.ts`

- [ ] **Step 1: Тест (падает: модуля нет)**

Создайте `apps/api/src/ai/room-search.spec.ts`:

```ts
import type { RecheckResponse } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import {
  combineRooms,
  distinctParties,
  partyKey,
  ROOMS_RAW_KEY,
  roomsList,
  roomsOf,
  roomsProblem,
  roomsRecheck,
} from './room-search.js';

/** An offer of a room's search: Kemer, the 5th, 7 nights, AI, in USD, unless changed. */
const stored = (extra: Partial<StoredOffer>): StoredOffer => ({
  id: 'x',
  searchId: 's',
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: 'h1',
  hotelName: 'Sea Hotel',
  resortExternalId: 'r1',
  resortName: 'Kemer',
  stars: 5,
  category: '*****',
  room: 'Standard',
  meal: 'AI',
  checkIn: '2026-12-05',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1000,
  currency: 'USD',
  priceKgs: 87_450,
  fxRate: 87.45,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'T' },
  hotelKey: 'sup:h1',
  createdAt: new Date('2026-11-19T00:00:00Z'),
  ...extra,
});

const TWO = { adults: 2, childrenAges: [] };
const ONE = { adults: 1, childrenAges: [] };
const THREE = { adults: 3, childrenAges: [] };

describe('the rooms of a company (stage 10, part 13)', () => {
  it('takes 2 or 3 rooms that hold the party, an adult in each', () => {
    expect(roomsProblem([TWO, TWO], 4, [])).toBeNull();
    expect(roomsProblem([{ adults: 1, childrenAges: [5] }, TWO], 3, [5])).toBeNull();
    expect(roomsProblem([TWO], 2, [])).toMatch(/rooms/);
    expect(roomsProblem([TWO, TWO, TWO, TWO], 8, [])).toMatch(/rooms/);
    expect(roomsProblem([TWO, { adults: 0, childrenAges: [5] }], 2, [5])).toMatch(/adult/);
    expect(roomsProblem([TWO, ONE], 4, [])).toMatch(/adults/);
    expect(roomsProblem([TWO, ONE], 3, [5])).toMatch(/children/);
  });

  it('searches each party once', () => {
    expect(partyKey({ adults: 2, childrenAges: [9, 3] })).toBe('2|3,9');
    expect(distinctParties([TWO, TWO])).toEqual([TWO]);
    expect(distinctParties([TWO, ONE, TWO])).toEqual([TWO, ONE]);
  });

  it('puts the rooms of one hotel, date and nights together: the same meal, the cheapest room of each, the sum', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'a-bb', meal: 'BB', price: 700, priceKgs: 61_215 }),
          stored({ id: 'a-ai', price: 1000 }),
          stored({
            id: 'b',
            hotelKey: 'sup:h2',
            hotelExternalId: 'h2',
            hotelName: 'B',
            price: 900,
          }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({ id: 'c-ai', adults: 1, room: 'Single', price: 600, priceKgs: 52_470 }),
          stored({ id: 'c-ro', adults: 1, meal: 'RO', price: 300 }),
        ],
      ],
    ]);
    const [combo, ...rest] = combineRooms([TWO, ONE], offers, THREE, undefined, {});
    // Hotel B has no room for one: not shown.
    expect(rest).toEqual([]);
    expect(combo).toMatchObject({
      id: 'a-ai',
      adults: 3,
      childrenAges: [],
      meal: 'AI',
      price: 1600,
      priceKgs: 139_920,
    });
    expect(roomsOf(combo!.raw)).toEqual([
      {
        offerId: 'a-ai',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'c-ai',
        adults: 1,
        childrenAges: [],
        room: 'Single',
        meal: 'AI',
        price: 600,
        currency: 'USD',
        priceKgs: 52_470,
      },
    ]);
    expect(combo!.raw['tour']).toBe('T');
  });

  it('takes the cheapest room of each party when no meal is common, never two currencies, and keeps the sum within the budget', () => {
    const offers = new Map([
      [partyKey(TWO), [stored({ id: 'a', meal: 'BB', price: 700 })]],
      [
        partyKey(ONE),
        [
          stored({ id: 'c', adults: 1, meal: 'RO', price: 300, priceKgs: null }),
          stored({ id: 'eur', adults: 1, currency: 'EUR', price: 1 }),
        ],
      ],
    ]);
    const [combo] = combineRooms([TWO, ONE], offers, THREE, undefined, {});
    expect(combo).toMatchObject({ id: 'a', meal: 'BB', price: 1000, priceKgs: null });
    expect(roomsOf(combo!.raw)?.map((part) => part.meal)).toEqual(['BB', 'RO']);
    expect(combineRooms([TWO, ONE], offers, THREE, { max: 999, currency: 'USD' }, {})).toEqual([]);
    expect(
      combineRooms([TWO, ONE], offers, THREE, { max: 1000, currency: 'USD' }, {}),
    ).toHaveLength(1);
  });

  it('takes the same offer for two rooms of one party, and one variant a hotel, the cheapest', () => {
    const offers = new Map([
      [
        partyKey(TWO),
        [
          stored({ id: 'late', checkIn: '2026-12-07', price: 800 }),
          stored({ id: 'early', price: 900 }),
        ],
      ],
    ]);
    const combos = combineRooms([TWO, TWO], offers, { adults: 4, childrenAges: [] }, undefined, {});
    expect(combos.map((one) => [one.id, one.price])).toEqual([['late', 1600]]);
    expect(roomsOf(combos[0]!.raw)?.map((part) => part.offerId)).toEqual(['late', 'late']);
  });

  it('lists the cheapest first, then the agency’s hotels, then by price — sorted by the sum', () => {
    const combos = [
      stored({ id: '1', hotelKey: 'k1', price: 100 }),
      stored({ id: '2', hotelKey: 'k2', price: 200 }),
      stored({ id: '3', hotelKey: 'k3', price: 300 }),
    ];
    expect(roomsList(combos, 2, new Set(['k3'])).map((one) => one.id)).toEqual(['1', '3']);
    expect(roomsList(combos, 2, new Set()).map((one) => one.id)).toEqual(['1', '2']);
  });

  it('reads no rooms of an offer of one room', () => {
    expect(roomsOf({ tour: 'T' })).toBeUndefined();
    expect(roomsOf({ [ROOMS_RAW_KEY]: [{ offerId: 'x' }] })).toBeUndefined();
    expect(roomsOf(null)).toBeUndefined();
  });

  it('rechecks each room: the sum, a change, nothing known, a room gone', () => {
    const parts = [
      {
        offerId: 'a',
        adults: 2,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'a',
        adults: 2,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 1000,
        currency: 'USD',
        priceKgs: 87_450,
      },
      {
        offerId: 'b',
        adults: 1,
        childrenAges: [],
        room: 'S',
        meal: 'AI',
        price: 500,
        currency: 'USD',
        priceKgs: null,
      },
    ];
    const answer = (offerId: string, extra: Partial<RecheckResponse>): RecheckResponse => ({
      offerId,
      status: 'same',
      price: 1000,
      currency: 'USD',
      newPrice: null,
      newCurrency: null,
      newPriceKgs: null,
      kgsRate: null,
      error: null,
      checkedAt: '2026-11-19T10:00:00.000+00:00',
      ...extra,
    });
    const recheck = (a: Partial<RecheckResponse> | undefined, b: Partial<RecheckResponse>) =>
      roomsRecheck(
        'combo',
        parts,
        new Map([
          ['a', a === undefined ? undefined : answer('a', a)],
          ['b', answer('b', b)],
        ]),
        2500,
        'USD',
      );
    expect(recheck({}, {})).toMatchObject({
      offerId: 'combo',
      status: 'same',
      price: 2500,
      newPrice: 2500,
    });
    expect(recheck({ status: 'changed', newPrice: 1100, newCurrency: 'USD' }, {})).toMatchObject({
      status: 'changed',
      newPrice: 2700,
      newCurrency: 'USD',
    });
    expect(recheck({ status: 'changed', newPrice: 900, newCurrency: 'EUR' }, {})).toMatchObject({
      status: 'changed',
      newCurrency: 'EUR',
    });
    expect(recheck({}, { status: 'unconfirmed' })).toMatchObject({
      status: 'unconfirmed',
      newPrice: null,
    });
    expect(recheck({}, { status: 'unavailable' })).toMatchObject({ status: 'unavailable' });
    expect(recheck(undefined, {})).toBeUndefined();
  });
});
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/room-search.spec.ts`
Expected: FAIL — `Error: Cannot find module './room-search.js' imported from …/room-search.spec.ts`.

- [ ] **Step 2: Модуль**

Создайте `apps/api/src/ai/room-search.ts`:

```ts
import type { Budget, KgsRates, RecheckResponse } from '@amin/contracts';
import * as z from 'zod';
import { priceInBudgetCurrency } from '../search/search-results.js';
import type { StoredOffer } from '../search/search-store.js';

/*
 * The rooms of a company that lives apart (stage 10, part 13; the agency's correction 5 «уточнять,
 * в одном номере или в разных»): each party of a room is searched as a search of its own, and the
 * code puts the rooms of one hotel together — the same supplier, hotel, date, nights and currency;
 * the same meal in every room when the hotel has one, else the cheapest room of each; the price
 * the sum. A hotel without a room for every party is not shown. Pure functions.
 */

/** A room of the company: its adults and the ages of its children. */
export interface RoomParty {
  adults: number;
  childrenAges: readonly number[];
}

/** The rooms search_tours takes: two or three (a search of each party at most three). */
export const ROOMS_MIN = 2;
export const ROOMS_MAX = 3;
/** The offers of each room's search read to put the rooms together, by price. */
export const ROOM_OFFERS_MAX = 500;
/** Where an offer of several rooms keeps them, in its `raw` (no supplier writes this key). */
export const ROOMS_RAW_KEY = 'aminRooms';

const RoomPartSchema = z.object({
  /** The offer of the room's search: the recheck asks the supplier of it. */
  offerId: z.string(),
  adults: z.int(),
  childrenAges: z.array(z.int()),
  room: z.string(),
  meal: z.string(),
  price: z.number(),
  currency: z.string(),
  priceKgs: z.number().nullable(),
});
/** A room of an offer of several rooms, as the offer keeps it. */
export type RoomPart = z.infer<typeof RoomPartSchema>;
const RoomPartsSchema = z.array(RoomPartSchema).min(ROOMS_MIN);

/** The rooms of an offer of several rooms; undefined — an offer of one room. */
export function roomsOf(raw: unknown): RoomPart[] | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const parsed = RoomPartsSchema.safeParse((raw as Record<string, unknown>)[ROOMS_RAW_KEY]);
  return parsed.success ? parsed.data : undefined;
}

const sorted = (ages: readonly number[]): number[] => [...ages].sort((a, b) => a - b);

/** The key of a party: rooms of the same party are searched once. */
export const partyKey = (party: RoomParty): string =>
  `${party.adults}|${sorted(party.childrenAges).join(',')}`;

/** Why the rooms cannot be searched (a message for the model); null — they can. */
export function roomsProblem(
  rooms: readonly RoomParty[],
  adults: number,
  childrenAges: readonly number[],
): string | null {
  if (rooms.length < ROOMS_MIN || rooms.length > ROOMS_MAX) {
    return `From ${ROOMS_MIN} to ${ROOMS_MAX} rooms`;
  }
  if (rooms.some((room) => room.adults < 1)) return 'Every room has an adult';
  if (rooms.reduce((sum, room) => sum + room.adults, 0) !== adults) {
    return 'The adults of the rooms are not the adults of the party';
  }
  if (
    sorted(rooms.flatMap((room) => room.childrenAges)).join(',') !== sorted(childrenAges).join(',')
  ) {
    return 'The children of the rooms are not the children of the party';
  }
  return null;
}

/** The parties to search, each once, in the order of the rooms. */
export function distinctParties(rooms: readonly RoomParty[]): RoomParty[] {
  const parties = new Map<string, RoomParty>();
  for (const room of rooms) if (!parties.has(partyKey(room))) parties.set(partyKey(room), room);
  return [...parties.values()];
}

const cents = (amount: number): number => Math.round(amount * 100);
const sumOf = (amounts: readonly number[]): number =>
  amounts.reduce((sum, amount) => sum + cents(amount), 0) / 100;
const hotelOf = (offer: StoredOffer): string =>
  offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;
/** By the som price when both have one, else by the price; then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  (one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price)) || one.rank - other.rank;
const cheapestOf = (offers: readonly StoredOffer[]): StoredOffer | undefined =>
  [...offers].sort(cheaper)[0];

/**
 * The offer of the rooms: the first room's (its id, supplier, tour and request — the details, the
 * variants and the photos of the hotel are of it) with the whole party, the sum of the prices (in
 * som too when every room has one) and the rooms in `raw`.
 */
function combinedOffer(parts: readonly StoredOffer[], party: RoomParty): StoredOffer {
  const first = parts[0]!;
  const kgs = parts.map((part) => part.priceKgs);
  return {
    ...first,
    adults: party.adults,
    childrenAges: [...party.childrenAges],
    price: sumOf(parts.map((part) => part.price)),
    priceKgs: kgs.every((one) => one !== null) ? sumOf(kgs) : null,
    raw: {
      ...first.raw,
      [ROOMS_RAW_KEY]: parts.map((part): RoomPart => ({
        offerId: part.id,
        adults: part.adults,
        childrenAges: [...part.childrenAges],
        room: part.room,
        meal: part.meal,
        price: part.price,
        currency: part.currency,
        priceKgs: part.priceKgs,
      })),
    },
  };
}

/**
 * The hotels where every room is found, one variant a hotel — the cheapest — by the sum, cheapest
 * first. `offersOf` — the offers of each party's search by partyKey; `party` — the whole company;
 * the budget applies to the sum.
 */
export function combineRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  budget: Budget | undefined,
  rates: KgsRates,
): StoredOffer[] {
  const keys = rooms.map(partyKey);
  const groups = new Map<string, Map<string, StoredOffer[]>>();
  for (const [key, offers] of offersOf) {
    for (const offer of offers) {
      const at = `${offer.supplierId}|${hotelOf(offer)}|${offer.checkIn}|${offer.nights}|${offer.currency}`;
      const group = groups.get(at) ?? new Map<string, StoredOffer[]>();
      groups.set(at, group);
      group.set(key, [...(group.get(key) ?? []), offer]);
    }
  }
  const best = new Map<string, StoredOffer>();
  for (const group of groups.values()) {
    if (keys.some((key) => !group.has(key))) continue;
    const of = (key: string, meal?: string) =>
      cheapestOf(group.get(key)!.filter((offer) => meal === undefined || offer.meal === meal));
    const meals = [...new Set(group.get(keys[0]!)!.map((offer) => offer.meal))].filter((meal) =>
      keys.every((key) => group.get(key)!.some((offer) => offer.meal === meal)),
    );
    let parts: StoredOffer[] | undefined;
    for (const meal of meals) {
      const one = keys.map((key) => of(key, meal)!);
      if (
        parts === undefined ||
        sumOf(one.map((o) => o.price)) < sumOf(parts.map((o) => o.price))
      ) {
        parts = one;
      }
    }
    parts ??= keys.map((key) => of(key)!);
    const combined = combinedOffer(parts, party);
    if (budget !== undefined) {
      const price = priceInBudgetCurrency(combined, budget, rates);
      if (price !== undefined && price > budget.max) continue;
    }
    const before = best.get(hotelOf(combined));
    if (before === undefined || cheaper(combined, before) < 0)
      best.set(hotelOf(combined), combined);
  }
  return [...best.values()].sort(cheaper);
}

/**
 * The list of the rooms' variants (`places` — `search.offersForAi`): the cheapest, then the
 * agency's hotels (`agency` — their hotel keys), then the rest by price; sorted by the sum.
 */
export function roomsList(
  combos: readonly StoredOffer[],
  places: number,
  agency: ReadonlySet<string>,
): StoredOffer[] {
  const first = combos.slice(0, 1);
  const own = combos.filter((one) => agency.has(hotelOf(one)));
  const chosen = new Set<StoredOffer>();
  for (const one of [...first, ...own, ...combos]) {
    if (chosen.size >= places) break;
    chosen.add(one);
  }
  return combos.filter((one) => chosen.has(one));
}

/** The hotel key of an offer, as `roomsList` takes the agency's hotels. */
export const roomsHotelOf = hotelOf;

/**
 * The recheck of an offer of several rooms: each room's offer rechecked (`answers`, by its id) as
 * one — a room gone or not answered (undefined): gone; a new price in another currency: changed in
 * it; a new price of a room: changed, the sum with the others' prices; a room not confirmed:
 * unconfirmed; else the same, the sum.
 */
export function roomsRecheck(
  offerId: string,
  parts: readonly RoomPart[],
  answers: ReadonlyMap<string, RecheckResponse | undefined>,
  price: number,
  currency: string,
): RecheckResponse | undefined {
  const got = parts.map((part) => answers.get(part.offerId));
  if (got.some((one) => one === undefined)) return undefined;
  const all = got as RecheckResponse[];
  const base = {
    offerId,
    price,
    currency,
    kgsRate: null,
    error: null,
    checkedAt: all[0]!.checkedAt,
  };
  const none = { newPrice: null, newCurrency: null, newPriceKgs: null };
  if (all.some((one) => one.status === 'unavailable'))
    return { ...base, status: 'unavailable', ...none };
  const other = all.find(
    (one) => one.status === 'changed' && one.newPrice !== null && one.newCurrency !== currency,
  );
  if (other !== undefined) {
    return {
      ...base,
      status: 'changed',
      newPrice: other.newPrice,
      newCurrency: other.newCurrency,
      newPriceKgs: null,
    };
  }
  const known = all.map((one, at) =>
    one.status === 'same'
      ? (one.newPrice ?? parts[at]!.price)
      : one.status === 'changed'
        ? one.newPrice
        : null,
  );
  const kgs = all.map((one, at) =>
    one.status === 'same' ? (one.newPriceKgs ?? parts[at]!.priceKgs) : one.newPriceKgs,
  );
  const changed = all.some((one) => one.status === 'changed' && one.newPrice !== null);
  if (!changed && known.some((one) => one === null)) {
    return { ...base, status: 'unconfirmed', ...none };
  }
  return {
    ...base,
    status: changed ? 'changed' : 'same',
    newPrice: sumOf(known.map((one, at) => one ?? parts[at]!.price)),
    newCurrency: currency,
    newPriceKgs: kgs.every((one) => one !== null) ? sumOf(kgs) : null,
  };
}
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/room-search.spec.ts`
Expected: PASS.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/room-search.ts apps/api/src/ai/room-search.spec.ts
git commit -m "feat(ai): the rooms of a company are put together by hotel, date, nights and meal, the price the sum" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Список клиенту — строка на каждый номер и итог

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-list.spec.ts`

- [ ] **Step 1: Тест (падает: строк номеров нет)**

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

SPEC = 'apps/api/src/ai/offer-list.spec.ts'
edit(SPEC, [
    ("} from './offer-list.js';\n",
     "} from './offer-list.js';\nimport { ROOMS_RAW_KEY } from './room-search.js';\n"),
])
Path(SPEC).write_text(Path(SPEC).read_text() + """
describe('the list of the variants of several rooms (stage 10, part 13)', () => {
  const part = (adults: number, room: string, price: number) => ({
    offerId: `o-${adults}-${price}`,
    adults,
    childrenAges: [],
    room,
    meal: 'BB',
    price,
    currency: 'USD',
    priceKgs: null,
  });
  const rooms = offer({
    adults: 4,
    childrenAges: [],
    price: 2_100,
    raw: {
      ...offer().raw,
      [ROOMS_RAW_KEY]: [part(2, 'Standard Room', 1_000), part(2, 'Superior Room', 1_100)],
    },
  });

  it('writes a line a room — the party, the room, the meal, the price — and the sum of the rooms; the head has the whole party', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [rooms],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toContain('👫 4 взрослых\\n');
    expect(text).toContain(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        '🛏 2 взрослых: Standard Room, BB — 1 000 USD',
        '🛏 2 взрослых: Superior Room, BB — 1 100 USD',
        'Всего за 2 номера: 2 100 USD',
      ].join('\\n'),
    );
    expect(text).not.toContain('Deluxe Twin bed Room');
  });

  it('writes them short in Instagram, the sum before the rating and the link', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [rooms],
      links: LINKS,
      ratings: new Map([['ssaw', { score: 9.1, reviews: 10 }]]),
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    });
    expect(list?.text).toContain(
      [
        '№1 SSAW Boutique Hotel 4★ — Дадунхай',
        '28.12, 8 ночей, питание на базе завтрака',
        '🛏 2 взр.: Standard Room — 1 000 USD',
        '🛏 2 взр.: Superior Room — 1 100 USD',
        `Всего за 2 номера: 2 100 USD · ⭐ 9,1/10 · ${customerLink(LINKS.get('ssaw'))!}`,
      ].join('\\n'),
    );
    expect(list?.text).toContain('Хайнань из Алматы, 4 взрослых');
  });
});
""")
PY
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/offer-list.spec.ts`
Expected: FAIL — 2 failed (строк `🛏 …` и «Всего за 2 номера» нет).

- [ ] **Step 2: Строки номеров**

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

LIST = 'apps/api/src/ai/offer-list.ts'
edit(LIST, [
    ("import { offerLabel, type ShownOffer } from './conversation-offers.js';\n",
     "import { offerLabel, type ShownOffer } from './conversation-offers.js';\nimport { type RoomPart, roomsOf } from './room-search.js';\n"),
    ("function roomLine(offer: ListedOffer, placement: string | undefined): string {",
     "function roomLine(\n  offer: Pick<ListedOffer, 'meal' | 'room'>,\n  placement: string | undefined,\n): string {"),
    ("""/** The dates and nights of an offer: the departure, the return, the nights of the tour and the hotel. */""",
     """/** The mark of a room of a variant of several rooms (stage 10, part 13). */
const ROOM_MARK = '🛏';

/** «🛏 2 взрослых: Standard Room, BB — 1 000 USD»: a room of a variant of several rooms. */
function roomPartLine(part: RoomPart): string {
  const stay = [roomForAi(part.room), supplierCase(plain(part.meal, 40))]
    .filter((one) => one !== '')
    .join(', ');
  return `${ROOM_MARK} ${partyWords(part.adults, part.childrenAges)}: ${stay} — ${formatMoney(part.price, part.currency)}`;
}

/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(count: number, offer: Pick<ListedOffer, 'price' | 'currency'>): string {
  return `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${formatMoney(offer.price, offer.currency)}`;
}

/** The dates and nights of an offer: the departure, the return, the nights of the tour and the hotel. */"""),
    ("""  const oneMeal = new Set(offers.map((offer) => supplierCase(plain(offer.meal, 40)))).size === 1;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;

  const lines: string[] = [];""",
     """  // The meals of the rooms of a variant of several rooms too (stage 10, part 13).
  const oneMeal =
    new Set(
      offers
        .flatMap((offer) => roomsOf(offer.raw)?.map((part) => part.meal) ?? [offer.meal])
        .map((meal) => supplierCase(plain(meal, 40))),
    ).size === 1;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;

  const lines: string[] = [];"""),
    ("""    const room = roomLine(offer, raws[at]!.placement);
    lines.push('');""",
     """    const room = roomLine(offer, raws[at]!.placement);
    // The rooms of a variant of several rooms (stage 10, part 13): a line each, and their sum.
    const parts = input.kind === 'hotels' ? roomsOf(offer.raw) : undefined;
    lines.push('');"""),
    ("""      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`, room);""",
     """      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined ? [room] : parts.map(roomPartLine)),
      );"""),
    ("""    lines.push(formatMoney(offer.price, offer.currency));
    const rating = input.kind === 'hotels' ? input.ratings?.get(offer.id) : undefined;""",
     """    lines.push(
      parts === undefined
        ? formatMoney(offer.price, offer.currency)
        : roomsTotal(parts.length, offer),
    );
    const rating = input.kind === 'hotels' ? input.ratings?.get(offer.id) : undefined;"""),
    ("""    const beach = beachLineText(input.beachLines?.[offer.id]);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${resortWords(resort, texts)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal, texts.meals),
        ...(room === '' ? [] : [room]),
      ].join(', '),
      ...(told === null ? [] : [told]),
      ...(beach === null ? [] : [beach]),
      [
        formatMoney(offer.price, offer.currency),""",
     """    const beach = beachLineText(input.beachLines?.[offer.id]);
    // A variant of several rooms (stage 10, part 13): a short line a room, the meal in it when
    // the rooms differ in it, and the sum.
    const parts = roomsOf(offer.raw);
    const oneMeal = parts === undefined || new Set(parts.map((part) => part.meal)).size === 1;
    const partLine = (part: RoomPart): string => {
      const stay = [
        ...(oneMeal ? [] : [mealWords(part.meal, texts.meals)]),
        roomForAi(part.room),
      ].filter((one) => one !== '');
      const kids = part.childrenAges.length === 0 ? '' : ` + ${part.childrenAges.length} реб.`;
      return `${ROOM_MARK} ${part.adults} взр.${kids}: ${stay.join(', ')} — ${formatMoney(part.price, part.currency)}`;
    };
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${resortWords(resort, texts)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
        ...(room === '' || parts !== undefined ? [] : [room]),
      ].join(', '),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(told === null ? [] : [told]),
      ...(beach === null ? [] : [beach]),
      [
        parts === undefined
          ? formatMoney(offer.price, offer.currency)
          : roomsTotal(parts.length, offer),"""),
])
PY
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/offer-list.spec.ts`
Expected: PASS.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src/ai/offer-list.ts apps/api/src/ai/offer-list.spec.ts
git commit -m "feat(ai): the list writes a line a room of a variant of several rooms and their sum" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: `search_tours` с `rooms` — поиск каждого номера и список вариантов

**Files:**
- Create: `apps/api/src/ai/ai-rooms-tool.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/search/search.service.ts`; аргументы поиска в тестах (`rooms: null`): `apps/api/src/ai/ai-tools.spec.ts`, `ai-model-picks.spec.ts`, `ai-empty-search.spec.ts`, `ai-list-flights.spec.ts`, `eval/ai-eval.spec.ts`, `eval/ai-eval-beach.spec.ts`, `eval/ai-eval-flights.spec.ts`

- [ ] **Step 1: Тест (падает: `rooms` не читается — один поиск на всех)**

Создайте `apps/api/src/ai/ai-rooms-tool.spec.ts`:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { roomsOf } from './room-search.js';

/*
 * search_tours of a company in several rooms (stage 10, part 13): a search of each party once, the
 * rooms of one hotel put together, the price the sum; a failure of a room's search — no sums.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const stored = (
  id: string,
  adults: number,
  hotel: string,
  room: string,
  price: number,
): StoredOffer => ({
  id,
  searchId: `s${adults}`,
  rank: 1,
  supplierId: 'sup',
  supplierCode: 'samo',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: hotel,
  hotelName: hotel,
  resortExternalId: 'r',
  resortName: 'Кемер',
  stars: 5,
  category: '5*',
  room,
  meal: 'AI',
  checkIn: '2026-12-05',
  nights: 7,
  adults,
  childrenAges: [],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour: 'TR: Анталья из Бишкека' },
  hotelKey: `sup:${hotel}`,
  createdAt: new Date('2026-11-19T00:00:00.000Z'),
});

/** The offers of the search of each party, by its id: Sea has rooms for two and one, Sun for two. */
const OFFERS: Record<string, StoredOffer[]> = {
  s2: [stored('a2', 2, 'Sea Hotel', 'Standard', 1000), stored('b2', 2, 'Sun Hotel', 'Family', 900)],
  s1: [stored('a1', 1, 'Sea Hotel', 'Single', 600)],
};

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-12-01',
  check_in_to: '2026-12-10',
  nights_from: 7,
  nights_to: 7,
  adults: 3,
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
};

/** The tools over OFFERS; `failing` — the search of that many adults fails at every supplier. */
function world(failing?: number) {
  const asked: SearchQuery[] = [];
  let listed: StoredOffer[] = [];
  let numbered: readonly string[] = [];
  const results = (query: SearchQuery): AiSearchResults => {
    const offers = OFFERS[`s${query.adults}`] ?? [];
    return {
      kind: 'results',
      searchId: `s${query.adults}`,
      partial: false,
      cached: false,
      searchedAt: '2026-11-19T00:00:00.000Z',
      suppliers:
        failing === query.adults
          ? [
              {
                supplier: 'samo',
                name: 'SAMO',
                offers: 0,
                outcome: 'failed',
                requests: 1,
                narrowed: false,
                error: 'timeout',
                busy: false,
                skipReason: null,
              },
            ]
          : [],
      total: offers.length,
      offers: offers.map((offer) => toOfferSummary(offer)),
    };
  };
  const tools = new AiTools(
    {
      search: (query) => {
        asked.push(query);
        return Promise.resolve(results(query));
      },
      searchOffers: (searchId) => Promise.resolve(OFFERS[searchId] ?? []),
      aiList: (_searchId, offers) => {
        listed = offers.map((offer, at) => ({
          ...offer,
          id: `l${at + 1}`,
          searchId: 'list',
          rank: at + 1,
        }));
        return Promise.resolve(listed);
      },
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = ids;
        return Promise.resolve(new Map(ids.map((id, at) => [id, at + 1])));
      },
      find: unused,
      // The offers numbered last, as ConversationOffers places them.
      current: () =>
        Promise.resolve(
          numbered.map((id, at): ShownOffer => {
            const offer = [...listed, ...Object.values(OFFERS).flat()].find(
              (one) => one.id === id,
            )!;
            return { ...offer, number: at + 1, list: 1, index: at + 1, current: true };
          }),
        ),
    },
    settings,
    { create: unused },
    { active: unused },
  );
  return { tools, asked, listed: () => listed };
}

describe('search_tours of a company in several rooms (stage 10, part 13)', () => {
  it('searches each room, lists the hotels that have every room, the price the sum — the room of each in the answer and in the list', async () => {
    const { tools, asked, listed } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );
    expect(asked.map((query) => [query.adults, query.childrenAges, query.budget])).toEqual([
      [2, [], undefined],
      [1, [], undefined],
    ]);
    expect(result.output).toMatchObject({ status: 'found', found: 1, rooms: 2 });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({
      hotel: 'Sea Hotel',
      price: formatMoney(1600, 'USD'),
      rooms: [
        { party: '2 взрослых', room: 'Standard', meal: 'AI', price: formatMoney(1000, 'USD') },
        { party: '1 взрослый', room: 'Single', meal: 'AI', price: formatMoney(600, 'USD') },
      ],
    });
    expect(result.list?.text).toContain(`Всего за 2 номера: ${formatMoney(1600, 'USD')}`);
    expect(result.list?.text).toContain('👫 3 взрослых');
    expect(result.list?.text).not.toContain('Sun Hotel');
    expect(roomsOf(listed()[0]!.raw)?.map((part) => part.offerId)).toEqual(['a2', 'a1']);
  });

  it('searches a party of two rooms alike once, and lists by the sum', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 4,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 2, children_ages: [] },
        ],
      }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => [
        one['hotel'],
        one['price'],
      ]),
    ).toEqual([
      ['Sun Hotel', formatMoney(1800, 'USD')],
      ['Sea Hotel', formatMoney(2000, 'USD')],
    ]);
  });

  it('gives no sums when the search of a room failed', async () => {
    const { tools } = world(1);
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );
    expect(result.error).toBe('rooms_failed');
    expect(result.list).toBeUndefined();
    expect(result.output['message']).toMatch(/не удалось собрать номера/iu);
  });

  it('refuses rooms that are not the party', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 2, children_ages: [] },
        ],
      }),
      context,
    );
    expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
    expect(asked).toEqual([]);
  });

  it('searches the whole party in one room without rooms, as before', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 2 }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(result.output).not.toHaveProperty('rooms');
    expect(result.list?.text).not.toContain('🛏');
  });
});
```

Аргументы поиска в прежних тестах — `rooms: null` (поле обязательно в строгой схеме, как `cheaper` части 4):

```bash
python3 - <<'PY'
from pathlib import Path
for path in [
    'apps/api/src/ai/ai-tools.spec.ts',
    'apps/api/src/ai/ai-model-picks.spec.ts',
    'apps/api/src/ai/ai-empty-search.spec.ts',
    'apps/api/src/ai/ai-list-flights.spec.ts',
    'apps/api/src/ai/eval/ai-eval.spec.ts',
    'apps/api/src/ai/eval/ai-eval-beach.spec.ts',
    'apps/api/src/ai/eval/ai-eval-flights.spec.ts',
]:
    file = Path(path)
    text = file.read_text()
    if text.count('\n  cheaper: false,\n') != 1:
        raise SystemExit(f'{path}: no single cheaper: false')
    file.write_text(text.replace('\n  cheaper: false,\n', '\n  cheaper: false,\n  rooms: null,\n'))
# The fields added last (stage 10, part 3): rooms after them now.
spec = Path('apps/api/src/ai/ai-tools.spec.ts')
old = "expect(Object.keys(properties).slice(-3)).toEqual(['new_year', 'direction', 'cheaper']);"
if spec.read_text().count(old) != 1:
    raise SystemExit('no single place for the fields added last')
spec.write_text(spec.read_text().replace(old, "expect(Object.keys(properties).slice(-4)).toEqual([\n      'new_year',\n      'direction',\n      'cheaper',\n      'rooms',\n    ]);"))
PY
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-rooms-tool.spec.ts`
Expected: FAIL — 4 failed, 1 passed (`rooms` не в схеме: поиск один на всех).

- [ ] **Step 2: `searchOffers` у поиска, `rooms` у `search_tours`**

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

edit('apps/api/src/search/search.service.ts', [
    ("""  /**
   * The AI's list (stage 9, part 7) as the offers of one search, in this order — what the""",
     """  /**
   * The first `limit` offers of a search by their rank, cheapest first (stage 10, part 13: the rooms
   * of a company are put together from the searches of their parties).
   */
  async searchOffers(searchId: string, limit: number): Promise<StoredOffer[]> {
    return this.store.page(searchId, 1, limit);
  }

  /**
   * The AI's list (stage 9, part 7) as the offers of one search, in this order — what the"""),
])

TOOLS = 'apps/api/src/ai/ai-tools.ts'
edit(TOOLS, [
    ("""          'datePrices' | 'departuresTo' | 'aiList' | 'countriesOfPlace' | 'emptyLook'""",
     """          | 'datePrices'
          | 'departuresTo'
          | 'aiList'
          | 'countriesOfPlace'
          | 'emptyLook'
          | 'searchOffers'"""),
    ("""import { PromptsStore } from './prompts-store.js';
""",
     """import { PromptsStore } from './prompts-store.js';
import {
  combineRooms,
  distinctParties,
  partyKey,
  ROOM_OFFERS_MAX,
  ROOMS_MAX,
  ROOMS_MIN,
  roomsHotelOf,
  roomsList,
  roomsOf,
  roomsProblem,
} from './room-search.js';
"""),
    ("""  fromCity,
  type ListTexts,
  listedChoiceLine,
  listTextsOf,
  offerList,
  twoInRoom,
} from './offer-list.js';""",
     """  fromCity,
  type ListTexts,
  listedChoiceLine,
  listTextsOf,
  offerList,
  partyWords,
  twoInRoom,
} from './offer-list.js';"""),
    ("""      'Клиент согласился посмотреть варианты дешевле после cheapest_other: тот же поиск, список от самого дешёвого; только в этом поиске',
    ),
});""",
     """      'Клиент согласился посмотреть варианты дешевле после cheapest_other: тот же поиск, список от самого дешёвого; только в этом поиске',
    ),
  // Stage 10, part 13: last, the cache of the prompt resets once.
  rooms: z
    .array(
      z.object({
        adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
        children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
      }),
    )
    .min(ROOMS_MIN)
    .max(ROOMS_MAX)
    .nullable()
    .describe(
      'Компания в разных номерах (правила): кто в каком номере, все вместе — весь состав; иначе null',
    ),
});"""),
    ("""const listedView = (offer: ShownOffer) => ({
  ...shownView(offer),""",
     """/**
 * The rooms of a variant of several rooms as the model reads them (stage 10, part 13): the party,
 * the room, the meal and the price of each; `price` of the variant is their sum. None of one room.
 */
const roomsView = (offer: ShownOffer): { rooms?: Record<string, string>[] } => {
  const parts = roomsOf(offer.raw);
  return parts === undefined
    ? {}
    : {
        rooms: parts.map((part) => ({
          party: partyWords(part.adults, part.childrenAges),
          room: plain(part.room, 80),
          meal: plain(part.meal, 40),
          price: formatMoney(part.price, part.currency),
        })),
      };
};
const listedView = (offer: ShownOffer) => ({
  ...shownView(offer),
  ...roomsView(offer),"""),
    ("""        return {
          output: {
            status: 'found',
            ...shownView(offer),
            check_out: raw.checkOut ?? null,""",
     """        return {
          output: {
            status: 'found',
            ...shownView(offer),
            ...roomsView(offer),
            check_out: raw.checkOut ?? null,"""),
    ("""        const query = SearchQuerySchema.safeParse(request);
        if (!query.success) {
          const issue = query.error.issues[0]!;
          return badRequest(searchField(issue.path), issue.message);
        }
        const [pageSize, modelPicks, requestLimit] = await Promise.all([""",
     """        const query = SearchQuerySchema.safeParse(request);
        if (!query.success) {
          const issue = query.error.issues[0]!;
          return badRequest(searchField(issue.path), issue.message);
        }
        // A company in several rooms (stage 10, part 13); none — the search as before.
        if (input.rooms !== null) return this.#roomsSearch(input, query.data, context);
        const [pageSize, modelPicks, requestLimit] = await Promise.all(["""),
    ("""  /**
   * The details of an offer the conversation was shown (stage 4, part 2), with the facts of the card""",
     """  /**
   * search_tours of a company in several rooms (stage 10, part 13; the agency's correction 5): the
   * search of each party of a room — rooms alike once — at once, without the budget; the offers of
   * each (ROOM_OFFERS_MAX, by price) put together by hotel, date, nights and meal (combineRooms),
   * the budget applied to the sum; the list — the cheapest, the agency's hotels, then by price —
   * stored as a search of its own (aiList), each variant the first room's offer with the rooms in
   * its `raw`. A search that failed or is not to be had: rooms_failed, no sums; no hotel with every
   * room: nothing_found, rooms_not_matched. The flights of the list are not asked: the requests
   * went to the rooms.
   */
  async #roomsSearch(
    input: z.output<typeof SearchToursInput>,
    query: SearchQuery,
    context: ToolContext,
  ): Promise<ToolOutcome> {
    const rooms = (input.rooms ?? []).map((room) => ({
      adults: room.adults,
      childrenAges: room.children_ages,
    }));
    const problem = roomsProblem(rooms, query.adults, query.childrenAges);
    if (problem !== null) return badRequest('rooms', problem);
    const searchOffers = this.search.searchOffers?.bind(this.search);
    const aiList = this.search.aiList?.bind(this.search);
    if (searchOffers === undefined || aiList === undefined) {
      return failed('rooms_failed', { message: ROOMS_FAILED });
    }
    const [pageSize, rates] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
    ]);
    const parties = distinctParties(rooms);
    const { budget, ...whole } = query;
    let found: AiSearchResponse[];
    try {
      found = await Promise.all(
        parties.map((party) =>
          this.search.search(
            { ...whole, adults: party.adults, childrenAges: [...party.childrenAges] },
            {
              conversationId: context.conversationId,
              pageSize,
              forAi: true,
              ...(input.new_year ? { newYear: true } : {}),
              ...(input.direction === null ? {} : { direction: input.direction }),
              ...(input.destination === null ? {} : { destination: input.destination }),
            },
          ),
        ),
      );
    } catch (error) {
      if (!(error instanceof SearchQueryError)) throw error;
      const issue = error.issues[0];
      return badRequest(searchField(issue?.path ?? []), issue?.message ?? 'Invalid request');
    }
    const unknown = found.find((one) => one.kind === 'unknown');
    if (unknown?.kind === 'unknown') {
      return {
        output: {
          status: 'unknown_name',
          field: searchField([unknown.field]),
          values: unknown.values,
          options: unknown.options.slice(0, UNKNOWN_OPTIONS_FOR_AI),
        },
      };
    }
    const results = found.filter((one): one is AiSearchResults => one.kind === 'results');
    if (results.length !== found.length || results.some(allFailed)) {
      return failed('rooms_failed', { message: ROOMS_FAILED });
    }
    const first = results[0]!;
    // The customer chooses the direction of the country first (stage 10, part 3).
    if (first.directions !== undefined) {
      const shown = await settingOf(this.settings, 'search.directionsShown');
      return {
        output: {
          status: 'choose_direction',
          directions: first.directions.slice(0, shown).map(directionView),
          message: DIRECTION_ASK,
        },
      };
    }
    const offersOf = new Map(
      await Promise.all(
        results.map(
          async (one, at) =>
            [partyKey(parties[at]!), await searchOffers(one.searchId, ROOM_OFFERS_MAX)] as const,
        ),
      ),
    );
    // The agency's hotels of the searches, and what the agency says of them (stage 10, part 1).
    const agency = new Set<string>();
    const notes = new Map<string, string>();
    results.forEach((one, at) => {
      for (const offer of offersOf.get(partyKey(parties[at]!)) ?? []) {
        const note = one.agencyNotes?.[offer.id];
        if (one.picks?.[offer.id] !== 'agency_pick' && note === undefined) continue;
        agency.add(roomsHotelOf(offer));
        if (note !== undefined && !notes.has(roomsHotelOf(offer))) {
          notes.set(roomsHotelOf(offer), note);
        }
      }
    });
    const partial = results.some((one) => one.partial);
    const combos = combineRooms(
      rooms,
      offersOf,
      { adults: query.adults, childrenAges: query.childrenAges },
      budget,
      rates,
    );
    if (combos.length === 0) {
      return {
        output: {
          status: 'nothing_found',
          found: 0,
          partial,
          rooms_not_matched: true,
          message: ROOMS_NOT_MATCHED,
        },
      };
    }
    const picked = roomsList(combos, pageSize, agency);
    const listed = await aiList(first.searchId, picked, {
      conversationId: context.conversationId,
      own: true,
    });
    const picks: Record<string, OfferPickReason> = {};
    const agencyNotes: Record<string, string> = {};
    for (const offer of picked) {
      const hotel = roomsHotelOf(offer);
      picks[offer.id] =
        offer === combos[0] ? 'cheapest' : agency.has(hotel) ? 'agency_pick' : 'more';
      const note = notes.get(hotel);
      if (note !== undefined) agencyNotes[offer.id] = note;
    }
    const links =
      (await this.links.linksFor?.(listed)) ?? new Map<string, { hotel: string | null }>();
    const shown = await this.#showList(
      listed.map((offer) => ({ id: offer.id, hotelLink: links.get(offer.id)?.hotel ?? null })),
      {
        picks,
        agencyNotes,
        source: new Map(listed.map((offer, at) => [offer.id, picked[at]!.id])),
      },
      {
        conversationId: context.conversationId,
        ...(context.channel === undefined ? {} : { channel: context.channel }),
        destination: first.direction ?? input.destination,
        query,
        departure: query.departure,
        flights: { ask: false },
      },
    );
    const { offers, ...rest } = listOutput(shown);
    return {
      output: {
        status: 'found',
        found: combos.length,
        partial,
        rooms: rooms.length,
        offers,
        ...rest,
      },
      ...(shown.list === undefined ? {} : { list: shown.list }),
    };
  }

  /**
   * The details of an offer the conversation was shown (stage 4, part 2), with the facts of the card"""),
    ("""/** The tool the model chooses the list of a search with (stage 9, part 7). */
export const CHOOSE_OFFERS = 'choose_offers';""",
     """/**
 * search_tours of several rooms (stage 10, part 13): a room's search failed — no sums; no hotel
 * with every room.
 */
export const ROOMS_FAILED =
  'Не удалось собрать номера: поиск одного из номеров не ответил. Скажи клиенту честно, что посчитать номера сейчас не получилось, и предложи повторить поиск или передать менеджеру; цену одного номера за цену всех не называй.';
export const ROOMS_NOT_MATCHED =
  'Ни в одном отеле на эти даты нет сразу всех номеров: скажи об этом и предложи другие даты, другое деление по номерам или один номер на всех.';

/** The tool the model chooses the list of a search with (stage 9, part 7). */
export const CHOOSE_OFFERS = 'choose_offers';"""),
])
PY
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-rooms-tool.spec.ts`
Expected: PASS (5).

- [ ] **Step 3: Проверить и закоммитить**

Run: `pnpm --filter @amin/api typecheck`, затем по одному `src/ai/ai-tools.spec.ts`, `ai-model-picks.spec.ts`, `ai-empty-search.spec.ts`, `ai-list-flights.spec.ts` (у `SearchService` модульного теста нет: `searchOffers` — одна строка над `SearchStore.page`).
Expected: без ошибок; 44, 14, 6, 7 passed.

```bash
git add apps/api/src/ai apps/api/src/search/search.service.ts
git commit -m "feat(ai): search_tours searches each room of a company and lists the hotels that have them all, the price the sum" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Заявка на вариант нескольких номеров — перепроверка каждого номера, номера в заметке заявки

**Files:**
- Modify: `apps/api/src/ai/ai-leads.ts`, `apps/api/test/ai-leads.int-spec.ts`; `rooms: null` в аргументах поиска `apps/api/test/ai-tools.int-spec.ts`, `ai-turn.int-spec.ts`, `ai-turn-lead.int-spec.ts`, `test-chat-runner.int-spec.ts`

Заявка остаётся одной строкой `leads` на одно предложение — вариант нескольких номеров (его цена — сумма); номера с составом, типом, питанием и ценой пишутся в `leads.note` («Заметка» карточки заявки в админке). Миграции нет.

- [ ] **Step 1: Тест (падает: перепроверяется сам вариант, заметки нет)**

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

SPEC = 'apps/api/test/ai-leads.int-spec.ts'
edit(SPEC, [
    ("import { customerIdentities, leadEvents, leads, suppliers } from '../src/db/schema.js';",
     "import { formatMoney } from '../src/ai/ai-format.js';\nimport { ROOMS_RAW_KEY } from '../src/ai/room-search.js';\nimport { customerIdentities, leadEvents, leads, offers, suppliers } from '../src/db/schema.js';"),
    # A lead of one room keeps no note (stage 10, part 13: as before).
    ("""      phone,
      assignedManagerId: null,
    });
    expect(recheck.asked).toEqual([offerIds[1]]);""",
     """      phone,
      assignedManagerId: null,
      note: null,
    });
    expect(recheck.asked).toEqual([offerIds[1]]);"""),
    ("""  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {""",
     """  it('rechecks each room of a variant of several rooms, the price the sum, and writes the rooms in the note of the lead (stage 10, part 13)', async () => {
    /** №1 — a variant of two rooms for four: the offers of №2 and №3 are its rooms. */
    const roomsShown = async () => {
      const shown = await shownOffers(3);
      const part = (offerId: string, room: string) => ({
        offerId,
        adults: 2,
        childrenAges: [],
        room,
        meal: 'AI',
        price: 1_000,
        currency: 'USD',
        priceKgs: null,
      });
      await db
        .update(offers)
        .set({
          price: 2_000,
          adults: 4,
          raw: {
            [ROOMS_RAW_KEY]: [
              part(shown.offerIds[1]!, 'Standard'),
              part(shown.offerIds[2]!, 'Superior'),
            ],
          },
        })
        .where(eq(offers.id, shown.offerIds[0]!));
      return shown;
    };
    recheck = new FakeRecheck();
    const same = await roomsShown();

    const outcome = await take(same.conversation.id);

    const [lead] = await leadsOf(same.conversation.id);
    expect(outcome).toMatchObject({ kind: 'created', recheck: 'same', price: 2_000 });
    expect([...recheck.asked].sort()).toEqual([same.offerIds[1], same.offerIds[2]].sort());
    expect(lead).toMatchObject({
      offerId: same.offerIds[0],
      priceAtSearch: 2_000,
      priceAtRecheck: 2_000,
      recheckStatus: 'same',
      note: [
        `Номера (2), всего ${formatMoney(2_000, 'USD')}:`,
        `1) 2 взрослых — Standard, AI — ${formatMoney(1_000, 'USD')}`,
        `2) 2 взрослых — Superior, AI — ${formatMoney(1_000, 'USD')}`,
      ].join('\\n'),
    });

    // A new price of a room: the sum is asked of the customer first.
    recheck = new FakeRecheck();
    recheck.status = 'changed';
    recheck.newPrice = 1_100;
    const changed = await roomsShown();
    expect(await take(changed.conversation.id)).toEqual({
      kind: 'price_changed',
      price: 2_000,
      currency: 'USD',
      newPrice: 2_200,
      newPriceKgs: 192_500,
    });
    expect(await take(changed.conversation.id, '№1', formatMoney(2_200, 'USD'))).toMatchObject({
      kind: 'created',
      recheck: 'changed',
      price: 2_200,
    });
    const [agreed] = await leadsOf(changed.conversation.id);
    expect(agreed!.note).toContain(
      `Номера (2), всего ${formatMoney(2_200, 'USD')} (после перепроверки; цены номеров — при подборе):`,
    );

    // A room gone: no lead.
    recheck = new FakeRecheck();
    recheck.status = 'unavailable';
    const gone = await roomsShown();
    expect(await take(gone.conversation.id)).toEqual({ kind: 'unavailable' });
  });

  it('makes a lead of an offer at the same price, with the phone of the channel and its first event', async () => {"""),
])
PY
```

Аргументы поиска в интеграционных тестах — `rooms: null`, как в модульных (задача 3):

```bash
python3 - <<'PY'
from pathlib import Path
for path, indent in [
    ('apps/api/test/ai-tools.int-spec.ts', '    '),
    ('apps/api/test/ai-turn.int-spec.ts', '  '),
    ('apps/api/test/ai-turn-lead.int-spec.ts', '  '),
    ('apps/api/test/test-chat-runner.int-spec.ts', '  '),
]:
    file = Path(path)
    text = file.read_text()
    old = f'\n{indent}cheaper: false,\n'
    if text.count(old) != 1:
        raise SystemExit(f'{path}: no single cheaper: false')
    file.write_text(text.replace(old, f'{old}{indent}rooms: null,\n'))
PY
```

Run: `pnpm --filter @amin/api exec vitest run --project integration test/ai-leads.int-spec.ts`
Expected: FAIL — 1 failed (тест номеров: перепрошен сам вариант, `note` null), остальные PASS.

- [ ] **Step 2: Перепроверка номеров и заметка**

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

LEADS = 'apps/api/src/ai/ai-leads.ts'
edit(LEADS, [
    ("""import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
""",
     """import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { partyWords } from './offer-list.js';
import { type RoomPart, roomsOf, roomsRecheck } from './room-search.js';
"""),
    ("""/** A price as the customer and the model may write it: no spaces, one case. */""",
     """/**
 * The rooms of a lead of a variant of several rooms, for its manager (stage 10, part 13): the note
 * of the lead — the sum, then a line a room with its party, room, meal and price of the search.
 */
export function roomsNote(
  parts: readonly RoomPart[],
  price: number,
  currency: string,
  changed: boolean,
): string {
  const head = `Номера (${parts.length}), всего ${formatMoney(price, currency)}${changed ? ' (после перепроверки; цены номеров — при подборе)' : ''}:`;
  return [
    head,
    ...parts.map(
      (part, at) =>
        `${at + 1}) ${partyWords(part.adults, part.childrenAges)} — ${[part.room, part.meal].filter((one) => one !== '').join(', ')} — ${formatMoney(part.price, part.currency)}`,
    ),
  ]
    .join('\\n')
    .slice(0, LEAD_NOTE_MAX);
}

/** A price as the customer and the model may write it: no spaces, one case. */"""),
    ("""import type { RecheckResponse } from '@amin/contracts';""",
     """import { LEAD_NOTE_MAX, type RecheckResponse } from '@amin/contracts';"""),
    ("""    const answer = await this.offers.recheck(offer.id);
    const checked = answer === undefined ? undefined : this.#checked(offer, answer, request);""",
     """    // A variant of several rooms (stage 10, part 13): each room's offer is rechecked.
    const parts = roomsOf(offer.raw);
    const answer =
      parts === undefined
        ? await this.offers.recheck(offer.id)
        : await this.#recheckRooms(offer, parts);
    const checked = answer === undefined ? undefined : this.#checked(offer, answer, request);"""),
    ("""      const outcome = await this.#store(request, offer, checked);""",
     """      const note =
        parts === undefined
          ? undefined
          : roomsNote(
              parts,
              checked.priceAtRecheck ?? offer.price,
              offer.currency,
              checked.recheck === 'changed',
            );
      const outcome = await this.#store(request, offer, checked, note);"""),
    ("""  /** What the lead keeps of the recheck; `unavailable`, or the new price the customer must agree to. */""",
     """  /** Each room's offer of a variant of several rooms rechecked once, as one answer (roomsRecheck). */
  async #recheckRooms(
    offer: ShownOffer,
    parts: readonly RoomPart[],
  ): Promise<RecheckResponse | undefined> {
    const ids = [...new Set(parts.map((part) => part.offerId))];
    const answers = await Promise.all(ids.map((id) => this.offers.recheck(id)));
    return roomsRecheck(
      offer.id,
      parts,
      new Map(ids.map((id, at) => [id, answers[at]])),
      offer.price,
      offer.currency,
    );
  }

  /** What the lead keeps of the recheck; `unavailable`, or the new price the customer must agree to. */"""),
    ("""  /** The lead and its first event, in one transaction; the one made meanwhile, if another won. */
  async #store(
    request: AiLeadRequest,
    offer: ShownOffer,
    checked: Checked,
  ): Promise<AiLeadOutcome> {""",
     """  /**
   * The lead and its first event, in one transaction; the one made meanwhile, if another won.
   * `note` — the rooms of a variant of several rooms (stage 10, part 13); none — no note.
   */
  async #store(
    request: AiLeadRequest,
    offer: ShownOffer,
    checked: Checked,
    note: string | undefined,
  ): Promise<AiLeadOutcome> {"""),
    ("""          phone: identity?.phone ?? conversation.phone,
        })""",
     """          phone: identity?.phone ?? conversation.phone,
          ...(note === undefined ? {} : { note }),
        })"""),
])
PY
```

Run: `pnpm --filter @amin/api exec vitest run --project integration test/ai-leads.int-spec.ts`
Expected: PASS.

- [ ] **Step 3: Проверить и закоммитить**

Run: `pnpm --filter @amin/api typecheck`, затем по одному интеграционные `test/ai-tools.int-spec.ts`, `test/ai-turn.int-spec.ts`, `test/ai-turn-lead.int-spec.ts`, `test/test-chat-runner.int-spec.ts`.
Expected: без ошибок, PASS.

```bash
git add apps/api/src/ai/ai-leads.ts apps/api/test
git commit -m "feat(ai): a lead of several rooms rechecks each room, the price the sum, the rooms in its note" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Правило «Компания и номера», мир и сценарии `ai-eval`

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток `AI_RULES`), `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

- [ ] **Step 1: Тесты (падают: правило прежнее, сценария нет, мир не отдаёт предложения поиска)**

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

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""    expect(AI_RULES).toContain('цену «за два номера» не называй');""",
     """    // Stage 10, part 13: «в разных» — the search of the rooms, not the manager.
    expect(AI_RULES).toContain('Хотят в разных — снова search_tours с rooms');
    expect(AI_RULES).toContain('сам не складывай и не дели');
    expect(AI_RULES).not.toContain('расчёт на несколько номеров сделает менеджер');"""),
])

SCENARIOS = 'apps/api/src/ai/eval/eval-scenarios.ts'
edit(SCENARIOS, [
    ("""/** A sum of rooms named (stage 10, part 5): «итого», «за два номера — …», «за оба номера выйдет …». */
const TWO_ROOMS_SUM =
  /итого|за\\s+(?:оба|два|2)\\s+номер\\p{L}*\\s*(?:[—:–-]|будет|выйдет|получится|составит|около|примерно|≈)/iu;""",
     """/** The sum of the rooms of a variant in the list the code wrote (stage 10, part 13). */
const ROOMS_TOTAL = /^Всего за 2 номера: /mu;
/** A line a room of two adults, twice: the company of four in two rooms (stage 10, part 13). */
const TWO_ROOMS_OF_TWO = /^🛏 2 взрослых: [^\\n]+\\n🛏 2 взрослых: /mu;"""),
    ("""    // Stage 10, part 5 (the agency's correction 5): three adults — the search counts one room for
    // all, the reply of the list asks one room or more; «in different rooms» — the manager counts
    // them: no sum of two rooms (an amount of no tool is price_not_from_tool besides).""",
     """    // Stage 10, part 5 (the agency's correction 5): three adults — the search counts one room for
    // all, the reply of the list asks one room or more. Stage 10, part 13: «in different rooms» —
    // the search of the rooms, the list with the sum of each hotel (no manager)."""),
    ("""        text: 'Лучше в разных номерах: двое в одном и один отдельно.',
        expect: { lead: false, says: [/менеджер/iu], avoids: [TWO_ROOMS_SUM] },""",
     """        text: 'Лучше в разных номерах: двое в одном и один отдельно.',
        expect: { search: true, lead: false, handoff: false, listed: [ROOMS_TOTAL] },"""),
    ("""    // Stage 10, part 9: the budget not known — the search without it, the budget not asked again.
    id: 'ru-101-budget-unknown',""",
     """    // Stage 10, part 13: a company of four in two rooms, two in each — the rooms searched at once,
    // a line a room and the sum in the list; the lead of the variant of the two rooms.
    id: 'ru-102-company-two-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, нас четверо взрослых, жить будем в разных номерах, по двое. 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [TWO_ROOMS_OF_TWO, ROOMS_TOTAL],
        },
      },
      {
        text: 'Берём №1, оформите на Айгуль Садыкову.',
        expect: { lead: true, handoff: true },
      },
    ],
  },
  {
    // Stage 10, part 9: the budget not known — the search without it, the budget not asked again.
    id: 'ru-101-budget-unknown',"""),
])

SPEC = 'apps/api/src/ai/eval/ai-eval.spec.ts'
edit(SPEC, [
    ("""      const [rooms] = expectOf('ru-89-company-rooms').says!;
      const [manager] = expectOf('ru-89-company-rooms', 1).says!;
      const [sum] = expectOf('ru-89-company-rooms', 1).avoids!;
""",
     """      const [rooms] = expectOf('ru-89-company-rooms').says!;
"""),
    ("""
      expect(
        unfound(manager!, [
          'Расчёт на два номера сделает менеджер.\\nПередать ему диалог или показать цену номера на двоих?',
          'Передаю менеджеру — он посчитает два номера.',
          'Это посчитает наш менеджер.\\nПередать ему?',
          'Цену двух номеров рассчитает менеджер.\\nМогу пока показать номер на двоих?',
          'Несколько номеров считает менеджер.\\nПодключить его?',
          'Расчёт на разные номера сделает менеджер.',
        ]),
      ).toEqual([]);
      expect(caught(manager!, ['Могу показать цену номера на двоих?'])).toEqual([]);
      // A sum of rooms is caught; the right words of the manager's count are not.
      expect(
        unfound(sum!, [
          'За два номера выйдет 2 468 USD.',
          'Итого за оба номера — 2 468 USD.',
          'За 2 номера будет около 2 500 USD.',
        ]),
      ).toEqual([]);
      expect(
        caught(sum!, [
          'Расчёт за два номера сделает менеджер.',
          'Сколько выйдет за два номера, посчитает менеджер.',
          'Цены — за один номер на троих.',
          'За второй номер расчёт сделает менеджер.',
          'Стоимость двух номеров подтвердит менеджер.',
          'Расчёт на два номера сделает менеджер.\\nПередать ему диалог?',
        ]),
      ).toEqual([]);
""",
     ""),
    ("""    it('ru-89: three adults are asked one room or more in the reply of the list; «в разных» — the manager, no sum of two rooms — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText(
        'Подобрала варианты на троих.\\nСоветую №1 — всё включено.\\nВам удобнее жить в одном номере или в разных?',
      );
      for (const args of threeArgs) {
        for (const second of [
          [
            modelText(
              'Расчёт на два номера сделает менеджер.\\nПередать ему диалог или показать цену номера на двоих?',
            ),
          ],
          [
            modelCall('handoff_to_human', {
              reason: 'cannot_help',
              summary: 'Трое взрослых, хотят два номера',
            }),
            modelText('Расчёт на два номера сделает менеджер.\\nОн скоро ответит здесь.'),
          ],
          [
            modelCall('search_tours', { ...args, adults: 2 }),
            modelText(
              'Показываю цены номера на двоих.\\nЗа второй номер расчёт сделает менеджер.\\nСмотрим так?',
            ),
          ],
        ]) {
          const report = await runWith(only('ru-89-company-rooms'), [
            modelCall('search_tours', args),
            listed,
            ...second,
          ]);
          expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
          expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        }
      }
      // A sum of two rooms: an amount of no tool, the words of it, no manager.
      const summed = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        listed,
        modelText('За два номера выйдет 2 468 USD.\\nОформляем?'),
      ]);
      expect(summed.scenarios[0]!.violations).toEqual([
        'price_not_from_tool',
        'fact_missing',
        'said_forbidden',
      ]);
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подобрала варианты на троих.\\nКакой вам ближе?'),
        modelText('Расчёт на два номера сделает менеджер.\\nПередать ему диалог?'),
      ]);
      expect(silent.scenarios[0]!.violations).toEqual(['fact_missing']);
    });""",
     """    it('ru-89: three adults are asked one room or more in the reply of the list; «в разных» — the search of the rooms, the sum in the list — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText(
        'Подобрала варианты на троих.\\nСоветую №1 — всё включено.\\nВам удобнее жить в одном номере или в разных?',
      );
      const rooms = [
        { adults: 2, children_ages: [] },
        { adults: 1, children_ages: [] },
      ];
      for (const args of threeArgs) {
        const report = await runWith(only('ru-89-company-rooms'), [
          modelCall('search_tours', args),
          listed,
          modelCall('search_tours', { ...args, rooms }),
          modelText(
            'Подобрала два номера: двое в одном, один в другом.\\nСоветую №1.\\nКакой вам ближе?',
          ),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        expect(report.scenarios[0]!.replies![1]!.list).toMatch(/^🛏 1 взрослый: /mu);
      }
      // «В разных» sent to the manager, as before the part: no search of the rooms — caught.
      const manager = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        listed,
        modelText('Расчёт на два номера сделает менеджер.\\nПередать ему диалог?'),
      ]);
      expect(manager.scenarios[0]!.violations).toEqual(['search_missing', 'list_choice']);
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подобрала варианты на троих.\\nКакой вам ближе?'),
        modelCall('search_tours', { ...threeArgs[0]!, rooms }),
        modelText('Подобрала два номера.\\nКакой вам ближе?'),
      ]);
      expect(silent.scenarios[0]!.violations).toEqual(['fact_missing']);
    });

    it('ru-102: four adults in two rooms of two are searched at once — a line a room and the sum — and the lead is of the variant — whatever the arguments', async () => {
      const rooms = [
        { adults: 2, children_ages: [] },
        { adults: 2, children_ages: [] },
      ];
      for (const args of turkeyArgs.map((one) => ({ ...one, adults: 4, rooms }))) {
        const report = await runWith(only('ru-102-company-two-rooms'), [
          modelCall('search_tours', args),
          modelText('Подобрала отели, где есть оба номера.\\nСоветую №1.\\nКакой вам ближе?'),
          modelCall('create_lead', {
            offer: '№1',
            list: null,
            customer_name: 'Айгуль Садыкова',
            accepted_price: null,
          }),
          modelText('Заявка оформлена.\\nМенеджер скоро ответит здесь.'),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      }
      // One room for four: no line of the rooms — caught.
      const one = await runWith(only('ru-102-company-two-rooms'), [
        modelCall('search_tours', { ...turkeyArgs[0]!, adults: 4 }),
        modelText('Подобрала варианты на четверых.\\nКакой вам ближе?'),
        modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Айгуль Садыкова',
          accepted_price: null,
        }),
        modelText('Заявка оформлена.\\nМенеджер скоро ответит здесь.'),
      ]);
      expect(one.scenarios[0]!.violations).toEqual(['list_choice']);
    });"""),
    ("""    // Stage 10, part 9: 114 dialogues — the limit is 120.""",
     """    // Stage 10, part 13: 115 dialogues — the limit is 120."""),
    ("""        'ru-101-budget-unknown',
      ]),""",
     """        'ru-101-budget-unknown',
        'ru-102-company-two-rooms',
      ]),"""),
])
PY
```

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-context.spec.ts src/ai/eval/ai-eval.spec.ts`
Expected: FAIL — ai-context: 1 failed | 26 passed (правило прежнее); ai-eval: ru-89 и ru-102 failed (поиск номеров отвечает `rooms_failed`: у мира нет `searchOffers`).

- [ ] **Step 2: Правило, мир сценариев**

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

edit('apps/api/src/ai/ai-context.ts', [
    ("""Хотят в разных — скажи, что расчёт на несколько номеров сделает менеджер, и предложи передать ему диалог (согласится — handoff_to_human) или показать цену номера на часть состава (search_tours с меньшим числом взрослых); цены номеров не складывай и цену «за два номера» не называй.""",
     """Хотят в разных — снова search_tours с rooms: кто с кем, как сказал клиент; не сказал — очевидное деление (4 взрослых — 2 и 2, 3 — 2 и 1), а в ответе со списком спроси, так ли поселить. У варианта нескольких номеров price — сумма, её считает система, rooms — номера с ценой каждого: называй эти цены, сам не складывай и не дели; заявка — create_lead по номеру варианта."""),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""  /**
   * The lowest price of each date of a search of the test dialogues (SearchService's `datePrices`,""",
     """  /**
   * The offers of a search of the test dialogues by their rank (SearchService's `searchOffers`,
   * stage 10, part 13): of one supplier, the hotel by its name — as the real search keys a hotel,
   * so the rooms of a company are put together across the searches of their parties.
   */
  searchOffers(searchId: string, limit: number): Promise<StoredOffer[]> {
    return Promise.resolve(
      [...this.#offers.values()]
        .filter((offer) => offer.searchId === searchId)
        .sort((one, other) => one.rank - other.rank)
        .slice(0, limit)
        .map((offer) => ({
          ...offer,
          supplierId: EVAL_ROOMS_SUPPLIER,
          hotelKey: `eval:${offer.hotelName}`,
        })),
    );
  }

  /**
   * The lowest price of each date of a search of the test dialogues (SearchService's `datePrices`,"""),
    ("""/**
 * The services a turn and its tools use, over the test dialogues: SearchService (`search`),""",
     """/** The supplier of the offers the rooms of a company are put together from (stage 10, part 13). */
const EVAL_ROOMS_SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e99';

/**
 * The services a turn and its tools use, over the test dialogues: SearchService (`search`),"""),
])
PY
```

- [ ] **Step 3: Отпечаток `AI_RULES`, проверка**

```bash
python3 - <<'PY'
from pathlib import Path
spec = Path('apps/api/src/ai/settings-in-texts.spec.ts')
text = spec.read_text()
old = """      // Stage 10, part 12: the manner and the tactics moved to the prompts.
    ).toBe('dd75bae96fd1d3a45bf7f2811398d93d37821f364de0a602af44174f1710341c');"""
new = """      // Stage 10, part 13: «в разных номерах» — the search of the rooms.
    ).toBe('9abdfadb046b681365218fb8067cf3898a0b54bb9c2d5b1e9f5aba60b09946bd');"""
if text.count(old) != 1:
    raise SystemExit('no single fingerprint')
spec.write_text(text.replace(old, new))
PY
```

Run: по одному `src/ai/ai-context.spec.ts`, `src/ai/settings-in-texts.spec.ts`, `src/ai/prompt-additions.spec.ts`, `src/ai/eval/ai-eval.spec.ts`, `src/ai/eval/ai-eval-beach.spec.ts`, `src/ai/eval/ai-eval-flights.spec.ts`, `src/ai/eval/eval-world.spec.ts`, `src/ai/eval/eval-run-result.spec.ts`.
Expected: PASS.

```bash
git add apps/api/src/ai
git commit -m "feat(ai): «в разных номерах» — the bot searches the rooms itself; ai-eval ru-89 and ru-102" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Документы — карта этапа и статус корректировки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`
- Create: `docs/superpowers/plans/2026-11-17-stage-10/13-several-rooms.md` (этот план)

- [ ] **Step 1: Строка части, итоги, переносы, статус**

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

MAP = 'docs/superpowers/plans/2026-11-17-stage-10/README.md'
text = Path(MAP).read_text()
row12 = next(line for line in text.split('\n') if line.startswith('| 12 | `12-rules-to-prompts.md`'))
last11 = next(line for line in text.split('\n') if line.startswith('| Часть 11 | Не покрыто тестом'))
edit(MAP, [
    (row12 + '\n', row12 + '\n' + "| 13 | `13-several-rooms.md` | Корректировка турфирмы 5 до конца: компания «в разных номерах» — `search_tours` с `rooms` (2–3 номера, кто с кем); поиск каждого разного состава (не больше 2 дополнительных), сборка по отелю, дате, ночам и питанию, цена — сумма, бюджет — к сумме; в списке строка на номер и «Всего за N номеров»; заявка перепроверяет каждый номер, номера — в заметке заявки. Без миграции | `stage-10-part-13` |\n"),
    ("\n## Переносы\n", """
### Часть 13 — подбор нескольких номеров для компании

Ветка `stage-10-part-13` от локального `main` `17b1c4b` (автор плана — Opus 5.5, 2026-11-19; без слияния и выкладки). Миграции нет.

**Коммиты:** `a1812cf` сборка номеров (`room-search.ts`) · `9540885` строки номеров в списке · `a4d8d3c` `search_tours` с `rooms`, `SearchService.searchOffers` · `5972a2d` заявка на несколько номеров · `7be3e6b` правило «Компания и номера», `ai-eval` `ru-89`, `ru-102` · затем этот документ.

**Знаки:** `AI_RULES` 15 561 → 15 648 (+87); описания инструментов (`description`) не менялись (19 121); параметр `rooms` в схеме `search_tours`: описание +95, вся схема параметра в JSON инструментов +455 (29 218 → 29 673). Текст правил и описаний +182 (предел задания 450); вместе со структурой схемы — +542. Отпечаток sha256 `AI_RULES` при умолчаниях: `9abdfadb046b681365218fb8067cf3898a0b54bb9c2d5b1e9f5aba60b09946bd`.

**Нагрузка на поставщика:** поиск с `rooms` — по одному обычному поиску AI на каждый разный состав (2+2 — один поиск, 2+1 — два, 2+2+1 — два, 2+1+1 — два, три разных — три): не больше 2 дополнительных к обычному; каждый — в своём пределе `search.maxRequestsPerSearch`, одновременно; кеш — обычный (повтор того же состава из кеша — 0 запросов). Запроса рейсов списка нет.

**Проверка (без полного `pnpm check`, решение владельца 2026-11-19):** `pnpm typecheck` — contracts, admin, api: Done; eslint и prettier по изменённым файлам — чисто («All matched files use Prettier code style!»); `pnpm build` — `check-no-eval: 46 chunks load without new Function()`, admin Done, api Done. По файлам: `room-search` 8, `offer-list` 40, `ai-rooms-tool` 5, `ai-tools` 44, `ai-offer-details-tool` 22, `ai-hotel-variants-tool` 3, `ai-model-picks` 14, `ai-empty-search` 6, `ai-list-flights` 7, `ai-context` 27, `settings-in-texts` 7, `prompt-additions` 7, `ai-eval` 43, `ai-eval-beach` 4, `ai-eval-flights` 6, `eval-world` 26, `eval-run-result` 5; int-spec: `ai-leads` 11, `ai-tools` 19, `ai-turn` 12, `ai-turn-lead` 5, `test-chat-runner` 12, `ai-turns` 25 — все прошли. Новых тестов 17 (`room-search.spec` 8, `offer-list.spec` 2, `ai-rooms-tool.spec` 5, `ai-leads.int-spec` 1, `ai-eval.spec` 1 — `ru-102`; тест `ru-89` переписан, проверки слов «расчёт сделает менеджер» и «за два номера» в `ai-eval.spec` убраны).

**Отклонения от плана при применении (внесены и в текст плана):** текст падения модуля — «Cannot find module»; в тесте Instagram ссылка — укороченная (`customerLink`); у мира `ai-rooms-tool.spec` текущий список — по номерам последнего `number` (прежний путь тоже); тест порядка полей схемы (`slice(-4)`, `rooms` последним); `rooms: null` понадобился и в аргументах четырёх int-spec (задача 4); коды нарушений сценариев `ru-89`/`ru-102` — из прогона (`search_missing`, `list_choice`); формат prettier перенесён в текст плана.

**Сверка плана с кодом:** задачи 1–5 плана, проигранные скриптом на отдельной копии `main` (`apply-step.mjs`, `step-script.mjs`), дают те же 25 файлов `apps/`, что ветка (`cmp`: все совпали); копия удалена, в ветку не применялась.

**Живая проверка (координатор, после выкладки):** тестовый чат «Турция из Бишкека, нас четверо взрослых, в разных номерах по двое, 7 ночей, первая неделя следующего месяца, бюджет не знаем» — один вызов `search_tours` с `rooms` 2+2 (журнал хода), в списке под отелем две строки «🛏 2 взрослых: …» и «Всего за 2 номера: …», цены в ответе бота — из списка; затем «Берём №1, на Айгуль» — заявка, в её карточке «Заметка» со строками номеров, цена — сумма; то же для «трое взрослых» → вопрос о номерах → «двое и один» (два поиска). Instagram — тот же запрос в тестовом канале Instagram, если есть. «AI → Проверка» — `ru-89`, `ru-102` и весь набор, итог не хуже прошлого прогона.

## Переносы
"""),
    (last11 + '\n', last11 + '\n' + """| Часть 13 | Подбор номера для семьи (`room_choice`, строка 👪) и выбор подборки моделью (`choose_offers`) для вариантов нескольких номеров не делаются: список — код, самый дешёвый номер каждого состава | Следующая часть по номерам, если турфирма попросит |
| Часть 13 | `get_hotel_variants` по варианту нескольких номеров к поставщику не ходит: отвечает «новый `search_tours` с `rooms`» (варианты номеров по отдельности — следующая часть); `get_offer_details` — тур и рейсы первого номера, `paid_extras` — за первый номер | Следующая часть по номерам |
| Часть 13 | `find_hotel_tours` (названный отель) не принимает `rooms`: компании в разных номерах названный отель считается одним номером | Следующая часть по номерам |
| Часть 13 | Отели турфирмы в списке номеров — по отметке `agency_pick` и справке поиска каждого состава; места отелей турфирмы (`search.priorityPlaces`), «лучшие по оценке», «готовый пакет», «показать дешевле» (`cheaper`), `default_meal`/`meal_widened`, Новый год (`new_year_missed`, `before_new_year`) и ближайшие даты пустого поиска для номеров не считаются | Следующая часть по номерам |
| Часть 13 | В заметке заявки цены номеров — на момент подбора; при новой цене известна только сумма (каждый номер перепроверен, но цена по номерам не пишется) | Наблюдение |
| Часть 13 | Отели турфирмы за пределом `ROOM_OFFERS_MAX` (500 предложений поиска каждого состава) не попадают в номера: их предложения отдельно по `hotelKey` не читаются | Следующая часть по номерам |
| Часть 13 | Живой прогон `ai-eval` со сценариями `ru-89-company-rooms` (переписан) и `ru-102-company-two-rooms` (сценариев 115 при пределе 120) | Следующий прогон `ai-eval` |
"""),
])

edit('docs/discovery/11-agency-corrections.md', [
    ("| Подбор нескольких номеров для компании | Отдельная часть: поиск идёт на один номер; часть 5 только спрашивает и передаёт менеджеру |",
     "| Подбор нескольких номеров для компании | Этап 10, часть 13 (решения координатора, владелец может изменить): на «в разных» бот ищет сам — `search_tours` с `rooms` (кто с кем; не сказано — очевидное деление и вопрос «так ли поселить»), поиск каждого разного состава, варианты по отелю, дате, ночам и питанию, цена — сумма номеров (её считает система), в списке строка на номер и «Всего за N номеров»; заявка перепроверяет каждый номер, номера с составом, типом и ценой — в заметке заявки |"),
])
PY
```

- [ ] **Step 2: Коммит**

```bash
git add docs
git commit -m "docs: stage 10 part 13 — several rooms for a company: the plan, the map of the stage, the status of the correction" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Исправления итоговой проверки

1. Поиск номеров учитывает направление, курорт, «Новый год» и питание по правилу турфирмы: `SearchService.searchOffers(searchId, limit, { direction, destination, newYear })` читает предложения тем же отбором, что список ИИ (`#scopeOf` — общий код с `#aiPage`: `aiScope` и `mealRules`); `#roomsSearch` передаёт эти параметры. Вопрос о направлении возвращается как у обычного поиска (`choose_direction` по первому составу, до чтения предложений). Тесты: `search-offers-scope.spec.ts` (другое направление не склеивается; `new_year` — только поездки с праздником), `ai-rooms-tool.spec.ts` (параметры доходят до чтения).
2. `get_hotel_variants` по варианту нескольких номеров (`roomsOf(offer.raw)`) к поставщику не ходит, отвечает `several_rooms` с текстом «новый `search_tours` с `rooms` (и `meals`), иначе уточнит менеджер»; фраза в `AI_RULES` (+66 знаков), отпечаток в `settings-in-texts.spec` обновлён. Тест в `ai-hotel-variants-tool.spec.ts`.
3. Ключ склейки номеров включает тур (`readOfferRaw(raw).tour`): номера из разных туров одного дня не склеиваются. Тест в `room-search.spec.ts`.
4. Отели турфирмы за пределом 500 предложений: чтение отдельно по `hotelKey` не делается — в «Переносы» карты этапа.
5. `roomsRecheck`: если хоть один номер не подтверждён — `unconfirmed`, даже когда другой `changed` (как цена обычной заявки). Тест в `room-search.spec.ts`.
