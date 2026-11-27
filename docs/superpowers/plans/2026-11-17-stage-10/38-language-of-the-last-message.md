# Этап 10, часть 38 — язык последнего сообщения клиента: твёрдая строка хода

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Простая часть (подсказка модели о языке), но с миграцией текста `system.style` (0078). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** Задание координатора 2026-11-28: живой `ai-eval` на сервере после выкладки части 37, сценарий `ru-150-russian-after-kyrgyz` — клиент «Саламатсызбы! Түркияга барабыз, эки чоң киши жана бир бала.», бот по-кыргызски спрашивает возраст, клиент «ребёнку 8», бот снова по-кыргызски («Балаңыз 8 жашта экен, түшүндүм…») — нарушение `language`. Тот же случай, что жалоба владельца 26.11 («детям 1, 8, 10» → ответ по-кыргызски).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-38` от `main` (`2460e9bc`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `2460e9bc`)

1. Код язык определил верно: `languageOfText('ребёнку 8')` = `ru` (`RUSSIAN_WITH_NUMBER`, часть 37a). Но строка хода (`languageLine`) одна на все случаи: «- Язык клиента, по оценке системы: русский. Это подсказка: отвечай на языке последнего содержательного сообщения клиента.», а блок `STYLE_ONCE_MIXED` активного `system.style` (v5, миграция 0077) добавляет «- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.» — модель продолжает на языке диалога.
2. `languageOf(texts)` получает сказанное клиентом (`saidIn`: текст и расшифровка голосового) по всем его сообщениям истории, новые первыми; просьба о языке (`askedLanguageOf`) — по всем, иначе первое из пяти последних, что язык показывает (`languageOfText`). Откуда взят язык — из последнего сообщения или из раннего, — она не говорит.
3. Серия: история хода — новые первыми; сообщения клиента после последнего ответа бота (или менеджера) — это сообщения хода (так их уже считает `breakLine`: `history.findIndex((message) => message.author !== 'customer')`). Сообщение, исправленное после ответа (`EDITED_MARK`), — ход без новых сообщений: тогда «последнее» — самое новое сообщение клиента.
4. Латиница и английский: `languageOfText` даёт `null` («Hello! A tour to Turkey, please», «Turkiyaga tur barby», «ok») — в твёрдый случай такие сообщения не попадут; язык возьмётся из раннего сообщения как подсказка.
5. Строку хода проверяют тесты `ai-language.spec.ts`, `ai-context.spec.ts`, `ai-eval-handoff-later.spec.ts` (ru-150), `test/ai-context.int-spec.ts`. Язык списка (`ToolContext.language`, часть 37b) берётся из `AiContext.language` — значение не меняется.
6. Последняя миграция `main` — 0077 (78 миграций; журнал `when` 0077 — `1795739000000`). Активный `system.style` — v5.

## Решения автора

1. **`languageOfTurn(texts, fresh)`** (`ai-context.ts`): язык — тот же, что у `languageOf`, и как он прочитан (`LanguageBy`): `asked` — клиент просил язык; `last` — его показало сообщение хода (первые `fresh` текстов, не меньше одного — самый новый; из серии — самое новое, что язык показывает: «ок» после «детям 1, 8, 10» — русский); `earlier` — более раннее сообщение. `null` — язык не показало ничего.
2. **Строка хода** (`languageLine`): `last` — «- Последнее сообщение клиента - на русском (определила система): отвечай по-русски, даже если раньше диалог шёл на другом языке.» (так же для кыргызского); `asked` — «- Клиент просил отвечать на русском (определила система): отвечай по-русски, пока он не попросит другой язык.»; `earlier` и язык, сохранённый у клиента (`source.language`), — прежняя подсказка; ничего — прежнее «система не определила». Тире в строке короткое (« - »), как в текстах промптов после 0064: блок `system.style` цитирует строку дословно.
3. **Миграция 0078** — новая версия АКТИВНОГО `system.style` (по 0066): строка 0077 «…только подсказка: язык последнего сообщения клиента главнее.» заменена на «- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.» (`STYLE_LANGUAGE_LINE`; `STYLE_ONCE_MIXED` остаётся текстом 0077 — его сверяет тест миграции 0077). Текст без этой строки (администратора) и повторный прогон — без новой версии. Схема не меняется, снимок — копия 0077 с новыми `id`/`prevId`, `when` 0078 — `1795818000000` (больше 0077, не позже прогона).
4. `AI_RULES`, eval (ru-150 остаётся), язык списка — не меняются.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живая модель и поставщики не используются.
3. Миграция 0078 — только новая версия `system.style`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/38-language-of-the-last-message.md`, рабочая папка — корень ветки.

---

### Task 1: Язык последнего сообщения — твёрдая строка хода

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts` (`LanguageBy`, `languageOfTurn`, `LANGUAGE_WORDS`, `assembleContext`, `languageLine`)
- Test: `apps/api/src/ai/ai-language.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`, `apps/api/test/ai-context.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
  languageOf,
  languageOfText,
```

Стало:

```ts
  languageOf,
  languageOfText,
  languageOfTurn,
```

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
const written = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});
```

Стало:

```ts
const written = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});
/** A reply of the AI: the customer's messages after it are those of the turn (stage 10, part 38). */
const replied = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'ai',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});
```

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
    expect(context.language).toBe('ru');
    expect(context.input.at(-1)!.content).toContain('Язык клиента, по оценке системы: русский.');
```

Стало:

```ts
    expect(context.language).toBe('ru');
    expect(context.input.at(-1)!.content).toContain(
      '- Последнее сообщение клиента - на русском (определила система)',
    );
```

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
  it('gives the code’s reading as a hint, and the rule of the last message', () => {
    expect(turnOf({}, [written('m1', 1, 'Түркияга тур канча турат?')])).toContain(
      '- Язык клиента, по оценке системы: кыргызский. Это подсказка: отвечай на языке последнего содержательного сообщения клиента.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Нужен тур в Турцию на неделю')]),
    ).toContain(
      '- Язык клиента, по оценке системы: русский. Это подсказка: отвечай на языке последнего содержательного сообщения клиента.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Hello! A tour to Turkey, please')]),
    ).toContain(
      '- Язык клиента система не определила: отвечай на языке последнего содержательного сообщения клиента.',
    );
  });
```

Стало:

```ts
  it('tells the language of the last message firmly, the reading of an earlier one as a hint (stage 10, part 38)', () => {
    expect(turnOf({}, [written('m1', 1, 'Түркияга тур канча турат?')])).toContain(
      '- Последнее сообщение клиента - на кыргызском (определила система): отвечай по-кыргызски, даже если раньше диалог шёл на другом языке.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Нужен тур в Турцию на неделю')]),
    ).toContain(
      '- Последнее сообщение клиента - на русском (определила система): отвечай по-русски, даже если раньше диалог шёл на другом языке.',
    );
    // «ок» after the AI's reply tells nothing: the earlier message decides, as a hint.
    expect(
      turnOf({ language: null }, [
        written('m3', 3, 'ок'),
        replied('m2', 2, 'Куда смотрим?'),
        written('m1', 1, 'Нужен тур в Турцию на неделю'),
      ]),
    ).toContain(
      '- Язык клиента, по оценке системы: русский. Это подсказка: отвечай на языке последнего содержательного сообщения клиента.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Hello! A tour to Turkey, please')]),
    ).toContain(
      '- Язык клиента система не определила: отвечай на языке последнего содержательного сообщения клиента.',
    );
  });

  it('answers «ребёнку 8» after a Kyrgyz message in Russian, firmly (ai-eval ru-150, 28.11)', () => {
    const turn = turnOf({}, [
      written('m3', 3, 'ребёнку 8'),
      replied('m2', 2, 'Балаңыз нече жашта?'),
      written('m1', 1, 'Саламатсызбы! Түркияга барабыз, эки чоң киши жана бир бала.'),
    ]);

    expect(turn).toContain(
      '- Последнее сообщение клиента - на русском (определила система): отвечай по-русски',
    );
    expect(turn).not.toContain('по оценке системы');
  });

  it('reads the newest message of a series that tells a language: «ок» after «детям 1, 8, 10»', () => {
    const turn = turnOf({}, [
      written('m4', 4, 'ок'),
      written('m3', 3, 'детям 1, 8, 10'),
      replied('m2', 2, 'Балдар нече жашта?'),
      written('m1', 1, 'Хайнанга барабыз, 4 чоң киши'),
    ]);

    expect(turn).toContain('- Последнее сообщение клиента - на русском (определила система)');
  });

  it('keeps an English message after a Kyrgyz one a hint, never an order of Kyrgyz or Russian', () => {
    const turn = turnOf({ language: null }, [
      written('m3', 3, 'Hello, how much is it for two?'),
      replied('m2', 2, 'Кайсы айда барасыз?'),
      written('m1', 1, 'Түркияга тур канча турат?'),
    ]);

    expect(turn).toContain('- Язык клиента, по оценке системы: кыргызский. Это подсказка:');
    expect(turn).not.toContain('Последнее сообщение клиента - на');
  });

  it('tells a language the customer asked for as the customer’s request', () => {
    expect(
      turnOf({}, [
        written('m3', 3, 'ок'),
        replied('m2', 2, 'Кайсы айда барасыз?'),
        written('m1', 1, 'Отвечайте, пожалуйста, на русском'),
      ]),
    ).toContain(
      '- Клиент просил отвечать на русском (определила система): отвечай по-русски, пока он не попросит другой язык.',
    );
  });

  it('reads the language of the turn: the last message, an earlier one or the customer’s request', () => {
    expect(languageOfTurn(['ребёнку 8', 'Саламатсызбы! Түркияга барабыз'], 1)).toEqual({
      language: 'ru',
      by: 'last',
    });
    expect(languageOfTurn(['ок', 'детям 1, 8, 10', 'Түркияга барабыз'], 2)).toEqual({
      language: 'ru',
      by: 'last',
    });
    expect(languageOfTurn(['ок', 'Түркияга барабыз'], 1)).toEqual({
      language: 'ky',
      by: 'earlier',
    });
    // A message edited after the AI's reply: no message after it, the newest is read.
    expect(languageOfTurn(['Түркияга барабыз'], 0)).toEqual({ language: 'ky', by: 'last' });
    expect(languageOfTurn(['ок', 'Отвечайте на русском', 'Түркияга барабыз'], 1)).toEqual({
      language: 'ru',
      by: 'asked',
    });
    expect(languageOfTurn(['да', 'ok'], 2)).toBeNull();
  });

  it('never takes English or another Latin text for the language of the last message', () => {
    for (const text of ['Hello, how much is it for two?', 'Turkiyaga tur barby', 'ok', '👍']) {
      expect([text, languageOfText(text)]).toEqual([text, null]);
      expect([text, languageOfTurn([text, 'Түркияга тур канча турат?'], 1)]).toEqual([
        text,
        { language: 'ky', by: 'earlier' },
      ]);
    }
  });
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(turn.content).toContain('Язык клиента, по оценке системы: русский.');
```

Стало:

```ts
    expect(turn.content).toContain('Последнее сообщение клиента - на русском (определила система)');
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(turn.content).toContain('Язык клиента, по оценке системы: кыргызский.');
```

Стало:

```ts
    // The message edited after the reply is the newest of the customer: its language is firm.
    expect(turn.content).toContain(
      'Последнее сообщение клиента - на кыргызском (определила система)',
    );
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
    expect(sent(russian.requests.slice(-1))).toContain('Язык клиента, по оценке системы: русский.');
```

Стало:

```ts
    // Stage 10, part 38: the language of the last message is no hint.
    expect(sent(russian.requests.slice(-1))).toContain(
      'Последнее сообщение клиента - на русском (определила система)',
    );
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
    expect(turn).toContain('Язык клиента, по оценке системы: кыргызский.');
```

Стало:

```ts
    expect(turn).toContain('Последнее сообщение клиента - на кыргызском (определила система)');
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/ai-language.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: падают — `languageOfTurn` не экспортирован (`languageOfTurn is not a function`), строки «Последнее сообщение клиента» нет.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  for (const text of texts.slice(0, LANGUAGE_MESSAGES)) {
    const told = languageOfText(text);
    if (told !== null) return told;
  }
  return null;
}
```

Стало:

```ts
  for (const text of texts.slice(0, LANGUAGE_MESSAGES)) {
    const told = languageOfText(text);
    if (told !== null) return told;
  }
  return null;
}

/**
 * How the language of the turn was read (stage 10, part 38): `asked` — the customer asked for it;
 * `last` — a message of the turn told it; `earlier` — an earlier message, or none and the language
 * stored for the customer.
 */
export type LanguageBy = 'asked' | 'last' | 'earlier';

/**
 * The language of the turn — that of languageOf — and how it was read (stage 10, part 38; the live
 * `ai-eval` ru-150 of 28.11: «ребёнку 8» after a Kyrgyz message was read as Russian, the hint said
 * so, and the reply went in Kyrgyz). `texts` — what the customer said, newest first; `fresh` — how
 * many of them are of the turn (after the latest reply), at least the newest: a message edited after
 * the reply is a turn without a new one. Of a series, the newest message that tells a language.
 */
export function languageOfTurn(
  texts: readonly string[],
  fresh: number,
): { language: CustomerLanguage; by: LanguageBy } | null {
  const language = languageOf(texts);
  if (language === null) return null;
  if (texts.some((text) => askedLanguageOf(text) !== null)) return { language, by: 'asked' };
  const told = texts
    .slice(0, Math.min(Math.max(fresh, 1), LANGUAGE_MESSAGES))
    .some((text) => languageOfText(text) !== null);
  return { language, by: told ? 'last' : 'earlier' };
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  const fromCustomer = history.filter((message) => message.author === 'customer');
  const language = languageOf(fromCustomer.map(saidIn)) ?? source.language;
```

Стало:

```ts
  const fromCustomer = history.filter((message) => message.author === 'customer');
  // The customer's messages of the turn: those after the latest message of the AI or a manager.
  const answered = history.findIndex((message) => message.author !== 'customer');
  const read = languageOfTurn(
    fromCustomer.map(saidIn),
    answered === -1 ? history.length : answered,
  );
  const language = read?.language ?? source.language;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    languageLine(language),
```

Стало:

```ts
    languageLine(language, read?.by ?? 'earlier'),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
/**
 * The language of the customer as the code reads it — a hint (stage 9, part 1): the model picks the
 * language of its reply (AI_RULES), English or Kazakh too, which the code does not tell.
 */
function languageLine(language: CustomerLanguage | null): string {
  const rule = 'отвечай на языке последнего содержательного сообщения клиента.';
  if (language === null) return `- Язык клиента система не определила: ${rule}`;
  const name = language === 'ky' ? 'кыргызский' : 'русский';
  return `- Язык клиента, по оценке системы: ${name}. Это подсказка: ${rule}`;
}
```

Стало:

```ts
/** The words of a language in the line of the turn. */
const LANGUAGE_WORDS = {
  ru: { name: 'русский', of: 'русском', how: 'по-русски' },
  ky: { name: 'кыргызский', of: 'кыргызском', how: 'по-кыргызски' },
} as const;

/**
 * The language of the customer as the code reads it (stage 9, part 1; stage 10, part 38): told by
 * the last message of the turn, or asked for — firm, the reply goes in it even when the dialogue
 * went in another (the block of the style, migration 0078, names the line); read of an earlier
 * message — a hint: the model picks the language of its reply (AI_RULES), English or Kazakh too,
 * which the code does not tell. The hyphen short: the style quotes the line word for word.
 */
function languageLine(language: CustomerLanguage | null, by: LanguageBy): string {
  const rule = 'отвечай на языке последнего содержательного сообщения клиента.';
  if (language === null) return `- Язык клиента система не определила: ${rule}`;
  const { name, of, how } = LANGUAGE_WORDS[language];
  if (by === 'asked') {
    return `- Клиент просил отвечать на ${of} (определила система): отвечай ${how}, пока он не попросит другой язык.`;
  }
  if (by === 'last') {
    return `- Последнее сообщение клиента - на ${of} (определила система): отвечай ${how}, даже если раньше диалог шёл на другом языке.`;
  }
  return `- Язык клиента, по оценке системы: ${name}. Это подсказка: ${rule}`;
}
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/api/test/ai-context.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the language of the last message of the turn is no hint - a firm line of the turn; an earlier message, a hint as before

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Строка о языке в `system.style` (миграция 0078), карта этапа

**Files:**
- Create: `apps/api/drizzle/0078_style_language_line.sql`, `apps/api/drizzle/meta/0078_snapshot.json` (копия `0077_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-language-line.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`STYLE_LANGUAGE_LINE`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-edit-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-language-line.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STYLE_LANGUAGE_LINE, STYLE_ONCE_MIXED } from './prompt-additions.js';

const MIGRATION_0078 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0078_style_language_line.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the line of the language of the turn in the style (stage 10, part 38)', () => {
  it('is the text of migration 0078, word for word: the line of 0077 replaced in the active style', () => {
    const [was, now] = STYLE_LANGUAGE_LINE;
    expect(quotedIn(MIGRATION_0078)).toEqual([was, now]);
    expect(MIGRATION_0078).toContain(`WHERE "key" = 'system.style' AND "active"`);
    expect(STYLE_ONCE_MIXED.split('\n')).toContain(was);
  });

  it('names the firm line of the turn as the code writes it, the hint as a hint', () => {
    const [was, now] = STYLE_LANGUAGE_LINE;
    expect(was).toContain('только подсказка: язык последнего сообщения клиента главнее');
    expect(now).toContain(
      'Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке.',
    );
    expect(now).toContain(
      'Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.',
    );
    expect(now).not.toMatch(/[—–\n]/u);
    expect(now.startsWith('- ')).toBe(true);
  });
});
```

Счётчики миграций и версий (0078 — 79-я миграция; `system.style` — 6-я версия):

```bash
sed -i '' \
  -e "s/{ count: '78' }/{ count: '79' }/" \
  -e 's/{ applied: 78 }/{ applied: 79 }/' \
  -e 's/part 37a: 0077\.$/part 37a: 0077; part 38: 0078./' \
  -e 's/toEqual({ applied: 27 })/toEqual({ applied: 28 })/' \
  -e 's/toEqual({ applied: 24 })/toEqual({ applied: 25 })/' \
  -e 's/toEqual({ applied: 23 })/toEqual({ applied: 24 })/' \
  -e 's/toEqual({ applied: 18 })/toEqual({ applied: 19 })/' \
  -e 's/toEqual({ applied: 16 })/toEqual({ applied: 17 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 37a: 0077\.$/part 37a: 0077; part 38: 0078./' \
  -e 's/toEqual({ applied: 32 })/toEqual({ applied: 33 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 37a: the handoff later, the greeting once (0077)\.$/part 37a: the handoff later, the greeting once (0077); part 38: the language line of the style (0078)./' \
  -e 's/toBe(38);/toBe(39);/' \
  -e 's/{ applied: 38 }/{ applied: 39 }/' \
  apps/api/test/hotel-tables.int-spec.ts
sed -i '' \
  -e 's/the handoff later, the greeting once\.$/the handoff later, the greeting once; 0078 (part 38): the language line./' \
  -e "s/'system.style': 5,/'system.style': 6,/" \
  apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts
grep -c "count: '79'" apps/api/test/migrate.int-spec.ts; grep -c "part 38: 0078" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "'system.style': 6," apps/api/test/ai-context.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts; grep -c "(0078)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`, `1`, `1`; `1`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  STYLE_KYRGYZ_LINE,
  STYLE_ONCE_MIXED,
```

Стало:

```ts
  STYLE_KYRGYZ_LINE,
  STYLE_LANGUAGE_LINE,
  STYLE_ONCE_MIXED,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0077 (stage 10, part 37a): the greeting once, two languages, a voice message.
      { key: 'system.style', version: 5, active: true },
```

Стало:

```ts
      // Migration 0077 (stage 10, part 37a): the greeting once, two languages, a voice message.
      { key: 'system.style', version: 5, active: false },
      // Migration 0078 (stage 10, part 38): the line of the language of the turn.
      { key: 'system.style', version: 6, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30),
      // its fifth of 0077 (part 37a).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 6, 'Свой стиль', true)",
      );
```

Стало:

```ts
      // The style's third version is of 0064 (stage 10, part 25), its fourth of 0068 (part 30),
      // its fifth of 0077 (part 37a), its sixth of 0078 (part 38).
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 7, 'Свой стиль', true)",
      );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0077 (stage 10, part 37a).
      'system.style 5 false',
      'system.style 6 false',
      'system.style 7 true',
    ]);
```

Стало:

```ts
      // 0077 (stage 10, part 37a).
      'system.style 5 false',
      // 0078 (stage 10, part 38).
      'system.style 6 false',
      'system.style 7 false',
      'system.style 8 true',
    ]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 11, content: `Свой стиль.\n\n${STYLE_ONCE_MIXED}` },
    ]);
  });
});
```

Стало:

```ts
      { key: 'system.style', version: 11, content: `Свой стиль.\n\n${STYLE_ONCE_MIXED}` },
    ]);
  });

  it('makes the line of the language of the turn firm, once: 0078 run again changes nothing, an owner’s text without the line keeps its version (stage 10, part 38)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0077_handoff_greeting_language');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const styles = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.style' ORDER BY version",
      );
    const [was, now] = STYLE_LANGUAGE_LINE;
    const of0077 = await active();
    expect(of0077.find((row) => row.key === 'system.style')!.content).toContain(was);

    // 0078 alone: a migration after it may change other texts.
    const upTo0078 = await migrationsUpTo('0078_style_language_line');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0078.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0078.remove();
    }

    // The style, a version with the line replaced; the others as they were.
    expect(await active()).toEqual(
      of0077.map((row) =>
        row.key === 'system.style'
          ? { ...row, version: row.version + 1, content: row.content.replace(was, now) }
          : row,
      ),
    );
    const style = (await active()).find((row) => row.key === 'system.style')!.content;
    expect(style).toContain(now);
    expect(style).not.toContain('только подсказка');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0078_style_language_line.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0078 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await styles();
      await run0078();
      expect(await styles()).toEqual(once);
      // An administrator's text without the line: kept, no version.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.style'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.style', 10, 'Свой стиль.', true)",
      );
      await run0078();
    } finally {
      await client.end();
    }
    expect((await styles()).filter((row) => row.active)).toEqual([
      { version: 10, active: true, content: 'Свой стиль.' },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25), the fourth of 0068 (part 30), the fifth of 0077 (part 37a).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 5 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 6, active: true });

    // The other administrator opened the text at version 5 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 5 },
      other,
    );
```

Стало:

```ts
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25), the fourth of 0068 (part 30), the fifth of 0077 (part 37a), the sixth of 0078
    // (part 38).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 6 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 7, active: true });

    // The other administrator opened the text at version 6 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 6 },
      other,
    );
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
      [4, false],
      [5, false],
      [6, true],
    ]);
    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
```

Стало:

```ts
      [4, false],
      [5, false],
      [6, false],
      [7, true],
    ]);
    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
```

#### Правка `apps/api/test/prompts-edit-api.int-spec.ts`

Было:

```ts
      reason: 'PromptConflictError',
      baseVersion: 5,
    });
```

Стало:

```ts
      reason: 'PromptConflictError',
      baseVersion: 6,
    });
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-language-line.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0078_style_language_line.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Это главнее правила о допущении возраста: допущение - только для слов клиента, понятых верно.`;
```

Стало:

```ts
- Это главнее правила о допущении возраста: допущение - только для слов клиента, понятых верно.`;

/**
 * What migration 0078 replaces in the active `system.style` (stage 10, part 38; the live `ai-eval`
 * ru-150 of 28.11: «ребёнку 8» after a Kyrgyz message answered in Kyrgyz — the line of 0077 made the
 * line of the turn «only a hint»): [the line of STYLE_ONCE_MIXED; the firm line of the turn named,
 * the hint kept for a last message that told no language]. The texts of the migration, word for
 * word (prompt-additions-language-line.spec.ts).
 */
export const STYLE_LANGUAGE_LINE: readonly [string, string] = [
  '- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.',
  '- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.',
];
```

Создайте `apps/api/drizzle/0078_style_language_line.sql`:

```sql
-- By hand (stage 10, part 38; the live `ai-eval` ru-150 of 28.11 after part 37: «ребёнку 8» after
-- a Kyrgyz message was read as Russian, the line of the turn said so as a hint, the line of 0077
-- said the hint is «only a hint», and the reply went in Kyrgyz): a new version of the ACTIVE
-- `system.style` with the line of the language of the block of 0077 replaced - the firm line of
-- the turn «Последнее сообщение клиента - на …» is no hint, «Язык клиента, по оценке системы» a
-- hint when the last message told no language (src/ai/prompt-additions.ts, STYLE_LANGUAGE_LINE:
-- the same texts, a test compares them). As 0066: the copy of the active text with the line
-- replaced; the same as the active text (no such line - an administrator's text, or the migration
-- run again) - nothing changes; else the active version off (the partial unique index of one
-- active version allows no moment with two) and the copy the next version, active. The version
-- before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0078" AS
SELECT replace(
  "content",
  $prompt$- Строка «Язык клиента, по оценке системы» - только подсказка: язык последнего сообщения клиента главнее.$prompt$,
  $prompt$- Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке. Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.style' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0078"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.style' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.style' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0078");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.style', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.style'), "content", true
FROM "prompts_0078";--> statement-breakpoint
DROP TABLE "prompts_0078";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0077_handoff_greeting_language",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0077_handoff_greeting_language",
      "breakpoints": true
    },
    {
      "idx": 78,
      "version": "7",
      "when": 1795818000000,
      "tag": "0078_style_language_line",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0077_snapshot.json','utf8'));d.prevId=d.id;d.id='7c3e9a52-4d1b-4e87-b9f0-0078d2a6c4e1';fs.writeFileSync('apps/api/drizzle/meta/0078_snapshot.json',JSON.stringify(d,null,2))"
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Миграции нет. Eval ky-10 | `stage-10-part-37` |
```

Стало:

```md
Миграции нет. Eval ky-10 | `stage-10-part-37` |
| 38 | `38-language-of-the-last-message.md` | Живой `ai-eval` 28.11 после части 37, ru-150 («ребёнку 8» после кыргызского — ответ по-кыргызски; тот же случай, что «детям 1, 8, 10» владельца): код язык определил, но строка хода была подсказкой, а блок 0077 называл её «только подсказка». `languageOfTurn`: язык показало последнее сообщение хода (сообщения клиента после ответа бота или менеджера, из серии — самое новое, что язык показывает; исправленное сообщение — самое новое) — твёрдая строка «- Последнее сообщение клиента - на русском (определила система): отвечай по-русски, даже если раньше диалог шёл на другом языке.» (и по-кыргызски); просьба клиента — «Клиент просил отвечать на …»; язык раннего сообщения, сохранённый язык, английский и латиница (`null`) — прежняя подсказка. `system.style` (0078): строка 0077 «…только подсказка…» заменена (`STYLE_LANGUAGE_LINE`). Язык списка (37b), `AI_RULES`, eval не меняются | `stage-10-part-38` |
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`, `node $T/apply-step.mjs $P 2 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-language-line.spec.ts apps/api/src/ai/prompt-additions-handoff-later.spec.ts apps/api/src/ai/prompt-additions.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-api prompts-edit-api ai-context ai-tables schema deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, сборка, сверка, коммит**

```bash
pnpm typecheck 2>&1 | tail -2
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json' '*.md'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P .
git add -A apps/api docs
git commit -m "feat(ai): migration 0078 - the line of the language of the style names the firm line of the turn; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: типы без ошибок; `eslint-ok`; prettier — чисто; сборка проходит; `check-files` — 0 расхождений.

---

## Выводы применения

Применено один раз к ветке `stage-10-part-38` (worktree `.worktrees/s10p38`) от `main` `2460e9bc`, 2026-11-28.

- **Задача 1.** Шаг 2: `ai-language.spec.ts` — 7 failed | 11 passed (18), `TypeError: languageOfTurn is not a function`, строки «Последнее сообщение клиента» нет. Шаг 4: `types-ok`; `ai-language.spec.ts` 18/18, `ai-context.spec.ts` 33/33, `ai-eval-handoff-later.spec.ts` 7/7, `ai-eval.spec.ts` 47/47, `test/ai-context.int-spec.ts` 10/10. Шаг 5: `eslint-ok`; prettier при первом применении сжал одну правку `ai-context.spec.ts` в строку (100 знаков) — текст плана исправлен под неё, после — чисто. Коммит `db25117e`.
- **Задача 2.** Счётчики: `4`; `6`, `1`; `1`, `1`, `1`; `1`. Шаг 2: `ENOENT … 0078_style_language_line.sql`, no tests. Шаг 4: `types-ok`; `prompt-additions-language-line.spec.ts` 2/2, `prompt-additions-handoff-later.spec.ts` 4/4, `prompt-additions.spec.ts` 14/14; с базой по одному: migrate 31/31, hotel-tables 7/7, prompts-store 11/11, prompts-api 9/9, prompts-edit-api 5/5, ai-context 10/10, ai-tables 14/14, schema 12/12, deals-transfer 22/22; `drizzle-kit check` — «Everything's fine». Шаг 5: `pnpm typecheck` — admin и api Done; `eslint-ok`; prettier — чисто; `pnpm build` — admin и api Done; `check-files.mjs` — 2 files, 0 problem(s).
