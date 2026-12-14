# Этап 10, часть 101 — «Скопировать только отель»: ссылка на отель следующей строкой

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (текст для копирования в админке; список бота, цены, подбор и заявки не меняются) — только шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором.

**Источник.** Слова владельца 2026-12-14: «В поиске Туров когда мы копируем только отель надо след строкой добавлять ссылку на отель(букинг желательно)».

**Откуда код.** Текст написан сразу с полным кодом по `main` `06ace369` (последняя часть в `main` — 100); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `06ace369`), задача за задачей скриптом частей 73–100 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу.

## Что выяснено (код `main` `06ace369`)

1. **Путь кнопки** (часть 73): «Скопировать только отель» (окно варианта), «Скопировать только отель: {{name}}» (строка варианта), «Скопировать только отели» (плашка подборки) → `CopyTextButton` с `hotelsOnly` → `POST /api/offers/client-text` (`search.controller.ts`, `OfferClientText.text`) или у сохранённого тура `POST /api/favourites/tours/client-text` (`favourites.controller.ts`, `OfferClientText.textOf` — живое предложение или снимок части 63) → `offerListText(..., hotelsOnly: true)` (`ai/offer-list.ts`, kind `hotels`).
2. **Почему ссылки нет.** `OfferClientText.textOf` при `hotelsOnly` ссылки не читает (`const links = hotelsOnly ? undefined : await this.links.linksFor(listed);`, `offer-client-text.ts`, стр. 95–96), а `offerListText` в блоках «только отель» её не пишет (`if (input.kind === 'hotels' && !only)`, `offer-list.ts`, стр. 913–917) — так решила часть 73 («в сообщении менеджера на фото ссылки нет», её решение 3).
3. **Как ссылка оформлена в обычном списке** (бот в WhatsApp и «Скопировать шаблон»): в блоке отеля kind `hotels` — последней строкой блока, после цены и строки «в том числе обязательная доплата …», просто адрес без значка (`customerLink`: только `https://`, без query и якоря — метки Booking из присланной ссылки отрезаются), стр. 913–917. Значок `🔗` — только у короткого списка Instagram (`instagramList`, `LINK_MARK`, стр. 1166, 1213), списка для менеджера не касается. У списка вариантов одного отеля (kind `variants`) ссылка одна — под названием в шапке (стр. 795–799, 968–971); «только отель» бывает только у kind `hotels`.
4. **Какая ссылка.** `HotelLinks.linksFor` (`hotels/hotel-links.ts`, `#resolve`, стр. 392–468): `hotel = row.bookingUrl ?? row.pageUrl ?? страница отеля из данных предложения Kompas` — Booking.com (найденная ночным поиском или заданная менеджером вручную — `setBookingUrl`, кнопка в окне отеля), иначе страница отеля у Компаса (`kompastour.com/kg/rus/country/…`), иначе `null`. Отель двух поставщиков — по представителю пары (`hotel_matches.canonicalMany`), поэтому у вариантов одного отеля разных поставщиков ссылка одна и та же.
5. **Время.** `linksFor` без `ensure` — только чтение из базы: поставщик Kompas (`findByCode`), представители пар, строки `hotel_links`, запросы поисков, при чужом поставщике — города и страны Kompas (до 4–6 запросов на всю подборку); сетевых запросов и заданий поиска ссылки нет (`#ensure` и очередь `hotel.link` — только с `ensure: true`, его зовёт окно отеля). В режиме шаблона он вызывался после `listFacts`, который ждёт рейсы и пакеты до `LIST_FLIGHTS_WAIT_MS`.
6. **Сохранённые туры** (часть 63): снимок — полный `StoredOffer` (`offerOfSnapshot`): `supplierId`, `hotelExternalId`, `raw` на месте, поэтому `linksFor` находит строку `hotel_links` и страницу Kompas и без поиска (`searches` нужен только ссылке на тур, здесь не используется). Окно сохранённого тура уже показывает ссылки тем же `HotelLinks` (`linksOf`).
7. **Подписи кнопок** («Скопировать только отель», «… : {{name}}», «Скопировать только отели», `apps/admin/src/i18n/ru.ts`, стр. 1357–1359) и подсказки о ссылке не говорят — админка не меняется.

## Решения автора

1. **Ссылка — следующей строкой под блоком отеля**, как в блоке отеля обычного списка: после цены и строки обязательной доплаты, просто адрес (`customerLink`), без значка и без подписи.
2. **Та же ссылка, что в списке:** Booking.com (найдена или задана вручную); нет — страница отеля у Компаса; нет никакой — строки нет. Выбор делает `HotelLinks.linksFor`, как для шаблона и для бота.
3. **Несколько отелей** — ссылка под каждым своим блоком. **Несколько вариантов одного отеля** (одинаковая ссылка — один отель, в том числе пара отелей двух поставщиков) — ссылка один раз, под последним блоком этого отеля в тексте (варианты идут по итоговой цене; если между ними другой отель, ссылка — под последним вариантом своего отеля). Обычный список (бот, «Скопировать шаблон») не меняется: ссылка под каждым вариантом, как было (тест).
4. **Чтение ссылок — одновременно с рейсами и пакетами** (`Promise.all` с `listFacts`) в обоих режимах: из базы, без `ensure` (без сетевых запросов и заданий поиска), поэтому время ответа копирования не растёт, а у шаблона даже не прибавляется время запросов ссылок. Текст шаблона от этого не меняется (тест).
5. **Избранное и снимки** — тем же `textOf`: ссылка находится и у тура, поиска которого уже нет (тест с `query` `undefined`).
6. Админка, контракты, список бота клиентам, Instagram — без изменений. Миграций нет.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18) — их прогоняет CI; интеграционных тестов `OfferClientText` нет (служба проверяется модульными тестами с подменой `HotelLinks`).
2. Не трогаются: `HotelLinks`, цены, подбор, список бота без `hotelsOnly`, контракты, админка, миграции. Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/101-hotel-only-link.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Ссылка на отель под блоком «только отель»

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-client-text.ts`
- Tests: `apps/api/src/ai/offer-list-hotels-only.spec.ts`, `apps/api/src/ai/offer-client-text.spec.ts`

- [ ] **Step 1: Тесты**

Тесты части 73, ожидавшие отсутствие ссылки, переписаны: образец владельца без ссылки — три строки, со ссылкой — четыре; в остальных блоках ссылка — последней строкой; `belowHead` больше не вырезает ссылки (блоки «только отель» двух разных отелей равны блокам списка бота). Новые — ссылка Booking, страница Kompas, ссылка без меток, отель без ссылки, два отеля, два варианта одного отеля (подряд и через другой отель), список бота с двумя вариантами одного отеля — ссылка под каждым, как было.

#### Файл `apps/api/src/ai/offer-list-hotels-only.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { offerCharges } from '../search/offer-charges.js';
import {
  type ListedOffer,
  type OfferListInput,
  ON_REQUEST_LINE,
  offerListText,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * «Скопировать только отель» of the «Поиск туров» page (stage 10, part 73 — the owner, 2026-12-08:
 * «рядом нужна также кнопка для копирования только именно инфо про отель без шаблонного текста
 * сверху», the photo of the manager's message in WhatsApp): the blocks of the hotels of the list of
 * the bot alone — no head, no «№»; what the list writes under a hotel by the data of the variant
 * stays. Stage 10, part 101 (the owner, 2026-12-14: «когда мы копируем только отель надо след
 * строкой добавлять ссылку на отель(букинг желательно)»): the link of the hotel is the next line
 * under its block, as in the list — once a hotel, under the last block of its variants.
 */

/** The sample of the owner: Wyndham Grand Phu Quoc, BB, SUPERIOR ROOM, 2+2(4-11,99)one exb. */
const WYNDHAM: ListedOffer = {
  id: 'wyndham',
  index: 1,
  hotelName: 'Wyndham Grand Phu Quoc Resort',
  stars: 5,
  resortName: 'Ganh Dau',
  room: 'SUPERIOR ROOM',
  meal: 'BB',
  checkIn: '2027-01-10',
  nights: 7,
  adults: 2,
  childrenAges: [5, 8],
  price: 7_696,
  currency: 'USD',
  raw: { placement: '2+2(4-11,99)one exb', tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' },
};

const SEA: ListedOffer = {
  ...WYNDHAM,
  id: 'sea',
  index: 2,
  hotelName: 'Sea Star Resort',
  stars: 4,
  resortName: 'Duong Dong',
  room: 'Deluxe',
  meal: 'HB',
  price: 5_100,
  raw: { placement: 'DBL+EXB', tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' },
};

const TITLE = 'Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)';
const ROOM = 'BB    Superior Room / один ребёнок может спать с родителями';
const WYNDHAM_LINK = 'https://www.booking.com/hotel/vn/wyndham-grand.html';
const SEA_LINK = 'https://www.booking.com/hotel/vn/sea-star.html';
/** The page of the hotel at Kompas: the link when Booking.com has none (HotelLinks). */
const KOMPAS_PAGE = 'https://kompastour.com/kg/rus/country/vietnam/phu-quoc/wyndham-grand/';

const input = (
  offers: readonly ListedOffer[],
  extra: Partial<OfferListInput> = {},
): OfferListInput => ({
  kind: 'hotels',
  offers,
  links: new Map([
    ['wyndham', WYNDHAM_LINK],
    ['sea', SEA_LINK],
  ]),
  place: 'Фукуок',
  departure: 'Алматы',
  hotelsOnly: true,
  ...extra,
});

/** The list of the bot below its head: its blocks without «№N». */
const belowHead = (full: string): string =>
  full
    .split('\n\n')
    .slice(1)
    .map((block) => block.replace(/^№\d+ /u, ''))
    .join('\n\n');

describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the three lines of the sample of the owner without a link: the hotel, the meal with the room, the price', () => {
    expect(offerListText(input([WYNDHAM], { links: new Map() }))).toBe(
      [TITLE, ROOM, '7 696 USD'].join('\n'),
    );
  });

  it('keeps the line of the required extra under the price, the link after it', () => {
    const charges = offerCharges({
      price: 7_396,
      currency: 'USD',
      rooms: [[{ name: 'Гала-ужин', price: 300, currency: 'USD', required: true }]],
      items: null,
      overNewYear: false,
    });
    const text = offerListText(
      input([{ ...WYNDHAM, price: 7_396 }], { charges: { wyndham: charges } }),
    );

    expect(text.split('\n')).toEqual([
      TITLE,
      ROOM,
      '7 696 USD',
      'в том числе обязательный новогодний ужин - 300 USD',
      WYNDHAM_LINK,
    ]);
  });

  it('writes two blocks with a blank line between: no «№», nothing of the head, the link of each under it', () => {
    const text = offerListText(input([WYNDHAM, SEA]));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        WYNDHAM_LINK,
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / один ребёнок с родителями, у остальных свои места',
        '5 100 USD',
        SEA_LINK,
      ].join('\n'),
    );
    expect(text).not.toMatch(/№|💰|👫|📆|Алматы|Scat/u);
    // The very blocks of the list of the bot.
    expect(text).toBe(belowHead(offerListText(input([WYNDHAM, SEA], { hotelsOnly: false }))));
  });

  it('writes under each what the list writes there when the variants differ: the dates, the airline', () => {
    const later: ListedOffer = {
      ...SEA,
      checkIn: '2027-01-12',
      raw: { placement: 'DBL+EXB', tour: 'VN: Фукуок из Алматы (REGULAR: Vietjet Air)' },
    };
    const text = offerListText(input([WYNDHAM, later]));

    expect(text).toBe(belowHead(offerListText(input([WYNDHAM, later], { hotelsOnly: false }))));
    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        ROOM,
        '📅 10.01.2027-17.01.2027, 8 дней / 7 ночей',
        '✈️ SCAT',
        '7 696 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain('✈️ VietJet Air, регулярный рейс');
  });

  it('writes the hotel on request and few seats under each, though the head would say them of all', () => {
    const scarce = (offer: ListedOffer): ListedOffer => ({ ...offer, flightThere: 'few' });
    const text = offerListText(
      input([scarce(WYNDHAM), scarce(SEA)], { onRequest: new Set(['wyndham', 'sea']) }),
    );

    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        ROOM,
        ON_REQUEST_LINE,
        '✈️ на рейс туда мест осталось мало',
        '7 696 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain(
      `${ON_REQUEST_LINE}\n✈️ на рейс туда мест осталось мало\n5 100 USD\n${SEA_LINK}`,
    );
  });

  it('writes a variant of rooms alike by its rooms and their sum: no head says the price of one room', () => {
    const rooms = (offer: ListedOffer, price: number): ListedOffer => ({
      ...offer,
      adults: 4,
      childrenAges: [],
      price,
      raw: {
        ...offer.raw,
        // The same room twice: rooms alike (stage 10, part 18).
        [ROOMS_RAW_KEY]: [1, 2].map(() => ({
          offerId: `${offer.id}-room`,
          adults: 2,
          childrenAges: [],
          room: offer.room,
          meal: offer.meal,
          price: price / 2,
          currency: 'USD',
          priceKgs: null,
        })),
      },
    });
    const full = offerListText(
      input([rooms(WYNDHAM, 8_000), rooms(SEA, 6_000)], { hotelsOnly: false }),
    );
    const text = offerListText(input([rooms(WYNDHAM, 8_000), rooms(SEA, 6_000)]));

    expect(full).toContain('Номеров нужно: 2');
    expect(text.split('\n\n')[0]).toBe(
      [
        TITLE,
        '🛏 2 взрослых: Superior Room, BB - 4 000 USD',
        '🛏 2 взрослых: Superior Room, BB - 4 000 USD',
        'Всего за 2 номера: 8 000 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
  });

  it('is the whole list of a list that is not of hotels', () => {
    const variants = input([WYNDHAM, { ...WYNDHAM, id: 'w2', index: 2, room: 'Deluxe' }], {
      kind: 'variants',
    });

    expect(offerListText(variants)).toBe(offerListText({ ...variants, hotelsOnly: false }));
  });
});

describe('the link of the hotel under its block (stage 10, part 101)', () => {
  it('is the next line under the block of the sample of the owner: the link of Booking.com', () => {
    expect(offerListText(input([WYNDHAM]))).toBe(
      [TITLE, ROOM, '7 696 USD', WYNDHAM_LINK].join('\n'),
    );
  });

  it('is the page at Kompas when the hotel has no link of Booking.com', () => {
    const text = offerListText(input([WYNDHAM], { links: new Map([['wyndham', KOMPAS_PAGE]]) }));

    expect(text).toBe([TITLE, ROOM, '7 696 USD', KOMPAS_PAGE].join('\n'));
  });

  it('is written as the customer gets it: no query and no fragment of a shared link', () => {
    const shared = `${WYNDHAM_LINK}?aid=304142&label=gen173nr#availability`;

    expect(
      offerListText(input([WYNDHAM], { links: new Map([['wyndham', shared]]) })).split('\n')[3],
    ).toBe(WYNDHAM_LINK);
  });

  it('is no line at all when the hotel has no link: not under one of two hotels', () => {
    const text = offerListText(input([WYNDHAM, SEA], { links: new Map([['sea', SEA_LINK]]) }));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / один ребёнок с родителями, у остальных свои места',
        '5 100 USD',
        SEA_LINK,
      ].join('\n'),
    );
  });

  it('is once under two variants of one hotel: under the last of them', () => {
    const deluxe: ListedOffer = { ...WYNDHAM, id: 'wyndham-deluxe', index: 2, room: 'Deluxe' };
    const links = new Map([
      ['wyndham', WYNDHAM_LINK],
      ['wyndham-deluxe', WYNDHAM_LINK],
    ]);
    const text = offerListText(input([WYNDHAM, { ...deluxe, price: 8_100 }], { links }));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        TITLE,
        'BB    Deluxe / один ребёнок может спать с родителями',
        '8 100 USD',
        WYNDHAM_LINK,
      ].join('\n'),
    );
    expect(text.split(WYNDHAM_LINK)).toHaveLength(2);
    // The list of the bot is as it was: the link under each of them.
    const full = offerListText(
      input([WYNDHAM, { ...deluxe, price: 8_100 }], { links, hotelsOnly: false }),
    );
    expect(full.split(WYNDHAM_LINK)).toHaveLength(3);
  });

  it('is once a hotel when its variants are apart by their prices: under its last block', () => {
    const dear: ListedOffer = { ...WYNDHAM, id: 'wyndham-dear', index: 3, price: 9_000 };
    const links = new Map([
      ['wyndham', WYNDHAM_LINK],
      ['sea', SEA_LINK],
      ['wyndham-dear', WYNDHAM_LINK],
    ]);
    const blocks = offerListText(input([WYNDHAM, SEA, dear], { links })).split('\n\n');

    expect(blocks.map((block) => block.split('\n').at(-1))).toEqual([
      '7 696 USD',
      SEA_LINK,
      WYNDHAM_LINK,
    ]);
  });
});
```

#### Правка `apps/api/src/ai/offer-client-text.spec.ts`

Подмена служб пишет порядок вызовов (`calls`): чтение рейсов (`facts` … `facts read`) и ссылок (`links N`, с `ensure` — `links N ensure`).

Было:

```ts
function service(
  offers: readonly StoredOffer[],
  facts: ListFacts = { groups: [], items: new Map() },
  links: ReadonlyMap<string, string | null> = new Map(),
) {
```

Стало:

```ts
function service(
  offers: readonly StoredOffer[],
  facts: ListFacts = { groups: [], items: new Map() },
  links: ReadonlyMap<string, string | null> = new Map(),
  calls: string[] = [],
) {
```

#### Правка `apps/api/src/ai/offer-client-text.spec.ts`

Было:

```ts
    { listFacts: () => Promise.resolve(facts) },
    {
      linksFor: (list) =>
        Promise.resolve(
          new Map(
            list.map((offer) => [offer.id, { hotel: links.get(offer.id) ?? null, tour: null }]),
          ),
        ),
    },
```

Стало:

```ts
    {
      listFacts: async () => {
        calls.push('facts');
        await Promise.resolve();
        calls.push('facts read');
        return facts;
      },
    },
    {
      linksFor: (list, options) => {
        calls.push(`links ${list.length}${options?.ensure === true ? ' ensure' : ''}`);
        return Promise.resolve(
          new Map(
            list.map((offer) => [offer.id, { hotel: links.get(offer.id) ?? null, tour: null }]),
          ),
        );
      },
    },
```

#### Правка `apps/api/src/ai/offer-client-text.spec.ts`

Было:

```ts
describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the block of the hotel of the variant of the list of the bot: no head, no number, no link', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11');
    const link = 'https://www.booking.com/hotel/vn/cuu-long.html';
    const text = (await service([one], undefined, new Map([[one.id, link]])).text([one.id], true))!;

    expect(text).toBe(botList([one], { hotelsOnly: true }));
    expect(text.split('\n')).toHaveLength(3);
    expect(text.startsWith('Cuu Long Hotel Phu Quoc 3* (Фукуок)\n')).toBe(true);
    expect(text).not.toMatch(/№|booking\.com|Алматы|💰/u);
  });

  it('writes the blocks of several variants by their totals, a blank line between', async () => {
    const dear = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f12', {
      hotelName: 'TTC Lotus',
      price: 1909,
      priceKgs: 167_037.5,
    });
    const cheap = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f13');
    const text = (await service([dear, cheap]).text([dear.id, cheap.id], true))!;

    expect(text).toBe(botList([cheap, dear], { hotelsOnly: true }));
    expect(text.split('\n\n')).toHaveLength(2);
    expect(text.indexOf('TTC Lotus')).toBeGreaterThan(text.indexOf('Cuu Long'));
  });

  it('writes the blocks of saved tours whose search is gone', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f14');

    await expect(service([]).textOf([one], undefined, true)).resolves.toBe(
      botList([one], { hotelsOnly: true, place: null, departure: null }),
    );
  });
});
```

Стало:

```ts
describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the block of the hotel of the variant of the list of the bot: no head, no number', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11');
    const text = (await service([one]).text([one.id], true))!;

    expect(text).toBe(botList([one], { hotelsOnly: true }));
    expect(text.split('\n')).toHaveLength(3);
    expect(text.startsWith('Cuu Long Hotel Phu Quoc 3* (Фукуок)\n')).toBe(true);
    expect(text).not.toMatch(/№|https:|Алматы|💰/u);
  });

  it('writes the blocks of several variants by their totals, a blank line between', async () => {
    const dear = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f12', {
      hotelName: 'TTC Lotus',
      price: 1909,
      priceKgs: 167_037.5,
    });
    const cheap = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f13');
    const text = (await service([dear, cheap]).text([dear.id, cheap.id], true))!;

    expect(text).toBe(botList([cheap, dear], { hotelsOnly: true }));
    expect(text.split('\n\n')).toHaveLength(2);
    expect(text.indexOf('TTC Lotus')).toBeGreaterThan(text.indexOf('Cuu Long'));
  });

  it('writes the blocks of saved tours whose search is gone', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f14');

    await expect(service([]).textOf([one], undefined, true)).resolves.toBe(
      botList([one], { hotelsOnly: true, place: null, departure: null }),
    );
  });
});

describe('the link of the hotel under its block alone (stage 10, part 101)', () => {
  const BOOKING = 'https://www.booking.com/hotel/vn/cuu-long.html';
  const LOTUS = 'https://www.booking.com/hotel/vn/ttc-lotus.html';
  const KOMPAS_PAGE = 'https://kompastour.com/kg/rus/country/vietnam/phu-quoc/cuu-long-hotel/';

  it('writes the link of Booking.com as the next line under the block', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21');
    const text = (await service([one], undefined, new Map([[one.id, BOOKING]])).text(
      [one.id],
      true,
    ))!;

    expect(text).toBe(botList([one], { hotelsOnly: true, links: new Map([[one.id, BOOKING]]) }));
    expect(text.split('\n')).toHaveLength(4);
    expect(text.split('\n')[3]).toBe(BOOKING);
    expect(text).not.toMatch(/№|Алматы|💰/u);
  });

  it('writes the page at Kompas that HotelLinks gives when Booking.com has none', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f22');
    const text = (await service([one], undefined, new Map([[one.id, KOMPAS_PAGE]])).text(
      [one.id],
      true,
    ))!;

    expect(text.split('\n').at(-1)).toBe(KOMPAS_PAGE);
  });

  it('writes no line of a hotel with no link', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f23');
    const text = (await service([one]).text([one.id], true))!;

    expect(text.split('\n')).toHaveLength(3);
    expect(text).not.toContain('https://');
  });

  it('writes the link of each of two hotels under its own block', async () => {
    const dear = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f24', {
      hotelName: 'TTC Lotus',
      hotelExternalId: '30001',
      price: 1909,
      priceKgs: 167_037.5,
    });
    const cheap = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f25');
    const links = new Map([
      [cheap.id, BOOKING],
      [dear.id, LOTUS],
    ]);
    const text = (await service([dear, cheap], undefined, links).text([dear.id, cheap.id], true))!;

    const [first, second] = text.split('\n\n');
    expect(first!.startsWith('Cuu Long Hotel Phu Quoc 3* (Фукуок)\n')).toBe(true);
    expect(first!.split('\n').at(-1)).toBe(BOOKING);
    expect(second!.startsWith('TTC Lotus 3* (Фукуок)\n')).toBe(true);
    expect(second!.split('\n').at(-1)).toBe(LOTUS);
  });

  it('writes the link once under two variants of one hotel', async () => {
    const superior = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f26', {
      room: 'SUPERIOR ROOM',
      price: 1400,
      priceKgs: 122_500,
    });
    const twin = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f27');
    const links = new Map([
      [twin.id, BOOKING],
      [superior.id, BOOKING],
    ]);
    const text = (await service([superior, twin], undefined, links).text(
      [superior.id, twin.id],
      true,
    ))!;

    expect(text.split(BOOKING)).toHaveLength(2);
    expect(text.endsWith(`\n${BOOKING}`)).toBe(true);
    expect(text.split('\n\n')[0]!.split('\n').at(-1)).toMatch(/USD$/u);
  });

  it('writes the link of a saved tour whose search is gone', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f28');
    const text = await service([], undefined, new Map([[one.id, BOOKING]])).textOf(
      [one],
      undefined,
      true,
    );

    expect(text.split('\n').at(-1)).toBe(BOOKING);
  });

  it('reads the links from the base alone, while the flights are read: no search of a link', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f29');
    const calls: string[] = [];
    await service([one], undefined, new Map([[one.id, BOOKING]]), calls).text([one.id], true);

    // Not after the flights and the packages: the time of the answer does not grow.
    expect(calls).toEqual(['facts', 'links 1', 'facts read']);
  });

  it('leaves the text of the template as it was: the head, the link under the hotel', async () => {
    const one = stored('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f30');
    const calls: string[] = [];
    const text = await service([one], undefined, new Map([[one.id, BOOKING]]), calls).text([
      one.id,
    ]);

    expect(text).toBe(withoutNumber(botList([one], { links: new Map([[one.id, BOOKING]]) })));
    expect(text).toContain('из Алматы');
    expect(calls).toEqual(['facts', 'links 1', 'facts read']);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/offer-list-hotels-only.spec.ts src/ai/offer-client-text.spec.ts`

Вывод при применении: `Test Files  2 failed (2)`, `Tests  18 failed | 13 passed (31)`. Падают по делу: в блоках «только отель» ссылки нет (`expected [ …(4) ] to deeply equal [ …(5) ]`, `expected [ …(3) ] to have a length of 4 but got 3`, `expected '1 276 USD' to be 'https://www.booking.com/hotel/vn/cuu-…'`); ссылки при `hotelsOnly` не читаются (`expected [ 'facts', 'facts read' ] to deeply equal [ 'facts', 'links 1', 'facts read' ]`); у шаблона ссылки читаются после рейсов (`expected [ 'facts', 'facts read', 'links 1' ] to deeply equal [ 'facts', 'links 1', 'facts read' ]`). Проходят 13: образец владельца без ссылки, части 58 и 73 без ссылок, список не отелей.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
   * no head, no number «№», no link. What the head says once of every offer (the dates, the
   * airline, what is included, the party, the line of the prices) is not written; what the list
   * writes under an offer — as it does; the hotel on request and few seats on the flight — under
   * each, though all have them; rooms alike — the rooms of each variant and their sum. A blank line
   * between the blocks.
   */
```

Стало:

```ts
   * no head, no number «№». What the head says once of every offer (the dates, the airline, what
   * is included, the party, the line of the prices) is not written; what the list writes under an
   * offer — as it does; the hotel on request and few seats on the flight — under each, though all
   * have them; rooms alike — the rooms of each variant and their sum. A blank line between the
   * blocks. The link of the hotel is the last line of its block, as in the list (stage 10, part 101
   * — the owner, 2026-12-14: «когда мы копируем только отель надо след строкой добавлять ссылку на
   * отель»), once a hotel: the variants of one hotel (the same link) — under the last of them.
   */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // Where the blocks of the offers start (stage 10, part 73: the blocks alone are what follows).
  const head = lines.length;
```

Стало:

```ts
  // Where the blocks of the offers start (stage 10, part 73: the blocks alone are what follows).
  const head = lines.length;
  // The link of the hotel of each offer, as the customer gets it (under its block).
  const hotelLinks = offers.map((offer) => customerLink(input.links.get(offer.id)));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // No link in the blocks alone (stage 10, part 73: the manager's message has none).
    if (input.kind === 'hotels' && !only) {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
```

Стало:

```ts
    // The link of the hotel, the last line of the block. In the blocks alone (stage 10, part 101:
    // «след строкой добавлять ссылку на отель») once a hotel — under the last of its variants.
    const link = hotelLinks[at] ?? null;
    if (input.kind === 'hotels' && link !== null) {
      if (!only || hotelLinks.indexOf(link, at + 1) < 0) lines.push(link);
    }
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
 * bot never part. In the order of the totals; one variant — without its number «№1». Stage 10,
 * part 73 («Скопировать только отель»): the blocks of the hotels of the same list alone
 * (`hotelsOnly`) — no head, no number, no link.
 */
```

Стало:

```ts
 * bot never part. In the order of the totals; one variant — without its number «№1». Stage 10,
 * part 73 («Скопировать только отель»): the blocks of the hotels of the same list alone
 * (`hotelsOnly`) — no head, no number; the link of the hotel under its block, once a hotel (stage
 * 10, part 101). The links are rows of the base, read while the flights are: no search of a link.
 */
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
   * blocks of their hotels alone (stage 10, part 73): no head, no number, no link.
   */
```

Стало:

```ts
   * blocks of their hotels alone (stage 10, part 73): no head, no number; the link of each hotel
   * under its block (stage 10, part 101).
   */
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
    const facts = await this.contents.listFacts(placed(stored), LIST_FLIGHTS_WAIT_MS, {
      ask: true,
    });
```

Стало:

```ts
    // The links of the hotels while the flights and the packages are read (stage 10, part 101):
    // rows of the base alone — no `ensure`, no search of a link —, so the answer is not longer.
    const [facts, links] = await Promise.all([
      this.contents.listFacts(placed(stored), LIST_FLIGHTS_WAIT_MS, { ask: true }),
      this.links.linksFor(stored),
    ]);
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
    const airlines = listAirlines(listed, flightsOf);
    // The blocks alone have no link (stage 10, part 73): none is read.
    const links = hotelsOnly ? undefined : await this.links.linksFor(listed);
```

Стало:

```ts
    const airlines = listAirlines(listed, flightsOf);
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
      links: new Map(listed.map((offer) => [offer.id, links?.get(offer.id)?.hotel ?? null])),
```

Стало:

```ts
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/api exec vitest run src/ai/offer-list-hotels-only.spec.ts src/ai/offer-client-text.spec.ts`, затем типы `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` и тесты всего списка бота и копирования: `pnpm --filter @amin/api exec vitest run src/ai/offer-list src/ai/offer-client-text src/search/search-panel src/favourites`.

Вывод при применении: два файла — `Test Files  2 passed (2)`, `Tests  31 passed (31)`; `tsc` — без ошибок; список бота и копирование (`offer-list*.spec.ts` — 8 файлов, `offer-client-text.spec.ts`, `search-panel.spec.ts`) — `Test Files  10 passed (10)`, `Tests  142 passed (142)` (у `src/favourites` модульных тестов нет, только интеграционные — `OfferClientText` они не трогают); eslint и prettier изменённых файлов — чисто.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/offer-list.ts apps/api/src/ai/offer-client-text.ts apps/api/src/ai/offer-list-hotels-only.spec.ts apps/api/src/ai/offer-client-text.spec.ts
git commit -m "feat: «Скопировать только отель» writes the link of the hotel under its block, once a hotel (stage 10, part 101)"
```

---

## Проверки

Применено один раз, коммит `e8f7a697` (код и тесты), затем этот документ.

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — без ошибок.
- `pnpm test:unit` — `Test Files  494 passed (494)`, `Tests  5045 passed | 1 skipped (5046)`.
- `pnpm build` — собран (api и admin).
- Интеграционные тесты: ни один не касается `OfferClientText`, `client-text` и `hotelsOnly` (поиск по `*.int-spec.ts`) — не запускались; полный прогон — CI.

**Пример (до → после).** Один отель (ссылка Booking с метками `?aid=…` → без меток):

```
Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)
BB    Superior Room / один ребёнок может спать с родителями
7 696 USD
https://www.booking.com/hotel/vn/wyndham-grand.html
```

До части — те же три строки без последней. Два отеля, у второго Booking-ссылки нет — страница у Компаса:

```
Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)
BB    Superior Room / один ребёнок может спать с родителями
7 696 USD
https://www.booking.com/hotel/vn/wyndham-grand.html

Sea Star Resort 4* (Duong Dong)
HB    Deluxe / один ребёнок с родителями, у остальных свои места
5 100 USD
https://kompastour.com/kg/rus/country/vietnam/phu-quoc/sea-star/
```

Два варианта одного отеля — ссылка одна, под последним:

```
Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)
BB    Superior Room / один ребёнок может спать с родителями
7 696 USD

Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)
BB    Deluxe / один ребёнок может спать с родителями
8 100 USD
https://www.booking.com/hotel/vn/wyndham-grand.html
```

**Не проверено:** кнопки в браузере на настоящей базе (какие отели уже со ссылкой Booking, какие — только со страницей Компаса); время ответа замером на сервере (по коду ссылки читаются из базы одновременно с рейсами, которые и без того ждутся до `LIST_FLIGHTS_WAIT_MS`).

**Что проверить после выкладки.** «Поиск туров» → вариант → «Скопировать только отель»: последней строкой — ссылка Booking (или страница Компаса); подборка из двух отелей — ссылка под каждым; «Избранное» → сохранённый тур → «Скопировать только отель» — со ссылкой; «Скопировать шаблон» — как раньше.
