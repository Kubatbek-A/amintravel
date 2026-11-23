# Этап 10, часть 21 — AI не даёт ссылку на политику данных

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть простая (правило ответа бота; список отелей, цены и заявки не меняются — заявка создаётся как раньше, меняется только текст ответа) — проверяющих нет.

**Источник.** Решение владельца 2026-11-23: строку «Как мы храним и используем ваши данные: https://<домен>/privacy» — «убрать совсем»: ни в WhatsApp/Instagram, ни в тестовом чате.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-21` от `main` `3736ba9c` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало» этого текста), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Ответ, создавший заявку (`AiTurn`) | Код дописывал «\n\nКак мы храним и используем ваши данные: https://<DOMAIN>/privacy» (на кыргызском — своя строка), если ни один ответ AI диалога ссылку ещё не содержал | Уходит так, как его написала модель |
| Сообщение хода модели (`assembleContext`) | Строка «- Политика данных: когда будешь просить имя для заявки, добавь в конце ответа строку «…» — один раз, раньше не давай.», пока ссылки не было | Строки нет; поле контекста `privacyLinked` и поле источника `privacyUrl` убраны |
| Проводка адреса | `PRIVACY_PAGE_URL` (Nest-токен из `DOMAIN` в `AiTurnModule`) внедрялся в `AiContextBuilder`, `AiTurn`, `TestChatRunner`; `TestChatWorld` и `ai-eval` передавали `privacyUrl` | Нет; файл `apps/api/src/privacy/privacy-link.ts` удалён целиком (`PRIVACY_PATH` из него использовал только `ai-context.ts`; страница `/privacy` объявлена в `PrivacyController` своей строкой `@Controller('privacy')`) |
| Тестовый чат | Тот же `AiTurn` — та же ссылка | Без ссылки (тот же `AiTurn`) |

**Не меняется.** Страница `/privacy` (`PrivacyController`, `privacy-page.ts`, исключение из префикса `/api`), реквизиты оператора (`storage.privacyOperator`), согласие (`consentAt`), миграции, промпты и `AI_RULES`, настройки. Новых настроек нет.

**Сознательно оставлено.** Текст самой страницы `/privacy` (`privacy-page.ts`) говорит: «В первом ответе ассистент сообщает, что данные используются для подбора тура, и даёт ссылку на эту страницу.» — это утверждённый владельцем текст политики (юрист, §17 вопрос 4), а страницу задание трогать запрещает; расхождение — вопрос владельцу в отчёте части.

## Global Constraints

1. Полный `pnpm check` не запускается (решение владельца 2026-11-19 и задание части): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, `pnpm build`.
2. Живая модель и сервер не используются. Миграций нет.
3. Промпты, `AI_RULES` и описания инструментов не меняются: инструкции модели (`instructions`) остаются прежними — кэш промпта не сбрасывается; меняется только сообщение хода (`developer`).

---

### Task 1: Ход AI и тестовый чат — без ссылки на политику

**Files:**
- Create: `apps/api/src/ai/ai-turn-lead-reply.spec.ts`
- Delete: `apps/api/src/ai/ai-turn-privacy.spec.ts`, `apps/api/src/privacy/privacy-link.ts`
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/ai-turn.module.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`, `apps/api/src/ai/test-chat/test-chat-world.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/privacy/privacy.controller.ts`, `apps/api/src/http/create-http-app.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-language.spec.ts`, `apps/api/src/ai/ai-context-photo.spec.ts`, `apps/api/src/ai/ai-context-voice.spec.ts`, `apps/api/src/ai/ai-turn-choice.spec.ts`, `apps/api/src/ai/ai-turn-stop.spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-turn-lead-reply.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { AiHandoff } from '../conversations/system-notes.js';
import type { AiContext } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import type { ToolCallResult } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelCall, modelText, ScriptedModelClient } from './scripted-model-client.js';

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Салам' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ky',
  firstReply: true,
};
const LEAD: AiHandoff = { reason: 'lead', leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d16' };

/**
 * A pass of the AI over `context`: the model calls `create_lead` first when `handoff` is given (the
 * tool answers with it), then says `said`.
 */
async function replyOf(context: AiContext, options: { said: string; handoff?: AiHandoff }) {
  const model = new ScriptedModelClient(
    options.handoff === undefined
      ? [modelText(options.said)]
      : [
          modelCall('create_lead', { offer: '№1', list: null, customer_name: 'Асель' }),
          modelText(options.said),
        ],
  );
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: () => Promise.resolve(),
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string): Promise<ToolCallResult> =>
      Promise.resolve({
        name,
        input: {},
        output: { status: 'created' },
        ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
      }),
  };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    tools,
    runs,
    settings as never,
    logger,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return {
    text: reply.text,
    handoff: reply.handoff,
    instructions: model.requests[0]?.instructions,
  };
}

/**
 * The AI gives no link to the privacy policy (stage 10, part 21; the owner, 2026-11-23: «убрать
 * совсем»): before, the code added it to the reply that made a lead (stage 6, parts 4 and 5d). The
 * same AiTurn answers WhatsApp, Instagram and the test chat.
 */
describe('the reply that makes a lead', () => {
  it('goes as the model said it, without a link to the privacy policy', async () => {
    const kyrgyz = await replyOf(CONTEXT, { said: 'Заявка оформлена.', handoff: LEAD });
    const russian = await replyOf(
      { ...CONTEXT, language: null },
      { said: 'Готово.', handoff: LEAD },
    );

    expect(kyrgyz.text).toBe('Заявка оформлена.');
    expect(kyrgyz.handoff?.reason).toBe('lead');
    expect(russian.text).toBe('Готово.');
    // The instructions of the model stay as they were: the cache of the prompt is not reset.
    expect(russian.instructions).toBe('Правила');
  });

  it('is like any other reply: a first reply carries no link either', async () => {
    expect((await replyOf(CONTEXT, { said: 'Саламатсызбы!' })).text).toBe('Саламатсызбы!');
  });
});
```

Удалите `apps/api/src/ai/ai-turn-privacy.spec.ts` (его проверки — ссылка у заявки, `withPrivacyLink`, `privacyPageUrl` — заменяет файл выше):

```bash
git rm -q apps/api/src/ai/ai-turn-privacy.spec.ts
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
  prompts: PROMPTS,
  offers: [],
  privacyUrl: null,
  now: at(30),
};
```

Стало:

```ts
  prompts: PROMPTS,
  offers: [],
  now: at(30),
};
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
  it('names the page of the privacy policy until a reply of the AI linked it', () => {
    const page = 'https://amin.example.com/privacy';
    const history = [message('m1', 'customer', 'Здравствуйте', 1)];
    const fresh = assembleContext({ ...SOURCE, history, privacyUrl: page });
    const kyrgyz = assembleContext({
      ...SOURCE,
      history: [message('m1', 'customer', 'Саламатсызбы, тур керек', 1)],
      privacyUrl: page,
    });
    const linked = assembleContext({
      ...SOURCE,
      aiReplied: true,
      history: [
        message('m3', 'customer', 'Асель Маматова', 3),
        message('m2', 'ai', `На чьё имя? Как мы храним и используем ваши данные: ${page}`, 2),
        ...history,
      ],
      privacyUrl: page,
    });
    const without = assembleContext({ ...SOURCE, history });

    expect(fresh.input.at(-1)!.content).toContain(
      `- Политика данных: когда будешь просить имя для заявки, добавь в конце ответа строку «Как мы храним и используем ваши данные: ${page}» — один раз, раньше не давай.`,
    );
    expect(kyrgyz.input.at(-1)!.content).toContain(
      `«Маалыматтарыңыз кантип сакталат жана колдонулат: ${page}»`,
    );
    expect(fresh.privacyLinked).toBe(false);
    expect(linked.privacyLinked).toBe(true);
    expect(linked.input.at(-1)!.content).not.toContain('Политика данных');
    expect(without.input.at(-1)!.content).not.toContain('Политика данных');
    // The link is a line of the turn's message, never of the instructions (the cache).
    expect(fresh.instructions).toBe(without.instructions);
  });
```

Стало:

```ts
  it('says nothing of the privacy policy: the AI gives no link to it (stage 10, part 21)', () => {
    const page = 'https://amin.example.com/privacy';
    const history = [message('m1', 'customer', 'Здравствуйте', 1)];
    const fresh = assembleContext({ ...SOURCE, history });
    const kyrgyz = assembleContext({
      ...SOURCE,
      history: [message('m1', 'customer', 'Саламатсызбы, тур керек', 1)],
    });
    // A conversation whose reply linked the page before the part: nothing of it either.
    const linked = assembleContext({
      ...SOURCE,
      aiReplied: true,
      history: [
        message('m3', 'customer', 'Асель Маматова', 3),
        message('m2', 'ai', `На чьё имя? Как мы храним и используем ваши данные: ${page}`, 2),
        ...history,
      ],
    });

    for (const context of [fresh, kyrgyz, linked]) {
      expect(context.input.at(-1)!.content).not.toContain('Политика данных');
      expect(context.input.at(-1)!.content).not.toContain('/privacy');
      expect(context.instructions).not.toContain('/privacy');
      expect(context).not.toHaveProperty('privacyLinked');
    }
    expect(kyrgyz.input.at(-1)!.content).not.toContain('Маалыматтарыңыз');
  });
```

#### Правка `apps/api/src/ai/ai-language.spec.ts`

Было:

```ts
  offers: [],
  privacyUrl: null,
  now: at(30),
```

Стало:

```ts
  offers: [],
  now: at(30),
```

#### Правка `apps/api/src/ai/ai-context-photo.spec.ts`

Было:

```ts
  offers: [],
  privacyUrl: null,
  now: at(30),
```

Стало:

```ts
  offers: [],
  now: at(30),
```

#### Правка `apps/api/src/ai/ai-context-voice.spec.ts`

Было:

```ts
  offers: [],
  privacyUrl: null,
  now: at(30),
```

Стало:

```ts
  offers: [],
  now: at(30),
```

#### Правка `apps/api/src/ai/ai-turn-choice.spec.ts`

Было:

```ts
  firstReply: false,
  privacyLinked: false,
};
```

Стало:

```ts
  firstReply: false,
};
```

#### Правка `apps/api/src/ai/ai-turn-stop.spec.ts`

Было:

```ts
  firstReply: false,
  privacyLinked: false,
};
```

Стало:

```ts
  firstReply: false,
};
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
const runId = randomBytes(3).toString('hex');
const PRIVACY_URL = 'https://example.test/privacy';
```

Стало:

```ts
const runId = randomBytes(3).toString('hex');
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
      QUIET,
      PRIVACY_URL,
    );
```

Стало:

```ts
      QUIET,
    );
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
    // The link of the privacy policy goes with a lead, not with the first reply (stage 6, part 5d).
    expect(row.reply).toBe(text);
    expect((model.requests[0]!.input as { content: string }[]).at(-1)!.content).toContain(
      `Политика данных: когда будешь просить имя для заявки, добавь в конце ответа строку «Как мы храним и используем ваши данные: ${PRIVACY_URL}»`,
    );
```

Стало:

```ts
    // The AI gives no link to the privacy policy (stage 10, part 21; the owner, 2026-11-23).
    expect(row.reply).toBe(text);
    expect((model.requests[0]!.input as { content: string }[]).at(-1)!.content).not.toContain(
      'Политика данных',
    );
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
    // The reply that makes the lead links the privacy policy (stage 6, part 5d).
    expect(row.reply).toBe(
      `Заявка оформлена, менеджер ответит.\n\nКак мы храним и используем ваши данные: ${PRIVACY_URL}`,
    );
```

Стало:

```ts
    // The reply that makes the lead goes as the model said it: no link (stage 10, part 21).
    expect(row.reply).toBe('Заявка оформлена, менеджер ответит.');
```

Применение: `node apply-step.mjs <план> 1 1 <ветка>`, `git rm`, затем `node apply-edits.mjs <план> 1 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm vitest run apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-turn-lead-reply.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -8`

Expected: падает новый тест `ai-context.spec.ts` — у источника без `privacyUrl` прежний код считает адрес заданным (`undefined !== null`) и пишет строку «Политика данных … undefined», поле `privacyLinked` есть. `ai-turn-lead-reply.spec.ts` проходит и на прежнем коде (без седьмого аргумента адреса нет) — это сторож: после правки кода ссылку дописать некуда.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { type StopList, stopList } from '../destinations/stopped-destinations.js';
import { PRIVACY_LINK_LEADS, PRIVACY_PAGE_URL, PRIVACY_PATH } from '../privacy/privacy-link.js';
```

Стало:

```ts
import { type StopList, stopList } from '../destinations/stopped-destinations.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  firstReply: boolean;
  /**
   * A reply of the AI in the history links the privacy policy already (stage 6, part 5d): the link
   * goes once — when the AI asks the name for a lead, and with the lead at the latest (AiTurn).
   */
  privacyLinked: boolean;
}
```

Стало:

```ts
  firstReply: boolean;
}
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  offers: readonly ShownOffer[];
  /** The page of the privacy policy (`https://<DOMAIN>/privacy`); null — none (the tests, `ai-eval`). */
  privacyUrl: string | null;
```

Стало:

```ts
  offers: readonly ShownOffer[];
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    private readonly shown: ConversationOffers,
    /** The page of the privacy policy the turn's message names (stage 6, part 5d); none — no link. */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
```

Стало:

```ts
    private readonly shown: ConversationOffers,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
      offers,
      privacyUrl: this.privacyUrl,
      stoppedDestinations: stopped === undefined ? null : stopList(stopped),
```

Стало:

```ts
      offers,
      stoppedDestinations: stopped === undefined ? null : stopList(stopped),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
 * a mark of an edit, the offers shown by list and their numbers, whether the price disclaimer was
 * said, the link of the privacy policy while it was not given, and the greeting of a first reply.
```

Стало:

```ts
 * a mark of an edit, the offers shown by list and their numbers, whether the price disclaimer was
 * said, and the greeting of a first reply. No link of the privacy policy (stage 10, part 21).
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
  const disclaimerSaid = replies.some((message) => PRICE_DISCLAIMER.test(message.text ?? ''));
  const privacyLinked = replies.some((message) => (message.text ?? '').includes(PRIVACY_PATH));
  const privacy =
    source.privacyUrl === null || privacyLinked
      ? []
      : [
          `- Политика данных: когда будешь просить имя для заявки, добавь в конце ответа строку «${PRIVACY_LINK_LEADS[language ?? 'ru']} ${source.privacyUrl}» — один раз, раньше не давай.`,
        ];
```

Стало:

```ts
  const disclaimerSaid = replies.some((message) => PRICE_DISCLAIMER.test(message.text ?? ''));
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    ...undeliveredLine(source.undeliveredList),
    ...privacy,
```

Стало:

```ts
    ...undeliveredLine(source.undeliveredList),
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    firstReply,
    privacyLinked,
  };
```

Стало:

```ts
    firstReply,
  };
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
```

Стало:

```ts
import { Inject, Injectable } from '@nestjs/common';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
import type { AiHandoff } from '../conversations/system-notes.js';
import { PRIVACY_PAGE_URL, withPrivacyLink } from '../privacy/privacy-link.js';
```

Стало:

```ts
import type { AiHandoff } from '../conversations/system-notes.js';
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
    @InjectPinoLogger(AiTurn.name) private readonly logger: AiTurnLogger,
    /**
     * The page of the privacy policy (stage 6, part 4): linked with the reply that makes a lead,
     * unless a reply of the conversation linked it before (part 5d); none — no link.
     */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
  ) {}
```

Стало:

```ts
    @InjectPinoLogger(AiTurn.name) private readonly logger: AiTurnLogger,
  ) {}
```

#### Правка `apps/api/src/ai/ai-turn.ts`

Было:

```ts
          // The link of the privacy policy (stage 6, parts 4 and 5d): the model gives it when it
          // asks the name for a lead (the turn's message); the code makes sure the reply that
          // makes the lead carries it, once, in the customer's language — the instructions stay.
          const linkNow =
            this.privacyUrl !== null && !context.privacyLinked && handoff?.reason === 'lead';
          return {
            runId,
            text: linkNow ? withPrivacyLink(text, this.privacyUrl, context.language) : text,
```

Стало:

```ts
          // The reply goes as the model said it, the one that makes a lead too: no link of the
          // privacy policy is added (stage 10, part 21; the owner, 2026-11-23).
          return {
            runId,
            text,
```

#### Правка `apps/api/src/ai/ai-turn.module.ts`

Было:

```ts
import { KnowledgeSearch } from '../knowledge/knowledge-search.js';
import { PRIVACY_PAGE_URL, privacyPageUrl } from '../privacy/privacy-link.js';
```

Стало:

```ts
import { KnowledgeSearch } from '../knowledge/knowledge-search.js';
```

#### Правка `apps/api/src/ai/ai-turn.module.ts`

Было:

```ts
 * part 2: KnowledgeSearch, one query to the database). The first reply of a conversation links the
 * privacy policy at the domain of the panel (stage 6, part 4: PRIVACY_PAGE_URL; none without
 * `DOMAIN`). The turn of the test chat of the «AI» section (stage 6, part 5b: TestChatRunner) runs
 * over the same model, search, knowledge base and prompts.
```

Стало:

```ts
 * part 2: KnowledgeSearch, one query to the database). The turn of the test chat of the «AI»
 * section (stage 6, part 5b: TestChatRunner) runs over the same model, search, knowledge base and
 * prompts. No reply links the privacy policy (stage 10, part 21).
```

#### Правка `apps/api/src/ai/ai-turn.module.ts`

Было:

```ts
        {
          provide: PRIVACY_PAGE_URL,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): string | null => privacyPageUrl(config.DOMAIN),
        },
        ConversationOffers,
```

Стало:

```ts
        ConversationOffers,
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
```

Стало:

```ts
import { Inject, Injectable } from '@nestjs/common';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
import { NO_PRIORITY_HOTELS, PriorityHotels } from '../../priority-hotels/priority-hotels.js';
import { PRIVACY_PAGE_URL } from '../../privacy/privacy-link.js';
```

Стало:

```ts
import { NO_PRIORITY_HOTELS, PriorityHotels } from '../../priority-hotels/priority-hotels.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
    @InjectPinoLogger(TestChatRunner.name) private readonly logger: AiTurnLogger,
    /** The page of the privacy policy the lead's reply links (stage 6, parts 4 and 5d); none — no link. */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
```

Стало:

```ts
    @InjectPinoLogger(TestChatRunner.name) private readonly logger: AiTurnLogger,
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
      prompts: this.prompts,
      privacyUrl: this.privacyUrl,
      now: () => now,
```

Стало:

```ts
      prompts: this.prompts,
      now: () => now,
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
    const turn = new AiTurn(
      this.model,
      world,
      tools,
      log,
      this.settings,
      this.logger,
      this.privacyUrl,
    );
```

Стало:

```ts
    const turn = new AiTurn(this.model, world, tools, log, this.settings, this.logger);
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
  prompts: { active(): Promise<ActivePrompts> };
  /** The page of the privacy policy the turn's message names (stage 6, part 5d); null — none. */
  privacyUrl: string | null;
  now: () => Date;
```

Стало:

```ts
  prompts: { active(): Promise<ActivePrompts> };
  now: () => Date;
```

#### Правка `apps/api/src/ai/test-chat/test-chat-world.ts`

Было:

```ts
      offers: latestPlaced(this.#placed(), SHOWN_OFFERS_IN_CONTEXT),
      privacyUrl: this.options.privacyUrl,
```

Стало:

```ts
      offers: latestPlaced(this.#placed(), SHOWN_OFFERS_IN_CONTEXT),
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
        offers: dialogue.latest(SHOWN_OFFERS_IN_CONTEXT),
        // `ai-eval` runs without a domain: no link of the privacy policy (stage 6, part 5d).
        privacyUrl: null,
```

Стало:

```ts
        offers: dialogue.latest(SHOWN_OFFERS_IN_CONTEXT),
```

#### Правка `apps/api/src/privacy/privacy.controller.ts`

Было:

```ts
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy the first reply of the AI links.
```

Стало:

```ts
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy (the AI links it no more: stage
 * 10, part 21).
```

#### Правка `apps/api/src/http/create-http-app.ts`

Было:

```ts
  // Every route is under `/api` but the page of the privacy policy (stage 6, part 4): its address
  // is the one the AI gives the customers, `/privacy`.
```

Стало:

```ts
  // Every route is under `/api` but the page of the privacy policy (stage 6, part 4): it is the
  // site's own `/privacy`.
```

Удалите `apps/api/src/privacy/privacy-link.ts` (больше никто его не импортирует):

```bash
git rm -q apps/api/src/privacy/privacy-link.ts
```

Применение: `node apply-edits.mjs <план> 1 <ветка> 3`, затем `git rm`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
grep -rnE "privacyUrl|privacyLinked|PRIVACY_PAGE_URL|PRIVACY_LINK_LEADS|withPrivacyLink|privacyPageUrl|PRIVACY_PATH|privacy-link" apps packages --include='*.ts' --include='*.tsx' | grep -v /dist/ | grep -v node_modules
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-turn-lead-reply.spec.ts apps/api/src/ai/ai-language.spec.ts apps/api/src/ai/ai-context-photo.spec.ts apps/api/src/ai/ai-context-voice.spec.ts apps/api/src/ai/ai-turn-choice.spec.ts apps/api/src/ai/ai-turn-stop.spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-context-edits.int-spec.ts apps/api/test/voice-context.int-spec.ts apps/api/test/privacy-page.int-spec.ts; do echo "$f"; pnpm vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done
pnpm vitest run apps/api/src/ai/test-chat apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3
```

Expected: `grep` находит только проверку нового теста `ai-context.spec.ts` (`not.toHaveProperty('privacyLinked')`); `types-ok` (`apps/api/tsconfig.json` включает `test`: аргументы `TestChatRunner` в `test-chat-runner.int-spec.ts` сверены типами); все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only main -- '*.ts' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main -- '*.ts' | xargs ls 2>/dev/null | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add -A apps/api
git commit -m "feat(ai): no link to the privacy policy in the replies of the AI, the test chat too

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Описание системы и проверки конца части

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Описание системы**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
- При первом контакте AI сообщает, что он ассистент; `consent_at` фиксируется по продолжению диалога. Ссылку на страницу политики `https://<домен>/privacy` (на языке клиента) AI даёт, когда просит имя для заявки, — до того, как клиент назвал имя; код дописывает её к ответу, создавшему заявку, если ни один ответ AI в диалоге её ещё не содержал (этап 6, часть 4 — ссылка была в первом ответе; часть 5d — перенесена к заявке по решению владельца 2026-10-28; проверяет юрист владельца, §17 вопрос 4).
```

Стало:

```md
- При первом контакте AI сообщает, что он ассистент; `consent_at` фиксируется по продолжению диалога. Ссылку на страницу политики `https://<домен>/privacy` AI клиенту не даёт — ни в WhatsApp и Instagram, ни в тестовом чате; страница остаётся на сайте (этап 10, часть 21, решение владельца 2026-11-23 «убрать совсем»; раньше: этап 6, часть 4 — ссылка в первом ответе; часть 5d — с ответом, создавшим заявку; проверяет юрист владельца, §17 вопрос 4).
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
Принято по умолчанию этапа 6: согласие — приветствие AI со ссылкой на `/privacy` и продолжение диалога;
```

Стало:

```md
Принято по умолчанию этапа 6: согласие — приветствие AI и продолжение диалога (ссылку на `/privacy` AI не даёт с этапа 10, часть 21);
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| `stage-10-part-20` |

## Итоги частей
```

Стало:

```md
| `stage-10-part-20` |
| 21 | `21-no-privacy-link.md` | Решение владельца 2026-11-23 «убрать совсем»: AI не даёт ссылку на политику данных — код не дописывает строку «Как мы храним и используем ваши данные: …» к ответу, создавшему заявку, сообщение хода не просит модель её дать (WhatsApp, Instagram, тестовый чат); `PRIVACY_PAGE_URL`, `privacy-link.ts`, `privacyUrl`, `privacyLinked` убраны. Страница `/privacy`, реквизиты, согласие — без изменений. Без миграции | `stage-10-part-21` |

## Итоги частей
```

- [ ] **Step 2: Проверки конца части**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main | xargs ls 2>/dev/null | xargs pnpm exec prettier --check --ignore-unknown
pnpm build 2>&1 | tail -3
```

Expected: всё зелёное.

```bash
git add docs
git commit -m "docs: stage 10 part 21 — the AI gives no link to the privacy policy

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Настоящие выводы применения

- Задача 1, шаг 2: `ai-context.spec.ts` — 1 падение из 27 (`AssertionError: expected 'Сведения хода (пишет система, не клие…' not to contain 'Политика данных'`); `ai-turn-lead-reply.spec.ts` — 2/2 и до кода (сторож). Всего `Tests  1 failed | 28 passed (29)`.
- Задача 1, шаг 4: `grep` — одна строка, `ai-context.spec.ts:410` (`not.toHaveProperty('privacyLinked')`); `types-ok`. ai-context 27/27, ai-turn-lead-reply 2/2, ai-language 11/11, ai-context-photo 6/6, ai-context-voice 5/5, ai-turn-choice 5/5, ai-turn-stop 1/1; `src/ai/test-chat` и `src/ai/eval` — 9 файлов, 150/150. Файлы `apps/api/test/*.int-spec.ts` (test-chat-runner, ai-context, ai-context-edits, voice-context, privacy-page) не запущены: база тестов не поднята (`ECONNREFUSED 127.0.0.1:55432`, Docker не запущен) — их прогонит полный `pnpm check` координатора / CI; типы этих файлов проверены `tsc`.
- Задача 1, шаг 5: `eslint-ok`; prettier — одно замечание по новому `ai-turn-lead-reply.spec.ts` (строка `return { text, handoff, instructions }` длиннее 100 знаков), `prettier --write` разбил её на строки, текст шага 1 исправлен под него до коммита.
- Задача 2: `pnpm -r exec tsc --noEmit` — `types-ok`; eslint по изменённым файлам — `eslint-ok`; prettier — «All matched files use Prettier code style!»; `pnpm build` — admin «✓ built», «check-no-eval: 46 chunks load without new Function()», api «Done».
