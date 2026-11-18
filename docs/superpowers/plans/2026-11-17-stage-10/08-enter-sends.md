# Этап 10, часть 8. Enter отправляет сообщение — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: простая часть — только админка; после автора координатор сливает). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `2b5ac2c`. Рабочая ветка `stage-10-part-8` (рабочее дерево `.worktrees/s10p8`). Миграций нет.

**Goal:** задача владельца 2026-11-19 «нужно отправлять сообщения в админке и в диалогах по нажатию на enter»: во всех полях, где оператор пишет сообщение клиенту или боту, Enter отправляет, Shift+Enter — новая строка.

**Architecture:** общее правило клавиши уже есть — `sendsOnEnter` (`apps/admin/src/conversations/composer-keys.ts`, этап 3): Enter без Shift/Alt/Ctrl/Cmd и не во время набора IME (`nativeEvent.isComposing`, `keyCode` 229). Поля подключают его в `onKeyDown` и зовут ту же функцию, что и кнопка; она сама не отправляет пустой текст и повторно во время отправки.

**Tech Stack:** React 19, Mantine, Vitest 5, Testing Library. Новых зависимостей нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`step-script.mjs`), коммит на задачу; выводы ниже — из этого прогона.

## Поля сообщений админки (поиск `Textarea` в `apps/admin/src`)

| Поле | Файл | Было | Часть 8 |
| --- | --- | --- | --- |
| Ответ клиенту в диалоге (WhatsApp, Instagram) | `conversations/reply-form.tsx` | Enter уже отправляет (`sendsOnEnter`), подсказка в placeholder и у кнопки, тесты `pages/conversation-composer.spec.tsx` (Enter, Shift+Enter, IME, пустое) | без изменений |
| Тестовый чат AI | `ai/test-chat-tab.tsx` | Enter — новая строка, отправка только кнопкой | Enter отправляет; placeholder «Напишите как клиент — Enter отправляет, Shift+Enter — новая строка» |
| Новый текст своего сообщения клиенту (правка в течение 15 минут) | `conversations/message-item.tsx` (`EditForm`) | Enter — новая строка, сохранение только кнопкой | Enter сохраняет; подсказка под полем «Enter — сохранить, Shift+Enter — новая строка» |

Не сообщения и не трогаются: комментарий и заметка заявки (`pages/lead-page.tsx`), заметки сделки (`deals/notes-block.tsx`), причина потери сделки, промпты, настройки, база знаний, окно отеля турфирмы. Других сочетаний (Ctrl/Cmd+Enter) в полях сообщений нет.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Правило клавиши | `sendsOnEnter` из `composer-keys.ts` во всех трёх полях | Одно правило с полем ответа; IME и сочетания уже учтены |
| Пустой текст и отправка в пути | Не отправляются: тестовый чат — `submit` (`trimmed === ''` или `busy`, где `busy` — отправка или ожидание ответа; поле в это время выключено); правка — `submit` (`trimmed === ''` или `save.isPending`) — те же условия, что у выключенной кнопки | Задание |
| Enter на пустом поле | `preventDefault` — новой строки нет, отправки нет | Как в поле ответа |

## Global Constraints

1. Меняется только `apps/admin`; API, контракты, список отелей, цены и заявки не трогаются.
2. Полный `pnpm check` не запускается (решение владельца 2026-11-19 — его делает CI): все тесты админки одним прогоном, типы админки, eslint и prettier по изменённым файлам, сборка админки.

---
### Task 1: Enter отправляет в тестовом чате и сохраняет правку сообщения

**Files:**
- Modify: `apps/admin/src/ai/test-chat-tab.tsx`, `apps/admin/src/i18n/ru-ai.ts`, `apps/admin/src/conversations/message-item.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/ai/test-chat-tab.spec.tsx`, `apps/admin/src/pages/conversation-edit.spec.tsx`

- [ ] **Step 1: Написать падающие тесты**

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

edit('apps/admin/src/ai/test-chat-tab.spec.tsx', [
    ("import { screen, waitFor, within } from '@testing-library/react';\n",
     "import { fireEvent, screen, waitFor, within } from '@testing-library/react';\n"),
    ("  it('waits while the turn runs, asking again, and marks a voice message', async () => {\n",
     """  it('sends the message on Enter, as the button does', async () => {
    const { api, user } = await openTestChat();
    api.on('POST', '/test-chat/turns', { status: 202, body: { id: TURN_1, status: 'queued' } });
    api.on('GET', `/test-chat/turns/${TURN_1}`, {
      status: 200,
      body: done(TURN_1, 'Нашёл 2 варианта: №1 и №2'),
    });
    const field = screen.getByRole('textbox', { name: 'Сообщение клиента' });
    expect(field).toHaveAttribute(
      'placeholder',
      'Напишите как клиент — Enter отправляет, Shift+Enter — новая строка',
    );

    await user.type(field, 'Хочу в Турцию{Enter}');

    expect(await screen.findByText('Нашёл 2 варианта: №1 и №2')).toBeInTheDocument();
    expect(posts(api).map((call) => call.body)).toEqual([
      { messages: [{ author: 'customer', text: 'Хочу в Турцию', voice: false }], shown: [] },
    ]);
  });

  it('starts a new line on Shift+Enter, and sends nothing empty or composing on Enter', async () => {
    const { api, user } = await openTestChat();
    const field = screen.getByRole('textbox', { name: 'Сообщение клиента' });

    await user.type(field, '   {Enter}');
    expect(field).toHaveValue('   ');
    await user.clear(field);
    await user.type(field, 'Первая{Shift>}{Enter}{/Shift}вторая');
    expect(field).toHaveValue('Первая\\nвторая');
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });

    expect(field).toHaveValue('Первая\\nвторая');
    expect(posts(api)).toEqual([]);
  });

  it('waits while the turn runs, asking again, and marks a voice message', async () => {
"""),
])

edit('apps/admin/src/pages/conversation-edit.spec.tsx', [
    ("  it('offers no edit of another’s message, an old one, one not sent, or the customer’s', async () => {\n",
     """  it('saves the new text on Enter, starts a new line on Shift+Enter, and saves nothing empty', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [mine(2)]);
    api.on('PATCH', `/conversations/${ID}/messages/${SENT}`, {
      status: 200,
      body: { messageId: SENT },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const article = await screen.findByRole('article');
    const edits = () =>
      calls(api, `PATCH /api/conversations/${ID}/messages/${SENT}`).map((call) => call.body);

    await user.click(within(article).getByRole('button', { name: 'Изменить' }));
    const field = within(article).getByRole('textbox', { name: 'Новый текст сообщения' });
    expect(
      within(article).getByText('Enter — сохранить, Shift+Enter — новая строка'),
    ).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '  {Enter}');
    expect(field).toHaveValue('  ');
    await user.clear(field);
    await user.type(field, 'Есть тур{Shift>}{Enter}{/Shift}в Анталью');
    expect(field).toHaveValue('Есть тур\\nв Анталью');
    expect(edits()).toEqual([]);
    await user.type(field, '{Enter}');

    await waitFor(() => expect(within(article).queryByRole('textbox')).not.toBeInTheDocument());
    expect(edits()).toEqual([{ text: 'Есть тур\\nв Анталью' }]);
  });

  it('offers no edit of another’s message, an old one, one not sent, or the customer’s', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/ai/test-chat-tab.spec.tsx apps/admin/src/pages/conversation-edit.spec.tsx > /dev/null
pnpm --filter @amin/admin exec vitest run src/ai/test-chat-tab.spec.tsx src/pages/conversation-edit.spec.tsx 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: FAIL — Enter в обоих полях даёт новую строку, подсказок нет. Настоящий вывод: `edited`; `Tests  3 failed | 8 passed (11)` — три новых теста.

- [ ] **Step 2: Enter в обоих полях**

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

edit('apps/admin/src/ai/test-chat-tab.tsx', [
    ("import { type FormEvent, useState } from 'react';\n",
     "import { type FormEvent, type KeyboardEvent, useState } from 'react';\n"),
    ("import { getTestTurn, startTestTurn } from '../api/test-chat.js';\n",
     "import { getTestTurn, startTestTurn } from '../api/test-chat.js';\n"
     "import { sendsOnEnter } from '../conversations/composer-keys.js';\n"),
    ("""  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === '' || busy) return;
    send.mutate({ author: 'customer', text: trimmed, voice });
  };
""",
     """  // Enter and the button send alike: nothing empty, nothing while a turn is under way.
  const submit = () => {
    const trimmed = text.trim();
    if (trimmed === '' || busy) return;
    send.mutate({ author: 'customer', text: trimmed, voice });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };
  // Enter sends, Shift+Enter is a new line, as in the field of a reply (the owner, 2026-11-19).
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!sendsOnEnter(event)) return;
    event.preventDefault();
    submit();
  };
"""),
    ("                onChange={(event) => setText(event.currentTarget.value)}\n                disabled={busy}\n",
     "                onChange={(event) => setText(event.currentTarget.value)}\n"
     "                onKeyDown={onKeyDown}\n                disabled={busy}\n"),
])

edit('apps/admin/src/i18n/ru-ai.ts', [
    ("    placeholder: 'Напишите как клиент',\n",
     "    placeholder: 'Напишите как клиент — Enter отправляет, Shift+Enter — новая строка',\n"),
])

edit('apps/admin/src/conversations/message-item.tsx', [
    ("import { AiTracePanel } from './ai-trace-panel.js';\n",
     "import { AiTracePanel } from './ai-trace-panel.js';\nimport { sendsOnEnter } from './composer-keys.js';\n"),
    ("""  const trimmed = text.trim();
  return (
    <Stack gap={4}>
      <Textarea
        label={t('conversations.message.editLabel')}
        rows={3}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        maxLength={REPLY_MAX_LENGTH}
      />
""",
     """  const trimmed = text.trim();
  // Enter and the button save alike: nothing empty, nothing while a save is under way.
  const submit = () => {
    if (trimmed === '' || save.isPending) return;
    save.mutate({ messageId: message.id, text: trimmed }, { onSuccess: onDone });
  };
  return (
    <Stack gap={4}>
      <Textarea
        label={t('conversations.message.editLabel')}
        description={t('conversations.message.editHint')}
        rows={3}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          // Enter saves, Shift+Enter is a new line, as in the field of a reply (2026-11-19).
          if (!sendsOnEnter(event)) return;
          event.preventDefault();
          submit();
        }}
        maxLength={REPLY_MAX_LENGTH}
      />
"""),
    ("""          onClick={() =>
            save.mutate({ messageId: message.id, text: trimmed }, { onSuccess: onDone })
          }
""",
     "          onClick={submit}\n"),
])

edit('apps/admin/src/i18n/ru.ts', [
    ("      editLabel: 'Новый текст сообщения',\n",
     "      editLabel: 'Новый текст сообщения',\n"
     "      editHint: 'Enter — сохранить, Shift+Enter — новая строка',\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/ai/test-chat-tab.tsx apps/admin/src/i18n/ru-ai.ts apps/admin/src/conversations/message-item.tsx apps/admin/src/i18n/ru.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/admin exec vitest run src/ai/test-chat-tab.spec.tsx src/pages/conversation-edit.spec.tsx src/pages/conversation-composer.spec.tsx 2>&1 | grep -E "Test Files |Tests |FAIL" | head -5`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  15 passed (15)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-17-stage-10/08-enter-sends.md
git commit -q -m "feat(admin): Enter sends in the test chat and saves the edit of a message, Shift+Enter is a new line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: см. итоги части в карте этапа.

---
### Task 2: Проверка админки и документы

- [ ] **Step 1: Проверка — один раз**

Run: `pnpm --filter @amin/admin exec vitest run 2>&1 | tail -5; pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm exec eslint <изменённые файлы>; pnpm exec prettier --check <изменённые файлы>; pnpm --filter @amin/admin build 2>&1 | tail -3`

Expected: все тесты админки проходят, `types-ok`, eslint и prettier чисты, сборка без ошибок. Настоящий вывод — в итогах части карты этапа.

- [ ] **Step 2: Карта этапа**

Строка части 8 в таблицу «Части» и итоги части в `README.md` этой папки.

- [ ] **Step 3: Коммит**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10
git commit -q -m "docs: stage 10 part 8 — Enter sends: the plan, the map of the stage and the results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
