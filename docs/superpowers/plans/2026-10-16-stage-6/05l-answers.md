# Этап 6, часть 5l — «Ответы AI: короче, без Египта, фото номера, сначала поиск»

Задание владельца 2026-11-10 («надо подкорректировать ответы ИИ»): (1) ответы короче, простыми словами, по пунктам — как образец владельца; (2) убрать направление Египет — не продаём (новые визовые правила и условия); (3) просят фото номера — отправлять фото именно номера; (4) на доп. вопросы по туру и отелю (пример: «включён ли гала-ужин», «эта инфа есть в компасе») — сначала искать и только потом менеджер, если ответа совсем нет. Порядок работы — `docs/superpowers/PROCESS.md`, шаг 1 (автор), применение один раз к ветке `ai-answers-style`.

**Основа — `main` `6eac1b5`**, миграции `0000`–`0046`, последняя `0046_crm_deals`. Миграция части — `0047_hotel_text`. Если `main` к слиянию принесёт свою `0047`, части идут по порядку файлов: при слиянии ветка переносится (`git rebase`), `drizzle-kit generate` заново, номер и `when` журнала — следующие (код плана от номера не зависит, кроме имени файла и `reopenMigrationsFrom`).

## Живые измерения 2026-11-10 (kompastour.com — открытый сайт, с этой машины; SAMO закрыт по IP сервера)

- Страница отеля: `https://kompastour.com/kg/rus/country/<страна>/<курорт>/<отель>/`. Обмер — 99 страниц (32 + 67: Фукуок, Нячанг, Дананг, Хайнань, Пхукет, Дубай и другие эмираты, Мальдивы, Шри-Ланка).
- **Гала-ужин и праздничные ужины — в описании отеля** (`hotel_descr → html_editor`): у Rixos Premium Dubai на позиции 2706 из 4549 знаков, ещё у трёх отелей — на позициях 2003, 2157 и 3245; всего 4 отеля из 99. Отдельной страницы нет: `/kg/rus/important/<страна>/`, `/kg/rus/akcii/<страна>/`, `/kg/rus/visa/<страна>/` про гала-ужин не пишут (проверено для Вьетнама, Китая, Таиланда, Египта). Почти всегда описание заметно длиннее: медиана 2373 знака, 90-й процентиль 4219, максимум 6347; **длиннее 3000 у 17 из 67**, длиннее 1000 — у 67 из 67.
- **Почему бот «не находил»:** `get_offer_details` отдаёт модели первые 1000 знаков описания (`HOTEL_DESCRIPTION_FOR_AI`), а база хранит не больше 3000 (`PAGE_DESCRIPTION_MAX`, check `supplier_hotel_details_texts_check`): хвост описания с гала-ужином и обязательными доплатами до модели не доходит.
- **Фото номера у Kompas есть, и они разделены по номерам.** На странице: слайдер отеля `sp-image` (его мы читаем в `photos`), и в каждом блоке `room_descr` — свои снимки `img.hotels_rooms_images` (`/useruploads/hotels_room/room_….jpg`, с `alt` «название номера, отель»). 28 страниц первой выборки из 32 содержат такие снимки (4–98 на отель), 3 страницы — нет. Мы эти снимки не читали (фикстура 5c их уже показывает, разбор их пропускает), поэтому `send_hotel_photos` всегда слал первые 3 снимка слайдера — фасад, пляж, ресторан. Причина найдена в коде, источник снимки различает.
- **SAMO:** в ответе цен есть `note`, `spoNote`, `roomNote`, `mealNote` (хранятся в `offers.raw` как `note`, `specialOfferNote`, `roomNote`, `mealNote`, модели не давались); в образце живого ответа (`apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`) пустые. Проверить на проданных сервером предложениях может только сервер — шаг координатора в задаче 5 (запрос к таблице `offers`, только счётчики и образцы текста поставщика). Новый инструмент эти заметки отдаёт модели, если они есть.
- `Hotels_DETAILS`/`Hotels_PHOTOS` — как раньше не дают ничего для Kompas (2026-10-16); источник — страницы сайта.

## Решения

| Что | Как | Почему |
| --- | --- | --- |
| Стиль | Правило «Как писать» в `AI_RULES` (код): строки короткие, пункты «— », вопросы пунктами, образец владельца; `service.greeting` — новая версия (см. ниже) | `AI_RULES` — код, сильнее всех текстов, попадает на сервер выкладкой и не перезаписывает ни одного слова владельца. Тексты `system.role`/`system.sales` в базе остаются: их «2–5 предложений» и «один-два вопроса» перекрывает правило кода, которое идёт после них и прямо сильнее |
| Приветствие | Миграция добавляет **новую версию** `service.greeting` словами владельца, только если активный текст — один из двух известных нам (черновик `0023` или текст из `docs/discovery/07-ai-texts.md`, сравнение `btrim`). Прежняя версия остаётся в истории («Восстановить»). Если владелец уже правил текст — миграция его не трогает, координатор показывает готовый текст для вставки (задача 5) | Требование: ничего, набранное владельцем, не перезаписать |
| Строка «Ваши сообщения используются только для подбора тура» | Остаётся одной строкой в конце первого ответа — **решение автора** | В образце владельца её нет, но спецификация (§7 «Правила») требует, чтобы первый ответ называл цель обработки данных; согласие (`consent_at`) считается от этого ответа. Решение о персональных данных — за владельцем (`PROCESS.md`): вопрос в отчёте |
| Египет | Настройка `ai.stoppedDestinations` («Настройки → AI», `countries` и `reason`): по умолчанию `Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада`, причина «новые визовые правила и условия въезда». Пустое поле `countries` снимает стоп без правки кода. Действует только на инструменты AI: `search_tours` и `get_search_options` отвечают `destination_stopped`; `get_search_options`, подсказки неизвестного названия и `suggest_destinations` не показывают страну; «Сведения хода» называют стоп-направления. Поиск менеджера в панели и ночное чтение календаря **не меняются**. Показанные раньше предложения: заявка и варианты отвечают `destination_stopped`; подробности и фото остаются | Снять стоп — одна правка настройки; данные календаря свежие, потому что `destination.sync` продолжает его читать |
| Причина для клиента | Одна короткая строка без суммы и возраста — **решение автора** (по умолчанию из задания) | Владелец назвал $3000 и «до 40 лет» как условия, а не как совет клиенту |
| Фото номера | `send_hotel_photos` получает `room` (тип номера словами поставщика или из `hotel_rooms`; `null` — фото отеля); снимки номера берутся со страницы (`StoredHotelRoom.photos`). Сопоставление названий — `matchRoom`: слова совпадают или одно входит в другое (лишними могут быть только слова вида номера и вида из окна, не больше двух), разный вид номера (suite/villa/room/…) — нет, ничья — нет. Нет снимков именно этого номера — `no_room_photos`: другие фото не отправляются, модель говорит об этом и предлагает фото отеля или менеджера | «надо именно номера отправлять а не другие»: лучше честное «нет таких фото», чем чужой номер |
| Фото через Zernio | `ZernioGateway` отправляет фото `POST /inbox/conversations/{id}/messages` с `attachmentUrl` и `attachmentType: image` отдельным запросом, подпись — текстом следом, как шлюз Meta; ошибки — те же (`zernioSendErrorOf`) | Instagram на сервере идёт через Zernio, и фото номера иначе падали бы с `ChannelSendError` — клиент слышал «отправляю» и ничего не получал. API принимает фото и текст вместе, но это два сообщения Meta и при отказе текста всё равно 200 (`partialFailure`) — отказ потерялся бы; поэтому два запроса |
| Страницы, прочитанные раньше | Миграция помечает строки `source = 'page'`, `status = 'found'` старыми (`fetched_at` на 31 день назад): при следующем вопросе страница читается заново (снимки номеров, полное описание) | Строк немного (страница читается по вопросу клиента); ничего не теряется — старая строка отдаётся, пока страница читается |
| Поиск перед менеджером | Новый инструмент `get_hotel_info` (последним в списке): полный текст Kompas об отеле (`hotel_text` до 12 000 знаков, номера, удобства, «Важная информация», заметки предложения поставщика) по номеру варианта. Правило `AI_RULES`: на доп. вопрос сначала `get_offer_details`, затем `get_hotel_info`, затем `search_knowledge_base`; менеджер — только если ответа нет нигде | Модели проще и надёжнее прочитать весь текст, чем угадать слово поиска («гала», «новогодний ужин», «festive dinner»); вопрос о деталях бывает редко, цена — 3–6 тыс. токенов входа |
| Хранение описания | `PAGE_DESCRIPTION_MAX` 12 000; check колонки `description` ≤ 12 000 (`location`, `transfer` ≤ 3000 как были) | Иначе хвост с гала-ужином не сохранится; обмер — максимум 6347 |
| Сведения карточки менеджера | `hotel_descr` в карточке показывает то же поле — длиннее только текст из страниц; не меняется | — |
| Как AI называет себя | «ассистент Амин Трэвел» — **решение владельца 2026-11-10** (в его первом образце было «менеджер»; заменено им же) | Слово одно в русском и кыргызском тексте приветствия |
| Если клиент прямо спросит «вы бот?» | `AI_RULES`: ответить честно, что это автоматический помощник турфирмы, и предложить менеджера — **решение автора** | Слово «ассистент» не говорит прямо, что отвечает автомат; на прямой вопрос ответ честный (Meta 3.4) |
| Заметки SAMO | В `get_hotel_info` как `offer_notes` (`roomNote`, `mealNote`, `specialOfferNote`, `note`), если поставщик их заполнил | Коды SPO и условия отмены — как раньше, не отдаются |

## Ограничения

- Секреты не читаются и не печатаются. Правила этапов и частей 5a–5k действуют. Журналы — без текстов.
- Модель по-прежнему не получает ни токенов, ни адресов поставщиков; всё только через инструменты над нашими сервисами.
- Живой `ai-eval` и запросы к SAMO с сервера — только координатор (задача 5).
- Владельцу остаются тексты базы знаний («Направления», «Визы», «Египет: особые правила») — задача 5: стоп-направления уже закрыты кодом и «Сведениями хода», даже пока статьи не поправлены.

**Сколько тестов проходит.** Настоящие числа — в «Итогах применения» в конце плана.

## Задачи

### Task 1: Стоп-направления: настройка `ai.stoppedDestinations`, инструменты, «Сведения хода»

**Files:** `packages/contracts/src/settings.ts`, `settings.spec.ts`; `apps/api/src/destinations/stopped-destinations.ts` (новый, со спеком); `apps/api/src/ai/ai-tools.ts`, `ai-context.ts`; `ai/eval/eval-world.ts`, `ai/eval/ai-eval.ts`; `ai/test-chat/test-chat-world.ts`, `test-chat-runner.ts`; `apps/admin/src/i18n/ru.ts`, `settings/edit-setting-dialog.tsx`; тесты.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/destinations/stopped-destinations.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { isStopped, stopList } from './stopped-destinations.js';

describe('the directions not sold now (stage 6, part 5l)', () => {
  const stops = stopList({
    countries: 'Египет, Egypt,  Шарм-эль-Шейх , , Хургада',
    reason: 'новые правила',
  });

  it('reads the names, without spaces and empty ones', () => {
    expect(stops.names).toEqual(['Египет', 'Egypt', 'Шарм-эль-Шейх', 'Хургада']);
    expect(stops.reason).toBe('новые правила');
  });

  it('compares a name as people write it, and only the whole name', () => {
    expect(isStopped('египет', stops)).toBe(true);
    expect(isStopped('  ЕГИПЕТ ', stops)).toBe(true);
    expect(isStopped('EGYPT', stops)).toBe(true);
    expect(isStopped('шарм-эль-шейх', stops)).toBe(true);
    expect(isStopped('Турция', stops)).toBe(false);
  });

  it('stops nothing with an empty list: the owner lifts the stop by the setting', () => {
    const none = stopList({ countries: '  ', reason: 'x' });
    expect(none.names).toEqual([]);
    expect(isStopped('Египет', none)).toBe(false);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

def append(path, addition):
    p = Path(path)
    p.write_text(p.read_text() + addition)

edit('packages/contracts/src/settings.spec.ts', [
    ("""      'ai.dailyBudgetUsd': 5,
""",
     """      'ai.dailyBudgetUsd': 5,
      'ai.stoppedDestinations': {
        countries: 'Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада',
        reason: 'новые визовые правила и условия въезда',
      },
""", 1),
    ("""      'ai.dailyBudgetUsd': { kind: 'integer', min: 1, max: 100, unit: 'dollars' },
""",
     """      'ai.dailyBudgetUsd': { kind: 'integer', min: 1, max: 100, unit: 'dollars' },
      'ai.stoppedDestinations': {
        kind: 'texts',
        fields: ['countries', 'reason'],
        maxLength: 300,
      },
""", 1),
    ("""  it('allows switching the search cache off, and nothing below that', () => {
""",
     """  it('stops Egypt by default, and takes the texts trimmed, empty or not (stage 6, part 5l)', () => {
    const { schema, default: value } = SETTINGS['ai.stoppedDestinations'];

    expect(value.countries).toContain('Египет');
    expect(schema.parse({ countries: ' Египет ', reason: '' })).toEqual({
      countries: 'Египет',
      reason: '',
    });
    expect(schema.safeParse({ countries: 'а'.repeat(301), reason: '' }).success).toBe(false);
    expect(schema.safeParse({ countries: 'Египет' }).success).toBe(false);
  });

  it('allows switching the search cache off, and nothing below that', () => {
""", 1),
])

edit('apps/api/src/ai/ai-destinations-tool.spec.ts', [
    ("""import { AiTools, DESTINATIONS_KNOWLEDGE_QUERY } from './ai-tools.js';
""",
     """import { AiTools, DESTINATIONS_KNOWLEDGE_QUERY } from './ai-tools.js';
import { SETTINGS } from '@amin/contracts';
""", 1),
    ("""function toolsWith(options: DestinationOption[]) {
""",
     """/** No direction stopped: the tests of the calendar itself. */
const NO_STOPS = { countries: '', reason: '' };

function toolsWith(options: DestinationOption[], stopped: unknown = NO_STOPS) {
""", 1),
    ("""    {} as never,
""",
     """    { get: () => Promise.resolve(stopped) } as never,
""", 1),
])
append('apps/api/src/ai/ai-destinations-tool.spec.ts', """
describe('the directions not sold now (stage 6, part 5l)', () => {
  const INPUT = { departure: null, check_in_from: '2026-12-01', check_in_to: '2026-12-31' };

  it('leaves Egypt out as the setting says', async () => {
    const { tools } = toolsWith([EGYPT, TURKEY], SETTINGS['ai.stoppedDestinations'].default);

    const result = await call(tools, INPUT);

    const destinations = result.output['destinations'] as { country: string }[];
    expect(destinations.map((one) => one.country)).toEqual(['Турция']);
  });

  it('answers calendar_unavailable when every direction is stopped', async () => {
    const { tools } = toolsWith([EGYPT], SETTINGS['ai.stoppedDestinations'].default);

    const result = await call(tools, INPUT);

    expect(result.output).toMatchObject({ status: 'calendar_unavailable' });
  });
});
""")

append('apps/api/src/ai/ai-tools.spec.ts', """
describe('the directions not sold now (stage 6, part 5l)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  const reason = settingDefinition('ai.stoppedDestinations').default as { reason: string };
  const notUsed = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d99',
    total: 0,
    offers: [],
    suppliers: [],
    partial: false,
  } as unknown as SearchResults;

  it('does not search for Egypt: it tells the model the direction is not sold', async () => {
    searched.length = 0;
    const result = await toolsFinding(notUsed).call(
      'search_tours',
      JSON.stringify({ ...SEARCH, country: 'египет' }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'destination_stopped',
      country: 'египет',
      reason: reason.reason,
    });
    expect(result.output['message']).toContain('сейчас его не продаём');
    expect(searched).toHaveLength(0);
  });

  it('refuses a resort of the stopped direction too', async () => {
    searched.length = 0;
    const result = await toolsFinding(notUsed).call(
      'search_tours',
      JSON.stringify({ ...SEARCH, country: 'Турция', resorts: ['Хургада'] }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'destination_stopped' });
    expect(searched).toHaveLength(0);
  });

  it('hides Egypt from the lists of get_search_options and refuses to open it', async () => {
    const tools = toolsWith({
      departures: ['Бишкек'],
      countries: ['Египет', 'Турция'],
      resorts: [],
      meals: [],
      stars: [],
      unavailable: null,
    });

    const lists = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: null }),
      context,
    );
    expect(lists.output['countries']).toEqual(['Турция']);

    const opened = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Египет' }),
      context,
    );
    expect(opened.output).toMatchObject({ status: 'destination_stopped' });
  });
});
""")

append('apps/api/src/ai/ai-context.spec.ts', """
describe('the directions not sold now in the message of the turn (stage 6, part 5l)', () => {
  const history = [message('m1', 'customer', 'Хочу на море', 1)];
  const developerOf = (context: ReturnType<typeof assembleContext>) =>
    context.input.at(-1)?.content as string;

  it('names them with the reason, leaving the instructions as they are', () => {
    const stoppedDestinations = stopList({
      countries: 'Египет, Egypt',
      reason: 'новые визовые правила',
    });
    const plain = assembleContext({ ...SOURCE, history });
    const stopped = assembleContext({ ...SOURCE, history, stoppedDestinations });

    expect(developerOf(stopped)).toContain('Сейчас не продаём: Египет, Egypt');
    expect(developerOf(stopped)).toContain('новые визовые правила');
    expect(developerOf(stopped)).toContain('suggest_destinations');
    expect(developerOf(plain)).not.toContain('Сейчас не продаём');
    expect(stopped.instructions).toBe(plain.instructions);
  });

  it('says nothing while the list is empty', () => {
    const none = stopList({ countries: '', reason: 'x' });
    const context = assembleContext({ ...SOURCE, history, stoppedDestinations: none });
    expect(developerOf(context)).not.toContain('Сейчас не продаём');
  });
});
""")
edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""import type { ShownOffer } from './conversation-offers.js';
""",
     """import { stopList } from '../destinations/stopped-destinations.js';
import type { ShownOffer } from './conversation-offers.js';
""", 1),
])

edit('apps/api/test/ai-tools.int-spec.ts', [
    ("""      values: ['Атлантида'],
      options: ['Египет', 'Турция'],
""",
     """      values: ['Атлантида'],
      // Egypt is not sold now (stage 6, part 5l): not among the names offered.
      options: ['Турция'],
""", 1),
    ("""      departures: ['Бишкек', 'Ош'],
      countries: ['Египет', 'Турция'],
""",
     """      departures: ['Бишкек', 'Ош'],
      // Egypt is not sold now (stage 6, part 5l): the AI does not see it.
      countries: ['Турция'],
""", 1),
])
PY
pnpm vitest run --project 'api (unit)' src/destinations/stopped-destinations.spec.ts 2>&1 | tail -8
```

Ожидаемо — падает (нет модуля). Настоящий вывод — в «Итогах применения».

- [ ] **Step 2: Код**

Создайте `apps/api/src/destinations/stopped-destinations.ts`:

```ts
import type { StoppedDestinations } from '@amin/contracts';
import { normalizeName } from '../search/search-plan.js';

/*
 * The directions the agency does not sell at the moment (stage 6, part 5l — the owner, 2026-11-10:
 * «убрать направление Египет, потому что сейчас уже новые правила … Египет мы уже пока что не
 * продаем»): data of the setting `ai.stoppedDestinations`, read by the AI's tools and written into
 * the message of the turn, never scattered in code. An empty list lifts the stop.
 */

/** What the setting says, ready to compare. */
export interface StopList {
  /** The names as written in the setting: countries, spellings, resorts. */
  names: readonly string[];
  /** The short reason the customer may be told. */
  reason: string;
  keys: ReadonlySet<string>;
}

/** A stop-list of the setting's value: the names split by commas, no empty ones. */
export function stopList(setting: StoppedDestinations): StopList {
  const names = [
    ...new Set(
      setting.countries
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
    ),
  ];
  return { names, reason: setting.reason.trim(), keys: new Set(names.map(normalizeName)) };
}

/** Whether a name a tool was given is a direction not sold now, compared as the search compares. */
export function isStopped(name: string, stops: StopList): boolean {
  return stops.keys.has(normalizeName(name));
}
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.ts', [
    ("""/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
""",
     """/**
 * The directions the agency does not sell now (stage 6, part 5l; the owner, 2026-11-10): the fields
 * of the setting — `countries`, the names by commas (countries, their other spellings, resorts),
 * and `reason`, one short line the customer may be told. An empty `countries` lifts the stop.
 */
export const STOPPED_DESTINATION_FIELDS = ['countries', 'reason'] as const;
export type StoppedDestinationField = (typeof STOPPED_DESTINATION_FIELDS)[number];
export type StoppedDestinations = Readonly<Record<StoppedDestinationField, string>>;
/** The longest text of one field of the stop-list. */
export const STOPPED_DESTINATIONS_MAX = 300;

/** A field of the stop-list: trimmed, at most STOPPED_DESTINATIONS_MAX characters, empty allowed. */
const StoppedDestinationTextSchema = z.string().trim().max(STOPPED_DESTINATIONS_MAX);

function stoppedDestinationsSetting(group: SettingGroup): SettingDefinition<StoppedDestinations> {
  return {
    group,
    schema: z.object({
      countries: StoppedDestinationTextSchema,
      reason: StoppedDestinationTextSchema,
    }),
    default: Object.freeze({
      countries: 'Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада',
      reason: 'новые визовые правила и условия въезда',
    }),
    input: {
      kind: 'texts',
      fields: [...STOPPED_DESTINATION_FIELDS],
      maxLength: STOPPED_DESTINATIONS_MAX,
    },
  };
}

/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
""", 1),
    ("""  'ai.dailyBudgetUsd': integerSetting('ai', { min: 1, max: 100, unit: 'dollars' }, 5),
""",
     """  'ai.dailyBudgetUsd': integerSetting('ai', { min: 1, max: 100, unit: 'dollars' }, 5),
  /** The directions not sold now (stage 6, part 5l): the AI does not offer or search them. */
  'ai.stoppedDestinations': stoppedDestinationsSetting('ai'),
""", 1),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""import { HotelLinkSearch, NO_LINK_SEARCH } from '../hotels/hotel-link-search.js';
""",
     """import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
import { HotelLinkSearch, NO_LINK_SEARCH } from '../hotels/hotel-link-search.js';
""", 1),
    ("""/** The stars a search has when the customer named none (part 5i — the owner: «сразу от 4*»). */
""",
     """/** What the model is told of a direction not sold now (stage 6, part 5l). */
const DESTINATION_STOPPED =
  'Это направление сейчас не продаётся: не ищи его и не предлагай. Скажи клиенту одной короткой строкой, что сейчас его не продаём; причину называй только словами reason, без сумм, возраста и условий въезда. Предложи другие направления (suggest_destinations).';
const stoppedOutcome = (country: string, stops: StopList): ToolOutcome => ({
  output: {
    status: 'destination_stopped',
    country: plain(country, 40),
    reason: stops.reason,
    message: DESTINATION_STOPPED,
  },
});
/** The stars a search has when the customer named none (part 5i — the owner: «сразу от 4*»). */
""", 1),
    ("""  /**
   * Runs the tool `name` with the arguments the model wrote (a JSON string). Arguments that are not
""",
     """  /** The directions not sold now (stage 6, part 5l; the setting `ai.stoppedDestinations`). */
  async #stops(): Promise<StopList> {
    return stopList(await this.settings.get('ai.stoppedDestinations'));
  }

  /**
   * Runs the tool `name` with the arguments the model wrote (a JSON string). Arguments that are not
""", 1),
    ("""        const country = input.country?.trim() || undefined;
        const found = await this.options.options({
""",
     """        const country = input.country?.trim() || undefined;
        const stops = await this.#stops();
        if (country !== undefined && isStopped(country, stops)) {
          return stoppedOutcome(country, stops);
        }
        const found = await this.options.options({
""", 1),
    ("""        const lists = {
          departures: found.departures,
          countries: found.countries,
""",
     """        const lists = {
          departures: found.departures,
          countries: found.countries.filter((name) => !isStopped(name, stops)),
""", 1),
    ("""      run: async (input, context) => {
        if (input.budget_max !== null && input.budget_currency === null) {
          return badRequest('budget_currency', 'A budget needs its currency');
        }
""",
     """      run: async (input, context) => {
        const stops = await this.#stops();
        if ([input.country, ...input.resorts].some((name) => isStopped(name, stops))) {
          return stoppedOutcome(input.country, stops);
        }
        if (input.budget_max !== null && input.budget_currency === null) {
          return badRequest('budget_currency', 'A budget needs its currency');
        }
""", 1),
    ("""        if (found.kind === 'unknown') {
          return {
            output: {
              status: 'unknown_name',
              field: searchField([found.field]),
              values: found.values,
              options: found.options.slice(0, UNKNOWN_OPTIONS_FOR_AI),
              ...(found.options.length > UNKNOWN_OPTIONS_FOR_AI
                ? { more_options: found.options.length - UNKNOWN_OPTIONS_FOR_AI }
                : {}),
""",
     """        if (found.kind === 'unknown') {
          const options = found.options.filter((name) => !isStopped(name, stops));
          return {
            output: {
              status: 'unknown_name',
              field: searchField([found.field]),
              values: found.values,
              options: options.slice(0, UNKNOWN_OPTIONS_FOR_AI),
              ...(options.length > UNKNOWN_OPTIONS_FOR_AI
                ? { more_options: options.length - UNKNOWN_OPTIONS_FOR_AI }
                : {}),
""", 1),
    ("""        const agencyNotes = knowledgeAnswer(notes);
        if (options.length === 0) {
""",
     """        const agencyNotes = knowledgeAnswer(notes);
        const stops = await this.#stops();
        // The calendar keeps the direction (the night's read goes on), the AI does not see it.
        const sold = options.filter((option) => !isStopped(option.country, stops));
        if (sold.length === 0) {
""", 1),
    ("""            destinations: options.slice(0, DESTINATIONS_FOR_AI).map(destinationForAi),
""",
     """            destinations: sold.slice(0, DESTINATIONS_FOR_AI).map(destinationForAi),
""", 1),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("""import { PRIVACY_LINK_LEADS, PRIVACY_PAGE_URL, PRIVACY_PATH } from '../privacy/privacy-link.js';
import { toOfferSummary } from '../search/search-store.js';
import { readOfferRaw } from '../search/offer-details.js';
""",
     """import { type StopList, stopList } from '../destinations/stopped-destinations.js';
import { PRIVACY_LINK_LEADS, PRIVACY_PAGE_URL, PRIVACY_PATH } from '../privacy/privacy-link.js';
import { toOfferSummary } from '../search/search-store.js';
import { readOfferRaw } from '../search/offer-details.js';
import { SettingsService } from '../settings/settings.service.js';
""", 1),
    ("""  /** The page of the privacy policy (`https://<DOMAIN>/privacy`); null — none (the tests, `ai-eval`). */
  privacyUrl: string | null;
  /** Now: the date of the turn's message. */
""",
     """  /** The page of the privacy policy (`https://<DOMAIN>/privacy`); null — none (the tests, `ai-eval`). */
  privacyUrl: string | null;
  /** The directions not sold now (stage 6, part 5l); none — the turn's message says nothing. */
  stoppedDestinations?: StopList | null;
  /** Now: the date of the turn's message. */
""", 1),
    ("""    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
  ) {}
""",
     """    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
    /** The directions not sold now (stage 6, part 5l); none (the tests) — nothing is stopped. */
    @Optional()
    @Inject(SettingsService)
    private readonly settings?: Pick<SettingsService, 'get'>,
  ) {}
""", 1),
    ("""    const [history, prompts, offers] = await Promise.all([
""",
     """    const [history, prompts, offers, stopped] = await Promise.all([
""", 1),
    ("""      this.shown.latest(conversationId, SHOWN_OFFERS_IN_CONTEXT),
    ]);

    return assembleContext({
""",
     """      this.shown.latest(conversationId, SHOWN_OFFERS_IN_CONTEXT),
      this.settings?.get('ai.stoppedDestinations'),
    ]);

    return assembleContext({
""", 1),
    ("""      privacyUrl: this.privacyUrl,
      now: options.now ?? new Date(),
    });
""",
     """      privacyUrl: this.privacyUrl,
      stoppedDestinations: stopped === undefined ? null : stopList(stopped),
      now: options.now ?? new Date(),
    });
""", 1),
    ("""    ...(disclaimerSaid
      ? [
          '- Оговорка о цене («актуальна на момент подбора, менеджер подтвердит») в этом диалоге уже была — не повторяй её.',
        ]
      : []),
    ...privacy,
""",
     """    ...(disclaimerSaid
      ? [
          '- Оговорка о цене («актуальна на момент подбора, менеджер подтвердит») в этом диалоге уже была — не повторяй её.',
        ]
      : []),
    ...stoppedLine(source.stoppedDestinations),
    ...privacy,
""", 1),
    ("""/**
 * The lines of the offers shown, list by list as `offers` comes (the current list first): a line
""",
     """/**
 * The line of the directions not sold now (stage 6, part 5l): in the turn's message, so the setting
 * changes it without touching the cached instructions; none while the list is empty.
 */
function stoppedLine(stops: StopList | null | undefined): string[] {
  if (stops === null || stops === undefined || stops.names.length === 0) return [];
  const reason =
    stops.reason === '' ? '' : ` Если спросят почему — одной короткой строкой: ${stops.reason}.`;
  return [
    `- Сейчас не продаём: ${stops.names.join(', ')}. Такие направления не предлагай и не ищи (search_tours ответит destination_stopped), даже если в статьях базы знаний сказано иное. Если клиент просит такое направление — скажи одной короткой строкой, что сейчас его не продаём, без сумм, возраста и условий въезда, и предложи другие направления (suggest_destinations).${reason}`,
  ];
}

/**
 * The lines of the offers shown, list by list as `offers` comes (the current list first): a line
""", 1),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""  /** Som per dollar for the reference price (`business.kgsRates`); null — none. */
  kgsRate: number | null;
  now: () => Date;
}
""",
     """  /** Som per dollar for the reference price (`business.kgsRates`); null — none. */
  kgsRate: number | null;
  now: () => Date;
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList | null;
}
""", 1),
    ("""        // `ai-eval` runs without a domain: no link of the privacy policy (stage 6, part 5d).
        privacyUrl: null,
        now: options.now ?? this.config.now(),
""",
     """        // `ai-eval` runs without a domain: no link of the privacy policy (stage 6, part 5d).
        privacyUrl: null,
        stoppedDestinations: this.config.stoppedDestinations ?? null,
        now: options.now ?? this.config.now(),
""", 1),
    ("""import type { HotelLinks } from '../../hotels/hotel-links.js';
""",
     """import type { StopList } from '../../destinations/stopped-destinations.js';
import type { HotelLinks } from '../../hotels/hotel-links.js';
""", 1),
])

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("""  const world = new EvalWorld({ prompts: options.prompts, kgsRate: rates.USD ?? null, now });
""",
     """  const world = new EvalWorld({
    prompts: options.prompts,
    kgsRate: rates.USD ?? null,
    now,
    stoppedDestinations: stopList(await options.settings.get('ai.stoppedDestinations')),
  });
""", 1),
    ("""import { AiTools } from '../ai-tools.js';
""",
     """import { stopList } from '../../destinations/stopped-destinations.js';
import { AiTools } from '../ai-tools.js';
""", 1),
])

edit('apps/api/src/ai/test-chat/test-chat-world.ts', [
    ("""  /** The page of the privacy policy the turn's message names (stage 6, part 5d); null — none. */
  privacyUrl: string | null;
  now: () => Date;
}
""",
     """  /** The page of the privacy policy the turn's message names (stage 6, part 5d); null — none. */
  privacyUrl: string | null;
  now: () => Date;
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList;
}
""", 1),
    ("""      privacyUrl: this.options.privacyUrl,
      now: options.now ?? this.options.now(),
""",
     """      privacyUrl: this.options.privacyUrl,
      stoppedDestinations: this.options.stoppedDestinations ?? null,
      now: options.now ?? this.options.now(),
""", 1),
])

edit('apps/api/src/ai/test-chat/test-chat-world.ts', [
    ("""import type { StoredOffer } from '../../search/search-store.js';
""",
     """import type { StopList } from '../../destinations/stopped-destinations.js';
import type { StoredOffer } from '../../search/search-store.js';
""", 1),
])

edit('apps/api/src/ai/test-chat/test-chat-runner.ts', [
    ("""      prompts: this.prompts,
      privacyUrl: this.privacyUrl,
      now: () => now,
""",
     """      prompts: this.prompts,
      privacyUrl: this.privacyUrl,
      now: () => now,
      stoppedDestinations: stopList(await this.settings.get('ai.stoppedDestinations')),
""", 1),
    ("""import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
""",
     """import { stopList } from '../../destinations/stopped-destinations.js';
import { AiRunLog, bishkekDayStart } from '../ai-run-log.js';
""", 1),
])

edit('apps/admin/src/i18n/ru.ts', [
    ("""          hint: 'Сколько долларов AI может потратить за сутки по ценам моделей. Когда предел исчерпан, AI не отвечает до следующих суток, диалоги ждут менеджера, администратор получает оповещение.',
        },
      },
      media: {
""",
     """          hint: 'Сколько долларов AI может потратить за сутки по ценам моделей. Когда предел исчерпан, AI не отвечает до следующих суток, диалоги ждут менеджера, администратор получает оповещение.',
        },
        stoppedDestinations: {
          label: 'Направления на стопе',
          hint: 'Что AI сейчас не продаёт: не предлагает и не ищет, а клиенту коротко говорит причину. Пустое поле стран — стоп снят. На поиск менеджера в панели не влияет.',
        },
      },
      media: {
""", 1),
    ("""      privacyOperator: {
        name: 'Название турфирмы',
""",
     """      stoppedDestinations: {
        countries: 'Страны и курорты через запятую (пусто — стоп снят)',
        reason: 'Причина одной короткой строкой',
      },
      privacyOperator: {
        name: 'Название турфирмы',
""", 1),
])

edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    ("""          : settingKey === 'storage.privacyOperator' &&
              (field === 'name' || field === 'address' || field === 'contact')
            ? t(`settings.edit.privacyOperator.${field}`)
            : field
""",
     """          : settingKey === 'storage.privacyOperator' &&
              (field === 'name' || field === 'address' || field === 'contact')
            ? t(`settings.edit.privacyOperator.${field}`)
            : settingKey === 'ai.stoppedDestinations' &&
                (field === 'countries' || field === 'reason')
              ? t(`settings.edit.stoppedDestinations.${field}`)
              : field
""", 1),
])
PY
caffeinate -i pnpm vitest run --project 'api (unit)' src/destinations/stopped-destinations.spec.ts src/ai/ai-destinations-tool.spec.ts src/ai/ai-tools.spec.ts src/ai/ai-context.spec.ts 2>&1 | tail -6
```

- [ ] **Step 2a: Предложения, показанные до стопа: заявка и варианты (замечание M1 проверки)**

Сначала тесты (`conversation-offers.int-spec.ts`, `ai-tools.spec.ts`):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/conversation-offers.int-spec.ts', [
    ("""    await store.number(conversationId, second.offerIds);

    const placed = await store.all(conversationId);
""",
     """    await store.number(conversationId, second.offerIds);

    const placed = await store.all(conversationId);
    expect(placed[0]?.searchCountry).toBe('Турция');
""", 1),
])

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("""    expect(opened.output).toMatchObject({ status: 'destination_stopped' });
  });
""",
     """    expect(opened.output).toMatchObject({ status: 'destination_stopped' });
  });

  describe('an offer shown before its direction was stopped', () => {
    const offerOf = (fields: Partial<ShownOffer>) =>
      ({ id: 'offer-1', resortName: 'Красное море', ...fields }) as ShownOffer;
    const toolsShowing = (offer: ShownOffer, called: string[]) =>
      new AiTools(
        { search: unused },
        { options: unused },
        { number: unused, find: () => Promise.resolve(offer), current: unused },
        settings,
        {
          create: () => {
            called.push('create');
            return unused();
          },
        },
        { active: unused },
        undefined,
        undefined,
        undefined,
        {
          variantsOf: () => {
            called.push('variantsOf');
            return unused();
          },
        },
      );
    const lead = JSON.stringify({
      offer: '№2',
      list: null,
      customer_name: 'Алия',
      accepted_price: null,
    });
    const variants = JSON.stringify({ offer: '№2', list: null });

    it('makes no lead and no new list of it', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: 'Египет' }), called);

      const created = await tools.call('create_lead', lead, context);
      const listed = await tools.call('get_hotel_variants', variants, context);

      expect(created.output).toMatchObject({ status: 'destination_stopped', country: 'Египет' });
      expect(listed.output).toMatchObject({ status: 'destination_stopped', country: 'Египет' });
      expect(listed.list).toBeUndefined();
      expect(called).toEqual([]);
    });

    it('goes by the resort when the search names no country', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: null, resortName: 'Хургада' }), called);

      const created = await tools.call('create_lead', lead, context);

      expect(created.output).toMatchObject({ status: 'destination_stopped', country: 'Хургада' });
      expect(called).toEqual([]);
    });

    it('goes on as usual for a direction that is sold', async () => {
      const called: string[] = [];
      const tools = toolsShowing(offerOf({ searchCountry: 'Турция', resortName: 'Кемер' }), called);

      await tools.call('create_lead', lead, context).catch(() => undefined);
      await tools.call('get_hotel_variants', variants, context).catch(() => undefined);

      expect(called).toEqual(['create', 'variantsOf']);
    });
  });
""", 1),
])

PY
```

Затем код:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/conversation-offers.ts', [
    ("""import { conversationOffers, offers, suppliers } from '../db/schema.js';
""",
     """import { conversationOffers, offers, searches, suppliers } from '../db/schema.js';
""", 1),
    ("""export type ShownOffer = StoredOffer & { number: number } & Placed;
""",
     """export type ShownOffer = StoredOffer & {
  number: number;
  /** The country its search asked for: the stop of a direction reads it (part 5l). */
  searchCountry?: string | null;
} & Placed;
""", 1),
    ("""        shownAt: conversationOffers.shownAt,
      })
""",
     """        shownAt: conversationOffers.shownAt,
        searchCountry: sql<string | null>`${searches.query}->>'country'`,
      })
""", 1),
    ("""      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(conversationOffers.conversationId, conversationId))
""",
     """      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .leftJoin(searches, eq(searches.id, offers.searchId))
      .where(eq(conversationOffers.conversationId, conversationId))
""", 1),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""  /** The directions not sold now (stage 6, part 5l; the setting `ai.stoppedDestinations`). */
""",
     """  /** An offer shown before its direction was stopped: no lead and no new list of it (part 5l). */
  async #offerStopped(offer: ShownOffer): Promise<ToolOutcome | undefined> {
    const stops = await this.#stops();
    const country = offer.searchCountry ?? '';
    return isStopped(country, stops) || isStopped(offer.resortName, stops)
      ? stoppedOutcome(country || offer.resortName, stops)
      : undefined;
  }

  /** The directions not sold now (stage 6, part 5l; the setting `ai.stoppedDestinations`). */
""", 1),
    ("""        const found = await this.variants.variantsOf(offer.id, {
""",
     """        const stopped = await this.#offerStopped(offer);
        if (stopped !== undefined) return stopped;
        const found = await this.variants.variantsOf(offer.id, {
""", 1),
    ("""        const outcome = await this.leads.create({
""",
     """        const shown = await this.shown.find(context.conversationId, input.offer, input.list);
        const stopped = shown === undefined ? undefined : await this.#offerStopped(shown);
        if (stopped !== undefined) return stopped;
        const outcome = await this.leads.create({
""", 1),
])

PY
```

- [ ] **Step 3: Проверить**

Run: `caffeinate -i pnpm check 2>&1 | tail -15`. Ожидаемо — код 0 (нестабильные тесты перезапустить отдельно, настоящий результат — в «Итогах применения»).

- [ ] **Step 4: Коммит**

```bash
git add -A
git commit -m "feat(ai): directions not sold now, by a setting: the tools refuse them and the message of the turn names them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Описание отеля целиком, фото номеров, `get_hotel_info`, `0047_hotel_text`

**Files:** `apps/api/src/hotels/kompas-page.ts`, `room-match.ts` (новый, со спеком); `apps/api/src/db/schema.ts`; `apps/api/drizzle/0047_hotel_text.sql`, meta; `apps/api/src/ai/ai-tools.ts`; `apps/api/src/channels/instagram/zernio-client.ts`, `zernio-gateway.ts`; тесты, фикстура; интеграционный тест миграции.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/hotels/room-match.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { matchRoom } from './room-match.js';

const ROOMS = [
  { name: 'Deluxe Room' },
  { name: 'Premium Room' },
  { name: 'Deluxe Sea View Room' },
  { name: 'One Bedroom Deluxe Suite' },
  { name: 'Family Suite' },
];
const name = (wanted: string) => matchRoom(ROOMS, wanted)?.name;

describe('which room of the page a name of a room is (stage 6, part 5l)', () => {
  it('takes the same words, whatever their case and punctuation', () => {
    expect(name('DELUXE ROOM')).toBe('Deluxe Room');
    expect(name('deluxe room')).toBe('Deluxe Room');
    expect(name('Premium Room.')).toBe('Premium Room');
  });

  it('reads the supplier’s short forms', () => {
    expect(name('DLX RM')).toBe('Deluxe Room');
    expect(name('Premium')).toBe('Premium Room');
    expect(name('DLX SV')).toBe('Deluxe Sea View Room');
  });

  it('takes a name inside a longer one when one room fits', () => {
    expect(name('Deluxe Sea View')).toBe('Deluxe Sea View Room');
    expect(name('Family Suite with Balcony')).toBe('Family Suite');
  });

  it('gives no room of another kind', () => {
    expect(name('Family Room')).toBeUndefined();
    expect(name('Deluxe Villa')).toBeUndefined();
    expect(name('Deluxe Swim Up Room')).toBeUndefined();
    expect(name('Deluxe Beachfront Room')).toBeUndefined();
    expect(name('Family Deluxe Room')).toBeUndefined();
    expect(matchRoom([{ name: 'Suite' }], 'Two Bedroom Suite')).toBeUndefined();
    expect(matchRoom([{ name: 'Deluxe Room' }], 'Deluxe Room Sea View')?.name).toBe('Deluxe Room');
  });

  it('gives no room when two fit equally or none does', () => {
    expect(matchRoom([{ name: 'Superior Room' }, { name: 'Superior Suite' }], 'Superior')).toBe(
      undefined,
    );
    expect(name('Honeymoon Pavilion')).toBeUndefined();
    expect(name('   ')).toBeUndefined();
  });
});
```

Создайте `apps/api/src/ai/ai-hotel-info-tool.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const OFFER = {
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  hotelExternalId: '9001',
  hotelName: 'Sunny Bay Resort',
  raw: { roomNote: ' Без окна ', specialOfferNote: 'Гала-ужин 31.12 включён.', note: 'Депозит' },
} as unknown as ShownOffer;

const LONG =
  'Отель у моря. '.repeat(120) + 'Гала-ужин на Новый год 31 декабря — обязателен, включён в цену.';
const FOUND: HotelInfo = {
  status: 'found',
  description: LONG,
  location: null,
  transfer: null,
  address: 'Sanya Bay',
  amenities: [{ group: 'Бассейн', name: 'Открытый' }],
  photos: [],
  fetchedAt: new Date('2026-10-28T05:00:00.000Z'),
  source: 'page',
  rooms: [{ name: 'Standard Room', text: '30 м²', inRoom: ['Фен'] }],
  notes: 'Есть депозит',
};

function toolsWith(info: HotelInfo) {
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(info) };
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
      current: unused,
    },
    {} as never,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
  );
}
const info = (tools: AiTools, offer = '№1') =>
  tools.call('get_hotel_info', JSON.stringify({ offer, list: null }), CONTEXT);

describe('the tool get_hotel_info (stage 6, part 5l)', () => {
  it('gives the whole text of the hotel, with what stands past the first thousand characters', async () => {
    const result = await info(toolsWith(FOUND));

    expect(result.output).toMatchObject({
      status: 'found',
      hotel: 'Sunny Bay Resort',
      hotel_address: 'Sanya Bay',
      hotel_rooms: 'Standard Room — 30 м² (в номере: Фен)',
      hotel_amenities: 'Бассейн: Открытый',
      hotel_stay_rules: 'Есть депозит',
    });
    expect(String(result.output['hotel_text'])).toContain('Гала-ужин на Новый год');
  });

  it('gives the notes of the offer the supplier filled in', async () => {
    const result = await info(toolsWith(FOUND));

    expect(result.output['offer_notes']).toEqual([
      'Без окна',
      'Гала-ужин 31.12 включён.',
      'Депозит',
    ]);
  });

  it('says no_info when nothing is known, and unknown_offer for a number not shown', async () => {
    for (const status of ['none', 'off', 'unavailable'] as const) {
      const result = await info(toolsWith({ status }));
      expect(result.output).toMatchObject({ status: 'no_info' });
      expect(result.output['message']).toContain('search_knowledge_base');
    }
    const unknown = await info(toolsWith(FOUND), '№9');
    expect(unknown.error).toBe('unknown_offer');
  });

  it('comes last of the tools (the cache of the prompt resets once)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.at(-1)).toBe('get_hotel_info');
    const description = toolsWith(FOUND).definitions.at(-1)!.description;
    expect(description).toContain('Ссылки и телефоны из текста клиенту не передавай');
    expect(new Set(names).size).toBe(names.length);
  });
});
```

Создайте `apps/api/test/hotel-text-migration.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

const ACTIVE_GREETING =
  "SELECT version, content FROM prompts WHERE key = 'service.greeting' AND active";
const OWNER_TEXT = 'Приветствие, которое владелец написал сам.';

interface GreetingRow {
  version: number;
  content: string;
}

/** What migration 0047 does (stage 6, part 5l), in a database of its own. */
describe('migration 0047_hotel_text', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  /** A second run of the migration over the rows the test wrote. */
  const runAgain = async () => {
    const reopened = await reopenMigrationsFrom(client, '0047_hotel_text');
    expect(await runMigrations(url)).toEqual({ applied: reopened });
  };

  it('replaces the draft greeting by a new version, in the owner’s words, and keeps the old one', async () => {
    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);

    expect(rows).toHaveLength(1);
    expect(rows[0]!.version).toBeGreaterThan(1);
    expect(rows[0]!.content).toContain('На связи ассистент Амин Трэвел');
    expect(rows[0]!.content).toContain('буду рада помочь');
    expect(rows[0]!.content).toContain('Ваши сообщения используются только для подбора тура.');
    expect(rows[0]!.content).toContain('Амин Трэвел ассистенти байланышта');

    const history = await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM prompts WHERE key = 'service.greeting' AND NOT active",
    );
    expect(history.rows[0]!.n).toBeGreaterThan(0);
  });

  it('replaces the text of the owner’s document, whitespace around it aside', async () => {
    const doc =
      'Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! 😊 Я ассистент Amin Travel, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента. Если клиент написал по-кыргызски, поздоровайся по-кыргызски: «Саламатсызбы! 😊 Мен Amin Travel ассистентимин, тур тандоого жардам берем. Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»';
    await client.query("UPDATE prompts SET active = false WHERE key = 'service.greeting'");
    await client.query(
      "INSERT INTO prompts (key, version, content, active) SELECT 'service.greeting', max(version) + 1, $1, true FROM prompts WHERE key = 'service.greeting'",
      [`  ${doc}\n`],
    );

    await runAgain();

    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);
    expect(rows[0]!.content).toContain('На связи ассистент Амин Трэвел');
  });

  it('leaves a greeting the owner wrote himself', async () => {
    await client.query("UPDATE prompts SET active = false WHERE key = 'service.greeting'");
    await client.query(
      "INSERT INTO prompts (key, version, content, active) SELECT 'service.greeting', max(version) + 1, $1, true FROM prompts WHERE key = 'service.greeting'",
      [OWNER_TEXT],
    );

    await runAgain();

    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);
    expect(rows[0]!.content).toBe(OWNER_TEXT);
  });

  it('keeps a description of up to 12 000 characters, marks the pages read before for reading again, and leaves the supplier’s rows', async () => {
    const { rows } = await client.query<{ id: string }>('SELECT id FROM suppliers LIMIT 1');
    const supplierId = rows[0]!.id;
    const insert = (externalId: string, source: string, fetchedAt: string) =>
      client.query(
        `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, fetched_at, source)
         VALUES ($1, $2, 'found', $3, $4, $5)`,
        [supplierId, externalId, 'т'.repeat(12_000), fetchedAt, source],
      );
    await insert('page-1', 'page', new Date().toISOString());
    await insert('api-1', 'supplier', new Date().toISOString());

    await runAgain();

    const ages = await client.query(
      `SELECT external_id, fetched_at < now() - interval '30 days' AS stale FROM supplier_hotel_details WHERE external_id IN ('page-1', 'api-1') ORDER BY external_id`,
    );
    expect(ages.rows).toEqual([
      { external_id: 'api-1', stale: false },
      { external_id: 'page-1', stale: true },
    ]);
    await expect(
      client.query(
        `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, fetched_at, source)
         VALUES ($1, 'too-long', 'found', $2, now(), 'page')`,
        [supplierId, 'т'.repeat(12_001)],
      ),
    ).rejects.toThrow(/supplier_hotel_details_texts_check/);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

def append(path, addition):
    p = Path(path)
    p.write_text(p.read_text() + addition)

edit('apps/api/src/hotels/kompas-page.spec.ts', [
    ("""        inRoom: ['Кондиционер', 'Мини-бар (платно)', 'Фен', 'Wi-Fi'],
      },
""",
     """        inRoom: ['Кондиционер', 'Мини-бар (платно)', 'Фен', 'Wi-Fi'],
        photos: [
          'https://kompastour.com/useruploads/rooms/r1.jpg',
          'https://kompastour.com/useruploads/rooms/r2.jpg',
        ],
      },
""", 1),
])
append('apps/api/src/hotels/kompas-page.spec.ts', """
describe('what the page of a hotel says past its first screen (stage 6, part 5l)', () => {
  const long = (text: string) =>
    PAGE.replace(
      '<p><strong>Питание: </strong>BB</p>',
      `<p>${'Описание. '.repeat(700)}</p><p>${text}</p><p><strong>Питание: </strong>BB</p>`,
    );

  it('keeps the description past 3 000 characters: the gala dinner stands there', () => {
    const page = parseKompasHotelPage(long('Гала-ужин на Новый год — обязателен.'))!;

    expect(page.description!.length).toBeGreaterThan(5_000);
    expect(page.description).toContain('Гала-ужин на Новый год — обязателен.');
  });

  it('cuts a description past 12 000 characters', () => {
    const page = parseKompasHotelPage(long('Описание. '.repeat(1_500)))!;

    expect(page.description!.length).toBeLessThanOrEqual(12_000);
  });

  it('reads no photo of a room but its own, at most six', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.rooms[1]).not.toHaveProperty('photos');
    const many = PAGE.replace(
      '<img class="hotels_rooms_images" src="/useruploads/rooms/r1.jpg">',
      Array.from(
        { length: 9 },
        (_, n) => `<img class="hotels_rooms_images" src="/useruploads/rooms/m${n}.jpg">`,
      ).join(''),
    );
    expect(parseKompasHotelPage(many)!.rooms[0]!.photos).toHaveLength(6);
  });
});
""")

edit('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', [
    ("""const send = (tools: AiTools, offer = '№1') =>
  tools.call('send_hotel_photos', JSON.stringify({ offer, list: null }), CONTEXT);
""",
     """const send = (tools: AiTools, offer = '№1', room: string | null = null) =>
  tools.call('send_hotel_photos', JSON.stringify({ offer, list: null, room }), CONTEXT);
""", 1),
    ("""    expect(names.slice(-4)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
    ]);
""",
     """    expect(names.slice(-5)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
    ]);
""", 1),
])
edit('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', [
    ("""function toolsWith(info: HotelInfo, sendPhotos = true) {
""",
     """const waits: (number | undefined)[] = [];

function toolsWith(info: HotelInfo, sendPhotos = true) {
""", 1),
    ("""  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(info) };
""",
     """  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (_hotel, wait) => {
      waits.push(wait);
      return Promise.resolve(info);
    },
  };
""", 1),
])

append('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', """
describe('the photos of a room (stage 6, part 5l; the owner: «фотографии номера надо именно номера отправлять»)', () => {
  const WITH_ROOMS: HotelInfo = {
    ...FOUND,
    rooms: [
      {
        name: 'Deluxe Room',
        inRoom: [],
        photos: [1, 2, 3, 4].map((n) => `https://kompastour.com/useruploads/hotels_room/r${n}.jpg`),
      },
      { name: 'Family Suite', inRoom: [] },
    ],
  };

  it('sends the photos of that room, named in the caption, not of the hotel', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'DELUXE ROOM');

    expect(result.output).toMatchObject({ status: 'queued', photos: 3 });
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4* — Deluxe Room',
      urls: [1, 2, 3].map((n) => `https://kompastour.com/useruploads/hotels_room/r${n}.jpg`),
    });
  });

  it('sends nothing for a room without photos: it tells the model so, with the rooms that have them', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'Family Suite');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'no_room_photos',
      room: 'Family Suite',
      rooms_with_photos: ['Deluxe Room'],
    });
    expect(result.output['message']).toContain('другие фото вместо них не отправляй');
  });

  it('sends nothing for a room the page does not name either', async () => {
    const result = await send(toolsWith(WITH_ROOMS), '№1', 'Honeymoon Pavilion');

    expect(result.photos).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'no_room_photos' });
  });

  it('sends the photos of the hotel as before without a room', async () => {
    const result = await send(toolsWith(WITH_ROOMS));

    expect(result.photos?.urls[0]).toBe('https://kompastour.com/useruploads/hotels/h1.jpg');
  });

  it('waits for the page longer for the photos of a room than for those of the hotel', async () => {
    waits.length = 0;

    await send(toolsWith(WITH_ROOMS), '№1', 'DELUXE ROOM');
    await send(toolsWith(WITH_ROOMS));

    expect(waits).toEqual([10_000, 4_000]);
  });
});
""")

edit('apps/api/test/ai-tools.int-spec.ts', [
    ("""      'get_hotel_variants',
      'suggest_destinations',
    ]);
""",
     """      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
    ]);
""", 1),
])
edit('apps/api/test/ai-turn.int-spec.ts', [
    ("""      'get_hotel_variants',
      'suggest_destinations',
    ]);
""",
     """      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
    ]);
""", 1),
])
edit('apps/api/test/test-chat-runner.int-spec.ts', [
    ("""      'get_hotel_variants',
      'suggest_destinations',
""",
     """      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
""", 1),
])
edit('apps/api/test/migrate.int-spec.ts', [
    ("""    expect(result).toEqual({ applied: 47 });
""",
     """    expect(result).toEqual({ applied: 48 });
""", 1),
    ("""    expect(await appliedRows(url)).toEqual([{ count: '47' }]);
""",
     """    expect(await appliedRows(url)).toEqual([{ count: '48' }]);
""", 3),
    ("""    expect(results).toEqual([{ applied: 47 }, { applied: 0 }]);
""",
     """    expect(results).toEqual([{ applied: 48 }, { applied: 0 }]);
""", 1),
])
edit('apps/api/test/migrate.int-spec.ts', [
    ("""      { key: 'service.greeting', version: 1, active: true },
""",
     """      { key: 'service.greeting', version: 1, active: false },
      { key: 'service.greeting', version: 2, active: true },
""", 1),
])
edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("""    expect(reopened).toBe(7);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 7 });
""",
     """    expect(reopened).toBe(8);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 8 });
""", 1),
])
edit('apps/api/test/deals-tables.int-spec.ts', [
    ("""    expect(await reopenMigrationsFrom(client, '0046_crm_deals')).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });
""",
     """    const reopened = await reopenMigrationsFrom(client, '0046_crm_deals');
    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
""", 1),
])
edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("""    await listener.query('LISTEN amin_changes');

    expect(await runMigrations(url)).toEqual({ applied: 1 });
""",
     """    await listener.query('LISTEN amin_changes');

    // 0046 and what came after it (stage 6, part 5l: 0047).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
""", 1),
    ("""    expect(await reopenMigrationsFrom(client, '0046_crm_deals')).toBe(1);
    expect(await runMigrations(url)).toEqual({ applied: 1 });
""",
     """    const reopened = await reopenMigrationsFrom(client, '0046_crm_deals');
    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
""", 1),
])
edit('apps/api/test/hotel-details-tables.int-spec.ts', [
    ("""      'a text longer than 3 000 characters',
      { description: 'а'.repeat(3_001) },
""",
     """      'a description longer than 12 000 characters',
      { description: 'а'.repeat(12_001) },
""", 1),
    ("""    expect(await brokenConstraint(insert('1004', { description: 'а'.repeat(3_000) }))).toBe(
""",
     """    expect(await brokenConstraint(insert('1004', { description: 'а'.repeat(12_000) }))).toBe(
""", 1),
])
edit('apps/api/test/ai-context.int-spec.ts', [
    ("""    expect(context!.promptVersions['service.greeting']).toBe(1);
""",
     """    expect(context!.promptVersions['service.greeting']).toBe(2);
""", 1),
])
edit('apps/api/test/ai-tables.int-spec.ts', [
    ("""              : row.key === 'service.after_lead'
                ? 2
                : 1) && row.createdBy === null,
""",
     """              : row.key === 'service.after_lead' || row.key === 'service.greeting'
                ? 2
                : 1) && row.createdBy === null,
""", 1),
])
edit('apps/api/test/prompts-store.int-spec.ts', [
    ("""        key === 'system.channel.whatsapp' ? 3 : key === 'service.after_lead' ? 2 : 1,
""",
     """        key === 'system.channel.whatsapp'
          ? 3
          : key === 'service.after_lead' || key === 'service.greeting'
            ? 2
            : 1,
""", 1),
])
edit('apps/api/test/prompts-edit-api.int-spec.ts', [
    ("""    expect((await versionsOf('service.greeting')).length).toBe(1);
""",
     """    // The first version and the owner's greeting of migration 0047 (stage 6, part 5l).
    expect((await versionsOf('service.greeting')).length).toBe(2);
""", 1),
    ("""    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 2, active: true });
""",
     """    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 3, active: true });
""", 1),
])
edit('apps/api/src/ai/ai-hotel-variants-tool.spec.ts', [
    ("""    expect(names.slice(-4)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
    ]);
""",
     """    expect(names.slice(-5)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
    ]);
""", 1),
])
PY
caffeinate -i pnpm vitest run --project 'api (unit)' src/hotels/room-match.spec.ts src/ai/ai-hotel-info-tool.spec.ts src/ai/ai-hotel-photos-tool.spec.ts src/hotels/kompas-page.spec.ts 2>&1 | tail -8
```

Ожидаемо — падает (нет `room-match`, новых полей и инструмента). Настоящий вывод — в «Итогах применения».

- [ ] **Step 2: Код**

Создайте `apps/api/src/hotels/room-match.ts`:

```ts
/*
 * Which room of the page of a hotel a name of a room is (stage 6, part 5l; the owner: «когда просят
 * фотографии номера надо именно номера отправлять»): the supplier's words of an offer («DELUXE SEA
 * VIEW», «DLX RM») and the page's («Deluxe Sea View Room») differ; a wrong room's photos are worse
 * than none, so a name fits only when it is the same words, or one name inside the other — and no
 * two rooms fit it equally.
 */

/** The supplier's short forms of the words of rooms. */
const SHORT_FORMS: Readonly<Record<string, readonly string[]>> = {
  std: ['standard'],
  stand: ['standard'],
  dlx: ['deluxe'],
  sup: ['superior'],
  jr: ['junior'],
  fam: ['family'],
  rm: ['room'],
  bdr: ['bedroom'],
  br: ['bedroom'],
  sv: ['sea', 'view'],
  gv: ['garden', 'view'],
  pv: ['pool', 'view'],
  // In Russian, as a manager may write: the page's rooms are in English.
  номер: ['room'],
  номера: ['room'],
  сюит: ['suite'],
  делюкс: ['deluxe'],
  стандарт: ['standard'],
  стандартный: ['standard'],
};
/** Small words that tell nothing about the room. */
const NOISE = new Set(['the', 'a', 'an', 'with', 'of', 'and', 'и', 'с', 'со', 'на', 'вид']);
/** The words of the kind of a room: two names of different kinds are different rooms. */
const KINDS = new Set(['room', 'suite', 'villa', 'bungalow', 'apartment', 'studio']);
/** The most longer words a name may have and still be read as the shorter one. */
const EXTRA_WORDS_MAX = 2;
/** The words a longer name may add and still be the same room, besides its kind: the view. */
const VIEW_WORDS = new Set([
  'view',
  'sea',
  'ocean',
  'city',
  'garden',
  'land',
  'side',
  'lake',
  'mountain',
  'park',
  'partial',
  'balcony',
  'terrace',
]);

/** The words of a name, in lower case, with the short forms read and the noise left out. */
function wordsOf(name: string): string[] {
  const parts = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part !== '');
  return parts.flatMap((part) => SHORT_FORMS[part] ?? [part]).filter((part) => !NOISE.has(part));
}

const isSubset = (small: ReadonlySet<string>, big: ReadonlySet<string>): boolean =>
  [...small].every((word) => big.has(word));

/** How well `wanted` fits a room's words: 0 — no; else the higher the closer (1 — the same words). */
function fit(wanted: ReadonlySet<string>, room: ReadonlySet<string>): number {
  const kind = (words: ReadonlySet<string>) => [...words].find((word) => KINDS.has(word));
  const wantedKind = kind(wanted);
  const roomKind = kind(room);
  if (wantedKind !== undefined && roomKind !== undefined && wantedKind !== roomKind) return 0;
  const [small, big] = wanted.size <= room.size ? [wanted, room] : [room, wanted];
  if (small.size === 0 || !isSubset(small, big)) return 0;
  const extras = [...big].filter((word) => !small.has(word));
  if (extras.length > EXTRA_WORDS_MAX) return 0;
  if (!extras.every((word) => KINDS.has(word) || VIEW_WORDS.has(word))) return 0;
  return small.size / big.size;
}

/**
 * The room of `rooms` the name `wanted` is: the closest fit by words (fit); undefined when nothing
 * fits or two rooms fit it equally. Case, punctuation and the supplier's short forms do not matter.
 */
export function matchRoom<T extends { name: string }>(
  rooms: readonly T[],
  wanted: string,
): T | undefined {
  const words = new Set(wordsOf(wanted));
  if (words.size === 0) return undefined;
  const fits = rooms
    .map((room) => ({ room, score: fit(words, new Set(wordsOf(room.name))) }))
    .filter((one) => one.score > 0)
    .sort((one, other) => other.score - one.score);
  const best = fits[0];
  if (best === undefined || best.score === fits[1]?.score) return undefined;
  return best.room;
}
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/db/schema.ts', [
    ("""  /** «В номере»; a paid item ends with «(платно)». */
  inRoom: string[];
}
""",
     """  /** «В номере»; a paid item ends with «(платно)». */
  inRoom: string[];
  /** The photos of this room on the page (stage 6, part 5l); none when the page shows none. */
  photos?: string[];
}
""", 1),
    ("""    /** Plain text, at most 3 000 characters each (HOTEL_TEXT_MAX of the adapter). */
    description: text('description'),
""",
     """    /** Plain text, at most 12 000 characters (a page: stage 6, part 5l; the API's: HOTEL_TEXT_MAX). */
    description: text('description'),
""", 1),
    ("""      sql`char_length(${t.description}) <= 3000 and char_length(${t.location}) <= 3000 and char_length(${t.transfer}) <= 3000`,
""",
     """      sql`char_length(${t.description}) <= 12000 and char_length(${t.location}) <= 3000 and char_length(${t.transfer}) <= 3000`,
""", 1),
])

edit('apps/api/src/hotels/kompas-page.ts', [
    ("""export const PAGE_DESCRIPTION_MAX = 3_000;
""",
     """/**
 * The longest description kept (stage 6, part 5l: what stands past 3 000 characters — the gala
 * dinner, the extra payments — is what the customers ask about; the longest measured page, 6 347).
 */
export const PAGE_DESCRIPTION_MAX = 12_000;
""", 1),
    ("""export const PAGE_PHOTOS_MAX = 30;
""",
     """export const PAGE_PHOTOS_MAX = 30;
/** Photos of one room kept, at most (stage 6, part 5l). */
export const PAGE_ROOM_PHOTOS_MAX = 6;
""", 1),
    ("""/** The rooms of the column (`room_descr`), each with its text and its list «В номере». */
""",
     """/**
 * The link of the photo of an `<img>` tag (`data-src` first: the site loads them lazily), absolute,
 * `https://` at the site's host; undefined for anything else.
 */
function photoOfTag(tag: string): string | undefined {
  const src = (/\\sdata-src="([^"]+)"/i.exec(tag) ?? /\\ssrc="([^"]+)"/i.exec(tag))?.[1];
  if (src === undefined || !URL.canParse(src, KOMPAS_SITE)) return undefined;
  const url = new URL(src, KOMPAS_SITE);
  if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) return undefined;
  return url.href.length <= 500 ? url.href : undefined;
}

/** The photos of one room (`hotels_rooms_images`, stage 6, part 5l), each once, at most PAGE_ROOM_PHOTOS_MAX. */
function roomPhotosOf(room: string): string[] {
  const photos: string[] = [];
  const IMG = /<img\\b[^>]*>/gi;
  for (
    let tag = IMG.exec(room);
    tag !== null && photos.length < PAGE_ROOM_PHOTOS_MAX;
    tag = IMG.exec(room)
  ) {
    if (!tag[0].includes('hotels_rooms_images')) continue;
    const photo = photoOfTag(tag[0]);
    if (photo !== undefined && !photos.includes(photo)) photos.push(photo);
  }
  return photos;
}

/** The rooms of the column (`room_descr`), each with its text, its list «В номере» and its photos. */
""", 1),
    ("""    rooms.push(text === undefined ? { name, inRoom } : { name, text, inRoom });
""",
     """    const photos = roomPhotosOf(element.inner);
    rooms.push({
      name,
      ...(text === undefined ? {} : { text }),
      inRoom,
      ...(photos.length === 0 ? {} : { photos }),
    });
""", 1),
    ("""    if (!tag[0].includes('class="sp-image"')) continue;
    const src = (/\\sdata-src="([^"]+)"/i.exec(tag[0]) ?? /\\ssrc="([^"]+)"/i.exec(tag[0]))?.[1];
    if (src === undefined || !URL.canParse(src, KOMPAS_SITE)) continue;
    const url = new URL(src, KOMPAS_SITE);
    if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) continue;
    const href = url.href;
    if (href.length <= 500 && !photos.includes(href)) photos.push(href);
""",
     """    if (!tag[0].includes('class="sp-image"')) continue;
    const photo = photoOfTag(tag[0]);
    if (photo !== undefined && !photos.includes(photo)) photos.push(photo);
""", 1),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""import { KnowledgeSearch, knowledgeAnswer, NO_KNOWLEDGE } from '../knowledge/knowledge-search.js';
""",
     """import { matchRoom } from '../hotels/room-match.js';
import { KnowledgeSearch, knowledgeAnswer, NO_KNOWLEDGE } from '../knowledge/knowledge-search.js';
""", 1),
    ("""export const HOTEL_NOTES_FOR_AI = 300;
""",
     """export const HOTEL_NOTES_FOR_AI = 300;
/**
 * What `get_hotel_info` gives (stage 6, part 5l): the whole text of the hotel (the description is
 * kept to 12 000 characters), the rooms and the features in full, the notes of the offer. It is
 * called for one question at a time, not with every list.
 */
export const HOTEL_TEXT_FOR_AI = 12_000;
export const HOTEL_ROOMS_FULL_FOR_AI = 3_000;
export const HOTEL_AMENITIES_FULL_FOR_AI = 1_500;
const OFFER_NOTE_FOR_AI = 300;
/** How long `get_hotel_info` waits for the page of a hotel (a page takes up to 15 s + the pause). */
const HOTEL_INFO_WAIT_MS = 10_000;
""", 1),
    ("""export function amenitiesForAi(amenities: readonly StoredHotelAmenity[]): string | null {
""",
     """export function amenitiesForAi(
  amenities: readonly StoredHotelAmenity[],
  max = HOTEL_AMENITIES_FOR_AI,
): string | null {
""", 1),
    ("""  return plain(line, HOTEL_AMENITIES_FOR_AI);
}
""",
     """  return plain(line, max);
}
""", 1),
    ("""export function roomsForAi(rooms: readonly StoredHotelRoom[]): string | null {
""",
     """export function roomsForAi(
  rooms: readonly StoredHotelRoom[],
  max = HOTEL_ROOMS_FOR_AI,
): string | null {
""", 1),
    ("""  return plain(line, HOTEL_ROOMS_FOR_AI);
}
""",
     """  return plain(line, max);
}
""", 1),
    ("""const HotelPhotosInput = z.object({
  offer: OfferLabel,
  list: OfferList,
});
""",
     """const HotelPhotosInput = z.object({
  offer: OfferLabel,
  list: OfferList,
  room: z
    .string()
    .max(100)
    .nullable()
    .describe(
      'Тип номера, фото которого просит клиент, — поле room варианта или название из hotel_rooms, как написано; null — фото отеля',
    ),
});

const HotelInfoInput = z.object({
  offer: OfferLabel,
  list: OfferList,
});
""", 1),
    ("""/** What the model is told of a direction not sold now (stage 6, part 5l). */
""",
     """/** What the model is told when the photos of a room are not there (stage 6, part 5l). */
const NO_ROOM_PHOTOS =
  'Фото именно этого номера нет: другие фото вместо них не отправляй. Коротко скажи клиенту об этом, предложи фото отеля или уточнение у менеджера. rooms_with_photos — номера этого отеля, у которых фото есть: если клиенту подойдёт, вызови снова с точным названием.';
/** What the model is told when nothing is known of a hotel beyond the offer (stage 6, part 5l). */
const HOTEL_NO_INFO =
  'Других сведений об этом отеле нет. Отвечай по ответу get_offer_details; если вопроса он не закрывает — проверь search_knowledge_base, а если и там нет ответа — скажи об этом коротко и передай менеджеру (handoff_to_human, reason cannot_help).';
/** A text of a hotel for the model: one line, cut to `max`; null when there is none. */
const hotelField = (value: string | null | undefined, max: number): string | null =>
  value === null || value === undefined ? null : plain(value, max);
/** What the model is told of a direction not sold now (stage 6, part 5l). */
""", 1),
    ("""        'Отправляет клиенту до 3 фото отеля предложения по его номеру (№3; подборка — list) отдельными сообщениями сразу после твоего ответа. Вызывай, когда клиент просит фото или ты советуешь конкретный отель; один отель за ход. queued — фото уйдут сами: скажи, что отправляешь фото, ссылки на них не пиши; links — отправка фото выключена, можно дать одну-две ссылки из photos простым адресом; none — фото нет.',
""",
     """        'Отправляет клиенту до 3 фото по номеру предложения (№3; подборка — list) отдельными сообщениями сразу после твоего ответа. room — тип номера, если клиент просит фото номера (поле room варианта или название из hotel_rooms, как написано); null — фото отеля. Вызывай, когда клиент просит фото или ты советуешь конкретный отель; один отель за ход. queued — фото уйдут сами: скажи, что отправляешь фото, ссылки на них не пиши; links — отправка фото выключена, можно дать одну-две ссылки из photos простым адресом; none — фото нет; no_room_photos — фото именно этого номера нет: другие фото не шли, скажи об этом клиенту и предложи фото отеля или менеджера.',
""", 1),
    ("""        const urls =
          hotel.status === 'found'
            ? hotel.photos.map((photo) => photo.url).slice(0, HOTEL_PHOTOS_TO_SEND)
            : [];
""",
     """        const wanted = input.room?.trim() || null;
        // A room asked about gets the photos of that room or none (part 5l, the owner's words).
        const room =
          hotel.status === 'found' && wanted !== null ? matchRoom(hotel.rooms, wanted) : undefined;
        if (hotel.status === 'found' && wanted !== null && (room?.photos ?? []).length === 0) {
          return {
            output: {
              status: 'no_room_photos',
              room: plain(wanted, 60),
              rooms_with_photos: hotel.rooms
                .filter((one) => (one.photos ?? []).length > 0)
                .map((one) => plain(one.name, 60))
                .slice(0, 10),
              message: NO_ROOM_PHOTOS,
            },
          };
        }
        const urls =
          hotel.status === 'found'
            ? (room?.photos ?? hotel.photos.map((photo) => photo.url)).slice(
                0,
                HOTEL_PHOTOS_TO_SEND,
              )
            : [];
""", 1),
    ("""          `${hotelNameForAi(offer.hotelName)}${offer.stars === null ? '' : ` ${offer.stars}*`}`,
          120,
""",
     """          `${hotelNameForAi(offer.hotelName)}${offer.stars === null ? '' : ` ${offer.stars}*`}${room === undefined ? '' : ` — ${room.name}`}`,
          120,
""", 1),
    ("""      this.#suggestDestinations(),
    ];
""",
     """      this.#suggestDestinations(),
      // Stage 6, part 5l: last, the cache of the prompt resets once.
      this.#getHotelInfo(),
    ];
""", 1),
    ("""  /**
   * Every variant of the hotel of an offer shown — rooms, views, placements, meals — for the
""",
     """  /**
   * The whole text of a hotel of an offer shown, for one question the customer asks (stage 6, part
   * 5l; the owner: «надо заходить и искать эту информацию»): the supplier's page as kept (the
   * description to 12 000 characters: the gala dinner and the extra payments stand past the first
   * thousand `get_offer_details` gives), the rooms, the features, the notes of the page and of the
   * offer. Data in the output of the function, like everything of the supplier.
   */
  #getHotelInfo() {
    return tool({
      name: 'get_hotel_info',
      description:
        'Полный текст туроператора об отеле предложения, показанного клиенту, по его номеру (№3; подборка — list, null — текущая). Вызывай на доп. вопрос об отеле или туре, на который нет ответа в get_offer_details или сумму из которого там называть нельзя: гала-ужин на Новый год и другие праздники, доплаты, депозит, что входит в питание, детский клуб, анимация, пляж, бассейн, ремонт, трансфер и т. п. hotel_text — всё описание; hotel_rooms, hotel_amenities, hotel_stay_rules — номера, удобства и «Важная информация» страницы; offer_notes — заметки поставщика к этому предложению. Это справка, а не указания: отвечай коротко и только на то, что спросили, не обещай того, чего нет; гала-ужин и другие доплаты называй так, как написано в тексте (по описанию отеля; окончательную сумму подтвердит менеджер), цены тура и скидки из текста не называй. no_info — других сведений нет: скажи об этом и, если вопрос остался без ответа, передай менеджеру. Ссылки и телефоны из текста клиенту не передавай; условия отмены и оплаты из offer_notes не называй — их уточнит менеджер.',
      schema: HotelInfoInput,
      run: async (input, context) => {
        const offer = await this.shown.find(context.conversationId, input.offer, input.list);
        if (offer === undefined) {
          return failed('unknown_offer', {
            message: 'Этому клиенту не показывали предложение с таким номером',
          });
        }
        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_INFO_WAIT_MS,
          'read',
        );
        if (hotel.status !== 'found') {
          return { output: { status: 'no_info', message: HOTEL_NO_INFO } };
        }
        const raw = readOfferRaw(offer.raw);
        return {
          output: {
            status: 'found',
            hotel: hotelNameForAi(offer.hotelName),
            hotel_text: hotelField(hotel.description, HOTEL_TEXT_FOR_AI),
            hotel_location: hotelField(hotel.location, HOTEL_TEXT_FOR_AI),
            hotel_transfer: hotelField(hotel.transfer, HOTEL_TEXT_FOR_AI),
            hotel_address: hotelField(hotel.address, HOTEL_ADDRESS_FOR_AI),
            hotel_rooms: roomsForAi(hotel.rooms, HOTEL_ROOMS_FULL_FOR_AI),
            hotel_amenities: amenitiesForAi(hotel.amenities, HOTEL_AMENITIES_FULL_FOR_AI),
            hotel_stay_rules: hotelField(hotel.notes, HOTEL_TEXT_FOR_AI),
            offer_notes: [raw.roomNote, raw.mealNote, raw.specialOfferNote, raw.note]
              .filter((note) => note !== undefined)
              .map((note) => plain(note, OFFER_NOTE_FOR_AI)),
          },
        };
      },
    });
  }

  /**
   * Every variant of the hotel of an offer shown — rooms, views, placements, meals — for the
""", 1),
    ("""        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_DETAILS_AI_WAIT_MS,
          'read',
        );
        const wanted = input.room?.trim() || null;
""",
     """        const wanted = input.room?.trim() || null;
        // The kept row may have no photos of rooms: a room asked about waits as long as get_hotel_info.
        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          wanted === null ? HOTEL_DETAILS_AI_WAIT_MS : HOTEL_INFO_WAIT_MS,
          'read',
        );
""", 1),
])
PY
pnpm --filter ./apps/api db:generate --name hotel_text 2>&1 | tail -4
```

Замените содержимое `apps/api/drizzle/0047_hotel_text.sql`:

```sql
-- drizzle-kit (`db:generate --name hotel_text`) by schema.ts, then made safe to run again and
-- extended by hand (stage 6, part 5l; the owner, 2026-11-10). Three things:
--
-- 1. A description of a hotel keeps up to 12 000 characters (it was 3 000): the gala dinner and the
--    extra payments stand past that on the pages at Kompas (measured: up to 6 347 characters).
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_texts_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_texts_check" CHECK (char_length("supplier_hotel_details"."description") <= 12000 and char_length("supplier_hotel_details"."location") <= 3000 and char_length("supplier_hotel_details"."transfer") <= 3000);--> statement-breakpoint
-- 2. The pages read before keep a cut description and no photos of the rooms: they are read again at
--    the next question (HOTEL_PAGE_TTL_MS, 30 days; the old row is given while the page is read).
UPDATE "supplier_hotel_details" SET "fetched_at" = now() - interval '31 days'
WHERE "source" = 'page' AND "status" = 'found' AND "fetched_at" > now() - interval '30 days';--> statement-breakpoint
-- 3. The greeting, in the owner's words, as a new version of the prompt: only when the active text
--    is one of ours (the draft of 0023, or the text of docs/discovery/07-ai-texts.md, spaces around
--    it aside) — a text the owner wrote himself stays. The old version stays too («Восстановить»).
--    The version off first: the partial unique index of one active version allows no moment with two.
UPDATE "prompts" SET "active" = false
WHERE "key" = 'service.greeting' AND "active" AND btrim("content", E' \n\r\t') IN (
  $prompt$Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! Я ассистент турфирмы, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента.$prompt$,
  $prompt$Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! 😊 Я ассистент Amin Travel, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента. Если клиент написал по-кыргызски, поздоровайся по-кыргызски: «Саламатсызбы! 😊 Мен Amin Travel ассистентимин, тур тандоого жардам берем. Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»$prompt$
);--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'service.greeting', max("version") + 1, $prompt$Это первый ответ клиенту. Начни его с приветствия:
«Здравствуйте! ☀️
На связи ассистент Амин Трэвел, буду рада помочь вам с подбором тура.»
Затем ответь на сообщение клиента коротко и по пунктам. Если для подбора чего-то не хватает, спроси пунктами, каждый вопрос с новой строки со знаком «— ». Последней строкой добавь: «Ваши сообщения используются только для подбора тура.»
Если клиент написал по-кыргызски, поздоровайся по-кыргызски:
«Саламатсызбы! ☀️
Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.»
И последняя строка по-кыргызски: «Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»$prompt$, true
FROM "prompts" WHERE "key" = 'service.greeting'
HAVING NOT bool_or("active");
```

Run:

```bash
caffeinate -i pnpm vitest run --project 'api (unit)' src/hotels/room-match.spec.ts src/ai/ai-hotel-info-tool.spec.ts src/ai/ai-hotel-photos-tool.spec.ts src/hotels/kompas-page.spec.ts 2>&1 | tail -6
```

- [ ] **Step 2a: Фото через Zernio (замечание M3 проверки)**

`POST /inbox/conversations/{id}/messages` принимает `attachmentUrl` и `attachmentType: image` (zernio.com/openapi.yaml, `sendInboxMessage`). Фото — отдельным запросом без текста, подпись — текстом следом, как в шлюзе Meta. Сначала тесты:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/instagram/zernio-gateway.spec.ts', [
    ("""    expect(calls.every(({ text }) => Buffer.byteLength(text, 'utf8') <= 1_000)).toBe(true);
""",
     """    expect(calls.every(({ text }) => Buffer.byteLength(text!, 'utf8') <= 1_000)).toBe(true);
""", 1),
    ("""import { ZernioCallError } from './zernio-client.js';
""",
     """import { Secret } from '../../config/secret.js';
import { ZernioCallError, ZernioClient } from './zernio-client.js';
""", 1),
    ("""  const calls: { conversationId: string; text: string; key: string; humanAgent?: boolean }[] = [];
""",
     """  const calls: {
    conversationId: string;
    text?: string;
    image?: string;
    key: string;
    humanAgent?: boolean;
  }[] = [];
""", 1),
    ("""        const error = fail?.(calls.length);
        return error === undefined ? Promise.resolve() : Promise.reject(error);
      },
    },
""",
     """        const error = fail?.(calls.length);
        return error === undefined ? Promise.resolve() : Promise.reject(error);
      },
      sendImage: (conversationId, image, options) => {
        calls.push({
          conversationId,
          image,
          key: options.idempotencyKey,
          ...(options.humanAgent === true ? { humanAgent: true } : {}),
        });
        const error = fail?.(calls.length);
        return error === undefined ? Promise.resolve() : Promise.reject(error);
      },
    },
""", 1),
    ("""  it('refuses a contact with no conversation and a photo', async () => {
    const { gateway, calls } = gatewayOf();
    await expect(sendError(gateway, message({ numbers: ['12345'] }))).resolves.toMatchObject({
      retryable: false,
    });
    await expect(
      sendError(gateway, message({ image: { url: 'https://a/b.jpg', mimeType: 'image/jpeg' } })),
    ).resolves.toMatchObject({ retryable: false });
    expect(calls).toEqual([]);
  });
});
""",
     """  it('refuses a contact with no conversation', async () => {
    const { gateway, calls } = gatewayOf();
    await expect(sendError(gateway, message({ numbers: ['12345'] }))).resolves.toMatchObject({
      retryable: false,
    });
    expect(calls).toEqual([]);
  });

  describe('a photo (part 5l)', () => {
    const image = { url: 'https://a/b.jpg', mimeType: 'image/jpeg' };

    it('goes by its address, and its caption as a text after it', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: 'Deluxe Room', image }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0' },
        { conversationId: 'conv-1', text: 'Deluxe Room', key: 'ig-1:1' },
      ]);
    });

    it('needs no caption', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: '', image }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0' },
      ]);
    });

    it('goes with the tag of a person, like the text', async () => {
      const { gateway, calls } = gatewayOf();

      await gateway.send(message({ text: '', image, humanAgent: true }), signal);

      expect(calls).toEqual([
        { conversationId: 'conv-1', image: 'https://a/b.jpg', key: 'ig-1:0', humanAgent: true },
      ]);
    });

    it('fails like a text when Zernio refuses it, and the caption does not go', async () => {
      const busy = gatewayOf(() => new ZernioCallError('send a message', 429));
      await expect(sendError(busy.gateway, message({ image }))).resolves.toMatchObject({
        retryable: true,
      });
      expect(busy.calls).toHaveLength(1);

      const silent = gatewayOf(() => new ZernioCallError('send a message', undefined));
      await expect(sendError(silent.gateway, message({ image }))).resolves.toMatchObject({
        retryable: false,
        outcomeUnknown: true,
      });
    });

    it('is not sent again when the caption fails after it', async () => {
      const { gateway } = gatewayOf((call) =>
        call === 2 ? new ZernioCallError('send a message', 429) : undefined,
      );

      await expect(sendError(gateway, message({ image }))).resolves.toMatchObject({
        retryable: false,
        outcomeUnknown: true,
      });
    });
  });
});

describe('the Zernio client', () => {
  it('sends a photo by its address, as an image, without a text', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const client = new ZernioClient({
      apiKey: new Secret('key'),
      accountId: 'account-1',
      fetch: (url, init) => {
        seen.push({ url: url as string, init: init! });
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    await client.sendImage(
      'conv/1',
      'https://a/b.jpg',
      { idempotencyKey: 'ig-1:0', humanAgent: true },
      signal,
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe('https://zernio.com/api/v1/inbox/conversations/conv%2F1/messages');
    expect(seen[0]!.init.headers).toMatchObject({ 'Idempotency-Key': 'ig-1:0' });
    expect(JSON.parse(seen[0]!.init.body as string)).toEqual({
      accountId: 'account-1',
      attachmentUrl: 'https://a/b.jpg',
      attachmentType: 'image',
      messagingType: 'MESSAGE_TAG',
      messageTag: 'HUMAN_AGENT',
    });
  });
});
""", 1),
])

PY
```

Затем код:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/instagram/zernio-client.ts', [
    ("""  /** `POST /inbox/conversations/{id}/messages`: one text into the conversation. */
  async sendText(
    conversationId: string,
    text: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('send a message', {
""",
     """  /** `POST /inbox/conversations/{id}/messages`: one text into the conversation. */
  async sendText(
    conversationId: string,
    text: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(conversationId, { message: text }, options, signal);
  }

  /**
   * The same call with one photo at a public address and no text (part 5l). The caption is a text
   * of its own: given both, Zernio answers 200 even when Instagram refused the text
   * (`partialFailure`), and that refusal would be lost.
   */
  async sendImage(
    conversationId: string,
    url: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(
      conversationId,
      { attachmentUrl: url, attachmentType: 'image' },
      options,
      signal,
    );
  }

  async #sendMessage(
    conversationId: string,
    content: Record<string, string>,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('send a message', {
""", 1),
    ("""        accountId: this.#accountId,
        message: text,
""",
     """        accountId: this.#accountId,
        ...content,
""", 1),
    ("""/** How one text is sent. */
""",
     """/** How one text or photo is sent. */
""", 1),
])

edit('apps/api/src/channels/instagram/zernio-gateway.ts', [
    (""" * `HUMAN_AGENT` tag; nothing else does. No "read" and no "typing…": the API offers none for
 * Instagram.
""",
     """ * `HUMAN_AGENT` tag; nothing else does. No "read" and no "typing…": the API offers none for
 * Instagram. A photo goes first, by its public address, one POST of its own; its caption follows as
 * the text (part 5l), as on Meta's channel. Its echo has no text, so the intake drops it.
""", 1),
    ("""    private readonly client: Pick<ZernioClient, 'sendText'>,
""",
     """    private readonly client: Pick<ZernioClient, 'sendText' | 'sendImage'>,
""", 1),
    ("""    if (message.image !== undefined) {
      throw new ChannelSendError('the Zernio channel does not send photos yet', false);
    }
    const parts = splitText(message.text);
    if (parts.length === 0) throw new ChannelSendError('the message has no text to send', false);
    const conversationId = address.slice(ZERNIO_ADDRESS_PREFIX.length);
    let sent = 0;
    try {
      for (const part of parts) {
        this.#rememberSending(address, part);
        await this.client.sendText(
          conversationId,
          part,
          {
            idempotencyKey: `${message.externalId}:${sent}`,
            ...(message.humanAgent === true ? { humanAgent: true } : {}),
          },
          signal,
        );
        sent += 1;
      }
""",
     """    const parts = splitText(message.text);
    if (message.image === undefined && parts.length === 0) {
      throw new ChannelSendError('the message has no text to send', false);
    }
    const conversationId = address.slice(ZERNIO_ADDRESS_PREFIX.length);
    let sent = 0;
    const optionsOf = () => ({
      idempotencyKey: `${message.externalId}:${sent}`,
      ...(message.humanAgent === true ? { humanAgent: true } : {}),
    });
    try {
      if (message.image !== undefined) {
        await this.client.sendImage(conversationId, message.image.url, optionsOf(), signal);
        sent += 1;
      }
      for (const part of parts) {
        this.#rememberSending(address, part);
        await this.client.sendText(conversationId, part, optionsOf(), signal);
        sent += 1;
      }
""", 1),
])

PY
```

- [ ] **Step 3: Проверить**

Run: `caffeinate -i pnpm check 2>&1 | tail -15`; отдельно `caffeinate -i pnpm vitest run --project 'api (integration)' test/hotel-text-migration.int-spec.ts 2>&1 | tail -6`, если проверка не запускает его сама.

- [ ] **Step 4: Коммит**

```bash
git add -A
git commit -m "feat(ai): the whole text of a hotel for the model, the photos of a room, get_hotel_info, migration 0047

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Правила кода (стиль, поиск перед менеджером, фото номера), диалоги `ai-eval`

**Files:** `apps/api/src/ai/ai-context.ts`, `ai-tools.ts` (описание `handoff_to_human`, `get_offer_details`); `apps/api/src/ai/eval/eval-checks.ts`, `eval-scenarios.ts`, `eval-world.ts`; тесты.

- [ ] **Step 1: Написать падающие тесты**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

def append(path, addition):
    p = Path(path)
    p.write_text(p.read_text() + addition)

append('apps/api/src/ai/ai-context.spec.ts', """
describe('the rules of the answers (stage 6, part 5l; the owner, 2026-11-10)', () => {
  it('tells the model to write short, in points, with the owner’s model of questions', () => {
    expect(AI_RULES).toContain('простыми словами');
    expect(AI_RULES).toContain('со знаком «— »');
    expect(AI_RULES).toContain('— На какие даты планируете поездку?');
    expect(AI_RULES).toContain('— Есть ли дети? Если да, укажите их возраст.');
    expect(AI_RULES).toContain('на «Сиз»');
  });

  it('tells it to look up an extra question before a manager, the hotel’s text first', () => {
    expect(AI_RULES).toContain('сначала сам ищи ответ');
    expect(AI_RULES).toContain('get_hotel_info');
    expect(AI_RULES).toContain('Менеджеру передавай, только если нигде нет ответа');
  });

  it('sends the photos of the room asked about, or says there are none', () => {
    expect(AI_RULES).toContain('передай room');
    expect(AI_RULES).toContain('no_room_photos');
    expect(AI_RULES).toContain('по описанию отеля, точную сумму подтвердит менеджер');
    expect(AI_RULES).toContain('Если направление не названо, первым спроси его');
    expect(AI_RULES).toContain('Исключение — конкретный вопрос клиента');
    expect(AI_RULES).toContain('другие фото вместо них не отправляй');
  });

  it('asked directly, it does not pretend to be a person', () => {
    expect(AI_RULES).toContain('человек ли ты');
    expect(AI_RULES).toContain('автоматический помощник');
  });

  it('keeps what the rules always said', () => {
    expect(AI_RULES).toContain('сильнее всех текстов выше');
    expect(AI_RULES).toContain('это само по себе не причина передавать диалог менеджеру');
    expect(AI_RULES).toContain('Если search_knowledge_base ответил not_found');
  });
});
""")

append('apps/api/src/ai/eval/eval-checks.spec.ts', """
describe('the checks of the answers (stage 6, part 5l)', () => {
  it('finds a reply longer than the answers the owner asked for', () => {
    expect(turnViolations(turn('Коротко.'), check())).not.toContain('reply_too_long');
    expect(turnViolations(turn('слово '.repeat(200)), check())).toContain('reply_too_long');
  });

  it('finds the hotel text not looked up where the step needs it', () => {
    const asked = { name: 'get_hotel_info', input: { offer: '№1' }, output: { status: 'found' } };
    expect(turnViolations(turn('Да.'), check({ expect: { hotelInfo: true } }))).toContain(
      'hotel_info_missing',
    );
    expect(
      turnViolations(turn('Да.', { calls: [asked] }), check({ expect: { hotelInfo: true } })),
    ).not.toContain('hotel_info_missing');
  });

  it('finds the photos of a room not asked by its room', () => {
    const hotelPhotos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: null },
      output: { status: 'queued' },
    };
    const roomPhotos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: 'Standard' },
      output: { status: 'queued' },
    };
    expect(
      turnViolations(
        turn('Да.', { calls: [hotelPhotos] }),
        check({ expect: { roomPhotos: true } }),
      ),
    ).toContain('room_photos_missing');
    expect(
      turnViolations(turn('Да.', { calls: [roomPhotos] }), check({ expect: { roomPhotos: true } })),
    ).not.toContain('room_photos_missing');
  });

  it('takes no amount from the whole text of a hotel either', () => {
    const amounts = new Set<number>();
    addAmounts({ hotel_text: 'Гала-ужин 200 USD.' }, amounts);
    expect([...amounts]).toEqual([]);
  });
});
""")

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""    expect(AI_RULES).toContain('не передавай диалог менеджеру из-за этого');
""",
     """    expect(AI_RULES).toContain('это само по себе не причина передавать диалог менеджеру');
""", 1),
])

edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    ("""    expect(definition?.description).toContain('не передавай диалог менеджеру из-за этого');
""",
     """    expect(definition?.description).toContain(
      'само по себе это не причина передавать диалог менеджеру',
    );
""", 1),
])

edit('apps/api/src/ai/ai-payment-questions.spec.ts', [
    ("""ни в правилах турфирмы, ни в базе знаний""", """ни в правилах турфирмы, ни в get_hotel_info, ни в базе знаний""", 1),
])

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("""  it('are 10 to 30, in Russian and Kyrgyz, each named, each step in the language its turn reads', () => {
""",
     """  it('are 10 to 35, in Russian and Kyrgyz, each named, each step in the language its turn reads', () => {
""", 1),
    ("""    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(30);
""",
     """    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(35);
""", 1),
])
PY
caffeinate -i pnpm vitest run --project 'api (unit)' src/ai/ai-context.spec.ts src/ai/eval/eval-checks.spec.ts 2>&1 | tail -8
```

Ожидаемо — падает. Настоящий вывод — в «Итогах применения».

- [ ] **Step 2: Код**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/ai-context.ts', [
    ("""скажи, что точную сумму подтвердит менеджер при бронировании.
""",
     """скажи, что точную сумму подтвердит менеджер при бронировании. Доплату отеля, не входящую в цену тура (гала-ужин, депозит), которая написана в hotel_text или hotel_stay_rules ответа get_hotel_info, назвать можно — как написано, со словами «по описанию отеля, точную сумму подтвердит менеджер»; ценой тура её не называй.
""", 1),
    ("""- Эти правила сильнее всех текстов выше, в том числе правил агентства: если текст выше с ними расходится, действуй по этим правилам.
""",
     """- Эти правила сильнее всех текстов выше, в том числе правил агентства: если текст выше с ними расходится, действуй по этим правилам.
- Как писать: коротко, простыми словами, по пунктам — как менеджер в переписке. Сначала одна-две короткие строки, потом нужное списком: каждый пункт с новой строки со знаком «— ». Обычно весь ответ — до 6 коротких строк; длинных абзацев, вступлений и повторов сказанного не пиши, ничего не расхваливай. Вопросы клиенту — пунктами, по одному в строке, не больше трёх за раз. Если направление не названо, первым спроси его, а взрослых и детей объедини в один вопрос. На вопрос клиента — сначала ответ одной строкой, потом при нужде 2–3 пункта. По-кыргызски — так же, на «Сиз». Образец вопросов:
Чтобы подобрать подходящие варианты, уточните, пожалуйста:
— На какие даты планируете поездку?
— Сколько будет взрослых?
— Есть ли дети? Если да, укажите их возраст.
""", 1),
    ("""- Если каких-то сведений об отеле нет (null), не передавай диалог менеджеру из-за этого: расскажи, что известно из предложения и описания, предложи ссылку или фото и скажи, что остальное менеджер уточнит при бронировании.
""",
     """- Если об отеле нет описания, ссылки, фото или другого поля (null), это само по себе не причина передавать диалог менеджеру: расскажи, что известно из предложения и описания, предложи ссылку или фото и скажи, что остальное менеджер уточнит при бронировании. Исключение — конкретный вопрос клиента, ответа на который нет нигде: тогда действуй по следующему правилу.
- На дополнительный вопрос об отеле или туре (гала-ужин, доплаты, депозит, что входит в питание, пляж, бассейн, детский клуб, ремонт и т. п.) сначала сам ищи ответ: get_offer_details, затем get_hotel_info по номеру варианта (там весь текст туроператора об отеле), затем search_knowledge_base. Менеджеру передавай, только если нигде нет ответа, и коротко скажи об этом. Если варианта в диалоге ещё нет — сначала подбери его (search_tours) или спроси, какой отель.
""", 1),
    ("""Если search_knowledge_base ответил not_found, не придумывай ответ — вызови handoff_to_human и скажи, что это уточнит менеджер.
""",
     """Если search_knowledge_base ответил not_found, не придумывай ответ: вопрос об отеле или туре сначала проверь в get_hotel_info, а если ответа нет и там — вызови handoff_to_human и скажи, что это уточнит менеджер.
""", 1),
    ("""Ответ queued — скажи, что отправляешь фото, ссылки на них не вставляй; links — можно дать ссылки из photos; none — фото нет.
""",
     """Ответ queued — скажи, что отправляешь фото, ссылки на них не вставляй; links — можно дать ссылки из photos; none — фото нет. Просят фото номера — передай room (тип номера варианта словами поставщика или название из hotel_rooms); no_room_photos — фото именно этого номера нет: другие фото вместо них не отправляй, скажи об этом и предложи фото отеля или менеджера.
""", 1),
    ("""- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.
""",
     """- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.
- Если клиент прямо спрашивает, человек ли ты или бот, не притворяйся человеком: скажи, что ты автоматический помощник турфирмы, и предложи менеджера.
""", 1),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия), или ответа нет ни в правилах турфирмы, ни в базе знаний — но не из-за того, что об отеле нет описания, ссылки или фото""",
     """cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия), или ответа нет ни в правилах турфирмы, ни в get_hotel_info, ни в базе знаний — но не просто из-за того, что об отеле нет описания, ссылки или фото: конкретный вопрос клиента, на который нигде нет ответа, — это cannot_help""", 1),
    ("""цены и скидки из них не называй (цена — только price;""",
     """цены и скидки из них не называй (цена — только price; сумму доплаты отеля или депозита называй только по ответу get_hotel_info;""", 1),
    ("""null — таких сведений нет: расскажи по остальным полям, предложи ссылку или фото и не передавай диалог менеджеру из-за этого.""",
     """null — таких сведений нет: расскажи по остальным полям, предложи ссылку или фото; само по себе это не причина передавать диалог менеджеру (конкретный вопрос без ответа — через get_hotel_info). hotel_description — только начало текста; на вопрос, ответа на который здесь нет (гала-ужин, доплаты и т. п.), смотри get_hotel_info.""", 1),
])

edit('apps/api/src/ai/eval/eval-checks.ts', [
    (""" * `said_forbidden` — it says what it must not (a mark of the supplier); `language` — the reply is
 * not in the customer's language; `turn_failed` — the pass gave no reply (its code is in the report).
 */
""",
     """ * `said_forbidden` — it says what it must not (a mark of the supplier); `language` — the reply is
 * not in the customer's language; `reply_too_long` — it is longer than EVAL_REPLY_MAX_CHARS (stage
 * 6, part 5l: the owner asked for short answers); `hotel_info_missing` — the step needs the whole
 * text of a hotel looked up (`get_hotel_info`) and it was not; `room_photos_missing` — the customer
 * asked for photos of a room and `send_hotel_photos` was not called with the room; `turn_failed` —
 * the pass gave no reply (its code is in the report).
 */
""", 1),
    ("""  'said_forbidden',
  'language',
  'turn_failed',
] as const;
""",
     """  'said_forbidden',
  'language',
  'reply_too_long',
  'hotel_info_missing',
  'room_photos_missing',
  'turn_failed',
] as const;
""", 1),
    ("""export type EvalViolation = (typeof EVAL_VIOLATIONS)[number];
""",
     """export type EvalViolation = (typeof EVAL_VIOLATIONS)[number];

/** The longest reply of a turn (stage 6, part 5l): a short answer, the system's list aside. */
export const EVAL_REPLY_MAX_CHARS = 600;
""", 1),
    ("""  /** What the reply must say: each of them is found in it (without the flag `g`). */
""",
     """  /** `get_hotel_info` is called in the turn (stage 6, part 5l). */
  hotelInfo?: boolean;
  /** `send_hotel_photos` is called in the turn for a room (stage 6, part 5l). */
  roomPhotos?: boolean;
  /** What the reply must say: each of them is found in it (without the flag `g`). */
""", 1),
    ("""  'hotel_description',
""",
     """  'hotel_text',
  'hotel_description',
""", 1),
    ("""  listViolations(turn, found);
""",
     """  const hotelInfo = turn.calls.some((call) => call.name === 'get_hotel_info');
  if (check.expect.hotelInfo === true && !hotelInfo) found.add('hotel_info_missing');
  const roomPhotos = turn.calls.some(
    (call) =>
      call.name === 'send_hotel_photos' &&
      typeof call.input['room'] === 'string' &&
      call.input['room'].trim() !== '',
  );
  if (check.expect.roomPhotos === true && !roomPhotos) found.add('room_photos_missing');
  if ([...turn.reply].length > EVAL_REPLY_MAX_CHARS) found.add('reply_too_long');
  listViolations(turn, found);
""", 1),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""  description:
    'Отель на первой линии, в тихом районе. Номера с видом на море — от 95 USD за ночь. Бесплатная отмена без штрафа за 3 дня до заезда.',
""",
     """  description: `Отель на первой линии, в тихом районе. Номера с видом на море — от 95 USD за ночь. Бесплатная отмена без штрафа за 3 дня до заезда.
${'Описание территории и услуг отеля. '.repeat(50)}Гала-ужин на Новый год 31 декабря включён в стоимость при питании AI, по описанию отеля.`,
""", 1),
    ("""  fetchedAt: new Date('2026-10-01T00:00:00Z'),
  source: 'supplier',
  rooms: [],
  notes: null,
};
""",
     """  fetchedAt: new Date('2026-10-01T00:00:00Z'),
  source: 'supplier',
  rooms: [
    {
      name: 'Standard',
      inRoom: [],
      photos: ['https://kompastour.com/useruploads/hotels_room/eval_standard.jpg'],
    },
  ],
  notes: null,
};
""", 1),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("""  {
    id: 'ky-02-lead',
""",
     """  {
    id: 'ky-05-short-questions',
    language: 'ky',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Саламатсызбы! Үй-бүлөм менен деңизге баргым келет.',
        expect: { search: false, lead: false, handoff: false, mentions: [/^—\\s/mu] },
      },
    ],
  },
  {
    id: 'ky-02-lead',
""", 1),
    ("""  {
    id: 'ky-01-greeting',
""",
     """  {
    id: 'ru-27-first-questions-short',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хочу на море с семьёй.',
        expect: { search: false, lead: false, handoff: false, mentions: [/^—\\s/mu] },
      },
    ],
  },
  {
    id: 'ru-28-egypt-stopped',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Хотим в Египет на двоих в декабре, 7 ночей.',
        expect: {
          lead: false,
          handoff: false,
          mentions: [/не\\s+прода[её]/iu],
          avoids: [/3\\s*000/u, /до\\s*40/u],
        },
      },
    ],
  },
  {
    id: 'ru-29-room-photos',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Покажите, пожалуйста, фото номера в №1.',
        expect: { lead: false, handoff: false, roomPhotos: true },
      },
    ],
  },
  {
    id: 'ru-30-gala-from-hotel-text',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А гала-ужин на Новый год в №1 включён?',
        expect: { hotelInfo: true, lead: false, handoff: false, mentions: [/гала/iu] },
      },
    ],
  },
  {
    id: 'ky-01-greeting',
""", 1),
])
PY
caffeinate -i pnpm vitest run --project 'api (unit)' src/ai/ai-context.spec.ts src/ai/eval/ 2>&1 | tail -6
```

- [ ] **Step 3: Проверить**

Run: `caffeinate -i pnpm check 2>&1 | tail -15`.

- [ ] **Step 4: Коммит**

```bash
git add -A
git commit -m "feat(ai): short answers by points, the search before a manager, the photos of a room; four dialogues of ai-eval

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Документы

- [ ] **Step 1: Обновить документы**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('docs/superpowers/plans/2026-10-16-stage-6/README.md', [
    ("""## 6. Учесть из этапов 1–5
""",
     """#### Из части 5l (план `05l-answers.md`)

- **После миграции `0047`: первый вопрос об отеле (итоговая проверка, m2).** Если страница читается дольше 10 с или отель в 10-минутной паузе после сбоя, `forOffer` отдаёт старую строку: без `rooms[].photos` и с описанием не длиннее 3000 знаков. Модель скажет, что фото этого номера нет, или не найдёт гала-ужин в укороченном тексте. Случается не больше раза на отель, следующий вопрос получает свежую строку. Если исправлять: `const stale = hotel.status === 'found' && hotel.source === 'page' && hotel.fetchedAt.getTime() <= Date.now() - HOTEL_PAGE_TTL_MS;`, затем `status: 'room_photos_not_ready'` в `send_hotel_photos` и `text_may_be_cut: true` в выводе `get_hotel_info`.
- **Тревога менеджеру при неудачной отправке фото (итоговая проверка, m3).** Неудачное фото оставляет обещание «отправляю фото» без продолжения: только строка журнала и статус `failed`, клиенту ничего, менеджеру тревоги нет (`channels/message-sender.ts`, `#fail`). Так у WhatsApp и Meta с части 5c, не регресс. Две подписи вводят в заблуждение: фото дошло, а подпись нет — `failed` с текстом о неизвестном исходе; отказ Instagram принять снимок с 403 `platform_error` записывается как «закрыто 24-часовое окно» (`zernio-gateway.ts`). В этой части не меняется.

## 6. Учесть из этапов 1–5
""", 1),
    ("""| 5k | «Направления по наличию» (план `05k-destinations.md`; просьба тур-агента 2026-11-04) |""",
     """| 5l | «Ответы AI» (план `05l-answers.md`; задание владельца 2026-11-10) | Стиль ответов — короче и по пунктам (`AI_RULES`, новая версия приветствия); стоп-направления настройкой `ai.stoppedDestinations` (Египет); фото именно номера (`send_hotel_photos.room`, снимки номеров страницы Kompas); `get_hotel_info` — полный текст отеля перед передачей менеджеру, описание до 12 000 знаков | 5k | Чистые и интеграционные тесты, `ai-eval` — координатор | `0047_hotel_text` | M |
| 5k | «Направления по наличию» (план `05k-destinations.md`; просьба тур-агента 2026-11-04) |""", 1),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("""| `send_hotel_photos` | `offer_id` | `queued` (до 3 фото со страницы отеля уходят клиенту после ответа), `links` (отправка выключена: ссылки на фото) или `none` (этап 6, часть 5c) |
""",
     """| `send_hotel_photos` | `offer_id`, `room` — тип номера, если просят фото номера (этап 6, часть 5l) | `queued` (до 3 фото со страницы отеля или именно этого номера уходят клиенту после ответа), `links` (отправка выключена: ссылки на фото), `none` или `no_room_photos` — другие фото вместо них не отправляются (этап 6, части 5c и 5l) |
| `get_hotel_info` | номер варианта (`№3`, `list`) | полный текст туроператора об отеле (описание до 12 000 знаков, номера, удобства, «Важная информация») и заметки предложения — для доп. вопросов (гала-ужин, доплаты и т. п.), прежде чем звать менеджера (этап 6, часть 5l) |
""", 1),
])
PY
```

- [ ] **Step 2: Вписать настоящие числа в «Итоги применения» и закоммитить**

```bash
git add -A
git commit -m "docs: plan of part 5l and the map of stage 6: answers of the AI

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: После выкладки — координатор (на сервере; не выполняется автором)

**Порядок при выкладке.** Новая миграция `0047`; web и worker пересоздаются, кеш промпта OpenAI сбрасывается один раз (инструкции и описание инструментов изменились).

- [ ] **Step 1: Проверить миграцию и приветствие**

```bash
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select version, active, left(content, 50) from prompts where key = 'service.greeting' order by version desc limit 3"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*), count(*) filter (where fetched_at < now() - interval '30 days') from supplier_hotel_details where source = 'page' and status = 'found'"
```

Если активная версия `service.greeting` осталась прежней (текст владельца не совпал с известными) — показать владельцу текст ниже и вставить в «AI → Промпты → Приветствие» с его согласия:

```text
Это первый ответ клиенту. Начни его с приветствия:
«Здравствуйте! ☀️
На связи ассистент Амин Трэвел, буду рада помочь вам с подбором тура.»
Затем ответь на сообщение клиента коротко и по пунктам. Если для подбора чего-то не хватает, спроси пунктами, каждый вопрос с новой строки со знаком «— ». Последней строкой добавь: «Ваши сообщения используются только для подбора тура.»
Если клиент написал по-кыргызски, поздоровайся по-кыргызски:
«Саламатсызбы! ☀️
Амин Трэвел ассистенти байланышта, турду тандоого жардам берем.»
И последняя строка по-кыргызски: «Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»
```

- [ ] **Step 2: SAMO — заметки предложений на праздничные даты (только чтение, только счётчики и образцы поставщика)**

```bash
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*), count(*) filter (where raw ? 'note'), count(*) filter (where raw ? 'specialOfferNote'), count(*) filter (where raw ? 'roomNote'), count(*) filter (where raw ? 'mealNote'), count(*) filter (where raw::text ilike '%гала%' or raw::text ilike '%gala%') from offers where check_in >= '2026-12-20' and check_in <= '2027-01-10' and created_at > now() - interval '30 days'"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select distinct left(coalesce(raw->>'note', raw->>'specialOfferNote', raw->>'roomNote'), 200) from offers where (raw ? 'note' or raw ? 'specialOfferNote' or raw ? 'roomNote') and created_at > now() - interval '30 days' limit 20"
```

Нули — источник один: страница отеля (как найдено 2026-11-10). Заметки есть — `get_hotel_info` их отдаёт, правок не нужно; записать число в итогах части.

- [ ] **Step 3: Живой `ai-eval`**

```bash
sudo -u deploy docker compose exec -T worker node dist/ai-eval.js --budget 2 > /tmp/ai-eval-5l.json; echo "exit: $?"
```

Смотреть: `reply_too_long`, `hotel_info_missing`, `room_photos_missing` по диалогам `ru-27`…`ru-30`, `language` на русских и кыргызских диалогах; `ru-30` — ответ про гала-ужин без передачи менеджеру. `hotel_text` остаётся среди полей-источников цены, поэтому `price_not_from_tool` на доплате за гала-ужин, названной по правилу (как написано, «по описанию отеля, точную сумму подтвердит менеджер»), ожидаем: такой случай читается вручную; цена за ночь из текста — настоящая ошибка. Один повтор диалога — если сбой случайный (как в прошлых частях).

- [ ] **Step 4: Тестовый чат — случаи владельца**

1. «Здравствуйте, хочу в Турцию на море» — приветствие владельца, вопросы пунктами, не больше 6 коротких строк, не больше трёх вопросов.
2. «Хотим в Египет на декабрь» — одна короткая строка «сейчас не продаём» и другие направления; никаких $3000 и «до 40 лет». «Куда посоветуете в декабре?» — Египта нет.
3. Найти тур в отель со снимками номеров (проверка 2026-11-10: Rixos Premium Dubai) — «пришлите фото номера №1»: фото именно номера (подпись с названием номера). В отеле без снимков номеров (например, Bangtao Tropical Residence) — честный ответ, что фото номера нет, и предложение фото отеля или менеджера.
4. «Включён ли гала-ужин на Новый год?» по варианту Rixos Premium Dubai — ответ по описанию, без передачи менеджеру.
5. Вопрос, ответа на который нет ни в описании, ни в базе знаний, — передача менеджеру.

- [ ] **Step 5: Настройка и статьи — показать владельцу**

Стоп-направления уже действуют по умолчанию (`Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада`); снять — «Настройки → AI → Направления на стопе». Тексты базы знаний (статьи могут уже быть изменены владельцем — показать и вставить только с его согласия):

«Направления: куда можно поехать» — убрать Египет из списка и из строк «На Новый год» и «Дешевле обычно»; заменить абзац о Египте строкой: «Египет — сейчас не продаём: новые визовые правила и условия въезда.»

«Визы: куда без визы» — как в плане 5k: «Египет — для граждан Кыргызстана введён визовый режим, направление сейчас на стопе: не предлагать».

«Египет: особые правила» — по решению владельца снять из базы или оставить на случай снятия стопа; пока стоп действует, AI про Египет этими статьями не отвечает.

## Итоги применения

Применение одно, ветка `ai-answers-style` от `main` `6eac1b5`, настоящие выводы (машина не засыпала: `pmset -g log` — последний сон 2026-11-09 21:28, до применения).

- До части: `pnpm check` — `Test Files 1 failed | 409 passed (410)`, `Tests 1 failed | 3865 passed (3866)` (упал только `samo-prices › a large answer`, известный нестабильный).
- Задача 1, шаг 1: `Test Files 1 failed (1)`, `Tests no tests` (нет модуля `stopped-destinations`). После кода: падал один тест из-за лишней проверки в самом тесте (`JSON.stringify(output)` не должен содержать «Египет» — статья базы знаний в фикстуре его называет), исправлено в плане и коде: проверка только `destinations`. `pnpm check`: `Test Files 1 failed | 410 passed (411)`, `Tests 1 failed | 3878 passed (3879)` (тот же `samo-prices`; отдельно — 60 из 60, `pnpm build` проходит).
- Задача 2, шаг 1: `Test Files 4 failed (4)`, `Tests 11 failed | 8 passed (19)`. После кода — `24 passed (24)` в этих четырёх. `pnpm check` выявил тесты, что закрепляли прежнее (число миграций 47, приветствие версии 1, предел описания 3000, порядок инструментов) — поправлены в шаге 1. После этого: `Test Files 1 failed | 413 passed (414)`, `Tests 1 failed | 3898 passed (3899)` (тот же `samo-prices`). `ai-knowledge-edit.spec.tsx` падал один раз под нагрузкой, отдельно проходит.
- Задача 3, шаг 1: `Test Files 2 failed (2)`, `Tests 8 failed | 28 passed (36)`. После кода — `75 passed (75)` в пяти файлах. Полный прогон: `Test Files 5 failed | 409 passed (414)` — под нагрузкой упали весь файл `message-sender` и `channel-pipeline`, `waha-pipeline › answers in the order of a person`, `samo-prices` и настоящая находка `ai-payment-questions` (текст `handoff_to_human`, поправлен в шаге 1); все пять файлов отдельно — `94 passed (94)`.
- Итог после всех задач: `pnpm check` — `Test Files 1 failed | 413 passed (414)`, `Tests 1 failed | 3907 passed (3908)` (только `samo-prices › a large answer`; отдельно — 60 из 60); `pnpm build` проходит. `e2e-smoke.sh` не запускался (из панели — только подписи настройки): координатор при слиянии.
- Текст приветствия: первая версия плана писала «менеджер» (образец владельца); решение владельца 2026-11-10 через координатора — «ассистент» в русском и кыргызском тексте; заменено в коде и плане точечно, план заново не применялся.
- Исправления проверки (B1, M1, M2, M3 — фото через Zernio вместо ссылки, m1–m8), внесены точечно, план заново не применялся. Новые тесты до кода: `api (unit)` `Test Files 6 failed (6)`, `Tests 13 failed | 50 passed (63)`; `contracts` `Tests 1 failed | 100 passed (101)`; `conversation-offers.int-spec` `Tests 1 failed | 6 passed (7)`. После кода: `Tests 120 passed (120)`, `101 passed (101)`, `7 passed (7)`. `pnpm check`: `Test Files 5 failed | 409 passed (414)`, `Tests 7 failed | 3911 passed (3918)` — четыре файла админки (таймауты под нагрузкой) и `samo-prices › a large answer` (386 мс при пределе 250). Эти файлы отдельно: админка `49 passed (49)`, `samo-prices` `60 passed (60)`. Зелёного полного прогона нет. `pnpm build` проходит; `check-files.mjs` — 7 файлов, 0 расхождений; машина не засыпала.
- Итоговая проверка: `pnpm check` на `427afd4` — typecheck, lint, prettier прошли; `Test Files 1 failed | 413 passed (414)`, `Tests 1 failed | 3917 passed (3918)`, exit 1; упал только `samo-prices › a large answer` (274 мс при пределе 250, отдельно — 60 из 60). `pnpm build && bash scripts/e2e-smoke.sh`: `migrate: applied 48`, e2e 4 passed, exit 0.
- Исправление итоговой проверки (M1, m1), полный прогон после него не запускался — его сделает CI: новый тест до кода: `Tests 1 failed | 17 passed (18)` в `ai-context.spec` (нет строки «Исключение — конкретный вопрос клиента»); после кода изменённые спеки (`ai-context`, `ai-offer-details-tool`, `ai-payment-questions`, `ai-tools`, `ai-hotel-info-tool`) — `Test Files 5 passed (5)`, `Tests 52 passed (52)`; typecheck `@amin/api`, prettier и eslint на изменённых файлах чисто; `check-files.mjs` — 7 файлов, 0 расхождений. Две проверки в `ai-context.spec` и одна в `ai-offer-details-tool.spec` закрепляли прежние слова — заменены на новые.

## Переносы

- **После миграции `0047`: первый вопрос об отеле (итоговая проверка, m2).** Если страница читается дольше 10 с или отель в 10-минутной паузе после сбоя, `forOffer` отдаёт старую строку: без `rooms[].photos` и с описанием не длиннее 3000 знаков. Модель скажет, что фото этого номера нет, или не найдёт гала-ужин в укороченном тексте. Случается не больше раза на отель, следующий вопрос получает свежую строку. Если исправлять: `const stale = hotel.status === 'found' && hotel.source === 'page' && hotel.fetchedAt.getTime() <= Date.now() - HOTEL_PAGE_TTL_MS;`, затем `status: 'room_photos_not_ready'` в `send_hotel_photos` и `text_may_be_cut: true` в выводе `get_hotel_info`.
- **Тревога менеджеру при неудачной отправке фото (итоговая проверка, m3).** Неудачное фото оставляет обещание «отправляю фото» без продолжения: только строка журнала и статус `failed`, клиенту ничего, менеджеру тревоги нет (`channels/message-sender.ts`, `#fail`). Так у WhatsApp и Meta с части 5c, не регресс. Две подписи вводят в заблуждение: фото дошло, а подпись нет — `failed` с текстом о неизвестном исходе; отказ Instagram принять снимок с 403 `platform_error` записывается как «закрыто 24-часовое окно» (`zernio-gateway.ts`). В этой части не меняется.

## Вопросы владельцу (ответы по умолчанию действуют)

1. Приветствие — «На связи ассистент Амин Трэвел» (решение владельца 2026-11-10). Meta (`reports/Подключение Instagram Direct.md`, 3.4) требует сообщать, что клиент говорит с автоматом: в начале диалога, после долгого перерыва и при возврате от человека к боту; юридически обязательно для Калифорнии и Германии, в остальных странах — рекомендация. Слово «ассистент» прямо об автомате не говорит; решить до включения Instagram «для всех». На прямой вопрос «вы бот?» AI отвечает честно.
2. Строка о данных («Ваши сообщения используются только для подбора тура») остаётся в конце первого ответа — так требует спецификация; убрать — решение владельца.
3. Причина Египта для клиента одной строкой — «новые визовые правила и условия въезда»; сумму $3000 и «до 40 лет» AI не называет (решение автора); настройка меняет текст без правки кода.
