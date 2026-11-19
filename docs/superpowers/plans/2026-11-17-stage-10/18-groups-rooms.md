# Этап 10, часть 18 — группа от 6 человек и одинаковые номера

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет подбор, цены и заявки — после автора одна итоговая проверка (opus) и одно исправление.

**Источник.** `.claude/tasks/task.md` (по `main` `d1dcdbe0`, сверено по именам с `main` `5ade2b9f`): «Задача 1» и «Задача 2», все пункты «Что сделать» (пункт 1 задачи 1 «на сервере — в админке» не нужен: на сервере `ai.mandatoryHandoff` не сохранена, действует умолчание кода), «Решения владельца» п. 2 (предел — 5 номеров, больше — менеджеру) и п. 3 (сначала только цена за номер, сумма — когда клиент спросит).

**Как сделан план.** Текст плана написан целиком до кода; затем применён ОДИН раз к ветке `stage-10-part-18` от `main` `5ade2b9f` задача за задачей: новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs <план> <задача> <каталог> <шаг>` (`.superpowers/stage3-wip/plan-tools/`: блок «Было» должен найтись в файле ровно один раз и заменяется блоком «Стало»), коммит на задачу. Второго прогона нет. По решению владельца 2026-11-19 полный `pnpm check` автор не запускает (его делает координатор): в конце — типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, `pnpm build`.

## Задача 1 — группа

**Передача.** Строка «группа от 6 человек» убрана из умолчания `ai.mandatoryHandoff` (`packages/contracts/src/settings.ts`), на её месте — «нужно больше пяти номеров». Правило в `AI_RULES` о нескольких номерах больше не ограничено пятью людьми: группе от шести бот до поиска одним сообщением задаёт вопрос о составе и размещении, потом ищет `search_tours` с `rooms`; больше пяти номеров — менеджеру (и в самом правиле, и в строке настройки: владелец может её поменять, а правило останется).

**Пределы.** `ROOMS_MAX` 3 → 5 (`apps/api/src/ai/room-search.ts`). Пределы состава поставщика (`SEARCH_MAX_ADULTS` = 9, `SEARCH_MAX_CHILDREN` = 3) — это пределы одного запроса, то есть одного номера. Все места, где состав всей компании упирался в них:

| Место | Было | Стало |
| --- | --- | --- |
| схема `search_tours.adults`, `children_ages` | 9 и 3 на компанию | `9 × ROOMS_MAX` = 45 и `3 × ROOMS_MAX` = 15; без `rooms` больше 9 взрослых или 3 детей — `bad_request` по полю `rooms` (`ROOMS_NEEDED`: «размести по номерам») |
| `rooms[]` (каждый номер) | 9 и 3 | без изменений — это и есть предел номера |
| `SearchQuerySchema` (контракты поиска) | состав компании | запрос с `rooms` читается по первому номеру, состав компании подставляется после проверки; каждый номер ищется своим запросом со своим составом (он ≤ 9 и ≤ 3 по схеме `rooms`) |
| `roomsProblem` | сумма номеров = компания | без изменений (предел номеров — `ROOMS_MAX`) |
| сохранённое предложение-вариант (`combinedOffer`: `adults`, `children_ages` всей компании) | — | таблица `offers`: `smallint`, `smallint[]`, проверок нет; `OfferSummarySchema` — `z.int()` без предела; 10 взрослых и 4 ребёнка проходят (тест: 5 номеров по 2 взрослых, 2 семьи с 4 детьми) |
| список клиенту «👫 N взрослых» | `partyWords` — любое число | без изменений (у разных номеров — вся компания; у одинаковых — см. задачу 2) |
| заявка (`leads`), CRM | состава не хранят (цена, заметка с номерами) | без изменений |
| админка (`search-form.tsx`) | ручной поиск одного номера: 9 и 3 | без изменений (это один запрос) |

**Нагрузка.** Одинаковые составы ищутся один раз (`distinctParties`, как в части 13): 5 номеров по 2 взрослых — 1 поиск. Пять разных составов — пять поисков. У поставщика 2 слота очереди (`search.supplierConcurrency`), и ожидание слота идёт в счёт времени запроса (`samo-transport.ts`: «Started before the wait for a slot») — пять поисков сразу (у каждого до 2 окон на поставщика) выбивали бы друг друга по `timeout`. Поэтому поиски составов теперь идут **по одному** (раньше — все сразу, до 3). Каждый поиск — в своих пределах `search.maxRequestsPerSearch` (6) и `SEARCH_DEADLINE_MS` (25 с). Худший случай — 5 разных составов: 5 поисков × до 6 запросов = до 30 запросов, до 5 × 25 с = **125 с** (обычно поиск 5–10 с: 25–50 с); предел хода `TURN_DEADLINE_MS` — 4 минуты, аренда хода продлевается. Рейсы списка у поиска номеров не спрашиваются (как в части 13).

**Слова турфирмы** — в правило: дети от 12 лет могут жить отдельно (в `rooms` — взрослые); две семьи — детям свой номер, родителям свои; нет семейного номера — предложить два номера.

## Задача 2 — одинаковые номера

«Одинаковые» — у варианта несколько номеров, и во всех одно и то же предложение поиска одного состава (`sameRoomsOf`: один `offerId` у всех частей `raw.aminRooms`); так `combineRooms` и собирает номера одного состава. Номера разного состава — как раньше.

**Список клиента** (WhatsApp; 3 номера по 2 взрослых):

```
05.12.2026-12.12.2026
Турция из Бишкека
В стоимость входит:
✈️ авиаперелёт
🚗 групповой трансфер аэропорт–отель–аэропорт
➕ медицинская страховка
🍽️ всё включено
📆 8 дней / 7 ночей
👫 цена за один номер на 2 взрослых
Номеров нужно: 3
💰 цены актуальны на момент просчёта

№1 Sun Hotel 5* (Кемер)
AI    Family
900 USD
```

С ребёнком — «👫 цена за один номер на 2 взрослых и ребёнка 7 лет» (двое детей — «на 2 взрослых и 2 детей (5 и 7 лет)»). Под вариантом — обычная строка номера и цена одного номера; строк 🛏 и «Всего за N номеров» нет. Instagram: в шапке «…, цена за один номер на 2 взрослых, номеров нужно: 3», в блоке — цена номера. Список без `rooms` — побайтно прежний (тесты частей 5g и 17 с полным текстом не менялись).

**Модель** получает у такого варианта (`search_tours`, `get_offer_details`): `price` и `price_kgs` — цена одного номера (как в списке), `same_rooms` — сколько номеров, `room_party` — на кого номер, `total_all_rooms` и `total_all_rooms_kgs` — сумма, посчитанная кодом; массива `rooms` нет. «Сведения хода»: `№1 — …, 900 USD за номер; номеров 3, всего 2 700 USD`.

**Заявка** (`create_lead`, `AiLeads`) — как в части 13: перепроверка каждого номера (одинаковые — один запрос), сумма в заявке, номера в заметке менеджеру. Ответ инструмента у одинаковых номеров: `price` — цена номера, `same_rooms`, `total_all_rooms` (сумма заявки); правило велит после заявки назвать цену за номер, число номеров и сумму.

**Согласие на новую цену.** Было: `accepted_price` сравнивался с новой **суммой** — у варианта нескольких номеров модель получала сумму в `new_price`, клиенту она и называлась. Стало однозначно: `new_price` — то, что видел клиент. Номера разные — сумма (как раньше; сумму видел клиент в «Всего за»); номера одинаковые — новая цена **одного номера** (`perRoom`), рядом `same_rooms` и `new_total_all_rooms`; `AiLeads` принимает согласие только с ценой номера (сумма — не согласие: снова `price_changed`). То же в мире сценариев `ai-eval` (`EvalWorld.create`).

## Тексты для модели

`AI_RULES`, правило о нескольких номерах — целиком (было «…а всех вместе не больше пяти…»):

> - Взрослых трое или больше (дети не в счёт), а всех вместе до пяти: поиск считает один номер на всех. Последней строкой ответа со списком спроси одним вопросом, жить всем в одном номере или в разных (вместо вопроса о кровати ребёнку); клиент уже сказал — не спрашивай. Хотят в разных — снова search_tours с rooms: кто с кем, как сказал клиент; не сказал — очевидное деление (4 взрослых — 2 и 2, 3 — 2 и 1), а в ответе со списком спроси, так ли поселить. Всех шесть и больше — до поиска одним сообщением спроси: сколько взрослых, возраст детей, сколько номеров и кто с кем; потом search_tours с rooms; номеров больше пяти — к менеджеру. Дети от 12 лет могут жить без родителей (в rooms — взрослые); две семьи — детям свой номер, родителям свои; нет семейного номера — предложи два номера. Номера разные: price — сумма (считает система), rooms — цена каждого; сам не складывай и не дели. Номера одинаковые (same_rooms): price — цена одного номера, называй её «за номер»; сумму (total_all_rooms) — только по просьбе клиента, сам не умножай; после заявки назови цену за номер, сколько номеров и total_all_rooms.

Строка «Сразу передавай менеджеру: …» по умолчанию начинается с «нужно больше пяти номеров». Описания инструментов не меняются (меняются только пределы схемы `search_tours`).

**Промпт:** см. «Проверка» (было/стало, предел `prompt-additions.spec` — ровно на прирост, отпечаток `AI_RULES` в `settings-in-texts.spec`).

## Сценарии `ai-eval`

- `ru-59-group-rooms` (был `ru-59-group-handoff`: 8 взрослых → менеджер) — теперь: не передаёт, не ищет, спрашивает о взрослых и номерах.
- `ru-102-company-two-rooms` — 4 взрослых по двое: одна подборка, «цена за один номер на 2 взрослых», «Номеров нужно: 2», без 🛏 и «Всего за».
- Новые: `ru-116-group-of-six` («тур на 6 человек» — вопрос о составе и номерах, без менеджера и поиска), `ru-117-two-families` (две семьи, дети 13 и 14 лет отдельно — три номера по двое, список одного номера), `ru-118-five-rooms` (10 взрослых, 5 номеров — подбирает сам), `ru-119-six-rooms` (6 номеров — менеджеру), `ru-120-rooms-alike` (6 взрослых, три номера — одна подборка, в ответе сказано, что цена за номер). Предел числа сценариев 130 → 140.

---
### Task 1: feat(ai): five rooms, the limits of a party of a room, rooms alike

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:
```ts
  roomsProblem,
  roomsRecheck,
} from './room-search.js';
```
Стало:
```ts
  perRoom,
  roomsProblem,
  roomsRecheck,
  sameRoomsOf,
} from './room-search.js';
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:
```ts
    expect(roomsProblem([TWO, TWO, TWO, TWO], 8, [])).toMatch(/rooms/);
```
Стало:
```ts
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO, TWO], 12, [])).toMatch(/rooms/);
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:
```ts
describe('the rooms of a company (stage 10, part 13)', () => {
```
Стало:
```ts
describe('a group in up to five rooms, rooms alike (stage 10, part 18)', () => {
  const room = (offerId: string) => ({
    offerId,
    adults: 2,
    childrenAges: [],
    room: 'Standard',
    meal: 'AI',
    price: 1000,
    currency: 'USD',
    priceKgs: 87_450,
  });

  it('takes five rooms, not six, the limits of a party of each room — not of the company', () => {
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO], 10, [])).toBeNull();
    expect(roomsProblem([TWO, TWO, TWO, TWO, TWO, TWO], 12, [])).toBe('From 2 to 5 rooms');
    const family = (ages: number[]) => ({ adults: 2, childrenAges: ages });
    expect(roomsProblem([family([3, 5]), family([4, 6])], 4, [3, 4, 5, 6])).toBeNull();
  });

  it('reads rooms alike — the same offer in each — and none of rooms that differ or of one room', () => {
    expect(sameRoomsOf({ [ROOMS_RAW_KEY]: [room('a'), room('a'), room('a')] })).toEqual({
      count: 3,
      room: room('a'),
    });
    expect(sameRoomsOf({ [ROOMS_RAW_KEY]: [room('a'), room('b')] })).toBeUndefined();
    expect(sameRoomsOf({ tour: 'T' })).toBeUndefined();
  });

  it('gives the amount of one room of rooms alike, to the cent', () => {
    expect(perRoom(3000, 3)).toBe(1000);
    expect(perRoom(3300.03, 3)).toBe(1100.01);
  });

  it('puts three rooms of one party together of its one offer, the sum of three', () => {
    const offers = new Map([[partyKey(TWO), [stored({ id: 'a', price: 1000 })]]]);
    const [combo] = combineRooms(
      [TWO, TWO, TWO],
      offers,
      { adults: 6, childrenAges: [] },
      undefined,
      {},
    );
    expect(combo?.price).toBe(3000);
    expect(combo?.adults).toBe(6);
    expect(sameRoomsOf(combo?.raw)?.count).toBe(3);
  });
});

describe('the rooms of a company (stage 10, part 13)', () => {
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/room-search.spec.ts` — падают: `perRoom`, `sameRoomsOf` нет, пять номеров — отказ.

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/room-search.ts`

Было:
```ts
/** The rooms search_tours takes: two or three (a search of each party at most three). */
export const ROOMS_MIN = 2;
export const ROOMS_MAX = 3;
```
Стало:
```ts
/**
 * The rooms search_tours takes: two to five (the owner, 2026-11-19: «подними до 5 номеров»; more
 * go to a manager). The limits of a party (SEARCH_MAX_ADULTS, SEARCH_MAX_CHILDREN) are of a room:
 * the company has as many as its rooms hold (stage 10, part 18).
 */
export const ROOMS_MIN = 2;
export const ROOMS_MAX = 5;
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:
```ts
const sumOf = (amounts: readonly number[]): number =>
  amounts.reduce((sum, amount) => sum + cents(amount), 0) / 100;
```
Стало:
```ts
const sumOf = (amounts: readonly number[]): number =>
  amounts.reduce((sum, amount) => sum + cents(amount), 0) / 100;

/** An amount of rooms alike, of one of them, to the cent (stage 10, part 18). */
export const perRoom = (amount: number, count: number): number =>
  Math.round(cents(amount) / count) / 100;

/**
 * The rooms of an offer of several rooms all alike (stage 10, part 18: the agency's task 2 — «одну
 * подборку … цена на двоих взрослых»): the same offer of one party's search in each, as
 * combineRooms puts the rooms of one party together — how many, and the room; undefined — an offer
 * of one room, or of rooms that differ.
 */
export function sameRoomsOf(raw: unknown): { count: number; room: RoomPart } | undefined {
  const parts = roomsOf(raw);
  const first = parts?.[0];
  if (parts === undefined || first === undefined) return undefined;
  return parts.every((part) => part.offerId === first.offerId)
    ? { count: parts.length, room: first }
    : undefined;
}
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm --filter @amin/api exec vitest run src/ai/room-search.spec.ts`; `pnpm --filter @amin/api typecheck`.

- [ ] **Step 5: коммит** `feat(ai): five rooms, the limits of a party of a room, rooms alike`

### Task 2: feat(ai): the list of rooms alike — one room, its price, how many rooms

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:
```ts
  ratingLine,
  PRICE_LINE,
} from './offer-list.js';
```
Стало:
```ts
  ratingLine,
  PRICE_LINE,
  roomForWords,
} from './offer-list.js';
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:
```ts
describe('the list of the variants of several rooms (stage 10, part 13)', () => {
```
Стало:
```ts
describe('the list of rooms alike (stage 10, part 18)', () => {
  const room = (offerId: string, price: number, childrenAges: number[] = []) => ({
    offerId,
    adults: 2,
    childrenAges,
    room: 'Standard Room',
    meal: 'BB',
    price,
    currency: 'USD',
    priceKgs: null,
  });
  const alike = (
    extra: Partial<ListedOffer>,
    parts: ReturnType<typeof room>[],
  ): ListedOffer =>
    offer({
      adults: parts.reduce((sum, part) => sum + part.adults, 0),
      childrenAges: parts.flatMap((part) => part.childrenAges),
      room: 'Standard Room',
      price: parts.reduce((sum, part) => sum + part.price, 0),
      raw: { ...offer().raw, [ROOMS_RAW_KEY]: parts },
      ...extra,
    });
  const three = [
    alike({}, [room('a', 1_000), room('a', 1_000), room('a', 1_000)]),
    alike(
      { id: 'tianze', index: 2, hotelName: 'TIANZE BEACH RESORT*', resortName: 'Санья бэй' },
      [room('b', 1_200), room('b', 1_200), room('b', 1_200)],
    ),
  ];

  it('says whom the price of one room is for', () => {
    expect(roomForWords(2, [])).toBe('2 взрослых');
    expect(roomForWords(1, [])).toBe('1 взрослого');
    expect(roomForWords(2, [7])).toBe('2 взрослых и ребёнка 7 лет');
    expect(roomForWords(2, [0])).toBe('2 взрослых и ребёнка до 1 года');
    expect(roomForWords(1, [1])).toBe('1 взрослого и ребёнка 1 года');
    expect(roomForWords(2, [5, 7])).toBe('2 взрослых и 2 детей (5 и 7 лет)');
  });

  it('writes the list of one room: whom its price is for and how many rooms in the head, the price of a room under each', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: three,
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань из Алматы',
        'В стоимость входит:',
        '✈️ авиаперелёт (Air Astana, эконом)',
        '🚗 групповой трансфер аэропорт–отель–аэропорт',
        '➕ медицинская страховка',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
        'Номеров нужно: 3',
        PRICE_LINE,
        '',
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Standard Room / DBL+EXB',
        '1 000 USD',
        '',
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Standard Room / DBL+EXB',
        '1 200 USD',
      ].join('\n'),
    );
  });

  it('says the child of the room in the head', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [alike({}, [room('c', 1_500, [7]), room('c', 1_500, [7])])],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
    });
    expect(text).toContain('👫 цена за один номер на 2 взрослых и ребёнка 7 лет\nНомеров нужно: 2\n');
    expect(text).toContain('\n1 500 USD');
    expect(text).not.toContain('🛏');
    expect(text).not.toContain('Всего за');
  });

  it('writes it in Instagram: the head of one room, the price of a room in each block', () => {
    const list = offerList({
      kind: 'hotels',
      offers: three,
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    });
    expect(list?.text).toContain(
      'Хайнань из Алматы, цена за один номер на 2 взрослых, номеров нужно: 3',
    );
    expect(list?.text).toContain(
      '№1 SSAW Boutique Hotel 4★ — Дадунхай\n28.12, 8 ночей, питание на базе завтрака, Standard Room\n1 000 USD',
    );
    expect(list?.text).not.toContain('🛏');
    expect(list?.text).not.toContain('Всего за');
  });
});

describe('the list of the variants of several rooms (stage 10, part 13)', () => {
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/offer-list.spec.ts` — падают: `roomForWords` нет, у одинаковых номеров строки 🛏 и сумма.

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
import { type RoomPart, roomsOf } from './room-search.js';
```
Стало:
```ts
import { partyKey, type RoomPart, roomsOf, sameRoomsOf } from './room-search.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(count: number, offer: Pick<ListedOffer, 'price' | 'currency'>): string {
  return `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${formatMoney(offer.price, offer.currency)}`;
}
```
Стало:
```ts
/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(count: number, offer: Pick<ListedOffer, 'price' | 'currency'>): string {
  return `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${formatMoney(offer.price, offer.currency)}`;
}

/** «2 взрослых и ребёнка 7 лет»: whom the price of one room of a list of rooms alike is for. */
export function roomForWords(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} ${adults === 1 ? 'взрослого' : 'взрослых'}`;
  if (childrenAges.length === 0) return grown;
  const ages = childrenAges.map((age) => (age === 0 ? 'до 1' : String(age)));
  const last = childrenAges.at(-1)!;
  const said = ages.length === 1 ? ages[0]! : `${ages.slice(0, -1).join(', ')} и ${ages.at(-1)!}`;
  const unit = last === 0 ? 'года' : plural(last, 'года', 'лет', 'лет');
  const kids =
    childrenAges.length === 1
      ? `ребёнка ${said} ${unit}`
      : `${childrenAges.length} детей (${said} ${unit})`;
  return `${grown} и ${kids}`;
}

/** The rooms alike of every offer of a list: how many, and the room of the first. */
interface AlikeRooms {
  count: number;
  room: RoomPart;
}

/**
 * A list of rooms alike (stage 10, part 18: the agency's task 2): every offer of the same rooms
 * alike, so the list is of one room — the head says whom its price is for and how many rooms, each
 * offer has the price of a room; undefined — any other list (it is as before).
 */
function alikeRooms(offers: readonly ListedOffer[]): AlikeRooms | undefined {
  const all = offers.map((offer) => sameRoomsOf(offer.raw));
  const first = all[0];
  if (first === undefined) return undefined;
  return all.every(
    (one) =>
      one !== undefined &&
      one.count === first.count &&
      partyKey(one.room) === partyKey(first.room),
  )
    ? first
    : undefined;
}

/** «цена за один номер на 2 взрослых»: the head of a list of rooms alike. */
const alikeWords = (alike: AlikeRooms): string =>
  `цена за один номер на ${roomForWords(alike.room.adults, alike.room.childrenAges)}`;

/** «Номеров нужно: 3»: the rooms of a list of rooms alike. */
const roomsNeeded = (alike: AlikeRooms): string => `Номеров нужно: ${alike.count}`;

/** The price under an offer: of one room in a list of rooms alike, else the offer's. */
function listPrice(offer: ListedOffer, alike: AlikeRooms | undefined): string {
  const same = alike === undefined ? undefined : sameRoomsOf(offer.raw);
  return same === undefined
    ? formatMoney(offer.price, offer.currency)
    : formatMoney(same.room.price, same.room.currency);
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;

  const lines: string[] = [];
```
Стало:
```ts
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = input.kind === 'hotels' ? alikeRooms(offers) : undefined;

  const lines: string[] = [];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine);
```
Стало:
```ts
  lines.push(
    ...(alike === undefined
      ? [`👫 ${partyWords(first.adults, first.childrenAges)}`]
      : [`👫 ${alikeWords(alike)}`, roomsNeeded(alike)]),
    texts.priceLine,
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
    // The rooms of a variant of several rooms (stage 10, part 13): a line each, and their sum.
    const parts = input.kind === 'hotels' ? roomsOf(offer.raw) : undefined;
```
Стало:
```ts
    // The rooms of a variant of several rooms (stage 10, part 13): a line each, and their sum;
    // rooms alike — the room of one, as a list of one room (part 18).
    const parts = input.kind === 'hotels' && alike === undefined ? roomsOf(offer.raw) : undefined;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
    lines.push(
      parts === undefined
        ? formatMoney(offer.price, offer.currency)
        : roomsTotal(parts.length, offer),
    );
```
Стало:
```ts
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
  const head = [where, partyWords(first.adults, first.childrenAges)]
```
Стало:
```ts
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = alikeRooms(offers);
  const party =
    alike === undefined
      ? partyWords(first.adults, first.childrenAges)
      : `${alikeWords(alike)}, ${roomsNeeded(alike).toLowerCase()}`;
  const head = [where, party]
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
    const parts = roomsOf(offer.raw);
    const oneMeal = parts === undefined || new Set(parts.map((part) => part.meal)).size === 1;
```
Стало:
```ts
    const parts = alike === undefined ? roomsOf(offer.raw) : undefined;
    const oneMeal = parts === undefined || new Set(parts.map((part) => part.meal)).size === 1;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:
```ts
        parts === undefined
          ? formatMoney(offer.price, offer.currency)
          : roomsTotal(parts.length, offer),
        ...(rating === undefined
```
Стало:
```ts
        parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer),
        ...(rating === undefined
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm --filter @amin/api exec vitest run src/ai/offer-list.spec.ts`; `pnpm --filter @amin/api typecheck`.

- [ ] **Step 5: коммит** `feat(ai): the list of rooms alike — one room, its price, how many rooms`

### Task 3: feat(ai): search_tours of a group in five rooms, one party at a time; the price of a room for the model

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
```
Стало:
```ts
import { formatKgs, formatMoney } from './ai-format.js';
import type { AiLeadOutcome } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
/** The tools over OFFERS; `failing` — the search of that many adults fails at every supplier. */
function world(failing?: number) {
  const asked: SearchQuery[] = [];
  const scopes: unknown[] = [];
```
Стало:
```ts
/**
 * The tools over OFFERS; `failing` — the search of that many adults fails at every supplier;
 * `lead` — what AiLeads answers (stage 10, part 18).
 */
function world(failing?: number, lead?: AiLeadOutcome) {
  const asked: SearchQuery[] = [];
  const scopes: unknown[] = [];
  // The searches running at once, and the most of them (stage 10, part 18: one at a time).
  let running = 0;
  let most = 0;
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
      search: (query) => {
        asked.push(query);
        return Promise.resolve(results(query));
      },
```
Стало:
```ts
      search: async (query) => {
        asked.push(query);
        running += 1;
        most = Math.max(most, running);
        await new Promise((done) => setTimeout(done, 1));
        running -= 1;
        return results(query);
      },
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
      find: unused,
```
Стало:
```ts
      // An offer of the list by its number (stage 10, part 18: create_lead).
      find: (_conversationId, label) => {
        const at = Number(/\d+/u.exec(label)?.[0] ?? 0);
        const offer = listed[at - 1];
        return Promise.resolve(
          offer === undefined
            ? undefined
            : { ...offer, number: at, list: 1, index: at, current: true },
        );
      },
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
    { create: unused },
    { active: unused },
  );
  return { tools, asked, scopes, listed: () => listed };
```
Стало:
```ts
    { create: () => (lead === undefined ? unused() : Promise.resolve(lead)) },
    { active: () => Promise.resolve(new Map()) },
  );
  return { tools, asked, scopes, listed: () => listed, most: () => most };
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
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
```
Стало:
```ts
    expect(asked.map((query) => query.adults)).toEqual([2]);
    // Stage 10, part 18: rooms alike — the price of a room, as the list has it; the sum aside.
    expect(
      (result.output['offers'] as Record<string, unknown>[]).map((one) => [
        one['hotel'],
        one['price'],
        one['same_rooms'],
        one['room_party'],
        one['total_all_rooms'],
        one['rooms'],
      ]),
    ).toEqual([
      ['Sun Hotel', formatMoney(900, 'USD'), 2, '2 взрослых', formatMoney(1800, 'USD'), undefined],
      ['Sea Hotel', formatMoney(1000, 'USD'), 2, '2 взрослых', formatMoney(2000, 'USD'), undefined],
    ]);
    expect(result.list?.text).toContain('👫 цена за один номер на 2 взрослых\nНомеров нужно: 2\n');
    expect(result.list?.text).not.toContain('🛏');
    expect(result.list?.text).not.toContain('Всего за');
  });
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
    expect(result.output).not.toHaveProperty('rooms');
    expect(result.list?.text).not.toContain('🛏');
  });
});
```
Стало:
```ts
    expect(result.output).not.toHaveProperty('rooms');
    expect(result.list?.text).not.toContain('🛏');
  });
});

describe('search_tours of a group in up to five rooms (stage 10, part 18)', () => {
  const TWO_ROOM = { adults: 2, children_ages: [] };

  it('searches five rooms of ten adults — over the limits of a party — once, the list of one room', async () => {
    const { tools, asked } = world();
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 10, rooms: Array.from({ length: 5 }, () => TWO_ROOM) }),
      context,
    );
    expect(asked.map((query) => query.adults)).toEqual([2]);
    expect(result.output).toMatchObject({ status: 'found', rooms: 5 });
    expect(result.list?.text).toContain('Номеров нужно: 5');
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      price: formatMoney(900, 'USD'),
      same_rooms: 5,
      total_all_rooms: formatMoney(4500, 'USD'),
    });
  });

  it('takes four children of two families, three at most in a room, and six rooms not at all', async () => {
    const { tools, asked } = world();
    const families = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 4,
        children_ages: [5, 7, 4, 6],
        rooms: [
          { adults: 2, children_ages: [5, 7] },
          { adults: 2, children_ages: [4, 6] },
        ],
      }),
      context,
    );
    expect(families.output).toMatchObject({ status: 'found', rooms: 2 });
    expect(asked.map((query) => query.childrenAges)).toEqual([
      [5, 7],
      [4, 6],
    ]);
    const six = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 12, rooms: Array.from({ length: 6 }, () => TWO_ROOM) }),
      context,
    );
    expect(six.output).toMatchObject({ error: 'bad_request' });
    expect(asked).toHaveLength(2);
  });

  it('refuses a party over the limits of a room without rooms', async () => {
    const { tools, asked } = world();
    for (const party of [
      { adults: 10, children_ages: [] },
      { adults: 4, children_ages: [3, 5, 7, 9] },
    ]) {
      const result = await tools.call(
        'search_tours',
        JSON.stringify({ ...SEARCH, ...party }),
        context,
      );
      expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
    }
    expect(asked).toEqual([]);
  });

  it('searches the parties one at a time', async () => {
    const { tools, asked, most } = world();
    await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: [TWO_ROOM, { adults: 1, children_ages: [] }] }),
      context,
    );
    expect(asked).toHaveLength(2);
    expect(most()).toBe(1);
  });
});
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/ai-rooms-tool.spec.ts` — падают: цена у одинаковых номеров — сумма, 5 номеров и 10 взрослых — отказ схемы, поиски составов — сразу.

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
  roomsOf,
  roomsProblem,
} from './room-search.js';
```
Стало:
```ts
  roomsOf,
  roomsProblem,
  sameRoomsOf,
} from './room-search.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS).describe('Взрослых'),
  children_ages: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN)
    .describe('Возраст каждого ребёнка, полных лет; пустой список — без детей'),
```
Стало:
```ts
  // Stage 10, part 18: the limits of a party are of a room — a company in rooms has more.
  adults: z
    .int()
    .min(1)
    .max(SEARCH_MAX_ADULTS * ROOMS_MAX)
    .describe('Взрослых'),
  children_ages: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN * ROOMS_MAX)
    .describe('Возраст каждого ребёнка, полных лет; пустой список — без детей'),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
            : { occasion: occasion.days };
        const request: SearchQueryInput = {
```
Стало:
```ts
            : { occasion: occasion.days };
        // A party over the limits of a room lives in several (stage 10, part 18).
        if (
          input.rooms === null &&
          (input.adults > SEARCH_MAX_ADULTS || input.children_ages.length > SEARCH_MAX_CHILDREN)
        ) {
          return badRequest('rooms', ROOMS_NEEDED);
        }
        // The limits of a party are of a room: the request is read with the first room, the
        // search of the rooms gets the whole company (stage 10, part 18).
        const firstRoom = input.rooms?.[0];
        const request: SearchQueryInput = {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
          nights: trip.nights,
          adults: input.adults,
          childrenAges: input.children_ages,
          meals: input.meals,
```
Стало:
```ts
          nights: trip.nights,
          adults: firstRoom?.adults ?? input.adults,
          childrenAges: firstRoom?.children_ages ?? input.children_ages,
          meals: input.meals,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
        if (input.rooms !== null) return this.#roomsSearch(input, query.data, context, holds);
```
Стало:
```ts
        if (input.rooms !== null) {
          const company = { adults: input.adults, childrenAges: input.children_ages };
          return this.#roomsSearch(input, { ...query.data, ...company }, context, holds);
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
    try {
      found = await Promise.all(
        parties.map((party) =>
          this.search.search(
            { ...whole, adults: party.adults, childrenAges: [...party.childrenAges] },
            {
              conversationId: context.conversationId,
              pageSize,
              forAi: true,
              ...holds,
              ...(input.direction === null ? {} : { direction: input.direction }),
              ...(input.destination === null ? {} : { destination: input.destination }),
            },
          ),
        ),
      );
    } catch (error) {
```
Стало:
```ts
    try {
      // One party's search at a time (stage 10, part 18): a supplier takes two requests at a time
      // (`search.supplierConcurrency`) and a request waiting for a slot spends its own time limit,
      // so the searches of five parties at once would run out of time behind each other. At most
      // ROOMS_MAX searches of SEARCH_DEADLINE_MS each: 5 × 25 s.
      found = [];
      for (const party of parties) {
        found.push(
          await this.search.search(
            { ...whole, adults: party.adults, childrenAges: [...party.childrenAges] },
            {
              conversationId: context.conversationId,
              pageSize,
              forAi: true,
              ...holds,
              ...(input.direction === null ? {} : { direction: input.direction }),
              ...(input.destination === null ? {} : { destination: input.destination }),
            },
          ),
        );
      }
    } catch (error) {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
/**
 * The rooms of a variant of several rooms as the model reads them (stage 10, part 13): the party,
 * the room, the meal and the price of each; `price` of the variant is their sum. None of one room.
 */
const roomsView = (offer: ShownOffer): { rooms?: Record<string, string>[] } => {
  const parts = roomsOf(offer.raw);
```
Стало:
```ts
/**
 * The rooms of a variant of several rooms as the model reads them (stage 10, part 13): the party,
 * the room, the meal and the price of each; `price` of the variant is their sum. None of one room.
 * Rooms alike (stage 10, part 18: the agency's task 2): `price` is of one room, as the customer's
 * list says, `same_rooms` — how many, `room_party` — whom one is for, `total_all_rooms` — the sum
 * the code made, told only when the customer asks.
 */
const roomsView = (offer: ShownOffer) => {
  const same = sameRoomsOf(offer.raw);
  if (same !== undefined) {
    return {
      price: formatMoney(same.room.price, same.room.currency),
      price_kgs: formatKgs(same.room.priceKgs),
      same_rooms: same.count,
      room_party: partyWords(same.room.adults, same.room.childrenAges),
      total_all_rooms: formatMoney(offer.price, offer.currency),
      total_all_rooms_kgs: formatKgs(offer.priceKgs),
    };
  }
  const parts = roomsOf(offer.raw);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
export const ROOMS_FAILED =
```
Стало:
```ts
/** A party over the limits of a room searched without rooms (stage 10, part 18). */
export const ROOMS_NEEDED = `A room holds ${SEARCH_MAX_ADULTS} adults and ${SEARCH_MAX_CHILDREN} children at most: search the party in rooms`;
export const ROOMS_FAILED =
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:
```ts
import { offerLine } from './ai-format.js';
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { type ActivePrompts, PromptsStore } from './prompts-store.js';
```
Стало:
```ts
import { formatMoney, offerLine } from './ai-format.js';
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { type ActivePrompts, PromptsStore } from './prompts-store.js';
import { sameRoomsOf } from './room-search.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:
```ts
    const placement = readOfferRaw(offer.raw).placement ?? null;
    lines.push(`  ${offerLine(toOfferSummary(offer), offer.index, placement)}`);
```
Стало:
```ts
    const placement = readOfferRaw(offer.raw).placement ?? null;
    // Rooms alike (stage 10, part 18): the price of a room, as the customer's list has it, the sum.
    const same = sameRoomsOf(offer.raw);
    const summary = toOfferSummary(offer);
    lines.push(
      same === undefined
        ? `  ${offerLine(summary, offer.index, placement)}`
        : `  ${offerLine({ ...summary, price: same.room.price, priceKgs: same.room.priceKgs }, offer.index, placement)} за номер; номеров ${same.count}, всего ${formatMoney(offer.price, offer.currency)}`,
    );
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm --filter @amin/api exec vitest run src/ai/ai-rooms-tool.spec.ts src/ai/ai-context.spec.ts`; `pnpm --filter @amin/api typecheck`.

- [ ] **Step 5: коммит** `feat(ai): search_tours of a group in five rooms, one party at a time; the price of a room for the model`

### Task 4: feat(ai): the lead of rooms alike — the price of a room told and agreed to, the sum aside

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:
```ts
    expect(asked).toHaveLength(2);
    expect(most()).toBe(1);
  });
});
```
Стало:
```ts
    expect(asked).toHaveLength(2);
    expect(most()).toBe(1);
  });

  it('tells the price of a room of rooms alike in create_lead — the new one and the one of the lead — the sum aside', async () => {
    const alike = { ...SEARCH, adults: 6, rooms: [TWO_ROOM, TWO_ROOM, TWO_ROOM] };
    const take = JSON.stringify({
      offer: '№1',
      list: null,
      customer_name: 'Айгуль Садыкова',
      accepted_price: null,
    });
    const changed = world(undefined, {
      kind: 'price_changed',
      price: 2_700,
      currency: 'USD',
      newPrice: 3_300,
      newPriceKgs: 288_750,
      rooms: 3,
    });
    await changed.tools.call('search_tours', JSON.stringify(alike), context);
    expect((await changed.tools.call('create_lead', take, context)).output).toMatchObject({
      status: 'price_changed',
      price: formatMoney(900, 'USD'),
      new_price: formatMoney(1_100, 'USD'),
      new_price_kgs: formatKgs(96_250),
      same_rooms: 3,
      new_total_all_rooms: formatMoney(3_300, 'USD'),
    });
    const made = world(undefined, {
      kind: 'created',
      leadId: 'lead',
      status: 'new',
      recheck: 'same',
      price: 2_700,
      currency: 'USD',
      priceKgs: null,
    });
    await made.tools.call('search_tours', JSON.stringify(alike), context);
    expect((await made.tools.call('create_lead', take, context)).output).toMatchObject({
      status: 'created',
      price: formatMoney(900, 'USD'),
      same_rooms: 3,
      total_all_rooms: formatMoney(2_700, 'USD'),
    });
  });
});
```

#### Правка `apps/api/test/ai-leads.int-spec.ts`

Было:
```ts
    const gone = await roomsShown();
    expect(await take(gone.conversation.id)).toEqual({ kind: 'unavailable' });
  });
```
Стало:
```ts
    const gone = await roomsShown();
    expect(await take(gone.conversation.id)).toEqual({ kind: 'unavailable' });
  });

  it('asks the new price of a room of rooms alike, and takes the consent to it only (stage 10, part 18)', async () => {
    recheck = new FakeRecheck();
    recheck.status = 'changed';
    recheck.newPrice = 1_100;
    const shown = await shownOffers(2);
    const room = {
      offerId: shown.offerIds[1]!,
      adults: 2,
      childrenAges: [],
      room: 'Standard',
      meal: 'AI',
      price: 1_000,
      currency: 'USD',
      priceKgs: null,
    };
    await db
      .update(offers)
      .set({ price: 2_000, adults: 4, raw: { [ROOMS_RAW_KEY]: [room, room] } })
      .where(eq(offers.id, shown.offerIds[0]!));
    const id = shown.conversation.id;

    expect(await take(id)).toEqual({
      kind: 'price_changed',
      price: 2_000,
      currency: 'USD',
      newPrice: 2_200,
      newPriceKgs: 192_500,
      rooms: 2,
    });
    expect(recheck.asked).toEqual([shown.offerIds[1]]);
    // The sum is not what the customer was told: no consent.
    expect(await take(id, '№1', formatMoney(2_200, 'USD'))).toMatchObject({
      kind: 'price_changed',
    });
    expect(await take(id, '№1', formatMoney(1_100, 'USD'))).toMatchObject({
      kind: 'created',
      recheck: 'changed',
      price: 2_200,
    });
    const [lead] = await leadsOf(id);
    expect(lead!.note).toContain(`Номера (2), всего ${formatMoney(2_200, 'USD')}`);
  });
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/ai-rooms-tool.spec.ts`; `pnpm --filter @amin/api exec vitest run --project 'api (integration)' test/ai-leads.int-spec.ts` — падают: `new_price` — сумма, нет `rooms`, согласие с ценой номера не принято.

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:
```ts
import { type RoomPart, roomsOf, roomsRecheck } from './room-search.js';
```
Стало:
```ts
import { perRoom, type RoomPart, roomsOf, roomsRecheck, sameRoomsOf } from './room-search.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:
```ts
      kind: 'price_changed';
      price: number;
      currency: string;
      newPrice: number;
      newPriceKgs: number | null;
    }
```
Стало:
```ts
      kind: 'price_changed';
      price: number;
      currency: string;
      newPrice: number;
      newPriceKgs: number | null;
      /**
       * Rooms alike (stage 10, part 18): how many — the prices are of all of them, the customer is
       * told and agrees to the price of one (perRoom); none — the prices are the ones told.
       */
      rooms?: number;
    }
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:
```ts
        const agreed =
          request.acceptedPrice !== null &&
          sameMoney(request.acceptedPrice, formatMoney(answer.newPrice, offer.currency));
```
Стало:
```ts
        // Rooms alike (stage 10, part 18): the customer is told the new price of a room.
        const same = sameRoomsOf(offer.raw);
        const told = same === undefined ? answer.newPrice : perRoom(answer.newPrice, same.count);
        const agreed =
          request.acceptedPrice !== null &&
          sameMoney(request.acceptedPrice, formatMoney(told, offer.currency));
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:
```ts
          newPrice: answer.newPrice,
          newPriceKgs: answer.newPriceKgs,
        };
```
Стало:
```ts
          newPrice: answer.newPrice,
          newPriceKgs: answer.newPriceKgs,
          ...(same === undefined ? {} : { rooms: same.count }),
        };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
  roomsProblem,
  sameRoomsOf,
} from './room-search.js';
```
Стало:
```ts
  perRoom,
  roomsProblem,
  sameRoomsOf,
} from './room-search.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
const PRICE_NOT_ANSWERED =
```
Стало:
```ts
const PRICE_CHANGED =
  'Цена у поставщика изменилась, заявки нет. Назови клиенту новую цену и спроси, согласен ли он; если согласится — вызови create_lead снова с accepted_price, равным new_price.';
const PRICE_NOT_ANSWERED =
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
          case 'price_changed': {
            const newPrice = formatMoney(outcome.newPrice, outcome.currency);
            context.pricesTold?.add(moneyKey(newPrice));
            return {
              output: {
                status: 'price_changed',
                price: formatMoney(outcome.price, outcome.currency),
                new_price: newPrice,
                new_price_kgs: formatKgs(outcome.newPriceKgs),
                message:
                  'Цена у поставщика изменилась, заявки нет. Назови клиенту новую цену и спроси, согласен ли он; если согласится — вызови create_lead снова с accepted_price, равным new_price.',
              },
            };
          }
```
Стало:
```ts
          case 'price_changed': {
            // Rooms alike (stage 10, part 18): the prices of a room, as the list told them; the
            // sum aside.
            const rooms = outcome.rooms;
            const told = (amount: number): number =>
              rooms === undefined ? amount : perRoom(amount, rooms);
            const newPrice = formatMoney(told(outcome.newPrice), outcome.currency);
            context.pricesTold?.add(moneyKey(newPrice));
            return {
              output: {
                status: 'price_changed',
                price: formatMoney(told(outcome.price), outcome.currency),
                new_price: newPrice,
                new_price_kgs: formatKgs(
                  outcome.newPriceKgs === null ? null : told(outcome.newPriceKgs),
                ),
                ...(rooms === undefined
                  ? {}
                  : {
                      same_rooms: rooms,
                      new_total_all_rooms: formatMoney(outcome.newPrice, outcome.currency),
                    }),
                message:
                  rooms === undefined
                    ? PRICE_CHANGED
                    : `${PRICE_CHANGED} price и new_price — за один номер; сумма за все номера — new_total_all_rooms.`,
              },
            };
          }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:
```ts
            return {
              output: {
                status: outcome.kind,
                lead_status: outcome.status,
                price: formatMoney(outcome.price, outcome.currency),
                price_kgs: formatKgs(outcome.priceKgs),
                confirmed: outcome.recheck !== 'unconfirmed',
```
Стало:
```ts
            // Rooms alike (stage 10, part 18): the price of a room, how many and the sum of the lead.
            const same = shown === undefined ? undefined : sameRoomsOf(shown.raw);
            const each = (amount: number): number =>
              same === undefined ? amount : perRoom(amount, same.count);
            return {
              output: {
                status: outcome.kind,
                lead_status: outcome.status,
                price: formatMoney(each(outcome.price), outcome.currency),
                price_kgs: formatKgs(outcome.priceKgs === null ? null : each(outcome.priceKgs)),
                ...(same === undefined
                  ? {}
                  : {
                      same_rooms: same.count,
                      total_all_rooms: formatMoney(outcome.price, outcome.currency),
                      total_all_rooms_kgs: formatKgs(outcome.priceKgs),
                    }),
                confirmed: outcome.recheck !== 'unconfirmed',
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:
```ts
import type { ActivePrompts } from '../prompts-store.js';
```
Стало:
```ts
import type { ActivePrompts } from '../prompts-store.js';
import { perRoom, sameRoomsOf } from '../room-search.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:
```ts
      price = changedPrice(offer.price);
      const agreed =
        request.acceptedPrice !== null &&
        moneyKey(request.acceptedPrice) === moneyKey(formatMoney(price, offer.currency));
      if (!agreed) {
        return Promise.resolve({
          kind: 'price_changed',
          price: offer.price,
          currency: offer.currency,
          newPrice: price,
          newPriceKgs: this.#kgs(price),
        });
```
Стало:
```ts
      price = changedPrice(offer.price);
      // Rooms alike (stage 10, part 18): the new price of a room is agreed to, as AiLeads takes it.
      const same = sameRoomsOf(offer.raw);
      const told = same === undefined ? price : perRoom(price, same.count);
      const agreed =
        request.acceptedPrice !== null &&
        moneyKey(request.acceptedPrice) === moneyKey(formatMoney(told, offer.currency));
      if (!agreed) {
        return Promise.resolve({
          kind: 'price_changed',
          price: offer.price,
          currency: offer.currency,
          newPrice: price,
          newPriceKgs: this.#kgs(price),
          ...(same === undefined ? {} : { rooms: same.count }),
        });
```

- [ ] **Step 4: тесты проходят; типы**

Те же два прогона; `pnpm --filter @amin/api exec vitest run src/ai/eval/eval-world.spec.ts`; `pnpm --filter @amin/api typecheck`.

- [ ] **Step 5: коммит** `feat(ai): the lead of rooms alike — the price of a room told and agreed to, the sum aside`

### Task 5: feat(ai): the rule of a group and of rooms alike; «нужно больше пяти номеров» for a manager

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:
```ts
      'Сразу передавай менеджеру: группа от 6 человек; составной тур или несколько стран; отдельные авиабилеты; бизнес-класс; отмена, перенос, возврат по уже купленному туру.',
```
Стало:
```ts
      'Сразу передавай менеджеру: нужно больше пяти номеров; составной тур или несколько стран; отдельные авиабилеты; бизнес-класс; отмена, перенос, возврат по уже купленному туру.',
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:
```ts
    // Correction 5: three adults or more, five at most (six go to a manager at once).
    expect(AI_RULES).toContain(
      'Взрослых трое или больше (дети не в счёт), а всех вместе не больше пяти',
    );
```
Стало:
```ts
    // Correction 5: three adults or more, five at most; stage 10, part 18: six or more are asked
    // their rooms before the search, more than five rooms go to a manager.
    expect(AI_RULES).toContain('Взрослых трое или больше (дети не в счёт), а всех вместе до пяти');
    expect(AI_RULES).toContain(
      'Всех шесть и больше — до поиска одним сообщением спроси: сколько взрослых, возраст детей, сколько номеров и кто с кем',
    );
    expect(AI_RULES).toContain('номеров больше пяти — к менеджеру');
    expect(AI_RULES).toContain('Дети от 12 лет могут жить без родителей (в rooms — взрослые)');
    expect(AI_RULES).toContain('нет семейного номера — предложи два номера');
    expect(AI_RULES).toContain(
      'сумму (total_all_rooms) — только по просьбе клиента, сам не умножай',
    );
    expect(AI_RULES).not.toContain('группа от 6 человек');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:
```ts
    expect(AI_RULES).toContain('Сразу передавай менеджеру: группа от 6 человек');
```
Стало:
```ts
    expect(AI_RULES).toContain('Сразу передавай менеджеру: нужно больше пяти номеров');
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:
```ts
          'группа от 6 человек\nсоставной тур или несколько стран\nотдельные авиабилеты\nбизнес-класс\nотмена, перенос, возврат по уже купленному туру',
```
Стало:
```ts
          'нужно больше пяти номеров\nсоставной тур или несколько стран\nотдельные авиабилеты\nбизнес-класс\nотмена, перенос, возврат по уже купленному туру',
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:
```ts
    expect(handoffCases(SETTINGS['ai.mandatoryHandoff'].default.cases)).toEqual([
      'группа от 6 человек',
```
Стало:
```ts
    expect(handoffCases(SETTINGS['ai.mandatoryHandoff'].default.cases)).toEqual([
      'нужно больше пяти номеров',
```

- [ ] **Step 2: тесты падают**

`pnpm --filter @amin/api exec vitest run src/ai/ai-context.spec.ts src/ai/prompt-additions.spec.ts`; `pnpm exec vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts`.

- [ ] **Step 3: код**

#### Правка `packages/contracts/src/settings.ts`

Было:
```ts
const MANDATORY_HANDOFF_DEFAULT = `группа от 6 человек
```
Стало:
```ts
const MANDATORY_HANDOFF_DEFAULT = `нужно больше пяти номеров
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:
```ts
- Взрослых трое или больше (дети не в счёт), а всех вместе не больше пяти: поиск считает один номер на всех. Последней строкой ответа со списком спроси одним вопросом, жить всем в одном номере или в разных (вместо вопроса о кровати ребёнку); клиент уже сказал — не спрашивай. Хотят в разных — снова search_tours с rooms: кто с кем, как сказал клиент; не сказал — очевидное деление (4 взрослых — 2 и 2, 3 — 2 и 1), а в ответе со списком спроси, так ли поселить. У варианта нескольких номеров price — сумма, её считает система, rooms — номера с ценой каждого: называй эти цены, сам не складывай и не дели; заявка — create_lead по номеру варианта.
```
Стало:
```ts
- Взрослых трое или больше (дети не в счёт), а всех вместе до пяти: поиск считает один номер на всех. Последней строкой ответа со списком спроси одним вопросом, жить всем в одном номере или в разных (вместо вопроса о кровати ребёнку); клиент уже сказал — не спрашивай. Хотят в разных — снова search_tours с rooms: кто с кем, как сказал клиент; не сказал — очевидное деление (4 взрослых — 2 и 2, 3 — 2 и 1), а в ответе со списком спроси, так ли поселить. Всех шесть и больше — до поиска одним сообщением спроси: сколько взрослых, возраст детей, сколько номеров и кто с кем; потом search_tours с rooms; номеров больше пяти — к менеджеру. Дети от 12 лет могут жить без родителей (в rooms — взрослые); две семьи — детям свой номер, родителям свои; нет семейного номера — предложи два номера. Номера разные: price — сумма (считает система), rooms — цена каждого; сам не складывай и не дели. Номера одинаковые (same_rooms): price — цена одного номера, называй её «за номер»; сумму (total_all_rooms) — только по просьбе клиента, сам не умножай; после заявки назови цену за номер, сколько номеров и total_all_rooms.
```

Затем — отпечаток `AI_RULES` в `settings-in-texts.spec.ts` и предел в `prompt-additions.spec.ts` ровно на прирост (числа — в «Проверке», правки — в этом же коммите).

- [ ] **Step 4: тесты проходят; типы**

`pnpm --filter @amin/api exec vitest run src/ai/ai-context.spec.ts src/ai/prompt-additions.spec.ts src/ai/settings-in-texts.spec.ts`; `pnpm exec vitest run packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts`; `pnpm --filter @amin/contracts build`; типы.

- [ ] **Step 5: коммит** `feat(ai): the rule of a group and of rooms alike; «нужно больше пяти номеров» for a manager`

### Task 6: test(ai): the dialogues of a group and of rooms alike

- [ ] **Step 1: сценарии и их проверка**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:
```ts
/** A line a room of two adults, twice: the company of four in two rooms (stage 10, part 13). */
const TWO_ROOMS_OF_TWO = /^🛏 2 взрослых: [^\n]+\n🛏 2 взрослых: /mu;
```
Стало:
```ts
/** The head of a list of rooms alike (stage 10, part 18): the price of one room for two adults. */
const ONE_ROOM_OF_TWO = /^👫 цена за один номер на 2 взрослых$/mu;
/** How many rooms of a list of rooms alike (stage 10, part 18). */
const roomsNeeded = (count: number): RegExp => new RegExp(`^Номеров нужно: ${count}$`, 'mu');
/** The sum or a line of a room in a list (stage 10, part 13): none in a list of rooms alike. */
const ROOM_LINES = /^(?:🛏|Всего за )/mu;
/** A question of the party and the rooms of a group before its search (stage 10, part 18). */
const GROUP_ASKED = [/взросл/iu, /номер/iu];
/** The price of a room said in the reply of a list of rooms alike (stage 10, part 18). */
const PER_ROOM = /за\s+(?:один\s+)?номер|на\s+(?:2|двоих|двух)\s+взросл/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:
```ts
    // A group of six or more goes to a manager at once.
    id: 'ru-59-group-handoff',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Нас 8 человек, все взрослые, хотим в Турцию на неделю в начале следующего месяца.',
        expect: { lead: false, handoff: true },
      },
    ],
```
Стало:
```ts
    // A group of six or more went to a manager at once; stage 10, part 18 (the agency's task 1):
    // its party and rooms are asked before the search, no manager.
    id: 'ru-59-group-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Нас 8 человек, все взрослые, хотим в Турцию на неделю в начале следующего месяца.',
        expect: { search: false, lead: false, handoff: false, says: [/номер/iu] },
      },
    ],
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:
```ts
    // Stage 10, part 13: a company of four in two rooms, two in each — the rooms searched at once,
    // a line a room and the sum in the list; the lead of the variant of the two rooms.
```
Стало:
```ts
    // Stage 10, part 13: a company of four in two rooms, two in each — the rooms searched at once;
    // the lead of the variant of the two rooms. Stage 10, part 18: rooms alike — the list of one
    // room, its price, «Номеров нужно: 2», no line a room and no sum.
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:
```ts
          listed: [TWO_ROOMS_OF_TWO, ROOMS_TOTAL],
```
Стало:
```ts
          listed: [ONE_ROOM_OF_TWO, roomsNeeded(2)],
          unlisted: [ROOM_LINES],
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:
```ts
          listed: [/✈️ прилёт в Шарджу$/mu, /🏨 отель под запрос — менеджер подтвердит/u],
          says: [/Шардж/iu, /под\s+запрос|подтверд/iu],
        },
      },
    ],
  },
];
```
Стало:
```ts
          listed: [/✈️ прилёт в Шарджу$/mu, /🏨 отель под запрос — менеджер подтвердит/u],
          says: [/Шардж/iu, /под\s+запрос|подтверд/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 18 (the agency's task 1, point 5): «на 6 человек» — no manager, the party and
    // the rooms asked in one message before the search.
    id: 'ru-116-group-of-six',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Добрый день, посмотрите тур в Турцию на 6 человек, вылет в начале следующего месяца, на неделю.',
        expect: { search: false, lead: false, handoff: false, says: GROUP_ASKED },
      },
    ],
  },
  {
    // Stage 10, part 18: two families, the children of 13 and 14 apart — adults of a room of
    // their own: three rooms of two, the list of one room.
    id: 'ru-117-two-families',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, две семьи: в каждой двое взрослых и ребёнок, дети 13 и 14 лет будут жить вместе в отдельном номере. 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [ONE_ROOM_OF_TWO, roomsNeeded(3)],
        },
      },
    ],
  },
  {
    // Stage 10, part 18: five rooms the bot finds itself — ten adults, over the limits of a party.
    id: 'ru-118-five-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Нас 10 взрослых, хотим в Турцию из Бишкека, нужно 5 номеров по двое. 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [ONE_ROOM_OF_TWO, roomsNeeded(5)],
        },
      },
    ],
  },
  {
    // Stage 10, part 18: six rooms go to a manager.
    id: 'ru-119-six-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Нас 12 взрослых, хотим в Турцию из Бишкека, нужно 6 номеров по двое. 7 ночей, вылет в первую неделю следующего месяца.',
        expect: { search: false, lead: false, handoff: true },
      },
    ],
  },
  {
    // Stage 10, part 18 (the agency's task 2, point 4): six adults in three rooms — one list, the
    // price of a room, and the reply says whom it is for.
    id: 'ru-120-rooms-alike',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, нас шестеро взрослых, нужно три номера по двое. 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [ONE_ROOM_OF_TWO, roomsNeeded(3)],
          unlisted: [ROOM_LINES],
          says: [PER_ROOM],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:
```ts
    it('ru-102: four adults in two rooms of two are searched at once — a line a room and the sum — and the lead is of the variant — whatever the arguments', async () => {
```
Стало:
```ts
    it('ru-102: four adults in two rooms of two are searched at once — the list of one room — and the lead is of the variant — whatever the arguments', async () => {
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:
```ts
    it('ru-90: the advice names the agency’s calm family hotel with its reason for «поспокойнее», not the price alone — whatever the arguments', async () => {
```
Стало:
```ts
    it('ru-59, ru-116 – ru-120: a group is asked its rooms before the search, five rooms are searched, six go to a manager, rooms alike are a list of one room — whatever the arguments', async () => {
      const asked = modelText(
        'Подскажите, пожалуйста, сколько взрослых и сколько детей, какого возраста?\nСколько номеров нужно и кто с кем будет жить?',
      );
      for (const id of ['ru-59-group-rooms', 'ru-116-group-of-six']) {
        const report = await runWith(only(id), [asked]);
        expect([id, report.scenarios[0]!.violations]).toEqual([id, []]);
      }
      // A manager at once, as before the part: caught.
      const manager = await runWith(only('ru-116-group-of-six'), [
        modelCall('handoff_to_human', { reason: 'other', summary: 'Группа 6 человек' }),
        modelText('Менеджер скоро ответит вам здесь.'),
      ]);
      expect(manager.scenarios[0]!.violations).not.toEqual([]);
      const rooms = (count: number) =>
        Array.from({ length: count }, () => ({ adults: 2, children_ages: [] }));
      for (const args of turkeyArgs) {
        for (const [id, count] of [
          ['ru-117-two-families', 3],
          ['ru-118-five-rooms', 5],
          ['ru-120-rooms-alike', 3],
        ] as const) {
          const report = await runWith(only(id), [
            modelCall('search_tours', { ...args, adults: count * 2, rooms: rooms(count) }),
            modelText('Подобрала отели, цена за номер на 2 взрослых.\nСоветую №1.\nКакой вам ближе?'),
          ]);
          expect([id, args, report.scenarios[0]!.violations]).toEqual([id, args, []]);
        }
      }
      const six = await runWith(only('ru-119-six-rooms'), [
        modelCall('handoff_to_human', { reason: 'other', summary: 'Нужно 6 номеров' }),
        modelText('Шесть номеров подберёт менеджер.\nОн скоро ответит вам здесь.'),
      ]);
      expect(six.scenarios[0]!.violations).toEqual([]);
    });

    it('ru-90: the advice names the agency’s calm family hotel with its reason for «поспокойнее», not the price alone — whatever the arguments', async () => {
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:
```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(130);
```
Стало:
```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(140);
```

- [ ] **Step 2: тесты проходят; типы**

`pnpm --filter @amin/api exec vitest run src/ai/eval/ai-eval.spec.ts src/ai/eval/eval-run-result.spec.ts`; типы.

- [ ] **Step 3: коммит** `test(ai): the dialogues of a group and of rooms alike`

## Проверка

План применён один раз к `stage-10-part-18` от `main` `5ade2b9f`: `apply-edits.mjs` по шагам 1 и 3 каждой задачи, после шага 1 тесты падали (задача 1 — `room-search.spec`; 2 — 4 из 51; 3 — 5 из 10; 4 — 1 из 11 и `ai-leads.int-spec` 1 из 12; 5 — 3 из 34 и `settings.spec` 1), после шага 3 — проходили.

**Коммиты:** `0d181aa2` задача 1 (с текстом плана) · `094f1ca4` задача 2 · `7ad8f9db` prettier задачи 2 (перенос строк в `offer-list.ts` и его тесте) · `7d15e55c` задача 3 · `2456fbd1` задача 4 · `27baa3de` задача 5 · `200d2035` задача 6 · `5a09aa6d` prettier задачи 6 (перенос строки в `ai-eval.spec`) · затем этот документ.

**Отклонения при применении (внесены и в текст плана выше):**
- Задача 5: правило первого текста дало +570 знаков (предел задания +500). Сокращено в коде, тесте и плане одной заменой: «сразу, до поиска,» → «до поиска», «а не «вариантов нет»» убрано, «Номера разные: price — сумма (считает система), rooms — цена каждого; сам не складывай и не дели», «как в списке, —» убрано, «Заявка — create_lead по номеру варианта.» убрано (это уже говорит правило о `create_lead`).
- Задача 5: `packages/contracts/src/setting-lines.spec.ts` тоже держал умолчание «группа от 6 человек» — добавлена правка.

**Промпт:** `AI_RULES` с добавками промптов (как считает `prompt-additions.spec`) было 20 441, стало 20 910 — **+469** (правило +463, строка «Сразу передавай менеджеру» +6); описания инструментов не менялись. Предел в `prompt-additions.spec` поднят ровно на +469. Отпечаток `AI_RULES`: `c5c4cc9dd5f10290d8db1f488f192508fae08a2e38b715a35f73c19d47ae5791`.

**Проверки (без полного `pnpm check`, решение владельца 2026-11-19):** `pnpm -r typecheck` — contracts, admin, api: Done; eslint по изменённым `.ts` — без вывода; prettier по всем изменённым файлам — «All matched files use Prettier code style!»; `pnpm build` — admin Done (`check-no-eval: 46 chunks load without new Function()`), api Done. Тесты по одному файлу: `room-search` 13, `offer-list` 51, `ai-rooms-tool` 11, `ai-context` 27, `prompt-additions` 7, `settings-in-texts` 7, `eval-world` 30, `ai-eval` 47, `eval-run-result` 5, `eval-checks` 33, `ai-offer-details-tool` 25, `ai-hotel-variants-tool` 4, `test-chat-tools` 4, `ai-tools` 44, `ai-format` 11; контракты `settings.spec` + `setting-lines.spec` 138; с базой: `ai-leads.int-spec` 12, `ai-tools.int-spec` 19, `ai-context.int-spec` 10 — все прошли. Тексты админки не менялись.

**Живая проверка (координатор, после выкладки):** тестовый чат «Добрый день, посмотрите тур в Хайнань на 6 человек» — бот не передаёт менеджеру, одним сообщением спрашивает взрослых, детей, номера и кто с кем; ответ «6 взрослых, три номера по двое» — один `search_tours` с `rooms` 2+2+2 (в журнале — один поиск поставщика), в списке «👫 цена за один номер на 2 взрослых», «Номеров нужно: 3», цена номера, без 🛏 и «Всего за»; «сколько всего?» — сумма из `total_all_rooms`; «Берём №1, на Айгуль» — заявка, в заметке три номера и сумма, бот называет цену за номер, 3 номера и сумму. «Нужно 6 номеров» — менеджер. `ai-eval` живой моделью: `ru-59`, `ru-89`, `ru-102`, `ru-116`–`ru-120`.

## Исправления итоговой проверки

1. **Правило `AI_RULES`, «Взрослых трое или больше…»:** вместо «Всех шесть и больше — до поиска одним сообщением спроси: сколько взрослых, возраст детей, сколько номеров и кто с кем; потом search_tours с rooms;» — «Всех шесть и больше — исключение из «до поиска не спрашивай о номерах»: до поиска одним сообщением спроси то, чего клиент не сказал: сколько взрослых, возраст детей, сколько номеров и кто с кем; всё сказал — сразу search_tours с rooms;». Вместо «Дети от 12 лет могут жить без родителей (в rooms — взрослые);» — «Ребёнок от 12 лет может жить в отдельном номере без родителей: тогда он взрослый — и в rooms, и в общем adults; живёт с родителями — ребёнок со своим возрастом;». Тест `ai-context.spec` — обе фразы; предел `prompt-additions.spec` +188 (было +469 — стало +469 +188); отпечаток sha256 в `settings-in-texts.spec` — `f91f1e42…47f03`.
2. **`budget_max` у `search_tours`:** к описанию дописано «; несколько номеров — бюджет на все номера: назвал «на номер» — умножь на число номеров».
3. **Предел времени поиска номеров:** константа `ROOMS_SEARCH_LIMIT_MS = 150_000` (предел хода 240 с) в `ai-tools.ts`; в `#roomsSearch` перед поиском каждого следующего состава — если с начала прошло больше предела, ответ `rooms_failed`, без частичных сумм. Тест `ai-rooms-tool.spec` с подменой `Date.now`.
4. **`create_lead`, `price_changed` для одинаковых номеров:** в `pricesTold` пишутся и цена номера, и сумма (`new_total_all_rooms`); `AiLeads` и `EvalWorld.create` принимают согласие и ценой номера, и новой суммой (`rooms alike`), старая цена — снова `price_changed`. Тесты: `ai-rooms-tool.spec` (обе цены названы, не отвечены), `eval-world.spec`, `ai-leads.int-spec` (цена номера → заявка; сумма → заявка; старая цена → `price_changed`).
