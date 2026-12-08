# Этап 10, часть 11. Числа и списки из кода — в настройки — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть меняет, откуда поиск берёт числа отбора, — после автора одна итоговая проверка, opus, и одно исправление). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

> **Изменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Настройка `search.familyPartyFrom` удалена вместе с местом семейного номера в списке (решение владельца: «надо выбирать самый дешевый из подходящих номеров»).

**Основа.** `main` `4fba2ff`. Рабочая ветка `stage-10-part-11` (рабочее дерево `.worktrees/s10p11`). Миграции нет: настройки хранятся в таблице настроек, умолчания — в `packages/contracts/src/settings.ts` (как `search.defaultMeals`, `search.studyHotels`).

**Goal:** задача владельца (`.claude/tasks/task.md`, «Переносятся в настройки», подчасти «5b» и «5d»): «максимально больше управлять через админку без кода и доп. выкладок». Числа и списки отбора, тексты списка клиенту и правила кода, которые в них упоминаются, берутся из настроек; умолчания равны прежним константам — при умолчаниях промпт, описания инструментов, список клиенту и результат поиска побайтно прежние (кроме правила о словах питания: два словаря сведены в один). Свои названия направлений — настройкой `search.directionNames`. Два хвоста проверки из админки (часть 10): прогон, брошенный перезапуском worker, и устаревшая задача прогона.

**Architecture:** 19 новых настроек в `SETTINGS` (группы «Поиск» и «AI»); тексты строкой на пункт разбираются функциями `packages/contracts/src/setting-lines.ts` (ошибки — по строкам, по-русски, как у `search.defaultMeals`). В API значение читается через `settingOf` (`apps/api/src/settings/setting-value.ts`): значение не по схеме (заглушка теста, старое значение) — умолчание. Чистые функции получают значения необязательным полем или параметром с умолчанием, равным прежней константе (`OWN_BED_FROM_AGE`, `FAMILY_PARTY`, `LATE_ARRIVAL_FROM` … теперь берутся из умолчаний настроек), — их тесты не меняются. `AI_RULES` — `aiRules(values)` при умолчаниях; ход получает правила со значениями настроек (`ContextSource.rules`). Описания инструментов — `definitionsNow()`: при умолчаниях те же объекты, иначе подставлены город вылета и звёзды. Свои названия направлений — переименование региона и курорта в фактах отбора (`ScopeFacts`) до `aiScope`: два региона с одним названием клиенту — одно направление по ключам названий; курорт списка клиенту — через `ListTexts.placeNames`.

**Tech Stack:** NestJS, drizzle, zod (`packages/contracts`), React 19 + Mantine, Vitest. Новых зависимостей нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs`, `step-script.mjs`), коммит на задачу; выводы — в итогах части карты этапа.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Звёзды по умолчанию | Одно число «от» (1–5, умолчание 4): звёзды поиска — от него до 5 | `[4, 5]` — частный случай; «от N» понятнее в админке и в описании инструмента («4–5★») |
| Оценка «лучших по отзывам» | Целое 50–100 в сотых (80 — 8,0 из 10), единица «/100» | Так хранится оценка (`review_score`); дробных полей у настроек нет |
| «Что входит в пакет» | Одна настройка, три поля: строки списка WhatsApp, короткая строка Instagram, текст для AI | Три прежних текста различались по форме; одна настройка — одно место правки, и при умолчании все три побайтно прежние |
| Словарь питания | Один, `ai.mealWords`, «КОД: слова»; умолчание — слова списка клиенту (с FB и OB); правило `AI_RULES` перечисляет коды без пробела в порядке словаря | Задание; правило приведено к словарю — единственное изменение видимого текста при умолчаниях |
| Время «ЧЧ:ММ» | Текстовое поле из 5 знаков, проверка `00:00`–`23:59` | Отдельного вида ввода времени у одной настройки нет; так проще |
| Пустые значения | Пустой `ai.mandatoryHandoff` убирает строку правила; пустой `search.directionNames` — названия как у поставщиков; словарь питания не пуст | Правило без случаев бессмысленно; словарь нужен списку |
| Свои названия | Переименование региона и курорта до отбора: регион `{name: как клиенту, latinName: прежнее латинское}`; поиск названия — `namesAgree` | Простейшее: склейка направлений по ключам названий уже есть (`directionKeys`) |
| Брошенный прогон | При старте worker: `running`, начатые до старта процесса, и `queued` без живой задачи в `pgboss.job` → `failed`/`cancelled` | В worker одна задача очереди за раз; живая задача `queued` ещё выполнится |
| Устаревшая задача | При взятии: строка старше `EVAL_RUN_WAIT_MS` → `failed`/`timeout`, прогон не идёт | Задание |

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19): типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, все тесты админки одним прогоном, `pnpm build`.
2. Живая модель и сервер не используются.
3. Существующие тесты проходят без правки ожиданий (кроме мест, где два словаря питания сводятся в один).

---
### Task 1: Настройки в контрактах и в админке

**Files:**
- Create: `packages/contracts/src/setting-lines.ts`, `packages/contracts/src/setting-lines.spec.ts`
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/index.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`

- [ ] **Step 1: Настройки, разбор строк, тексты админки, тесты**

Создайте `packages/contracts/src/setting-lines.ts`:

```ts
/*
 * The texts of the settings written a line per item (stage 10, part 11: the lists moved from the
 * code to the settings): the cases the AI hands to a manager at once, the words of the meal codes,
 * the names of the directions for the customer. Each is read here, for the API and the panel
 * alike; what is wrong in a text — a message a line in Russian (`Строка 2: …`), shown as it is.
 */

/** The lines of a text that say something: trimmed, not empty, not a comment (`#`), numbered from 1. */
export function textLines(text: string): { line: string; at: number }[] {
  return text.split('\n').flatMap((raw, index) => {
    const line = raw.trim();
    return line === '' || line.startsWith('#') ? [] : [{ line, at: index + 1 }];
  });
}

/** The cases of `ai.mandatoryHandoff` at most, and the longest case. */
export const HANDOFF_CASES_MAX = 15;
export const HANDOFF_CASE_MAX = 200;

/** The cases of `ai.mandatoryHandoff`: a line each, without a «.» or «;» at the end. */
export function handoffCases(text: string): string[] {
  return textLines(text)
    .map(({ line }) => line.replace(/[.;]+$/u, '').trim())
    .filter((line) => line !== '');
}

/** What is wrong in the text of `ai.mandatoryHandoff`. */
export function handoffCaseErrors(text: string): string[] {
  const lines = textLines(text);
  const errors = lines
    .filter(({ line }) => line.length > HANDOFF_CASE_MAX)
    .map(({ at }) => `Строка ${at}: длиннее ${HANDOFF_CASE_MAX} символов`);
  if (lines.length > HANDOFF_CASES_MAX) errors.push(`Не больше ${HANDOFF_CASES_MAX} случаев`);
  return errors;
}

/** A meal code and its words (`ai.mealWords`): `BB` — «питание на базе завтрака». */
export interface MealWord {
  readonly code: string;
  readonly words: string;
}
/** The codes of the dictionary at most, and the longest words of one. */
export const MEAL_WORDS_MAX = 40;
export const MEAL_WORD_MAX = 80;
/** A code: Latin capitals and digits, words by one space (`ALL INCLUSIVE`). */
const MEAL_CODE = /^[A-Z0-9]+(?: [A-Z0-9]+)*$/u;

/** A code as the dictionary keeps it: capitals, no «+», one space between its words. */
export function mealCode(text: string): string {
  return text.toUpperCase().replace(/\+/gu, '').replace(/\s+/gu, ' ').trim();
}

/** The codes of the text of `ai.mealWords` — a line «КОД: слова» — and what is wrong in it. */
export function parseMealWords(text: string): { words: MealWord[]; errors: string[] } {
  const words: MealWord[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «КОД: слова», например «BB: завтраки»');
      continue;
    }
    const code = mealCode(line.slice(0, colon));
    const said = line.slice(colon + 1).trim();
    if (!MEAL_CODE.test(code)) {
      fail('код питания пишите латиницей и цифрами, например BB или ALL INCLUSIVE');
      continue;
    }
    if (said === '') {
      fail(`нет слов для ${code}`);
      continue;
    }
    if (said.length > MEAL_WORD_MAX) {
      fail(`слова длиннее ${MEAL_WORD_MAX} символов`);
      continue;
    }
    const before = seen.get(code);
    if (before !== undefined) {
      fail(`код ${code} уже есть в строке ${before}`);
      continue;
    }
    seen.set(code, at);
    words.push({ code, words: said });
  }
  if (errors.length === 0 && words.length === 0) {
    errors.push('Нужна хотя бы одна строка «КОД: слова»');
  }
  if (words.length > MEAL_WORDS_MAX) errors.push(`Не больше ${MEAL_WORDS_MAX} кодов`);
  return { words, errors };
}

/** A name of a supplier and the name the customer is told (`search.directionNames`). */
export interface DirectionName {
  readonly supplier: string;
  readonly customer: string;
}
/** The pairs at most, and the longest name. */
export const DIRECTION_NAMES_MAX = 100;
export const DIRECTION_NAME_MAX = 80;

/**
 * The pairs of the text of `search.directionNames` — a line «как у поставщика = как клиенту» —
 * and what is wrong in it; a name of a supplier once (without regard to case).
 */
export function parseDirectionNames(text: string): { names: DirectionName[]; errors: string[] } {
  const names: DirectionName[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const equals = line.indexOf('=');
    if (equals < 0) {
      fail('нет знака «=» — пишите «как у поставщика = как клиенту», например «Dubai = Дубай»');
      continue;
    }
    const supplier = line.slice(0, equals).trim();
    const customer = line.slice(equals + 1).trim();
    if (supplier === '' || customer === '' || customer.includes('=')) {
      fail('нужны два названия через один знак «=»: «как у поставщика = как клиенту»');
      continue;
    }
    if (supplier.length > DIRECTION_NAME_MAX || customer.length > DIRECTION_NAME_MAX) {
      fail(`название длиннее ${DIRECTION_NAME_MAX} символов`);
      continue;
    }
    const key = supplier.toLowerCase();
    const before = seen.get(key);
    if (before !== undefined) {
      fail(`«${supplier}» уже есть в строке ${before}`);
      continue;
    }
    seen.set(key, at);
    names.push({ supplier, customer });
  }
  if (names.length > DIRECTION_NAMES_MAX) errors.push(`Не больше ${DIRECTION_NAMES_MAX} пар`);
  return { names, errors };
}
```

Создайте `packages/contracts/src/setting-lines.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SETTINGS } from './settings.js';
import {
  handoffCaseErrors,
  handoffCases,
  mealCode,
  parseDirectionNames,
  parseMealWords,
} from './setting-lines.js';

const parsed = (key: keyof typeof SETTINGS, value: unknown) =>
  SETTINGS[key].schema.safeParse(value).success;

describe('the settings moved from the code (stage 10, part 11)', () => {
  it('reads the cases of the handoff a line each, without the stops at their ends', () => {
    expect(handoffCases('группа от 6 человек;\n\n# заметка\n бизнес-класс. \n')).toEqual([
      'группа от 6 человек',
      'бизнес-класс',
    ]);
    expect(handoffCases(SETTINGS['ai.mandatoryHandoff'].default.cases)).toEqual([
      'группа от 6 человек',
      'составной тур или несколько стран',
      'отдельные авиабилеты',
      'бизнес-класс',
      'отмена, перенос, возврат по уже купленному туру',
    ]);
    expect(handoffCaseErrors('x'.repeat(201))).toEqual(['Строка 1: длиннее 200 символов']);
    expect(
      handoffCaseErrors(Array.from({ length: 16 }, (_, at) => `случай ${at}`).join('\n')),
    ).toEqual(['Не больше 15 случаев']);
    expect(parsed('ai.mandatoryHandoff', { cases: '' })).toBe(true);
  });

  it('reads the dictionary of the meals: one code a line, each once', () => {
    expect(mealCode(' all  inclusive+ ')).toBe('ALL INCLUSIVE');
    expect(parseMealWords('bb: завтраки\nAI: всё включено')).toEqual({
      words: [
        { code: 'BB', words: 'завтраки' },
        { code: 'AI', words: 'всё включено' },
      ],
      errors: [],
    });
    expect(parseMealWords('BB завтраки\nБ: x\nHB:\nAI: a\nai: b').errors).toEqual([
      'Строка 1: нет двоеточия — пишите «КОД: слова», например «BB: завтраки»',
      'Строка 2: код питания пишите латиницей и цифрами, например BB или ALL INCLUSIVE',
      'Строка 3: нет слов для HB',
      'Строка 5: код AI уже есть в строке 4',
    ]);
    expect(parseMealWords('').errors).toEqual(['Нужна хотя бы одна строка «КОД: слова»']);
    const dictionary = parseMealWords(SETTINGS['ai.mealWords'].default.words);
    expect(dictionary.errors).toEqual([]);
    expect(dictionary.words.map((one) => one.code)).toEqual([
      'AI',
      'ALL INCLUSIVE',
      'UAI',
      'ULTRA ALL INCLUSIVE',
      'HB',
      'BB',
      'FB',
      'RO',
      'OB',
      'ROOM ONLY',
    ]);
    expect(parsed('ai.mealWords', { words: 'BB' })).toBe(false);
  });

  it('reads the names of the directions: «как у поставщика = как клиенту»', () => {
    expect(parseDirectionNames('Dubai = Дубай\n Алания=Аланья ')).toEqual({
      names: [
        { supplier: 'Dubai', customer: 'Дубай' },
        { supplier: 'Алания', customer: 'Аланья' },
      ],
      errors: [],
    });
    expect(
      parseDirectionNames('Dubai Дубай\n= Дубай\na = b = c\ndubai = x\nDubai = y').errors,
    ).toEqual([
      'Строка 1: нет знака «=» — пишите «как у поставщика = как клиенту», например «Dubai = Дубай»',
      'Строка 2: нужны два названия через один знак «=»: «как у поставщика = как клиенту»',
      'Строка 3: нужны два названия через один знак «=»: «как у поставщика = как клиенту»',
      'Строка 5: «Dubai» уже есть в строке 4',
    ]);
    expect(SETTINGS['search.directionNames'].default).toEqual({ names: '' });
    expect(parsed('search.directionNames', { names: 'Phu Quoc = Фукуок' })).toBe(true);
    expect(parsed('search.directionNames', { names: 'Phu Quoc' })).toBe(false);
  });

  it('keeps the defaults of the constants and the bounds of each setting', () => {
    expect(
      [
        'search.defaultStars',
        'search.preferredScore',
        'search.minReviews',
        'search.mealNearPercent',
        'search.familyPartyFrom',
        'search.directionsShown',
        'search.beforeNewYearPercent',
        'search.ownBedFromAge',
        'search.hotelVariants',
        'ai.failuresBeforeHandoff',
      ].map((key) => [key, SETTINGS[key as keyof typeof SETTINGS].default]),
    ).toEqual([
      ['search.defaultStars', 4],
      ['search.preferredScore', 80],
      ['search.minReviews', 20],
      ['search.mealNearPercent', 10],
      ['search.familyPartyFrom', 4],
      ['search.directionsShown', 8],
      ['search.beforeNewYearPercent', 10],
      ['search.ownBedFromAge', 2],
      ['search.hotelVariants', 12],
      ['ai.failuresBeforeHandoff', 2],
    ]);
    expect(SETTINGS['search.defaultDeparture'].default).toEqual({ city: 'Бишкек' });
    expect(SETTINGS['search.nightFlightUntil'].default).toEqual({ time: '05:00' });
    expect(SETTINGS['search.lateArrivalFrom'].default).toEqual({ time: '20:00' });
    expect(SETTINGS['search.earlyDepartureUntil'].default).toEqual({ time: '10:00' });
    expect(SETTINGS['ai.listPriceLine'].default).toEqual({
      line: '💰 цены актуальны на момент просчёта',
    });
    expect(SETTINGS['ai.packageIncludes'].default).toEqual({
      list: '🚗 групповой трансфер аэропорт–отель–аэропорт\n➕ медицинская страховка',
      short: 'трансфер, медицинская страховка',
      model: 'трансфер аэропорт – отель – аэропорт, медицинская страховка',
    });
    expect(parsed('search.nightFlightUntil', { time: '24:00' })).toBe(false);
    expect(parsed('search.nightFlightUntil', { time: '5:00' })).toBe(false);
    expect(parsed('search.lateArrivalFrom', { time: '21:30' })).toBe(true);
    expect(parsed('search.defaultDeparture', { city: ' ' })).toBe(false);
    expect(parsed('search.mealNearPercent', 101)).toBe(false);
    expect(parsed('search.beforeNewYearPercent', 91)).toBe(false);
    expect(parsed('search.defaultStars', 0)).toBe(false);
    expect(parsed('search.preferredScore', 49)).toBe(false);
    expect(parsed('search.hotelVariants', 17)).toBe(false);
    expect(parsed('ai.failuresBeforeHandoff', 0)).toBe(false);
    expect(parsed('ai.listPriceLine', { line: '💰' })).toBe(false);
    expect(parsed('ai.packageIncludes', { list: 'a', short: '', model: 'c' })).toBe(false);
  });
});
```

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

edit('packages/contracts/src/index.ts', [
    ("export * from './settings.js';\n", "export * from './settings.js';\nexport * from './setting-lines.js';\n"),
])

edit('packages/contracts/src/settings.ts', [
    ("import { PhoneNumberSchema } from './phone-numbers.js';\n",
     "import { PhoneNumberSchema } from './phone-numbers.js';\nimport { handoffCaseErrors, parseDirectionNames, parseMealWords } from './setting-lines.js';\n"),
    ("  'dollars',\n  'days',\n] as const;",
     "  'dollars',\n  'days',\n  // Stage 10, part 11: a share, a score out of 100 (80 — 8.0 of 10), an age, the stars of a hotel.\n  'percent',\n  'tenths',\n  'years',\n  'stars',\n] as const;"),
    ("""/**
 * Every setting, by key: `<group>.<name>`;""", """/**
 * A text of one field `field` (stage 10, part 11): trimmed, of `min` to `max` characters; `check` —
 * what is wrong in it, messages the panel shows as they are (`params.shown`).
 */
function oneTextSetting<const F extends string>(
  group: SettingGroup,
  field: F,
  defaultValue: string,
  limits: { min: number; max: number; check?: (text: string) => readonly string[] },
): SettingDefinition<Readonly<Record<F, string>>> {
  const text = z
    .string()
    .trim()
    .min(limits.min)
    .max(limits.max)
    .superRefine((value, context) => {
      for (const message of limits.check?.(value) ?? []) {
        context.addIssue({ code: 'custom', message, params: { shown: true } });
      }
    });
  return {
    group,
    schema: z.object({ [field]: text } as Record<F, typeof text>) as unknown as z.ZodType<
      Readonly<Record<F, string>>
    >,
    default: Object.freeze({ [field]: defaultValue } as Record<F, string>),
    input: { kind: 'texts', fields: [field], maxLength: limits.max },
  };
}

/** A time of the day of a setting, `HH:MM` (stage 10, part 11). */
const timeOfDayErrors = (text: string): string[] =>
  TimeOfDaySchema.safeParse(text).success ? [] : ['Время в формате ЧЧ:ММ, например 05:00'];

/** A time of the day, `HH:MM`, from 00:00 to 23:59. */
const timeSetting = (group: SettingGroup, defaultValue: string) =>
  oneTextSetting(group, 'time', defaultValue, { min: 5, max: 5, check: timeOfDayErrors });

/**
 * What a package tour includes besides the flight, the stay and the meal (stage 10, part 11: one
 * setting for the three texts that said it): `list` — the lines of the list of WhatsApp, a line
 * an item; `short` — the one line of the list of Instagram; `model` — what the model is told
 * (`includes`: «авиаперелёт, <model>, проживание»).
 */
export const PACKAGE_INCLUDES_FIELDS = ['list', 'short', 'model'] as const;
export type PackageIncludes = Readonly<Record<(typeof PACKAGE_INCLUDES_FIELDS)[number], string>>;
/** The longest text of a field of the package. */
export const PACKAGE_INCLUDES_MAX = 300;

function packageIncludesSetting(group: SettingGroup): SettingDefinition<PackageIncludes> {
  const text = z.string().trim().min(1).max(PACKAGE_INCLUDES_MAX);
  return {
    group,
    schema: z.object({ list: text, short: text, model: text }),
    // The owner, 2026-10-27 and 2026-10-28: «Состав пакета» of the site — a group transfer, the
    // medical insurance.
    default: Object.freeze({
      list: '🚗 групповой трансфер аэропорт–отель–аэропорт\\n➕ медицинская страховка',
      short: 'трансфер, медицинская страховка',
      model: 'трансфер аэропорт – отель – аэропорт, медицинская страховка',
    }),
    input: {
      kind: 'texts',
      fields: [...PACKAGE_INCLUDES_FIELDS],
      maxLength: PACKAGE_INCLUDES_MAX,
    },
  };
}

/** The words of the meal codes, the agency's (the list of the customer since stage 6, part 5g). */
const MEAL_WORDS_DEFAULT = `AI: всё включено
ALL INCLUSIVE: всё включено
UAI: ультра всё включено
ULTRA ALL INCLUSIVE: ультра всё включено
HB: полупансион (завтрак и ужин)
BB: питание на базе завтрака
FB: полный пансион (завтрак, обед и ужин)
RO: без питания
OB: без питания
ROOM ONLY: без питания`;

/** The cases the AI hands to a manager at once (the spec, section 7; AI_RULES before part 11). */
const MANDATORY_HANDOFF_DEFAULT = `группа от 6 человек
составной тур или несколько стран
отдельные авиабилеты
бизнес-класс
отмена, перенос, возврат по уже купленному туру`;

/** A line of the prices needs a word: a mark alone tells the customer nothing. */
const lineErrors = (text: string): string[] =>
  /[\\p{L}\\p{N}]/u.test(text) ? [] : ['В строке нужны слова, не только значок'];

/**
 * Every setting, by key: `<group>.<name>`;"""),
    ("""  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
""", """  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
  /*
   * Stage 10, part 11: the numbers and lists of the search moved from the code; the defaults are the
   * constants they were.
   */
  /** The city of the departure when the customer named none (the owner's answer 9). */
  'search.defaultDeparture': oneTextSetting('search', 'city', 'Бишкек', { min: 1, max: 60 }),
  /** The stars of a search when the customer named none: from this to 5 (part 5i: «сразу от 4*»). */
  'search.defaultStars': integerSetting('search', { min: 1, max: 5, unit: 'stars' }, 4),
  /** The score of the guests, out of 100, of the hotels «лучшие по отзывам» (part 5i: 8.0). */
  'search.preferredScore': integerSetting('search', { min: 50, max: 100, unit: 'tenths' }, 80),
  /** The reviews a rating needs to count (the owner, 2026-11-02). */
  'search.minReviews': integerSetting('search', { min: 0, max: 1000, unit: 'count' }, 20),
  /** Room only goes to the end while a meal costs at most this much more than the cheapest. */
  'search.mealNearPercent': integerSetting('search', { min: 0, max: 100, unit: 'percent' }, 10),
  /** A party this large (adults and children) gets the place of a family room in its list. */
  'search.familyPartyFrom': integerSetting('search', { min: 2, max: 10, unit: 'count' }, 4),
  /** The directions «куда смотрим?» names at most; more — no question (stage 10, part 4). */
  'search.directionsShown': integerSetting('search', { min: 2, max: 20, unit: 'count' }, 8),
  /** The price back before the New Year is told when it is this much cheaper than the list. */
  'search.beforeNewYearPercent': integerSetting('search', { min: 0, max: 90, unit: 'percent' }, 10),
  /** A child this old or older needs a bed of its own (stage 9, part 6). */
  'search.ownBedFromAge': integerSetting('search', { min: 0, max: 17, unit: 'years' }, 2),
  /** A flight there before this time is in the deep of the night (stage 9, part 6). */
  'search.nightFlightUntil': timeSetting('search', '05:00'),
  /**
   * The variants of one hotel the AI gets (`get_hotel_variants`, stage 6, part 5e); at most 16: the
   * turn's message lists 24 offers shown, the variants after a list of 8.
   */
  'search.hotelVariants': integerSetting('search', { min: 1, max: 16, unit: 'count' }, 12),
  /** A landing there at this time or later loses the first day of rest (stage 10, part 6). */
  'search.lateArrivalFrom': timeSetting('search', '20:00'),
  /** A take-off back before this time loses the last day of rest (stage 10, part 6). */
  'search.earlyDepartureUntil': timeSetting('search', '10:00'),
  /**
   * The names of the regions and resorts of the suppliers for the customer (stage 10, part 11:
   * «Алания» → «Аланья»): a pair a line, «как у поставщика = как клиенту»; names of suppliers that
   * lead to one name are one direction. Empty — the names of the suppliers.
   */
  'search.directionNames': oneTextSetting('search', 'names', '', {
    min: 0,
    max: 3_000,
    check: (text) => parseDirectionNames(text).errors,
  }),
"""),
    ("""  'ai.seasonNotes': seasonNotesSetting('ai'),
""", """  'ai.seasonNotes': seasonNotesSetting('ai'),
  /* Stage 10, part 11: the lists and texts of the AI moved from the code. */
  /** The cases the AI hands to a manager at once, a line each; empty — none (the rule is left out). */
  'ai.mandatoryHandoff': oneTextSetting('ai', 'cases', MANDATORY_HANDOFF_DEFAULT, {
    min: 0,
    max: 1_500,
    check: handoffCaseErrors,
  }),
  /** The words of the meal codes, «КОД: слова»: the list of the customer and the rules of the AI. */
  'ai.mealWords': oneTextSetting('ai', 'words', MEAL_WORDS_DEFAULT, {
    min: 1,
    max: 1_500,
    check: (text) => parseMealWords(text).errors,
  }),
  /** Failed turns in a row after which the conversation goes to a manager (spec, sections 7, 10). */
  'ai.failuresBeforeHandoff': integerSetting('ai', { min: 1, max: 10, unit: 'count' }, 2),
  /** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
  'ai.listPriceLine': oneTextSetting('ai', 'line', '💰 цены актуальны на момент просчёта', {
    min: 1,
    max: 150,
    check: lineErrors,
  }),
  /** What a package includes: the lines of the list, the line of Instagram, the model's words. */
  'ai.packageIncludes': packageIncludesSetting('ai'),
"""),
])

edit('apps/admin/src/i18n/ru.ts', [
    ("""        seasonNotes: {
          label: 'Сезоны и направления (справка для AI)',
          hint: 'AI читает этот текст, когда советует, куда и когда поехать. Обновляйте при смене сезона и рейсов.',
        },
""", """        seasonNotes: {
          label: 'Сезоны и направления (справка для AI)',
          hint: 'AI читает этот текст, когда советует, куда и когда поехать. Обновляйте при смене сезона и рейсов.',
        },
        mandatoryHandoff: {
          label: 'Сразу к менеджеру',
          hint: 'Случаи, в которых AI сразу передаёт диалог менеджеру, — строка на случай. Пусто — таких случаев нет, AI передаёт диалог по остальным правилам.',
        },
        mealWords: {
          label: 'Слова для кодов питания',
          hint: 'Как AI и список вариантов называют питание по коду поставщика: строка на код «КОД: слова», например «BB: питание на базе завтрака». Питание с кодом не из этого списка в списке вариантов остаётся как у поставщика.',
        },
        failuresBeforeHandoff: {
          label: 'Сбоев подряд до передачи менеджеру',
          hint: 'После стольких неудачных ходов AI подряд диалог переходит к менеджеру; до этого AI пробует ответить ещё раз.',
        },
        listPriceLine: {
          label: 'Строка о ценах в списке',
          hint: 'Последняя строка шапки списка вариантов. AI эту оговорку сам не повторяет.',
        },
        packageIncludes: {
          label: 'Что входит в пакет',
          hint: 'Что входит в пакетный тур кроме перелёта, проживания и питания: строки списка вариантов в WhatsApp (строка на пункт), короткая строка списка в Instagram и текст, которым AI отвечает, что входит в тур.',
        },
"""),
    ("""          hint: 'Для этих стран AI не спрашивает «куда смотрим?» по городам и курортам, а сразу присылает общий список по стране. Вопрос не задаётся и там, где направлений с вариантами на условия клиента больше восьми. Страны через запятую, как в каталоге поставщиков.',
        },
""", """          hint: 'Для этих стран AI не спрашивает «куда смотрим?» по городам и курортам, а сразу присылает общий список по стране. Вопрос не задаётся и там, где направлений с вариантами на условия клиента больше, чем AI называет в вопросе (по умолчанию восемь). Страны через запятую, как в каталоге поставщиков.',
        },
        defaultDeparture: {
          label: 'Город вылета по умолчанию',
          hint: 'Откуда AI ищет туры, если клиент не назвал город вылета. Это же название AI видит в правилах и в описании поиска.',
        },
        defaultStars: {
          label: 'Звёзды отеля по умолчанию',
          hint: 'Если клиент не назвал звёзды, AI ищет отели от стольких звёзд до пяти; если таких нет — любые. 4 — отели 4–5★.',
        },
        preferredScore: {
          label: 'Оценка «лучших по отзывам»',
          hint: 'С какой оценки гостей на Booking.com отель считается лучшим по отзывам и идёт в подборке первым, из 100: 80 — оценка 8,0 из 10.',
        },
        minReviews: {
          label: 'Отзывов для оценки',
          hint: 'Сколько отзывов нужно, чтобы оценка гостей учитывалась: отель с меньшим числом отзывов не показывается с оценкой и не идёт первым.',
        },
        mealNearPercent: {
          label: 'Порог «без питания — в конец»',
          hint: 'Если клиент питание не назвал, а вариант с питанием дороже самого дешёвого не больше чем на столько процентов, варианты без питания идут в конец подборки.',
        },
        familyPartyFrom: {
          label: 'Состав для семейного номера',
          hint: 'С какого числа человек (взрослые и дети вместе) подборка держит место для семейного номера.',
        },
        directionsShown: {
          label: 'Направлений в вопросе «куда смотрим?»',
          hint: 'Сколько направлений страны AI называет клиенту в вопросе, куда смотрим, — не больше этого. Если направлений больше, вопрос не задаётся: клиент сразу получает общий список по стране.',
        },
        beforeNewYearPercent: {
          label: '«Заметно дешевле до праздника»',
          hint: 'Для поездки на Новый год AI называет цену с возвращением до праздника, если она дешевле подборки хотя бы на столько процентов.',
        },
        ownBedFromAge: {
          label: 'Возраст для своего места ребёнку',
          hint: 'С какого возраста ребёнку нужно своё спальное место; младший спит в детской кроватке или с родителями.',
        },
        nightFlightUntil: {
          label: 'Ночной рейс — вылет до',
          hint: 'Вылет туда раньше этого времени — рейс глубокой ночью: для семьи с детьми это минус варианта.',
        },
        hotelVariants: {
          label: 'Вариантов номеров одного отеля',
          hint: 'Сколько вариантов номеров, размещения и питания одного отеля AI получает, когда клиент спрашивает о другом номере этого отеля.',
        },
        lateArrivalFrom: {
          label: 'Поздний прилёт — с',
          hint: 'Прилёт туда в это время или позже: первый день отдыха теряется, AI предупреждает клиента. По местному времени.',
        },
        earlyDepartureUntil: {
          label: 'Ранний вылет обратно — до',
          hint: 'Вылет обратно раньше этого времени: последний день отдыха теряется, AI предупреждает клиента. По местному времени.',
        },
        directionNames: {
          label: 'Свои названия направлений',
          hint: 'Как называть клиенту регионы и курорты поставщиков: строка на пару «как у поставщика = как клиенту», например «Phu Quoc = Фукуок». Если несколько названий поставщиков ведут к одному названию клиенту, это одно направление: его цены и отели объединяются. Пусто — названия как у поставщиков.',
        },
"""),
    ("""      dollars: '{{value}} $',
      days: '{{value}} дн.',
""", """      dollars: '{{value}} $',
      days: '{{value}} дн.',
      percent: '{{value}} %',
      tenths: '{{value}}/100',
      years: '{{value}} г.',
      stars: '{{value}}★',
"""),
    ("""      seasonNotes: {
        notes:
          'Сезоны, рейсы и что советовать в первую очередь — каждое направление с новой строки',
      },
""", """      seasonNotes: {
        notes:
          'Сезоны, рейсы и что советовать в первую очередь — каждое направление с новой строки',
      },
      defaultDeparture: {
        city: 'Город',
      },
      timeOfDay: 'Время, ЧЧ:ММ',
      directionNames: {
        names: 'Названия, по паре в строке: «как у поставщика = как клиенту»',
      },
      mandatoryHandoff: {
        cases: 'Случаи, по одному в строке',
      },
      mealWords: {
        words: 'Коды питания, по одному в строке: «КОД: слова»',
      },
      listPriceLine: {
        line: 'Строка',
      },
      packageIncludes: {
        list: 'Строки списка в WhatsApp, по пункту в строке',
        short: 'Одной строкой в списке Instagram',
        model: 'Для AI: что входит кроме перелёта и проживания',
      },
"""),
])

edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    ("""      label={
        settingKey === 'business.replyPromise' && (field === 'workHours' || field === 'offHours')
          ? t(`settings.edit.replyPromise.${field}`)
          : settingKey === 'storage.privacyOperator' &&
              (field === 'name' || field === 'address' || field === 'contact')
            ? t(`settings.edit.privacyOperator.${field}`)
            : settingKey === 'ai.stoppedDestinations' &&
                (field === 'countries' || field === 'reason')
              ? t(`settings.edit.stoppedDestinations.${field}`)
              : settingKey === 'ai.seasonNotes' && field === 'notes'
                ? t('settings.edit.seasonNotes.notes')
                : settingKey === 'search.fallbackDepartures' && field === 'cities'
                  ? t('settings.edit.fallbackDepartures.cities')
                  : settingKey === 'search.defaultMeals' && field === 'rules'
                    ? t('settings.edit.defaultMeals.rules')
                    : settingKey === 'search.noDirectionCountries' && field === 'countries'
                      ? t('settings.edit.noDirectionCountries.countries')
                      : field
      }
      description={t('settings.edit.textHint', { max: input.maxLength })}
      rows={settingKey === 'ai.seasonNotes' ? 9 : settingKey === 'search.defaultMeals' ? 5 : 3}""",
     """      label={textFieldLabel(settingKey, field, t)}
      description={t('settings.edit.textHint', { max: input.maxLength })}
      rows={TEXT_ROWS[settingKey] ?? 3}"""),
    ("""/** A text for each field of the setting, with how many characters it may have. */
function TextsField({""", """/** The lines of the field of a text, by the setting; 3 for another. */
const TEXT_ROWS: Partial<Record<SettingKey, number>> = {
  'ai.seasonNotes': 9,
  'search.defaultMeals': 5,
  // Stage 10, part 11.
  'ai.mealWords': 10,
  'search.directionNames': 6,
  'ai.mandatoryHandoff': 5,
  'search.defaultDeparture': 1,
  'search.nightFlightUntil': 1,
  'search.lateArrivalFrom': 1,
  'search.earlyDepartureUntil': 1,
  'ai.listPriceLine': 1,
};

/** The label of a field of a text of the setting; the field's name for one the panel has no words of. */
function textFieldLabel(settingKey: SettingKey, field: string, t: TFunction): string {
  switch (`${settingKey}:${field}`) {
    case 'business.replyPromise:workHours':
      return t('settings.edit.replyPromise.workHours');
    case 'business.replyPromise:offHours':
      return t('settings.edit.replyPromise.offHours');
    case 'storage.privacyOperator:name':
      return t('settings.edit.privacyOperator.name');
    case 'storage.privacyOperator:address':
      return t('settings.edit.privacyOperator.address');
    case 'storage.privacyOperator:contact':
      return t('settings.edit.privacyOperator.contact');
    case 'ai.stoppedDestinations:countries':
      return t('settings.edit.stoppedDestinations.countries');
    case 'ai.stoppedDestinations:reason':
      return t('settings.edit.stoppedDestinations.reason');
    case 'ai.seasonNotes:notes':
      return t('settings.edit.seasonNotes.notes');
    case 'search.fallbackDepartures:cities':
      return t('settings.edit.fallbackDepartures.cities');
    case 'search.defaultMeals:rules':
      return t('settings.edit.defaultMeals.rules');
    case 'search.noDirectionCountries:countries':
      return t('settings.edit.noDirectionCountries.countries');
    case 'search.defaultDeparture:city':
      return t('settings.edit.defaultDeparture.city');
    case 'search.nightFlightUntil:time':
    case 'search.lateArrivalFrom:time':
    case 'search.earlyDepartureUntil:time':
      return t('settings.edit.timeOfDay');
    case 'search.directionNames:names':
      return t('settings.edit.directionNames.names');
    case 'ai.mandatoryHandoff:cases':
      return t('settings.edit.mandatoryHandoff.cases');
    case 'ai.mealWords:words':
      return t('settings.edit.mealWords.words');
    case 'ai.listPriceLine:line':
      return t('settings.edit.listPriceLine.line');
    case 'ai.packageIncludes:list':
      return t('settings.edit.packageIncludes.list');
    case 'ai.packageIncludes:short':
      return t('settings.edit.packageIncludes.short');
    case 'ai.packageIncludes:model':
      return t('settings.edit.packageIncludes.model');
    default:
      return field;
  }
}

/** A text for each field of the setting, with how many characters it may have. */
function TextsField({"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Закрепить умолчания и поля новых настроек в тесте реестра**

Тест реестра (`settings.spec.ts`) сверяет умолчание и поле ввода каждой настройки: новые ключи добавляются в оба списка, прежние строки не меняются.

```bash
python3 - <<'PY2'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/settings.spec.ts', [
    ("      'ai.seasonNotes': { notes: SEASON_NOTES },\n",
     """      'ai.seasonNotes': { notes: SEASON_NOTES },
      'ai.mandatoryHandoff': {
        cases:
          'группа от 6 человек\\nсоставной тур или несколько стран\\nотдельные авиабилеты\\nбизнес-класс\\nотмена, перенос, возврат по уже купленному туру',
      },
      'ai.mealWords': {
        words:
          'AI: всё включено\\nALL INCLUSIVE: всё включено\\nUAI: ультра всё включено\\nULTRA ALL INCLUSIVE: ультра всё включено\\nHB: полупансион (завтрак и ужин)\\nBB: питание на базе завтрака\\nFB: полный пансион (завтрак, обед и ужин)\\nRO: без питания\\nOB: без питания\\nROOM ONLY: без питания',
      },
      'ai.failuresBeforeHandoff': 2,
      'ai.listPriceLine': { line: '💰 цены актуальны на момент просчёта' },
      'ai.packageIncludes': {
        list: '🚗 групповой трансфер аэропорт–отель–аэропорт\\n➕ медицинская страховка',
        short: 'трансфер, медицинская страховка',
        model: 'трансфер аэропорт – отель – аэропорт, медицинская страховка',
      },
"""),
    ("""          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
      },
      'hotels.kompasPages': true,
""", """          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
      },
      'search.defaultDeparture': { city: 'Бишкек' },
      'search.defaultStars': 4,
      'search.preferredScore': 80,
      'search.minReviews': 20,
      'search.mealNearPercent': 10,
      'search.familyPartyFrom': 4,
      'search.directionsShown': 8,
      'search.beforeNewYearPercent': 10,
      'search.ownBedFromAge': 2,
      'search.nightFlightUntil': { time: '05:00' },
      'search.hotelVariants': 12,
      'search.lateArrivalFrom': { time: '20:00' },
      'search.earlyDepartureUntil': { time: '10:00' },
      'search.directionNames': { names: '' },
      'hotels.kompasPages': true,
"""),
    ("      'ai.seasonNotes': { kind: 'texts', fields: ['notes'], maxLength: 1500 },\n",
     """      'ai.seasonNotes': { kind: 'texts', fields: ['notes'], maxLength: 1500 },
      'ai.mandatoryHandoff': { kind: 'texts', fields: ['cases'], maxLength: 1500 },
      'ai.mealWords': { kind: 'texts', fields: ['words'], maxLength: 1500 },
      'ai.failuresBeforeHandoff': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'ai.listPriceLine': { kind: 'texts', fields: ['line'], maxLength: 150 },
      'ai.packageIncludes': {
        kind: 'texts',
        fields: ['list', 'short', 'model'],
        maxLength: 300,
      },
"""),
    ("      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },\n",
     """      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },
      'search.defaultDeparture': { kind: 'texts', fields: ['city'], maxLength: 60 },
      'search.defaultStars': { kind: 'integer', min: 1, max: 5, unit: 'stars' },
      'search.preferredScore': { kind: 'integer', min: 50, max: 100, unit: 'tenths' },
      'search.minReviews': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'search.mealNearPercent': { kind: 'integer', min: 0, max: 100, unit: 'percent' },
      'search.familyPartyFrom': { kind: 'integer', min: 2, max: 10, unit: 'count' },
      'search.directionsShown': { kind: 'integer', min: 2, max: 20, unit: 'count' },
      'search.beforeNewYearPercent': { kind: 'integer', min: 0, max: 90, unit: 'percent' },
      'search.ownBedFromAge': { kind: 'integer', min: 0, max: 17, unit: 'years' },
      'search.nightFlightUntil': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.hotelVariants': { kind: 'integer', min: 1, max: 16, unit: 'count' },
      'search.lateArrivalFrom': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.earlyDepartureUntil': { kind: 'texts', fields: ['time'], maxLength: 5 },
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
"""),
])
print('edited')
PY2
```

Expected: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run packages/contracts/src/setting-lines.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/settings-api.spec.ts apps/admin/src/settings 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8`

Expected: `types-ok`, PASS.

- [ ] **Step 4: Коммит**

```bash
git add packages/contracts/src apps/admin/src
git commit -q -m "feat(settings): the numbers and lists of the search and the AI as settings with the defaults of the constants

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Правила, описания инструментов, список клиенту и сбои хода — из настроек

**Files:**
- Create: `apps/api/src/settings/setting-value.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/flight-days.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/ai/ai-replies.ts`, `apps/api/src/search/suitable-variant.ts`, `apps/api/src/search/ai-scope.ts`, `apps/api/test/ai-turns.int-spec.ts`

- [ ] **Step 1: Чтение настройки, правила, инструменты, список, тесты**

Создайте `apps/api/src/settings/setting-value.ts`:

```ts
import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import type { SettingsService } from './settings.service.js';

/**
 * A value of the setting `key` as its schema reads it; a value not of its form (a stub of a test, a
 * value an older release stored) — its default (stage 10, part 11: the numbers and the texts the
 * code had are read so, and a wrong one never reaches the search or the AI).
 */
export function valueOr<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  const setting = settingDefinition(key);
  const parsed = setting.schema.safeParse(value);
  return (parsed.success ? parsed.data : setting.default) as SettingValue<K>;
}

/** The value of the setting `key` now (SettingsService), or its default (valueOr). */
export async function settingOf<K extends SettingKey>(
  settings: Pick<SettingsService, 'get'>,
  key: K,
): Promise<SettingValue<K>> {
  return valueOr(key, await settings.get(key));
}
```

Создайте `apps/api/src/ai/settings-in-texts.spec.ts`:

```ts
import { createHash } from 'node:crypto';
import { type OfferChoice, type SettingKey, settingDefinition } from '@amin/contracts';
import type { FunctionTool } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { valueOr } from '../settings/setting-value.js';
import { AI_RULES, aiRules, DEFAULT_RULE_VALUES, ruleValues } from './ai-context.js';
import {
  definitionsWith,
  PACKAGE_INCLUDES,
  packageIncludesForAi,
  starsFrom,
  starsWords,
} from './ai-tools.js';
import { lostDaysForAi, type OfferFlightsOf } from './flight-days.js';
import {
  choiceLine,
  type ListedOffer,
  listTextsOf,
  mealWords,
  offerList,
  PACKAGE_LINES,
  PRICE_LINE,
} from './offer-list.js';

/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>>) => ({
  get: <K extends SettingKey>(key: K) =>
    Promise.resolve(
      (Object.hasOwn(values, key) ? values[key] : settingDefinition(key).default) as never,
    ),
});

/** The words of the meal codes in the rules before stage 10, part 11, and since (the dictionary). */
const MEALS_BEFORE =
  'Питание по его коду называй словами (AI — всё включено, UAI — ультра всё включено, HB — завтрак и ужин, BB — завтраки, RO — без питания)';
const MEALS_NOW =
  'Питание по его коду называй словами (AI — всё включено, UAI — ультра всё включено, HB — полупансион (завтрак и ужин), BB — питание на базе завтрака, FB — полный пансион (завтрак, обед и ужин), RO — без питания, OB — без питания)';

const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'sea',
  index: 1,
  hotelName: 'SEA STAR',
  stars: 4,
  resortName: 'ALANIA',
  room: 'Standard Room',
  meal: 'BB',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_000,
  currency: 'USD',
  raw: { checkOut: '2026-12-27' },
  ...extra,
});

const TEXTS = listTextsOf({
  priceLine: { line: '💵 цены на сегодня' },
  packageIncludes: {
    list: '🚌 трансфер\n🩺 страховка\n🎁 подарок',
    short: 'трансфер, подарок',
    model: 'x',
  },
  mealWords: { words: 'BB: завтраки' },
  ownBedFromAge: 1,
  directionNames: { names: 'Alania = Аланья' },
});

describe('the rules and the texts by the settings (stage 10, part 11)', () => {
  it('keeps the rules of before at the defaults, but the words of the meal codes of the one dictionary', () => {
    expect(aiRules(DEFAULT_RULE_VALUES)).toBe(AI_RULES);
    expect(AI_RULES).toContain(MEALS_NOW);
    expect(
      createHash('sha256').update(AI_RULES.replace(MEALS_NOW, MEALS_BEFORE)).digest('hex'),
    ).toBe('44fe45f149cde5870746648d7bf891c2790501214d82bff5b1481ed744e4449e');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
    const rules = aiRules(
      await ruleValues(
        settingsOf({
          'search.defaultDeparture': { city: 'Алматы' },
          'ai.listPriceLine': { line: '💵 цены на сегодня' },
          'ai.mealWords': { words: 'BB: завтраки\nALL INCLUSIVE: всё включено' },
          'ai.mandatoryHandoff': { cases: 'группа от 10 человек;\nкруиз' },
        }),
      ),
    );
    expect(rules).toContain('ночи не названы — 6–8, город вылета — Алматы, если не назван другой.');
    expect(rules).toContain('Строку «цены на сегодня» система пишет в каждом списке вариантов');
    expect(rules).toContain('Питание по его коду называй словами (BB — завтраки): это не вопрос');
    expect(rules).toContain('\n- Сразу передавай менеджеру: группа от 10 человек; круиз.\n');
    expect(rules).not.toContain('Бишкек');

    const none = aiRules({ ...DEFAULT_RULE_VALUES, handoff: '' });
    expect(none).not.toContain('Сразу передавай менеджеру');
    expect(none.split('\n')).toHaveLength(AI_RULES.split('\n').length - 1);
    // A value not of the form of the setting is its default.
    expect(await ruleValues(settingsOf({ 'search.defaultDeparture': 7 }))).toEqual(
      DEFAULT_RULE_VALUES,
    );
    expect(valueOr('search.hotelVariants', 0)).toBe(12);
  });

  it('gives the tools as they are at the defaults, and with the city and the stars of the settings', () => {
    const tools = [
      {
        type: 'function',
        name: 'search_tours',
        description: 'stars — пустой список: 4–5★ (так подбирает турфирма)',
        parameters: { departure: { description: 'Город вылета; null — Бишкек' } },
        strict: true,
      },
    ] as unknown as readonly FunctionTool[];

    expect(definitionsWith(tools, 'Бишкек', 4)).toBe(tools);
    const changed = JSON.stringify(definitionsWith(tools, 'Ош "$&"', 5));
    expect(changed).toContain('null — Ош \\"$&\\"');
    expect(changed).toContain('пустой список: 5★ (так');
    expect(changed).not.toContain('Бишкек');
    expect(starsFrom(4)).toEqual([4, 5]);
    expect(starsFrom(5)).toEqual([5]);
    expect(starsFrom(1)).toEqual([1, 2, 3, 4, 5]);
    expect([starsWords(4), starsWords(3), starsWords(5)]).toEqual(['4–5★', '3–5★', '5★']);
  });

  it('tells the model what the package includes by the setting', () => {
    expect(PACKAGE_INCLUDES).toBe(
      'авиаперелёт, трансфер аэропорт – отель – аэропорт, медицинская страховка, проживание',
    );
    expect(packageIncludesForAi({ list: 'a', short: 'b', model: 'трансфер, экскурсия' })).toBe(
      'авиаперелёт, трансфер, экскурсия, проживание',
    );
  });

  it('writes the list of the customer with the line of the prices, the package, the meal words and the names of the settings', () => {
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
    expect(PACKAGE_LINES).toEqual([
      '🚗 групповой трансфер аэропорт–отель–аэропорт',
      '➕ медицинская страховка',
    ]);
    const input = {
      kind: 'hotels' as const,
      offers: [offer()],
      links: new Map<string, string | null>(),
      place: 'Турция',
      departure: 'Бишкек',
      texts: TEXTS,
    };
    expect(offerList(input)?.text).toBe(
      [
        '20.12.2026-27.12.2026',
        'Турция из Бишкека',
        'В стоимость входит:',
        '✈️ авиаперелёт',
        '🚌 трансфер',
        '🩺 страховка',
        '🎁 подарок',
        '🍽️ завтраки',
        '📆 8 дней / 7 ночей',
        '👫 2 взрослых',
        '💵 цены на сегодня',
        '',
        '№1 Sea Star 4* (Аланья)',
        'BB    Standard Room',
        '1 000 USD',
      ].join('\n'),
    );
    const instagram = offerList({ ...input, channel: 'instagram' })!.text;
    expect(instagram).toContain('№1 Sea Star 4★ — Аланья');
    expect(instagram).toContain('20.12, 7 ночей, завтраки, Standard Room');
    expect(instagram).toContain(
      'В стоимость входит: авиаперелёт, трансфер, подарок. 💵 цены на сегодня',
    );
    expect(mealWords('bb', TEXTS.meals)).toBe('завтраки');
    expect(mealWords('HB', TEXTS.meals)).toBe('питание HB');
  });

  it('counts the beds of the children from the age of the setting', () => {
    const family = offer({ adults: 2, childrenAges: [1, 5], price: 1_200 });
    const choice: OfferChoice = {
      why: [],
      childBed: 'yes',
      familyRoom: null,
      minuses: [],
      cheaper: null,
      variants: 3,
    };
    expect(choiceLine(family, choice)).toBe('👪 у ребёнка своё спальное место');
    expect(choiceLine(family, choice, TEXTS.ownBedFrom)).toBe(
      '👪 у каждого ребёнка своё спальное место',
    );
  });

  it('counts the days of rest lost by the times of the settings', () => {
    const leg = (date: string, departs: string, lands: string) => ({
      date,
      number: 'EV 1',
      airline: 'Eval Air',
      aircraft: null,
      departure: { town: 'A', airport: null, code: null, terminal: null, time: departs },
      arrival: { town: 'B', airport: null, code: null, terminal: null, time: lands },
      arrivalDayShift: 0,
      seats: 'yes' as const,
      baggageKg: 20,
      handBaggageKg: null,
    });
    const flights: OfferFlightsOf = {
      there: [leg('2026-12-31', '17:35', '23:55')],
      back: [leg('2027-01-07', '08:00', '13:10')],
    };
    const trip = { checkIn: '2026-12-31', checkOut: '2027-01-07' };
    expect(lostDaysForAi(flights, trip)).toContain('первый день отдыха теряется');
    expect(lostDaysForAi(flights, trip, { lateFrom: '23:59', earlyUntil: '07:00' })).toBeNull();
    expect(lostDaysForAi(flights, trip, { lateFrom: '23:59', earlyUntil: '09:00' })).toContain(
      'Вылет обратно в 08:00',
    );
  });
});
```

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

def edit_all(path, old, new, count):
    file = Path(path)
    text = file.read_text()
    if text.count(old) != count:
        raise SystemExit(f'{path}: {text.count(old)} places, not {count}, for: {old[:60]}')
    file.write_text(text.replace(old, new))

# The rules of the code with the values of the settings.
edit('apps/api/src/ai/ai-context.ts', [
    ("import { Inject, Injectable, Optional } from '@nestjs/common';\n",
     "import { handoffCases, parseMealWords, SETTINGS } from '@amin/contracts';\nimport { Inject, Injectable, Optional } from '@nestjs/common';\n"),
    ("import { SettingsService } from '../settings/settings.service.js';\n",
     "import { settingOf } from '../settings/setting-value.js';\nimport { SettingsService } from '../settings/settings.service.js';\n"),
    ("""/**
 * The rules of every turn that no edit of a prompt may drop""", """/** What the rules of the code take from the settings (stage 10, part 11). */
export interface RuleValues {
  /** `search.defaultDeparture`: the city of a search when the customer named none. */
  departure: string;
  /** `ai.listPriceLine`: the line of the prices every list has; the rules name its words. */
  priceLine: string;
  /** `ai.mealWords`: the words of the meal codes. */
  mealWords: string;
  /** `ai.mandatoryHandoff`: the cases the AI hands to a manager at once; none — the rule goes. */
  handoff: string;
}

/** The values of the rules by the defaults of the settings: the rules of before stage 10, part 11. */
export const DEFAULT_RULE_VALUES: RuleValues = Object.freeze({
  departure: SETTINGS['search.defaultDeparture'].default.city,
  priceLine: SETTINGS['ai.listPriceLine'].default.line,
  mealWords: SETTINGS['ai.mealWords'].default.words,
  handoff: SETTINGS['ai.mandatoryHandoff'].default.cases,
});

/** The values of the rules now: the settings (a value not of the form of one — its default). */
export async function ruleValues(settings: Pick<SettingsService, 'get'>): Promise<RuleValues> {
  const [departure, priceLine, mealWords, handoff] = await Promise.all([
    settingOf(settings, 'search.defaultDeparture'),
    settingOf(settings, 'ai.listPriceLine'),
    settingOf(settings, 'ai.mealWords'),
    settingOf(settings, 'ai.mandatoryHandoff'),
  ]);
  return {
    departure: departure.city,
    priceLine: priceLine.line,
    mealWords: mealWords.words,
    handoff: handoff.cases,
  };
}

/** «AI — всё включено, UAI — …»: the codes of one word of the dictionary of the meals, in its order. */
function mealCodesWords(text: string): string {
  return parseMealWords(text)
    .words.filter((one) => !one.code.includes(' '))
    .map((one) => `${one.code} — ${one.words}`)
    .join(', ');
}

/**
 * The rules of every turn that no edit of a prompt may drop"""),
    ("""export const AI_RULES = `Правила, которые действуют всегда:
""", """export function aiRules(values: RuleValues): string {
  // The words of the line of the prices, without its mark (💰).
  const price = values.priceLine.replace(/^[^\\p{L}\\p{N}]+/u, '');
  const meals = mealCodesWords(values.mealWords);
  const cases = handoffCases(values.handoff);
  const handoff = cases.length === 0 ? '' : `\\n- Сразу передавай менеджеру: ${cases.join('; ')}.`;
  return `Правила, которые действуют всегда:
"""),
    ("Строку «цены актуальны на момент просчёта» система пишет", "Строку «${price}» система пишет"),
    ("ночи не названы — 6–8, город вылета — Бишкек, если не назван другой.",
     "ночи не названы — 6–8, город вылета — ${values.departure}, если не назван другой."),
    ("Питание по его коду называй словами (AI — всё включено, UAI — ультра всё включено, HB — завтрак и ужин, BB — завтраки, RO — без питания): это не вопрос для менеджера.",
     "Питание по его коду называй словами${meals === '' ? '' : ` (${meals})`}: это не вопрос для менеджера."),
    ("""коротко скажи, что менеджер скоро ответит здесь.
- Сразу передавай менеджеру: группа от 6 человек; составной тур или несколько стран; отдельные авиабилеты; бизнес-класс; отмена, перенос, возврат по уже купленному туру.
""", """коротко скажи, что менеджер скоро ответит здесь.${handoff}
"""),
    ("""- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
""", """- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).`;
}

/** The rules by the defaults of the settings (the turns without the settings: tests, `ai-eval`). */
export const AI_RULES = aiRules(DEFAULT_RULE_VALUES);
"""),
    ("""  undeliveredList?: number | null;
  /** Now: the date of the turn's message. */""", """  undeliveredList?: number | null;
  /** The rules of the code with the values of the settings (aiRules); none — AI_RULES. */
  rules?: string;
  /** Now: the date of the turn's message. */"""),
    ("    instructions: [...system, AI_RULES].join('\\n\\n'),", "    instructions: [...system, source.rules ?? AI_RULES].join('\\n\\n'),"),
    ("    const [history, prompts, offers, stopped, latest] = await Promise.all([",
     "    const [history, prompts, offers, stopped, latest, rules] = await Promise.all(["),
    ("""        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(LIST_DELIVERY_MESSAGES),
    ]);
""", """        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(LIST_DELIVERY_MESSAGES),
      // The rules with the values of the settings (stage 10, part 11).
      this.settings === undefined ? undefined : ruleValues(this.settings).then(aiRules),
    ]);
"""),
    ("""      undeliveredList: undeliveredList(latest),
      now: options.now ?? new Date(),""", """      undeliveredList: undeliveredList(latest),
      ...(rules === undefined ? {} : { rules }),
      now: options.now ?? new Date(),"""),
])

# The flights that lose a day of rest: the times of the settings.
edit('apps/api/src/ai/flight-days.ts', [
    ("import type { FlightLeg, OfferContentsResponse } from '@amin/contracts';\n",
     "import { type FlightLeg, type OfferContentsResponse, SETTINGS } from '@amin/contracts';\n"),
    ("""/** A landing there at this time or later: the day it lands on is no day of rest. */
export const LATE_ARRIVAL_FROM = '20:00';
/** A take-off back before this time: the day it takes off on is no day of rest. */
export const EARLY_DEPARTURE_BEFORE = '10:00';
""", """/** A landing there at this time or later: the day it lands on is no day of rest. */
export const LATE_ARRIVAL_FROM = SETTINGS['search.lateArrivalFrom'].default.time;
/** A take-off back before this time: the day it takes off on is no day of rest. */
export const EARLY_DEPARTURE_BEFORE = SETTINGS['search.earlyDepartureUntil'].default.time;

/**
 * The times that lose a day (stage 10, part 11: `search.lateArrivalFrom`,
 * `search.earlyDepartureUntil`), `HH:MM`.
 */
export interface FlightLimits {
  lateFrom: string;
  earlyUntil: string;
}
/** The times of the defaults of the settings. */
export const DEFAULT_FLIGHT_LIMITS: FlightLimits = Object.freeze({
  lateFrom: LATE_ARRIVAL_FROM,
  earlyUntil: EARLY_DEPARTURE_BEFORE,
});
"""),
    ("""const landsLate = (landing: Landing): boolean =>
  landing.time !== null && (landing.dayShift > 0 || landing.time >= LATE_ARRIVAL_FROM);

const leavesEarly = (takeOff: TakeOff): boolean =>
  takeOff.time !== null && takeOff.time < EARLY_DEPARTURE_BEFORE;
""", """const landsLate = (landing: Landing, limits: FlightLimits): boolean =>
  landing.time !== null && (landing.dayShift > 0 || landing.time >= limits.lateFrom);

const leavesEarly = (takeOff: TakeOff, limits: FlightLimits): boolean =>
  takeOff.time !== null && takeOff.time < limits.earlyUntil;
"""),
    ("function daysOf(landing: Landing, takeOff: TakeOff): { rest: number; trip: number } | null {",
     "function daysOf(\n  landing: Landing,\n  takeOff: TakeOff,\n  limits: FlightLimits,\n): { rest: number; trip: number } | null {"),
    ("""  const first = landing.time >= LATE_ARRIVAL_FROM ? addDays(landing.date, 1) : landing.date;
  const last = leavesEarly(takeOff) ? addDays(takeOff.date, -1) : takeOff.date;""",
     """  const first = landing.time >= limits.lateFrom ? addDays(landing.date, 1) : landing.date;
  const last = leavesEarly(takeOff, limits) ? addDays(takeOff.date, -1) : takeOff.date;"""),
    ("""  trip: { checkIn: string; checkOut: string | null },
): FlightDays | null {""", """  trip: { checkIn: string; checkOut: string | null },
  limits: FlightLimits = DEFAULT_FLIGHT_LIMITS,
): FlightDays | null {"""),
    ("""  const firstLost = landings.length > 0 && landings.every(landsLate);
  const firstOnTheWay =
    firstLost && landings.every((one) => one.dayShift > 0 && (one.time ?? '') < LATE_ARRIVAL_FROM);
  const lastLost = takeOffs.length > 0 && takeOffs.every(leavesEarly);""",
     """  const firstLost = landings.length > 0 && landings.every((one) => landsLate(one, limits));
  const firstOnTheWay =
    firstLost && landings.every((one) => one.dayShift > 0 && (one.time ?? '') < limits.lateFrom);
  const lastLost = takeOffs.length > 0 && takeOffs.every((one) => leavesEarly(one, limits));"""),
    ("    takeOffs.map((takeOff) => daysOf(landing, takeOff)),", "    takeOffs.map((takeOff) => daysOf(landing, takeOff, limits)),"),
    ("""export function lostDaysForAi(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
): string | null {
  const days = flightDaysOf(flights, trip);""", """export function lostDaysForAi(
  flights: OfferFlightsOf,
  trip: { checkIn: string; checkOut: string | null },
  limits: FlightLimits = DEFAULT_FLIGHT_LIMITS,
): string | null {
  const days = flightDaysOf(flights, trip, limits);"""),
])

# A bed of its own and the flight of the night: the defaults of the settings.
edit('apps/api/src/search/suitable-variant.ts', [
    ("import type { ChildBed, OfferChoiceMinus, OfferChoiceReason } from '@amin/contracts';\n",
     "import {\n  type ChildBed,\n  type OfferChoiceMinus,\n  type OfferChoiceReason,\n  SETTINGS,\n} from '@amin/contracts';\n"),
    ("export const OWN_BED_FROM_AGE = 2;", "export const OWN_BED_FROM_AGE = SETTINGS['search.ownBedFromAge'].default;"),
    ("export const NIGHT_FLIGHT_UNTIL = '05:00';", "export const NIGHT_FLIGHT_UNTIL = SETTINGS['search.nightFlightUntil'].default.time;"),
    ("""export interface VariantParty {
  adults: number;
  childrenAges: readonly number[];
}""", """export interface VariantParty {
  adults: number;
  childrenAges: readonly number[];
  /** A child this old or older needs a bed of its own (`search.ownBedFromAge`); none — OWN_BED_FROM_AGE. */
  ownBedFrom?: number;
  /** A flight there before this time is of the night (`search.nightFlightUntil`); none — NIGHT_FLIGHT_UNTIL. */
  nightUntil?: string;
}"""),
    ("""export function childBedOf(
  placement: string | null | undefined,
  childrenAges: readonly number[],
): ChildBed {
  const infants = childrenAges.filter((age) => age < OWN_BED_FROM_AGE).length;""",
     """export function childBedOf(
  placement: string | null | undefined,
  childrenAges: readonly number[],
  ownBedFrom = OWN_BED_FROM_AGE,
): ChildBed {
  const infants = childrenAges.filter((age) => age < ownBedFrom).length;"""),
    ("""  const bedNeeded = party.childrenAges.some((age) => age >= OWN_BED_FROM_AGE);
  const bedOf = (variant: T): ChildBed => childBedOf(variant.placement, party.childrenAges);""",
     """  const ownBedFrom = party.ownBedFrom ?? OWN_BED_FROM_AGE;
  const bedNeeded = party.childrenAges.some((age) => age >= ownBedFrom);
  const bedOf = (variant: T): ChildBed =>
    childBedOf(variant.placement, party.childrenAges, ownBedFrom);"""),
    ("""export function nightFlight(times: readonly string[] | undefined): boolean {
  return (
    times !== undefined && times.length > 0 && times.every((time) => time < NIGHT_FLIGHT_UNTIL)
  );
}""", """export function nightFlight(
  times: readonly string[] | undefined,
  until: string = NIGHT_FLIGHT_UNTIL,
): boolean {
  return times !== undefined && times.length > 0 && times.every((time) => time < until);
}"""),
])

# The name of a place for the customer (`search.directionNames`): the list and the scope read it.
edit('apps/api/src/search/ai-scope.ts', [
    ("import {\n  MEAL_CLASSES,\n", "import {\n  type DirectionName,\n  MEAL_CLASSES,\n"),
    ("""  return a.some((key, at) => key !== '' && key === b[at]);
}
""", """  return a.some((key, at) => key !== '' && key === b[at]);
}

/**
 * The name of the place `name` of a supplier for the customer (stage 10, part 11:
 * `search.directionNames`): the customer's of the first pair whose name of the supplier is it
 * (namesAgree: «ALANIA» is «Alania»); undefined — none.
 */
export function customerPlaceName(
  names: readonly DirectionName[],
  name: string,
): string | undefined {
  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}
"""),
])

# The list of the customer: the texts of the settings.
edit('apps/api/src/ai/offer-list.ts', [
    ("import type { OfferChoice } from '@amin/contracts';\n",
     """import {
  type DirectionName,
  type OfferChoice,
  type PackageIncludes,
  parseDirectionNames,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';
"""),
    ("import { readOfferRaw } from '../search/offer-details.js';\n",
     "import { customerPlaceName } from '../search/ai-scope.js';\nimport { readOfferRaw } from '../search/offer-details.js';\n"),
    ("""  beachLines?: Readonly<Record<string, number>>;
}

/** The most bytes of UTF-8""", """  beachLines?: Readonly<Record<string, number>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
  texts?: ListTexts;
}

/** What of the list the settings say (stage 10, part 11). */
export interface ListTexts {
  /** `ai.listPriceLine`: the line of the prices. */
  priceLine: string;
  /** `ai.packageIncludes.list`: what the package includes, a line an item. */
  packageLines: readonly string[];
  /** `ai.packageIncludes.short`: the same in one line (Instagram). */
  packageShort: string;
  /** `ai.mealWords`: the words of the meal codes, by the code. */
  meals: ReadonlyMap<string, string>;
  /** `search.ownBedFromAge`: a child this old or older needs a bed of its own. */
  ownBedFrom: number;
  /** `search.directionNames`: the names of the places for the customer. */
  placeNames: readonly DirectionName[];
}

/** The texts of the list from the values of the settings. */
export function listTextsOf(values: {
  priceLine: { line: string };
  packageIncludes: PackageIncludes;
  mealWords: { words: string };
  ownBedFromAge: number;
  directionNames: { names: string };
}): ListTexts {
  return {
    priceLine: values.priceLine.line,
    packageLines: values.packageIncludes.list
      .split('\\n')
      .map((line) => line.trim())
      .filter((line) => line !== ''),
    packageShort: values.packageIncludes.short,
    meals: new Map(
      parseMealWords(values.mealWords.words).words.map((one) => [one.code, one.words]),
    ),
    ownBedFrom: values.ownBedFromAge,
    placeNames: parseDirectionNames(values.directionNames.names).names,
  };
}

/** The texts of the list by the defaults of the settings: the list of before stage 10, part 11. */
export const DEFAULT_LIST_TEXTS: ListTexts = listTextsOf({
  priceLine: SETTINGS['ai.listPriceLine'].default,
  packageIncludes: SETTINGS['ai.packageIncludes'].default,
  mealWords: SETTINGS['ai.mealWords'].default,
  ownBedFromAge: SETTINGS['search.ownBedFromAge'].default,
  directionNames: SETTINGS['search.directionNames'].default,
});

/** The most bytes of UTF-8"""),
    ("""/** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
export const PRICE_LINE = '💰 цены актуальны на момент просчёта';
/**
 * What a package of both suppliers includes besides the flight and the meal (the owner, 2026-10-27
 * and 2026-10-28: «Состав пакета» of the site — a group transfer, the medical insurance).
 */
export const PACKAGE_LINES: readonly string[] = [
  '🚗 групповой трансфер аэропорт–отель–аэропорт',
  '➕ медицинская страховка',
];
""", """/** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
export const PRICE_LINE = DEFAULT_LIST_TEXTS.priceLine;
/**
 * What a package of both suppliers includes besides the flight and the meal (the owner, 2026-10-27
 * and 2026-10-28: «Состав пакета» of the site — a group transfer, the medical insurance).
 */
export const PACKAGE_LINES: readonly string[] = DEFAULT_LIST_TEXTS.packageLines;
"""),
    ("""/** The meals by their codes, in the words of the agency (`BB` — «питание на базе завтрака»). */
const MEAL_WORDS: Record<string, string> = {
  RO: 'без питания',
  OB: 'без питания',
  'ROOM ONLY': 'без питания',
  BB: 'питание на базе завтрака',
  HB: 'полупансион (завтрак и ужин)',
  FB: 'полный пансион (завтрак, обед и ужин)',
  AI: 'всё включено',
  'ALL INCLUSIVE': 'всё включено',
  UAI: 'ультра всё включено',
  'ULTRA ALL INCLUSIVE': 'ультра всё включено',
};

/** A meal of the supplier in words; an unknown one as the supplier writes it. */
export function mealWords(meal: string): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\\+/g, '').trim();
  return MEAL_WORDS[code] ?? `питание ${supplierCase(said)}`;
}""", """/**
 * A meal of the supplier in words (`ai.mealWords`, by its code: `BB` — «питание на базе
 * завтрака»); an unknown one as the supplier writes it.
 */
export function mealWords(
  meal: string,
  meals: ReadonlyMap<string, string> = DEFAULT_LIST_TEXTS.meals,
): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\\+/g, '').trim();
  return meals.get(code) ?? `питание ${supplierCase(said)}`;
}

/** A resort of the supplier as the customer reads it: its own name of the setting, else in normal case. */
const resortWords = (resort: string, texts: ListTexts): string =>
  customerPlaceName(texts.placeNames, resort) ?? supplierCase(resort);"""),
    ("""function hotelTitle(offer: ListedOffer): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const resort = plain(offer.resortName);
  return `${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` (${supplierCase(resort)})`}`;
}""", """function hotelTitle(offer: ListedOffer, texts: ListTexts): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const resort = plain(offer.resortName);
  return `${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` (${resortWords(resort, texts)})`}`;
}"""),
    ("""  const first = offers[0];
  if (first === undefined) return '';
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);""",
     """  const first = offers[0];
  if (first === undefined) return '';
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  if (input.kind === 'hotel_dates') return hotelDatesText(input, offers, raws);"""),
    ("""    lines.push(`${hotelTitle(first)}${departure === null ? '' : `, вылет ${departure}`}`);
    // One hotel: its link once, under its name.""", """    lines.push(`${hotelTitle(first, texts)}${departure === null ? '' : `, вылет ${departure}`}`);
    // One hotel: its link once, under its name."""),
    ("""    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...PACKAGE_LINES,
    oneMeal ? `🍽️ ${mealWords(first.meal)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, PRICE_LINE);""",
     """    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...texts.packageLines,
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine);"""),
    ("""      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer)}`, room);
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told = choice === undefined ? null : choiceLine(offer, choice);""",
     """      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`, room);
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told = choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom);"""),
    ("""  const first = offers[0]!;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));""",
     """  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const meals = offers.map((offer) => supplierCase(plain(offer.meal, 40)));"""),
    ("""    `${hotelTitle(first)}${departure === null ? '' : `, вылет ${departure}`}`,
  ];""", """    `${hotelTitle(first, texts)}${departure === null ? '' : `, вылет ${departure}`}`,
  ];"""),
    ("""    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...PACKAGE_LINES,
    oneMeal ? `🍽️ ${mealWords(first.meal)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, PRICE_LINE, '');""",
     """    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...texts.packageLines,
    oneMeal ? `🍽️ ${mealWords(first.meal, texts.meals)}` : MEALS_DIFFER,
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, texts.priceLine, '');"""),
    ("""  const first = offers[0]!;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const where =""", """  const first = offers[0]!;
  const texts = input.texts ?? DEFAULT_LIST_TEXTS;
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;
  const where ="""),
    ("  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}, трансфер, медицинская страховка. ${PRICE_LINE}`;",
     "  const tail = `В стоимость входит: авиаперелёт${flight === '' ? '' : ` (${flight})`}, ${texts.packageShort}. ${texts.priceLine}`;"),
    ("""    const told = choice === undefined ? null : choiceLine(offer, choice);
    const beach = beachLineText(input.beachLines?.[offer.id]);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${supplierCase(resort)}`}`,""",
     """    const told = choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom);
    const beach = beachLineText(input.beachLines?.[offer.id]);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${resortWords(resort, texts)}`}`,"""),
    ("""        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal),""", """        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal, texts.meals),"""),
    ("""  offer: Pick<ListedOffer, 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
): string | null {
  const suits: string[] = [];""", """  offer: Pick<ListedOffer, 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
  ownBedFrom = OWN_BED_FROM_AGE,
): string | null {
  const suits: string[] = [];"""),
    ("    const beds = offer.childrenAges.filter((age) => age >= OWN_BED_FROM_AGE).length;",
     "    const beds = offer.childrenAges.filter((age) => age >= ownBedFrom).length;"),
    ("""  choice: OfferChoice,
): string | null {
  const line = choiceLine(offer, choice);""", """  choice: OfferChoice,
  texts: ListTexts = DEFAULT_LIST_TEXTS,
): string | null {
  const line = choiceLine(offer, choice, texts.ownBedFrom);"""),
])

# The tools: the city, the stars, the package, the times and the texts of the settings.
path = 'apps/api/src/ai/ai-tools.ts'
edit(path, [
    ("  type OfferPickReason,\n  SEARCH_MAX_ADULTS,", "  type OfferPickReason,\n  type PackageIncludes,\n  SEARCH_MAX_ADULTS,"),
    ("  type SearchResponse,\n} from '@amin/contracts';", "  type SearchResponse,\n  SETTINGS,\n} from '@amin/contracts';"),
    ("import { DIRECTIONS_SHOWN } from '../search/ai-scope.js';\n", ""),
    ("import { SettingsService } from '../settings/settings.service.js';\n",
     "import { settingOf } from '../settings/setting-value.js';\nimport { SettingsService } from '../settings/settings.service.js';\n"),
    ("import { lostDaysForAi } from './flight-days.js';\n", "import { type FlightLimits, lostDaysForAi } from './flight-days.js';\n"),
    ("import { airlineOf, fromCity, listedChoiceLine, offerList, twoInRoom } from './offer-list.js';\n",
     "import {\n  airlineOf,\n  fromCity,\n  type ListTexts,\n  listedChoiceLine,\n  listTextsOf,\n  offerList,\n  twoInRoom,\n} from './offer-list.js';\n"),
    ("""/** The city a search departs from when the customer named none (the owner's answer 9). */
export const DEFAULT_DEPARTURE = 'Бишкек';""", """/**
 * The city a search departs from when the customer named none (the owner's answer 9): the default
 * of `search.defaultDeparture` (stage 10, part 11).
 */
export const DEFAULT_DEPARTURE = SETTINGS['search.defaultDeparture'].default.city;"""),
    ("""export const PACKAGE_INCLUDES =
  'авиаперелёт, трансфер аэропорт – отель – аэропорт, медицинская страховка, проживание';""",
     """export function packageIncludesForAi(value: PackageIncludes): string {
  return `авиаперелёт, ${value.model}, проживание`;
}
/** The package by the default of `ai.packageIncludes` (stage 10, part 11). */
export const PACKAGE_INCLUDES = packageIncludesForAi(SETTINGS['ai.packageIncludes'].default);"""),
    ("""/** The stars a search has when the customer named none (part 5i — the owner: «сразу от 4*»). */
const DEFAULT_STARS = [4, 5];""", """/**
 * The stars a search has when the customer named none (part 5i — the owner: «сразу от 4*»): from
 * `search.defaultStars` to 5 (stage 10, part 11).
 */
const DEFAULT_STARS_FROM = SETTINGS['search.defaultStars'].default;
/** The stars from `from` to 5: [4, 5] of 4. */
export const starsFrom = (from: number): number[] =>
  Array.from({ length: Math.max(0, 6 - from) }, (_, at) => from + at);
/** «4–5★» of 4, «5★» of 5: the stars of a search without them named, as the tools say them. */
export const starsWords = (from: number): string => (from >= 5 ? '5★' : `${from}–5★`);

/**
 * The tools with the city of the departure and the stars of a search without them named as the
 * settings say (stage 10, part 11: «null — Бишкек» and «4–5★» of the descriptions): `definitions`
 * themselves while the settings are their defaults.
 */
export function definitionsWith(
  definitions: readonly FunctionTool[],
  departure: string,
  stars: number,
): readonly FunctionTool[] {
  if (departure === DEFAULT_DEPARTURE && stars === DEFAULT_STARS_FROM) return definitions;
  const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);
  const text = JSON.stringify(definitions)
    .replaceAll(inJson(`null — ${DEFAULT_DEPARTURE}`), () => inJson(`null — ${departure}`))
    .replaceAll(starsWords(DEFAULT_STARS_FROM), () => starsWords(stars));
  return Object.freeze(JSON.parse(text) as FunctionTool[]);
}"""),
    ("""function includesOf(packetType: number | undefined, meal: string): string {""",
     """function includesOf(
  packetType: number | undefined,
  meal: string,
  included: string = PACKAGE_INCLUDES,
): string {"""),
    ("  return `${PACKAGE_INCLUDES}, ${food}`;", "  return `${included}, ${food}`;"),
    ("""    choice: OfferChoice | undefined;
    rating: HotelRating | undefined;
  },
): Record<string, unknown> {""", """    choice: OfferChoice | undefined;
    rating: HotelRating | undefined;
    /** A flight there before this time is of the night (`search.nightFlightUntil`). */
    nightUntil: string;
  },
): Record<string, unknown> {"""),
    ("    ...(nightFlight(raw.departureTimes) ? { night_flight: true } : {}),",
     "    ...(nightFlight(raw.departureTimes, data.nightUntil) ? { night_flight: true } : {}),"),
    ("    const say = lostDaysForAi(got.flights, got);", "    const say = lostDaysForAi(got.flights, got, await this.#flightLimits());"),
    ("""  async #stops(): Promise<StopList> {
    return stopList(await this.settings.get('ai.stoppedDestinations'));
  }
""", """  async #stops(): Promise<StopList> {
    return stopList(await this.settings.get('ai.stoppedDestinations'));
  }

  /** The city a search departs from when the customer named none (`search.defaultDeparture`). */
  async #departure(): Promise<string> {
    return (await settingOf(this.settings, 'search.defaultDeparture')).city;
  }

  /** The times of the flights that lose a day of rest (stage 10, part 11). */
  async #flightLimits(): Promise<FlightLimits> {
    const [late, early] = await Promise.all([
      settingOf(this.settings, 'search.lateArrivalFrom'),
      settingOf(this.settings, 'search.earlyDepartureUntil'),
    ]);
    return { lateFrom: late.time, earlyUntil: early.time };
  }

  /** What the package includes, for the model (`ai.packageIncludes`). */
  async #packageForAi(): Promise<string> {
    return packageIncludesForAi(await settingOf(this.settings, 'ai.packageIncludes'));
  }

  /** What of the list of the customer the settings say (stage 10, part 11). */
  async #listTexts(): Promise<ListTexts> {
    const [priceLine, packageIncludes, mealWords, ownBedFromAge, directionNames] =
      await Promise.all([
        settingOf(this.settings, 'ai.listPriceLine'),
        settingOf(this.settings, 'ai.packageIncludes'),
        settingOf(this.settings, 'ai.mealWords'),
        settingOf(this.settings, 'search.ownBedFromAge'),
        settingOf(this.settings, 'search.directionNames'),
      ]);
    return listTextsOf({ priceLine, packageIncludes, mealWords, ownBedFromAge, directionNames });
  }

  /**
   * The tools of a turn (stage 10, part 11): `definitions` with the city of the departure and the
   * stars of the settings (definitionsWith) — the same objects while they are their defaults.
   */
  async definitionsNow(): Promise<readonly FunctionTool[]> {
    const [departure, stars] = await Promise.all([
      this.#departure(),
      settingOf(this.settings, 'search.defaultStars'),
    ]);
    return definitionsWith(this.definitions, departure, stars);
  }
"""),
    ("""                listedChoiceLine(list, offer, choice) !== null &&
                listedChoiceLine(again, offer, choice) === null""",
     """                listedChoiceLine(list, offer, choice, input.texts) !== null &&
                listedChoiceLine(again, offer, choice, input.texts) === null"""),
    ("""      departure: setup.departure,
      ...(setup.channel === undefined ? {} : { channel: setup.channel }),
    };""", """      departure: setup.departure,
      ...(setup.channel === undefined ? {} : { channel: setup.channel }),
      texts: await this.#listTexts(),
    };"""),
    ("      return shownList === null ? null : listedChoiceLine(shownList, offer, choice);",
     "      return shownList === null\n        ? null\n        : listedChoiceLine(shownList, offer, choice, listInput.texts);"),
    ("""    context.choice = { labels, candidates, places, fallback: pool.list, show };
""", """    context.choice = { labels, candidates, places, fallback: pool.list, show };
    const nightUntil = (await settingOf(this.settings, 'search.nightFlightUntil')).time;
"""),
    ("""            choice: found.choices?.[one.offer.id],
            rating: ratings.get(one.offer.id),
          }),""", """            choice: found.choices?.[one.offer.id],
            rating: ratings.get(one.offer.id),
            nightUntil,
          }),"""),
    ("""          // No stars named: the agency's 4–5★ first (the owner, part 5i), any when there are none.
          stars: input.stars.length === 0 ? DEFAULT_STARS : input.stars,""",
     """          // No stars named: the agency's 4–5★ first (the owner, part 5i), any when there are none;
          // from `search.defaultStars` (stage 10, part 11).
          stars:
            input.stars.length === 0
              ? starsFrom(await settingOf(this.settings, 'search.defaultStars'))
              : input.stars,"""),
    ("""        if (found.directions !== undefined) {
          return {
            output: {
              ...head,
              status: 'choose_direction',
              // The search asks no question of more (stage 10, part 4): a guard only.
              directions: found.directions.slice(0, DIRECTIONS_SHOWN).map(directionView),""",
     """        if (found.directions !== undefined) {
          const shown = await settingOf(this.settings, 'search.directionsShown');
          return {
            output: {
              ...head,
              status: 'choose_direction',
              // The search asks no question of more (stage 10, part 4): a guard only.
              directions: found.directions.slice(0, shown).map(directionView),"""),
    ("                ? includesOf(raw.packetType, offer.meal)\n",
     "                ? includesOf(raw.packetType, offer.meal, await this.#packageForAi())\n"),
    ("""            lost_days: lostDaysForAi(contents, {
              checkIn: offer.checkIn,
              checkOut: raw.checkOut ?? null,
            }),""", """            lost_days: lostDaysForAi(
              contents,
              {
                checkIn: offer.checkIn,
                checkOut: raw.checkOut ?? null,
              },
              await this.#flightLimits(),
            ),"""),
    ("""          place: null,
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
        });""", """          place: null,
          departure: found.departure ?? null,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          texts: await this.#listTexts(),
        });"""),
    ("""          key: `hotel_dates:${first.key}`,
          departure: base.departure,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
        };""", """          key: `hotel_dates:${first.key}`,
          departure: base.departure,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          texts: await this.#listTexts(),
        };"""),
])
edit_all(path, 'input.departure?.trim() || DEFAULT_DEPARTURE', 'input.departure?.trim() || (await this.#departure())', 6)

# The turn asks the model with the tools of the settings.
edit('apps/api/src/ai/ai-turn.ts', [
    ("""    private readonly tools: Pick<AiTools, 'definitions' | 'call'> &
      Partial<Pick<AiTools, 'settleChoice'>>,""", """    private readonly tools: Pick<AiTools, 'definitions' | 'call'> &
      Partial<Pick<AiTools, 'settleChoice' | 'definitionsNow'>>,"""),
    ("""      const input: ResponseInputItem[] = [...context.input];
      for (let step = 1; step <= maxSteps; step += 1) {""", """      const input: ResponseInputItem[] = [...context.input];
      // The tools with the city and the stars of the settings (stage 10, part 11).
      const tools = (await this.tools.definitionsNow?.()) ?? this.tools.definitions;
      for (let step = 1; step <= maxSteps; step += 1) {"""),
    ("            this.#request(model, effort, context, input, last, toolContext.choice !== undefined),",
     "            this.#request(\n              model,\n              effort,\n              context,\n              input,\n              last,\n              toolContext.choice !== undefined,\n              tools,\n            ),"),
    ("""    last: boolean,
    choose: boolean,
  ): ModelRequest {""", """    last: boolean,
    choose: boolean,
    tools: AiTools['definitions'],
  ): ModelRequest {"""),
    ("      tools: [...this.tools.definitions],", "      tools: [...tools],"),
])

# The failures in a row before a manager: `ai.failuresBeforeHandoff`.
edit('apps/api/src/ai/ai-turns.ts', [
    ("import { Inject, Injectable } from '@nestjs/common';\n", "import { SETTINGS } from '@amin/contracts';\nimport { Inject, Injectable } from '@nestjs/common';\n"),
    ("export const AI_FAILURES_BEFORE_HANDOFF = 2;", "export const AI_FAILURES_BEFORE_HANDOFF = SETTINGS['ai.failuresBeforeHandoff'].default;"),
    ("""   * The turn failed (spec, sections 7, 10 and 11): `failed`, and one failure more in a row. Below
   * AI_FAILURES_BEFORE_HANDOFF, with `retryAt`, it is due again then, with its job; the caller hands""",
     """   * The turn failed (spec, sections 7, 10 and 11): `failed`, and one failure more in a row. Below
   * `failuresBeforeHandoff` (`ai.failuresBeforeHandoff`; none — AI_FAILURES_BEFORE_HANDOFF), with
   * `retryAt`, it is due again then, with its job; the caller hands"""),
    ("""    retryAt: Date | null,
  ): Promise<number | null> {""", """    retryAt: Date | null,
    failuresBeforeHandoff: number = AI_FAILURES_BEFORE_HANDOFF,
  ): Promise<number | null> {"""),
    ("        if (retryAt !== null && counted.failures < AI_FAILURES_BEFORE_HANDOFF) {",
     "        if (retryAt !== null && counted.failures < failuresBeforeHandoff) {"),
])
edit('apps/api/src/ai/ai-replies.ts', [
    ("import { SettingsService } from '../settings/settings.service.js';\n",
     "import { settingOf } from '../settings/setting-value.js';\nimport { SettingsService } from '../settings/settings.service.js';\n"),
    ("""    const handoff = error instanceof AiTurnError ? error.handoff : null;
    const failures = await this.turns.fail(
      turn,
      handoff === null ? new Date(Date.now() + AI_RETRY_DELAY_MS) : null,
    );""", """    const handoff = error instanceof AiTurnError ? error.handoff : null;
    // The failures in a row before a manager (stage 10, part 11).
    const limit = await settingOf(this.settings, 'ai.failuresBeforeHandoff');
    const failures = await this.turns.fail(
      turn,
      handoff === null ? new Date(Date.now() + AI_RETRY_DELAY_MS) : null,
      limit,
    );"""),
    ("    if (handoff === null && failures < AI_FAILURES_BEFORE_HANDOFF) {", "    if (handoff === null && failures < limit) {"),
    ("import {\n  AI_FAILURES_BEFORE_HANDOFF,\n  AiTurns,\n  marksForManager,\n  type TakenTurn,\n} from './ai-turns.js';\n",
     "import { AiTurns, marksForManager, type TakenTurn } from './ai-turns.js';\n"),
])

edit('apps/api/test/ai-turns.int-spec.ts', [
    ("""      await withTransaction(pool, (tx) => turns.handedOverIn(tx, conversationId));
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null, aiFailures: 0 });
    });
""", """      await withTransaction(pool, (tx) => turns.handedOverIn(tx, conversationId));
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null, aiFailures: 0 });
    });

    it('tries again as many times as `ai.failuresBeforeHandoff` says (stage 10, part 11)', async () => {
      const { conversationId } = await due();
      const first = await taken(conversationId);

      expect(await turns.fail(first, new Date(Date.now() + 10_000), 3)).toBe(1);
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(Date.now() - 100) })
        .where(eq(conversations.id, conversationId));
      const second = await taken(conversationId);
      const retryAt = new Date(Date.now() + 10_000);

      // The second failure of three is retried; with the default of two it would not be.
      expect(await turns.fail(second, retryAt, 3)).toBe(2);
      expect(await conversationOf(conversationId)).toMatchObject({
        aiDueAt: retryAt,
        aiFailures: 2,
      });
    });
"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/flight-days.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/search/suitable-variant.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8`; затем по одному остальные файлы тестов `apps/api/src/ai` и `apps/api/test/ai-turns.int-spec.ts`, `ai-context.int-spec.ts`.

Expected: `types-ok`, PASS без правки прежних ожиданий.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -q -m "feat(ai): the rules, the tools, the list of the customer and the failures in a row take the values of the settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Числа отбора поиска и свои названия направлений — из настроек

**Files:**
- Create: `apps/api/src/search/settings-in-search.spec.ts`
- Modify: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/offer-study.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/search/search-store.ts`, `apps/api/src/search/hotel-variants.ts`, `apps/api/src/hotels/hotel-links.ts`

- [ ] **Step 1: Отбор и названия из настроек, тесты**

Создайте `apps/api/src/search/settings-in-search.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  customerRegion,
  directionsOf,
  matchDirection,
  type ResortRegion,
  type ScopeFacts,
} from './ai-scope.js';
import { type PickCandidate, pickOffers, putBackOf } from './offer-pick.js';
import { chooseVariant, nightFlight } from './suitable-variant.js';

const candidate = (hotel: string, price: number, extra: Partial<PickCandidate> = {}) => ({
  id: `${hotel}-${price}`,
  hotel,
  room: 'Standard',
  meal: 'BB',
  stars: 4,
  price,
  rated: false,
  block: false,
  ...extra,
});

/** An offer of the scope: its hotel, its region and its price. */
interface Placed {
  hotel: string;
  region: ResortRegion;
  price: number;
}
const placed = (hotel: string, region: string, price: number, latin: string | null = null) => ({
  hotel,
  region: { name: region, latinName: latin },
  price,
});
const factsOf =
  (rename: (region: ResortRegion) => ResortRegion = (region) => region) =>
  (offer: Placed): ScopeFacts => ({
    hotel: offer.hotel,
    resort: offer.region.name,
    region: rename(offer.region),
    checkIn: '2026-12-20',
    nights: 7,
    price: offer.price,
    mealClass: null,
  });
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };

describe('the choice of the list by the settings (stage 10, part 11)', () => {
  it('puts room only back while a meal costs at most `search.mealNearPercent` more', () => {
    const offers = [candidate('a', 100, { meal: 'RO' }), candidate('b', 115)];
    const asked = { starsAsked: [], mealAsked: false };
    expect(putBackOf(offers, asked)(offers[0]!)).toBeNull();
    expect(putBackOf(offers, { ...asked, mealNear: 1.2 })(offers[0]!)).toBe('room_only');
  });

  it('keeps the place of a family room from `search.familyPartyFrom` people', () => {
    const offers = [
      candidate('a', 100),
      candidate('b', 110),
      candidate('c', 120),
      candidate('d', 130),
      candidate('e', 140, { room: 'Family Room' }),
    ];
    const options = { limit: 3, party: 3, starsAsked: [], mealAsked: false };
    const whys = (more: object) =>
      pickOffers(offers, { ...options, ...more }).map((one) => [one.offer.hotel, one.why]);
    expect(whys({})).not.toContainEqual(['e', 'family_room']);
    expect(whys({ familyFrom: 3 })).toContainEqual(['e', 'family_room']);
  });

  it('gives a bed of its own from `search.ownBedFromAge`, and the night ends at `search.nightFlightUntil`', () => {
    const variants = [
      { room: 'Standard', meal: 'BB', price: 100, placement: 'DBL+INF' },
      { room: 'Standard', meal: 'BB', price: 120, placement: '2+1(0-1,99) E-BED' },
    ];
    const party = { adults: 2, childrenAges: [1] };
    expect(chooseVariant(variants, party)?.childBed).toBeNull();
    expect(chooseVariant(variants, { ...party, ownBedFrom: 1 })?.childBed).not.toBeNull();
    expect(nightFlight(['05:30'])).toBe(false);
    expect(nightFlight(['05:30'], '06:00')).toBe(true);
  });

  it('asks «куда смотрим?» of at most `search.directionsShown` directions', () => {
    const offers = [
      placed('a', 'Анталия', 100),
      placed('b', 'Кемер', 110),
      placed('c', 'Аланья', 120),
    ];
    expect(aiScope(offers, factsOf(), OPTIONS).kind).toBe('directions');
    expect(aiScope(offers, factsOf(), { ...OPTIONS, directionsShown: 2 }).kind).toBe('offers');
  });

  it('tells the price before the New Year when it is `search.beforeNewYearPercent` cheaper', () => {
    expect(cheaperBefore(95, [100])).toBe(false);
    expect(cheaperBefore(95, [100], 0.95)).toBe(true);
    expect(cheaperBefore(90, [100])).toBe(true);
  });

  it('names the directions as the setting says, and one name of two regions is one direction', () => {
    const names = [
      { supplier: 'Phu Quoc', customer: 'Фукуок' },
      { supplier: 'Dubai', customer: 'ОАЭ' },
      { supplier: 'Sharjah', customer: 'ОАЭ' },
    ];
    const region = { name: 'Phu Quoc', latinName: null };
    expect(customerRegion([], region)).toBe(region);
    expect(customerRegion(names, region)).toEqual({ name: 'Фукуок', latinName: 'Phu Quoc' });
    expect(customerRegion(names, { name: 'Дубай', latinName: 'Dubai' })).toEqual({
      name: 'ОАЭ',
      latinName: 'Dubai',
    });

    const rename = (one: ResortRegion) => customerRegion(names, one);
    const vietnam = [placed('a', 'Phu Quoc', 100), placed('b', 'Нячанг', 90)];
    const asked = aiScope(vietnam, factsOf(rename), OPTIONS);
    expect(asked.kind === 'directions' && asked.directions.map((one) => one.name)).toEqual([
      'Нячанг',
      'Фукуок',
    ]);
    const chosen = aiScope(vietnam, factsOf(rename), { ...OPTIONS, direction: 'Фукуок' });
    expect(chosen.kind === 'offers' && chosen.offers.map((one) => one.hotel)).toEqual(['a']);

    const emirates = [
      placed('a', 'Dubai', 100),
      placed('b', 'Sharjah', 90),
      placed('c', 'Рас-эль-Хайма', 120),
    ];
    const before = directionsOf(emirates, factsOf());
    expect(before.map((one) => one.name)).toEqual(['Sharjah', 'Dubai', 'Рас-эль-Хайма']);
    const after = directionsOf(emirates, factsOf(rename));
    expect(after.map((one) => [one.name, one.hotels, factsOf(rename)(one.cheapest).price])).toEqual(
      [
        ['ОАЭ', 2, 90],
        ['Рас-эль-Хайма', 1, 120],
      ],
    );
    expect(matchDirection(after, 'Дубай')?.name).toBe('ОАЭ');
    expect(matchDirection(after, 'в Шардже')?.name).toBe('ОАЭ');
  });
});
```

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

def edit_all(path, old, new, count):
    file = Path(path)
    text = file.read_text()
    if text.count(old) != count:
        raise SystemExit(f'{path}: {text.count(old)} places, not {count}, for: {old[:60]}')
    file.write_text(text.replace(old, new))

edit('apps/api/src/search/ai-scope.ts', [
    ("""  /** False — the country is one the owner asked no direction of (stage 10, part 4). */
  askDirection?: boolean;
}""", """  /** False — the country is one the owner asked no direction of (stage 10, part 4). */
  askDirection?: boolean;
  /** The directions a question names at most (`search.directionsShown`); none — DIRECTIONS_SHOWN. */
  directionsShown?: number;
}"""),
    ("export const DIRECTIONS_SHOWN = 8;", "export const DIRECTIONS_SHOWN = SETTINGS['search.directionsShown'].default;"),
    ("export const BEFORE_NEW_YEAR_SHARE = 0.9;",
     "export const BEFORE_NEW_YEAR_SHARE = (100 - SETTINGS['search.beforeNewYearPercent'].default) / 100;"),
    ("""  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}
""", """  return names.find((one) => namesAgree(one.supplier, name))?.customer;
}

/**
 * The region of a town as the customer is told it (stage 10, part 11: `search.directionNames`): the
 * name of the setting, the supplier's kept as the Latin one when the region has none — the
 * direction is found by both, and regions of one name for the customer are one direction
 * (directionKeys). No name of the setting — the region itself.
 */
export function customerRegion(
  names: readonly DirectionName[],
  region: ResortRegion,
): ResortRegion {
  if (names.length === 0) return region;
  const named =
    customerPlaceName(names, region.name) ??
    (region.latinName === null ? undefined : customerPlaceName(names, region.latinName));
  if (named === undefined) return region;
  return {
    name: named,
    latinName: region.latinName ?? (CYRILLIC.test(region.name) ? null : region.name),
  };
}
"""),
    ("    if (asked.length >= 2 && asked.length <= DIRECTIONS_SHOWN) {",
     "    if (asked.length >= 2 && asked.length <= (options.directionsShown ?? DIRECTIONS_SHOWN)) {"),
    ("""/** Whether the price before the New Year is a tenth cheaper than the list at least. */
export function cheaperBefore(price: number, listed: readonly number[]): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * BEFORE_NEW_YEAR_SHARE;
}""", """/**
 * Whether the price before the New Year is a tenth cheaper than the list at least (`share` of it at
 * most: `search.beforeNewYearPercent`).
 */
export function cheaperBefore(
  price: number,
  listed: readonly number[],
  share: number = BEFORE_NEW_YEAR_SHARE,
): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * share;
}"""),
])

edit('apps/api/src/search/offer-pick.ts', [
    ("import type { ChildBed, OfferPickReason, PriorityHotelMark } from '@amin/contracts';\n",
     "import {\n  type ChildBed,\n  type OfferPickReason,\n  type PriorityHotelMark,\n  SETTINGS,\n} from '@amin/contracts';\n"),
    ("""  /** The ages of the children of the search; none — no children. */
  childrenAges?: readonly number[];
}""", """  /** The ages of the children of the search; none — no children. */
  childrenAges?: readonly number[];
  /**
   * A meal costs this share of the cheapest at most and room only goes back
   * (`search.mealNearPercent`: 1.1 of 10 %); none — MEAL_NEAR.
   */
  mealNear?: number;
  /** A party this large gets a family room (`search.familyPartyFrom`); none — FAMILY_PARTY. */
  familyFrom?: number;
}"""),
    ("""const MEAL_NEAR = 1.1;
/** A party this large gets a family room in its list. */
export const FAMILY_PARTY = 4;""", """const MEAL_NEAR = (100 + SETTINGS['search.mealNearPercent'].default) / 100;
/** A party this large gets a family room in its list. */
export const FAMILY_PARTY = SETTINGS['search.familyPartyFrom'].default;"""),
    ("""  options: Pick<PickOptions, 'starsAsked' | 'mealAsked'>,
): (offer: T) => PutBackReason | null {
  const cheapest = Math.min(...offers.map((offer) => offer.price));
  const mealNear =
    !options.mealAsked &&
    offers.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * MEAL_NEAR);""",
     """  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'mealNear'>,
): (offer: T) => PutBackReason | null {
  const cheapest = Math.min(...offers.map((offer) => offer.price));
  const near = options.mealNear ?? MEAL_NEAR;
  const mealNear =
    !options.mealAsked &&
    offers.some((offer) => !ROOM_ONLY.test(offer.meal) && offer.price <= cheapest * near);"""),
])
edit_all('apps/api/src/search/offer-pick.ts', '    options.party >= FAMILY_PARTY', '    options.party >= (options.familyFrom ?? FAMILY_PARTY)', 2)

edit('apps/api/src/search/offer-study.ts', [
    ("  if (party.childrenAges.length > 0 && nightFlight(times)) minuses.push('night_flight');",
     "  if (party.childrenAges.length > 0 && nightFlight(times, party.nightUntil)) {\n    minuses.push('night_flight');\n  }"),
])

edit('apps/api/src/search/search-store.ts', [
    ("import type { OfferSummary, SearchQuery, SearchSupplierStatus } from '@amin/contracts';\n",
     "import {\n  type OfferSummary,\n  type SearchQuery,\n  type SearchSupplierStatus,\n  SETTINGS,\n} from '@amin/contracts';\n"),
    ("export const MIN_RATING_REVIEWS = 20;", "export const MIN_RATING_REVIEWS = SETTINGS['search.minReviews'].default;"),
    (""" * Whether the hotel of an offer is rated `score` tenths at least on its page with reviews, by
 * MIN_RATING_REVIEWS guests at least""", """ * Whether the hotel of an offer is rated `score` tenths at least on its page with reviews, by
 * `minReviews` guests at least (`search.minReviews`)"""),
    ("""const ratedAtLeast = (score: number) => sql`coalesce((
  select l.review_score >= ${score} and coalesce(l.review_count, 0) >= ${MIN_RATING_REVIEWS} from hotel_links l""",
     """const ratedAtLeast = (score: number, minReviews: number) => sql`coalesce((
  select l.review_score >= ${score} and coalesce(l.review_count, 0) >= ${minReviews} from hotel_links l"""),
    ("    options: { perHotel: number; max: number; score: number; alsoHotels?: readonly string[] },",
     "    options: {\n      perHotel: number;\n      max: number;\n      score: number;\n      /** The reviews a rating needs (`search.minReviews`); none — MIN_RATING_REVIEWS. */\n      minReviews?: number;\n      alsoHotels?: readonly string[];\n    },"),
    ("  #candidates(searchId: string, options: { perHotel: number; score: number }) {",
     "  #candidates(searchId: string, options: { perHotel: number; score: number; minReviews?: number }) {"),
    ("        rated: sql<boolean>`${ratedAtLeast(options.score)}`,",
     "        rated: sql<boolean>`${ratedAtLeast(options.score, options.minReviews ?? MIN_RATING_REVIEWS)}`,"),
])

edit('apps/api/src/hotels/hotel-links.ts', [
    ("import { MIN_RATING_REVIEWS, type StoredOffer } from '../search/search-store.js';\n",
     "import type { StoredOffer } from '../search/search-store.js';\nimport { settingOf } from '../settings/setting-value.js';\n"),
    ("""   * hotel without one or with fewer than MIN_RATING_REVIEWS reviews.""",
     """   * hotel without one or with fewer reviews than `search.minReviews` (stage 10, part 11)."""),
    ("""    const ratings = new Map<string, HotelRating>();
    if (offers.length === 0) return ratings;
""", """    const ratings = new Map<string, HotelRating>();
    if (offers.length === 0) return ratings;
    const minReviews = await settingOf(this.settings, 'search.minReviews');
"""),
    ("        (row.reviewCount ?? 0) < MIN_RATING_REVIEWS", "        (row.reviewCount ?? 0) < minReviews"),
])

edit('apps/api/src/search/hotel-variants.ts', [
    ("""import type {
  OfferSummary,
  SearchQuery,
  SearchSupplierStatus,
  SupplierErrorKind,
} from '@amin/contracts';""", """import {
  type OfferSummary,
  type SearchQuery,
  type SearchSupplierStatus,
  SETTINGS,
  type SupplierErrorKind,
} from '@amin/contracts';"""),
    ("import { SettingsService } from '../settings/settings.service.js';\n",
     "import { settingOf } from '../settings/setting-value.js';\nimport { SettingsService } from '../settings/settings.service.js';\n"),
    ("export const HOTEL_VARIANTS_FOR_AI = 12;", "export const HOTEL_VARIANTS_FOR_AI = SETTINGS['search.hotelVariants'].default;"),
    ("""  /** The first HOTEL_VARIANTS_FOR_AI offers of the search of the variants, with the links of the hotel. */
  async #results(search: Search, cached: boolean): Promise<HotelVariantsResult> {
    const offers = await this.store.page(search.id, 1, HOTEL_VARIANTS_FOR_AI);""",
     """  /**
   * The first `search.hotelVariants` offers of the search of the variants (HOTEL_VARIANTS_FOR_AI by
   * default), with the links of the hotel.
   */
  async #results(search: Search, cached: boolean): Promise<HotelVariantsResult> {
    const count = await settingOf(this.settings, 'search.hotelVariants');
    const offers = await this.store.page(search.id, 1, count);"""),
])

edit('apps/api/src/search/search.service.ts', [
    ("  type OfferPickReason,\n  SEARCH_MAX_DAYS_AHEAD,", "  type OfferPickReason,\n  parseDirectionNames,\n  SEARCH_MAX_DAYS_AHEAD,"),
    ("  type SearchSupplierStatus,\n  type SupplierErrorKind,\n} from '@amin/contracts';",
     "  type SearchSupplierStatus,\n  SETTINGS,\n  type SupplierErrorKind,\n} from '@amin/contracts';"),
    ("  cheaperBefore,\n  type Direction,\n", "  cheaperBefore,\n  customerPlaceName,\n  customerRegion,\n  type Direction,\n"),
    ("import { SettingsService } from '../settings/settings.service.js';\n",
     "import { settingOf } from '../settings/setting-value.js';\nimport { SettingsService } from '../settings/settings.service.js';\n"),
    ("export const PREFERRED_REVIEW_SCORE = 80;", "export const PREFERRED_REVIEW_SCORE = SETTINGS['search.preferredScore'].default;"),
    ("""    // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
    const agencyPlaces = asked.cheaper === true ? 0 : priorityPlaces;""",
     """    // The numbers of the choice of the list and the names of the places (stage 10, part 11).
    const [score, minReviews, mealNear, familyFrom, directionsShown, beforeNewYear, names] =
      await Promise.all([
        settingOf(this.settings, 'search.preferredScore'),
        settingOf(this.settings, 'search.minReviews'),
        settingOf(this.settings, 'search.mealNearPercent'),
        settingOf(this.settings, 'search.familyPartyFrom'),
        settingOf(this.settings, 'search.directionsShown'),
        settingOf(this.settings, 'search.beforeNewYearPercent'),
        settingOf(this.settings, 'search.directionNames'),
      ]);
    const placeNames = parseDirectionNames(names.names).names;
    const beforeShare = (100 - beforeNewYear) / 100;
    // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
    const agencyPlaces = asked.cheaper === true ? 0 : priorityPlaces;"""),
    ("""      score: PREFERRED_REVIEW_SCORE,
      alsoHotels: [...marks.keys()],""", """      score,
      minReviews,
      alsoHotels: [...marks.keys()],"""),
    ("""    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      resort: one.stored.resortName,
      region: regions.get(resortKey(one.stored.supplierId, one.stored.resortExternalId)) ?? null,""",
     """    // The region of the town of an offer, by the name of the setting for the customer (part 11).
    const regionOf = (offer: StoredOffer): ResortRegion | null => {
      const region = regions.get(resortKey(offer.supplierId, offer.resortExternalId));
      return region === undefined ? null : customerRegion(placeNames, region);
    };
    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      resort: customerPlaceName(placeNames, one.stored.resortName) ?? one.stored.resortName,
      region: regionOf(one.stored),"""),
    ("""      agencyPlaces,
      childrenAges: search.query.childrenAges,
    };""", """      agencyPlaces,
      childrenAges: search.query.childrenAges,
      mealNear: (100 + mealNear) / 100,
      familyFrom,
    };"""),
    ("""      askDirection: asksDirection(noDirection, search.query.country),
    });""", """      askDirection: asksDirection(noDirection, search.query.country),
      directionsShown,
    });"""),
    ("""        ...(before !== undefined && over !== undefined && cheaperBefore(before.price, [over.price])
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),""", """        ...(before !== undefined &&
        over !== undefined &&
        cheaperBefore(before.price, [over.price], beforeShare)
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),"""),
    ("""    const [studied, rates] = await Promise.all([""", """    const [studied, rates, ownBedFrom, nightUntil] = await Promise.all(["""),
    ("""      this.settings.get('business.kgsRates'),
    ]);
    const party = { adults: search.query.adults, childrenAges: search.query.childrenAges };""",
     """      this.settings.get('business.kgsRates'),
      // A bed of its own and the flight of the night (stage 10, part 11).
      settingOf(this.settings, 'search.ownBedFromAge'),
      settingOf(this.settings, 'search.nightFlightUntil'),
    ]);
    const party = {
      adults: search.query.adults,
      childrenAges: search.query.childrenAges,
      ownBedFrom,
      nightUntil: nightUntil.time,
    };"""),
    ("      if (shortlist.party >= FAMILY_PARTY && !FAMILY_ROOM.test(choice.chosen.room)) {",
     "      if (\n        shortlist.party >= (shortlist.familyFrom ?? FAMILY_PARTY) &&\n        !FAMILY_ROOM.test(choice.chosen.room)\n      ) {"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run apps/api/src/search apps/api/src/hotels 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5`; затем по одному `apps/api/test/` с поиском AI и ссылками отелей (`ai-search`, `search-ai-list`, `hotel-links` и др. — поиском по `aiCandidates`, `ratingsFor`, `variantsOf`).

Expected: `types-ok`, PASS без правки прежних ожиданий.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src
git commit -q -m "feat(search): the numbers of the choice of the list and the names of the directions for the customer from the settings

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Прогон проверки, брошенный перезапуском worker, и устаревшая задача

**Files:**
- Modify: `apps/api/src/ai/eval/eval-run-runner.ts`, `apps/api/test/eval-run-runner.int-spec.ts`

- [ ] **Step 1: Снятие брошенных прогонов при старте, отказ устаревшей задаче, тесты**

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

edit('apps/api/src/ai/eval/eval-run-runner.ts', [
    ("""import { aiModel, DEFAULT_AI_MODEL, effortFor, type EvalRunScenario } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiEvalRuns } from '../../db/schema.js';
""", """import {
  aiModel,
  DEFAULT_AI_MODEL,
  effortFor,
  EVAL_RUN_WAIT_MS,
  type EvalRunScenario,
} from '@amin/contracts';
import { Inject, Injectable, type OnApplicationBootstrap, Optional } from '@nestjs/common';
import { and, eq, gt, lt, lte, not, or, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiEvalRuns } from '../../db/schema.js';
import { PGBOSS_SCHEMA } from '../../queue/pgboss-sql.js';
import { AI_EVAL_RUN_QUEUE } from '../../queue/queues.js';
"""),
    ("""/** What a job of ai.eval-run came to: a code, kept as the job's output. */""",
     """/** When this process started: a run started before it was left by another (stage 10, part 11). */
export function processStartedAt(): Date {
  return new Date(Date.now() - process.uptime() * 1000);
}

/** The jobs of pg-boss. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);

/** What a job of ai.eval-run came to: a code, kept as the job's output. */"""),
    (""" * `stopped` at its ceiling, or `failed` with a code. The log names the run, codes and numbers.
 */
@Injectable()
export class EvalRunRunner {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @InjectPinoLogger(EvalRunRunner.name) private readonly logger: AiTurnLogger,
  ) {}
""", """ * `stopped` at its ceiling, or `failed` with a code. The log names the run, codes and numbers.
 * Stage 10, part 11: a run whose job comes later than EVAL_RUN_WAIT_MS after it was asked is not
 * started — `failed`/`timeout`; at the start of the worker the runs a restart left (a release
 * during a run) are `failed`/`cancelled` (releaseAbandoned), not `running` for two hours.
 */
@Injectable()
export class EvalRunRunner implements OnApplicationBootstrap {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @InjectPinoLogger(EvalRunRunner.name) private readonly logger: AiTurnLogger,
    @Optional()
    @Inject(APP_CONFIG)
    private readonly config?: Pick<AppConfig, 'AMIN_RELEASE_CHECK'>,
  ) {}

  /**
   * The worker starts (stage 10, part 11): the runs a restart left are over. Not in the release
   * check — the worker of the running release may be in the middle of a run.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (this.config?.AMIN_RELEASE_CHECK === true) return;
    try {
      await this.releaseAbandoned(processStartedAt());
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.name : 'unknown' },
        'eval runs left by a restart were not released',
      );
    }
  }

  /**
   * The runs a restart of the worker left, `failed`/`cancelled`: `running` since before `startedAt`
   * (the worker runs one job of the queue at a time, and this process none of them yet), and
   * `queued` before it whose job is no longer waiting or running in pg-boss (a job that waits
   * still runs, and is the row's). How many.
   */
  async releaseAbandoned(startedAt: Date): Promise<number> {
    const live = sql`exists (select 1 from ${JOB_TABLE} j where j.name = ${AI_EVAL_RUN_QUEUE} and j.data->>'runId' = ${aiEvalRuns.id}::text and j.state in ('created', 'retry', 'active'))`;
    const released = await this.db
      .update(aiEvalRuns)
      .set({ status: 'failed', error: 'cancelled', finishedAt: new Date() })
      .where(
        or(
          and(eq(aiEvalRuns.status, 'running'), lt(aiEvalRuns.startedAt, startedAt)),
          and(eq(aiEvalRuns.status, 'queued'), lt(aiEvalRuns.createdAt, startedAt), not(live)),
        ),
      )
      .returning({ id: aiEvalRuns.id });
    if (released.length > 0) {
      this.logger.warn(
        { runIds: released.map((one) => one.id) },
        'eval runs left by a restart released',
      );
    }
    return released.length;
  }
"""),
    ("""    const [taken] = await this.db
      .update(aiEvalRuns)
      .set({ status: 'running', startedAt: new Date() })
      .where(and(eq(aiEvalRuns.id, runId), eq(aiEvalRuns.status, 'queued')))
      .returning({
        scenarioIds: aiEvalRuns.scenarioIds,
        budgetUsd: aiEvalRuns.budgetUsd,
        prompt: aiEvalRuns.prompt,
      });
    if (taken === undefined) return { outcome: 'skipped' };""",
     """    // A run asked longer ago than the panel waits is not started (stage 10, part 11).
    const fresh = new Date(Date.now() - EVAL_RUN_WAIT_MS);
    const [taken] = await this.db
      .update(aiEvalRuns)
      .set({ status: 'running', startedAt: new Date() })
      .where(
        and(
          eq(aiEvalRuns.id, runId),
          eq(aiEvalRuns.status, 'queued'),
          gt(aiEvalRuns.createdAt, fresh),
        ),
      )
      .returning({
        scenarioIds: aiEvalRuns.scenarioIds,
        budgetUsd: aiEvalRuns.budgetUsd,
        prompt: aiEvalRuns.prompt,
      });
    if (taken === undefined) {
      const [late] = await this.db
        .update(aiEvalRuns)
        .set({ status: 'failed', error: 'timeout', finishedAt: new Date() })
        .where(
          and(
            eq(aiEvalRuns.id, runId),
            eq(aiEvalRuns.status, 'queued'),
            lte(aiEvalRuns.createdAt, fresh),
          ),
        )
        .returning({ id: aiEvalRuns.id });
      if (late === undefined) return { outcome: 'skipped' };
      this.logger.warn({ runId, code: 'timeout' }, 'eval run failed');
      return { outcome: 'failed:timeout' };
    }"""),
])

edit('apps/api/test/eval-run-runner.int-spec.ts', [
    ("import { settingDefinition } from '@amin/contracts';\n", "import { EVAL_RUN_WAIT_MS, settingDefinition } from '@amin/contracts';\n"),
    ("""    expect(await row(stopped)).toMatchObject({ status: 'failed', error: 'cancelled' });
  });
});""", """    expect(await row(stopped)).toMatchObject({ status: 'failed', error: 'cancelled' });
  });

  it('does not start a run whose job comes later than the panel waits (stage 10, part 11)', async () => {
    const late = await queued({ createdAt: new Date(Date.now() - EVAL_RUN_WAIT_MS - 60_000) });
    expect(await runner().run(late, undefined, SCENARIOS)).toEqual({ outcome: 'failed:timeout' });
    expect(await row(late)).toMatchObject({ status: 'failed', error: 'timeout', startedAt: null });
    expect((await row(late)).finishedAt).not.toBeNull();
    // Taken already: nothing to do, as before.
    expect(await runner().run(late, undefined, SCENARIOS)).toEqual({ outcome: 'skipped' });
  });

  it('releases at the start of the worker the runs a restart left (stage 10, part 11)', async () => {
    const started = new Date();
    const before = new Date(started.getTime() - 60_000);
    const after = new Date(started.getTime() + 60_000);
    const running = await queued({ status: 'running', createdAt: before, startedAt: before });
    const waiting = await queued({ createdAt: before });
    const ownRun = await queued({ status: 'running', createdAt: before, startedAt: after });
    const newer = await queued({ createdAt: after });
    const over = await queued({
      status: 'done',
      createdAt: before,
      startedAt: before,
      finishedAt: before,
    });

    expect(await runner().releaseAbandoned(started)).toBeGreaterThanOrEqual(2);

    expect(await row(running)).toMatchObject({ status: 'failed', error: 'cancelled' });
    expect(await row(waiting)).toMatchObject({ status: 'failed', error: 'cancelled' });
    expect((await row(running)).finishedAt).not.toBeNull();
    expect((await row(ownRun)).status).toBe('running');
    expect((await row(newer)).status).toBe('queued');
    expect((await row(over)).status).toBe('done');
    // The release check of a new release leaves the runs of the running one alone.
    const checked = new EvalRunRunner(
      db,
      settingsStub({}),
      { active: () => Promise.resolve(PROMPTS) },
      model,
      QUIET,
      { AMIN_RELEASE_CHECK: true },
    );
    await checked.onApplicationBootstrap();
    expect((await row(newer)).status).toBe('queued');
  });
});"""),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 2: Проверить**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok; for f in eval-run-runner eval-runs-api worker-queue; do pnpm vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done`

Expected: `types-ok`, PASS.

- [ ] **Step 3: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -q -m "fix(ai-eval): the runs a restart of the worker left are released at its start, a late job does not start its run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Проверки и документы

- [ ] **Step 1: Проверка — один раз**

Run: `pnpm typecheck 2>&1 | tail -3; pnpm exec eslint <изменённые файлы>; pnpm exec prettier --check <изменённые файлы>; pnpm --filter @amin/admin exec vitest run 2>&1 | tail -5; pnpm build 2>&1 | tail -3`

Expected: типы чисты, eslint и prettier чисты, все тесты админки проходят, сборка без ошибок. Настоящий вывод — в итогах части карты этапа.

- [ ] **Step 2: Карта этапа**

Строка части 11 в таблицу «Части», итоги части и переносы в `README.md` этой папки.

- [ ] **Step 3: Коммит**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10
git commit -q -m "docs: stage 10 part 11 — the settings from the code: the plan, the map of the stage and the results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
