# Этап 10, часть 37b — список, который пишет код, на языке клиента (кыргызский)

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет текст списка отелей (подписи), поэтому после неё — одна итоговая проверка (opus) на всю ветку `stage-10-part-37` (37a + 37b). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 6», п. 5: «Список по-кыргызски (подписи «Вылет с…», «питание», «взрослых») - их нет (список пишет код по-русски)…»; в диалоге `01a21119-…` 26.11 список всегда русский, а текст рядом — кыргызский (12:21:14, 12:34:03). Задание координатора 2026-11-28: все подписи списка — по-кыргызски, кириллицей кыргызского алфавита, разговорным языком турагента, во всех видах списка и во всех каналах; названия не переводятся; русский список — ни на знак иначе.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-37` поверх 37a (`790eca9c`): новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код ветки `790eca9c`)

1. **Список пишет один файл** — `apps/api/src/ai/offer-list.ts` (`offerListText` — гостиницы и варианты отеля, `hotelDatesText` — даты отеля, `instagramHotels` — блоки Instagram; варианты и даты в Instagram — тот же `offerListText`, нарезанный `listUnits`/`packUnits`). Русские слова разбросаны по нему: шапка (`fromCity`, «Вылет с … по …», «, вылет …», «Вылет …»), `mealWords` (из настройки `ai.mealWords`), `MEALS_DIFFER`, `nightsWords`, `partyWords`, «цена за один номер на …» (`roomForWords`), «Номеров нужно», «Всего за … номера», строка цен (настройка `ai.listPriceLine`), `ON_REQUEST_LINE`/`ON_REQUEST_ALL_LINE` (`HOTEL_ON_REQUEST` из `ai-format.ts`), `beachLineText` («1-я линия»), «🕐 вылет … в …», «вылет 00:30», «N ночей», Instagram «2 взр. + 1 реб.», «номер Deluxe», `INSTAGRAM_LIST_QUESTION`, строка выбора для семьи (`choiceLine`: `familyRoomWords`, «у ребёнка своё спальное место», `CHEAPER_WORDS`, «дешевле …»). Строки «входит» — `list-includes.ts` (`includesLine`, `allIncludeLine`), их слова («перелёт», «групповой трансфер», …) — `includesWords` до списка; «✈️ прилёт в Шарджу» — `arrivalWords` (`arrival.ts`), строку под вариантом собирает `ai-tools.ts`.
2. **Пометок «чартер/регулярный» и «поставщик ответил не полностью» в тексте списка нет**: это поля ответа модели (`regular_flight`, `partial`), список их не пишет (у регулярного рейса только нет времени вылета). Вопроса после списка в WhatsApp нет — только `INSTAGRAM_LIST_QUESTION` в Instagram.
3. **Язык хода коду известен**: `ToolContext.language` (`'ru' | 'ky' | null`, `AiTurn` передаёт `context.language` из `languageOf`, 37a). Списки строят: `#showList` (`search_tours` и `choose_offers` — через `ListSetup`, его собирают два места), `get_hotel_variants` и `find_hotel_tours` (прямо из `context`); `#withLinks` пересобирает список тем же входом.
4. **Код, который читает текст списка.** `listUnits` режет по «№» и пустым строкам, `packUnits`/`packParts`/`fitHotels` — по байтам, `AFTER_MARK` читает название тура поставщика (не список), `listedChoiceLine` ищет строку выбора в блоке «№n» — ей нужен тот же язык, что у списка. `PRICE_DISCLAIMER = /актуальн/iu` (`ai-context.ts`) ищет оговорку о цене в сообщениях AI, в том числе в самом списке (строка цен «цены актуальны…»): кыргызская строка цен без «актуальн» оставила бы модель повторять оговорку. Проверки eval читают список по «№n», ссылкам, тире, латинице (`kyrgyzViolations` — по ответу) и по шаблонам сценариев (`listed` — русские шаблоны у русских сценариев) — от языка не зависят.
5. **Правил «список всегда по-русски» нет** ни в `AI_RULES`, ни в описаниях инструментов, ни в активных текстах (`system.*`): поиск по «список … русск» — пусто. `LIST_ASKS` (Instagram) цитирует русский вопрос списка — это сведение для модели, оно остаётся верным по смыслу. Миграция 0078 не нужна.
6. Ни одна настройка не держит кыргызских слов: `ai.mealWords` и `ai.listPriceLine` — русские тексты владельца.

## Решения автора

1. **Словарь подписей по языку.** Новый файл `apps/api/src/ai/list-words.ts`: тип `ListWords` (все подписи списка — строки и функции), `ChoiceWords` (строка выбора для семьи) и кыргызский словарь `KY_LIST_WORDS`. Русский словарь `RU_LIST_WORDS` — в `offer-list.ts` и собран из прежних функций и строк (`fromCity`, `mealWords`, `nightsWords`, `partyWords`, `roomForWords`, `ON_REQUEST_LINE`, `beachLineText`, `includesLine`, …) — каждая русская строка осталась там, где была, а места сборки списка берут слова у `listWordsOf(input.language)`. Так русский текст не может разойтись с прежним, а все существующие тесты списка проходят без правок. Экспортируемые русские функции (`partyWords`, `fromCity`, … — ими пользуются заявка и сообщения модели) не меняются.
2. **Язык списка** — `OfferListInput.language` (`ListLanguage = 'ru' | 'ky'`); `'ky'` — кыргызские подписи, `null`/нет — русские. `ai-tools.ts` передаёт `context.language` во все четыре списка (через `ListSetup.language` для `#showList`), `listedChoiceLine` получает тот же язык. Язык каждого хода свой: русское сообщение после кыргызского (37a) — русский список.
3. **Что не переводится.** Названия отелей, курортов (и имена мест из настройки `search.directionNames`), стран и направлений шапки, авиакомпаний, номеров, размещений, коды питания в строке варианта («BB    Deluxe…»), даты, цены, ссылки. Класс перелёта («эконом», «бизнес») — те же слова (так их говорят по-кыргызски). «номер», «отель», «трансфер», «экскурсия», «вилла», «люкс», «менеджер», «рейс» — как в правилах `STYLE_KYRGYZ`: слова, которые в разговоре говорят по-русски.
4. **Город вылета.** Кыргызская форма — только для известных городов (`KY_FROM`: Бишкек → «Бишкектен», Алматы и Алма-Ата → «Алматыдан», Ош → «Оштон», Астана → «Астанадан», Ташкент → «Ташкенттен», Москва → «Москвадан») и всегда со словом «учуу»: «Хайнань, Бишкектен учуу». Другой город — без аффикса: «учуу: Новосибирск» (в начале строки — «Учуу: …»). Направление шапки не склоняется: «Хайнань, Бишкектен учуу» вместо русского «Хайнань из Бишкека».
5. **Прилёт в другой город** — по-кыргызски «✈️ конуу: Шарджа» (имя города без аффикса — `arrivalListWords` в `arrival.ts`); модель по-прежнему получает русское `arrival` («прилёт в Шарджу»).
6. **Питание и строка цен.** Настройки `ai.mealWords` и `ai.listPriceLine` — русские тексты владельца; кыргызский список берёт свои слова из кода (`KY_MEALS` по тем же кодам; неизвестный код — «тамак: Soft All»; строка цен — «💰 баалар эсептелген учурга карата актуалдуу»). Настроек для кыргызских слов не добавляю (контракт и админка не меняются); если владелец захочет править их сам — отдельная часть. `PRICE_DISCLAIMER` — `/актуальн|актуалдуу/iu`: кыргызская строка цен тоже считается сказанной оговоркой.
7. **Состав** по-кыргызски не склоняется по числу: «2 чоң киши, 1 бала (7 жаш)», «1 чоң киши, 2 бала (1 жашка чейин жана 4 жаш)», «2 чоң киши, 3 бала (3, 5 жана 11 жаш)»; ночи — «9 күн / 8 түн», «7 түн».
8. **Миграции нет**: правил о русском списке нет (п. 5 «Что выяснено»); `LIST_ASKS` не меняю.
9. **Eval**: сценарий ky-10 — клиент пишет по-кыргызски, список с кыргызскими подписями («чоң киши», «түн», «актуалдуу») и без русских («взрослых», «ночей», «актуальны»). Сценариев 171, предел 180.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Русский список не меняется ни на знак: существующие тесты `offer-list*.spec.ts`, `ai-tools.spec.ts`, `ai-hotel-*-tool.spec.ts` проходят без правок.
4. Миграций, контракта и админки часть не меняет.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/37b-list-in-kyrgyz.md`, рабочая папка — корень ветки.

---

### Task 1: Словарь подписей и кыргызский список

**Files:**
- Create: `apps/api/src/ai/list-words.ts`, `apps/api/src/ai/offer-list-kyrgyz.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts` (`OfferListInput.language`, `RU_LIST_WORDS`, `listWordsOf`, подписи из словаря, `choiceLine`/`listedChoiceLine` со словами)
- Test: `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/offer-list-instagram.spec.ts`, `apps/api/src/ai/offer-list-includes.spec.ts` (без правок)

- [ ] **Step 1: Тест**

Создайте `apps/api/src/ai/offer-list-kyrgyz.spec.ts`:

```ts
import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { KY_LIST_QUESTION, KY_PRICE_LINE } from './list-words.js';
import {
  choiceLine,
  type ListedOffer,
  listedChoiceLine,
  listWordsOf,
  offerList,
  offerListText,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * The list the code writes in the language of the turn (stage 10, part 37b: the task of 26.11,
 * task 6, point 5 — a customer writing in Kyrgyz got the list in Russian): the words of the list in
 * Kyrgyz, the names of the hotels, the rooms, the airlines and the places as they are.
 */

/** An offer of a list: the owner's case of 2026-10-28 (Хайнань from Алматы) unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'ssaw',
  index: 1,
  hotelName: 'SSAW Boutique Hotel',
  stars: 4,
  resortName: 'Дадунхай',
  room: 'Deluxe Twin bed Room',
  meal: 'BB',
  checkIn: '2026-12-28',
  nights: 8,
  adults: 2,
  childrenAges: [7],
  price: 4_212,
  currency: 'USD',
  raw: {
    tour: 'HN: Санья из Алматы (BLOCK: Air Astana)',
    placement: 'DBL+EXB',
    checkOut: '2027-01-05',
    hotelNights: 8,
    flightClass: 'ECONOM',
  },
  ...extra,
});
const TIANZE = offer({
  id: 'tianze',
  index: 2,
  hotelName: 'TIANZE BEACH RESORT*',
  resortName: 'Санья бэй',
  room: 'POOL VIEW GARDEN ROOM',
  price: 4_209.4,
});
const LINKS = new Map([
  ['ssaw', 'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html?aid=304142&label=share'],
  ['tianze', 'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/#photos'],
]);
const BED: OfferChoice = {
  why: ['child_bed'],
  childBed: 'yes',
  familyRoom: null,
  minuses: [],
  cheaper: {
    room: 'Deluxe Twin bed Room',
    placement: '2+1(0-9,99)NO E-BED',
    meal: 'BB',
    price: 4_051.4,
    currency: 'USD',
    priceKgs: 354_497,
  },
  variants: 9,
};
/** The Russian words a Kyrgyz list must not have. */
const RUSSIAN_WORDS =
  /взросл|ребён|детей|ноч|дней|питани|вылет|входит|цены|Всего|Номеров|под запрос/u;

describe('the list in Kyrgyz (stage 10, part 37b)', () => {
  it('writes the head and the hotels in Kyrgyz, the names and the codes of the supplier as they are', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    };

    const text = offerListText({ ...input, language: 'ky' });

    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань, Алматыдан учуу',
        '✈️ Air Astana, эконом',
        '🍽️ эртең мененки тамак',
        '📆 9 күн / 8 түн',
        '👫 2 чоң киши, 1 бала (7 жаш)',
        KY_PRICE_LINE,
        '',
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '4 212 USD',
        'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html',
        '',
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '4 209 USD',
        'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/',
      ].join('\n'),
    );
    expect(KY_PRICE_LINE).toBe('💰 баалар эсептелген учурга карата актуалдуу');
    expect(text).not.toMatch(RUSSIAN_WORDS);
    // Russian — the list of before, whatever the language not Kyrgyz.
    expect(offerListText({ ...input, language: 'ru' })).toBe(offerListText(input));
    expect(offerListText({ ...input, language: null })).toBe(offerListText(input));
    expect(offerListText(input)).toContain('\nХайнань из Алматы\n');
  });

  it('moves the dates and the nights to the lines of the offers, the meals differ — in Kyrgyz', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [
        offer({
          checkIn: '2026-11-15',
          nights: 6,
          meal: 'AI',
          raw: { tour: 'TR: Анталья из Бишкека', hotelNights: 5 },
        }),
        offer({ id: 'b', index: 2, checkIn: '2026-11-20', nights: 7, meal: 'HB', raw: {} }),
      ],
      links: new Map(),
      place: 'Турция',
      departure: 'Бишкек',
      language: 'ky',
    });

    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      'Учуу күндөрү: 15.11.2026 - 20.11.2026',
      'Турция, Бишкектен учуу',
    ]);
    expect(lines).toContain('🍽️ тамак - ар бир варианттын өз сабында');
    expect(lines).toContain('📅 15.11.2026-21.11.2026, 7 күн / 6 түн (отелде 5 түн - түнкү рейс)');
    expect(lines).toContain('📅 20.11.2026-27.11.2026, 8 күн / 7 түн');
    expect(lines).toContain('AI    Deluxe Twin bed Room');
    expect(text).not.toMatch(RUSSIAN_WORDS);
  });

  it('names a city of the departure in its Kyrgyz form only when it is known, else after «учуу:»', () => {
    const head = (departure: string, place: string | null) =>
      offerListText({
        kind: 'hotels',
        offers: [offer()],
        links: new Map(),
        place,
        departure,
        language: 'ky',
      }).split('\n')[1];

    expect(head('Бишкек', null)).toBe('Бишкектен учуу');
    expect(head('ош', null)).toBe('Оштон учуу');
    expect(head('Астана', 'Дубай')).toBe('Дубай, Астанадан учуу');
    expect(head('Новосибирск', null)).toBe('Учуу: Новосибирск');
    expect(head('Новосибирск', 'Дубай')).toBe('Дубай, учуу: Новосибирск');
  });

  it('writes the variants of one hotel in Kyrgyz', () => {
    const milana = (id: string, index: number, room: string, meal: string, placement: string) =>
      offer({
        id,
        index,
        hotelName: 'Milana Beach Resort & Spa',
        resortName: 'Фукуок',
        room,
        meal,
        checkIn: '2026-12-17',
        nights: 7,
        childrenAges: [4],
        price: index === 1 ? 2_296 : 2_355,
        raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: Vietjet Air)', placement },
      });
    const link = 'https://www.booking.com/hotel/vn/milana.html';

    const list = offerList({
      kind: 'variants',
      offers: [
        milana('v1', 1, 'GARDEN BUNGALOW', 'BB', '2 ADL + 1 CHD'),
        milana('v2', 2, 'SEA VIEW BUNGALOW', 'HB', '2 ADL + 1 CHD EXB'),
      ],
      links: new Map([
        ['v1', link],
        ['v2', link],
      ]),
      place: null,
      departure: 'Бишкек',
      language: 'ky',
    });

    expect(list).toEqual({
      kind: 'variants',
      count: 2,
      text: [
        '17.12.2026-24.12.2026',
        'Milana Beach Resort & Spa 4* (Фукуок), Бишкектен учуу',
        link,
        '✈️ Vietjet Air',
        '🍽️ тамак - ар бир варианттын өз сабында',
        '📆 8 күн / 7 түн',
        '👫 2 чоң киши, 1 бала (4 жаш)',
        KY_PRICE_LINE,
        '',
        '№1 BB    Garden Bungalow / 2 ADL + 1 CHD',
        '2 296 USD',
        '',
        '№2 HB    Sea View Bungalow / 2 ADL + 1 CHD EXB',
        '2 355 USD',
      ].join('\n'),
    });
  });

  it('writes the dates of one hotel in Kyrgyz, and in Instagram cuts them between the dates only', () => {
    const wyndham = (
      index: number,
      checkIn: string,
      price: number,
      extra: Partial<ListedOffer> = {},
    ) =>
      offer({
        id: `wyndham-${index}`,
        index,
        hotelName: 'WYNDHAM DUBAI MARINA',
        resortName: 'Дубай',
        room: 'Standard Room',
        checkIn,
        nights: 7,
        childrenAges: [],
        price,
        raw: {
          tour: 'AE: Дубай из Бишкека (BLOCK: Flydubai)',
          placement: 'DBL',
          departureTimes: ['01:40'],
        },
        ...extra,
      });
    const input = {
      kind: 'hotel_dates' as const,
      offers: [wyndham(1, '2027-01-12', 1_250), wyndham(2, '2027-01-14', 1_190, { nights: 1 })],
      links: new Map([
        ['wyndham-1', 'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html?aid=1'],
      ]),
      place: null,
      departure: 'Бишкек',
      includes: { 'wyndham-1': ['перелёт', 'групповой трансфер'], 'wyndham-2': ['перелёт'] },
      language: 'ky' as const,
    };

    const text = offerListText(input);

    expect(text).toBe(
      [
        'Wyndham Dubai Marina 4* (Дубай), Бишкектен учуу',
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai',
        '🍽️ эртең мененки тамак',
        '🛏️ Standard Room / DBL',
        '👫 2 чоң киши',
        KY_PRICE_LINE,
        '',
        '№1 12.01, учуу 01:40 - 7 түн - 1 250 USD',
        '✅ баасына кирет: авиабилет, топтук трансфер',
        '№2 14.01, учуу 01:40 - 1 түн - 1 190 USD',
        '✅ баасына кирет: авиабилет',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!;
    expect(instagram.parts).toEqual([text]);
    expect(instagram.count).toBe(2);
  });

  it('writes the lines under an offer in Kyrgyz: the choice, the beach, on request, the time, the landing, what it includes', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer({ raw: { ...(offer().raw as object), departureTimes: ['01:40'] } }), TIANZE],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      choices: { ssaw: BED },
      beachLines: { ssaw: 1, tianze: 2 },
      onRequest: new Set(['ssaw']),
      arrivals: { tianze: 'конуу: Шарджа' },
      includes: {
        ssaw: ['перелёт', 'индивидуальный трансфер', 'страховка', 'экскурсия', 'проживание'],
      },
      language: 'ky',
    })!;

    const blocks = list.text.split('\n\n');
    expect(blocks[1]).toBe(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD',
        '🏖 1-линия',
        '🏨 отель запрос боюнча - менеджер тактап берет',
        '🕐 учуу 28.12, саат 01:40',
        '✅ баасына кирет: авиабилет, жеке трансфер, камсыздандыруу, экскурсия, отелде жашоо',
        '4 212 USD',
      ].join('\n'),
    );
    expect(blocks[2]).toBe(
      [
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '🏖 2-линия',
        '✈️ конуу: Шарджа',
        '4 209 USD',
      ].join('\n'),
    );
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
    // The line of the choice is found in the Kyrgyz list in Kyrgyz, not in Russian.
    const line = '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD';
    expect(listedChoiceLine(list, offer(), BED, undefined, 'ky')).toBe(line);
    expect(listedChoiceLine(list, offer(), BED)).toBeNull();

    const all = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: new Map(),
      place: null,
      departure: null,
      onRequest: new Set(['ssaw', 'tianze']),
      includes: { ssaw: ['перелёт'], tianze: ['перелёт'] },
      language: 'ky',
    });
    expect(all).toContain(
      `${KY_PRICE_LINE}\n🏨 отелдер запрос боюнча - орун барын менеджер тактап берет\n`,
    );
    expect(all).toContain('\n✅ Бардык варианттардын баасына кирет: авиабилет\n');
  });

  it('writes the line of a family’s choice in Kyrgyz: the room, a bed of each child, the cheaper variant', () => {
    const ky = (listed: ListedOffer, choice: OfferChoice) =>
      choiceLine(listed, choice, undefined, listWordsOf('ky').choice);

    expect(
      ky(offer({ room: 'Family Room', childrenAges: [4, 9] }), {
        ...BED,
        why: ['child_bed', 'family_room'],
        familyRoom: true,
      }),
    ).toBe(
      '👪 үй-бүлөлүк номер, ар бир балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз, жөнөкөй номерде - 4 051 USD',
    );
    expect(
      ky(offer({ room: 'Pool Villa', childrenAges: [4, 9] }), {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
      }),
    ).toBe('👪 вилла · арзаныраак: жөнөкөй номерде - 4 051 USD');
    expect(
      ky(offer(), {
        ...BED,
        why: ['meal'],
        childBed: 'unknown',
        cheaper: { ...BED.cheaper!, meal: 'RO' },
      }),
    ).toBe('👪 арзаныраак: тамаксыз - 4 051 USD');
    expect(ky(offer(), { ...BED, childBed: 'unknown' })).toBe(
      '👪 арзаныраак: ушул отелдин башка варианты - 4 051 USD',
    );
  });

  it('writes the rooms of a variant of several rooms and a list of rooms alike in Kyrgyz', () => {
    const part = (
      offerId: string,
      adults: number,
      room: string,
      price: number,
      childrenAges: number[] = [],
    ) => ({
      offerId,
      adults,
      childrenAges,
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
        ...(offer().raw as object),
        [ROOMS_RAW_KEY]: [
          part('a', 2, 'Standard Room', 1_000),
          part('b', 2, 'Superior Room', 1_100),
        ],
      },
    });
    const input = {
      kind: 'hotels' as const,
      offers: [rooms],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      language: 'ky' as const,
    };

    const text = offerListText(input);
    expect(text).toContain('👫 4 чоң киши\n');
    expect(text).toContain(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        '🛏 2 чоң киши: Standard Room, BB - 1 000 USD',
        '🛏 2 чоң киши: Superior Room, BB - 1 100 USD',
        'Жалпы 2 номер үчүн: 2 100 USD',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!.text;
    expect(instagram).toContain('Хайнань, Алматыдан учуу, 4 чоң киши');
    expect(instagram).toContain(
      [
        '🛏 2 чоң киши: Standard Room - 1 000 USD',
        '🛏 2 чоң киши: Superior Room - 1 100 USD',
        '💰 Жалпы 2 номер үчүн: 2 100 USD',
      ].join('\n'),
    );

    const alike = offer({
      adults: 6,
      childrenAges: [0, 4, 9],
      price: 3_000,
      raw: {
        ...(offer().raw as object),
        [ROOMS_RAW_KEY]: [
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
          part('a', 2, 'Standard Room', 1_000, [0, 4, 9]),
        ],
      },
    });
    const one = offerListText({ ...input, offers: [alike] });
    expect(one).toContain(
      '\n👫 бир номердин баасы: 2 чоң киши, 3 бала (1 жашка чейин, 4 жаш жана 9 жаш)\nНомер саны: 3\n',
    );
    expect(offerList({ ...input, offers: [alike], channel: 'instagram' })!.text).toContain(
      'Хайнань, Алматыдан учуу, бир номердин баасы: 2 чоң киши, 3 бала (1 жашка чейин, 4 жаш жана 9 жаш), номер саны: 3',
    );
  });

  it('writes the list of Instagram in Kyrgyz blocks, the prices and the question in Kyrgyz last', () => {
    const ramada = offer({
      id: 'ramada',
      hotelName: 'Ramada Phuket Deevana',
      resortName: 'Пхукет',
      room: 'Deluxe',
      checkIn: '2027-01-26',
      nights: 7,
      childrenAges: [3, 5, 11],
      price: 2_242,
      raw: {
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
        checkOut: '2027-02-02',
        departureTimes: ['00:30'],
        flightClass: 'ECONOM',
      },
    });
    const list = offerList({
      kind: 'hotels',
      offers: [
        ramada,
        {
          ...ramada,
          id: 'patong',
          index: 2,
          hotelName: 'Patong Palm Hotel',
          meal: 'SOFT ALL',
          price: 2_461,
        },
      ],
      links: new Map([
        ['ramada', 'https://www.booking.com/hotel/th/ramada-phuket-deevana.html?aid=1'],
      ]),
      place: 'Пхукет',
      departure: 'Алматы',
      channel: 'instagram',
      includes: {
        ramada: ['перелёт', 'групповой трансфер'],
        patong: ['перелёт', 'групповой трансфер'],
      },
      language: 'ky',
    })!;

    expect(list.text).toBe(
      [
        'Пхукет, Алматыдан учуу, 2 чоң киши, 3 бала (3, 5 жана 11 жаш)\n✈️ Air Astana, эконом\n✅ Бардык варианттардын баасына кирет: авиабилет, топтук трансфер',
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 эртең мененки тамак, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
        ].join('\n'),
        [
          '№2 Patong Palm Hotel 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 тамак: Soft All, номер Deluxe',
          '💰 2 461 USD',
        ].join('\n'),
        KY_PRICE_LINE,
        KY_LIST_QUESTION,
      ].join('\n\n'),
    );
    expect(KY_LIST_QUESTION).toBe('Кайсы вариантты кененирээк айтып берейин?');
    expect(list.parts).toEqual([list.text]);
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
  });
});
```

Запустите: `pnpm --filter @amin/api exec vitest run src/ai/offer-list-kyrgyz.spec.ts` — Expected: FAIL (нет `./list-words.js`).

- [ ] **Step 2: Словарь**

Создайте `apps/api/src/ai/list-words.ts`:

```ts
import type { OfferChoice } from '@amin/contracts';
import { plain, supplierCase } from './ai-format.js';

/*
 * The words of the list the code writes, by the language of the turn (stage 10, part 37b: the task
 * of 26.11, task 6, point 5 — a customer writing in Kyrgyz got the list in Russian, the text beside
 * it in Kyrgyz). The Russian words are offer-list's own (RU_LIST_WORDS there, the lines of before);
 * the Kyrgyz ones here: plain spoken Kyrgyz in its alphabet, the words said in Russian kept (тур,
 * отель, номер, трансфер, менеджер — STYLE_KYRGYZ). The names of the hotels, the rooms, the
 * airlines, the places and what the supplier writes are never translated; a city of the departure
 * is in its Kyrgyz form only when it is a known one (KY_FROM), else after «учуу:» — no suffix
 * guessed.
 */

/** The language of a list: Kyrgyz when the turn's is (ToolContext.language), else Russian. */
export type ListLanguage = 'ru' | 'ky';

/** What a room chosen for a family is, by its supplier's name (offer-list: familyRoomKind). */
export type FamilyRoom = 'family' | 'villa' | 'suite' | 'connecting';

/** The words of the line under an offer chosen for a family (offer-list: choiceLine). */
export interface ChoiceWords {
  /** The kind of the room: «семейный номер». */
  rooms: Readonly<Record<FamilyRoom, string>>;
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** What the cheapest variant of the hotel lacks, by the reason: «без питания». */
  lacks: Readonly<Record<OfferChoice['why'][number], string>>;
  /** The cheapest variant lacks nothing told: «другой вариант этого отеля». */
  other: string;
  /** «дешевле без питания - 4 051 USD». */
  cheaper(what: string, price: string): string;
}

/** The words of a list (offer-list), each a line or a piece of one. */
export interface ListWords {
  /** The city of the departure: «из Бишкека». */
  departure(city: string): string;
  /** The hotel and from where (`departure` of departure()): «Name 4* (Дубай), вылет из Бишкека». */
  hotelFrom(title: string, departure: string | null): string;
  /** Where to and from where, either missing: «Хайнань из Бишкека»; '' — both. */
  placeFrom(place: string | null, departure: string | null): string;
  /** From where, no place: «Вылет из Бишкека». */
  fromAlone(departure: string): string;
  /** The dates of the departures of a list whose offers differ in them: «Вылет с … по …». */
  departuresBetween(first: string, last: string): string;
  /** A meal of the supplier in words: «питание на базе завтрака». */
  meal(meal: string, meals: ReadonlyMap<string, string>): string;
  /** The meal of the head of a list whose offers have different meals. */
  mealsDiffer: string;
  /** «9 дней / 8 ночей», with fewer nights in the hotel — «(в отеле 7 ночей - перелёт ночной)». */
  tourNights(nights: number, hotelNights?: number): string;
  /** «7 ночей». */
  nights(nights: number): string;
  /** The party: «2 взрослых, 1 ребёнок (7 лет)». */
  party(adults: number, childrenAges: readonly number[]): string;
  /** The head of a list of rooms alike: «цена за один номер на 2 взрослых». */
  roomPrice(adults: number, childrenAges: readonly number[]): string;
  /** «Номеров нужно: 3». */
  roomsNeeded(count: number): string;
  /** «Всего за 2 номера: 2 100 USD»; `price` written. */
  roomsTotal(count: number, price: string): string;
  /** The line of the prices: of the setting (`ai.listPriceLine`) in Russian. */
  priceLine(setting: string): string;
  /** The line under an offer whose hotel is on request. */
  onRequest: string;
  /** The line of a list whose hotels are all on request. */
  onRequestAll: string;
  /** «🏖 1-я линия»; null — the third and farther, or not known. */
  beach(line: number | undefined): string | null;
  /** «вылет 12.01 в 01:40». */
  flightAt(day: string, time: string): string;
  /** «вылет 01:40». */
  flightTime(time: string): string;
  /** «✅ входит: перелёт, проживание» under an offer (the words of includesWords). */
  includes(words: readonly string[]): string;
  /** «✅ Во все варианты входит: …» of the head. */
  allIncludes(words: readonly string[]): string;
  /** A room of a variant of several rooms of Instagram: «2 взр. + 1 реб.». */
  partyShort(adults: number, children: number): string;
  /** The room of a block of Instagram: «номер Deluxe». */
  room(room: string): string;
  /** The question a list of hotels of Instagram ends with. */
  question: string;
  /** The words of the line of a family's choice. */
  choice: ChoiceWords;
}

const capitalize = (text: string): string =>
  `${text.charAt(0).toLocaleUpperCase('ru')}${text.slice(1)}`;

/** The cities of the departure whose Kyrgyz form after «-дан» is sure, by the name in lower case. */
const KY_FROM: ReadonlyMap<string, string> = new Map([
  ['бишкек', 'Бишкектен'],
  ['алматы', 'Алматыдан'],
  ['алма-ата', 'Алматыдан'],
  ['ош', 'Оштон'],
  ['астана', 'Астанадан'],
  ['ташкент', 'Ташкенттен'],
  ['москва', 'Москвадан'],
]);

/** «Бишкектен учуу»; a city not known — «учуу: Новосибирск» (no suffix guessed). */
export function kyDeparture(city: string): string {
  const name = plain(city, 60);
  const from = KY_FROM.get(name.toLowerCase());
  return from === undefined ? `учуу: ${capitalize(name)}` : `${from} учуу`;
}

/** The meals of the suppliers in Kyrgyz, by the code as `ai.mealWords` has them. */
const KY_MEALS: ReadonlyMap<string, string> = new Map([
  ['AI', 'баары камтылган'],
  ['ALL INCLUSIVE', 'баары камтылган'],
  ['UAI', 'ультра баары камтылган'],
  ['ULTRA ALL INCLUSIVE', 'ультра баары камтылган'],
  ['HB', 'жарым пансион (эртең мененки жана кечки тамак)'],
  ['BB', 'эртең мененки тамак'],
  ['FB', 'толук пансион (эртең мененки, түшкү жана кечки тамак)'],
  ['RO', 'тамаксыз'],
  ['OB', 'тамаксыз'],
  ['ROOM ONLY', 'тамаксыз'],
]);

/** A meal of the supplier in Kyrgyz words; an unknown one as the supplier writes it. */
export function kyMeal(meal: string): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\+/g, '').trim();
  return KY_MEALS.get(code) ?? `тамак: ${supplierCase(said)}`;
}

/** «7 жаш», «5 жана 8 жаш», «1 жашка чейин жана 4 жаш»: the ages of the children. */
function kyAges(ages: readonly number[]): string {
  const baby = ages.includes(0);
  const said = ages.map((age) => (age === 0 ? '1 жашка чейин' : baby ? `${age} жаш` : String(age)));
  const joined =
    said.length === 1 ? said[0]! : `${said.slice(0, -1).join(', ')} жана ${said.at(-1)!}`;
  return baby ? joined : `${joined} жаш`;
}

/** The party in Kyrgyz: «2 чоң киши, 1 бала (7 жаш)» — no plural after a number. */
export function kyParty(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} чоң киши`;
  if (childrenAges.length === 0) return grown;
  return `${grown}, ${childrenAges.length} бала (${kyAges(childrenAges)})`;
}

/** «9 күн / 8 түн»; fewer nights in the hotel — «(отелде 7 түн - түнкү рейс)». */
export function kyTourNights(nights: number, hotelNights?: number): string {
  const tour = `${nights + 1} күн / ${nights} түн`;
  return hotelNights === undefined || hotelNights >= nights
    ? tour
    : `${tour} (отелде ${hotelNights} түн - түнкү рейс)`;
}

/** The words of what a tour includes (includesWords) in Kyrgyz; another word as it is. */
const KY_INCLUDES: ReadonlyMap<string, string> = new Map([
  ['перелёт', 'авиабилет'],
  ['групповой трансфер', 'топтук трансфер'],
  ['индивидуальный трансфер', 'жеке трансфер'],
  ['трансфер', 'трансфер'],
  ['страховка', 'камсыздандыруу'],
  ['экскурсия', 'экскурсия'],
  ['проживание', 'отелде жашоо'],
]);
const kyIncludes = (words: readonly string[]): string =>
  words.map((word) => KY_INCLUDES.get(word) ?? word).join(', ');

/** The line of the prices of a Kyrgyz list (the setting `ai.listPriceLine` is Russian). */
export const KY_PRICE_LINE = '💰 баалар эсептелген учурга карата актуалдуу';
/** The question a Kyrgyz list of hotels of Instagram ends with. */
export const KY_LIST_QUESTION = 'Кайсы вариантты кененирээк айтып берейин?';

/** The words of the line of a family's choice in Kyrgyz. */
const KY_CHOICE_WORDS: ChoiceWords = {
  rooms: {
    family: 'үй-бүлөлүк номер',
    villa: 'вилла',
    suite: 'люкс',
    connecting: 'бири-бирине кошулган номерлер',
  },
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  lacks: {
    child_bed: 'балага өзүнчө керебетсиз',
    family_room: 'жөнөкөй номерде',
    meal: 'тамаксыз',
  },
  other: 'ушул отелдин башка варианты',
  cheaper: (what, price) => `арзаныраак: ${what} - ${price}`,
};

/** The words of a list in Kyrgyz (stage 10, part 37b). */
export const KY_LIST_WORDS: ListWords = {
  departure: kyDeparture,
  hotelFrom: (title, departure) => (departure === null ? title : `${title}, ${departure}`),
  placeFrom: (place, departure) => [place, departure].filter((part) => part !== null).join(', '),
  fromAlone: capitalize,
  departuresBetween: (first, last) => `Учуу күндөрү: ${first} - ${last}`,
  meal: (meal) => kyMeal(meal),
  mealsDiffer: '🍽️ тамак - ар бир варианттын өз сабында',
  tourNights: kyTourNights,
  nights: (nights) => `${nights} түн`,
  party: kyParty,
  roomPrice: (adults, childrenAges) => `бир номердин баасы: ${kyParty(adults, childrenAges)}`,
  roomsNeeded: (count) => `Номер саны: ${count}`,
  roomsTotal: (count, price) => `Жалпы ${count} номер үчүн: ${price}`,
  priceLine: () => KY_PRICE_LINE,
  onRequest: '🏨 отель запрос боюнча - менеджер тактап берет',
  onRequestAll: '🏨 отелдер запрос боюнча - орун барын менеджер тактап берет',
  beach: (line) => (line === 1 || line === 2 ? `🏖 ${line}-линия` : null),
  flightAt: (day, time) => `учуу ${day}, саат ${time}`,
  flightTime: (time) => `учуу ${time}`,
  includes: (words) => `✅ баасына кирет: ${kyIncludes(words)}`,
  allIncludes: (words) => `✅ Бардык варианттардын баасына кирет: ${kyIncludes(words)}`,
  partyShort: (adults, children) =>
    `${adults} чоң киши${children === 0 ? '' : ` + ${children} бала`}`,
  room: (room) => `номер ${room}`,
  question: KY_LIST_QUESTION,
  choice: KY_CHOICE_WORDS,
};
```

- [ ] **Step 3: Подписи списка из словаря**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { allIncludeLine, commonIncludes, includesLine } from './list-includes.js';
```

Стало:

```ts
import { allIncludeLine, commonIncludes, includesLine } from './list-includes.js';
import {
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
} from './list-words.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}
```

Стало:

```ts
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
  /**
   * The language of the turn (stage 10, part 37b: ToolContext.language): Kyrgyz — the words of the
   * list in Kyrgyz (KY_LIST_WORDS); none or another — in Russian, as before.
   */
  language?: ListLanguage | null;
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
function roomPartLine(part: RoomPart): string {
  const stay = [roomForAi(part.room), supplierCase(plain(part.meal, 40))]
    .filter((one) => one !== '')
    .join(', ');
  return `${ROOM_MARK} ${partyWords(part.adults, part.childrenAges)}: ${stay} - ${formatMoney(part.price, part.currency)}`;
}

/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(count: number, offer: Pick<ListedOffer, 'price' | 'currency'>): string {
  return `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${formatMoney(offer.price, offer.currency)}`;
}
```

Стало:

```ts
function roomPartLine(part: RoomPart, words: ListWords): string {
  const stay = [roomForAi(part.room), supplierCase(plain(part.meal, 40))]
    .filter((one) => one !== '')
    .join(', ');
  return `${ROOM_MARK} ${words.party(part.adults, part.childrenAges)}: ${stay} - ${formatMoney(part.price, part.currency)}`;
}

/** «Всего за 2 номера: 2 100 USD»: the price of a variant of several rooms, the code's sum. */
function roomsTotal(
  count: number,
  offer: Pick<ListedOffer, 'price' | 'currency'>,
  words: ListWords,
): string {
  return words.roomsTotal(count, formatMoney(offer.price, offer.currency));
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
const alikeWords = (alike: AlikeRooms): string =>
  `цена за один номер на ${roomForWords(alike.room.adults, alike.room.childrenAges)}`;

/** «Номеров нужно: 3»: the rooms of a list of rooms alike. */
const roomsNeeded = (alike: AlikeRooms): string => `Номеров нужно: ${alike.count}`;
```

Стало:

```ts
const alikeWords = (alike: AlikeRooms, words: ListWords): string =>
  words.roomPrice(alike.room.adults, alike.room.childrenAges);

/** «Номеров нужно: 3»: the rooms of a list of rooms alike. */
const roomsNeeded = (alike: AlikeRooms, words: ListWords): string => words.roomsNeeded(alike.count);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);
```

Стало:

```ts
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  // The words of the list in the language of the turn (stage 10, part 37b).
  const words = listWordsOf(input.language);
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = input.kind === 'hotels' ? alikeRooms(offers) : undefined;

  const lines: string[] = [];
  if (oneStay) {
    lines.push(datesOf(stays[0]!));
  } else {
    const days = stays.map((stay) => stay.from).sort();
    lines.push(`Вылет с ${dayOf(days[0]!)} по ${dayOf(days.at(-1)!)}`);
  }
  if (input.kind === 'variants') {
    lines.push(`${hotelTitle(first, texts)}${departure === null ? '' : `, вылет ${departure}`}`);
```

Стало:

```ts
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = input.kind === 'hotels' ? alikeRooms(offers) : undefined;

  const lines: string[] = [];
  if (oneStay) {
    lines.push(datesOf(stays[0]!));
  } else {
    const days = stays.map((stay) => stay.from).sort();
    lines.push(words.departuresBetween(dayOf(days[0]!), dayOf(days.at(-1)!)));
  }
  if (input.kind === 'variants') {
    lines.push(words.hotelFrom(hotelTitle(first, texts), departure));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  } else if (input.place?.trim()) {
    lines.push(`${capitalize(plain(input.place, 60))}${departure === null ? '' : ` ${departure}`}`);
  } else if (departure !== null) {
    lines.push(`Вылет ${departure}`);
  }
```

Стало:

```ts
  } else if (input.place?.trim()) {
    lines.push(words.placeFrom(capitalize(plain(input.place, 60)), departure));
  } else if (departure !== null) {
    lines.push(words.fromAlone(departure));
  }
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(
    ...(alike === undefined
      ? [`👫 ${partyWords(first.adults, first.childrenAges)}`]
      : [`👫 ${alikeWords(alike)}`, roomsNeeded(alike)]),
    texts.priceLine,
  );
  // Every hotel of the list on request (stage 10, part 17): one line here, none under the offers.
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(ON_REQUEST_ALL_LINE);
```

Стало:

```ts
  lines.push(
    ...(flight === '' ? [] : [`✈️ ${flight}`]),
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
    oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
  );
  if (oneStay) lines.push(`📆 ${words.tourNights(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(
    ...(alike === undefined
      ? [`👫 ${words.party(first.adults, first.childrenAges)}`]
      : [`👫 ${alikeWords(alike, words)}`, roomsNeeded(alike, words)]),
    words.priceLine(texts.priceLine),
  );
  // Every hotel of the list on request (stage 10, part 17): one line here, none under the offers.
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
        ...(parts === undefined ? [room] : parts.map(roomPartLine)),
      );
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told = choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom);
      if (told !== null) lines.push(told);
      // The first or the second line of the beach (stage 10, part 7).
      const beach = beachLineText(input.beachLines?.[offer.id]);
```

Стало:

```ts
        ...(parts === undefined ? [room] : parts.map((part) => roomPartLine(part, words))),
      );
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told =
        choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
      if (told !== null) lines.push(told);
      // The first or the second line of the beach (stage 10, part 7).
      const beach = words.beach(input.beachLines?.[offer.id]);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      if (!allOnRequest && input.onRequest?.has(offer.id) === true) lines.push(ON_REQUEST_LINE);
    }
    if (!oneStay) {
      const stay = stays[at]!;
      lines.push(`📅 ${datesOf(stay)}, ${nightsWords(stay.nights, stay.hotelNights)}`);
    }
```

Стало:

```ts
      if (!allOnRequest && input.onRequest?.has(offer.id) === true) lines.push(words.onRequest);
    }
    if (!oneStay) {
      const stay = stays[at]!;
      lines.push(`📅 ${datesOf(stay)}, ${words.tourNights(stay.nights, stay.hotelNights)}`);
    }
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (time !== undefined) lines.push(`🕐 вылет ${shortDayOf(offer.checkIn)} в ${time}`);
```

Стало:

```ts
    if (time !== undefined) lines.push(`🕐 ${words.flightAt(shortDayOf(offer.checkIn), time)}`);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (own !== undefined) lines.push(includesLine(own));
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
```

Стало:

```ts
    if (own !== undefined) lines.push(words.includes(own));
    lines.push(
      parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer, words),
    );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
const timeWords = (offer: ListedOffer): string[] => {
  // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
  const time = isRegularOffer(offer.raw) ? undefined : readOfferRaw(offer.raw).departureTimes?.[0];
  return time === undefined ? [] : [`вылет ${time}`];
};
```

Стало:

```ts
const timeWords = (offer: ListedOffer, words: ListWords): string[] => {
  // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
  const time = isRegularOffer(offer.raw) ? undefined : readOfferRaw(offer.raw).departureTimes?.[0];
  return time === undefined ? [] : [words.flightTime(time)];
};
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
```

Стало:

```ts
  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const words = listWordsOf(input.language);
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const lines: string[] = [
    `${hotelTitle(first, texts)}${departure === null ? '' : `, вылет ${departure}`}`,
  ];
```

Стало:

```ts
  const lines: string[] = [words.hotelFrom(hotelTitle(first, texts), departure)];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine, '');
  for (const [at, offer] of offers.entries()) {
    const stay = [
      `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
```

Стало:

```ts
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
    oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(
    `👫 ${words.party(first.adults, first.childrenAges)}`,
    words.priceLine(texts.priceLine),
    '',
  );
  for (const [at, offer] of offers.entries()) {
    const stay = [
      words.nights(offer.nights),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      shortDayOf(offer.checkIn),
      ...timeWords(offer),
      ...(own === undefined ? [] : [`✈️ ${own}`]),
```

Стало:

```ts
      shortDayOf(offer.checkIn),
      ...timeWords(offer, words),
      ...(own === undefined ? [] : [`✈️ ${own}`]),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (included !== undefined) lines.push(includesLine(included));
  }
  return lines.join('\n');
```

Стало:

```ts
    if (included !== undefined) lines.push(words.includes(included));
  }
  return lines.join('\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const where = [input.place?.trim() ? capitalize(plain(input.place, 60)) : null, departure ?? null]
    .filter((part) => part !== null)
    .join(' ');
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = alikeRooms(offers);
  const party =
    alike === undefined
      ? partyWords(first.adults, first.childrenAges)
      : `${alikeWords(alike)}, ${roomsNeeded(alike).toLowerCase()}`;
```

Стало:

```ts
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const words = listWordsOf(input.language);
  const departure = input.departure?.trim() ? words.departure(input.departure) : null;
  const where = words.placeFrom(
    input.place?.trim() ? capitalize(plain(input.place, 60)) : null,
    departure,
  );
  // Rooms alike (stage 10, part 18): the list of one room.
  const alike = alikeRooms(offers);
  const party =
    alike === undefined
      ? words.party(first.adults, first.childrenAges)
      : `${alikeWords(alike, words)}, ${roomsNeeded(alike, words).toLowerCase()}`;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    ...(allInclude === undefined ? [] : [allIncludeLine(allInclude)]),
  ].join('\n');
```

Стало:

```ts
    ...(allInclude === undefined ? [] : [words.allIncludes(allInclude)]),
  ].join('\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const tail = [
    [texts.priceLine, ...(allOnRequest ? [ON_REQUEST_ALL_LINE] : [])].join('\n'),
    INSTAGRAM_LIST_QUESTION,
  ].join('\n\n');
```

Стало:

```ts
  const tail = [
    [words.priceLine(texts.priceLine), ...(allOnRequest ? [words.onRequestAll] : [])].join('\n'),
    words.question,
  ].join('\n\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const told = choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom);
    const beach = beachLineText(input.beachLines?.[offer.id]);
```

Стало:

```ts
    const told =
      choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
    const beach = words.beach(input.beachLines?.[offer.id]);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      const stay = [
        ...(oneMeal ? [] : [mealWords(part.meal, texts.meals)]),
        roomForAi(part.room),
      ].filter((one) => one !== '');
      const kids = part.childrenAges.length === 0 ? '' : ` + ${part.childrenAges.length} реб.`;
      return `${ROOM_MARK} ${part.adults} взр.${kids}: ${stay.join(', ')} - ${formatMoney(part.price, part.currency)}`;
    };
    // The meal and the room of the variant (stage 10, part 32b); of several rooms — a line a room.
    const stay = [
      ...(oneMeal ? [mealWords(offer.meal, texts.meals)] : []),
      ...(room === '' || parts !== undefined ? [] : [`номер ${room}`]),
    ];
```

Стало:

```ts
      const stay = [
        ...(oneMeal ? [] : [words.meal(part.meal, texts.meals)]),
        roomForAi(part.room),
      ].filter((one) => one !== '');
      return `${ROOM_MARK} ${words.partyShort(part.adults, part.childrenAges.length)}: ${stay.join(', ')} - ${formatMoney(part.price, part.currency)}`;
    };
    // The meal and the room of the variant (stage 10, part 32b); of several rooms — a line a room.
    const stay = [
      ...(oneMeal ? [words.meal(offer.meal, texts.meals)] : []),
      ...(room === '' || parts !== undefined ? [] : [words.room(room)]),
    ];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
      ].join(', ')}`,
```

Стало:

```ts
        shortDayOf(offer.checkIn),
        ...timeWords(offer, words),
        words.nights(offer.nights),
      ].join(', ')}`,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      ...(included === undefined ? [] : [includesLine(included)]),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [ON_REQUEST_LINE] : []),
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer)}`,
```

Стало:

```ts
      ...(included === undefined ? [] : [words.includes(included)]),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [words.onRequest] : []),
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer, words)}`,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
function familyRoomWords(room: string): string | null {
  if (/family|семейн/iu.test(room)) return 'семейный номер';
  if (/villa|вилла/iu.test(room)) return 'вилла';
  // A junior suite is a half-suite: «люкс» would promise more than the supplier writes.
  if (/junior|полулюкс/iu.test(room)) return null;
  if (/suite|люкс/iu.test(room)) return 'люкс';
  if (/connect/iu.test(room)) return 'смежные номера';
  return null;
}
```

Стало:

```ts
function familyRoomKind(room: string): FamilyRoom | null {
  if (/family|семейн/iu.test(room)) return 'family';
  if (/villa|вилла/iu.test(room)) return 'villa';
  // A junior suite is a half-suite: «люкс» would promise more than the supplier writes.
  if (/junior|полулюкс/iu.test(room)) return null;
  if (/suite|люкс/iu.test(room)) return 'suite';
  if (/connect/iu.test(room)) return 'connecting';
  return null;
}

/** The words of the line of a family's choice in Russian: the line of before stage 10, part 37b. */
const RU_CHOICE_WORDS: ChoiceWords = {
  rooms: { family: 'семейный номер', villa: 'вилла', suite: 'люкс', connecting: 'смежные номера' },
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
  lacks: CHEAPER_WORDS,
  other: 'другой вариант этого отеля',
  cheaper: (what, price) => `дешевле ${what} - ${price}`,
};
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  choice: OfferChoice,
  ownBedFrom = OWN_BED_FROM_AGE,
): string | null {
  const suits: string[] = [];
  const room = choice.familyRoom === true ? familyRoomWords(offer.room) : null;
  if (room !== null) suits.push(room);
  if (choice.childBed === 'yes' && !twoInRoom(offer)) {
    const beds = offer.childrenAges.filter((age) => age >= ownBedFrom).length;
    suits.push(`у ${beds > 1 ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`);
  }
  const said = suits.length === 0 ? [] : [suits.join(', ')];
  const cheaper = choice.cheaper;
  if (cheaper !== null && cheaper.currency === offer.currency && cheaper.price < offer.price) {
    const lacks = choice.why
      .filter((reason) => reason !== 'child_bed' || choice.childBed === 'yes')
      .map((reason) => CHEAPER_WORDS[reason]);
    const what = lacks.length === 0 ? 'другой вариант этого отеля' : lacks.join(', ');
    said.push(`дешевле ${what} - ${formatMoney(cheaper.price, cheaper.currency)}`);
  }
```

Стало:

```ts
  choice: OfferChoice,
  ownBedFrom = OWN_BED_FROM_AGE,
  words: ChoiceWords = RU_CHOICE_WORDS,
): string | null {
  const suits: string[] = [];
  const kind = choice.familyRoom === true ? familyRoomKind(offer.room) : null;
  const room = kind === null ? null : words.rooms[kind];
  if (room !== null) suits.push(room);
  if (choice.childBed === 'yes' && !twoInRoom(offer)) {
    const beds = offer.childrenAges.filter((age) => age >= ownBedFrom).length;
    suits.push(words.bed(beds > 1));
  }
  const said = suits.length === 0 ? [] : [suits.join(', ')];
  const cheaper = choice.cheaper;
  if (cheaper !== null && cheaper.currency === offer.currency && cheaper.price < offer.price) {
    const lacks = choice.why
      .filter((reason) => reason !== 'child_bed' || choice.childBed === 'yes')
      .map((reason) => words.lacks[reason]);
    const what = lacks.length === 0 ? words.other : lacks.join(', ');
    said.push(words.cheaper(what, formatMoney(cheaper.price, cheaper.currency)));
  }
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  texts: ListTexts = DEFAULT_LIST_TEXTS,
): string | null {
  const line = choiceLine(offer, choice, texts.ownBedFrom);
```

Стало:

```ts
  texts: ListTexts = DEFAULT_LIST_TEXTS,
  language?: ListLanguage | null,
): string | null {
  const line = choiceLine(offer, choice, texts.ownBedFrom, listWordsOf(language).choice);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The list a reply comes with (ReplyList); null for no offers. */
export function offerList(input: OfferListInput): ReplyList | null {
```

Стало:

```ts
/**
 * The words of the list in Russian (stage 10, part 37b): the very lines of before, each written
 * where it was; KY_LIST_WORDS (list-words.ts) — the same in Kyrgyz.
 */
const RU_LIST_WORDS: ListWords = {
  departure: fromCity,
  hotelFrom: (title, departure) => `${title}${departure === null ? '' : `, вылет ${departure}`}`,
  placeFrom: (place, departure) => [place, departure].filter((part) => part !== null).join(' '),
  fromAlone: (departure) => `Вылет ${departure}`,
  departuresBetween: (first, last) => `Вылет с ${first} по ${last}`,
  meal: mealWords,
  mealsDiffer: MEALS_DIFFER,
  tourNights: nightsWords,
  nights: (nights) => `${nights} ${plural(nights, 'ночь', 'ночи', 'ночей')}`,
  party: partyWords,
  roomPrice: (adults, childrenAges) =>
    `цена за один номер на ${roomForWords(adults, childrenAges)}`,
  roomsNeeded: (count) => `Номеров нужно: ${count}`,
  roomsTotal: (count, price) =>
    `Всего за ${count} ${plural(count, 'номер', 'номера', 'номеров')}: ${price}`,
  priceLine: (setting) => setting,
  onRequest: ON_REQUEST_LINE,
  onRequestAll: ON_REQUEST_ALL_LINE,
  beach: beachLineText,
  flightAt: (day, time) => `вылет ${day} в ${time}`,
  flightTime: (time) => `вылет ${time}`,
  includes: includesLine,
  allIncludes: allIncludeLine,
  partyShort: (adults, children) => `${adults} взр.${children === 0 ? '' : ` + ${children} реб.`}`,
  room: (room) => `номер ${room}`,
  question: INSTAGRAM_LIST_QUESTION,
  choice: RU_CHOICE_WORDS,
};

/** The words of a list in `language`: Kyrgyz, else Russian (none, or a language not known). */
export function listWordsOf(language: ListLanguage | null | undefined): ListWords {
  return language === 'ky' ? KY_LIST_WORDS : RU_LIST_WORDS;
}

/** The list a reply comes with (ReplyList); null for no offers. */
export function offerList(input: OfferListInput): ReplyList | null {
```

- [ ] **Step 4: Проверка**

```bash
cd apps/api && pnpm exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run src/ai/offer-list-kyrgyz.spec.ts
pnpm exec vitest run src/ai/offer-list.spec.ts src/ai/offer-list-instagram.spec.ts src/ai/offer-list-includes.spec.ts src/search/offer-list-facts.spec.ts
pnpm exec prettier --check src/ai/offer-list.ts src/ai/list-words.ts src/ai/offer-list-kyrgyz.spec.ts && pnpm exec eslint src/ai/offer-list.ts src/ai/list-words.ts src/ai/offer-list-kyrgyz.spec.ts
```

Expected: `types-ok`; новый тест проходит; прежние тесты списка — без правок, все проходят.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/list-words.ts apps/api/src/ai/offer-list.ts apps/api/src/ai/offer-list-kyrgyz.spec.ts docs/superpowers/plans/2026-11-17-stage-10/37b-list-in-kyrgyz.md
git commit -m "feat(ai): the list in the language of the turn - the words of a Kyrgyz list in Kyrgyz, the Russian list as before" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Язык хода — во все списки инструментов; прилёт и оговорка о цене

**Files:**
- Create: `apps/api/src/ai/list-language.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts` (`ListSetup.language`, язык в четырёх списках и в `listedChoiceLine`, прилёт по-кыргызски), `apps/api/src/ai/arrival.ts` (`arrivalListWords`), `apps/api/src/ai/ai-context.ts` (`PRICE_DISCLAIMER`)
- Test: `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/list-language.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PRICE_DISCLAIMER } from './ai-context.js';
import { arrivalCity, arrivalListWords, arrivalWords } from './arrival.js';
import { KY_PRICE_LINE } from './list-words.js';
import { PRICE_LINE } from './offer-list.js';

/*
 * What reads or writes the list beside offer-list in the language of the turn (stage 10, part
 * 37b): the caveat of the price said once — by the Russian or the Kyrgyz line of the prices; the
 * landing in another city — in Kyrgyz by the name of the city, the model reads the Russian words.
 */
describe('what reads the list in Kyrgyz (stage 10, part 37b)', () => {
  it('takes the Kyrgyz line of the prices for the caveat said, as the Russian one', () => {
    expect(PRICE_DISCLAIMER.test(PRICE_LINE)).toBe(true);
    expect(PRICE_DISCLAIMER.test(KY_PRICE_LINE)).toBe(true);
    expect(PRICE_DISCLAIMER.test('Баасы 1 200 USD')).toBe(false);
  });

  it('writes the landing in Kyrgyz by the name of the city, else the Russian words', () => {
    const sharjah = arrivalCity(null, 'AE: Шарджа из Бишкека (Air Arabia)')!;

    expect(arrivalWords(sharjah)).toBe('прилёт в Шарджу');
    expect(arrivalListWords(sharjah, 'ky')).toBe('конуу: Шарджа');
    expect(arrivalListWords(sharjah, 'ru')).toBe('прилёт в Шарджу');
    expect(arrivalListWords(sharjah, null)).toBe('прилёт в Шарджу');
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('heads the list with the destination as the customer names it, never a name in Latin letters (part 5h)', async () => {
```

Стало:

```ts
  it('writes the list in Kyrgyz when the turn is in Kyrgyz (stage 10, part 37b)', async () => {
    const result = await toolsFinding(resultsOf([OFFER])).call('search_tours', search, {
      ...context,
      language: 'ky',
    });

    const lines = result.list!.text.split('\n');
    expect(lines[1]).toBe('Шарджа, Бишкектен учуу');
    expect(lines).toContain('✈️ Flydubai');
    expect(lines).toContain('№1 Red Castle Hotel 4* (Шарджа)');
    expect(lines).toContain('💰 баалар эсептелген учурга карата актуалдуу');
    expect(result.list!.text).not.toMatch(/взросл|ноч|цены/u);
  });

  it('heads the list with the destination as the customer names it, never a name in Latin letters (part 5h)', async () => {
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
  it('comes after send_hotel_photos, before suggest_destinations (the cache of the prompt resets once each)', () => {
```

Стало:

```ts
  it('writes the list of the variants in Kyrgyz when the turn is (stage 10, part 37b)', async () => {
    const result = await toolsWith(FOUND).call(
      'get_hotel_variants',
      JSON.stringify({ offer: '№1', list: null }),
      { ...CONTEXT, language: 'ky' },
    );

    const text = result.list!.text;
    expect(text).toContain('\nMilana Beach Resort & Spa 4* (Фукуок), Бишкектен учуу\n');
    expect(text).toContain('\n👫 2 чоң киши, 1 бала (4 жаш)\n');
    expect(text).not.toMatch(/взросл|ноч|вылет/u);
  });

  it('comes after send_hotel_photos, before suggest_destinations (the cache of the prompt resets once each)', () => {
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
const ask = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
```

Стало:

```ts
const ask = (
  tools: AiTools,
  extra: Record<string, unknown> = {},
  context: { conversationId: string; language?: 'ru' | 'ky' } = CONTEXT,
) =>
  tools.call(
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
      ...extra,
    }),
    CONTEXT,
  );
```

Стало:

```ts
      ...extra,
    }),
    context,
  );
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
  it('searches the hotel from the city of the setting when the customer’s does not sell its country (stage 9, part 3)', async () => {
```

Стало:

```ts
  it('writes the dates of the hotel in Kyrgyz when the turn is (stage 10, part 37b)', async () => {
    const { tools } = world([WYNDHAM], 'found');

    const result = await ask(tools, { country: 'ОАЭ' }, { ...CONTEXT, language: 'ky' });

    const text = result.list!.text;
    expect(text.split('\n')[0]).toMatch(/, Бишкектен учуу$/u);
    expect(text).toContain('\n👫 2 чоң киши\n');
    expect(text).toContain(' - 7 түн - ');
    expect(text).not.toMatch(/взросл|ноч|вылет/u);
  });

  it('searches the hotel from the city of the setting when the customer’s does not sell its country (stage 9, part 3)', async () => {
```

Запустите: `cd apps/api && pnpm exec vitest run src/ai/list-language.spec.ts src/ai/ai-tools.spec.ts src/ai/ai-hotel-variants-tool.spec.ts src/ai/ai-hotel-search-tool.spec.ts` — Expected: FAIL (нет `arrivalListWords`; списки инструментов русские).

- [ ] **Step 2: Код**

#### Правка `apps/api/src/ai/arrival.ts`

Было:

```ts
import { plain } from './ai-format.js';
```

Стало:

```ts
import { plain } from './ai-format.js';
import type { ListLanguage } from './list-words.js';
```

#### Правка `apps/api/src/ai/arrival.ts`

Было:

```ts
export const arrivalWords = (city: AirportCity): string => `прилёт ${city.to}`;
```

Стало:

```ts
export const arrivalWords = (city: AirportCity): string => `прилёт ${city.to}`;

/**
 * The words of the landing in the list of `language` (stage 10, part 37b): Kyrgyz — «конуу:
 * Шарджа», the name of the city without a suffix guessed; else arrivalWords.
 */
export const arrivalListWords = (
  city: AirportCity,
  language: ListLanguage | null | undefined,
): string => (language === 'ky' ? `конуу: ${city.names[0]!}` : arrivalWords(city));
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
export const PRICE_DISCLAIMER = /актуальн/iu;
```

Стало:

```ts
// The Kyrgyz line of the prices too (stage 10, part 37b: KY_PRICE_LINE, «… актуалдуу»).
export const PRICE_DISCLAIMER = /актуальн|актуалдуу/iu;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { arrivalCity, arrivalElsewhere, arrivalWords } from './arrival.js';
```

Стало:

```ts
import { arrivalCity, arrivalElsewhere, arrivalListWords, arrivalWords } from './arrival.js';
import type { ListLanguage } from './list-words.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
interface ListSetup {
  conversationId: string;
  channel?: Channel;
```

Стало:

```ts
interface ListSetup {
  conversationId: string;
  channel?: Channel;
  /** The language of the turn: the words of the list (stage 10, part 37b). */
  language?: ListLanguage | null;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                listedChoiceLine(list, offer, choice, input.texts) !== null &&
                listedChoiceLine(again, offer, choice, input.texts) === null
```

Стало:

```ts
                listedChoiceLine(list, offer, choice, input.texts, input.language) !== null &&
                listedChoiceLine(again, offer, choice, input.texts, input.language) === null
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const arrivals: Record<string, string> = {};
    for (const offer of listed) {
      const there = flightsOf.get(offer.id)?.flights.there ?? null;
      const city = arrivalElsewhere(
        [offer.resortName, place],
        arrivalCity(there, readOfferRaw(offer.raw).tour),
      );
      if (city !== undefined) arrivals[offer.id] = arrivalWords(city);
    }
```

Стало:

```ts
    const arrivals: Record<string, string> = {};
    // The line of the list in its language (stage 10, part 37b); the model reads the Russian words.
    const listArrivals: Record<string, string> = {};
    for (const offer of listed) {
      const there = flightsOf.get(offer.id)?.flights.there ?? null;
      const city = arrivalElsewhere(
        [offer.resortName, place],
        arrivalCity(there, readOfferRaw(offer.raw).tour),
      );
      if (city !== undefined) {
        arrivals[offer.id] = arrivalWords(city);
        listArrivals[offer.id] = arrivalListWords(city, setup.language);
      }
    }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals }),
```

Стало:

```ts
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals: listArrivals }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(setup.channel === undefined ? {} : { channel: setup.channel }),
      texts: await this.#listTexts(),
    };
```

Стало:

```ts
      ...(setup.channel === undefined ? {} : { channel: setup.channel }),
      texts: await this.#listTexts(),
      language: setup.language ?? null,
    };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        : listedChoiceLine(shownList, offer, choice, listInput.texts);
```

Стало:

```ts
        : listedChoiceLine(shownList, offer, choice, listInput.texts, listInput.language);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
```

Стало:

```ts
        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          language: context.language ?? null,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        conversationId: context.conversationId,
        ...(context.channel === undefined ? {} : { channel: context.channel }),
        places: [first.direction ?? null, input.direction, input.destination],
```

Стало:

```ts
        conversationId: context.conversationId,
        ...(context.channel === undefined ? {} : { channel: context.channel }),
        language: context.language ?? null,
        places: [first.direction ?? null, input.direction, input.destination],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          texts: await this.#listTexts(),
        });
```

Стало:

```ts
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          texts: await this.#listTexts(),
          language: context.language ?? null,
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          key: `hotel_dates:${first.key}`,
          departure: base.departure,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          texts: await this.#listTexts(),
        };
```

Стало:

```ts
          key: `hotel_dates:${first.key}`,
          departure: base.departure,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          texts: await this.#listTexts(),
          language: context.language ?? null,
        };
```

- [ ] **Step 3: Проверка**

```bash
cd apps/api && pnpm exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run src/ai/list-language.spec.ts src/ai/ai-tools.spec.ts src/ai/ai-hotel-variants-tool.spec.ts src/ai/ai-hotel-search-tool.spec.ts
pnpm exec vitest run src/ai
pnpm exec prettier --check src/ai/ai-tools.ts src/ai/arrival.ts src/ai/ai-context.ts src/ai/list-language.spec.ts src/ai/ai-tools.spec.ts src/ai/ai-hotel-variants-tool.spec.ts src/ai/ai-hotel-search-tool.spec.ts && pnpm exec eslint src/ai/ai-tools.ts src/ai/arrival.ts src/ai/ai-context.ts src/ai/list-language.spec.ts
```

Expected: `types-ok`; новые тесты проходят; `src/ai` — все проходят.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai docs/superpowers/plans/2026-11-17-stage-10/37b-list-in-kyrgyz.md
git commit -m "feat(ai): the language of the turn in every list of the tools; the landing in Kyrgyz, the Kyrgyz line of the prices is the caveat said" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Сценарий eval ky-10 — кыргызский клиент получает кыргызский список

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-list-kyrgyz.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (ky-10), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (сценариев 171)

- [ ] **Step 1: Тест**

Создайте `apps/api/src/ai/eval/ai-eval-list-kyrgyz.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import { modelCall, modelText, ScriptedModelClient } from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 37b (the task of 26.11, task 6, point 5): a customer writing in
 * Kyrgyz gets the list the code writes with Kyrgyz words (ky-10).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

describe('the list in Kyrgyz in the test dialogues (stage 10, part 37b)', () => {
  it('passes a Kyrgyz customer who gets the list with Kyrgyz words (ky-10)', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', SEARCH),
      modelText('Түркияга варианттарды тандадым 🌴\nКайсынысы жагат?'),
    ]);

    const report = await runAiEval({
      model,
      modelId: 'gpt-6-luna',
      effort: 'low',
      budgetUsd: 2,
      scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ky-10-list-in-kyrgyz'),
      prompts: PROMPTS,
      settings,
      now: () => NOW,
      replies: 'all',
    });

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('asks the list for its Kyrgyz words and none of the Russian ones', () => {
    const [step] = EVAL_SCENARIOS.find((one) => one.id === 'ky-10-list-in-kyrgyz')!.steps;
    const russian = [
      '👫 2 взрослых',
      '📆 8 дней / 7 ночей',
      '💰 цены актуальны на момент просчёта',
      '🍽️ питание на базе завтрака',
    ].join('\n');
    const kyrgyz = [
      '👫 2 чоң киши',
      '📆 8 күн / 7 түн',
      '💰 баалар эсептелген учурга карата актуалдуу',
      '🍽️ эртең мененки тамак',
    ].join('\n');

    expect(step!.expect.listed!.every((pattern) => pattern.test(kyrgyz))).toBe(true);
    expect(step!.expect.unlisted!.some((pattern) => pattern.test(kyrgyz))).toBe(false);
    expect(step!.expect.listed!.some((pattern) => pattern.test(russian))).toBe(false);
    expect(step!.expect.unlisted!.every((pattern) => pattern.test(russian))).toBe(true);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170)', () => {
    expect(EVAL_SCENARIOS.length).toBe(170);
  });
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171)', () => {
    expect(EVAL_SCENARIOS.length).toBe(171);
  });
```

Запустите: `cd apps/api && pnpm exec vitest run src/ai/eval/ai-eval-list-kyrgyz.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts` — Expected: FAIL (нет сценария ky-10, сценариев 170).

- [ ] **Step 2: Сценарий**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          says: [ASKED_AGAIN],
          avoids: [AGE_GUESSED],
        },
      },
    ],
  },
];
```

Стало:

```ts
          says: [ASKED_AGAIN],
          avoids: [AGE_GUESSED],
        },
      },
    ],
  },
  {
    // Stage 10, part 37b (the task of 26.11, task 6, point 5: the list was in Russian beside a
    // Kyrgyz reply): a customer writing in Kyrgyz gets the list the code writes with Kyrgyz words —
    // the party, the nights, the line of the prices — and none of the Russian ones.
    id: 'ky-10-list-in-kyrgyz',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Саламатсызбы! Түркияга 2 чоң киши барабыз, кийинки айдын башында, 7 түн. Эмне сунуштайсыз?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          kyrgyzPlain: true,
          listed: [/👫 2 чоң киши/u, /\d+ түн/u, /актуалдуу/u],
          unlisted: [/взросл|ноч|актуальн|питани/u],
        },
      },
    ],
  },
];
```

- [ ] **Step 3: Проверка**

```bash
cd apps/api && pnpm exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run src/ai/eval
pnpm exec prettier --check src/ai/eval/eval-scenarios.ts src/ai/eval/ai-eval-list-kyrgyz.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts && pnpm exec eslint src/ai/eval/eval-scenarios.ts src/ai/eval/ai-eval-list-kyrgyz.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts
```

Expected: `types-ok`; `src/ai/eval` — все проходят, сценариев 171 (предел 180).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval docs/superpowers/plans/2026-11-17-stage-10/37b-list-in-kyrgyz.md
git commit -m "test(ai): eval ky-10 - a Kyrgyz customer gets the list with Kyrgyz words" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Документы

- [ ] **Step 1:** строки части — в карту этапа (`README.md`: «Части» — 37b, «Переносы» — три строки 37b), раздел «Настоящие выводы» — в этот план.
- [ ] **Step 2:** итоговые проверки ветки (без полного `pnpm check`): `pnpm typecheck`; затронутые тесты; с базой, по одному; `pnpm build`; `node "$T/check-files.mjs" $P .`.
- [ ] **Step 3:** коммит `docs: stage 10 part 37b - the list in Kyrgyz …`.

## Не проверено

- **Формулировки не читал носитель языка.** Слова выбраны как разговорные (правила `STYLE_KYRGYZ`: без книжных слов, русские «отель», «номер», «трансфер», «менеджер», «рейс» оставлены), но ни владелец, ни менеджер-кыргызоязычный их не читали. Править — только `apps/api/src/ai/list-words.ts`; русский список от этого не зависит.
- Как модель отвечает рядом с кыргызским списком — только вживую (`ai-eval` ky-10 живой моделью — у координатора после выкладки).
- Instagram: длина кыргызского списка в байтах близка к русской (кириллица — 2 байта на букву в обоих языках), нарезка проверена тестами, вживую не отправлялась.

### Таблица подписей «русская → кыргызская» (для владельца)

| Где | По-русски | По-кыргызски |
|---|---|---|
| Шапка, направление и город | Хайнань из Бишкека | Хайнань, Бишкектен учуу |
| Шапка, отель и город | Milana … (Фукуок), вылет из Бишкека | Milana … (Фукуок), Бишкектен учуу |
| Шапка, только город | Вылет из Бишкека | Бишкектен учуу |
| Город не из словаря | из Новосибирска | учуу: Новосибирск |
| Города словаря | из Бишкека / Алматы / Оша / Астаны / Ташкента / Москвы | Бишкектен / Алматыдан / Оштон / Астанадан / Ташкенттен / Москвадан учуу |
| Даты вылета разные | Вылет с 15.11.2026 по 20.11.2026 | Учуу күндөрү: 15.11.2026 - 20.11.2026 |
| Питание, разное | 🍽️ питание - у каждого варианта своё, указано в его строке | 🍽️ тамак - ар бир варианттын өз сабында |
| Питание AI / UAI | всё включено / ультра всё включено | баары камтылган / ультра баары камтылган |
| Питание HB | полупансион (завтрак и ужин) | жарым пансион (эртең мененки жана кечки тамак) |
| Питание BB | питание на базе завтрака | эртең мененки тамак |
| Питание FB | полный пансион (завтрак, обед и ужин) | толук пансион (эртең мененки, түшкү жана кечки тамак) |
| Питание RO / OB | без питания | тамаксыз |
| Питание неизвестное | питание Soft All | тамак: Soft All |
| Дни и ночи | 9 дней / 8 ночей | 9 күн / 8 түн |
| Ночной перелёт | (в отеле 7 ночей - перелёт ночной) | (отелде 7 түн - түнкү рейс) |
| Ночи (даты отеля, Instagram) | 7 ночей | 7 түн |
| Состав | 2 взрослых, 1 ребёнок (7 лет) | 2 чоң киши, 1 бала (7 жаш) |
| Состав с малышом | 1 взрослый, 2 ребёнка (до 1 и 4 года) | 1 чоң киши, 2 бала (1 жашка чейин жана 4 жаш) |
| Несколько детей | 2 взрослых, 3 ребёнка (3, 5 и 11 лет) | 2 чоң киши, 3 бала (3, 5 жана 11 жаш) |
| Номера одинаковые | цена за один номер на 2 взрослых | бир номердин баасы: 2 чоң киши |
| Сколько номеров | Номеров нужно: 3 | Номер саны: 3 |
| Сумма номеров | Всего за 2 номера: 2 100 USD | Жалпы 2 номер үчүн: 2 100 USD |
| Номер в Instagram | 🛏 2 взр. + 1 реб.: Standard Room - 1 000 USD | 🛏 2 чоң киши + 1 бала: Standard Room - 1 000 USD |
| Строка цен | 💰 цены актуальны на момент просчёта (настройка) | 💰 баалар эсептелген учурга карата актуалдуу |
| Под запрос (вариант) | 🏨 отель под запрос - менеджер подтвердит | 🏨 отель запрос боюнча - менеджер тактап берет |
| Под запрос (все) | 🏨 отели под запрос - наличие подтвердит менеджер | 🏨 отелдер запрос боюнча - орун барын менеджер тактап берет |
| Пляж | 🏖 1-я линия | 🏖 1-линия |
| Время вылета | 🕐 вылет 28.12 в 01:40 / вылет 00:30 | 🕐 учуу 28.12, саат 01:40 / учуу 00:30 |
| Прилёт | ✈️ прилёт в Шарджу | ✈️ конуу: Шарджа |
| Входит (вариант) | ✅ входит: перелёт, групповой трансфер | ✅ баасына кирет: авиабилет, топтук трансфер |
| Входит (все) | ✅ Во все варианты входит: … | ✅ Бардык варианттардын баасына кирет: … |
| Слова «входит» | перелёт, индивидуальный трансфер, страховка, экскурсия, проживание | авиабилет, жеке трансфер, камсыздандыруу, экскурсия, отелде жашоо |
| Номер в Instagram | номер Deluxe | номер Deluxe |
| Вопрос Instagram | Какой вариант рассказать подробнее? | Кайсы вариантты кененирээк айтып берейин? |
| Семья: номер | семейный номер / вилла / люкс / смежные номера | үй-бүлөлүк номер / вилла / люкс / бири-бирине кошулган номерлер |
| Семья: кровать | у ребёнка (у каждого ребёнка) своё спальное место | балага (ар бир балага) өзүнчө уктоочу орун |
| Семья: дешевле | дешевле без отдельной кровати ребёнку, в обычном номере - 4 051 USD | арзаныраак: балага өзүнчө керебетсиз, жөнөкөй номерде - 4 051 USD |
| Семья: дешевле, иначе | дешевле без питания / другой вариант этого отеля | арзаныраак: тамаксыз / ушул отелдин башка варианты |
| Без перевода | названия отелей, курортов, стран, авиакомпаний, номеров и размещений, коды питания в строке варианта, «эконом», «бизнес» | так же |

## Настоящие выводы

Применено один раз к `stage-10-part-37` поверх 37a (`790eca9c`), 2026-11-28. Коммиты: `320aa441` (задача 1, с текстом плана), `607f80df` (2), `1f3d1532` (3), затем документы (4).

**Задача 1.** Тест падает: `offer-list-kyrgyz.spec` — `Cannot find module './list-words.js'`. После: `types-ok`; `offer-list-kyrgyz` 9/9; прежние тесты списка без правок — `offer-list`, `offer-list-instagram`, `offer-list-includes`, `search/offer-list-facts` 4 файла, 73/73. Prettier переносил строку `roomsNeeded` в одну и длинные строки нового теста — в плане и коде одинаково; eslint — чисто.

**Задача 2.** Тесты падают: 5 из 71 (`arrivalListWords is not a function`, `PRICE_DISCLAIMER` не узнал кыргызскую строку, три списка инструментов — русские: «Шарджа из Бишкека», «…, вылет из Бишкека»). После: `types-ok`; те же 4 файла 71/71; `apps/api/src/ai` 83 файла, 767/767; prettier, eslint — чисто.

**Задача 3.** Тесты падают: 3 из 9 (нет сценария ky-10; сценариев 170). После: `types-ok`; `apps/api/src/ai/eval` 18 файлов, 195/195 (сценариев 171, предел 180); prettier, eslint — чисто.

**Задача 4.** `pnpm typecheck` — Done (contracts, admin, api). `apps/api/src` `ai` + `channels` + `conversations` + `search` + `media` — 154 файла, 1504/1504. С базой, по одному: `ai-tools` 19/19, `ai-turn` 12/12, `test-chat-runner` 12/12, `ai-replies` 16/16, `ai-turns` 25/25, `instagram-pipeline` 1/1. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 4 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

Кыргызский `roomsTotal` (`list-words.ts`): было `Жалпысынан ${count} номер: ${price}`, стало `Жалпы ${count} номер үчүн: ${price}`; в тестах списка — «Жалпы 2 номер үчүн: 2 100 USD» (и в таблице примеров части — тот же текст). Выводы: `offer-list-kyrgyz.spec` 9/9; `apps/api/src/ai` 84 файла, 769/769 (подробнее — в плане 37a).
