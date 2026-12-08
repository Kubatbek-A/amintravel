# Этап 10, часть 73 — «Скопировать только отель»; размещение и кровати детей в колонке «Номер»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (интерфейс админки и текст для копирования; цены и подбор не меняются) — только шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором.

**Источник.** Решение владельца 2026-12-08: «также надо сделать след. в поиске туров когда копирую шаблон там копируется вся информация вместе основным базовым информацией. рядом нужна также кнопка для копирования только именно инфо про отель без шаблонного текста сверху как здесь на фото. Также в результатах поиска туров в таблице со всеми списками в колонке номер показывать инфо по доп кроватям для детей». На фото — сообщение менеджера клиенту в WhatsApp:

```
Wyndham Grand Phu Quoc Resort 5* (Ganh Dau)
BB SUPERIOR ROOM / 2+2(4-11,99)one exb
7 696 USD
```

**Откуда код.** Текст написан сразу с полным кодом по `main` `7fca344`; код отдельно не собирался. План применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `7fca344`, задана координатором вместо `stage-10-part-73`). `apply-step.mjs` в среде нет — применено скриптом того же смысла, что в частях 65 и 67 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`; в этой среде его не было — написан заново по описанию части 65): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в шагах и в конце плана.

## Что выяснено (код `main` `7fca344`)

1. **«Скопировать шаблон»** (часть 58): `CopyTextButton` (`apps/admin/src/search/copy-button.tsx`) → `useClientText` (`use-search.ts`) → `getClientText` (`api/search.ts`) → `POST /api/offers/client-text` (`search.controller.ts`) или, у сохранённого тура, `POST /api/favourites/tours/client-text` (`favourites.controller.ts`, часть 63; база запроса — `useOfferSource`) → `OfferClientText.text`/`textOf` (`ai/offer-client-text.ts`) → `offerListText` (`ai/offer-list.ts`, kind `hotels`) — тот же код, что список бота; один вариант — без «№1» (`withoutNumber`).
2. **Где кнопка** — три места на один вариант или подборку: окно варианта (`offer-details.tsx`, «Скопировать шаблон», с проверкой старой цены `before={fresh}`), строка варианта (`hotel-card.tsx`: таблица на широком экране и карточка-строка на телефоне, значок `compact` «Скопировать шаблон: {{name}}»), плашка «В подборке: N» (`search-results.tsx`, «Скопировать подборку»). Страница «Избранное» своей кнопки не имеет — сохранённый тур открывается тем же окном.
3. **Блок отеля** в `offerListText` (kind `hotels`) после шапки и пустой строки: `№N Название 5* (курорт)`, строка «питание    номер / размещение» (или строки номеров варианта нескольких номеров), под ними по данным варианта — прилёт в другой город, «🏨 отель под запрос», мало мест на рейс и в отеле, даты и авиакомпания, если варианты в них различаются, экскурсия по названию, если шапка её не называет, цена (итог с обязательными доплатами), «в том числе обязательная доплата …», ссылка отеля. Что одинаково у всех (даты, авиакомпания, «В стоимость входит», состав, мало мест у всех, все под запрос), пишет шапка один раз; «номера одинаковые» (часть 18) — шапка «цена за один номер» и «Номеров нужно».
4. **Колонка «Номер, питание, состав»** таблицы вариантов (`hotel-card.tsx`, `VariantsTable`) и карточка-строка телефона (`VariantRow`): название номера, питание словами, состав. Размещения поставщика в ответе страницы (`PanelOffer`) нет — только в сведениях варианта (`OfferDetails.placement`); окно варианта пишет его в строке «Номер» (`room · placementLine(placement)`).
5. **Кровать ребёнку** у бота: `childBedForAi` (`ai/ai-format.ts`: `own`/`shared`/`unknown`/null по `childBedOf` из `search/suitable-variant.ts`, порог — настройка `search.ownBedFromAge`) и `childrenWithoutBed` (сколько детей без своего места, часть 65). Странице это не отдаётся.

## Решения автора

1. **Режим, а не новый запрос:** `hotelsOnly: true` в тело существующих `POST /api/offers/client-text` и `POST /api/favourites/tours/client-text` (контракт — необязательное поле); без него — как было.
2. **Текст делает `offerListText` с `hotelsOnly`** (kind `hotels`): шапка строится как раньше (из неё берутся общие авиакомпания, состав, экскурсии), но не возвращается — возвращается то, что после неё и пустой строки перед первым блоком; без «№», без ссылки. Строки под отелем по данным варианта — как у списка. Что шапка сказала бы один раз за все варианты, а без шапки потерялось бы, хотя это сведения о самом варианте, — пишется под каждым: «🏨 отель под запрос» (когда под запросом все) и мало мест на рейс (когда мало у всех). «Номера одинаковые» (часть 18) без шапки не объяснить — вариант пишется строками своих номеров и суммой, как вариант нескольких номеров. Общие даты, авиакомпания, «В стоимость входит», состав, строка цен — шаблон, не пишутся.
3. **Ссылки отеля при `hotelsOnly` не читаются** (`HotelLinks.linksFor` не вызывается) — в тексте их нет.
4. **Кнопки:** `CopyTextButton` с `hotelsOnly` — у каждой своё состояние «Скопировано»/ошибка (свой экземпляр); значок «только отель» — `IconHotelService` (шаблон — `IconCopy`), подсказка — подпись. Подписи: «Скопировать только отель» (окно), «Скопировать только отель: {{name}}» (строка), «Скопировать только отели» (плашка подборки; при разном составе — то же объяснение вместо обеих кнопок).
5. **Поля ответа страницы:** `PanelOffer.placement` (размещение как пришло, обрезанное по краям; пустое — null) и `PanelOffer.childBed` (`{ bed: 'own' | 'shared', children }` или null) — заполняет сервер (`panelChildBedOf`: `childBedForAi` и `childrenWithoutBed` с настройкой `search.ownBedFromAge`, как у бота); `unknown` и «ни одному ребёнку не нужна кровать» — null. Поля обязательные: страница и сервер выкладываются вместе.
6. **Пометка:** `own` — «у ребёнка своё место» (одному ребёнку нужна кровать) / «у детей свои места»; `shared` — «ребёнок без отдельной кровати» / «дети без отдельной кровати» (число — `childrenWithoutBed`). Цвет: своё место — `SEARCH_LOOK.color.good`, без кровати — `warning`.
7. **Размещение под номером** мелким серым текстом с переносом в любом месте (`overflowWrap: anywhere`) — и с детьми, и без; не пишется, если название номера уже содержит его (`STANDARD DBL` / `DBL`, без учёта регистра). То же в карточке-строке телефона.
8. **Окно варианта** не меняется в части размещения: в строке «Номер» оно уже есть (`room · placementLine`), пометки о кровати там нет — в ответе сведений варианта (`OfferDetails`) поля нет; в «Переносы».

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), eslint и prettier по изменённым файлам, тесты затронутых файлов. В конце (задача 3) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, `RETURNING old`, см. часть 65) — не запускается.
2. Не трогаются: цены, подбор номера, `childBedOf`/`childBedForAi`/`childrenWithoutBed`, список бота без `hotelsOnly`, миграции.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/73-copy-hotel-only-beds-in-table.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Сервер — текст «только отели», размещение и кровати детей в ответе страницы

**Files:**
- Modify: `packages/contracts/src/search-panel.ts`, `packages/contracts/src/favourites.ts`, `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-client-text.ts`, `apps/api/src/search/search.controller.ts`, `apps/api/src/favourites/favourites.controller.ts`, `apps/api/src/search/search-panel.ts`
- Fixtures of the contract: `apps/admin/src/search/panel-model.spec.ts`, `apps/admin/src/pages/search-page.spec.tsx`, `apps/admin/src/pages/offer-card.spec.tsx`, `apps/admin/e2e/search-mock.ts`
- Tests: `apps/api/src/ai/offer-list-hotels-only.spec.ts` (новый), `apps/api/src/ai/offer-client-text.spec.ts`, `apps/api/src/search/search-panel.spec.ts`

- [ ] **Step 1: Тесты**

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
 * the bot alone — no head, no «№», no link; what the list writes under a hotel by the data of the
 * variant stays.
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
const ROOM = 'BB    Superior Room / 2+2(4-11,99)one exb';

const input = (
  offers: readonly ListedOffer[],
  extra: Partial<OfferListInput> = {},
): OfferListInput => ({
  kind: 'hotels',
  offers,
  links: new Map([
    ['wyndham', 'https://www.booking.com/hotel/vn/wyndham-grand.html'],
    ['sea', 'https://www.booking.com/hotel/vn/sea-star.html'],
  ]),
  place: 'Фукуок',
  departure: 'Алматы',
  hotelsOnly: true,
  ...extra,
});

/** The list of the bot below its head: its blocks without «№N» and the links. */
const belowHead = (full: string): string =>
  full
    .split('\n\n')
    .slice(1)
    .map((block) =>
      block
        .split('\n')
        .filter((line) => !line.startsWith('https://'))
        .join('\n')
        .replace(/^№\d+ /u, ''),
    )
    .join('\n\n');

describe('the blocks of the hotels alone (stage 10, part 73)', () => {
  it('is the three lines of the sample of the owner: the hotel, the meal with the room, the price', () => {
    expect(offerListText(input([WYNDHAM]))).toBe([TITLE, ROOM, '7 696 USD'].join('\n'));
  });

  it('keeps the line of the required extra under the price: four lines', () => {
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
    ]);
  });

  it('writes two blocks with a blank line between: no «№», no link, nothing of the head', () => {
    const text = offerListText(input([WYNDHAM, SEA]));

    expect(text).toBe(
      [
        TITLE,
        ROOM,
        '7 696 USD',
        '',
        'Sea Star Resort 4* (Duong Dong)',
        'HB    Deluxe / DBL+EXB',
        '5 100 USD',
      ].join('\n'),
    );
    expect(text).not.toMatch(/№|https:|💰|👫|📆|Алматы|Scat/u);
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
      [TITLE, ROOM, '📅 10.01.2027-17.01.2027, 8 дней / 7 ночей', '✈️ Scat', '7 696 USD'].join(
        '\n',
      ),
    );
    expect(text.split('\n\n')[1]).toContain('✈️ Vietjet Air, регулярный рейс');
  });

  it('writes the hotel on request and few seats under each, though the head would say them of all', () => {
    const scarce = (offer: ListedOffer): ListedOffer => ({ ...offer, flightThere: 'few' });
    const text = offerListText(
      input([scarce(WYNDHAM), scarce(SEA)], { onRequest: new Set(['wyndham', 'sea']) }),
    );

    expect(text.split('\n\n')[0]).toBe(
      [TITLE, ROOM, ON_REQUEST_LINE, '✈️ на рейс туда мест осталось мало', '7 696 USD'].join('\n'),
    );
    expect(text.split('\n\n')[1]).toContain(
      `${ON_REQUEST_LINE}\n✈️ на рейс туда мест осталось мало\n5 100 USD`,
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
```

#### Правка `apps/api/src/ai/offer-client-text.spec.ts`

Было:

```ts
  it('answers nothing of an offer that is not there', async () => {
    await expect(service([]).text(['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f09'])).resolves.toBe(
      undefined,
    );
  });
});
```

Стало:

```ts
  it('answers nothing of an offer that is not there', async () => {
    await expect(service([]).text(['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f09'])).resolves.toBe(
      undefined,
    );
  });
});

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

#### Правка `apps/api/src/search/search-panel.spec.ts`

Было:

```ts
import {
  isHttps,
  offerHotelKey,
  panelChargesOf,
  panelHotelsOf,
  panelOfferOf,
  refOfKey,
  shortDescription,
} from './search-panel.js';
```

Стало:

```ts
import {
  isHttps,
  offerHotelKey,
  panelChargesOf,
  panelChildBedOf,
  panelHotelsOf,
  panelOfferOf,
  refOfKey,
  shortDescription,
} from './search-panel.js';
```

#### Правка `apps/api/src/search/search-panel.spec.ts`

Было:

```ts
    expect(cut.length).toBeLessThanOrEqual(SEARCH_PANEL_DESCRIPTION_MAX + 1);
    expect(cut).toMatch(/слово…$/u);
  });
});
```

Стало:

```ts
    expect(cut.length).toBeLessThanOrEqual(SEARCH_PANEL_DESCRIPTION_MAX + 1);
    expect(cut).toMatch(/слово…$/u);
  });
});

describe('the placement and the beds of the children of a variant (stage 10, part 73)', () => {
  const family = (placement: string | undefined, childrenAges: number[]) =>
    panelOfferOf(
      offer(1, { childrenAges, raw: placement === undefined ? {} : { placement } }),
      undefined,
    );

  it('carries the placement as the supplier sent it', () => {
    expect(family('2+2(4-11,99)one exb', [5, 8]).placement).toBe('2+2(4-11,99)one exb');
    expect(family('  DBL ', []).placement).toBe('DBL');
    expect(family('', []).placement).toBeNull();
    expect(family(undefined, []).placement).toBeNull();
  });

  it('tells how the children sleep as the bot reads the placement', () => {
    expect(family('3+1(2-8,99)no exb', [5, 8]).childBed).toEqual({ bed: 'shared', children: 1 });
    expect(family('2+2(2-11,99)E-BED(2-11,99)NO E-BED', [5, 8]).childBed).toEqual({
      bed: 'shared',
      children: 1,
    });
    expect(family('2+2(2-5,99)(6-11,99) No EXB', [7, 9]).childBed).toEqual({
      bed: 'shared',
      children: 2,
    });
    expect(family('2+1(2-11,99)E-BED', [5]).childBed).toEqual({ bed: 'own', children: 1 });
    expect(family('2+2(4-11,99)one exb', [5, 8]).childBed).toEqual({ bed: 'own', children: 2 });
  });

  it('says nothing when the placement does not tell or no child needs a bed', () => {
    expect(family('2+2(2-11,99)(2-11,99)', [5, 8]).childBed).toBeNull();
    expect(family(undefined, [5]).childBed).toBeNull();
    expect(family('DBL', []).childBed).toBeNull();
    expect(family('2+1(0-1,99)', [1]).childBed).toBeNull();
  });

  it('reads the age of a bed of its own of the settings', () => {
    const party = { adults: 2, childrenAges: [5] };

    expect(panelChildBedOf('2+1(2-11,99)NO E-BED', party)).toEqual({ bed: 'shared', children: 1 });
    expect(panelChildBedOf('2+1(2-11,99)NO E-BED', party, 6)).toBeNull();
    expect(
      panelOfferOf(
        offer(1, { childrenAges: [5], raw: { placement: '2+1(2-11,99)NO E-BED' } }),
        undefined,
        6,
      ).childBed,
    ).toBeNull();
  });
});
```

Фикстуры админки с новыми обязательными полями `PanelOffer` (типы и разбор ответа по схеме):

#### Правка `apps/admin/src/search/panel-model.spec.ts`

Было:

```ts
  mealClass: 'breakfast',
  charges: null,
  ...fields,
});
```

Стало:

```ts
  mealClass: 'breakfast',
  charges: null,
  placement: null,
  childBed: null,
  ...fields,
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  mealClass: 'breakfast',
  charges: null,
  ...fields,
});
```

Стало:

```ts
  mealClass: 'breakfast',
  charges: null,
  placement: null,
  childBed: null,
  ...fields,
});
```

#### Правка `apps/admin/src/pages/offer-card.spec.tsx`

Было:

```ts
      mealClass: 'room_only',
      charges: null,
    },
```

Стало:

```ts
      mealClass: 'room_only',
      charges: null,
      placement: null,
      childBed: null,
    },
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
  extra?: number;
}

const OFFERS: OfferSeed[] = [
```

Стало:

```ts
  extra?: number;
  /** The placement of the supplier (stage 10, part 73); none — DBL, or 2ADL+1CHD with a child. */
  placement?: string;
  /** How the children sleep, as the server reads the placement (stage 10, part 73). */
  childBed?: { bed: 'own' | 'shared'; children: number };
}

const OFFERS: OfferSeed[] = [
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
    childrenAges: [5],
    flightKind: 'charter',
```

Стало:

```ts
    childrenAges: [5],
    placement: '2+1(2-11,99)NO E-BED',
    childBed: { bed: 'shared', children: 1 },
    flightKind: 'charter',
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
const hotelOf = (key: string) => HOTELS.find((hotel) => hotel.key === key)!;
```

Стало:

```ts
const hotelOf = (key: string) => HOTELS.find((hotel) => hotel.key === key)!;

/** The placement of an offer: its own, else DBL — 2ADL+1CHD with a child. */
const placementOf = (seed: OfferSeed): string =>
  seed.placement ?? ((seed.childrenAges ?? []).length > 0 ? '2ADL+1CHD' : 'DBL');
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
    mealClass: MEAL_CLASS[seed.meal] ?? null,
    charges: null,
  })),
```

Стало:

```ts
    mealClass: MEAL_CLASS[seed.meal] ?? null,
    charges: null,
    placement: placementOf(seed),
    childBed: seed.childBed ?? null,
  })),
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
    placement: (seed.childrenAges ?? []).length > 0 ? '2ADL+1CHD' : 'DBL',
```

Стало:

```ts
    placement: placementOf(seed),
```

Применение: `STEP=1 node $T/apply-plan.mjs $P 1 .`

- [ ] **Step 2: Тесты падают**

```bash
cd apps/api && pnpm exec vitest run src/ai/offer-list-hotels-only.spec.ts src/ai/offer-client-text.spec.ts src/search/search-panel.spec.ts
```

Вывод (настоящий): `Test Files  3 failed (3)`, `Tests  13 failed | 17 passed (30)` — все 13 новых: список с `hotelsOnly` пока возвращает шапку (`expected '10.01.2027-17.01.2027\nФукуок из Алма…' to be 'Wyndham Grand Phu Quoc Resort 5* (Gan…'`), текст клиента — тоже (`expected [ …(3) ] to have a length of 2 but got 3`), у варианта страницы нет `placement`/`childBed` (`expected undefined to be '2+2(4-11,99)one exb'`), `TypeError: panelChildBedOf is not a function`. Фикстуры админки с новыми полями до Step 3 проходят (лишние поля разбор пропускает).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export type PanelCharges = z.infer<typeof PanelChargesSchema>;
```

Стало:

```ts
export type PanelCharges = z.infer<typeof PanelChargesSchema>;

/**
 * How the children of an offer sleep (stage 10, part 73 — the owner, 2026-12-08: «в колонке номер
 * показывать инфо по доп кроватям для детей»), as the server reads the placement for the bot
 * (childBedForAi): `own` — each child that needs a bed has one of its own (`children` — how many need
 * one); `shared` — `children` of them have none (childrenWithoutBed).
 */
export const PanelChildBedSchema = z.object({
  bed: z.enum(['own', 'shared']),
  children: z.int().min(1),
});
export type PanelChildBed = z.infer<typeof PanelChildBedSchema>;
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
  charges: PanelChargesSchema.nullable(),
});
export type PanelOffer = z.infer<typeof PanelOfferSchema>;
```

Стало:

```ts
  charges: PanelChargesSchema.nullable(),
  /** The placement as the supplier sent it (`2+2(4-11,99)one exb`); null — none (stage 10, part 73). */
  placement: z.string().nullable(),
  /** How the children sleep in it; null — no child needs a bed, or the placement does not tell. */
  childBed: PanelChildBedSchema.nullable(),
});
export type PanelOffer = z.infer<typeof PanelOfferSchema>;
```

#### Правка `packages/contracts/src/search-panel.ts`

Было:

```ts
export const OfferClientTextRequestSchema = z.object({
  offerIds: boundedList(z.uuid(), OFFER_TEXT_MAX).pipe(z.array(z.uuid()).min(1)),
});
```

Стало:

```ts
export const OfferClientTextRequestSchema = z.object({
  offerIds: boundedList(z.uuid(), OFFER_TEXT_MAX).pipe(z.array(z.uuid()).min(1)),
  /** The blocks of the hotels alone, without the head (stage 10, part 73: «только отель»). */
  hotelsOnly: z.boolean().optional(),
});
```

#### Правка `packages/contracts/src/favourites.ts`

Было:

```ts
export const FavouriteClientTextRequestSchema = z.strictObject({
  ids: z.array(Id).min(1).max(5),
});
```

Стало:

```ts
export const FavouriteClientTextRequestSchema = z.strictObject({
  ids: z.array(Id).min(1).max(5),
  /** The blocks of the hotels alone, without the head (stage 10, part 73: «только отель»). */
  hotelsOnly: z.boolean().optional(),
});
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  language?: ListLanguage | null;
}

/** What of the list the settings say (stage 10, part 11). */
```

Стало:

```ts
  language?: ListLanguage | null;
  /**
   * The blocks of the hotels alone (stage 10, part 73 — the owner, 2026-12-08: «кнопка для
   * копирования только именно инфо про отель без шаблонного текста сверху»), of a list of hotels:
   * no head, no number «№», no link. What the head says once of every offer (the dates, the
   * airline, what is included, the party, the line of the prices) is not written; what the list
   * writes under an offer — as it does; the hotel on request and few seats on the flight — under
   * each, though all have them; rooms alike — the rooms of each variant and their sum. A blank line
   * between the blocks.
   */
  hotelsOnly?: boolean;
}

/** What of the list the settings say (stage 10, part 11). */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = input.kind === 'hotels' ? alikeRooms(offers) : undefined;
```

Стало:

```ts
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  // The blocks of the hotels alone (stage 10, part 73): the head is made, not returned.
  const only = input.hotelsOnly === true && input.kind === 'hotels';
  // Rooms alike (stage 10, part 18): the list of one room — not without the head that says it.
  const alike = input.kind === 'hotels' && !only ? alikeRooms(offers) : undefined;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const said = flightsSaid(offers, oneFlightOf(offers, airlines));
```

Стало:

```ts
  // Without the head, few seats of every offer are said under each (stage 10, part 73).
  const said = flightsSaid(offers, !only && oneFlightOf(offers, airlines));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
  // Few seats on the flight of every offer (stage 10, part 47): one line here, none under them.
  if (said.fewAll !== undefined) lines.push(words.seatsFew(said.fewAll));

  for (const [at, offer] of offers.entries()) {
```

Стало:

```ts
  // Without the head, the line under each (stage 10, part 73).
  const allOnRequest = !only && allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
  // Few seats on the flight of every offer (stage 10, part 47): one line here, none under them.
  if (said.fewAll !== undefined) lines.push(words.seatsFew(said.fewAll));
  // Where the blocks of the offers start (stage 10, part 73: the blocks alone are what follows).
  const head = lines.length;

  for (const [at, offer] of offers.entries()) {
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined ? [room] : parts.map((part) => roomPartLine(part, words, null))),
      );
```

Стало:

```ts
      // Without the head, no number «№» either (stage 10, part 73: as the manager sends it).
      lines.push(
        only ? hotelTitle(offer, texts) : `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined ? [room] : parts.map((part) => roomPartLine(part, words, null))),
      );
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
    // No link in the blocks alone (stage 10, part 73: the manager's message has none).
    if (input.kind === 'hotels' && !only) {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  // The blocks alone: after the head and the blank line before the first of them.
  return (only ? lines.slice(head + 1) : lines).join('\n');
}
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
 * the hotels on request, the texts of the settings —, so the text of the page and the list of the
 * bot never part. In the order of the totals; one variant — without its number «№1».
 */
```

Стало:

```ts
 * the hotels on request, the texts of the settings —, so the text of the page and the list of the
 * bot never part. In the order of the totals; one variant — without its number «№1». Stage 10,
 * part 73 («Скопировать только отель»): the blocks of the hotels of the same list alone
 * (`hotelsOnly`) — no head, no number, no link.
 */
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
  /**
   * The text of the offers `ids`; undefined — one of them is not there. Throws OffersDifferError when
   * they are of different parties or searches of different departures.
   */
  async text(ids: readonly string[]): Promise<string | undefined> {
```

Стало:

```ts
  /**
   * The text of the offers `ids`; undefined — one of them is not there. Throws OffersDifferError when
   * they are of different parties or searches of different departures. `hotelsOnly` — the blocks of
   * their hotels alone (stage 10, part 73).
   */
  async text(ids: readonly string[], hotelsOnly = false): Promise<string | undefined> {
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
    return this.textOf(stored, searches[0]?.query);
```

Стало:

```ts
    return this.textOf(stored, searches[0]?.query, hotelsOnly);
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
  /**
   * The text of stored offers of one party and departure, `query` — the request of their search
   * (stage 10, part 63: the snapshots of saved tours whose search is gone too).
   */
  async textOf(stored: readonly StoredOffer[], query: SearchQuery | undefined): Promise<string> {
```

Стало:

```ts
  /**
   * The text of stored offers of one party and departure, `query` — the request of their search
   * (stage 10, part 63: the snapshots of saved tours whose search is gone too); `hotelsOnly` — the
   * blocks of their hotels alone (stage 10, part 73): no head, no number, no link.
   */
  async textOf(
    stored: readonly StoredOffer[],
    query: SearchQuery | undefined,
    hotelsOnly = false,
  ): Promise<string> {
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
    const links = await this.links.linksFor(listed);
```

Стало:

```ts
    // The blocks alone have no link (stage 10, part 73): none is read.
    const links = hotelsOnly ? undefined : await this.links.linksFor(listed);
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
```

Стало:

```ts
      links: new Map(listed.map((offer) => [offer.id, links?.get(offer.id)?.hotel ?? null])),
```

#### Правка `apps/api/src/ai/offer-client-text.ts`

Было:

```ts
      language: null,
    });
    return listed.length === 1 ? withoutNumber(text) : text;
```

Стало:

```ts
      language: null,
      hotelsOnly,
    });
    // One variant — without «№1»; the blocks alone have no number at all.
    return listed.length === 1 && !hotelsOnly ? withoutNumber(text) : text;
```

#### Правка `apps/api/src/search/search.controller.ts`

Было:

```ts
   * (OfferClientText), up to about 4 s while their flights and packages are read.
   */
```

Стало:

```ts
   * (OfferClientText), up to about 4 s while their flights and packages are read; `hotelsOnly` —
   * the blocks of their hotels alone (stage 10, part 73: «Скопировать только отель»).
   */
```

#### Правка `apps/api/src/search/search.controller.ts`

Было:

```ts
      text = await this.clientText.text(body.offerIds.map((id) => id.toLowerCase()));
```

Стало:

```ts
      text = await this.clientText.text(
        body.offerIds.map((id) => id.toLowerCase()),
        body.hotelsOnly === true,
      );
```

#### Правка `apps/api/src/favourites/favourites.controller.ts`

Было:

```ts
  /** «Скопировать шаблон» of saved tours: the text of the bot, of their offers or snapshots. */
```

Стало:

```ts
  /**
   * «Скопировать шаблон» of saved tours: the text of the bot, of their offers or snapshots;
   * `hotelsOnly` — the blocks of their hotels alone (stage 10, part 73).
   */
```

#### Правка `apps/api/src/favourites/favourites.controller.ts`

Было:

```ts
    return { text: await this.clientText.textOf(offers, queries[0] ?? undefined) };
```

Стало:

```ts
    const text = await this.clientText.textOf(
      offers,
      queries[0] ?? undefined,
      body.hotelsOnly === true,
    );
    return { text };
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
  type PanelCharges,
  type PanelHotel,
```

Стало:

```ts
  type PanelCharges,
  type PanelChildBed,
  type PanelHotel,
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
import * as z from 'zod';
import type { Db } from '../db/client.js';
```

Стало:

```ts
import * as z from 'zod';
import { childBedForAi } from '../ai/ai-format.js';
import type { Db } from '../db/client.js';
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
import { type PriorityHit, PriorityHotels } from '../priority-hotels/priority-hotels.js';
```

Стало:

```ts
import { type PriorityHit, PriorityHotels } from '../priority-hotels/priority-hotels.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
import { type StoredOffer, SearchStore, toOfferSummary } from './search-store.js';
```

Стало:

```ts
import { type StoredOffer, SearchStore, toOfferSummary } from './search-store.js';
import { childrenWithoutBed, OWN_BED_FROM_AGE } from './suitable-variant.js';
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
/** An offer as the page shows it: the short fields, its hotel, flight, meal and known charges. */
export function panelOfferOf(offer: StoredOffer, links: OfferLinks | undefined): PanelOffer {
  const raw = readOfferRaw(offer.raw);
  const charges = storedCharges(offer.raw);
  return {
```

Стало:

```ts
/**
 * How the children of an offer sleep, for the column «Номер» of the page (stage 10, part 73): the
 * reading of the bot (childBedForAi, childrenWithoutBed), a child of `ownBedFrom` and older needing a
 * bed of its own (`search.ownBedFromAge`); null — no child needs one, or the placement does not tell.
 */
export function panelChildBedOf(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number = OWN_BED_FROM_AGE,
): PanelChildBed | null {
  const bed = childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom);
  if (bed === 'own') {
    return { bed, children: party.childrenAges.filter((age) => age >= ownBedFrom).length };
  }
  if (bed === 'shared') {
    return { bed, children: childrenWithoutBed(placement, party.childrenAges, ownBedFrom) };
  }
  return null;
}

/**
 * An offer as the page shows it: the short fields, its hotel, flight, meal and known charges; its
 * placement and how its children sleep (stage 10, part 73).
 */
export function panelOfferOf(
  offer: StoredOffer,
  links: OfferLinks | undefined,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): PanelOffer {
  const raw = readOfferRaw(offer.raw);
  const charges = storedCharges(offer.raw);
  const placement = raw.placement?.trim() ?? '';
  return {
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
    charges: charges === undefined ? null : panelChargesOf(charges),
  };
}
```

Стало:

```ts
    charges: charges === undefined ? null : panelChargesOf(charges),
    placement: placement === '' ? null : placement,
    childBed: panelChildBedOf(placement, offer, ownBedFrom),
  };
}
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
    @Inject(OfferContents) private readonly contents: Pick<OfferContents, 'chargesFor'>,
  ) {}
```

Стало:

```ts
    @Inject(OfferContents) private readonly contents: Pick<OfferContents, 'chargesFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
    const [links, ratings, info, agency] = await Promise.all([
      this.links.linksFor(offers),
      this.links.ratingsFor([...cheapest.values()]),
      this.#info(offers),
      this.#agency(search, offers.length > 0),
    ]);
```

Стало:

```ts
    const [links, ratings, info, agency, ownBedFrom] = await Promise.all([
      this.links.linksFor(offers),
      this.links.ratingsFor([...cheapest.values()]),
      this.#info(offers),
      this.#agency(search, offers.length > 0),
      // The age of a bed of its own, as the bot reads it (stage 10, part 73).
      settingOf(this.settings, 'search.ownBedFromAge'),
    ]);
```

#### Правка `apps/api/src/search/search-panel.ts`

Было:

```ts
      offers: offers.map((offer) => panelOfferOf(offer, links.get(offer.id))),
```

Стало:

```ts
      offers: offers.map((offer) => panelOfferOf(offer, links.get(offer.id), ownBedFrom)),
```

Применение: `STEP=3 node $T/apply-plan.mjs $P 1 .`

- [ ] **Step 4: Тесты проходят, типы, линтер**

```bash
pnpm --filter @amin/contracts build
cd apps/api && pnpm exec vitest run src/ai/offer-list-hotels-only.spec.ts src/ai/offer-client-text.spec.ts src/search/search-panel.spec.ts src/ai/offer-list.spec.ts src/ai/offer-list-beds.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin typecheck
cd apps/admin && pnpm exec vitest run src/search/panel-model.spec.ts src/pages/search-page.spec.tsx src/pages/offer-card.spec.tsx
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
```

Вывод (настоящий): сервер — `Test Files  5 passed (5)`, `Tests  74 passed (74)`; `tsc` `@amin/api` и `typecheck` `@amin/admin` — без ошибок; админка — `Test Files  3 passed (3)`, `Tests  78 passed (78)`; eslint по 14 файлам — чисто. Prettier после применения нашёл два места в тестах (`search-panel.spec.ts` — длинный вызов `panelOfferOf(…, undefined, 6)`, `offer-list-hotels-only.spec.ts` — импорт в одну строку): переписаны в виде prettier и в коде, и в тексте плана выше (Step 1), затем `All matched files use Prettier code style!`, два файла — `Tests  20 passed (20)`.

- [ ] **Step 5: Коммит**

```bash
git add packages/contracts apps/api apps/admin docs/superpowers/plans/2026-11-17-stage-10/73-copy-hotel-only-beds-in-table.md
git commit -m "feat: stage 10, part 73 — the text of the hotels alone; the placement and the beds of the children of a variant of the page"
```

---

### Task 2: Админка — кнопки «Скопировать только отель», размещение и пометка в колонке «Номер»

**Files:**
- Modify: `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/copy-button.tsx`, `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/search/hotel-card.tsx`, `apps/admin/src/search/search-results.tsx`, `apps/admin/src/search/search-words.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/e2e/search-mock.ts`
- Tests: `apps/admin/src/pages/search-page.spec.tsx`, `apps/admin/src/search/search-words.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/admin/src/search/search-words.spec.ts`

Было:

```ts
  partyLine,
  placementLine,
} from './search-words.js';
```

Стало:

```ts
  partyLine,
  placementLine,
  placementUnder,
} from './search-words.js';
```

#### Правка `apps/admin/src/search/search-words.spec.ts`

Было:

```ts
    expect(partyLine(2, [1])).toBe('2 взрослых + ребёнок 1 год');
  });
});
```

Стало:

```ts
    expect(partyLine(2, [1])).toBe('2 взрослых + ребёнок 1 год');
  });

  it('writes the placement of the supplier under the room as it came, unless the room says it (stage 10, part 73)', () => {
    expect(placementUnder('SUPERIOR ROOM', '2+2(4-11,99)one exb')).toBe('2+2(4-11,99)one exb');
    expect(placementUnder('Deluxe', ' 3+1(2-8,99)no exb ')).toBe('3+1(2-8,99)no exb');
    expect(placementUnder('STANDARD DBL', 'DBL')).toBeNull();
    expect(placementUnder('Standard dbl', 'DBL')).toBeNull();
    expect(placementUnder('Standard', '  ')).toBeNull();
    expect(placementUnder('Standard', null)).toBeNull();
  });
});
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
  it('sums up the suppliers: the best of each, «туров нет» and «не ответил» with why', async () => {
```

Стало:

```ts
  it('shows the placement of the supplier under the room and how the children sleep (stage 10, part 73)', async () => {
    const api = signedIn();
    answers(api, {
      ...PANEL,
      offers: [
        panelOffer(
          { ...LOTUS_KOMPAS, childrenAges: [5, 8] },
          {
            placement: '2+2(2-11,99)E-BED(2-11,99)NO E-BED',
            childBed: { bed: 'shared', children: 1 },
          },
        ),
        panelOffer(
          { ...LOTUS_CRYSTAL, room: 'Deluxe DBL', childrenAges: [5, 8] },
          {
            flightKind: 'regular',
            program: 'VN: Phu Quoc GDS',
            placement: 'DBL',
            childBed: { bed: 'own', children: 2 },
          },
        ),
        PANEL.offers[2]!,
      ],
    });
    const { user } = renderApp('/search');
    const card = within(await searchVietnam(user));

    await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));

    const rows = within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' }))
      .getAllByRole('row')
      .slice(1);
    const first = within(rows[0]!);
    expect(first.getByText('Superior')).toBeInTheDocument();
    expect(first.getByText('2+2(2-11,99)E-BED(2-11,99)NO E-BED')).toBeInTheDocument();
    expect(first.getByText('ребёнок без отдельной кровати')).toBeInTheDocument();
    const second = within(rows[1]!);
    expect(second.getByText('Deluxe DBL')).toBeInTheDocument();
    // The name of the room says the placement: not again under it.
    expect(second.queryByText('DBL')).toBeNull();
    expect(second.getByText('у детей свои места')).toBeInTheDocument();
  });

  it('sums up the suppliers: the best of each, «туров нет» and «не ответил» with why', async () => {
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    const TEXT = 'Фукуок из Бишкека\n\nTtc Lotus 4* (Фукуок)\n1 909 USD';
```

Стало:

```ts
    const TEXT = 'Фукуок из Бишкека\n\nTtc Lotus 4* (Фукуок)\n1 909 USD';
    // The block of the hotel alone (stage 10, part 73).
    const HOTEL = 'Ttc Lotus 4* (Фукуок)\nBB    Superior\n1 909 USD';
    /** The server's text: the blocks of the hotels alone when they are asked. */
    function texts(api: FetchMock) {
      api.on('POST', '/offers/client-text', (init) => {
        const body = JSON.parse(init.body as string) as { hotelsOnly?: boolean };
        return { status: 200, body: { text: body.hotelsOnly === true ? HOTEL : TEXT } };
      });
    }
```

#### Правка `apps/admin/src/pages/search-page.spec.tsx`

Было:

```ts
    it('opens the page of the search of the supplier with the variant, and names what to pick there', async () => {
```

Стало:

```ts
    it('copies the hotel alone of the variant by a button of its own beside the template (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      await searchVietnam(user);
      const dialog = await openWindow(user);

      await user.click(dialog.getByRole('button', { name: 'Скопировать только отель' }));

      expect(await dialog.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      // The template keeps its own button, its own state and its own text.
      await user.click(dialog.getByRole('button', { name: 'Скопировать шаблон' }));
      await waitFor(async () => expect(await copied()).toBe(TEXT));
      expect(requests(api, 'POST /api/offers/client-text')[1]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
      });
    });

    it('copies the template or the hotel alone of a row of the variants, each by its own icon (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const row = within(
        within(card.getByRole('table', { name: 'Варианты отеля Ttc Lotus' })).getAllByRole(
          'row',
        )[1]!,
      );
      expect(
        row.getByRole('button', { name: /^Скопировать шаблон: Superior/ }),
      ).toBeInTheDocument();

      await user.click(row.getByRole('button', { name: /^Скопировать только отель: Superior/ }));

      expect(await row.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      expect(
        row.getByRole('button', { name: /^Скопировать шаблон: Superior/ }),
      ).toBeInTheDocument();
    });

    it('copies the hotels alone of the variants marked «в подборку» (stage 10, part 73)', async () => {
      const api = prepared();
      texts(api);
      clipboard();
      const { user } = renderApp('/search');
      const card = within(await searchVietnam(user));
      await user.click(card.getByRole('button', { name: 'Показать варианты: Ttc Lotus' }));
      const boxes = card.getAllByRole('checkbox', { name: /^В подборку:/ });
      await user.click(boxes[1]!);
      await user.click(boxes[0]!);

      const bar = within(screen.getByRole('region', { name: 'В подборке: 2' }));
      await user.click(bar.getByRole('button', { name: 'Скопировать только отели' }));

      expect(await bar.findByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
      expect(await copied()).toBe(HOTEL);
      expect(requests(api, 'POST /api/offers/client-text')[0]?.body).toEqual({
        offerIds: [LOTUS_CRYSTAL.id, LOTUS_KOMPAS.id],
        hotelsOnly: true,
      });
      expect(bar.getByRole('button', { name: 'Скопировать подборку' })).toBeInTheDocument();
    });

    it('opens the page of the search of the supplier with the variant, and names what to pick there', async () => {
```

Применение: `STEP=1 node $T/apply-plan.mjs $P 2 .`

- [ ] **Step 2: Тесты падают**

```bash
cd apps/admin && pnpm exec vitest run src/search/search-words.spec.ts src/pages/search-page.spec.tsx
```

Вывод (настоящий): `Test Files  2 failed (2)`, `Tests  5 failed | 52 passed (57)` — все 5 новых: `TypeError: placementUnder is not a function`; `Unable to find an element with the text: 2+2(2-11,99)E-BED(2-11,99)NO E-BED`; `Unable to find an accessible element with the role "button" and name "Скопировать только отель"`, `… name /^Скопировать только отель: Superior/`, `… name "Скопировать только отели"`.

- [ ] **Step 3: Код**

#### Правка `apps/admin/src/api/search.ts`

Было:

```ts
export function getClientText(
  offerIds: readonly string[],
  base: OfferBase = 'offers',
): Promise<OfferClientTextResponse> {
  return apiRequest(`/${base}/client-text`, {
    method: 'POST',
    // A saved tour's text is asked by the ids of the saved tours (stage 10, part 63).
    body: base === 'offers' ? { offerIds } : { ids: offerIds },
```

Стало:

```ts
export function getClientText(
  offerIds: readonly string[],
  base: OfferBase = 'offers',
  hotelsOnly = false,
): Promise<OfferClientTextResponse> {
  return apiRequest(`/${base}/client-text`, {
    method: 'POST',
    // A saved tour's text is asked by the ids of the saved tours (stage 10, part 63); the blocks
    // of the hotels alone — with `hotelsOnly` (stage 10, part 73).
    body: {
      ...(base === 'offers' ? { offerIds } : { ids: offerIds }),
      ...(hotelsOnly ? { hotelsOnly } : {}),
    },
```

#### Правка `apps/admin/src/search/use-search.ts`

Было:

```ts
/** The text of variants for the customer, asked at each copy: the price may have changed. */
export function useClientText() {
  const source = useOfferSource();
  return useMutation({
    mutationFn: (offerIds: readonly string[]) =>
      getClientText(source.id === null ? offerIds : [source.id], source.base),
  });
}
```

Стало:

```ts
/**
 * The text of variants for the customer, asked at each copy: the price may have changed;
 * `hotelsOnly` — the blocks of their hotels alone (stage 10, part 73).
 */
export function useClientText(hotelsOnly = false) {
  const source = useOfferSource();
  return useMutation({
    mutationFn: (offerIds: readonly string[]) =>
      getClientText(source.id === null ? offerIds : [source.id], source.base, hotelsOnly),
  });
}
```

#### Файл `apps/admin/src/search/copy-button.tsx`

```tsx
import { SearchErrorCode } from '@amin/contracts';
import { ActionIcon, Button, Stack, Text, Tooltip } from '@mantine/core';
import { IconCheck, IconCopy, IconHotelService } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { copyText } from './copy-text.js';
import { useClientText } from './use-search.js';

/**
 * «Скопировать шаблон» (the owner, 2026-12-07): the text the bot would send of this variant, from
 * the server (the same code as the list of the bot), into the clipboard; «Скопировано» after.
 * `hotelsOnly` — «Скопировать только отель» (stage 10, part 73 — the owner, 2026-12-08): the blocks
 * of the hotels alone, without the head of the template; an icon of its own, its own state.
 */
export function CopyTextButton({
  offerIds,
  before,
  label,
  compact = false,
  hotelsOnly = false,
}: {
  offerIds: readonly string[];
  before?: () => Promise<void>;
  label: string;
  compact?: boolean;
  hotelsOnly?: boolean;
}) {
  const { t } = useTranslation();
  const text = useClientText(hotelsOnly);
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [why, setWhy] = useState<string | null>(null);
  const onClick = () => {
    setState('idle');
    setWhy(null);
    const made = (before?.() ?? Promise.resolve())
      .then(() => text.mutateAsync(offerIds))
      .then((answer) => answer.text);
    copyText(made).then(
      () => {
        setState('copied');
        setTimeout(() => setState('idle'), 2500);
      },
      (error: unknown) => {
        setState('failed');
        setWhy(
          isApiRequestError(error, SearchErrorCode.offersDiffer)
            ? t('search.copy.differ')
            : isApiRequestError(error)
              ? errorMessage(error, t)
              : t('search.copy.failed'),
        );
      },
    );
  };
  const shown = state === 'copied' ? t('search.copy.done') : label;
  // The template and the hotel alone side by side: told apart by their icons.
  const Icon = hotelsOnly ? IconHotelService : IconCopy;
  const icon =
    state === 'copied' ? <IconCheck size={16} aria-hidden /> : <Icon size={16} aria-hidden />;
  const button = compact ? (
    <Tooltip label={shown}>
      <ActionIcon
        variant="subtle"
        color={state === 'copied' ? 'teal' : 'gray'}
        aria-label={shown}
        loading={text.isPending}
        onClick={onClick}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  ) : (
    <Button
      variant="default"
      fullWidth
      leftSection={icon}
      color={state === 'copied' ? 'teal' : undefined}
      loading={text.isPending}
      onClick={onClick}
    >
      {shown}
    </Button>
  );
  return (
    <Stack gap={2}>
      {button}
      {why !== null && (
        <Text size="xs" c="red" role="alert" maw={compact ? 160 : undefined}>
          {why}
        </Text>
      )}
    </Stack>
  );
}
```

#### Правка `apps/admin/src/search/offer-details.tsx`

Было:

```tsx
          <CopyTextButton offerIds={[offer.id]} before={fresh} label={t('search.copy.one')} />
```

Стало:

```tsx
          <CopyTextButton offerIds={[offer.id]} before={fresh} label={t('search.copy.one')} />
          {/* The block of the hotel alone, without the head (stage 10, part 73). */}
          <CopyTextButton
            offerIds={[offer.id]}
            before={fresh}
            label={t('search.copy.hotelOne')}
            hotelsOnly
          />
```

#### Правка `apps/admin/src/search/search-results.tsx`

Было:

```tsx
            <Box miw={200}>
              <CopyTextButton offerIds={picked} label={t('search.copy.many')} />
            </Box>
```

Стало:

```tsx
            <>
              <Box miw={200}>
                <CopyTextButton offerIds={picked} label={t('search.copy.many')} />
              </Box>
              {/* The blocks of the hotels alone, without the head (stage 10, part 73). */}
              <Box miw={200}>
                <CopyTextButton offerIds={picked} label={t('search.copy.hotelMany')} hotelsOnly />
              </Box>
            </>
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
import { daysText, hotelTitle, mealLine, nightsText, partyLine } from './search-words.js';
```

Стало:

```tsx
import {
  daysText,
  hotelTitle,
  mealLine,
  nightsText,
  partyLine,
  placementUnder,
} from './search-words.js';
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
/** A variant as a card-row of a phone (the task, point 5): nothing scrolls to the side. */
```

Стало:

```tsx
/**
 * The placement of a variant and how its children sleep, under its room (stage 10, part 73 — the
 * owner, 2026-12-08: «в колонке номер показывать инфо по доп кроватям для детей»): the placement of
 * the supplier as it came, small and grey, unless the name of the room says it; a short mark of the
 * beds of the children as the server read it for the bot; not known — the placement alone.
 */
function RoomBeds({ offer }: { offer: PanelOffer }) {
  const { t } = useTranslation();
  const placement = placementUnder(offer.room, offer.placement);
  const bed = offer.childBed;
  return (
    <>
      {placement !== null && (
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {placement}
        </Text>
      )}
      {bed !== null && (
        <Text
          size="xs"
          fw={500}
          c={bed.bed === 'shared' ? SEARCH_LOOK.color.warning : SEARCH_LOOK.color.good}
        >
          {t(`search.panel.bed.${bed.bed}${bed.children > 1 ? 'Many' : 'One'}`)}
        </Text>
      )}
    </>
  );
}

/** A variant as a card-row of a phone (the task, point 5): nothing scrolls to the side. */
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
            <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {offer.room}
            </Text>
            <Text size="xs" c="dimmed">
              {`${mealLine(offer.meal)} · ${partyLine(offer.adults, offer.childrenAges)}`}
            </Text>
```

Стало:

```tsx
            <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {offer.room}
            </Text>
            <RoomBeds offer={offer} />
            <Text size="xs" c="dimmed">
              {`${mealLine(offer.meal)} · ${partyLine(offer.adults, offer.childrenAges)}`}
            </Text>
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
              label={t('search.copy.row', { name: view.name })}
              compact
            />
```

Стало:

```tsx
              label={t('search.copy.row', { name: view.name })}
              compact
            />
            <CopyTextButton
              offerIds={[offer.id]}
              label={t('search.copy.hotelRow', { name: view.name })}
              hotelsOnly
              compact
            />
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
                  <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                    {offer.room}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {mealLine(offer.meal)}
                  </Text>
```

Стало:

```tsx
                  <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                    {offer.room}
                  </Text>
                  <RoomBeds offer={offer} />
                  <Text size="xs" c="dimmed">
                    {mealLine(offer.meal)}
                  </Text>
```

#### Правка `apps/admin/src/search/hotel-card.tsx`

Было:

```tsx
                      label={t('search.copy.row', { name: view.name })}
                      compact
                    />
```

Стало:

```tsx
                      label={t('search.copy.row', { name: view.name })}
                      compact
                    />
                    <CopyTextButton
                      offerIds={[offer.id]}
                      label={t('search.copy.hotelRow', { name: view.name })}
                      hotelsOnly
                      compact
                    />
```

#### Правка `apps/admin/src/search/search-words.ts`

Было:

```ts
  return `${words.join(' + ')} (${code})`;
}

/** The kinds of «что входит» of a tour, in the order of the sample of the owner. */
```

Стало:

```ts
  return `${words.join(' + ')} (${code})`;
}

/**
 * The placement of the supplier under the name of a room (stage 10, part 73), as it came
 * (`2+2(4-11,99)one exb`); null — none, or the name of the room has it already (`STANDARD DBL`).
 */
export function placementUnder(room: string, placement: string | null): string | null {
  const shown = placement?.trim() ?? '';
  if (shown === '') return null;
  return room.toLowerCase().includes(shown.toLowerCase()) ? null : shown;
}

/** The kinds of «что входит» of a tour, in the order of the sample of the owner. */
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      many: 'Скопировать подборку',
      done: 'Скопировано',
```

Стало:

```ts
      many: 'Скопировать подборку',
      // The blocks of the hotels alone, without the head of the template (stage 10, part 73).
      hotelOne: 'Скопировать только отель',
      hotelRow: 'Скопировать только отель: {{name}}',
      hotelMany: 'Скопировать только отели',
      done: 'Скопировано',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      colRoom: 'Номер, питание, состав',
```

Стало:

```ts
      colRoom: 'Номер, питание, состав',
      // How the children of a variant sleep, under its room (stage 10, part 73).
      bed: {
        ownOne: 'у ребёнка своё место',
        ownMany: 'у детей свои места',
        sharedOne: 'ребёнок без отдельной кровати',
        sharedMany: 'дети без отдельной кровати',
      },
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
      if (path === '/offers/client-text' && method === 'POST') {
        return json(route, { text: CLIENT_TEXT });
      }
```

Стало:

```ts
      if (path === '/offers/client-text' && method === 'POST') {
        // «Скопировать только отель» (stage 10, part 73): the block of the hotel alone.
        const body = JSON.parse(route.request().postData() ?? '{}') as { hotelsOnly?: boolean };
        return json(route, { text: body.hotelsOnly === true ? HOTEL_TEXT : CLIENT_TEXT });
      }
```

#### Правка `apps/admin/e2e/search-mock.ts`

Было:

```ts
  'BB    TWIN BUILDING ROOM - BLOCK / DBL',
  '1 275,80 USD',
].join('\n');
```

Стало:

```ts
  'BB    TWIN BUILDING ROOM - BLOCK / DBL',
  '1 275,80 USD',
].join('\n');

/** The block of the hotel alone (stage 10, part 73): CLIENT_TEXT without its head. */
const HOTEL_TEXT = [
  'Cuu Long Hotel Phu Quoc 3* (Фукуок)',
  'BB    TWIN BUILDING ROOM - BLOCK / DBL',
  '1 275,80 USD',
].join('\n');
```

Применение: `STEP=3 node $T/apply-plan.mjs $P 2 .`

- [ ] **Step 4: Тесты проходят, типы, линтер**

```bash
cd apps/admin && pnpm exec vitest run src/search/search-words.spec.ts src/pages/search-page.spec.tsx src/pages/offer-card.spec.tsx src/search/panel-model.spec.ts
pnpm --filter @amin/admin typecheck
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
```

Вывод (настоящий): `Test Files  4 passed (4)`, `Tests  89 passed (89)`; `typecheck` `@amin/admin` — без ошибок. После применения eslint нашёл в тесте `String(init.body)` (`@typescript-eslint/no-base-to-string`) → `init.body as string`, prettier — две строки `expect(row.getByRole(… шаблон …)).toBeInTheDocument()` длиннее 100 знаков → перенесены; исправлено и в коде, и в тексте плана выше (Step 1), затем eslint и prettier по 11 файлам — чисто, те же 4 файла — `89 passed (89)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin docs/superpowers/plans/2026-11-17-stage-10/73-copy-hotel-only-beds-in-table.md
git commit -m "feat(admin): stage 10, part 73 — «Скопировать только отель»; the placement and the beds of the children under the room"
```

---

### Task 3: Документы, проверки, снимки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка 73 в «Части», «Часть 73» в «Итоги частей», строки части 73 в «Переносы»)
- Create: `docs/superpowers/plans/2026-11-17-stage-10/73-shots/*.png`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
браузер, хранение, бот и админка — следующие части | `claude/gracious-galileo-yp9a9w` |

## Итоги частей
```

Стало:

```
браузер, хранение, бот и админка — следующие части | `claude/gracious-galileo-yp9a9w` |
| 73 | `73-copy-hotel-only-beds-in-table.md` | Решение владельца 2026-12-08: «рядом нужна также кнопка для копирования только именно инфо про отель без шаблонного текста сверху», «в колонке номер показывать инфо по доп кроватям для детей». Рядом с каждой «Скопировать шаблон» (окно варианта, значок в строке таблицы и карточке телефона) — «Скопировать только отель», у подборки — «Скопировать только отели»: сервер отдаёт блоки отелей того же списка бота без шапки, без «№» и ссылок (`hotelsOnly` в `client-text` поиска и избранного). В колонке «Номер» — размещение поставщика как пришло и при детях пометка «у детей свои места» / «ребёнок (дети) без отдельной кровати» по разбору бота (`PanelOffer.placement`, `childBed`). Цены, подбор и список бота не меняются. Миграций нет | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- Проверено: см. «Выводы применения» плана.

## Переносы
```

Стало:

```
- Проверено: см. «Выводы применения» плана.

### Часть 73 — «Скопировать только отель»; размещение и кровати детей в колонке «Номер»

- Ветка `claude/determined-mendel-z48lat` от `main` `7fca344` (задана координатором), простая часть — только шаг 1; план `73-copy-hotel-only-beds-in-table.md` применён один раз, коммит на задачу. Миграций нет.
- Текст: `offerListText` с `hotelsOnly` (kind `hotels`) — то, что после шапки, без «№» и ссылок; «под запрос» и мало мест у всех — под каждым; «номера одинаковые» — строками номеров с суммой. `OfferClientText.text/textOf(…, hotelsOnly)`, ссылки не читаются; поле `hotelsOnly` в `OfferClientTextRequestSchema` и `FavouriteClientTextRequestSchema`.
- Страница: `CopyTextButton hotelsOnly` (значок `IconHotelService`, своё состояние) в окне, строке таблицы, карточке телефона и плашке подборки; `RoomBeds` под номером в таблице и на телефоне; `placementUnder`; ответ страницы — `PanelOffer.placement`, `PanelOffer.childBed` (`panelChildBedOf`: `childBedForAi` + `childrenWithoutBed`, `search.ownBedFromAge`).
- Проверено: см. «Выводы применения» плана; снимки — `73-shots/`.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 67 | После выкладки, живой диалог семьи с ребёнком: под отелями нет «👪 … без отдельной кровати»; бот сам не пишет о кровати в ответе со списком; на «а у ребёнка будет кровать?» в отеле без кровати — «без отдельной кровати»; в «вариантах этого отеля» строка «👪» под вариантом есть | Координатор после выкладки |
```

Стало:

```
| Часть 67 | После выкладки, живой диалог семьи с ребёнком: под отелями нет «👪 … без отдельной кровати»; бот сам не пишет о кровати в ответе со списком; на «а у ребёнка будет кровать?» в отеле без кровати — «без отдельной кровати»; в «вариантах этого отеля» строка «👪» под вариантом есть | Координатор после выкладки |
| Часть 73 | После выкладки, «Поиск туров» (2 взрослых + дети): у варианта в окне и в строке таблицы две кнопки — «Скопировать шаблон» и «Скопировать только отель»; второй текст — три строки (отель со звёздами и курортом, питание/номер/размещение, цена), с обязательной доплатой — четыре, без шапки, «№» и ссылки; «Скопировать только отели» у подборки — блоки через пустую строку; у сохранённого тура в «Избранном» — то же; в колонке «Номер» — размещение поставщика и пометка о кровати детей | Координатор после выкладки |
| Часть 73 | Размещение `2+2(4-11,99)one exb` (пример владельца) разбор бота (`childBedOf`) читает «у каждого ребёнка своё место» (одно место ребёнка с `exb`), хотя «one exb» для двух детей может значить одну доп. кровать на двоих — пометка в колонке «у детей свои места» | На решение владельца: менять ли разбор (это и список/подбор бота) |
| Часть 73 | В окне варианта пометки о кровати детей нет (размещение там уже есть в строке «Номер»; в `OfferDetails` поля нет) | Если попросит владелец |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
bash scripts/e2e-smoke.sh   # если поднимается база
SHOTS_DIR=docs/superpowers/plans/2026-11-17-stage-10 node apps/admin/e2e/shots.ts 73-shots search --mock --routes=<маршруты> --widths=1440,390
```

Выводы — в «Выводах применения».

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 73 — «Скопировать только отель»; the placement and the beds of the children under the room"
```

## Переносы

| Что | Куда |
| --- | --- |
| Живая проверка после выкладки (две кнопки, текст «только отель», колонка «Номер») | Координатор |
| `2+2(4-11,99)one exb` — разбор бота «своё место у каждого» | На решение владельца |
| Пометка о кровати в окне варианта | Если попросит владелец |

## Выводы применения

- Задача 1 применена один раз: `STEP=1` (тесты и фикстуры; 13 новых падают — вывод в Step 2), `STEP=3` (код). После применения prettier поправил два места в тестах — исправлены в коде и в тексте плана (Step 4). Проверка «план = дерево»: `HEAD` до задачи + шаги 1 и 3 плана во временной папке совпали с деревом побайтно (14 файлов). Коммит `aa4fa5c`.
- Задача 2 применена один раз: `STEP=1` (5 новых падают), `STEP=3`. eslint (`no-base-to-string`) и prettier (две длинные строки) — исправлены в коде и в тексте плана (Step 4). «План = дерево» — 11 файлов совпали. Коммит `09bb2df`.
- Задача 3: документы (`STEP=1`; скрипт применения научен не считать `## ` внутри блока кода концом задачи — в правке README есть строки «## Итоги частей» / «## Переносы»), затем проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  429 passed (429)`, `Tests  4409 passed | 1 skipped (4410)`;
  - `pnpm typecheck` — без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 66 chunks load without new Function()», api: Done);
  - интеграционные `search-panel.int-spec.ts`, `favourites-api.int-spec.ts`, `search.int-spec.ts` — на PostgreSQL 16 во временной папке (`/tmp/pg69`, порт 55432, `uuidv7()` в `template1`, как в части 65): `Test Files  3 passed (3)`, `Tests  71 passed (71)`; база остановлена и удалена;
  - `bash scripts/e2e-smoke.sh` (на той же базе; без `NODE_OPTIONS`/`NODE_EXTRA_CA_CERTS`/`SSL_CERT_FILE`/`NODE_PATH` среды — их не принимает проверка окружения сервера): `migrate: "applied":109`, `e2e exit: 0 4 passed`, `error lines: 0`;
  - снимки — `node apps/admin/e2e/shots.ts 73-shots search --mock --routes=…` (админка `vite --port 5273`, API — мок `search-mock.ts`): свои маршруты — `search-variants` (варианты TTC Lotus: размещение под номером, «ребёнок без отдельной кровати» у Family Suite, два значка копирования), `search-window` (окно: «Скопировать шаблон» и «Скопировать только отель»), `search-picked` (две отметки «в подборку»: «Скопировать подборку» и «Скопировать только отели»); ширины 1440 и 390 (подборка — 1440); на всех `x=0` (нет прокрутки вбок), `y=1`. Файлы — `73-shots/search-variants-1440.png`, `search-variants-390.png`, `search-window-1440.png`, `search-window-390.png`, `search-picked-1440.png`.
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде целиком падают на PostgreSQL 16 (`RETURNING old`, нужен 18 — часть 65); полный прогон — CI.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в частях 65 и 67).

> Часть писалась под номером 69 и перенумерована координатором в 73 перед слиянием: номера 69–72 заняты параллельной сессией (сообщение владельца 2026-12-08).
