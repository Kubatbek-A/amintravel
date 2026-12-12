# Этап 10, часть 98 — четыре экскурсионных тура партнёра в разделе: миграция с данными

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **миграция с данными** — шаг 1 → короткий шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Раздел «Экскурсионные туры» части 97 выложен пустым. Владелец: «Внеси все туры и их детали из фото и документов и скринов». Владелец знает, что репозиторий публичный и тексты программ партнёра окажутся в нём, — решение принято. Источники: четыре PDF-программы партнёра (сезон 2026–2027, «7N-8D Flight Included, 10th Season») — «Стамбул - Анталья» (тур «Бест-комби»), «Великолепный век», «Стамбул - Каппадокия», «Османская империя»; картинки расписаний трёх туров (даты и цены, «В стоимость включено», вылет из Бишкека, 7 ночей - 8 дней, «Цена указана на человека при двухместном размещении», логотипы «Наследие Турции» и «Best Service Travel Agency»); слова менеджера: «Сумма обязательной доплаты 300$ в туре (за ужины и входные билеты …)», «Цена указана на человека при DBL размещении», «Между городами трансфер на комфортабельном автобусе», «если в турах несколько городов, то там обязательно есть доплата 250-300 долл на 1 взр по прилету. Это за входные билеты и ужины. Только у Бест-комби то есть в турах где 2 дня Стамбула и 5 дней Анталии нет доплат».

**Откуда код.** Текст написан сразу с кодом по `main` `c489a7e5` (последняя часть в `main` — 97); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `c489a7e5`), задача за задачей, коммит на задачу. **Исключение для длинных текстов (решение координатора):** тексты программ туров (≈ 9–15 тысяч знаков каждый) в плане не повторяются целиком — они только в файле миграции `apps/api/drizzle/0128_excursion_tours_partner.sql`; план даёт весь остальной текст миграции и первые и последние строки каждой программы (раздел «Тексты программ» задачи 1). Блок «Файл» миграции в плане поэтому не применяется инструментом: файл написан вручную по этому плану, остальные файлы — `apply-plan.mjs`.

## Что выяснено (код `main` `c489a7e5`)

- **Таблицы части 97** (`0127_excursion_tours.sql`): `excursion_tours` — `name` 1–200, `country` 1–60, `route` 1–100, `departure_city` 1–60, `nights` 1–60, `includes` ≤ 4 000, `arrival_fee` ≤ 500, `single_fee` ≤ 500, `program` ≤ 60 000, `partner` ≤ 200, `note` ≤ 2 000 знаков, `active` (по умолчанию `true`); уникальный индекс `excursion_tours_country_name_key` — `(lower(country), lower(name))`. `excursion_tour_dates` — ключ `(tour_id, departs_on)`, `price numeric(12,2) > 0`, `currency in ('KGS','USD','EUR')`, удаляются с туром.
- **Как бот читает туры** (`ExcursionTours.active(after)`): внутреннее соединение туров с их датами **после** `after`, только `active` — тур без дат в ответ не попадает вовсе. Значит, у тура без дат нет ни строки «Сведений хода» (`excursionCountries` — из того же ответа), ни вопроса о виде отдыха (`excursionsAsk`/`rest_kind_unknown` — по странам этого ответа), ни места в `search_excursion_tours`/`get_excursion_tour`/`create_excursion_lead` (`#excursionsNow()` — тот же `active`).
- **Страна.** Бот сравнивает страну без регистра, пробелов и «ё» (`sameCountry` → `normalizeName`); поиск и каталоги называют её «Турция» (так же записаны примеры части 97 — `excursion-samples.ts`). Город вылета — «Бишкек» (список пишет «Вылет из Бишкека», `fromCity`).
- **Что видит модель:** название тура и тексты (маршрут, «что включено», доплаты, программа) — через `withoutPartner(text, partner)` (вырезается название принимающей компании в любом регистре и склонении) и `shortDashes`; программа — до `EXCURSION_PROGRAM_FOR_AI` = 24 000 знаков (дальше обрезается); примечание (`note`) и `partner` — никогда. В списке: «что включено» одной строкой (строки через «; »), до 300 знаков; доплата по прилёте — строкой «❗ Обязательная доплата по прилёте: …», если поле задано; одноместное — «🛏️ Доплата за одноместное размещение: …».
- **Миграции с данными без изменения схемы** (0125, 0126): снимок `meta/NNNN_snapshot.json` — снимок предыдущей миграции с новым `id` и `prevId` = `id` предыдущего (копия `sed`, а не `drizzle-kit generate`: тот называет файл по `idx` — у части 97 он назвал файл `0117_…` и записал снимок поверх `0117_snapshot.json`). Последняя миграция — 0127 (`idx 117`, `when` `1797015600000`, снимок `da180c7f-b2be-4953-b2de-e186e1036cbd`).
- **Счётчики числа миграций** в интеграционных тестах (как в коммите части 97 `b69b6ea0`): `migrate.int-spec.ts` (шесть прогонов и четыре `count`), `deals-transfer.int-spec.ts`, `hotel-tables.int-spec.ts`, `booking-photos-migration.int-spec.ts` (два), `two-whatsapp-numbers.int-spec.ts`; `kgs-rates-migration.int-spec.ts` и прочие считают по журналу.
- **Общая база интеграционных тестов** (`test/support/global-setup.ts`): одна на прогон, со всеми миграциями. После 0128 в ней были бы четыре тура Турции с датами — и каждый ход AI тестов, собранных через `createTestApp`, получал бы строку экскурсионных туров, а `search_tours` по Турции — `rest_kind_unknown`. Тесты пишут свои данные сами (тест части 97 `excursion-tours-api.int-spec.ts` — со своей страной).
- **Локальный `dev-seed`** (часть 97) вставляет в мигрированную базу три тура-примера с теми же названиями в «Турции» без `onConflictDoNothing` — после 0128 он упадёт на уникальном индексе. По заданию `dev-seed` не трогается — в «Переносы».

## Решения автора (владелец их прочитает)

1. **Миграция `0128_excursion_tours_partner`** — только данные, схема не меняется. Четыре тура: страна «Турция», город вылета «Бишкек», 7 ночей, все включены (`active`), принимающая компания — «Наследие Турции» (клиенту и модели не называется). Даты — USD, цена на человека при двухместном размещении: «Великолепный век» — 7, «Стамбул - Каппадокия» — 13, «Бест-комби» — 10, «Османская империя» — 0 (партнёр не прислал расписание; менеджер добавит даты в разделе — до этого бот тур не предлагает и о виде отдыха из-за него не спрашивает).
2. **Не трогать заведённое менеджером.** Тур вставляется, только если в Турции (страна без регистра, «ё» и знаков) нет тура с тем же названием (без регистра, «ё», пробелов, кавычек и дефисов: «великолепный век», «Бест комби», ««Бест-комби»» — тот же тур); плюс `ON CONFLICT DO NOTHING` на уникальный индекс части 97. Даты вставляются только турам, вставленным этим же оператором (`RETURNING` → соединение с датами): тур менеджера и его даты не трогаются. Повторный прогон ничего не меняет.
3. **Тексты — в долларовых кавычках с уникальными тегами** по полю: `$includes0128$`, `$arrival0128$`, `$single0128$`, `$program0128$`, `$note0128$` (тест читает поля по тегам и проверяет, что тега внутри текста нет).
4. **Маршруты.** «Великолепный век» — «Стамбул - Троя - Айдын - Памуккале - Анталия», «Стамбул - Каппадокия» — «Стамбул - Анкара - Каппадокия - Памуккале - Анталия», «Бест-комби» — «Стамбул - Анталия» (с картинок); «Османская империя» — «Стамбул - Бурса - Памуккале - Анталия» (из PDF «Стамбул Бурса Памуккале Анталья», «Анталия» — как у трёх других). Полный маршрут PDF (у «Великолепного века» — с Чанаккале) — в первой строке программы.
5. **«Что включено»** — у трёх туров с картинок дословно (у «Османской империи» картинки нет — из PDF), строка на пункт.
6. **Обязательная доплата по прилёте.** Во всех трёх PDF многодневных туров — «ОБЯЗАТЕЛЬНАЯ ДОПЛАТА: 300 USD / чел», «оплачивается гиду по прилёту», «в первый день по приезду»; входят ежедневные ужины и входные билеты (у каждого тура свои объекты); менеджер про «Великолепный век» — «300$», про туры вообще — «250-300 долл на 1 взр». Записано **300 USD с человека** — сумма документа (не меньше слов менеджера). У «Бест-комби» поле пустое: в PDF обязательной доплаты нет, менеджер — «нет доплат».
7. **Доплата за одноместное.** «Великолепный век», «Стамбул - Каппадокия», «Османская империя» — 200 USD (в PDF дважды: «200$» и «200 долл.»). «Бест-комби» — **250 USD**: в PDF на странице доплат «Доплата за одноместное проживание (сингл) - 250$», а в правилах тура — «с доплатой 200 долл.» (общий текст правил всех туров); записано большее — клиенту не назовут меньше; в программе «Бест-комби» строка правил названа без суммы («с доплатой - см. выше»), чтобы модель не прочла две разные суммы. Расхождение — в примечании для менеджера.
8. **Программа тура** — текст PDF без мусора вёрстки: без колонтитулов «Экскурсионный тур / НАСЛЕДИЕ ТУРЦИИ / SINCE 2016», рекламных счётчиков («100 000+ Туристов», «2 500+ туров», «Миллионы впечатлений», «Незабываемые эмоции»), повторных шапок «ПРОГРАММА ТУРА» на каждой странице, переносов посреди предложений; заглавные заголовки разделов оставлены как в документе. Порядок: первая строка (название, маршрут PDF, 7 ночей - 8 дней) → «Включено в поездку» → «Обязательная доплата» (что входит) → «Дополнительные расходы по туру» (экскурсии по желанию с ценами и условиями) → «Важные моменты и правила тура» (все условия) → «Программа тура» по дням с «Возможными отелями проживания». Исправлены только явные опечатки слов («министрерства», «расчитан», «Отлучатся», «экскурссии», «поедите», «возвращетесь», «Океанариуми», «атракционов», «инфоструктурой», «колона», «столицой», «военов», «панорамных вид», «что бы», «Эртугул»/«Эртурул», «В конце для заселение», «исключения из группы», «участие на прогулке», «Иерополис», «Аквариум» в Анталия»), знак «$» у сумм — «USD», длинные тире — коротким дефисом. Не вошли: врезки «ПРИКОСНИТЕСЬ К ИСТОРИИ …! Знаете ли Вы?» (кошка Гли, олеандр, денизлинский петух, Троянский конь, подземные города, Бурса — занимательные факты, не сведения о туре) и «До новых встреч!». Телефонов, адресов, e-mail и имён людей в PDF нет. Названия принимающей компании в программах нет («Компания», «Наша компания» — как в документе).
9. **«Бест-комби»: отели и авиакомпания новогодних дат** — с картинки: 27.12.2026 — Стамбул: Kaya Istanbul Fair & Convention Hotel; 28.12.2026 — Стамбул: Ramada; на обе — Анталия: Orange County Belek, авиакомпания Turkish Airlines. В программе — последним абзацем «По расписанию тура на новогодние даты …» с оговоркой «На остальные даты на афише в Анталии - Orange County Belek, отель в Стамбуле выбирается из возможных отелей программы, авиакомпания не указана - подтвердит менеджер»; то же — в примечании.
10. **Примечание для менеджера** (модель его не видит): принимающая компания и логотип «Best Service Travel Agency» на афишах, источник данных, расхождения (доплаты, одноместное, маршрут PDF), слова менеджера «Между городами трансфер на комфортабельном автобусе» (не из PDF — в программу не вписано).
11. **Общая база интеграционных тестов — без туров партнёра.** `global-setup.ts` после миграций удаляет строки `excursion_tours` (даты уходят с ними): тесты остаются на своих данных, как до 0128. Миграцию и чтение её туров кодом части 97 проверяет свой тест на своих базах.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`), тесты затронутых файлов. В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`; интеграционные затронутых файлов — на временной базе PostgreSQL 16 со стабом `uuidv7()` (проекту нужен 18; полный прогон — CI).
2. Миграция 0128 — только вставка строк в `excursion_tours` и `excursion_tour_dates`; схема, `dev-seed` и примеры `ai-eval` части 97 не меняются. Живых запросов нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/98-excursion-tours-data.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---
### Task 1: Миграция 0128 — четыре тура партнёра и их даты

**Files:**
- Create: `apps/api/src/excursions/excursion-tours-0128.spec.ts`
- Create: `apps/api/drizzle/0128_excursion_tours_partner.sql` (вручную по шагу 3), `apps/api/drizzle/meta/0128_snapshot.json` (копия `sed`)
- Modify: `apps/api/drizzle/meta/_journal.json` (запись `idx 118`)

- [ ] **Step 1: Тест текстов миграции**

#### Файл `apps/api/src/excursions/excursion-tours-0128.spec.ts`

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXCURSION_PROGRAM_FOR_AI,
  excursionList,
  withoutPartner,
  type ShownExcursion,
} from '../ai/excursion-tours-for-ai.js';
import { INSTAGRAM_LIST_PART_MAX_BYTES } from '../ai/offer-list.js';

/*
 * The texts of migration 0128 (stage 10, part 98 — the owner: «Внеси все туры и их детали из фото
 * и документов и скринов»): the partner's four tours of the season 2026–2027 and their dates. What
 * a customer and the model may read never names the receiving company (the owner: «Партнеров не
 * называть»), nor holds a phone, an address or an e-mail; the limits of the columns of migration
 * 0127; the dates of the schedules. The rows themselves — excursion-tours-migration.int-spec.ts.
 */

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0128_excursion_tours_partner.sql'),
  'utf8',
);
const PARTNER = 'Наследие Турции';

/** The texts of a field in the order of the tours: between `$<field>0128$`. */
const field = (name: string): string[] =>
  [...MIGRATION.matchAll(new RegExp(`\\$${name}0128\\$([\\s\\S]*?)\\$${name}0128\\$`, 'gu'))].map(
    (one) => one[1]!,
  );

/** The dates of the migration: [tour, day, price]. */
const DATES = [...MIGRATION.matchAll(/\('([^']+)', '(\d{4}-\d{2}-\d{2})', (\d+)\)/gu)].map(
  (one) => [one[1]!, one[2]!, Number(one[3])] as const,
);

describe('migration 0128: the partner’s excursion tours (stage 10, part 98)', () => {
  const includes = field('includes');
  const arrival = field('arrival');
  const single = field('single');
  const programs = field('program');
  const notes = field('note');

  it('has four tours: what is included, the single fee, the program and the note of each; the fee on arrival of three', () => {
    expect(includes).toHaveLength(4);
    expect(single).toHaveLength(4);
    expect(programs).toHaveLength(4);
    expect(notes).toHaveLength(4);
    // «Бест-комби» has none (the manager: «Только у Бест-комби … нет доплат»).
    expect(arrival).toHaveLength(3);
    for (const fee of arrival) expect(fee).toContain('300 USD с человека');
    expect(single).toEqual(['200 USD', '200 USD', '250 USD', '200 USD']);
  });

  it('fits the columns of migration 0127, and the model reads each program whole', () => {
    for (const text of includes) expect(text.length).toBeLessThanOrEqual(4000);
    for (const text of [...arrival, ...single]) expect(text.length).toBeLessThanOrEqual(500);
    for (const text of notes) expect(text.length).toBeLessThanOrEqual(2000);
    for (const text of programs) {
      expect(text.length).toBeLessThanOrEqual(60_000);
      expect(text.length).toBeLessThanOrEqual(EXCURSION_PROGRAM_FOR_AI);
    }
  });

  it('never names the receiving company nor the agency of the posters in what the customer reads: the cut changes nothing', () => {
    for (const text of [...includes, ...arrival, ...single, ...programs]) {
      expect(withoutPartner(text, PARTNER)).toBe(text);
      expect(text).not.toMatch(/наследи\p{L}*\s+турци/iu);
      expect(text).not.toMatch(/best\s*service/iu);
    }
    // The managers' note names both; the model never reads it.
    for (const note of notes) expect(note).toContain(PARTNER);
  });

  it('holds no phone, e-mail, link, long dash, counter of the posters or tag inside a text', () => {
    for (const text of [...includes, ...arrival, ...single, ...programs, ...notes]) {
      // A phone: «+996 …», «0555 123 456», nine digits and more in a row.
      expect(text).not.toMatch(/\+\d{3}|\b0\d{3}[\s-]?\d{3}[\s-]?\d{3}\b|\d{9,}/u);
      expect(text).not.toMatch(/@|https?:|www\./iu);
      expect(text).not.toMatch(/[—–]/u);
      expect(text).not.toMatch(/100 000\+|2 500\+|SINCE 2016/iu);
      expect(text).not.toContain('0128$');
    }
  });

  it('writes each program from its first line to the day of the departure, the fees and the rules with it', () => {
    expect(programs.map((text) => text.split('\n')[0])).toEqual([
      'Программа тура «Великолепный век»: Стамбул - Чанаккале - Троя - Айдын - Памуккале - Анталья. 7 ночей - 8 дней.',
      'Программа тура «Стамбул - Каппадокия»: Стамбул - Анкара - Каппадокия - Памуккале - Анталья. 7 ночей - 8 дней.',
      'Программа тура «Бест-комби» («Стамбул - Анталья»): Стамбул 2 ночи, Анталия 5 ночей. 7 ночей - 8 дней.',
      'Программа тура «Османская империя»: Стамбул - Бурса - Памуккале - Анталья. 7 ночей - 8 дней.',
    ]);
    for (const text of programs) {
      for (const part of [
        'ВКЛЮЧЕНО В ПОЕЗДКУ',
        'ДОПОЛНИТЕЛЬНЫЕ РАСХОДЫ ПО ТУРУ',
        'ВАЖНЫЕ МОМЕНТЫ И ПРАВИЛА ТУРА',
        'Данный тур является невозвратным',
        'штраф за отлучение 100 USD',
        'Возможные отели проживания:',
        'День 1. ',
        'День 8. День вылета',
      ]) {
        expect(text).toContain(part);
      }
    }
    // The three tours of the cities: the fee and what it is for.
    for (const at of [0, 1, 3]) {
      expect(programs[at]).toContain('ОБЯЗАТЕЛЬНАЯ ДОПЛАТА: 300 USD / чел');
      expect(programs[at]).toContain('Ежедневные ужины на протяжении тура');
    }
    expect(programs[2]).not.toContain('ОБЯЗАТЕЛЬНАЯ ДОПЛАТА');
    // «Бест-комби»: one single fee, the hotels of the New Year dates without a promise for the rest.
    expect(programs[2]).toContain('Доплата за одноместное проживание (сингл) - 250 USD');
    expect(programs[2]).not.toContain('200 долл');
    expect(programs[2]).toContain('27.12.2026');
    expect(programs[2]).toContain('подтвердит менеджер');
  });

  it('has the dates of the schedules: 7, 13, 10 and none of «Османская империя», each once, in USD of a person', () => {
    const count = (name: string) => DATES.filter(([tour]) => tour === name).length;
    expect(DATES).toHaveLength(30);
    expect(count('Великолепный век')).toBe(7);
    expect(count('Стамбул - Каппадокия')).toBe(13);
    expect(count('Бест-комби')).toBe(10);
    expect(count('Османская империя')).toBe(0);
    expect(new Set(DATES.map(([tour, day]) => `${tour} ${day}`)).size).toBe(30);
    for (const [, day, price] of DATES) {
      expect(day >= '2026-12-25' && day <= '2027-03-30').toBe(true);
      expect([499, 529, 599, 899, 1099]).toContain(price);
    }
  });

  it('writes the block of each tour with dates whole in an Instagram message: the fees kept, nothing cut, at the worst price', () => {
    const names = [...MIGRATION.matchAll(/^ {4}\('([^']+)', '([^']+)',$/gmu)].map(
      (one) => [one[1]!, one[2]!] as const,
    );
    expect(names).toHaveLength(4);
    for (const [at, [name, route]] of names.entries()) {
      const dates = DATES.filter(([tour]) => tour === name).map(([, day]) => ({
        id: `${name} ${day}`,
        departsOn: day,
        price: 1099,
        currency: 'USD',
      }));
      if (dates.length === 0) continue;
      const shown = {
        tour: {
          id: name,
          name,
          country: 'Турция',
          route,
          departureCity: 'Бишкек',
          nights: 7,
          includes: includes[at]!,
          arrivalFee: name === 'Бест-комби' ? null : arrival[at > 2 ? at - 1 : at]!,
          singleFee: single[at]!,
          program: programs[at]!,
          partner: PARTNER,
          note: notes[at]!,
          dates,
        },
        dates: dates.slice(0, 6),
        inWindow: true,
      } as unknown as ShownExcursion;
      const { list } = excursionList('Турция', [shown], 'instagram');
      for (const part of list.parts!) {
        expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
        // A cut ends with «…» (cutBytes); the blocks written shorter do not.
        expect(part, name).not.toMatch(/…$/u);
        expect(part, name).toContain('🛏️ Доплата за одноместное размещение: ');
        if (shown.tour.arrivalFee !== null) {
          expect(part, name).toContain('❗ Обязательная доплата по прилёте: 300 USD с человека');
          expect(part, name).toContain('Иераполис');
        }
      }
    }
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/excursions/excursion-tours-0128.spec.ts`
Expected: FAIL — `ENOENT … 0128_excursion_tours_partner.sql` (файла нет).

- [ ] **Step 3: Миграция, журнал, снимок**

Файл `apps/api/drizzle/0128_excursion_tours_partner.sql` пишется вручную: весь текст ниже, где на месте каждого `<…>` — текст из раздела «Тексты программ и примечаний» (программы там — первыми и последними строками; целиком — только в файле).

```sql
-- By hand (stage 10, part 98 - the owner: «Внеси все туры и их детали из фото и документов и
-- скринов»; he knows the repository is public and the partner's texts are in it): the partner's
-- four excursion tours of the season 2026-2027 in the section of part 97 - «Великолепный век»,
-- «Стамбул - Каппадокия», «Бест-комби», «Османская империя» (no dates yet: the bot offers no tour
-- without a date ahead), from Bishkek, 7 nights, the price in USD of a person in a double room, the
-- receiving company in `partner` (never told the customer nor the model). Data only, no change of
-- the schema. A tour is written only when Turkey has no tour of its name yet (no case, «ё»,
-- spaces, quotes or dashes; the unique index of part 97 - ON CONFLICT DO NOTHING): a tour a manager
-- made stays as it is, its dates too; the dates go only to the tours this statement wrote. Run
-- again, nothing changes. The texts - src/excursions/excursion-tours-0128.spec.ts.
WITH "tours" ("name", "route", "includes", "arrival_fee", "single_fee", "program", "note") AS (
  VALUES
    -- «Великолепный век»
    ('Великолепный век', 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      $includes0128$<включено 1>$includes0128$,
      $arrival0128$300 USD с человека, гиду в первый день: ужины и входные билеты (дворец Бэйлер Бэйи или Ибрагим Паша, Афродисиас, Иераполис, травертины Памуккале)$arrival0128$,
      $single0128$200 USD$single0128$,
      $program0128$<программа 1>$program0128$,
      $note0128$<примечание 1>$note0128$),
    -- «Стамбул - Каппадокия»
    ('Стамбул - Каппадокия', 'Стамбул - Анкара - Каппадокия - Памуккале - Анталия',
      $includes0128$<включено 2>$includes0128$,
      $arrival0128$300 USD с человека, гиду в первый день: ужины и входные билеты (Бэйлер Бэйи или Ибрагим Паша, музей под открытым небом, подземный город, Иераполис и др.)$arrival0128$,
      $single0128$200 USD$single0128$,
      $program0128$<программа 2>$program0128$,
      $note0128$<примечание 2>$note0128$),
    -- «Бест-комби»: no fee on arrival
    ('Бест-комби', 'Стамбул - Анталия',
      $includes0128$<включено 3>$includes0128$,
      NULL,
      $single0128$250 USD$single0128$,
      $program0128$<программа 3>$program0128$,
      $note0128$<примечание 3>$note0128$),
    -- «Османская империя»: no dates yet
    ('Османская империя', 'Стамбул - Бурса - Памуккале - Анталия',
      $includes0128$<включено 4>$includes0128$,
      $arrival0128$300 USD с человека, гиду в первый день: ужины и входные билеты (дворец Бэйлер Бэйи или Ибрагим Паша, Иераполис, травертины Памуккале)$arrival0128$,
      $single0128$200 USD$single0128$,
      $program0128$<программа 4>$program0128$,
      $note0128$<примечание 4>$note0128$)
), "added" AS (
  INSERT INTO "excursion_tours" ("name", "country", "route", "departure_city", "nights", "includes",
    "arrival_fee", "single_fee", "program", "partner", "note", "active")
  SELECT "t"."name", 'Турция', "t"."route", 'Бишкек', 7, "t"."includes", "t"."arrival_fee",
    "t"."single_fee", "t"."program", 'Наследие Турции', "t"."note", true
  FROM "tours" AS "t"
  WHERE NOT EXISTS (
    SELECT 1 FROM "excursion_tours" AS "old"
    WHERE regexp_replace(translate(lower("old"."country"), 'ёЁ', 'ее'), '[^a-zа-я0-9]+', '', 'g') = 'турция'
      AND regexp_replace(translate(lower("old"."name"), 'ёЁ', 'ее'), '[^a-zа-я0-9]+', '', 'g')
        = regexp_replace(translate(lower("t"."name"), 'ёЁ', 'ее'), '[^a-zа-я0-9]+', '', 'g')
  )
  ON CONFLICT DO NOTHING
  RETURNING "id", "name"
)
INSERT INTO "excursion_tour_dates" ("tour_id", "departs_on", "price", "currency")
SELECT "added"."id", "d"."departs_on"::date, "d"."price", 'USD'
FROM "added"
JOIN (VALUES
  ('Великолепный век', '2026-12-26', 499),
  ('Великолепный век', '2027-01-02', 599),
  ('Великолепный век', '2027-01-04', 599),
  ('Великолепный век', '2027-01-30', 529),
  ('Великолепный век', '2027-02-13', 529),
  ('Великолепный век', '2027-03-05', 599),
  ('Великолепный век', '2027-03-27', 529),
  ('Стамбул - Каппадокия', '2026-12-25', 599),
  ('Стамбул - Каппадокия', '2027-01-02', 599),
  ('Стамбул - Каппадокия', '2027-01-04', 599),
  ('Стамбул - Каппадокия', '2027-01-19', 529),
  ('Стамбул - Каппадокия', '2027-01-23', 529),
  ('Стамбул - Каппадокия', '2027-02-02', 529),
  ('Стамбул - Каппадокия', '2027-02-09', 529),
  ('Стамбул - Каппадокия', '2027-02-16', 529),
  ('Стамбул - Каппадокия', '2027-02-23', 529),
  ('Стамбул - Каппадокия', '2027-03-12', 599),
  ('Стамбул - Каппадокия', '2027-03-16', 529),
  ('Стамбул - Каппадокия', '2027-03-23', 599),
  ('Стамбул - Каппадокия', '2027-03-30', 599),
  ('Бест-комби', '2026-12-27', 1099),
  ('Бест-комби', '2026-12-28', 1099),
  ('Бест-комби', '2027-01-03', 899),
  ('Бест-комби', '2027-01-15', 899),
  ('Бест-комби', '2027-01-29', 899),
  ('Бест-комби', '2027-02-10', 899),
  ('Бест-комби', '2027-02-26', 899),
  ('Бест-комби', '2027-03-10', 899),
  ('Бест-комби', '2027-03-24', 899),
  ('Бест-комби', '2027-03-26', 899)
) AS "d" ("name", "departs_on", "price") ON "d"."name" = "added"."name";
```

**Тексты программ и примечаний** (как в файле; программы — первые и последние строки, `…` — середина только в файле):

**1. «Великолепный век»**

- `includes` (243 знаков): Авиаперелёты (обратно с пересадкой); Проживание в отелях 4*/5*; Питание (на базе завтраков, в последнем отеле система «всё включено»); Трансфер из аэропорта в отель и обратно; Переезды по программе; Сопровождение гида-историка; Медицинская страховка.
- `arrival_fee`: «300 USD с человека, оплачивается гиду в первый день по приезду: ежедневные ужины на протяжении тура и входные билеты (дворец Бэйлер Бэйи или дворец Ибрагим Паша, античный город Афродисиас, античный город Иераполис, травертины в Памуккале)»
- `single_fee`: «200 USD»
- `note` (589 знаков): «Принимающая компания «Наследие Турции» (клиенту не называется); на афишах тура также логотип «Best Service Travel Agency». Даты, цены и «В стоимость включено» - с афиши расписания; программа, доплаты и правила - из PDF партнёра (сезон 2026-2027). Обязательная доплата: в PDF - 300 USD / чел, менеджер о туре - «Сумма обязательной доплаты 300$ в туре (за ужины и входные билеты)», о турах по городам вообще - «250-300 долл на 1 взр»; записано 300 USD. Маршрут по PDF: Стамбул - Чанаккале - Троя - Айдын - Памуккале - Анталья. Менеджер: «Между городами трансфер на комфортабельном автобусе».»
- `program` — 9354 знаков, 77 строк; первые и последние строки:

```text
Программа тура «Великолепный век»: Стамбул - Чанаккале - Троя - Айдын - Памуккале - Анталья. 7 ночей - 8 дней.
Данный тур разработан при поддержке министерства туризма Турции.

ВКЛЮЧЕНО В ПОЕЗДКУ
…

День 8. День вылета
Вот и подошло к завершению наше путешествие по Турции. В назначенное время Вас будет ждать трансфер в аэропорт. С прекрасными впечатлениями Вы вылетаете домой. Вы посетили столько прекрасных мест за один отпуск, пусть воспоминания об этом путешествии согревают Вас еще долго!
```

**2. «Стамбул - Каппадокия»**

- `includes` (243 знаков): Авиаперелёты (обратно с пересадкой); Проживание в отелях 4*/5*; Питание (на базе завтраков, в последнем отеле система «всё включено»); Трансфер из аэропорта в отель и обратно; Переезды по программе; Сопровождение гида-историка; Медицинская страховка.
- `arrival_fee`: «300 USD с человека, оплачивается гиду в первый день по приезду: ежедневные ужины на протяжении тура и входные билеты (дворец Бэйлер Бэйи или дворец Ибрагим Паша, музей под открытым небом, подземный город в Каппадокии, античный город Иераполис, травертины в Памуккале)»
- `single_fee`: «200 USD»
- `note` (526 знаков): «Принимающая компания «Наследие Турции» (клиенту не называется); на афишах тура также логотип «Best Service Travel Agency». Даты, цены и «В стоимость включено» - с афиши расписания; программа, доплаты и правила - из PDF партнёра (сезон 2026-2027). Обязательная доплата: в PDF - 300 USD / чел; менеджер о турах по городам - «250-300 долл на 1 взр» (за входные билеты и ужины); записано 300 USD. Маршрут по PDF: Стамбул - Анкара - Каппадокия - Памуккале - Анталья. Менеджер: «Между городами трансфер на комфортабельном автобусе».»
- `program` — 10190 знаков, 79 строк; первые и последние строки:

```text
Программа тура «Стамбул - Каппадокия»: Стамбул - Анкара - Каппадокия - Памуккале - Анталья. 7 ночей - 8 дней.
Данный тур разработан при поддержке министерства туризма Турции.

ВКЛЮЧЕНО В ПОЕЗДКУ
…

День 8. День вылета
Вот и подошло к завершению наше путешествие по Турции. В назначенное время Вас будет ждать трансфер в аэропорт. С прекрасными впечатлениями Вы вылетаете домой. Вы посетили столько прекрасных мест за один отпуск, пусть воспоминания об этом путешествии согревают Вас еще долго!
```

**3. «Бест-комби»**

- `includes` (269 знаков): Авиаперелёты (обратно с пересадкой); Проживание в Стамбуле 2 ночи и в Анталии 5 ночей; Питание (в Стамбуле завтрак + ужин, в Анталии по системе «всё включено»); Трансфер из аэропорта в отель и обратно; Переезды по программе; Сопровождение гида-историка; Медицинская страховка.
- `arrival_fee`: `NULL`
- `single_fee`: «250 USD»
- `note` (810 знаков): «Принимающая компания «Наследие Турции» (клиенту не называется); на афишах тура также логотип «Best Service Travel Agency». Даты, цены и «В стоимость включено» - с афиш расписания; программа и правила - из PDF партнёра «Стамбул - Анталья» (сезон 2026-2027). Афиша новогодних дат: 27.12.2026 - 1099 USD, Стамбул: Kaya Istanbul Fair & Convention Hotel; 28.12.2026 - 1099 USD, Стамбул: Ramada; на обе - Анталия: Orange County Belek, авиакомпания Turkish Airlines; на афише остальных дат - логотип Orange County Belek (Анталия), авиакомпания не указана. Обязательной доплаты по прилёте нет (PDF; менеджер: «Только у Бест-комби … нет доплат»). Доплата за одноместное: в PDF «Доплата за одноместное проживание (сингл) - 250$» и в правилах тура «с доплатой 200 долл.» - записано 250 USD, уточнить у партнёра. Возраст участников по PDF - до 65 лет.»
- `program` — 7519 знаков, 73 строк; первые и последние строки:

```text
Программа тура «Бест-комби» («Стамбул - Анталья»): Стамбул 2 ночи, Анталия 5 ночей. 7 ночей - 8 дней.
Данный тур разработан при поддержке министерства туризма Турции.

ВКЛЮЧЕНО В ПОЕЗДКУ
…
Трансфер в аэропорт. С прекрасными впечатлениями Вы вылетаете домой. Вы посетили столько прекрасных мест за один отпуск, пусть воспоминания об этом путешествии согревают Вас еще долго!

По расписанию тура на новогодние даты: вылет 27.12.2026 - в Стамбуле отель Kaya Istanbul Fair & Convention Hotel, вылет 28.12.2026 - в Стамбуле отель Ramada; на обе даты в Анталии - Orange County Belek, авиакомпания Turkish Airlines. На остальные даты на афише в Анталии - Orange County Belek, отель в Стамбуле выбирается из возможных отелей программы, авиакомпания не указана - подтвердит менеджер.
```

**4. «Османская империя»**

- `includes` (255 знаков): Авиаперелёты туда и обратно (обратный вылет с пересадкой); Проживание в отелях Турции 4 и 5* (STD R.O.H, DBL); Завтраки на протяжении тура (кроме первого дня); Экскурсии в сопровождении гида-историка; Все переезды, трансфер из/в аэропорт; Медицинская страховка.
- `arrival_fee`: «300 USD с человека, оплачивается гиду в первый день по приезду: ежедневные ужины на протяжении тура и входные билеты (дворец Бэйлер Бэйи или дворец Ибрагим Паша, античный город Иераполис, травертины в Памуккале)»
- `single_fee`: «200 USD»
- `note` (493 знаков): «Принимающая компания «Наследие Турции» (клиенту не называется). Программа, «Включено» и доплаты - из PDF партнёра (сезон 2026-2027); афиши с датами нет. Даты и цены партнёр не прислал: бот не предлагает тур, пока у него нет дат впереди, - добавьте их в «Даты и цены», когда придёт расписание. Обязательная доплата: в PDF - 300 USD / чел; менеджер о турах по городам - «250-300 долл на 1 взр» (за входные билеты и ужины); записано 300 USD. Маршрут по PDF: Стамбул - Бурса - Памуккале - Анталья.»
- `program` — 10549 знаков, 76 строк; первые и последние строки:

```text
Программа тура «Османская империя»: Стамбул - Бурса - Памуккале - Анталья. 7 ночей - 8 дней.

ВКЛЮЧЕНО В ПОЕЗДКУ
- Авиаперелёты туда и обратно (обратный вылет с пересадкой)
…

День 8. День вылета
Вот и подошло к завершению наше путешествие по Турции. В назначенное время Вас будет ждать трансфер в аэропорт. С прекрасными впечатлениями Вы вылетаете домой. Вы посетили столько прекрасных мест за один отпуск, пусть воспоминания об этом путешествии согревают Вас еще долго!
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0127_excursion_tours",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0127_excursion_tours",
      "breakpoints": true
    },
    {
      "idx": 118,
      "version": "7",
      "when": 1797073200000,
      "tag": "0128_excursion_tours_partner",
      "breakpoints": true
    }
  ]
}
```

Снимок `apps/api/drizzle/meta/0128_snapshot.json` — снимок 0127 (схема не меняется) с новым `id` и `prevId` = `id` снимка 0127; файл не приводится целиком (не `drizzle-kit generate`: он назвал бы файл по `idx` и записал бы чужой снимок):

```bash
sed -e '2s/"id": "da180c7f-b2be-4953-b2de-e186e1036cbd"/"id": "727267b2-c9ba-436f-9225-ecce47a7dfd6"/' \
    -e '3s/"prevId": "[^"]*"/"prevId": "da180c7f-b2be-4953-b2de-e186e1036cbd"/' \
    apps/api/drizzle/meta/0127_snapshot.json > apps/api/drizzle/meta/0128_snapshot.json
```

- [ ] **Step 4: Тест проходит; миграция на временной базе**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/excursions/excursion-tours-0128.spec.ts`; `cd apps/api && pnpm exec drizzle-kit check`.
Expected: PASS; «Everything's fine».

Проверка на временном PostgreSQL 16 со стабом `uuidv7()` (свой процесс, свой порт; потом остановить и удалить только его): (а) чистая база, все миграции → 4 тура, 30 дат (7 + 13 + 10 + 0); (б) текст 0128 ещё раз через `psql` → `INSERT 0 0`, те же 4 тура и 30 дат; (в) база до 0127, тур «великолепный век» (`country` «турция») с одной своей датой, затем все миграции → он и его дата не тронуты, вставлены три других тура и 23 даты. Выводы — в «Выводах применения».

- [ ] **Step 5: Коммит** `feat: migration 0128 — the partner's four excursion tours and their dates (stage 10, part 98)`

### Task 2: Интеграционный тест миграции; общая база тестов без туров партнёра; счётчики миграций

**Files:**
- Create: `apps/api/test/excursion-tours-migration.int-spec.ts`
- Modify: `apps/api/test/support/global-setup.ts`
- Modify (счётчики): `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/booking-photos-migration.int-spec.ts`, `apps/api/test/two-whatsapp-numbers.int-spec.ts`

- [ ] **Step 1: Тест**

#### Файл `apps/api/test/excursion-tours-migration.int-spec.ts`

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  datesShown,
  excursionCountries,
  excursionDetailsForAi,
  excursionForAi,
  excursionLines,
  excursionList,
  sameCountry,
} from '../src/ai/excursion-tours-for-ai.js';
import { createDb, createPool } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { loadConfig } from '../src/config/config.js';
import { ExcursionTours } from '../src/excursions/excursion-tours.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0128 (stage 10, part 98 — the owner: «Внеси все туры и их детали из фото и документов
 * и скринов»), in databases of its own: a clean one gets the partner's four tours and their 30
 * dates; run again, nothing changes; a tour a manager made before («великолепный век», another case)
 * stays with its own date, the other three come. The tours as the AI reads them (part 97): the
 * list of Turkey, no partner anywhere, the fee on arrival of three, «Османская империя» left out
 * while it has no date.
 */

/** A day before every date of the schedules: the test reads the same whatever today is. */
const BEFORE_ALL = '2026-12-01';
const FORBIDDEN = /наследи\p{L}*\s+турци|best\s*service/iu;

type TourRow = { name: string; dates: number };
async function tours(client: pg.Client): Promise<TourRow[]> {
  const { rows } = await client.query<TourRow>(
    `SELECT t.name, count(d.departs_on)::int AS dates FROM excursion_tours t
       LEFT JOIN excursion_tour_dates d ON d.tour_id = t.id GROUP BY t.id, t.name ORDER BY t.name COLLATE "C"`,
  );
  return rows;
}

describe('migration 0128_excursion_tours_partner', () => {
  const databases: string[] = [];
  let clean: { url: string; client: pg.Client };
  let kept: { url: string; client: pg.Client };

  async function database(upTo?: string) {
    const made = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databases.push(made.name);
    if (upTo !== undefined) {
      const before = await migrationsUpTo(upTo);
      try {
        await runMigrations(made.url, { migrationsFolder: before.folder });
      } finally {
        await before.remove();
      }
    }
    const client = new pg.Client({ connectionString: made.url });
    await client.connect();
    return { url: made.url, client };
  }

  beforeAll(async () => {
    clean = await database();
    kept = await database('0127_excursion_tours');
  });

  afterAll(async () => {
    await clean.client.end();
    await kept.client.end();
    for (const name of databases) await dropDatabase(inject('adminUrl'), name);
  });

  it('writes the four tours of Turkey and their 30 dates into a clean database', async () => {
    await runMigrations(clean.url);

    expect(await tours(clean.client)).toEqual([
      { name: 'Бест-комби', dates: 10 },
      { name: 'Великолепный век', dates: 7 },
      { name: 'Османская империя', dates: 0 },
      { name: 'Стамбул - Каппадокия', dates: 13 },
    ]);
    const { rows } = await clean.client.query(
      `SELECT DISTINCT country, departure_city, nights, partner, active, d.currency
         FROM excursion_tours t JOIN excursion_tour_dates d ON d.tour_id = t.id`,
    );
    expect(rows).toEqual([
      {
        country: 'Турция',
        departure_city: 'Бишкек',
        nights: 7,
        partner: 'Наследие Турции',
        active: true,
        currency: 'USD',
      },
    ]);
    const fees = await clean.client.query(
      'SELECT name, arrival_fee IS NOT NULL AS fee, single_fee FROM excursion_tours ORDER BY name',
    );
    expect(fees.rows).toEqual([
      { name: 'Бест-комби', fee: false, single_fee: '250 USD' },
      { name: 'Великолепный век', fee: true, single_fee: '200 USD' },
      { name: 'Османская империя', fee: true, single_fee: '200 USD' },
      { name: 'Стамбул - Каппадокия', fee: true, single_fee: '200 USD' },
    ]);
  });

  it('changes nothing when run again', async () => {
    const before = await clean.client.query(
      'SELECT id, name, updated_at FROM excursion_tours ORDER BY name',
    );
    const reopened = await reopenMigrationsFrom(clean.client, '0128_excursion_tours_partner');
    expect(reopened).toBe(1);
    expect(await runMigrations(clean.url)).toEqual({ applied: 1 });

    const after = await clean.client.query(
      'SELECT id, name, updated_at FROM excursion_tours ORDER BY name',
    );
    expect(after.rows).toEqual(before.rows);
    expect(
      (await clean.client.query('SELECT count(*)::int AS n FROM excursion_tour_dates')).rows,
    ).toEqual([{ n: 30 }]);
  });

  it('keeps a tour a manager made before, in another case, with its own date; writes the other three', async () => {
    const { rows } = await kept.client.query<{ id: string }>(
      `INSERT INTO excursion_tours (name, country, route, departure_city, nights, program)
       VALUES ('великолепный век', 'турция', 'Стамбул - Анталия', 'Бишкек', 7, 'Своя программа')
       RETURNING id`,
    );
    const own = rows[0]!.id;
    await kept.client.query(
      "INSERT INTO excursion_tour_dates (tour_id, departs_on, price) VALUES ($1, '2027-01-10', 555)",
      [own],
    );

    expect(await runMigrations(kept.url)).toEqual({ applied: 1 });

    expect(await tours(kept.client)).toEqual([
      { name: 'Бест-комби', dates: 10 },
      { name: 'Османская империя', dates: 0 },
      { name: 'Стамбул - Каппадокия', dates: 13 },
      { name: 'великолепный век', dates: 1 },
    ]);
    const mine = await kept.client.query(
      `SELECT t.country, t.route, t.program, t.partner, d.departs_on::text AS day, d.price::int AS price
         FROM excursion_tours t JOIN excursion_tour_dates d ON d.tour_id = t.id WHERE t.id = $1`,
      [own],
    );
    expect(mine.rows).toEqual([
      {
        country: 'турция',
        route: 'Стамбул - Анталия',
        program: 'Своя программа',
        partner: null,
        day: '2027-01-10',
        price: 555,
      },
    ]);
  });

  it('gives the AI the list of Turkey: three tours with dates, no partner, the fee of three, no «Османская империя»', async () => {
    const pool = createPool(loadConfig({ DATABASE_URL: clean.url }), 'amin-test', () => undefined);
    try {
      const all = await new ExcursionTours(createDb(pool)).active(BEFORE_ALL);
      expect(all.map((tour) => [tour.name, tour.dates.length])).toEqual([
        ['Бест-комби', 10],
        ['Великолепный век', 7],
        ['Стамбул - Каппадокия', 13],
      ]);

      // The line of the turn and the question of the kind of the rest: Turkey and its three tours.
      const countries = excursionCountries(all);
      expect(countries).toEqual([
        { country: 'Турция', tours: ['Бест-комби', 'Великолепный век', 'Стамбул - Каппадокия'] },
      ]);
      const lines = excursionLines(countries, true).join('\n');
      expect(lines).toContain('Турция - «Бест-комби», «Великолепный век», «Стамбул - Каппадокия»');
      expect(lines).not.toContain('Османская');

      // search_excursion_tours: the list the customer gets and what the model reads.
      const turkey = all.filter((tour) => sameCountry(tour.country, 'турция'));
      const shown = turkey.map((tour) => ({ tour, ...datesShown(tour.dates, null) }));
      for (const channel of ['whatsapp', 'instagram'] as const) {
        const { list, listed } = excursionList('Турция', shown, channel);
        expect(listed).toBe(3);
        expect(list.text).not.toMatch(FORBIDDEN);
        expect(
          list.text.match(/❗ Обязательная доплата по прилёте: 300 USD с человека/gu),
        ).toHaveLength(2);
        expect(list.text).toContain('🛏️ Доплата за одноместное размещение: 250 USD');
      }
      const { list } = excursionList('Турция', shown, 'whatsapp');
      expect(list.text).toContain('📅 26.12.2026 - от 499 USD');
      expect(list.text).toContain('📅 27.12.2026 - от 1 099 USD');
      expect(list.text).toContain('✈️ Вылет из Бишкека, 7 ночей');

      const forAi = shown.map((one) => excursionForAi(one, null));
      expect(JSON.stringify(forAi)).not.toMatch(FORBIDDEN);
      expect(forAi.map((one) => [one.tour, one.arrival_fee !== null])).toEqual([
        ['Бест-комби', false],
        ['Великолепный век', true],
        ['Стамбул - Каппадокия', true],
      ]);

      // get_excursion_tour: the whole program, no partner, no note of the managers.
      for (const tour of all) {
        const details = excursionDetailsForAi(tour);
        expect(JSON.stringify(details)).not.toMatch(FORBIDDEN);
        expect(details.program).toBe(tour.program);
        expect(details).not.toHaveProperty('note');
      }
    } finally {
      await pool.end();
    }
  });
});
```

- [ ] **Step 2: Общая база тестов без туров партнёра**

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
    created = await createDatabase(adminUrl, 'amin_test');
    await runMigrations(created.url);
```

Стало:

```ts
    created = await createDatabase(adminUrl, 'amin_test');
    await runMigrations(created.url);
    // The partner's excursion tours of migration 0128 (stage 10, part 98) out of the run database:
    // with them every turn of the AI of Turkey would ask the kind of the rest first. The tests write
    // the tours they need; excursion-tours-migration.int-spec.ts reads those of the migration.
    await dropExcursionTours(created.url);
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
import type { TestProject } from 'vitest/node';
```

Стало:

```ts
import pg from 'pg';
import type { TestProject } from 'vitest/node';
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
/** Databases of runs that were killed before their teardown are dropped after this long. */
```

Стало:

```ts
/** The excursion tours of a database deleted, their dates with them (ON DELETE CASCADE). */
async function dropExcursionTours(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DELETE FROM excursion_tours');
  } finally {
    await client.end();
  }
}

/** Databases of runs that were killed before their teardown are dropped after this long. */
```

- [ ] **Step 3: Счётчики числа миграций**

Правки механические (0128 — ещё одна миграция): к комментарию с перечнем миграций — «0128 части 98», число применённых под ним +1. Сделаны скриптом из корня репозитория (`python3 bump98.py`; в репозиторий не кладётся):

```python
# Part 98: the counts of the migrations in the integration tests after migration 0128.
import re
FILES = {
    'apps/api/test/migrate.int-spec.ts': [('part 97: 0127.', 'part 97: 0127; part 98: 0128.')],
    'apps/api/test/deals-transfer.int-spec.ts': [('part 97: 0127.', 'part 97: 0127; part 98: 0128.')],
    'apps/api/test/hotel-tables.int-spec.ts': [
        ('part 97: the excursion tours (0127).',
         "part 97: the excursion tours (0127); part 98: the partner's tours (0128)."),
    ],
    'apps/api/test/booking-photos-migration.int-spec.ts': [
        ('0126 of part 95 and 0127 of part 97 after it.',
         '0126 of part 95, 0127 of part 97 and 0128 of part 98 after it.'),
        ('0126 (part 95) and 0127 (part 97).', '0126 (part 95), 0127 (part 97) and 0128 (part 98).'),
    ],
    'apps/api/test/two-whatsapp-numbers.int-spec.ts': [
        ('0126, part 95; 0127, part 97).', '0126, part 95; 0127, part 97; 0128, part 98).'),
    ],
}
NUMBER = re.compile(r'(applied: |reopened\)\.toBe\()(\d+)')
for path, marks in FILES.items():
    lines = open(path, encoding='utf8').read().split('\n')
    bump = 0
    for at, line in enumerate(lines):
        for was, now in marks:
            if was in line:
                lines[at] = line.replace(was, now)
                bump = 6
                break
        else:
            if bump > 0:
                bump -= 1
                if NUMBER.search(line):
                    lines[at] = NUMBER.sub(lambda m: f'{m.group(1)}{int(m.group(2)) + 1}', line)
    text = '\n'.join(lines)
    if path.endswith('migrate.int-spec.ts'):
        text = text.replace("count: '118'", "count: '119'")
        text = text.replace('[{ applied: 118 }, { applied: 0 }]', '[{ applied: 119 }, { applied: 0 }]')
    open(path, 'w', encoding='utf8').write(text)
```

Числа после скрипта: `migrate.int-spec.ts` — 118 → 119 (весь прогон, оба бегуна, четыре `count`), 64 → 65, 63 → 64, 58 → 59, 56 → 57, 67 → 68; `deals-transfer` 72 → 73; `hotel-tables` 78 → 79 (`reopened` и `applied`); `booking-photos-migration` 9 → 10 (три места); `two-whatsapp-numbers` 10 → 11.

- [ ] **Step 4: Тесты проходят**

Run (временный PostgreSQL 16 со стабом `uuidv7()`): интеграционные `test/excursion-tours-migration.int-spec.ts`, `test/migrate.int-spec.ts`, `test/deals-transfer.int-spec.ts`, `test/hotel-tables.int-spec.ts`, `test/booking-photos-migration.int-spec.ts`, `test/two-whatsapp-numbers.int-spec.ts`, `test/kgs-rates-migration.int-spec.ts`, `test/excursion-tours-api.int-spec.ts`, `test/schema.int-spec.ts`, `test/database.int-spec.ts`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`.
Expected: PASS (кроме известных расхождений PostgreSQL 16 с 18, если попадутся).

- [ ] **Step 5: Коммит** `test: migration 0128 — the tours in a clean database, run again, a manager's tour kept, read as the AI reads them; the run database without them; the counts of the migrations (stage 10, part 98)`

### Task 3: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 98, раздел «Часть 98», «Переносы»)
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/98-excursion-tours-data.md` (выводы применения)

- [ ] **Step 1: Запись в README этапа и выводы** — тексты в README (строка таблицы, раздел «Часть 98 — …», строки «Переносы») и раздел «Выводы применения» ниже.
- [ ] **Step 2: Коммит** `docs: stage 10, part 98 — the partner's four excursion tours in the section (migration 0128)`

---

## Выводы применения

- **Коммиты:** `492e5865` миграция 0128, тест текстов, журнал, снимок (задача 1) · `c813d468` `when` 0128 в журнале — `1797073200000` (12.12.2026 11:00 UTC: после 0127 и раньше «сейчас»; прежнее `1797102000000` лежало в будущем — тест `migrate.int-spec.ts` «dates the migrations in their order» упал при задаче 2: `expected 1797102000000 to be less than 1797094463786`; в плане исправлено) · `660d4d0f` интеграционный тест, общая база тестов, счётчики (задача 2) · затем этот документ.
- **Задача 1, шаг 2 (тест падает):** `Error: ENOENT: no such file or directory, open '…/apps/api/drizzle/0128_excursion_tours_partner.sql'`, `Test Files 1 failed (1)`. Шаг 4: первый прогон — 1 failed из 6: проверка «телефона» `/\+?\d[\d ()-]{8,}\d/` ловила «27.12.2026 - 1099 USD» примечания «Бест-комби»; проверка заменена на «+код», «0555 123 456» и 9 цифр подряд (в плане — так же); затем `Tests 6 passed (6)`. `drizzle-kit check` — «Everything's fine».
- **Длины (знаков):** программы 9 354 / 10 190 / 7 519 / 10 549 («Великолепный век» / «Стамбул - Каппадокия» / «Бест-комби» / «Османская империя») — все меньше 24 000, модель читает их целиком; «что включено» 243 / 243 / 269 / 255; доплата по прилёте 238 / 267 / — / 211; примечания 589 / 526 / 810 / 493.
- **Временный PostgreSQL 16** (свой кластер `/tmp/pg98`, порт 55498, стаб `uuidv7()`; после проверок остановлен и удалён): (а) чистая база — `{"applied":119}`; туры: «Бест-комби» 10, «Великолепный век» 7, «Османская империя» 0, «Стамбул - Каппадокия» 13; дат 30. (б) текст 0128 ещё раз (`psql -f`) — `INSERT 0 0`, `id` и `updated_at` туров те же, 4 тура, 30 дат. (в) база до 0127 (`{"applied":118}`), тур «великолепный век» / «турция» с датой 2027-01-10 за 555, затем все миграции — `{"applied":1}`: «великолепный век» — своя программа, без `partner`, одна своя дата; вставлены три других тура, дат всего 24 (23 + 1). Нормализация названий: ««Бест комби»», «БЕСТ-КОМБИ» → `бесткомби`, « Турция » → `турция`.
- **Задача 2, интеграционные** на том же PostgreSQL 16: `excursion-tours-migration.int-spec.ts` — `Tests 4 passed (4)`; `migrate`, `deals-transfer`, `hotel-tables`, `booking-photos-migration`, `two-whatsapp-numbers`, `kgs-rates-migration`, `excursion-tours-api`, `schema`, `database`, `manager-usernames-migration`, `hotel-text-migration` — `Test Files 1 failed | 10 passed (11)`, `Tests 1 failed | 133 passed (134)` (упал только тест даты журнала — см. коммит `c813d468`); после исправления `migrate` + `excursion-tours-migration` — `Tests 53 passed (53)`. Скрипт счётчиков в первой редакции бил по окну в 3 строки и по любому `toBe(…)` — у `hotel-tables` не поднял `applied: 78`, с окном 6 поднял чужое `toBe(1)` в `booking-photos-migration`; в плане — окно 6 и только `applied: ` и `reopened).toBe(` (файлы возвращены из git и скрипт прогнан заново).
- **Зачем общая база без туров:** с выключенным удалением (временная правка, в ветку не попала) `ai-tools`, `ai-turn`, `test-chat-runner`, `ai-leads`, `ai-turns`, `ai-context` — `Tests 3 failed | 95 passed (98)`: три теста `ai-turn.int-spec.ts` (ход по Турции спрашивает вид отдыха); с удалением `ai-tools`, `ai-turn`, `test-chat-runner`, `ai-leads` — `Tests 61 passed (61)`.
- **Конец части:** `pnpm typecheck` — код 0; `pnpm lint` — код 0; `pnpm format:check` — «All matched files use Prettier code style!»; `pnpm test:unit` — `Test Files 485 passed (485)`, `Tests 4959 passed | 1 skipped (4960)`; `pnpm build` — код 0, `check-no-eval: 73 chunks load without new Function()`. Сверка плана с деревом (`check-plan.mjs`) — `checked 6, mismatches 0` (блок миграции в плане — шаблон, файл написан вручную).
- **Не проверено:** полный интеграционный прогон (CI, PostgreSQL 18); `bash scripts/e2e-smoke.sh` не дошёл до браузера — в этом окружении `pnpm --filter @amin/api migrate` без переменных конфигурации сервера ничего не вывел («no administrator password»); админка частью не менялась. Живой модели (`ai-eval`) не было.

## Итоговая проверка и исправление

- **Найдено 1 (Instagram).** Длинное поле `arrival_fee` (у «Великолепного века» и «Стамбул - Каппадокия» около 330 знаков) не оставляло места в 950 байтах: блок тура с датами обрезался `cutBytes` посреди слова («…античный город Ие…»), а строка «Доплата за одноместное размещение» пропадала. Тест `excursion-tours-0128.spec.ts` (новый случай: для каждого тура с датами список для Instagram, где тур первый, цена 1099 всем датам; строка обязательной доплаты и строка одноместного целы, сообщение не оканчивается на «…» и не больше 950 байт) падал на прежних данных: `Tests 1 failed | 6 passed (7)`. Исправлено: три поля `arrival_fee` в 0128 сокращены (`300 USD с человека, гиду в первый день: ужины и входные билеты (…)`); полные списки входов остаются в программах. У «Стамбул - Каппадокия» оставлено окончание «Иераполис и др.»: травертины не влезают. После правки `Tests 7 passed (7)`; длины сообщений Instagram: «Великолепный век» 914, «Стамбул - Каппадокия» 945, «Бест-комби» 805 байт.
- **Найдено 2 («Бест-комби»).** Примечание и программа обещали «на остальные даты отели и авиакомпания не указаны», а на афише остальных дат есть логотип Orange County Belek. Исправлено: примечание — «на афише остальных дат - логотип Orange County Belek (Анталия), авиакомпания не указана»; программа — «На остальные даты на афише в Анталии - Orange County Belek, отель в Стамбуле выбирается из возможных отелей программы, авиакомпания не указана - подтвердит менеджер».
- **Найдено 3 (`dev-seed`).** Локальный `dev-seed` падал после 0128 на `excursion_tours_country_name_key`. Исправлено: `.onConflictDoNothing()` у вставки тура, `if (tour === undefined) continue;`, `tourId: tour.id`. Строка в «Переносах» README этапа снята.
