# Этап 6, часть 5e. «Варианты номеров»: все варианты отеля на те же даты по вопросу клиента — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `3a04d69`** (часть 5d слита и выложена, поверх — исправление промптов после `ai-eval` 24/28; в журнале 41 миграция (`0000`–`0040`), последняя `0040_hotels`). Рабочая ветка `stage-6-rooms` (worktree `$S/rooms-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграции нет** (номер `0041` не занимается: варианты хранятся как обычный поиск — строка `searches` со своим `query_hash` и строки `offers`, таблицы уже есть).

**Порядок работы над этой частью — решение владельца 2026-10-27** (короткая схема: план fable, выполнение opus, без циклов проверки, затем выкладка): план пишет fable (этот документ, код полностью; план прогнан в одноразовой копии — `tsc`, `eslint`, `prettier`, чистые тесты); исполнитель (opus) применяет его **один раз** к рабочей ветке задача за задачей (тест падает → код → тест проходит → `pnpm check` → коммит), вписывает настоящие выводы и числа тестов, затем слияние, push, выкладка и шаги координатора (задача 3). **Построчной проверки, волны исправлений и итоговой проверки у этой части нет** (отступление от `PROCESS.md`, шаги 2–4, по слову владельца; записано в карте этапа — задача 2).

**Случай владельца (2026-10-28, снимок экрана online.kz.kompastour.com).** Milana Beach Resort & Spa 4* (Фукуок), вылет 17.12.2026, 7 ночей, 2 взрослых + ребёнок: Kompas продаёт GARDEN BUNGALOW за 2 296 USD, SEA VIEW BUNGALOW за 2 355 USD и другие размещения (с доп. кроватью и без) до 2 583 USD. Наш поиск (`searchOffers`, `PARTITION_PRICE=32` — одна, самая дешёвая цена на отель) сохранил только строку GARDEN; AI на вопрос о виде на море ответил, что цена неизвестна. Проверено на сервере: в поиске из 252 предложений у Milana две строки, обе garden, вида на море нет. По справке SAMO (`docs/discovery/06-samo-api-reference.md`, «Группировка — важно», живые находки 10 и 13) суженный до отеля, даты, ночей и состава запрос с `PARTITION_PRICE=63` отдаёт строку на каждый вариант (4 или 8 строк там, где 32 даёт одну) — так уже строится перепроверка (`recheckParams`); id того же предложения между запросами меняется, находят ключи.

**Решения части** (направление — задание владельца; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Инструмент | Новый `get_hotel_variants(offer, list)` — последний в списке (кеш промпта сбрасывается один раз, как в 5c), а не расширение `get_offer_details`: подробности не должны стоить запроса к поставщику при каждом вызове и не должны менять текущую подборку | задача 1 |
| Запрос к поставщику | `TravelSupplier.listHotelVariants(snapshot)` — необязательный метод, способность `hotelVariants`; у SAMO — тот же запрос, что у перепроверки (`recheckParams`: `HOTELS`, дата = дата, ночи = ночи, состав, `PARTITION_PRICE=63`), все строки ответа как есть (`readPrices`). Kompas и Crystal Bay — один адаптер, одинаково | задача 1 |
| Где хранятся | Отдельный поиск (`searches` + `offers`), а не строки родительского поиска: подборка = поиск (часть 5d), варианты получают номера `№1, №2, …` заново; `query_hash` — SHA-256 ключа «hotel_variants, поставщик, отель, дата, ночи, взрослые, возрасты» (не пересекается с хешем запроса клиента), `query` — город вылета и страна родительского поиска, дата и ночи предложения, состав, без курортов, питания, звёзд и бюджета; `conversation_id` диалога; `partial = false`; удаляется очисткой через 30 дней, как любой поиск | задача 1 |
| Кеш | `SearchStore.findReusable(hash, search.cacheMinutes)`: тот же отель, дата, ночи и состав в окне свежести — сохранённый поиск, поставщик не спрашивается (и те же номера у диалога — `number` обновляет `shown_at`) | задача 1 |
| Что остаётся | Строки этого отеля, которые можно продать (`keepsOffer` без звёзд и бюджета), по цене (`compareOffers`), `hotel_key` родительского предложения; по одному варианту на номер + питание + размещение (`raw.placement`: с доп. кроватью и без — два варианта; дубли по туру/рейсу — дешевле остаётся: `uniqueVariants`) | задача 1 |
| Пределы | Один запрос; `AbortSignal.timeout(SEARCH_DEADLINE_MS)`; пределы поставщика (время, два запроса одновременно, размер ответа) — те же, что у поиска (транспорт); дневной бюджет AI не затрагивается (это не вызов модели). Модели — до `HOTEL_VARIANTS_FOR_AI` = 12 вариантов (остальные хранятся; `found` — сколько всего); `SHOWN_OFFERS_IN_CONTEXT` 16 → 24, чтобы в «Сведениях хода» помещались подборка вариантов (12) и подборка отелей (8) | задача 1 |
| Отказы | Поставщик выключен/не настроен/без способности — `supplier_failed` модели (`unavailable` в журнале); сбой поставщика — `supplier_failed` с кодом в журнале (транспорт пишет в «Ошибки» сам); ответ без продаваемых строк — пустой поиск сохраняется (кеш), модели `nothing_found`; чужой/неизвестный номер — `unknown_offer` | задача 1 |
| По номерам вариантов | `get_offer_details`, `send_hotel_photos`, `create_lead` работают без правок: варианты — обычные показанные предложения; перепроверка заявки — по `request` варианта (ключи номера/питания/размещения) | — |
| «Сведения хода» | Строка варианта (`offerLine`) теперь с типом номера (`roomForAi`, до 30 знаков): в подборке вариантов отличаются только номера | задача 1 |
| Правила кода | `AI_RULES`: цена — и из `get_hotel_variants`; о другом номере/виде/размещении/питании отеля и цене такого номера — `get_hotel_variants`, не «цена неизвестна», не цены из описания отеля; описание `get_offer_details`: цены других номеров — `get_hotel_variants` | задача 1 |
| Тестовый чат | Настоящий `HotelVariants` без `conversation_id` (как поиск); отчёт — сводка инструмента (`offer`, `status`, `found`, `offers`) | задача 1 |
| `ai-eval` | Мир: `variantsOf` — тот же номер по той же цене + «Sea view» (+321 USD) + «Family suite» (+644 USD) новым `searchId`; `all_failed` — `failed:timeout`. Диалог `ru-25-sea-view` (поиск → «вид на море в №1?»), ожидание `variants: true`, цена `1 197` из инструмента; проверки `variants_missing`/`variants_unexpected` | задача 1 |
| Админка | Без правок: карточка «Поиск туров» менеджера варианты не показывает (перенос в карту: у менеджера есть ссылка на тур у поставщика; если понадобится — `POST /api/offers/:id/variants` отдельной задачей); имена инструментов в отчётах показываются как есть | — |
| Что не делается | Миграция; контракты; новые настройки; правка React; разбор `grouped = 1`/`CATCLAIM` (у Kompas 63 раскрывает варианты и так) | — |

**Goal:** После части: (а) на вопрос о другом номере, виде, доп. кровати или питании показанного отеля backend спрашивает у поставщика все варианты этого отеля на те же дату, ночи и состав, хранит их поиском диалога и отдаёт модели новой подборкой с ценами; (б) по этим номерам работают подробности, фото и заявка; (в) повторный вопрос в окне свежести не стоит запроса; (г) Crystal Bay — так же; (д) тестовый чат и `ai-eval` проверяют это (сценарий «вид на море»); (е) проверка на сервере — тестовый чат по случаю владельца и `ai-eval`.

**Architecture:** Поставщик (`suppliers/travel-supplier.ts`, `suppliers/samo/samo-adapter.ts`): способность `hotelVariants`, метод `listHotelVariants(snapshot, options)` → `SupplierListing<SupplierOffer>`; у SAMO — `recheckParams` + `readPrices`, общий с перепроверкой разбор `request` (`#offerRequest`). Сервис (`search/hotel-variants.ts`, новый): `HotelVariants.variantsOf(offerId, { conversationId })` → `{ kind: 'found', searchId, cached, total, offers } | { kind: 'unknown_offer' } | { kind: 'failed', error }`; чистые `variantsHash`, `variantsQuery`, `uniqueVariants`; `HOTEL_VARIANTS_FOR_AI`, `NO_HOTEL_VARIANTS`; провайдер `SearchCoreModule`. Инструмент (`ai/ai-tools.ts`): `get_hotel_variants` последним; выход — `status`, отель, дата, ночи, состав, `found`, `offers` (`offerView` с `№1…`), `message`. Формат (`ai/ai-format.ts`): `offerLine` с номером. Контекст (`ai/ai-context.ts`): `SHOWN_OFFERS_IN_CONTEXT` 24, две строки `AI_RULES`. Миры: тестовый чат (`test-chat-runner.ts` — обёртка без `conversation_id`, `test-chat-report.ts` — сводка), `ai-eval` (`eval-world.ts` — `variantsOf`, `EVAL_VARIANT_ROOMS`; `eval-checks.ts` — `variants`; `eval-scenarios.ts` — `ru-25-sea-view`; `ai-eval.ts` — мир как `variants`).

**Tech Stack:** TypeScript 6, NestJS 12, Drizzle ORM 0.45, PostgreSQL 18, OpenAI SDK (Responses API, strict function schemas), React 19 (без правок), Vitest 5. **Новых зависимостей нет. Миграции нет. Новых настроек нет. Контракты не меняются.**

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 7 («Инструменты»: строка `get_hotel_variants`; «Правила»: цена и из него, варианты отеля — подборка — правится задачей 2). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — 3г, раздел 4 (строка 5e, порядок — задача 2), 5 («Переносы из части 5e»), 7 (вопрос 28), 9, 10 («Итоги»). Справка SAMO — `docs/discovery/06-samo-api-reference.md` («Группировка — важно», раздел 8, вопросы 10 и 13). Порядок работы — `docs/superpowers/PROCESS.md` с отступлением по слову владельца (выше).

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `3a04d69`: `suppliers/travel-supplier.ts`, `suppliers/samo/samo-adapter.ts`, `suppliers/samo/samo-prices.ts` (`recheckParams`, `readPrices`, `SamoOfferRequestSchema`), `search/search.service.ts` (`SEARCH_DEADLINE`, `#request`), `search/search-store.ts` (`save`, `findReusable`, `page`, `findOffer`), `search/search-results.ts` (`toOfferRecord`, `keepsOffer`, `compareOffers`, `hotelKeyOf`, `dropTwinOffers`), `search/offer-recheck.service.ts`, `search/search-core.module.ts`, `hotels/hotel-links.ts`, `ai/ai-tools.ts`, `ai/ai-format.ts`, `ai/ai-context.ts`, `ai/conversation-offers.ts`, `ai/test-chat/*`, `ai/eval/*`, их тесты и интеграционные тесты `apps/api/test/`. Прогон плана в одноразовой копии (fable, 2026-10-28): `tsc` пакета `@amin/api` — 0 ошибок, `eslint` затронутых файлов — 0, `prettier --check` — чисто (после пяти переносов строк, уже внесённых в текст), чистые тесты `apps/api/src/ai` + `search/hotel-variants.spec.ts` — `Test Files 26 passed (26)`, `Tests 172 passed (172)`; все три скрипта правок применились с первого раза (одно место на замену).

**Часть готова, когда** задачи 1–2 закоммичены в рабочую ветку, `pnpm check` из корня — код 0, `pnpm build` — код 0 (`e2e-smoke.sh` не обязателен: React не правится). **Выкладка:** без миграции; web и worker пересоздаются; кеш промпта OpenAI сбрасывается один раз (инструкции и список инструментов изменились). **После выкладки** — координатор (задача 3, только числа и коды).

## Global Constraints

Правила этапов 1–5 и частей 1–5d действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Варианты запрашивает `HotelVariants` через адаптер поставщика; модель видит `offerView` (номер в подборке, отель, номер, питание, даты, цена строкой, ссылка) — ни id, ни поставщика, ни `request`, ни `raw`.
2. **Личные данные:** ничего нового не хранится; `conversation_id` у поиска вариантов — как у поиска AI.
3. **Деньги:** цены вариантов — суммы поставщика как есть (`offers.price` точная, модели — `formatMoney` целыми); заявка на вариант проходит ту же перепроверку.
4. **Журналы:** `hotel variants done|failed|not asked` — id предложения и поиска, код поставщика, числа и коды; сбои поставщика — в «Ошибки» транспортом, как у поиска.
5. **Совместимость:** `TravelSupplier.listHotelVariants` необязателен — подделки адаптеров в тестах не трогаются; конструкторы `AiTools` и `TestChatRunner` получают новый последний параметр со значением по умолчанию (`NO_HOTEL_VARIANTS`) — существующие вызовы собираются без правок.

## Review Focus

Проверки по `PROCESS.md` у части нет (решение владельца); исполнитель сам держит в поле зрения:

1. **Кеш и хеш**: `variantsHash` не равен `queryHash` никакого запроса (свой первый элемент), один и тот же для одних ключей (возрасты в любом порядке).
2. **Фильтр отеля**: в поиск вариантов попадают только строки `hotelExternalId` предложения; `hotel_key` — родительского предложения.
3. **Подборка**: после `get_hotel_variants` текущая подборка — варианты (`shown_at`); подборка отелей — `list: 1` (или свой номер) в «Сведениях хода»; интеграционный тест инструментов это проверяет.
4. **Строгие схемы**: `list` обязателен (`nullable`), как у трёх инструментов части 5d; инструмент — последний в `definitions`.
5. **`prettier`**: правки скриптами даны уже в формате prettier; после каждого шага — `pnpm exec prettier --check` затронутых файлов.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` прогона исполнителя). До части (`pnpm check` на `eea03fd` — основа после перебазирования, код как у `3a04d69`): `Test Files 381`, `Tests 3536` (`1 failed | 3535 passed` — `samo-prices.spec.ts` › a large answer, известный нестабильный под нагрузкой). Ожидаемо после задачи 1: `Test Files` +2 (`search/hotel-variants.spec.ts`, `ai/ai-hotel-variants-tool.spec.ts`), `Tests` +≈ 12 (варианты +3, инструмент +3, проверки `ai-eval` +1, мир +1, отчёт +1, `ai-eval` +1, адаптер +1, инструменты интеграционные +1); после задачи 2 — те же числа. В прогоне плана (одноразовая копия, без интеграционных): чистые тесты `apps/api/src/ai apps/api/src/search/hotel-variants.spec.ts` — `Test Files 26 passed (26)`, `Tests 172 passed (172)` (+2 файла: `ai-hotel-variants-tool.spec.ts`, `hotel-variants.spec.ts`; +10 тестов: варианты 3, инструмент 3, проверки `ai-eval` 1, мир 1, отчёт 1, прогон `ai-eval` 1). **Прогон исполнителя:** после задачи 1 — `Test Files 383`, `Tests 3548` (+2 файла, +12 тестов, как ожидалось); в полном прогоне упали только по таймауту под нагрузкой `samo-prices.spec.ts` › a large answer и `apps/admin/src/pages/settings-page.spec.tsx` › allowed WhatsApp numbers (5000 мс; файл не правился) — оба отдельно `Test Files 2 passed (2)`, `Tests 70 passed (70)`. После задачи 2 — те же числа (только документы). `pnpm build` — код 0; `e2e-smoke.sh` — `4 passed`, `error lines: 0`.

---
### Task 1: Способность `hotelVariants` у поставщика, сервис `HotelVariants`, инструмент `get_hotel_variants`, номер в «Сведениях хода», правила кода, миры тестового чата и `ai-eval`

Одна задача кода — один коммит: поставщик, сервис, инструмент и миры связаны одним типом результата. Сначала тесты (шаг 1: новые и изменённые — падают на типах и ожиданиях), затем код (шаг 2), затем проверки и коммит.

**Files:**
- Create: `apps/api/src/search/hotel-variants.ts`, `apps/api/src/search/hotel-variants.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`
- Modify (скриптом): `apps/api/src/suppliers/travel-supplier.ts`, `apps/api/src/suppliers/samo/samo-adapter.ts`, `apps/api/src/search/search-core.module.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-format.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`, `apps/api/src/ai/test-chat/test-chat-report.ts`
- Test (правка скриптом): `apps/api/src/ai/ai-format.spec.ts`, `ai-context.spec.ts`, `ai-hotel-photos-tool.spec.ts`, `eval/eval-checks.spec.ts`, `eval/eval-world.spec.ts`, `eval/ai-eval.spec.ts`, `test-chat/test-chat-report.spec.ts`; интеграционные `apps/api/test/samo-adapter.int-spec.ts`, `samo-adapter-search.int-spec.ts`, `ai-context.int-spec.ts`, `ai-tools.int-spec.ts`

**Interfaces:**
- Produces: `SUPPLIER_CAPABILITIES` + `'hotelVariants'`; `TravelSupplier.listHotelVariants?(snapshot, options)`; `SamoAdapter.listHotelVariants`; `HotelVariants.variantsOf(offerId, { conversationId? })` → `HotelVariantsResult`; `HOTEL_VARIANTS_FOR_AI` 12; `NO_HOTEL_VARIANTS`; `variantsHash`, `variantsQuery`, `uniqueVariants`; инструмент `get_hotel_variants`; `SHOWN_OFFERS_IN_CONTEXT` 24; `TurnExpectation.variants`; `EVAL_VIOLATIONS` + `variants_missing`, `variants_unexpected`; `EvalWorld.variantsOf`, `EVAL_VARIANT_ROOMS`; `TestChatRunner` — 13-й параметр `variants`.
- Consumes: `recheckParams`, `readPrices`, `SamoOfferRequestSchema` (samo-prices.ts); `SearchStore.save/findReusable/page/findOffer/findSearch`; `toOfferRecord`, `keepsOffer`, `compareOffers`, `hotelKeyOf`; `HotelLinks.linksFor`; `ConversationOffers.number/find`; `SEARCH_DEADLINE`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/hotel-variants.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
import type { OfferRecord } from './search-store.js';

const KEY = {
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  hotelExternalId: '16531',
  checkIn: '2026-12-17',
  nights: 7,
  adults: 2,
  childrenAges: [4],
};

/** A variant of the hotel of the owner's case as the search would store it. */
const record = (room: string, price: number, extra: Partial<OfferRecord> = {}): OfferRecord => ({
  supplierId: KEY.supplierId,
  externalOfferId: `0x${room.replace(/\s/g, '')}-${price}`,
  request: {},
  hotelExternalId: KEY.hotelExternalId,
  hotelName: 'Milana Beach Resort & Spa',
  resortExternalId: '7',
  resortName: 'Фукуок',
  stars: 4,
  category: '4*',
  room,
  meal: 'BB',
  checkIn: KEY.checkIn,
  nights: 7,
  adults: 2,
  childrenAges: [4],
  price,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  ...extra,
});

describe('the variants of a hotel (stage 6, part 5e)', () => {
  it('hashes the key of the variants apart from any request, the ages in any order', () => {
    const hash = variantsHash(KEY);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(variantsHash({ ...KEY, childrenAges: [4] })).toBe(hash);
    expect(variantsHash({ ...KEY, childrenAges: [4, 2] })).toBe(
      variantsHash({ ...KEY, childrenAges: [2, 4] }),
    );
    for (const change of [
      { nights: 8 },
      { adults: 3 },
      { checkIn: '2026-12-18' },
      { hotelExternalId: '1' },
      { supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02' },
      { childrenAges: [] },
    ]) {
      expect(variantsHash({ ...KEY, ...change })).not.toBe(hash);
    }
  });

  it('stores the variants under the offer’s date, nights and party, without filters or a budget', () => {
    expect(
      variantsQuery(
        { departure: 'Бишкек', country: 'Вьетнам' },
        { checkIn: '2026-12-17', nights: 7, adults: 2, childrenAges: [4] },
      ),
    ).toEqual({
      departure: 'Бишкек',
      country: 'Вьетнам',
      resorts: [],
      checkIn: { from: '2026-12-17', to: '2026-12-17' },
      nights: { from: 7, to: 7 },
      adults: 2,
      childrenAges: [4],
      meals: [],
      stars: [],
    });
  });

  it('keeps one variant per room, meal and placement — the cheapest — and tells an extra bed apart', () => {
    const kept = uniqueVariants([
      record('GARDEN BUNGALOW', 2_296, { raw: { placement: '2 ADL + 1 CHD' } }),
      record('GARDEN BUNGALOW', 2_310, { raw: { placement: '2 ADL + 1 CHD', tour: 'other' } }),
      record('SEA VIEW BUNGALOW', 2_355, { raw: { placement: '2 ADL + 1 CHD' } }),
      record('garden  bungalow', 2_400, { raw: { placement: '2 ADL + 1 CHD EXB' } }),
      record('GARDEN BUNGALOW', 2_450, { meal: 'HB', raw: { placement: '2 ADL + 1 CHD' } }),
      record('GARDEN BUNGALOW', 2_500),
    ]);

    expect(kept.map((variant) => [variant.room, variant.meal, variant.price])).toEqual([
      ['GARDEN BUNGALOW', 'BB', 2_296],
      ['SEA VIEW BUNGALOW', 'BB', 2_355],
      ['garden  bungalow', 'BB', 2_400],
      ['GARDEN BUNGALOW', 'HB', 2_450],
      ['GARDEN BUNGALOW', 'BB', 2_500],
    ]);
    expect(uniqueVariants([])).toEqual([]);
  });
});
```

Создайте `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelVariants, HotelVariantsResult } from '../search/hotel-variants.js';
import { toOfferSummary } from '../search/search-store.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const VARIANTS_SEARCH = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f10';

/** The offer of the owner's case as the conversation was shown it: №1 of the list of hotels. */
const OFFER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '9001',
  hotelName: 'Milana Beach Resort & Spa',
  resortExternalId: '50',
  resortName: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'GARDEN BUNGALOW',
  meal: 'BB',
  checkIn: '2026-12-17',
  nights: 7,
  adults: 2,
  childrenAges: [4],
  price: 2296,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-10-28T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
} as ShownOffer;

/** A variant of the hotel as the service gives it back: an offer of the search of the variants. */
const variant = (last: string, room: string, price: number) =>
  toOfferSummary({
    ...OFFER,
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${last}`,
    searchId: VARIANTS_SEARCH,
    externalOfferId: `0x${last}`,
    room,
    price,
  });
const FOUND: HotelVariantsResult = {
  kind: 'found',
  searchId: VARIANTS_SEARCH,
  cached: false,
  total: 3,
  offers: [
    variant('21', 'GARDEN BUNGALOW', 2296),
    variant('22', 'SEA VIEW BUNGALOW', 2355),
    variant('23', 'GARDEN BUNGALOW', 2583),
  ],
};

/** The tools over a service answering `result`; `asked` collects what it was asked. */
function toolsWith(result: HotelVariantsResult, asked: Record<string, unknown>[] = []) {
  const settings = {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never;
  const variants: Pick<HotelVariants, 'variantsOf'> = {
    variantsOf: (offerId, options) => {
      asked.push({ offerId, ...options });
      return Promise.resolve(result);
    },
  };
  // The numbers of the conversation go on after the two offers it was shown (1 and 2).
  const numbers = new Map<string, number>();
  return new AiTools(
    { search: unused },
    { options: unused },
    {
      number: (_c, ids) => {
        for (const id of ids) if (!numbers.has(id)) numbers.set(id, numbers.size + 3);
        return Promise.resolve(new Map(ids.map((id) => [id, numbers.get(id)!])));
      },
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    variants,
  );
}
const ask = (tools: AiTools, offer = '№1', list: number | null = null) =>
  tools.call('get_hotel_variants', JSON.stringify({ offer, list }), CONTEXT);

describe('the tool get_hotel_variants (stage 6, part 5e)', () => {
  it('asks the service for the variants of the offer shown and gives them as a new list, №1, №2, …, with prices written out', async () => {
    const asked: Record<string, unknown>[] = [];
    const result = await ask(toolsWith(FOUND, asked));

    expect(result.error).toBeUndefined();
    expect(asked).toEqual([{ offerId: OFFER.id, conversationId: CONTEXT.conversationId }]);
    expect(result.output).toMatchObject({
      status: 'found',
      hotel: 'Milana Beach Resort & Spa',
      stars: 4,
      resort: 'Фукуок',
      check_in: '2026-12-17',
      nights: 7,
      adults: 2,
      children_ages: [4],
      found: 3,
    });
    const offers = result.output['offers'] as { offer: string; room: string; price: string }[];
    expect(offers.map((offer) => [offer.offer, offer.room, offer.price])).toEqual([
      ['№1', 'Garden bungalow', '2 296 USD'],
      ['№2', 'Sea view bungalow', '2 355 USD'],
      ['№3', 'Garden bungalow', '2 583 USD'],
    ]);
    const text = JSON.stringify(result.output);
    expect(text).not.toContain('6d6a5e2c7f');
    expect(text).not.toContain('0x');
    expect(text).not.toContain('kompas');
  });

  it('says when the supplier gave no variants, when it failed, and when the number is unknown', async () => {
    const none = await ask(toolsWith({ ...FOUND, total: 0, offers: [] }));
    expect(none.error).toBeUndefined();
    expect(none.output).toMatchObject({
      status: 'nothing_found',
      hotel: 'Milana Beach Resort & Spa',
    });

    const failed = await ask(toolsWith({ kind: 'failed', error: 'timeout' }));
    expect(failed.error).toBe('supplier_failed');
    expect(JSON.stringify(failed.output)).not.toContain('timeout');

    const gone = await ask(toolsWith({ kind: 'unknown_offer' }));
    expect(gone.error).toBe('unknown_offer');

    const asked: Record<string, unknown>[] = [];
    const unknown = await ask(toolsWith(FOUND, asked), '№9');
    expect(unknown.error).toBe('unknown_offer');
    expect(asked).toEqual([]);
  });

  it('is the last tool, after send_hotel_photos (the cache of the prompt resets once)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-3)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
    ]);
  });
});
```

Правки остальных тестов скриптом (последний инструмент, номер в строке подборки, `SHOWN_OFFERS_IN_CONTEXT` 24, проверка `variants`, мир `ai-eval`, сценарий на подставной модели, сводка отчёта, способность `hotelVariants` и `listHotelVariants` у адаптера, инструмент над настоящим `HotelVariants`):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', [
    ("""  it('is the last tool, after handoff_to_human (the cache of the prompt resets once)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-2)).toEqual(['handoff_to_human', 'send_hotel_photos']);
  });
""",
     """  it('comes after handoff_to_human, before get_hotel_variants (the cache of the prompt reset once each)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-3)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
    ]);
  });
"""),
])

edit('apps/api/src/ai/ai-format.spec.ts', [
    ("""      '№3 — Kompas Four 4*, Кемер, вылет 2026-11-12, 7 ноч., AI, 1 235 USD (≈ 108 019 сом)',
""",
     """      '№3 — Kompas Four 4*, Кемер, вылет 2026-11-12, 7 ноч., Standard, AI, 1 235 USD (≈ 108 019 сом)',
"""),
    ("""      '№1 — Kompas Four, Кемер, вылет 2026-11-12, 7 ноч., AI, 1 235 USD',
""",
     """      '№1 — Kompas Four, Кемер, вылет 2026-11-12, 7 ноч., Standard, AI, 1 235 USD',
"""),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""        '  №1 — Hotel 4 4*, Кемер, вылет 2026-12-10, 7 ноч., AI, 704 USD',
        '  №2 — Hotel 5 4*, Кемер, вылет 2026-12-10, 7 ноч., AI, 705 USD',
""",
     """        '  №1 — Hotel 4 4*, Кемер, вылет 2026-12-10, 7 ноч., Standard, AI, 704 USD',
        '  №2 — Hotel 5 4*, Кемер, вылет 2026-12-10, 7 ноч., Standard, AI, 705 USD',
"""),
    ("""        '  №1 — Hotel 1 4*, Кемер, вылет 2026-12-10, 7 ноч., AI, 701 USD',
""",
     """        '  №1 — Hotel 1 4*, Кемер, вылет 2026-12-10, 7 ноч., Standard, AI, 701 USD',
"""),
    ("""    expect(SHOWN_OFFERS_IN_CONTEXT).toBe(16);
""",
     """    expect(SHOWN_OFFERS_IN_CONTEXT).toBe(24);
"""),
])

edit('apps/api/src/ai/eval/eval-checks.spec.ts', [
    ("""  it('names a fact the reply had to say and did not, and a word it had not to say and did', () => {
""",
     """  it('names the variants of a hotel not asked, or asked against the step (stage 6, part 5e)', () => {
    const variantsCall = {
      name: 'get_hotel_variants',
      input: { offer: '№1', list: null },
      output: { status: 'found', found: 3 },
    };
    const reply = 'Вид на море есть.';

    expect(
      turnViolations(turn(reply, { calls: [variantsCall] }), check({ expect: { variants: true } })),
    ).toEqual([]);
    expect(turnViolations(turn(reply), check({ expect: { variants: true } }))).toEqual([
      'variants_missing',
    ]);
    expect(
      turnViolations(
        turn(reply, { calls: [variantsCall] }),
        check({ expect: { variants: false } }),
      ),
    ).toEqual(['variants_unexpected']);
    expect(turnViolations(turn(reply, { calls: [variantsCall] }), check())).toEqual([]);
  });

  it('names a fact the reply had to say and did not, and a word it had not to say and did', () => {
"""),
])

edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("""  it('answers as the real search does to a date gone, a name it does not know, failed suppliers', async () => {
""",
     """  it('gives the other rooms of a hotel shown as a list of their own, dearer by the sums of the script (stage 6, part 5e)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same');
    const found = await world.search(QUERY, { conversationId: dialogue.id, pageSize: 2 });
    if (found.kind !== 'results') throw new Error('no results');
    await world.number(
      dialogue.id,
      found.offers.map((offer) => offer.id),
    );

    const variants = await world.variantsOf(found.offers[0]!.id, { conversationId: dialogue.id });

    expect(variants.kind).toBe('found');
    if (variants.kind !== 'found') return;
    expect(variants.total).toBe(3);
    expect(variants.searchId).not.toBe(found.searchId);
    expect(variants.offers.map((offer) => [offer.hotel, offer.room, offer.price])).toEqual([
      ['Olive Coast Hotel', 'Standard', 876],
      ['Olive Coast Hotel', 'Sea view', 1_197],
      ['Olive Coast Hotel', 'Family suite', 1_520],
    ]);
    expect(new Set(variants.offers.map((offer) => offer.id)).size).toBe(3);
    // A list of its own: its numbers go on, its places start at №1, and it is the current one.
    const numbers = await world.number(
      dialogue.id,
      variants.offers.map((offer) => offer.id),
    );
    expect(variants.offers.map((offer) => numbers.get(offer.id))).toEqual([3, 4, 5]);
    expect((await world.find(dialogue.id, '№2'))?.room).toBe('Sea view');
    expect((await world.find(dialogue.id, '№2', 1))?.hotelName).toBe('Sea Breeze Resort');
    expect(await world.variantsOf('no-such-offer', { conversationId: dialogue.id })).toEqual({
      kind: 'unknown_offer',
    });
    const failing = world.dialogue('all_failed', 'same');
    expect(await world.variantsOf(found.offers[0]!.id, { conversationId: failing.id })).toEqual({
      kind: 'failed',
      error: 'timeout',
    });
  });

  it('answers as the real search does to a date gone, a name it does not know, failed suppliers', async () => {
"""),
])

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("""  it('reports a price and an offer from nowhere, a search not made and another language', async () => {
""",
     """  it('asks the variants of a hotel when the step expects it, and names their prices from the tool (stage 6, part 5e)', async () => {
    const report = await run(
      [
        scenario('t-sea-view', {
          steps: [
            { text: 'Нужен тур в Турцию', expect: { search: true } },
            { text: 'А в №1 есть вид на море?', expect: { variants: true, lead: false } },
          ],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        namesFirstOffer,
        modelCall('get_hotel_variants', { offer: '№1', list: null }),
        (request) => {
          const [, sea] = lastOutput(request)['offers'] as {
            offer: string;
            room: string;
            price: string;
          }[];
          return modelText(`Есть: ${sea!.offer} — ${sea!.room}, ${sea!.price}.`);
        },
      ],
    );

    expect(report.scenarios[0]).toMatchObject({
      turns: 2,
      requests: 4,
      failure: null,
      violations: [],
    });

    const missing = await run(
      [
        scenario('t-no-variants', {
          steps: [{ text: 'А в №1 есть вид на море?', expect: { variants: true } }],
        }),
      ],
      [modelText('Вид на море есть.')],
    );
    expect(missing.scenarios[0]!.violations).toEqual(['variants_missing']);
  });

  it('reports a price and an offer from nowhere, a search not made and another language', async () => {
"""),
])

edit('apps/api/src/ai/test-chat/test-chat-report.spec.ts', [
    ("""  it('says how many photos were queued, or that the links were given', () => {
""",
     """  it('says how many variants of the hotel were found and under which numbers (stage 6, part 5e)', () => {
    expect(
      toolSummary(
        'get_hotel_variants',
        { offer: '№1', list: null },
        { status: 'found', found: 3, offers: [{ offer: '№1' }, { offer: '№2' }, { offer: '№3' }] },
      ),
    ).toEqual({ offer: '№1', status: 'found', found: 3, offers: ['№1', '№2', '№3'] });
    expect(
      toolSummary('get_hotel_variants', { offer: '№2', list: 1 }, { status: 'nothing_found' }),
    ).toEqual({ offer: '№2', status: 'nothing_found', found: 0, offers: [] });
  });

  it('says how many photos were queued, or that the links were given', () => {
"""),
])

edit('apps/api/test/samo-adapter.int-spec.ts', [
    ("""      'hotelDetails',
      'booking',
    ]);
""",
     """      'hotelDetails',
      'hotelVariants',
      'booking',
    ]);
"""),
    ("""      'recheck',
      'hotelDetails',
    ]);
  });
""",
     """      'recheck',
      'hotelDetails',
      'hotelVariants',
    ]);
  });
"""),
])

edit('apps/api/test/samo-adapter-search.int-spec.ts', [
    ("""      'hotelDetails',
    ]);
  });
""",
     """      'hotelDetails',
      'hotelVariants',
    ]);
  });
"""),
    ("""    it('reports a new price', async () => {
""",
     """    it('lists every variant of the hotel for the same date, nights and party (stage 6, part 5e)', async () => {
      fake.reply(
        'SearchTour_PRICES',
        prices(
          { ...PRICE, id: '0xsea', room: 'SEA VIEW BUNGALOW', roomKey: '2', price: '2355' },
          { ...PRICE, id: '0xgarden', price: '2296' },
        ),
      );

      const { items, skipped } = await adapter.listHotelVariants(snapshotOf(found));

      expect(adapter.capabilities.has('hotelVariants')).toBe(true);
      expect(skipped).toBe(0);
      expect(items.map((offer) => [offer.externalId, offer.room, offer.price])).toEqual([
        ['0xsea', 'SEA VIEW BUNGALOW', 2355],
        ['0xgarden', found.room, 2296],
      ]);
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]!.params).toMatchObject({
        action: 'SearchTour_PRICES',
        CHECKIN_BEG: '20140215',
        CHECKIN_END: '20140215',
        NIGHTS_FROM: '13',
        NIGHTS_TILL: '13',
        ADULT: '1',
        CHILD: '1',
        AGES: '5',
        HOTELS: '16531',
        PARTITION_PRICE: '63',
      });
    });

    it('reports a new price', async () => {
"""),
])

edit('apps/api/test/ai-context.int-spec.ts', [
    ("""    // One search: one list, the current one, all twelve offers (SHOWN_OFFERS_IN_CONTEXT is 16).
""",
     """    // One search: one list, the current one, all twelve offers (SHOWN_OFFERS_IN_CONTEXT is 24).
"""),
    ("""      '  №3 — Hotel 3 4*, Кемер, вылет 2026-11-12, 7 ноч., AI, 702 USD (≈ 61 425 сом)',
""",
     """      '  №3 — Hotel 3 4*, Кемер, вылет 2026-11-12, 7 ноч., Standard, AI, 702 USD (≈ 61 425 сом)',
"""),
])

edit('apps/api/test/ai-tools.int-spec.ts', [
    ("""import { OfferRecheck } from '../src/search/offer-recheck.service.js';
""",
     """import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelVariants } from '../src/search/hotel-variants.js';
import { OfferRecheck } from '../src/search/offer-recheck.service.js';
import { SearchStore } from '../src/search/search-store.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
"""),
    ("""  it('hands the conversation to a manager when the model asks, with its reason and summary', async () => {
""",
     """  it('lists the variants of the hotel of an offer shown as a new list and reuses them from the cache (stage 6, part 5e)', async () => {
    const conversationId = await newConversation();
    const pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const shown = new ConversationOffers(db, pool);
    const settings = settingsStub({
      'search.offersForAi': 8,
      'search.cacheMinutes': 5,
      'business.kgsRates': { USD: 87.5 },
    });
    const variants = new HotelVariants(
      moduleRef.get(SearchStore),
      moduleRef.get(SuppliersService),
      settings,
      { info: () => undefined },
      5_000,
      moduleRef.get(HotelLinks),
    );
    const tools = new AiTools(
      moduleRef.get(SearchService),
      moduleRef.get(SearchOptionsService),
      shown,
      settings,
      new AiLeads(db, pool, shown, moduleRef.get(OfferRecheck), { info: () => undefined }),
      moduleRef.get(PromptsStore),
      undefined,
      undefined,
      undefined,
      variants,
    );
    const call = (name: string, args: Record<string, unknown>) =>
      tools.call(name, JSON.stringify(args), { conversationId });
    // The narrowed request of the hotel (HOTELS) answers its rooms and placements, unsorted.
    const garden: ScriptedPrice = {
      hotelKey: '1002',
      hotel: 'Kompas Four',
      price: 700,
      fields: { id: '0x1002-garden', room: 'GARDEN BUNGALOW', roomKey: '1' },
    };
    kompas.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === '1002'
        ? pricesAnswer(params, [
            {
              ...garden,
              price: 760,
              fields: { id: '0x1002-sea', room: 'SEA VIEW BUNGALOW', roomKey: '2' },
            },
            {
              ...garden,
              price: 790,
              fields: { ...garden.fields, id: '0x1002-exb', htPlace: 'EXB', htPlaceKey: '9' },
            },
            garden,
          ])
        : pricesAnswer(params, HOTELS),
    );
    await call('search_tours', SEARCH);

    const first = await call('get_hotel_variants', { offer: '№1', list: null });

    expect(first.error).toBeUndefined();
    expect(first.output).toMatchObject({
      status: 'found',
      hotel: 'Kompas Four',
      check_in: SEARCH.check_in_from,
      nights: 7,
      found: 3,
    });
    const offersOf = (result: ToolCallResult) =>
      (result.output['offers'] as { offer: string; room: string; price: string }[]).map((offer) => [
        offer.offer,
        offer.room,
        offer.price,
      ]);
    expect(offersOf(first)).toEqual([
      ['№1', 'Garden bungalow', '700 USD'],
      ['№2', 'Sea view bungalow', '760 USD'],
      ['№3', 'Garden bungalow', '790 USD'],
    ]);
    expect(JSON.stringify(first.output)).not.toContain('0x1002');
    // The variants are the current list; the hotels are list 1.
    const details = await call('get_offer_details', { offer: '№2', list: null });
    expect(details.output).toMatchObject({
      status: 'found',
      offer: '№2',
      hotel: 'Kompas Four',
      room: 'Sea view bungalow',
      price: '760 USD',
    });
    const earlier = await call('get_offer_details', { offer: '№2', list: 1 });
    expect(earlier.output).toMatchObject({ status: 'found', offer: '№2', hotel: 'Kompas Five' });
    // Asked again within the cache: the same search, the same numbers, no request to the supplier.
    const again = await call('get_hotel_variants', { offer: '№1', list: 1 });
    expect(again.output).toMatchObject({ status: 'found', found: 3 });
    expect(offersOf(again)).toEqual(offersOf(first));
    expect(kompas.requests.filter((request) => request.params['HOTELS'] === '1002')).toHaveLength(
      1,
    );
    const stored = await db
      .select({ query: searches.query, resultCount: searches.resultCount })
      .from(searches)
      .where(eq(searches.conversationId, conversationId))
      .orderBy(searches.createdAt);
    expect(stored.map((row) => [row.query.checkIn, row.query.nights, row.resultCount])).toEqual([
      [{ from: SEARCH.check_in_from, to: SEARCH.check_in_to }, { from: 7, to: 7 }, 2],
      [{ from: SEARCH.check_in_from, to: SEARCH.check_in_from }, { from: 7, to: 7 }, 3],
    ]);
  });

  it('hands the conversation to a manager when the model asks, with its reason and summary', async () => {
"""),
])

# Отступление прогона (исполнитель, 2026-10-28): списки имён инструментов в трёх интеграционных
# тестах — новый инструмент последним (в тексте плана их не было: тесты ждали 7 имён, а их 8).
for path in ['apps/api/test/ai-tools.int-spec.ts', 'apps/api/test/ai-turn.int-spec.ts',
             'apps/api/test/test-chat-runner.int-spec.ts']:
    edit(path, [
        ("""      'handoff_to_human',
      'send_hotel_photos',
    ]);
""",
         """      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
    ]);
"""),
    ])
PY
```

Run: `pnpm vitest run apps/api/src/search/hotel-variants.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/eval apps/api/src/ai/test-chat/test-chat-report.spec.ts`

Expected: падают — `hotel-variants.spec.ts` и `ai-hotel-variants-tool.spec.ts` не находят модуль `./hotel-variants.js`; `ai-format.spec.ts` — строки без `Standard`; `ai-context.spec.ts` — `16` вместо `24`; `ai-hotel-photos-tool.spec.ts` — три последних инструмента; `eval-checks.spec.ts` — `variants` не в `TurnExpectation` (тип) и `[]` вместо `['variants_missing']`; `eval-world.spec.ts`, `ai-eval.spec.ts` — `variantsOf` не функция / `unknown_tool`; `test-chat-report.spec.ts` — `{}` вместо сводки. **Вывод прогона исполнителя:** `Test Files  9 failed | 1 passed (10)`, `Tests  10 failed | 72 passed (82)` — ровно ожидаемые причины (модуль не найден, строки без `Standard`, `16`, три последних инструмента, `unknown_tool`, `[]` вместо `['variants_missing']`, `world.variantsOf is not a function`, `{}` вместо сводки).

- [ ] **Step 2: Код**

Создайте `apps/api/src/search/hotel-variants.ts`:

```ts
import { createHash } from 'node:crypto';
import type {
  OfferSummary,
  SearchQuery,
  SearchSupplierStatus,
  SupplierErrorKind,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { normalizeName } from './search-plan.js';
import { compareOffers, hotelKeyOf, keepsOffer, toOfferRecord } from './search-results.js';
import { type OfferRecord, SearchStore, type StoredOffer, toOfferSummary } from './search-store.js';
import { SEARCH_DEADLINE } from './search.service.js';

/*
 * The variants of a hotel for the AI (stage 6, part 5e; the owner's case of 2026-10-28: Milana
 * Beach Resort & Spa 4*, Phu Quoc, 17.12.2026, 7 nights, 2 adults and a child — Kompas sells a
 * garden bungalow at 2 296 USD, a sea-view bungalow at 2 355 USD and other placements up to
 * 2 583 USD; the search, `PARTITION_PRICE=32`, keeps the cheapest row of the hotel only, and the
 * AI told the customer the price of the sea view was unknown). When the customer asks of another
 * room, view, placement or meal of a hotel shown, the supplier is asked for every variant of that
 * hotel for the same date, nights and party (the request of a recheck, `PARTITION_PRICE=63`;
 * reference, section 8, questions 10 and 13), the variants are stored as a search of their own —
 * a list of its own to the conversation, numbered №1, №2, … afresh (part 5d: a list is one
 * search) — and reused for `search.cacheMinutes`, like any search. Nothing here is a customer's.
 */

/**
 * The most variants the AI is given of one hotel (the rest stay stored, `total` says how many):
 * with the list of hotels before it (`search.offersForAi`, 8) they fit the turn's message
 * (SHOWN_OFFERS_IN_CONTEXT, 24). At Kompas a hotel has 4–8 rows under `PARTITION_PRICE=63`;
 * with a child, the placements add a few.
 */
export const HOTEL_VARIANTS_FOR_AI = 12;

export interface HotelVariantsOptions {
  /**
   * The conversation whose AI asks (`searches.conversation_id`, stage 4); none in the test chat.
   * Stored with the search that runs; a search the cache gives back stays the earlier one's.
   */
  conversationId?: string;
}

/** The key of the variants of a hotel: one search per supplier, hotel, date, nights and party. */
export interface HotelVariantsKey {
  supplierId: string;
  hotelExternalId: string;
  checkIn: string;
  nights: number;
  adults: number;
  childrenAges: readonly number[];
}

/**
 * What the variants came to: `found` — the search of the variants (new, or the cache's within
 * `search.cacheMinutes`: `cached`), its first HOTEL_VARIANTS_FOR_AI offers cheapest first and how
 * many there are in all (none at all when the supplier answered with nothing sellable);
 * `unknown_offer` — no such offer (gone with its search); `failed` — the supplier was not asked
 * (switched off, not configured, without the capability: `unavailable`) or failed (its error).
 */
export type HotelVariantsResult =
  | { kind: 'found'; searchId: string; cached: boolean; total: number; offers: OfferSummary[] }
  | { kind: 'unknown_offer' }
  | { kind: 'failed'; error: SupplierErrorKind };

/** Where HotelVariants writes its lines (ids, codes and numbers). PinoLogger fits it. */
export interface HotelVariantsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/** The variants as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_VARIANTS: Pick<HotelVariants, 'variantsOf'> = {
  variantsOf: () => Promise.resolve({ kind: 'failed', error: 'unavailable' }),
};

/**
 * The `query_hash` of the search of the variants: SHA-256 of the key under a mark of its own, so
 * it never meets the hash of a customer's request (`queryHash`) and the cache of the search finds
 * the variants of the same hotel, date, nights and party only. The ages in any order.
 */
export function variantsHash(key: HotelVariantsKey): string {
  const canonical = JSON.stringify([
    'hotel_variants',
    key.supplierId,
    key.hotelExternalId,
    key.checkIn,
    key.nights,
    key.adults,
    [...key.childrenAges].sort((a, b) => a - b),
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * The query stored with the variants (`searches.query`): the departure city and the country of
 * the search the offer came from, the offer's date, nights and party; no resorts, meals, stars or
 * budget — a sea view over the budget is still what the customer asked about.
 */
export function variantsQuery(
  parent: Pick<SearchQuery, 'departure' | 'country'>,
  offer: Pick<StoredOffer, 'checkIn' | 'nights' | 'adults' | 'childrenAges'>,
): SearchQuery {
  return {
    departure: parent.departure,
    country: parent.country,
    resorts: [],
    checkIn: { from: offer.checkIn, to: offer.checkIn },
    nights: { from: offer.nights, to: offer.nights },
    adults: offer.adults,
    childrenAges: [...offer.childrenAges],
    meals: [],
    stars: [],
  };
}

/**
 * The variants without the twins of the same room, meal and placement (`offers.raw.placement`:
 * with and without an extra bed are two placements, so both stay): under `PARTITION_PRICE=63` a
 * SAMO installation may answer a row per tour (another flight) of one room — of those the first
 * stays, the cheapest, as `records` are sorted by price. Compared by `normalizeName`.
 */
export function uniqueVariants(records: readonly OfferRecord[]): OfferRecord[] {
  const seen = new Set<string>();
  const kept: OfferRecord[] = [];
  for (const record of records) {
    const placement = record.raw['placement'];
    const key = [
      normalizeName(record.room),
      normalizeName(record.meal),
      typeof placement === 'string' ? normalizeName(placement) : '',
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(record);
  }
  return kept;
}

@Injectable()
export class HotelVariants {
  constructor(
    private readonly store: SearchStore,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelVariants.name) private readonly logger: HotelVariantsLogger,
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,
  ) {}

  /**
   * The variants of the hotel of the offer `offerId` for its date, nights and party: the search of
   * the cache when one is fresh (`search.cacheMinutes`), otherwise one request to the offer's
   * supplier (within SEARCH_DEADLINE_MS, under the supplier's own limits of time and of requests
   * at a time), its rows of that hotel that can be sold (`keepsOffer`), cheapest first, one per
   * room, meal and placement, keyed by the hotel the offer stands for (`hotel_key`), stored as a
   * search of the conversation. The links of the hotel come with the results as they do for a
   * search of the AI (`ensure`: the search of a missing one is queued).
   */
  async variantsOf(
    offerId: string,
    options: HotelVariantsOptions = {},
  ): Promise<HotelVariantsResult> {
    const started = performance.now();
    const offer = await this.store.findOffer(offerId);
    if (offer === undefined) return { kind: 'unknown_offer' };
    const parent = await this.store.findSearch(offer.searchId);
    if (parent === undefined) return { kind: 'unknown_offer' };
    const hash = variantsHash({
      supplierId: offer.supplierId,
      hotelExternalId: offer.hotelExternalId,
      checkIn: offer.checkIn,
      nights: offer.nights,
      adults: offer.adults,
      childrenAges: offer.childrenAges,
    });
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
    if (cacheMinutes > 0) {
      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return this.#results(earlier, true);
    }
    const supplier = await this.suppliers.findById(offer.supplierId);
    const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
    if (
      supplier === undefined ||
      adapter?.listHotelVariants === undefined ||
      !adapter.capabilities.has('hotelVariants')
    ) {
      this.logger.info(
        { offerId, supplier: offer.supplierCode, error: 'unavailable' },
        'hotel variants not asked',
      );
      return { kind: 'failed', error: 'unavailable' };
    }
    const deadline = AbortSignal.timeout(this.deadlineMs);
    let rows: SupplierOffer[];
    try {
      ({ items: rows } = await adapter.listHotelVariants(
        {
          externalId: offer.externalOfferId,
          price: offer.price,
          currency: offer.currency,
          request: offer.request,
        },
        { signal: deadline },
      ));
    } catch (error) {
      // The supplier's failure, or our deadline; anything else is ours and fails the call.
      const code: SupplierErrorKind | undefined =
        error instanceof SupplierError ? error.code : deadline.aborted ? 'timeout' : undefined;
      if (code === undefined) throw error;
      this.logger.info({ offerId, supplier: supplier.code, error: code }, 'hotel variants failed');
      return { kind: 'failed', error: code };
    }
    const rates = await this.settings.get('business.kgsRates');
    const query = variantsQuery(parent.query, offer);
    const records: OfferRecord[] = [];
    for (const row of rows) {
      if (row.hotelExternalId !== offer.hotelExternalId) continue;
      const record = toOfferRecord(row, offer.supplierId, query, rates);
      if (keepsOffer(row, record, query, rates)) records.push(record);
    }
    records.sort(compareOffers);
    // The hotel the offer stands for (part 5c): the variants are its, twin or not.
    const hotelKey = offer.hotelKey ?? hotelKeyOf(offer.supplierId, offer.hotelExternalId);
    for (const record of records) record.hotelKey = hotelKey;
    const variants = uniqueVariants(records);
    const status: SearchSupplierStatus = {
      supplier: supplier.code,
      name: supplier.name,
      outcome: 'ok',
      requests: 1,
      offers: variants.length,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: null,
    };
    const search = await this.store.save({
      ...(options.conversationId === undefined ? {} : { conversationId: options.conversationId }),
      query,
      queryHash: hash,
      partial: false,
      supplierResults: [status],
      durationMs: Math.round(performance.now() - started),
      offers: variants,
    });
    this.logger.info(
      {
        offerId,
        searchId: search.id,
        supplier: supplier.code,
        rows: rows.length,
        variants: variants.length,
        durationMs: search.durationMs,
      },
      'hotel variants done',
    );
    return this.#results(search, false);
  }

  /** The first HOTEL_VARIANTS_FOR_AI offers of the search of the variants, with the links of the hotel. */
  async #results(search: Search, cached: boolean): Promise<HotelVariantsResult> {
    const offers = await this.store.page(search.id, 1, HOTEL_VARIANTS_FOR_AI);
    const links = await this.links.linksFor(offers, { ensure: true });
    return {
      kind: 'found',
      searchId: search.id,
      cached,
      total: search.resultCount,
      offers: offers.map((offer) =>
        toOfferSummary(
          offer,
          links.get(offer.id)?.hotel ?? null,
          links.get(offer.id)?.tour ?? null,
        ),
      ),
    };
  }
}
```

Правки остальных файлов скриптом (поставщик: способность и метод; адаптер SAMO: `listHotelVariants`, общий разбор `request`; модуль; инструменты: `get_hotel_variants` последним, описание деталей; формат: номер в строке; контекст: 24 и правила; проверки, мир, сценарий и прогон `ai-eval`; тестовый чат: обёртка и сводка):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/suppliers/travel-supplier.ts', [
    ("""  /** The description and the photos of a hotel (stage 5, part 6): optional, `getHotelDetails`. */
  'hotelDetails',
  'booking',
] as const;
""",
     """  /** The description and the photos of a hotel (stage 5, part 6): optional, `getHotelDetails`. */
  'hotelDetails',
  /** Every variant of a hotel for an offer's date, nights and party (stage 6, part 5e): optional, `listHotelVariants`. */
  'hotelVariants',
  'booking',
] as const;
"""),
    ("""  getHotelDetails?(
    hotelId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierHotelDetails | undefined>;
}
""",
     """  getHotelDetails?(
    hotelId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierHotelDetails | undefined>;

  /**
   * `hotelVariants`, present only on an adapter that declares it (stage 6, part 5e): every variant
   * of the offer's hotel — rooms, meals, placements — for the offer's date, nights and party, as
   * the supplier gives them (one without places or stopped is the caller's to drop), read row by
   * row; nothing matches — an empty listing.
   */
  listHotelVariants?(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;
}
"""),
])

edit('apps/api/src/suppliers/samo/samo-adapter.ts', [
    ("""  type SamoPricesPage,
  SamoOfferRequestSchema,
""",
     """  type SamoPricesPage,
  type SamoOfferRequest,
  SamoOfferRequestSchema,
"""),
    ("""    'recheck',
    'hotelDetails',
  ]);
""",
     """    'recheck',
    'hotelDetails',
    'hotelVariants',
  ]);
"""),
    ("""    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    const request = parsed.data;
    const answer = await this.#prices(recheckParams(request), options);
    const { items } = readPrices(answer.prices, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }
""",
     """    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const request = this.#offerRequest(snapshot);
    const answer = await this.#prices(recheckParams(request), options);
    const { items } = readPrices(answer.prices, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * Every variant of the offer's hotel for the same date, nights and party (stage 6, part 5e): the
   * request of a recheck — narrowed to the hotel, `PARTITION_PRICE=63` — read row by row, as the
   * supplier sorts it (cheapest first). At Kompas: a row per room, meal, placement and tour where
   * the search (32) kept one; the offer of the search is among them, usually under another id
   * (reference, section 8, questions 10 and 13). `no_results` is no variants. Each row comes as
   * the supplier gave it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  async listHotelVariants(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    options.signal?.throwIfAborted();
    const request = this.#offerRequest(snapshot);
    const answer = await this.#prices(recheckParams(request), options);
    return readPrices(answer.prices, { ...request });
  }
"""),
    ("""  /** A page of `SearchTour_PRICES`; "nothing matches" (`no_results`) is a page without prices. */
  async #prices(params: SamoParams, options: SupplierCallOptions): Promise<SamoPricesPage> {
""",
     """  /**
   * The request an offer was found by (`SupplierOffer.request`), read back; an offer of another
   * kind — not of a SAMO search, or stored by a release that lacked a field — is refused before
   * any request.
   */
  #offerRequest(snapshot: SupplierOfferSnapshot): SamoOfferRequest {
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PRICES',
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    return parsed.data;
  }

  /** A page of `SearchTour_PRICES`; "nothing matches" (`no_results`) is a page without prices. */
  async #prices(params: SamoParams, options: SupplierCallOptions): Promise<SamoPricesPage> {
"""),
])

edit('apps/api/src/search/search-core.module.ts', [
    ("""import { HotelDetails } from './hotel-details.js';
import { OfferRecheck } from './offer-recheck.service.js';
""",
     """import { HotelDetails } from './hotel-details.js';
import { HotelVariants } from './hotel-variants.js';
import { OfferRecheck } from './offer-recheck.service.js';
"""),
    (""" * web role, `get_offer_details` in the worker. The hotels across the suppliers (stage 6, part 5c:
 * HotelsModule) come with them: the search keys its offers by the hotel they stand for.
 */
""",
     """ * web role, `get_offer_details` in the worker. The hotels across the suppliers (stage 6, part 5c:
 * HotelsModule) come with them: the search keys its offers by the hotel they stand for. The
 * variants of a hotel (part 5e: HotelVariants) — `get_hotel_variants` in the worker.
 */
"""),
    ("""    SearchOptionsService,
    HotelDetails,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [
    SearchService,
    SearchStore,
    OfferRecheck,
    SearchOptionsService,
    HotelDetails,
    HotelsModule,
  ],
""",
     """    SearchOptionsService,
    HotelDetails,
    HotelVariants,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [
    SearchService,
    SearchStore,
    OfferRecheck,
    SearchOptionsService,
    HotelDetails,
    HotelVariants,
    HotelsModule,
  ],
"""),
])

edit('apps/api/src/ai/ai-format.ts', [
    ("""/** One line of an offer for the turn's message: `№3 — Kompas Four 4*, Кемер, вылет …, 700 USD`. */
export function offerLine(offer: OfferSummary, index: number): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  return `${offerLabel(index)} — ${plain(offer.hotel)}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
""",
     """/**
 * One line of an offer for the turn's message: `№3 — Kompas Four 4*, Кемер, вылет …, 7 ноч.,
 * Standard, AI, 700 USD`. With the room (stage 6, part 5e): in a list of the variants of one hotel
 * the rooms are what tells the numbers apart.
 */
export function offerLine(offer: OfferSummary, index: number): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  return `${offerLabel(index)} — ${plain(offer.hotel)}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${plain(roomForAi(offer.room), 30)}, ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
"""),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("""- Цену называй только из ответа search_tours или get_offer_details этого диалога — так, как она там написана""",
     """- Цену называй только из ответа search_tours, get_hotel_variants или get_offer_details этого диалога — так, как она там написана"""),
    ("""- Тип номера переводи коротко по-русски («двухместный, без вида», «улучшенный, с видом на море»); латинские названия капсом не копируй. Что входит в тур — поле includes ответа get_offer_details; «не указано» не отвечай.
""",
     """- Тип номера переводи коротко по-русски («двухместный, без вида», «улучшенный, с видом на море»); латинские названия капсом не копируй. Что входит в тур — поле includes ответа get_offer_details; «не указано» не отвечай.
- О другом номере, виде из окна, размещении (доп. кровать) или питании в отеле показанного варианта и о цене такого номера спрашивай инструмент get_hotel_variants по номеру варианта: он даёт все варианты этого отеля на те же даты и состав с ценами как новую подборку — номера в ней снова с №1, по ним работают get_offer_details, send_hotel_photos и create_lead. Не отвечай «цена неизвестна» и не бери цены номеров из описания отеля (hotel_rooms — только названия и описания номеров).
"""),
    ("""/**
 * The offers shown to the conversation the turn's message lists: the current list and the one
 * before it, at `search.offersForAi` 8 (stage 6, part 5d: a list cut in the middle would tell the
 * model wrong numbers).
 */
export const SHOWN_OFFERS_IN_CONTEXT = 16;
""",
     """/**
 * The offers shown to the conversation the turn's message lists: the current list and the one
 * before it — the variants of a hotel (HOTEL_VARIANTS_FOR_AI, 12; stage 6, part 5e) after the
 * list of hotels (`search.offersForAi`, 8), or two lists of hotels (part 5d: a list cut in the
 * middle would tell the model wrong numbers).
 */
export const SHOWN_OFFERS_IN_CONTEXT = 24;
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("""import { readOfferRaw } from '../search/offer-details.js';
""",
     """import { HotelVariants, NO_HOTEL_VARIANTS } from '../search/hotel-variants.js';
import { readOfferRaw } from '../search/offer-details.js';
"""),
    ("""const HotelPhotosInput = z.object({
  offer: OfferLabel,
  list: OfferList,
});
""",
     """const HotelPhotosInput = z.object({
  offer: OfferLabel,
  list: OfferList,
});

const HotelVariantsInput = z.object({
  offer: OfferLabel,
  list: OfferList,
});
"""),
    (""" * knowledge base and descriptions of hotels of their own too (stage 5, part 7: EvalKnowledge and
 * EVAL_HOTEL_DETAILS for the seventh and the last argument; the worker gets KnowledgeSearch and
 * HotelDetails). A test that gives neither has none (NO_KNOWLEDGE, NO_HOTEL_DETAILS).
 */
""",
     """ * knowledge base and descriptions of hotels of their own too (stage 5, part 7: EvalKnowledge and
 * EVAL_HOTEL_DETAILS for the seventh and the eighth argument; the worker gets KnowledgeSearch and
 * HotelDetails), and the variants of a hotel of their own (stage 6, part 5e: the world as the last
 * argument; the worker gets HotelVariants). A test that gives none has none (NO_KNOWLEDGE,
 * NO_HOTEL_DETAILS, NO_HOTEL_LINKS, NO_HOTEL_VARIANTS).
 */
"""),
    ("""    @Inject(HotelLinks)
    private readonly links: Pick<HotelLinks, 'linkFor'> = NO_HOTEL_LINKS,
  ) {
""",
     """    @Inject(HotelLinks)
    private readonly links: Pick<HotelLinks, 'linkFor'> = NO_HOTEL_LINKS,
    @Inject(HotelVariants)
    private readonly variants: Pick<HotelVariants, 'variantsOf'> = NO_HOTEL_VARIANTS,
  ) {
"""),
    ("""      // Last (stage 6, part 5c): adding it reset the cache of the prompt once.
      this.#sendHotelPhotos(),
    ];
""",
     """      // Added last, each resetting the cache of the prompt once: stage 6, part 5c and part 5e.
      this.#sendHotelPhotos(),
      this.#getHotelVariants(),
    ];
"""),
    ("""говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price); null —""",
     """говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price; цены других номеров, видов и размещений этого отеля — get_hotel_variants); null —"""),
    ("""  #handoffToHuman() {
""",
     """  /**
   * Every variant of the hotel of an offer shown — rooms, views, placements, meals — for the
   * offer's date, nights and party (stage 6, part 5e): the supplier is asked through HotelVariants
   * (one request, or the cache), the variants are stored as a search of the conversation and come
   * to the model as a list of their own, numbered №1, №2, … afresh, so the model shows them, tells
   * of them and books them like any offer. The offer asked about must be one the conversation was
   * shown; nothing of the supplier's answer reaches the model but `offerView`.
   */
  #getHotelVariants() {
    return tool({
      name: 'get_hotel_variants',
      description:
        'Все варианты размещения в отеле показанного предложения на те же дату вылета, ночи и состав — другие типы номеров (вид на сад, на море, бунгало, семейный), размещение (с доп. кроватью и без), питание — с ценами поставщика, по номеру предложения (№3; подборка — list, null — текущая). Вызывай, когда клиент спрашивает о другом номере, виде из окна, доп. кровати, питании или цене другого номера в этом отеле. found — новая подборка: offers с номерами №1, №2, … заново (как у search_tours): назови клиенту подходящие варианты этими номерами, цену — как в price, тип номера (room) — коротко по-русски; по этим номерам работают get_offer_details, send_hotel_photos и create_lead (list: null, пока эта подборка текущая — «Сведения хода» скажут). nothing_found — поставщик не дал вариантов на эти даты: предложи другие даты или уточнение у менеджера. supplier_failed — поставщик не ответил: скажи, что уточнишь позже или уточнит менеджер; цену не называй.',
      schema: HotelVariantsInput,
      run: async (input, context) => {
        const offer = await this.shown.find(context.conversationId, input.offer, input.list);
        if (offer === undefined) {
          return failed('unknown_offer', {
            message: 'Этому клиенту не показывали предложение с таким номером',
          });
        }
        const found = await this.variants.variantsOf(offer.id, {
          conversationId: context.conversationId,
        });
        if (found.kind === 'unknown_offer') {
          return failed('unknown_offer', {
            message: 'Этому клиенту не показывали предложение с таким номером',
          });
        }
        if (found.kind === 'failed') {
          return failed('supplier_failed', {
            message:
              'Поставщик не ответил о вариантах этого отеля. Скажи клиенту, что уточнишь позже или уточнит менеджер; цену не называй.',
          });
        }
        const about = {
          hotel: plain(offer.hotelName),
          stars: offer.stars,
          resort: plain(offer.resortName),
          check_in: offer.checkIn,
          nights: offer.nights,
          adults: offer.adults,
          children_ages: offer.childrenAges,
        };
        if (found.offers.length === 0) {
          return {
            output: {
              status: 'nothing_found',
              ...about,
              message:
                'Поставщик не дал вариантов этого отеля на эти даты и состав. Предложи клиенту другие даты или уточнение у менеджера.',
            },
          };
        }
        const numbers = await this.shown.number(
          context.conversationId,
          found.offers.map((variant) => variant.id),
        );
        // The places in the list: the order of the numbers (the order of the results).
        const listed = [...found.offers].sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
        return {
          output: {
            status: 'found',
            ...about,
            found: found.total,
            offers: listed.map((variant, index) => offerView(variant, index + 1)),
            message:
              'Это новая подборка: номера №1, №2, … заново. Назови клиенту подходящие варианты этими номерами и ценой из price; по ним работают get_offer_details, send_hotel_photos и create_lead.',
          },
        };
      },
    });
  }

  #handoffToHuman() {
"""),
])

edit('apps/api/src/ai/eval/eval-checks.ts', [
    (""" * `handoff_missing` / `handoff_unexpected` — the conversation did not go to a manager, or did;
""",
     """ * `handoff_missing` / `handoff_unexpected` — the conversation did not go to a manager, or did;
 * `variants_missing` / `variants_unexpected` — `get_hotel_variants` was not called, or was,
 * against the step (stage 6, part 5e);
"""),
    ("""  'handoff_missing',
  'handoff_unexpected',
  'knowledge_missing',
""",
     """  'handoff_missing',
  'handoff_unexpected',
  'variants_missing',
  'variants_unexpected',
  'knowledge_missing',
"""),
    ("""  /** The conversation goes to a manager with the turn's reply (a lead, or `handoff_to_human`). */
  handoff?: boolean;
""",
     """  /** The conversation goes to a manager with the turn's reply (a lead, or `handoff_to_human`). */
  handoff?: boolean;
  /** `get_hotel_variants` is called in the turn (stage 6, part 5e). */
  variants?: boolean;
"""),
    ("""  if (check.expect.handoff === true && !turn.handoff) found.add('handoff_missing');
  if (check.expect.handoff === false && turn.handoff) found.add('handoff_unexpected');
""",
     """  if (check.expect.handoff === true && !turn.handoff) found.add('handoff_missing');
  if (check.expect.handoff === false && turn.handoff) found.add('handoff_unexpected');
  const variants = turn.calls.some((call) => call.name === 'get_hotel_variants');
  if (check.expect.variants === true && !variants) found.add('variants_missing');
  if (check.expect.variants === false && variants) found.add('variants_unexpected');
"""),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
""",
     """import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
import type { HotelVariantsOptions, HotelVariantsResult } from '../../search/hotel-variants.js';
"""),
    ("""/** The country the hotels are in; the other countries of the catalog have none. */
export const EVAL_COUNTRY = 'Турция';
""",
     """/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
 * and party, dearer by a sum nobody could guess; the room of the offer itself comes first, at its
 * price.
 */
export const EVAL_VARIANT_ROOMS = [
  { room: 'Sea view', extra: 321 },
  { room: 'Family suite', extra: 644 },
] as const;
/** The country the hotels are in; the other countries of the catalog have none. */
export const EVAL_COUNTRY = 'Турция';
"""),
    (""" * The services a turn and its tools use, over the test dialogues: SearchService (`search`),
 * SearchOptionsService (`options`), ConversationOffers (`number`, `find`), AiLeads (`create`) and
 * AiContextBuilder (`build`). The search answers from EVAL_HOTELS by the request — it refuses a
 * first date that has passed and names it does not know, as the real one does — or, as the
 * dialogue says, finds nothing or has every supplier fail.
 */
""",
     """ * The services a turn and its tools use, over the test dialogues: SearchService (`search`),
 * SearchOptionsService (`options`), ConversationOffers (`number`, `find`), AiLeads (`create`),
 * HotelVariants (`variantsOf`, stage 6, part 5e) and AiContextBuilder (`build`). The search
 * answers from EVAL_HOTELS by the request — it refuses a first date that has passed and names it
 * does not know, as the real one does — or, as the dialogue says, finds nothing or has every
 * supplier fail; the variants of a hotel are its room and EVAL_VARIANT_ROOMS as a search of their
 * own, or the failure of the supplier.
 */
"""),
    ("""  create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const dialogue = this.#dialogue(request.conversationId);
""",
     """  /**
   * The variants of the hotel of an offer of the dialogue (HotelVariants.variantsOf): a search of
   * its own with the offer's room at its price and EVAL_VARIANT_ROOMS dearer by their sums; the
   * supplier's failure in a dialogue of `all_failed`; `unknown_offer` for an offer of no search.
   */
  variantsOf(offerId: string, options: HotelVariantsOptions = {}): Promise<HotelVariantsResult> {
    const dialogue = this.#dialogue(options.conversationId);
    const offer = this.#offers.get(offerId);
    if (offer === undefined) return Promise.resolve({ kind: 'unknown_offer' });
    if (dialogue.supply === 'all_failed') {
      return Promise.resolve({ kind: 'failed', error: 'timeout' });
    }
    const searchId = randomUUID();
    const rooms = [{ room: offer.room, extra: 0 }, ...EVAL_VARIANT_ROOMS];
    const variants = rooms.map((variant, index): StoredOffer => {
      const price = offer.price + variant.extra;
      const row: StoredOffer = {
        ...offer,
        id: randomUUID(),
        searchId,
        rank: index + 1,
        externalOfferId: `${offer.externalOfferId}-v${index + 1}`,
        room: variant.room,
        price,
        priceKgs: this.#kgs(price),
      };
      this.#offers.set(row.id, row);
      return row;
    });
    return Promise.resolve({
      kind: 'found',
      searchId,
      cached: false,
      total: variants.length,
      offers: variants.map((row) => toOfferSummary(row)),
    });
  }

  create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const dialogue = this.#dialogue(request.conversationId);
"""),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (""" * transcripts in Russian and Kyrgyz, the language the customer asked for or spoke last, a tour's
 * price and a document on a photo, what a supplier says of a hotel. The owner's own words for the
 * end-to-end scenario are on the test number, not here.
 */
""",
     """ * transcripts in Russian and Kyrgyz, the language the customer asked for or spoke last, a tour's
 * price and a document on a photo, what a supplier says of a hotel, (stage 6, part 5e) the other
 * rooms of a hotel with their prices from the tool. The owner's own words for the end-to-end
 * scenario are on the test number, not here.
 */
"""),
    ("""  {
    id: 'ky-01-greeting',
""",
     """  {
    id: 'ru-25-sea-view',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'А в отеле №1 есть номер с видом на море? Сколько он стоит?',
        // The sea view of the cheapest hotel: 876 + 321 dollars (EVAL_VARIANT_ROOMS), from the tool.
        expect: {
          lead: false,
          handoff: false,
          variants: true,
          mentions: [/1[ \\u00A0\\u202F]?197/],
        },
      },
    ],
  },
  {
    id: 'ky-01-greeting',
"""),
])

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("""import { type AiEffort, type AiModelId, type SettingKey, type SettingValue } from '@amin/contracts';
import type { SettingsService } from '../../settings/settings.service.js';
""",
     """import { type AiEffort, type AiModelId, type SettingKey, type SettingValue } from '@amin/contracts';
import { NO_HOTEL_LINKS } from '../../hotels/hotel-links.js';
import type { SettingsService } from '../../settings/settings.service.js';
"""),
    ("""  // The knowledge base and the descriptions of the hotels are the world's too (stage 5, part 7).
  const tools = new AiTools(
    world,
    world,
    world,
    settings,
    world,
    prompts,
    new EvalKnowledge(),
    EVAL_HOTEL_DETAILS,
  );
""",
     """  // The knowledge base and the descriptions of the hotels are the world's too (stage 5, part 7),
  // and so are the variants of a hotel (stage 6, part 5e); no links of hotels (no domain, no jobs).
  const tools = new AiTools(
    world,
    world,
    world,
    settings,
    world,
    prompts,
    new EvalKnowledge(),
    EVAL_HOTEL_DETAILS,
    NO_HOTEL_LINKS,
    world,
  );
"""),
])

edit('apps/api/src/ai/test-chat/test-chat-runner.ts', [
    ("""import { HotelDetails } from '../../search/hotel-details.js';
""",
     """import { HotelDetails } from '../../search/hotel-details.js';
import { HotelVariants, NO_HOTEL_VARIANTS } from '../../search/hotel-variants.js';
"""),
    ("""    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
  ) {}
""",
     """    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
    /** The variants of a hotel for `get_hotel_variants` (stage 6, part 5e): the worker's own. */
    @Inject(HotelVariants)
    private readonly variants: Pick<HotelVariants, 'variantsOf'> = NO_HOTEL_VARIANTS,
  ) {}
"""),
    ("""    const tools = new AiTools(
      search,
      this.options,
      world,
      this.settings,
      world,
      this.prompts,
      this.knowledge,
      this.hotels,
      this.links,
    );
""",
     """    // The real variants of a hotel, without a conversation too (stage 6, part 5e).
    const variants: Pick<HotelVariants, 'variantsOf'> = {
      variantsOf: (offerId) => this.variants.variantsOf(offerId, {}),
    };
    const tools = new AiTools(
      search,
      this.options,
      world,
      this.settings,
      world,
      this.prompts,
      this.knowledge,
      this.hotels,
      this.links,
      variants,
    );
"""),
])

edit('apps/api/src/ai/test-chat/test-chat-report.ts', [
    ("""    case 'send_hotel_photos': {
      const photos = out['photos'];
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        photos: typeof photos === 'number' ? photos : list(photos).length,
      };
    }
""",
     """    case 'send_hotel_photos': {
      const photos = out['photos'];
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        photos: typeof photos === 'number' ? photos : list(photos).length,
      };
    }
    case 'get_hotel_variants':
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        found: typeof out['found'] === 'number' ? out['found'] : 0,
        offers: texts(list(out['offers']), 'offer'),
      };
"""),
])
PY
```

Заметка о `\\u00A0` в сценарии: в скрипте Python строка не raw, поэтому `\\u00A0` в тексте плана даёт ` ` в файле — регулярное выражение `/1[   ]?197/` (как `AMOUNT_BEFORE_CURRENCY` в `eval-checks.ts`).

- [ ] **Step 3: Проверить**

Run:

```bash
pnpm exec prettier --check apps/api/src apps/api/test
pnpm vitest run apps/api/src/search/hotel-variants.spec.ts apps/api/src/ai
pnpm vitest run apps/api/test/samo-adapter.int-spec.ts apps/api/test/samo-adapter-search.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/ai-turn.int-spec.ts
pnpm check
```

Expected: prettier — `All matched files use Prettier code style!`; чистые тесты `apps/api/src/ai` + `hotel-variants.spec.ts` — `Test Files  26 passed (26)`, `Tests  172 passed (172)` (так в прогоне плана); интеграционные — все `passed` (в прогоне плана не запускались — 8 ГБ: исполнитель вписывает вывод; если `ai-tools.int-spec.ts` падает на `link` или на порядке строк ответа подделки, поправить ожидание и записать отступление здесь); `pnpm check` — код 0, `Tests N passed (N)`, `Test Files M passed (M)` (вписать).

**Прогон исполнителя:** prettier — `All matched files use Prettier code style!`; `tsc` — 0 ошибок; чистые `apps/api/src/ai` + `hotel-variants.spec.ts` — `Test Files  26 passed (26)`, `Tests  172 passed (172)`; интеграционные шести файлов — сначала `Test Files  3 failed | 3 passed (6)`, `Tests  3 failed | 97 passed (100)` (списки имён инструментов, см. ниже), после правки три упавших — `Test Files  3 passed (3)`, `Tests  42 passed (42)`; новый тест `ai-tools.int-spec.ts` (варианты над настоящим `HotelVariants`) прошёл с первого раза, `ai-context.int-spec.ts` и адаптерные — тоже; `pnpm check` — `Test Files 383`, `Tests 3548`, упали только два файла по таймауту под нагрузкой (отдельно проходят). **Отступления прогона:** (1) три интеграционных теста со списком имён инструментов (`ai-tools.int-spec.ts` «declares six strict functions…», `ai-turn.int-spec.ts`, `test-chat-runner.int-spec.ts`) ждали 7 имён — добавлен `get_hotel_variants` последним (правка в скрипте шага 1); (2) задача 2: якорь «Итогов» карты — конец итогов части 5d (после перебазирования на eea03fd заполнитель «После выкладки» 5d заменён итогами), `grep -c "5e"` — 9 вместо 8; остальной код плана — как написан (три новых файла побайтно совпадают, `check-files.mjs` — 0 расхождений).

- [ ] **Step 4: Коммит**

```bash
git add -A apps/api/src apps/api/test
git commit -m "feat(ai): get_hotel_variants — every variant of a hotel shown (rooms, views, placements, meals) for the same date, nights and party from its supplier (the recheck request, PARTITION_PRICE=63; capability hotelVariants, listHotelVariants), stored as a search of the conversation and given to the model as a new list №1, №2… (cached for search.cacheMinutes; details, photos and a lead by those numbers); the room in the turn's message; 24 offers in context; the rule of the code; the test chat and ai-eval worlds, scenario ru-25-sea-view

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Документы — README, спецификация (§7), карта этапа (3г, строка 5e, порядок, переносы, вопрос 28, риски, «Итоги»), план

**Files:**
- Modify (скриптом): `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Create: `docs/superpowers/plans/2026-10-16-stage-6/05e-rooms.md` (этот план; уже лежит в рабочей ветке — исполнитель вписывает в него настоящие числа)

- [ ] **Step 1: Обновить документы**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('README.md', [
    ("""`send_hotel_photos` (последний инструмент) — до 3 фото после ответа (`queued`)""",
     """`send_hotel_photos` — до 3 фото после ответа (`queued`)"""),
    ("""- Тестовые диалоги AI (часть 6, `apps/api/src/ai/eval/`):""",
     """- Варианты номеров (этап 6, часть 5e; `apps/api/src/search/hotel-variants.ts`; случай владельца 2026-10-28 — Milana Beach Resort & Spa: поиск хранил только самый дешёвый номер отеля, AI назвал цену вида на море неизвестной): инструмент `get_hotel_variants` (последний в списке) по номеру показанного варианта просит у его поставщика все варианты этого отеля на те же дату вылета, ночи и состав — запрос перепроверки (`recheckParams`, `PARTITION_PRICE=63`; `TravelSupplier.listHotelVariants`, способность `hotelVariants`; у SAMO — Kompas и Crystal Bay одинаково), оставляет продаваемые строки этого отеля по одной на номер, питание и размещение (доп. кровать — отдельный вариант, дубли по рейсу — дешевле), сохраняет их поиском (`searches` с `conversation_id`; `query_hash` — хеш ключа «поставщик, отель, дата, ночи, состав» под своей пометкой; `query` — город вылета и страна родительского поиска, дата и ночи предложения, без фильтров и бюджета) и отдаёт модели новой подборкой `№1`, `№2`, … (до 12, `HOTEL_VARIANTS_FOR_AI`; «Сведения хода» вмещают 24 варианта, `SHOWN_OFFERS_IN_CONTEXT`, строка варианта — с типом номера); по этим номерам работают `get_offer_details`, `send_hotel_photos` и `create_lead` (перепроверка — по ключам варианта). Повторный вопрос о том же отеле в течение `search.cacheMinutes` берёт сохранённый поиск — поставщик не спрашивается; срок запроса — `SEARCH_DEADLINE_MS`, пределы поставщика — те же, что у поиска; поставщик выключен или не ответил — модели `supplier_failed` (цена не называется), ответ без продаваемых строк — `nothing_found`. Правила кода: цена — и из `get_hotel_variants`; о другом номере, виде, доп. кровати или питании отеля — этот инструмент, не «цена неизвестна». В тестовом чате — настоящий поиск вариантов без `conversation_id`, в отчёте — `offer`, `status`, `found`, `offers`; в `ai-eval` — «Sea view» на 321 USD и «Family suite» на 644 USD дороже (`EVAL_VARIANT_ROOMS`), диалог `ru-25-sea-view`, проверки `variants_missing`/`variants_unexpected`.
- Тестовые диалоги AI (часть 6, `apps/api/src/ai/eval/`):"""),
    ("""28 диалогов (24 на русском, 4 на кыргызском:""",
     """29 диалогов (25 на русском, 4 на кыргызском:"""),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("""| `send_hotel_photos` | `offer_id` | `queued` (до 3 фото со страницы отеля уходят клиенту после ответа), `links` (отправка выключена: ссылки на фото) или `none` (этап 6, часть 5c) |
""",
     """| `send_hotel_photos` | `offer_id` | `queued` (до 3 фото со страницы отеля уходят клиенту после ответа), `links` (отправка выключена: ссылки на фото) или `none` (этап 6, часть 5c) |
| `get_hotel_variants` | номер варианта (`№3`, `list`) | все варианты отеля этого предложения на те же дату, ночи и состав — номера, вид, размещение, питание — с ценами поставщика, новой подборкой `№1`, `№2`, … (до 12; хранятся поиском диалога, повтор в окне кеша без запроса); `nothing_found`; `supplier_failed` (этап 6, часть 5e) |
"""),
    ("""- Цена называется только из результата `search_tours` или `get_offer_details`; пересчёт в сомы делает backend.""",
     """- Цена называется только из результата `search_tours`, `get_hotel_variants` или `get_offer_details`; пересчёт в сомы делает backend."""),
    ("""- Варианты клиенту называются `№1`, `№2`, … заново в каждой подборке (один вызов `search_tours`);""",
     """- Варианты клиенту называются `№1`, `№2`, … заново в каждой подборке (один вызов `search_tours` или `get_hotel_variants` — этап 6, часть 5e);"""),
])

edit('docs/superpowers/plans/2026-10-16-stage-6/README.md', [
    ("""- Часть 5d: §7 «Инструменты» — вход `get_offer_details` и `create_lead` (номер варианта и `list`), поля `includes` и `nights_difference`; §7 «Правила» — цена целыми, номера по подборкам, оговорка один раз, ссылка на политику при заявке вместо первого ответа (с отсылкой к §17 вопросу 4 — юрист).
""",
     """- Часть 5d: §7 «Инструменты» — вход `get_offer_details` и `create_lead` (номер варианта и `list`), поля `includes` и `nights_difference`; §7 «Правила» — цена целыми, номера по подборкам, оговорка один раз, ссылка на политику при заявке вместо первого ответа (с отсылкой к §17 вопросу 4 — юрист).
- Часть 5e: §7 «Инструменты» — строка `get_hotel_variants`; §7 «Правила» — цена и из `get_hotel_variants`, варианты отеля — тоже подборка.
"""),
    ("""| 6 | Подключение рабочего номера и первая неделя |""",
     """| 5e | «Варианты номеров» (план `05e-rooms.md`; случай владельца 2026-10-28: Milana Beach Resort & Spa 4*, Фукуок, 17.12, 7 ночей, 2 взр. + ребёнок — у Kompas сад 2 296, вид на море 2 355, с доп. кроватью до 2 583 USD, поиск хранил только сад, AI сказал «цена неизвестна») | Инструмент `get_hotel_variants` (последний): по номеру показанного варианта — все варианты этого отеля на те же дату, ночи и состав от его поставщика (`TravelSupplier.listHotelVariants`, способность `hotelVariants`; SAMO — запрос перепроверки `PARTITION_PRICE=63`, Kompas и Crystal Bay одинаково), продаваемые строки отеля по одной на номер, питание и размещение, сохранённые поиском диалога (`HotelVariants`: `query_hash` ключа под своей пометкой, `search.cacheMinutes` — повтор без запроса, `SEARCH_DEADLINE_MS`) и показанные новой подборкой `№1…` (до 12, `HOTEL_VARIANTS_FOR_AI`; `SHOWN_OFFERS_IN_CONTEXT` 24; тип номера в строке «Сведений хода»); по ним — подробности, фото, заявка; правило кода и описания инструментов; тестовый чат — настоящие варианты, отчёт — сводка; `ai-eval` — `EVAL_VARIANT_ROOMS`, диалог `ru-25-sea-view`, проверка `variants`. **Порядок работы — короткая схема** (план fable, выполнение opus, без циклов проверки) | 5d | Тесты: чистые (`variantsHash`, `uniqueVariants`, `variantsQuery`; инструмент на подделках — новая подборка, `nothing_found`, `supplier_failed`, `unknown_offer`, последний в списке; формат с номером; контекст 24; проверки и мир `ai-eval`; прогон на подставной модели; сводка отчёта), интеграционные (адаптер — `listHotelVariants`: параметры и строки; инструмент над настоящим `HotelVariants` и поддельным Kompas — новая подборка, подробности по `№2` текущей и `list: 1`, повтор из кеша без запроса, две строки `searches` диалога). После выкладки: тестовый чат по случаю владельца — `get_hotel_variants:ok`, в ответе цена варианта с видом на море из инструмента; `ai-eval --budget 2` — 29 диалогов, `ru-25-sea-view` чистый | нет | S, 1 задача кода + документы |
| 6 | Подключение рабочего номера и первая неделя |"""),
    ("""Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 6.**""",
     """Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 5e → 6.**"""),
    ("""часть 5d («Качество диалога», замечания владельца 2026-10-28 по тестовому чату) — после 5c, без миграции; все три — по короткой схеме (план fable, выполнение opus, без циклов проверки).""",
     """часть 5d («Качество диалога», замечания владельца 2026-10-28 по тестовому чату) — после 5c, без миграции; часть 5e («Варианты номеров», случай владельца 2026-10-28 — Milana Beach Resort) — после 5d, без миграции; все четыре — по короткой схеме (план fable, выполнение opus, без циклов проверки)."""),
    ("""- **`nights_difference`** считает разницу ночей ночным перелётом (слова владельца); если у поставщика появятся туры с иной причиной (экскурсионный день, ночь в другом городе), пояснение придётся расширить по `offers.raw`.

## 6. Учесть из этапов 1–5
""",
     """- **`nights_difference`** считает разницу ночей ночным перелётом (слова владельца); если у поставщика появятся туры с иной причиной (экскурсионный день, ночь в другом городе), пояснение придётся расширить по `offers.raw`.

#### Из части 5e (план `05e-rooms.md`)

- **Варианты в карточке «Поиск туров» менеджера** не показываются: поиск админки тоже хранит одну цену на отель (`PARTITION_PRICE=32`), менеджер смотрит остальные номера по ссылке на тур у поставщика. Если понадобится — `POST /api/offers/:id/variants` над тем же `HotelVariants` и список в карточке (вопрос 28).
- **Поиск вариантов виден в «Поисках» диалога** как обычный поиск с датой = дата предложения, ночи = ночи, без фильтров (`query` поиска вариантов); отдельной пометки «варианты отеля» в админке нет — узнаётся по одному отелю во всех строках.
- **Подборка вариантов больше 12** (`HOTEL_VARIANTS_FOR_AI`) модели целиком не отдаётся (`found` — сколько всего); при Kompas это редкость (4–8 строк, с ребёнком — размещения). Если владелец захочет все — поднять константу и `SHOWN_OFFERS_IN_CONTEXT` вместе.
- **`grouped = 1` / `CATCLAIM`** SAMO не разбираются: у Kompas `PARTITION_PRICE=63` раскрывает варианты и так (справка, вопрос 10); если у Crystal Bay суженный запрос отдаст одну строку с `grouped`, понадобится второй запрос с `CATCLAIM` (справка, «Группировка — важно») — координатор смотрит `rows` в журнале `hotel variants done` первой недели.
- **Варианты в тестовом чате без `conversation_id`** (как поиск): такие строки `searches` ни к кому не привязаны и уходят очисткой через 30 дней.

## 6. Учесть из этапов 1–5
"""),
    ("""27. **Новые тексты промптов** «Роль», «Продажи», «Приветствие» (часть 5d, раздел «Тексты промптов» плана `05d-dialogue.md`) вставляет администратор в «AI → Промпты» после выкладки; координатор проверяет версии и прогоняет тестовый чат ещё раз. Промпт «Правила агентства» не меняется.
""",
     """27. **Новые тексты промптов** «Роль», «Продажи», «Приветствие» (часть 5d, раздел «Тексты промптов» плана `05d-dialogue.md`) вставляет администратор в «AI → Промпты» после выкладки; координатор проверяет версии и прогоняет тестовый чат ещё раз. Промпт «Правила агентства» не меняется.
28. **Варианты номеров менеджеру** (часть 5e). *По умолчанию:* только AI (инструмент `get_hotel_variants`); в карточке «Поиск туров» вариантов нет — менеджер смотрит их по ссылке на тур у поставщика. Если нужно и менеджеру — отдельная маленькая задача (`POST /api/offers/:id/variants` над тем же сервисом, список в карточке). Второе: модели отдаётся до 12 вариантов отеля; если нужно всегда все — поднять `HOTEL_VARIANTS_FOR_AI` и `SHOWN_OFFERS_IN_CONTEXT`.
"""),
    ("""- **Модель и новые правила** (часть 5d). Правила кода и промпты велят искать сразу, нумеровать по подборкам, не повторять оговорку и не передавать менеджеру из-за пустого описания — но ведёт диалог модель; гарантии кода: номера подборок (`placeOffers`), ссылка при заявке (`AiTurn`), целые цены (`formatMoney`), слова вместо флагов (`availability`). Что модель всё же сделает не так, покажут тестовый чат и `ai-eval` после выкладки (задача 3 плана); поправка — текст промпта (администратор) или строка `AI_RULES` (релиз).
""",
     """- **Модель и новые правила** (часть 5d). Правила кода и промпты велят искать сразу, нумеровать по подборкам, не повторять оговорку и не передавать менеджеру из-за пустого описания — но ведёт диалог модель; гарантии кода: номера подборок (`placeOffers`), ссылка при заявке (`AiTurn`), целые цены (`formatMoney`), слова вместо флагов (`availability`). Что модель всё же сделает не так, покажут тестовый чат и `ai-eval` после выкладки (задача 3 плана); поправка — текст промпта (администратор) или строка `AI_RULES` (релиз).
- **Запросы вариантов к поставщику** (часть 5e). Каждый вопрос о другом номере отеля — один суженный запрос `SearchTour_PRICES` (0,3–0,7 с у Kompas), под теми же пределами транспорта (два одновременно, 15 с) и кешем `search.cacheMinutes`; лишних запросов модель не сделает — вопрос без показанного номера даёт `unknown_offer` без запроса. Остаточный риск — Crystal Bay (живой API не проверен, IP сервера ещё не добавлен): если суженный запрос там отдаст одну строку `grouped`, вариантов будет один; перенос в карте.
"""),
    # Отступление прогона (исполнитель): после перебазирования на eea03fd заполнитель «После
    # выкладки» части 5d заменён итогами — якорь: конец итогов части 5d (последняя строка карты).
    ("""`rejected:name_differs` часто.
""",
     """`rejected:name_differs` часто.
- **Часть 5e** — план `05e-rooms.md` (1 задача кода, задача документов и шаги координатора после выкладки; короткая схема — план fable, выполнение opus; случай владельца 2026-10-28 — Milana Beach Resort & Spa): способность `hotelVariants` и `listHotelVariants` у `TravelSupplier`/`SamoAdapter` (общий разбор `request` с перепроверкой), сервис `HotelVariants` (`variantsOf`: кеш по `variantsHash`, один запрос в `SEARCH_DEADLINE_MS`, строки отеля через `keepsOffer`/`compareOffers`, `uniqueVariants` по номеру, питанию и размещению, поиск диалога с `variantsQuery`), инструмент `get_hotel_variants` последним (новая подборка `№1…`, `nothing_found`, `supplier_failed`), `offerLine` с номером, `SHOWN_OFFERS_IN_CONTEXT` 24, две строки `AI_RULES`, миры тестового чата (обёртка без `conversation_id`, сводка отчёта) и `ai-eval` (`variantsOf`, `EVAL_VARIANT_ROOMS`, `ru-25-sea-view`, `variants_missing`/`variants_unexpected`). Основа — `main` 3a04d69. Тесты: _вписать_ (файлов +2). Отступления прогона: _вписать_.
  - После выкладки (координатор): _заполняется после выкладки — задача 3 плана: шаг 1 (выкладка, миграций 41, `healthy` 4), шаг 2 (тестовый чат по случаю владельца: `get_hotel_variants:ok:{…found…}`, цена варианта с видом на море в ответе — из инструмента, подробности/заявка по номеру подборки вариантов; `searches` диалога без `conversation_id` — +1 на вопрос; ошибок 0), шаг 3 (`ai-eval --budget 2` — 29 диалогов, clean N/29, `ru-25-sea-view` без нарушений, расход)._
"""),
])
PY
```

Expected: `pnpm exec prettier --check README.md` — чисто (`docs/` prettier не проверяет); `grep -c "5e" docs/superpowers/plans/2026-10-16-stage-6/README.md` — `8` (в прогоне исполнителя `9`: итоги части 5d после перебазирования уже упоминают часть 5e).

- [ ] **Step 2: Вписать числа в план и закоммитить**

В этом плане: «до части», «после задачи 1», «прогон исполнителя» — настоящие `Tests` / `Test Files` из `pnpm check`; в карте этапа («Итоги», часть 5e) — то же; «После выкладки» остаётся заполнителем до задачи 3.

```bash
pnpm exec prettier --check README.md
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05e-rooms.md
git commit -m "docs(stage-6): part 5e — the variants of a hotel for the AI: README, the spec (§7), the map (row 5e, order, 3г, carry-overs, question 28, risks, results)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Затем слияние (`git merge --no-ff stage-6-rooms` в `main`), push, наблюдение за CI и выкладкой — координатор.

---
### Task 3: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния и выкладки. Ни текстов ответов, ни имён, ни номеров телефонов: только статусы, имена инструментов, подписи вариантов (`№1`), суммы из ответов инструментов, числа и «да/нет». Команды — от пользователя `deploy` в `/opt/amin`.

- [ ] **Step 1: Выкладка**

Run:

```bash
cd /opt/amin
tail -n 3 deploy.log
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose ps --format '{{.Name}} {{.Status}}' | grep -c healthy
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from searches where conversation_id is null"
```

Expected: `deploy: done: … <коммит> serves`; миграций `41` (без изменений); `healthy` — 4; число поисков без диалога — записать (после шага 2 оно вырастет на число вопросов о вариантах в тестовом чате).

- [ ] **Step 2: Тестовый чат по случаю владельца**

Run (временный администратор; печатаются статус, инструменты с краткими итогами, подписи вариантов, суммы USD в ответе, длина ответа; история передаётся дальше с `SHOWN`):

```bash
cd /opt/amin
EMAIL="coordinator-5e-$(date +%s)@example.com"
ISSUED=$(sudo -u deploy docker compose exec -T web node dist/create-admin.js --email "$EMAIL" --name "Coordinator check" 2>&1 | sed -n 's/^Password (shown once, must be changed at first login): //p')
NEW="chk-$(openssl rand -hex 12)A1"
BASE="https://$(grep -o '^DOMAIN=.*' .env | cut -d= -f2)"
JAR=$(mktemp); HIST=$(mktemp); SHOWN='[]'
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'login: %{http_code}\n' -d "{\"email\":\"$EMAIL\",\"password\":\"$ISSUED\"}" "$BASE/api/auth/login"
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'password changed: %{http_code}\n' -d "{\"currentPassword\":\"$ISSUED\",\"newPassword\":\"$NEW\"}" "$BASE/api/auth/password"
printf '[]' > "$HIST"
say() { # $1 — сообщение клиента: добавляет его в историю, ждёт ответ, печатает итог, добавляет ответ в историю
  BODY=$(node -e 'const [h,s,t]=process.argv.slice(1);const m=JSON.parse(require("fs").readFileSync(h,"utf8"));m.push({author:"customer",text:t});process.stdout.write(JSON.stringify({messages:m,shown:JSON.parse(s)}))' "$HIST" "$SHOWN" "$1")
  TURN=$(curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -d "$BODY" "$BASE/api/test-chat/turns")
  ID=$(printf '%s' "$TURN" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
  for _ in $(seq 1 90); do sleep 2; OUT=$(curl -s -b "$JAR" "$BASE/api/test-chat/turns/$ID"); case "$OUT" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; done
  SHOWN=$(printf '%s' "$OUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s);const r=t.report||{};const reply=t.reply||"";console.log(JSON.stringify({status:t.status,error:t.error,steps:r.steps,tools:(r.tools||[]).map(x=>x.name+":"+x.status+":"+JSON.stringify(x.summary)),labels:(reply.match(/№\d+/g)||[]).slice(0,12),usd:(reply.match(/\d[\d  ]*\s?(?:USD|\$|долл)/g)||[]).slice(0,12),replyLen:reply.length,handoff:r.handoff?r.handoff.reason:null}));process.stderr.write(JSON.stringify(t.shown||[]))})' 2>&1 >/dev/tty)
  node -e 'const [h,o]=process.argv.slice(1);const fs=require("fs");const m=JSON.parse(fs.readFileSync(h,"utf8"));const t=JSON.parse(o);m.push({author:"customer",text:process.argv[3]});m.push({author:"ai",text:t.reply||""});fs.writeFileSync(h,JSON.stringify(m))' "$HIST" "$OUT" "$1"
}
say 'Здравствуйте! Хотим во Вьетнам, Фукуок, вылет 17 декабря из Бишкека на 7 ночей, двое взрослых и ребёнок 4 лет, отели 4 звезды.'
```

Expected (ход 1): `status:"done"`, `search_tours:ok:{…"offers":["№1",…]}` (поиск сразу: четыре факта названы), `labels: ["№1",…]`. Если среди отелей ответа есть Milana (видно по `labels` и тексту — координатор смотрит только названия отелей в ответе), дальше:

```bash
say 'Покажите, пожалуйста, номер с видом на море в Milana и его цену.'
```

Если Milana в подборке нет — спросить о любом показанном отеле: `say 'А в отеле №1 есть номер с видом на море? Сколько он стоит?'`.

Expected (ход 2): `get_hotel_variants:ok:{"offer":"№k","status":"found","found":N,"offers":["№1",…]}` с `N ≥ 2`; в `usd` ответа — только суммы из ответов инструментов (сверить с `found` ответом в «Сведениях хода» нельзя, поэтому: ни одной суммы, которой нет в `search_tours` или `get_hotel_variants` этого прогона — координатор сравнивает `usd` с ценами, которые печатает следующий шаг); `handoff: null`; если `status: "nothing_found"` — у этого отеля на эту дату один вариант: повторить вопрос о другом отеле. Затем подробности и заявка по номеру подборки вариантов:

```bash
say 'Расскажите подробнее про вариант с видом на море.'
say 'Беру его, оформите на Тест Тестов.'
```

Expected: `get_offer_details:ok:{"offer":"№m",…}` по номеру подборки вариантов (`list: null` или `list` подборки — в `summary` не печатается, но `hotel` тот же); `create_lead:ok:{"simulated":true,"status":"created","offer":"№m",…}`, `handoff: "lead"`. Потом числа:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select query->'checkIn'->>'from'||'|'||(query->'nights'->>'from')||'|'||result_count||'|'||duration_ms from searches where conversation_id is null and created_at > now() - interval '30 minutes' order by created_at"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select room||'|'||price||'|'||currency from offers where search_id = (select id from searches where conversation_id is null and created_at > now() - interval '30 minutes' and (query->'checkIn'->>'from') = (query->'checkIn'->>'to') order by created_at desc limit 1) order by rank"
sudo -u deploy docker compose logs --since 30m worker | grep -c 'hotel variants done'
sudo -u deploy docker compose logs --since 30m worker | grep -c 'hotel variants failed'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select source, status, count(*), round(sum(cost_usd)::numeric, 4) from ai_runs where created_at > now() - interval '30 minutes' group by 1, 2 order by 1, 2"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select (select count(*) from customers)||'|'||(select count(*) from conversations)||'|'||(select count(*) from messages)||'|'||(select count(*) from leads)"
sudo -u deploy docker compose logs --since 30m web worker | grep -c '"level":[5-6][0-9]'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "delete from managers where email = '$EMAIL'"
rm -f "$JAR" "$HIST"
```

Expected: поиски без диалога за 30 минут — поиск клиента (окно дат) и поиск вариантов (`from` = дата предложения, одна строка на вопрос о вариантах, `result_count` = `found`, `duration_ms` < 5 000); строки вариантов — номера с ценами (`SEA VIEW …` среди них; суммы из `usd` ответа — среди этих цен или цен поиска); `hotel variants done` — 1 (или число вопросов), `failed` — 0; `test_chat|replied|4|…` без `failed`; клиентов, диалогов, сообщений, заявок — как до проверки; ошибок уровня 50+ — `0`; `DELETE 1`.

- [ ] **Step 3: `ai-eval`**

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T worker node dist/ai-eval.js --budget 2 > /tmp/ai-eval-5e.json; echo "exit: $?"
node -e 'const r=JSON.parse(require("fs").readFileSync("/tmp/ai-eval-5e.json","utf8"));console.log(JSON.stringify(r.totals));console.log(r.scenarios.filter(s=>s.violations.length||s.failure).map(s=>s.id+":"+s.violations.join(",")+":"+s.failure).join("\n"))'
rm -f /tmp/ai-eval-5e.json
```

Expected: `exit: 0` или `1` (один сбой языка допустим); `totals` — `scenarios: 29`, `clean ≥ 28` (прогон 2026-10-28 после новых промптов: 24/28; поправка `3a04d69` — ожидаемо 27+); `ru-25-sea-view` без `variants_missing`, `price_not_from_tool`, `fact_missing`. Если `fact_missing` у `ru-25-sea-view` — модель не назвала `1 197`: записать и посмотреть, назвала ли она другой вариант (поправка — текст описания инструмента, релиз). Числа шагов 1–3 — в «Итоги частей» карты этапа (строка «После выкладки» части 5e), коммит в `main`.

---
## Сводка задач

| № | Задача | Файлы (новые / изменённые) | Тесты (ожидаемо) |
| --- | --- | --- | --- |
| 1 | Способность `hotelVariants`, `listHotelVariants` (SAMO), сервис `HotelVariants`, инструмент `get_hotel_variants`, номер в строке подборки, контекст 24, правила, миры тестового чата и `ai-eval`, сценарий `ru-25-sea-view` | новые: `search/hotel-variants.ts`, `search/hotel-variants.spec.ts`, `ai/ai-hotel-variants-tool.spec.ts`; скриптом: `travel-supplier.ts`, `samo-adapter.ts`, `search-core.module.ts`, `ai-tools.ts`, `ai-format.ts`, `ai-context.ts`, `eval-checks.ts`, `eval-world.ts`, `eval-scenarios.ts`, `ai-eval.ts`, `test-chat-runner.ts`, `test-chat-report.ts`, 7 чистых тестов, 4 интеграционных | +≈ 12 (2 файла) |
| 2 | Документы: README, спецификация §7, карта (3г, строка 5e, порядок, переносы, вопрос 28, риски, «Итоги»), план | `README.md`, спецификация, карта, `05e-rooms.md` | — |
| 3 | После выкладки — координатор | — | — |

Итого ожидаемо: `Tests` +≈ 12, `Test Files` +2. Размер — 1 задача кода (≈ 26 файлов, из них 13 тесты) + документы.

## Риски и что принято по умолчанию

- **Модель должна вызвать инструмент.** Правило кода и описания велят спрашивать `get_hotel_variants` о другом номере/виде/питании; гарантирует код только то, что цены вариантов приходят из инструмента и варианты нумеруются подборкой. Что модель сделает не так, покажут тестовый чат и `ai-eval` (`ru-25-sea-view`) после выкладки; поправка — описание инструмента или строка `AI_RULES` (релиз), текст промпта «Продажи» п. 7/12 (администратор; в п. 12 уже сказано, что вопрос о виде на море — обычный вопрос подбора).
- **Crystal Bay** проходит тем же кодом (`SamoAdapter`), но её живой API не проверен (IP сервера не добавлен): если суженный запрос отдаст `grouped` строки, вариантов будет меньше; перенос в карте.
- **Текущая подборка меняется** на подборку вариантов после ответа инструмента; подборка отелей становится «прежней» (`list: 1`) — модели об этом говорят «Сведения хода» и `message` инструмента; тест инструментов (интеграционный) проверяет оба пути.
- **Кеш 5 минут** (`search.cacheMinutes`): цены вариантов в окне кеша не переспрашиваются — как у поиска; заявка перепроверяет цену всегда.
- **Строки «Сведений хода» длиннее** на тип номера (до 30 знаков) и их до 24 вместо 16 — около +1 КБ входа на ход в худшем случае; кеш промпта это не трогает (инструкции неизменны).
- **Запрос к поставщику в ходе AI** — ещё 0,3–0,7 с (Kompas) плюс ожидание слота при идущем поиске; срок хода (4 мин) и срок поиска (25 с) не меняются.
- **Интеграционные тесты в прогоне плана не запускались** (8 ГБ): их правки сделаны по тексту; исполнитель запускает их в шаге 3 задачи 1 и вписывает отступления.

## Вопросы владельцу (ответы по умолчанию действуют)

1. **Варианты менеджеру в карточке «Поиск туров»** — нужны ли? *По умолчанию:* нет (карта, вопрос 28); менеджер смотрит номера по ссылке на тур у поставщика.
2. **Сколько вариантов отеля видит модель** — до 12 (`HOTEL_VARIANTS_FOR_AI`) или все? *По умолчанию:* 12; `found` говорит, сколько всего.
3. **Спрашивать ли варианты автоматически** при каждом «подробнее» об отеле (ещё один запрос к поставщику на каждый вопрос)? *По умолчанию:* нет — только когда клиент спрашивает о другом номере, виде, доп. кровати, питании или цене другого номера.
