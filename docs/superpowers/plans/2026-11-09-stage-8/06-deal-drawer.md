# Этап 8, часть 6. Карточка сделки сбоку — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `cc47752` (части 1–5 CRM слиты). Рабочая ветка `stage-8-part-6`. **Миграции нет.**

**Goal:** Клик по строке таблицы «Сделки» или адрес `?deal=<id>` открывает карточку сбоку поверх списка: клиент, стадия, ответственный, куда, даты, сумма, срок оплаты, «Проиграна», «Вернуть в работу», переписка, заявки, заметки, история. Список, фильтры и прокрутка при этом не сбрасываются. Переписка — тот же код, что на странице диалога: он вынесен в общий компонент.

**Architecture:** `conversations/conversation-thread.tsx` — всё, что было в `conversation-page.tsx`: шапка, кнопки диалога, отметка о прочтении, сообщения, ответ; `compact` прячет шапку клиента (в панели клиент показан над ней) и уменьшает окно сообщений. `deals/deal-drawer.tsx` читает `GET /deals/:id` и собирает панель из `deal-controls.tsx` (стадия, ответственный, детали), `deal-notes.tsx`, `deal-history.tsx`. Запись отвечает карточкой, она кладётся в кеш (`setQueryData`); список обновляет только событие `deal.updated`. Весь новый код едет в ленивых файлах страниц, в основной файл попадают только ключи кеша (`deals-keys.ts`) и строки в `use-realtime.ts`.

**Tech Stack:** TypeScript 6, React 19, React Router 8, TanStack Query 5, Mantine 9, Vitest 5, happy-dom, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 5.5–5.7, 7, 8.4, 8.5, 9; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 6 раздела 4, переносы раздела 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Что закрывает часть из раздела 5 карты:**

| Перенос | Где закрыт |
| --- | --- |
| Часть 4: коды ошибок записи словами; карточка заявки при `DEAL_LOST_REASON_REQUIRED` спрашивает причину | Задачи 5, 6: `dealErrorMessage`; `StatusForm` и `DealLostDialog` |
| Часть 4: событие `assigned` — новый ответственный; панель пишет «Назначен X» / «Ответственный снят» | Задача 4: `deal-history.tsx` |
| Часть 4: предупреждение при снятии, если диалог закреплён за менеджером | Задача 5: `AssigneeControl` |
| Часть 4: «живая бронь» при двух бронях — стадию меняет менеджер | Задача 5: подсказка `bookedWithoutBooking`, стадия меняется выбором |
| Часть 5: справочник менеджеров для роли `manager` и выбор в фильтре | Задачи 2, 3: `GET /deals/assignees`, `DealFilterBar` |
| Часть 5: `?deal=` читает панель, смена фильтров его сохраняет | Задачи 3, 4 |
| Часть 5: касание счётчика при фокусе в поле теряло значение | Задача 3: адрес меняется функцией от последнего записанного |
| Часть 5: заголовок сортировки требовал второго нажатия | Задача 3: таблица остаётся на экране, пока грузится новый список |
| Часть 5: после изменения сделки не инвалидировать `dealListsKey()` | Задачи 4, 5: только `setQueryData` и ключ карточки |

**Решения части** (спецификация их не задаёт; каждое — **[решение автора]**, строкой в разделе 17 спецификации CRM, задача 6):

| Что | Значение | Почему |
| --- | --- | --- |
| Справочник ответственных | `GET /deals/assignees`: активные менеджеры, только `id` и `name`, роли `manager` и `admin`. `GET /managers` не трогаем | `GET /managers` отдаёт почту, роль и признаки — выбирать ответственного они не нужны. Ручка лежит рядом со сделками, поля — те же, что уже приходят в `assignedManager` карточки, новых персональных данных роль `manager` не получает |
| Подтверждение при оплаченной заявке | Ручная смена стадии на «Заявка» или «Бронь», когда основная заявка `paid`: диалог называет новый статус заявки, кнопки «Отмена» и «Подтвердить». То же, когда стадия ставит оплату: основная заявка становится «Оплачена» при стадиях «Оплата», «В поездке», «Вернулся» | Таблица 5.6 снимает и ставит `paid` без вопроса; одно неверное нажатие в списке стоило бы отметки об оплате |
| Закрытие сделки с оплатой | Если есть заявка `paid` или стадия `paid`/`in_trip`, в диалоге причины — обязательная галочка, она шлёт `confirmPaid`. Сервер всё равно проверяет: ответ `DEAL_PAID_CONFIRM_REQUIRED` показывает ту же галочку | Правило 5.7; данные в панели могли устареть |
| Срок оплаты на «Бронь» | Диалог с обязательной датой, значение подставлено из сделки; при «Вернуть в работу» на «Бронь» — то же, отдельным `PATCH` после `reopen` | Раздел 8.4; в `POST /reopen` срока нет. Сбой второго запроса виден, сделка уже открыта, дату можно поставить в форме |
| Предупреждение о снятии | Только если у диалога сделки есть ответственный (то же условие, что у задачи, раздел 5.5) | Иначе вернуть некому |
| «Живая бронь» | На «Бронь» при заявках, среди которых нет `booked` и `paid` — подсказка над выбором стадии | Само не снимается (перенос части 4), менеджер должен это увидеть |
| Стёртый клиент | Нет переписки и заметок, запросов сообщений нет, детали только для чтения; стадию и закрытие можно, причина «другое» скрыта (ей нужен комментарий, он запрещён), «Вернуть в работу» нет (`reopen` — 409) | Раздел 11.1: сделку с заявкой менеджер закрывает сам; 5.7: комментарий запрещён |
| Ссылка на клиента | Пока только «Открыть диалог» | Страница `/customers/:id` — часть 8, ссылку добавляет она |
| Закрытие панели | Только крестик; Esc и клик мимо панель не закрывают. Закрытие — новая запись истории, «Назад» вернёт панель | Вложенные окна (правка, изменение имени) закрывались бы по Esc вместе с панелью, а клик мимо стёр бы черновик ответа и поля |
| История | Новые записи сверху | Заметки идут так же, смотрят обычно последнее |
| Детали | Одна форма с кнопкой «Сохранить», шлёт только изменённое; проверка — схемой `DealUpdateSchema`. Чужая правка подставляется в нетронутые поля формы | Сумма и валюта меняются только вместе, даты — парой; поля по уходу из поля дали бы ошибки на полпути |
| Таблица при смене фильтра | Старые строки видны, пока идёт новый запрос; «Показать ещё» на это время скрыта | Закрывает перенос про второе нажатие; курсор старого списка не уходит в новый |
| Карточка при событиях | Перечитывается при `deal.*`, `lead.*` и `customer.updated`: статус заявки без смены стадии сделку не трогает, а заметки — это `customer.updated` | Открытая карточка одна, запрос один |

**Что вынос переписки не меняет.** `conversation-thread.tsx` — код `ConversationPage` без правок логики: те же запросы, тот же порядок хуков и условия отметки о прочтении (`useDocumentVisibility`), та же цитата по диалогу, те же `MessageList`, `MessageItem`, `ReplyForm`, `ShownOffersButton`, `RefreshButton`, `CustomerNameEditor`, `EraseCustomerButton`. Единственная новая ветка — `compact`; без него DOM тот же. `MessageList` получает необязательный `maxHeight`, значение по умолчанию прежнее. Ни одно поведение на «потерю фокуса» в переписке не записывалось и не появилось (`grep` по `blur`, `focus`: только `element.focus()` после вставки смайла и `data-autofocus`).

**Отступления при применении.** Форматирование Prettier: блоки `use-deals.ts`, `deals-error.ts`, `deal-notes.tsx`, `deal-drawer.spec.tsx`, `deal-card.ts`, `deal-lost-dialog.tsx`, `deal-controls.tsx`, `deal-drawer-actions.spec.tsx`, `lead-lost-reason.spec.tsx` и строка правки `deal-saved-filters.tsx` заменены отформатированным текстом, каждый после применения своей задачи. Типы: причина в `DealLostDialog` — `DealLose['reason']`, без служебных причин (`DealLostReason` их включает). Упрощение: условие галочки вынесено в `needsTick` (`deal-controls.tsx`). Тест `realtime-deal-card`: у `lead.updated` в контракте обязателен `conversationId`, без него событие отброшено. Ожидание падения в задаче 2 исправлено на настоящее: запрос попадает в `:id` и получает 400. Линтер: `init.body as string` вместо `String(init.body)` в `lead-lost-reason.spec.tsx`. **Настоящий баг, найденный тестом при применении:** диалог причины — портал, но события React всплывают к форме вокруг него, и `StatusForm` карточки заявки отправлялась второй раз без причины; `DealLostDialog` теперь останавливает всплытие (`event.stopPropagation()`). Строка 6 раздела 4 карты называет 4 задачи; вышло 6: справочник и перенос адреса выделены в задачи 2 и 3, причина в карточке заявки — в задачу 6.

**Часть готова, когда** задачи закоммичены, полный `pnpm check` один раз в конце — код 0 (или разобранные известные падения под нагрузкой), `check-files.mjs` — 0 расхождений, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, основной файл админки вырос не больше чем на 1 000 байт `gzip -9`.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `channels/message-sender.ts`, `channels/outgoing-messages.ts`, `conversations/conversations-store.ts` не меняются.
2. `?deal=` не входит в запросы и ключи списка.
3. После записи сделки `dealListsKey()` напрямую не инвалидируется.
4. Основной файл сборки растёт не больше чем на 1 000 байт `gzip -9`.
5. В журнал и события — только id и коды; новых записей журнала часть не добавляет.
6. Время — по Бишкеку, тексты — в i18n.

## Review Focus

1. **Вынос переписки** (задача 1): `git diff` `conversation-page.tsx` против `conversation-thread.tsx` — построчно; `conversation-*.spec.tsx` не менялись.
2. **Деньги** (задача 5): `paidLeadBecomes` совпадает с первой таблицей 5.6 (`mainLeadStatusFor` в `deal-links.ts`); галочка `confirmPaid` не уходит без согласия.
3. **Адрес** (задача 3): запись идёт от последнего записанного значения, а не от `address` рендера.
4. **Справочник** (задача 2): в ответе только `id`, `name`; маршрут объявлен до `:id`.
5. **Размер** (задача 6): `conversation-thread` и `deal-drawer` не попали в основной файл.

---
### Task 1: Вынос переписки в общий компонент

**Files:**
- Create: `apps/admin/src/conversations/conversation-badges.tsx`, `apps/admin/src/conversations/conversation-thread.tsx`
- Modify: `apps/admin/src/pages/conversation-page.tsx`, `apps/admin/src/pages/conversations-page.tsx`, `apps/admin/src/conversations/message-list.tsx`, `apps/admin/src/conversations/reply-form.tsx`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план, и записать размер основного файла**

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
d345cf176f2d428f553649320f440c596c6f8f52 apps/admin/src/app.tsx
1e5ceb1c0b8522f78dfec3a4879717403ee5b232 apps/admin/src/pages/deals-page.tsx
c8d42d8061bcf42637cf8b2193e2994bdd69a66e apps/admin/src/deals/use-deals.ts
678a9604395a3548ce29c9fa392f72733cb27de7 apps/admin/src/realtime/use-realtime.ts
f0593052edb72ec964c18cb869a0b00e955fc59e apps/admin/src/pages/conversation-page.tsx
c5f82f5eae294c941951e7efadfe3a8312816504 apps/admin/src/pages/conversations-page.tsx
916a12c35880037523d7bd2e4ae218c8df60e209 apps/admin/src/conversations/message-list.tsx
76fc65a0363b63d64164c6263bb9051216762422 apps/admin/src/pages/lead-page.tsx
3f8358663cbb2c9994d58dd6c82b7db49402d61b apps/admin/src/deals/deal-filter-bar.tsx
fb4e8a2fb1f814d7cf016bfbead2da28e723bd9d apps/admin/src/i18n/ru-deals.ts
a0c52725298b3200d83e5eef49090c76e5030708 packages/contracts/src/deals.ts
33668d6b5daeaba974e36769f499ec89f660f62f apps/api/src/deals/deals.controller.ts
76c58cb845f390c30ad8419e094ab84701f03e9a apps/api/src/deals/deals-reader.ts
EOF2
echo checked
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"
```

Expected: `checked`, ни одной `ОТЛИЧАЕТСЯ`, имя основного файла и размер. Настоящий вывод: `checked`, `assets/index-Dnofftow.js   135394`.

- [ ] **Step 2: Вынести значки диалога и переписку**

Создайте `apps/admin/src/conversations/conversation-badges.tsx`:

```tsx
import type { ConversationSummary } from '@amin/contracts';
import { Badge, Group } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/** The badges of a conversation in the list: what a manager must see before opening it. */
export function ConversationBadges({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  return (
    <Group gap={6}>
      <Badge variant="outline" color={conversation.channel === 'instagram' ? 'pink' : 'green'}>
        {t(`conversations.channels.${conversation.channel}`)}
      </Badge>
      <Badge variant="light" color={conversation.mode === 'ai' ? 'violet' : 'blue'}>
        {t(`conversations.modes.${conversation.mode}`)}
      </Badge>
      {conversation.status === 'closed' && (
        <Badge variant="light" color="gray">
          {t('conversations.statuses.closed')}
        </Badge>
      )}
      {conversation.attention !== null && (
        <Badge variant="light" color="orange">
          {t(`conversations.attention.${conversation.attention}`)}
        </Badge>
      )}
      {conversation.assignedManager !== null && (
        <Badge variant="outline" color="gray">
          {t('conversations.assigned', { name: conversation.assignedManager.name })}
        </Badge>
      )}
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
    </Group>
  );
}
```

Создайте `apps/admin/src/conversations/conversation-thread.tsx`:

```tsx
import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
import { Alert, Avatar, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useDocumentVisibility } from '@mantine/hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { ConversationBadges } from './conversation-badges.js';
import { customerTitle } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { CustomerNameEditor } from './customer-name.js';
import { EraseCustomerButton } from './erase-customer.js';
import { MessageItem } from './message-item.js';
import { MessageList } from './message-list.js';
import { RefreshButton } from './refresh-button.js';
import { ReplyForm } from './reply-form.js';
import { ShownOffersButton } from './shown-offers.js';
import { useConversation, useConversationAction, useMessages } from './use-conversations.js';

/** The box of the messages beside a deal: the card around it scrolls too. */
const COMPACT_LOG_HEIGHT = '50dvh';

/**
 * The actions a manager may take on the conversation as it is now: taking it, unless it is already
 * theirs; giving it back to the AI while a manager answers it; closing it while it is open.
 */
function actionsOf(conversation: ConversationSummary, managerId: string | undefined) {
  const actions: ConversationAction[] = [];
  const theirs = conversation.mode === 'human' && conversation.assignedManager?.id === managerId;
  if (!theirs) actions.push('takeover');
  if (conversation.mode === 'human') actions.push('return-to-ai');
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * The messages, oldest at the top, read as in a messenger (MessageList); `onReply` — «Ответить» on
 * a message, while the contact takes replies.
 */
function Messages({
  conversationId,
  onReply,
  maxHeight,
}: {
  conversationId: string;
  onReply: ((message: MessageView) => void) | undefined;
  maxHeight: string | undefined;
}) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  if (messages.data === undefined && !messages.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (messages.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(messages.error, t)}
        </Alert>
        <Button onClick={() => void messages.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  // The pages come newest first; the conversation reads from the top down.
  const ordered = messages.data.pages.flatMap((page) => page.messages).reverse();
  return (
    <MessageList
      messages={ordered}
      hasEarlier={messages.hasNextPage}
      loadingEarlier={messages.isFetchingNextPage}
      onEarlier={() => void messages.fetchNextPage()}
      maxHeight={maxHeight}
      notice={
        messages.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(messages.error, t)}
          </Alert>
        )
      }
      renderMessage={(message) => (
        <MessageItem
          key={message.id}
          conversationId={conversationId}
          message={message}
          onReply={onReply}
        />
      )}
    />
  );
}

/**
 * One conversation: who the customer is, who answers (the AI or a manager), its marks, the messages
 * page by page, the actions — take it, give it back to the AI, close it — and the reply; «Обновить»
 * reads it again (stage 3, part 4c); «Предложения клиенту» — what the AI showed the customer, with
 * the card of each tour (stage 4, part 7). Opening it marks it read, and so does every new message
 * of the customer while it is open in a tab in front. It keeps itself up to date (realtime/). The
 * page of a conversation and the card of a deal (stage 8, part 6) show this same component;
 * `compact` — the card, which names the customer itself: no header, a smaller box of messages.
 */
export function ConversationThread({
  conversationId: id,
  compact = false,
}: {
  conversationId: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const conversation = useConversation(id);
  const action = useConversationAction(id);
  const visibility = useDocumentVisibility();
  /** The message the reply quotes, chosen with «Ответить» — in this conversation only. */
  const [quote, setQuote] = useState<{ conversationId: string; message: MessageView }>();
  const replyTo = quote?.conversationId === id ? quote.message : undefined;
  const setReplyTo = (message: MessageView | undefined) =>
    setQuote(message === undefined ? undefined : { conversationId: id, message });
  const unread = conversation.data?.unreadCount ?? 0;
  const { mutate: markRead, isPending: marking } = action;
  // A read that failed is not tried again at once, or it would be tried for ever.
  const readFailed = action.isError && action.variables === 'read';

  useEffect(() => {
    if (unread > 0 && !marking && !readFailed && visibility === 'visible') markRead('read');
  }, [unread, marking, readFailed, visibility, markRead]);

  if (conversation.data === undefined && !conversation.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (conversation.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {isApiRequestError(conversation.error, 'NOT_FOUND')
            ? t('conversations.conversation.notFound')
            : errorMessage(conversation.error, t)}
        </Alert>
        <Button onClick={() => void conversation.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }

  const current = conversation.data;
  const title = customerTitle(current.customer, t);
  const { phone, whatsappName, avatarUrl } = current.customer;
  const actions = actionsOf(current, me.data?.id);
  // The customer's data was erased (stage 6, part 4): nothing of them is left to show or edit.
  const erased = current.customer.erasedAt !== null;
  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        {compact ? (
          <ConversationBadges conversation={current} />
        ) : (
          <Group align="flex-start" wrap="nowrap">
            <Avatar
              src={avatarUrl}
              alt={t('conversations.customer.avatar')}
              size="lg"
              radius="xl"
            />
            <Stack gap={4}>
              <Title order={2}>{title}</Title>
              {phone !== null && title !== formatPhoneNumber(phone) && (
                <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
              )}
              {whatsappName !== null && whatsappName !== title && (
                <Text size="sm" c="dimmed">
                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
              {!erased && (
                <CustomerNameEditor conversationId={current.id} customer={current.customer} />
              )}
              {!erased && me.data?.role === 'admin' && (
                <EraseCustomerButton conversationId={current.id} customerId={current.customer.id} />
              )}
            </Stack>
          </Group>
        )}
        <Group gap="xs" align="flex-start">
          <ShownOffersButton conversationId={current.id} />
          {current.listed && <RefreshButton conversationId={current.id} />}
          {actions.map((name) => (
            <Button
              key={name}
              variant={name === 'takeover' ? 'filled' : 'default'}
              loading={action.isPending && action.variables === name}
              onClick={() => action.mutate(name)}
            >
              {t(`conversations.conversation.actions.${name}`)}
            </Button>
          ))}
        </Group>
      </Group>
      {action.error && action.variables !== 'read' && (
        <Alert color="red" role="alert">
          {conversationsErrorMessage(action.error, t)}
        </Alert>
      )}
      {current.attention !== null && (
        <Alert color="orange">
          {t(`conversations.conversation.attentionText.${current.attention}`)}
        </Alert>
      )}
      {erased ? (
        <Alert color="gray">{t('conversations.customer.erase.done')}</Alert>
      ) : (
        <>
          <Messages
            conversationId={current.id}
            onReply={current.listed ? setReplyTo : undefined}
            maxHeight={compact ? COMPACT_LOG_HEIGHT : undefined}
          />
          <ReplyForm
            conversationId={current.id}
            blocked={current.listed ? undefined : t('conversations.reply.notListed')}
            replyTo={current.listed ? replyTo : undefined}
            onCancelReply={() => setReplyTo(undefined)}
          />
        </>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/conversation-page.tsx`:

```tsx
import { Anchor, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';

/** One conversation of the «Диалоги» section, by its address; the way back to the list. */
export function ConversationPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  return (
    <Stack>
      <Anchor component={Link} to="/conversations" size="sm">
        {t('conversations.conversation.back')}
      </Anchor>
      <ConversationThread conversationId={id} />
    </Stack>
  );
}
```

Внесите правки в значки и список сообщений:

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

page = Path('apps/admin/src/pages/conversations-page.tsx')
text = page.read_text()
block = re.compile(r'/\*\* The badges of a conversation in the list.*?\n}\n\n(?=function ConversationRow)', re.S)
if len(block.findall(text)) != 1:
    raise SystemExit('no single ConversationBadges block')
page.write_text(block.sub('', text))
edit('apps/admin/src/pages/conversations-page.tsx', [
    ("import { errorMessage } from '../api/error-message.js';\nimport { customerTitle",
     "import { errorMessage } from '../api/error-message.js';\nimport { ConversationBadges } from '../conversations/conversation-badges.js';\nimport { customerTitle"),
])

edit('apps/admin/src/conversations/message-list.tsx', [
    ("  notice,\n  renderMessage,\n}: {", "  notice,\n  renderMessage,\n  maxHeight = 'calc(100dvh - 360px)',\n}: {"),
    ("  renderMessage: (message: MessageView) => ReactNode;\n}) {", "  renderMessage: (message: MessageView) => ReactNode;\n  /** How tall the box may grow; the card of a deal has less room than the page. */\n  maxHeight?: string | undefined;\n}) {"),
    ('        mah="calc(100dvh - 360px)"\n', '        mah={maxHeight}\n'),
])

edit('apps/admin/src/conversations/reply-form.tsx', [
    ('          <Button type="submit" loading={reply.isPending} disabled={blocked !== undefined}>\n',
     '          <Button\n            type="submit"\n            loading={reply.isPending}\n            disabled={blocked !== undefined}\n            style={{ flexShrink: 0 }}\n          >\n'),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 3: Убедиться, что переписка работает как раньше**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/pages/conversation apps/admin/src/pages/conversations-page.spec.tsx apps/admin/src/realtime`

Expected: типы без ошибок; все тесты проходят, ни один файл `conversation-*.spec.tsx` не менялся. Настоящий вывод: `Tests  74 passed (74)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md
git commit -m "refactor(admin): the conversation is one component, for the page and for the card of a deal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Справочник ответственных

Ручка `GET /deals/assignees`: панель выбирает ответственного, а `GET /managers` доступен только `admin` и отдаёт почту и роль. Сверено со спецификацией (раздел 7): там её нет, доступ к сделкам открыт обеим ролям (раздел 10). Минимальное дополнение: только `id` и `name`, только активные (`PATCH /deals/:id` отказывает неактивным).

**Files:**
- Create: `apps/api/test/deal-assignees.int-spec.ts`
- Modify: `packages/contracts/src/deals.ts`, `apps/api/src/deals/deals-reader.ts`, `apps/api/src/deals/deals.controller.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/deal-assignees.int-spec.ts`:

```ts
import { DealAssigneesResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createTestManager, signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** Who a deal can be given to (stage 8, part 6): over HTTP, in a database of its own. */
describe('GET /deals/assignees', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const read = (cookie?: string) =>
    app.inject({
      method: 'GET',
      url: '/api/deals/assignees',
      headers: cookie === undefined ? {} : { cookie },
    });

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('needs a session', async () => {
    expect((await read()).statusCode).toBe(401);
  });

  it('gives a manager and an administrator the active accounts, by name', async () => {
    const off = await createTestManager(app, { active: false });
    for (const cookie of [manager.cookie, admin.cookie]) {
      const response = await read(cookie);
      expect(response.statusCode).toBe(200);
      const { managers } = DealAssigneesResponseSchema.parse(response.json());
      expect(managers.map((entry) => entry.id)).toEqual(
        expect.arrayContaining([manager.manager.id, admin.manager.id]),
      );
      expect(managers.map((entry) => entry.id)).not.toContain(off.manager.id);
      const names = managers.map((entry) => entry.name);
      expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    }
  });

  it('holds nothing but the id and the name', async () => {
    const response = await read(manager.cookie);
    const body = response.json<{ managers: Record<string, unknown>[] }>();
    for (const entry of body.managers) expect(Object.keys(entry).sort()).toEqual(['id', 'name']);
    expect(response.body).not.toContain(manager.manager.email);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/test/deal-assignees.int-spec.ts`

Expected: FAIL: маршрута нет, запрос попадает в `:id` и получает 400. Настоящий вывод: `Tests  2 failed | 1 passed (3)`, `AssertionError: expected 400 to be 200`, `TypeError: body.managers is not iterable`.

- [ ] **Step 3: Добавить контракт и ручку**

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

edit('packages/contracts/src/deals.ts', [
    ("/** Response of `GET /api/deals/counts`: every stage, zero when none. */",
     "/** Response of `GET /api/deals/assignees`: who a deal can be given to, nothing but the id and name. */\n"
     "export const DealAssigneesResponseSchema = z.object({ managers: z.array(ManagerRefSchema) });\n"
     "export type DealAssigneesResponse = z.infer<typeof DealAssigneesResponseSchema>;\n\n"
     "/** Response of `GET /api/deals/counts`: every stage, zero when none. */"),
])

edit('apps/api/src/deals/deals-reader.ts', [
    ("import {\n  DEAL_ALL_STAGES,\n  type DealCounts,", "import {\n  DEAL_ALL_STAGES,\n  type DealAssigneesResponse,\n  type DealCounts,"),
    ("import { and, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';", "import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';"),
])

reader = Path('apps/api/src/deals/deals-reader.ts')
text = reader.read_text()
marker = "  constructor(@InjectDb() private readonly db: Db) {}\n"
if text.count(marker) != 1:
    raise SystemExit('deals-reader.ts: no single constructor')
text = text.replace(marker, marker + """
  /**
   * Who a deal can be given to (stage 8, part 6): the active accounts, id and name only, for the
   * panel of either role. `GET /managers` stays an administrator's, with the addresses and roles.
   */
  async assignees(): Promise<DealAssigneesResponse> {
    const rows = await this.db
      .select({ id: managers.id, name: managers.name })
      .from(managers)
      .where(eq(managers.active, true))
      .orderBy(asc(managers.name), asc(managers.id));
    return { managers: rows };
  }
""")
reader.write_text(text)

edit('apps/api/src/deals/deals.controller.ts', [
    ("import {\n  type DealCard,", "import {\n  type DealAssigneesResponse,\n  type DealCard,"),
    ("  @Get(':id')\n  card(", "  /** Before `:id`: `assignees` is not an id. */\n  @Get('assignees')\n  assignees(): Promise<DealAssigneesResponse> {\n    return this.reader.assignees();\n  }\n\n  @Get(':id')\n  card("),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm --filter @amin/api typecheck && pnpm --filter @amin/contracts typecheck && pnpm vitest run apps/api/test/deal-assignees.int-spec.ts apps/api/test/deals-api.int-spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  17 passed (17)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api packages/contracts docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md
git commit -m "feat(deals): the list of who a deal can be given to, for either role

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Адрес от последнего значения, таблица на экране, выбор менеджера в фильтре

**Files:**
- Create: `apps/admin/src/pages/deals-address-update.spec.tsx`
- Modify: `apps/admin/src/deals/deal-address.ts`, `deal-counters.tsx`, `deal-filter-bar.tsx`, `deal-saved-filters.tsx`, `deals-table.tsx`, `use-deals.ts`, `deals-keys.ts`, `apps/admin/src/api/deals.ts`, `apps/admin/src/pages/deals-page.tsx`, `apps/admin/src/test/deals.tsx`

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/admin/src/test/deals.tsx`:

```tsx
import {
  DEAL_ALL_STAGES,
  type DealCard,
  type DealCounts,
  type DealLeadView,
  type DealStage,
  type DealSummary,
} from '@amin/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../app.js';
import { createQueryClient } from '../auth/session.js';
import { createI18n } from '../i18n/i18n.js';
import { AT, conversation, message, withConversation } from './conversations.js';
import type { FetchMock } from './fetch-mock.js';

/*
 * What the tests of the «Сделки» section share (stage 8, parts 5 and 6): deals as the API gives
 * them, and the panel at one address with that address readable.
 */

export const DEAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01';
export const DEAL_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02';
export const DEAL_3 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03';
export const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
export const LEAD_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b02';
export const NOTE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
export const EVENT = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c11';
export const MOVED_CURSOR = `moved_1791435600000000_${DEAL}`;
/** A colleague in the list of who a deal can be given to. */
export const BAKYT = { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d21', name: 'Бакыт' };

export const dealSummary = (overrides: Partial<DealSummary> = {}): DealSummary => ({
  id: DEAL,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  stage: 'lead',
  stageSource: 'auto',
  stageChangedAt: AT,
  destination: 'Турция',
  tripFrom: '2026-11-03',
  tripTo: '2026-11-10',
  amount: 1_000,
  currency: 'USD',
  paymentDueOn: null,
  lostReason: null,
  assignedManager: null,
  movedAt: AT,
  lastCustomerMessageAt: AT,
  closedAt: null,
  createdAt: AT,
  lastAction: { kind: 'stage', actor: 'auto', manager: null, at: AT },
  ...overrides,
});

export const dealLead = (overrides: Partial<DealLeadView> = {}): DealLeadView => ({
  id: LEAD,
  status: 'in_progress',
  hotel: 'Rixos Premium',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  price: 1_000,
  currency: 'USD',
  createdAt: AT,
  ...overrides,
});

export const dealCard = (overrides: Partial<DealCard> = {}): DealCard => ({
  ...dealSummary(),
  previousDealId: null,
  touchedAt: AT,
  detailsByManager: false,
  lostComment: null,
  lostFromStage: null,
  conversations: [{ id: conversation().id, channel: 'whatsapp', status: 'open' }],
  mainLeadId: null,
  leads: [],
  notes: [],
  events: [],
  ...overrides,
});

/** The answer of the counters: every stage, zero when not named. */
export function countsOf(numbers: Partial<Record<DealStage, number>> = {}): DealCounts {
  const counts = Object.fromEntries(
    DEAL_ALL_STAGES.map((stage) => [stage, numbers[stage] ?? 0]),
  ) as Record<DealStage, number>;
  return { counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

/** One page of deals, the counters of those deals, no saved filters, nobody to choose from. */
export function withDeals(api: FetchMock, deals: DealSummary[] = [dealSummary()]): void {
  api.on('GET', '/deals', { status: 200, body: { deals, nextBefore: null } });
  api.on('GET', '/deals/counts', { status: 200, body: countsOf({ lead: deals.length }) });
  api.on('GET', '/deal-filters', { status: 200, body: { filters: [] } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
}

/** The list, one card open, and the conversation of that card. */
export function withDrawer(api: FetchMock, card: DealCard = dealCard()): void {
  withDeals(api);
  api.on('GET', `/deals/${card.id}`, { status: 200, body: card });
  withConversation(api, conversation(), [message()]);
}

export const listCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals');
export const countCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/deals/counts');
/** The parameters of the latest request of the list. */
export const lastList = (api: FetchMock) => new URLSearchParams(listCalls(api).at(-1)?.search);

function Address() {
  const { search } = useLocation();
  return <output data-testid="address">{search}</output>;
}

/** The whole panel at one address, and the address as it changes. */
export function renderAt(path: string) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <App i18n={createI18n()} queryClient={createQueryClient({ retryDelay: 0 })} env="test" />
      <Address />
    </MemoryRouter>,
  );
  return { ...view, user };
}

/** The parameters of the address of the page. */
export const addressNow = () =>
  new URLSearchParams(screen.getByTestId('address').textContent ?? '');
```

Создайте `apps/admin/src/pages/deals-address-update.spec.tsx`:

```tsx
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  BAKYT,
  dealSummary,
  lastList,
  MOVED_CURSOR,
  renderAt,
  withDeals,
} from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';

/** The carry-overs of part 5: a change right after a field, the table while a list loads. */
describe('the address of the deals, change after change', () => {
  beforeAll(() => import('./deals-page.js'));

  it('keeps what a field gave when a counter is pressed in the same moment', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    const counter = await screen.findByRole('button', { name: 'Заявка: 1' });
    const search = screen.getByRole('textbox', { name: 'Поиск' });
    await user.type(search, 'Айгуль');

    act(() => {
      fireEvent.blur(search);
      fireEvent.click(counter);
    });

    await waitFor(() => expect(addressNow().getAll('stages')).toEqual(['lead']));
    expect(addressNow().get('q')).toBe('Айгуль');
    await waitFor(() => expect(lastList(api).get('q')).toBe('Айгуль'));
    expect(lastList(api).getAll('stages')).toEqual(['lead']);
  });

  it('orders the list with one press of a header, right after a field', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Айгуль');

    await user.click(within(table).getByRole('button', { name: 'Сумма' }));

    await waitFor(() => expect(addressNow().get('sort')).toBe('amount'));
    expect(addressNow().get('q')).toBe('Айгуль');
  });

  it('shows the old rows while the next list loads, without «Показать ещё»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let release!: (reply: MockResponse) => void;
    const pending = new Promise<MockResponse>((resolve) => {
      release = resolve;
    });
    api.on('GET', '/deals', (_init, url) =>
      url.searchParams.get('sort') === 'amount'
        ? pending
        : { status: 200, body: { deals: [dealSummary()], nextBefore: MOVED_CURSOR } },
    );
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    await screen.findByRole('button', { name: 'Показать ещё' });

    await user.click(within(table).getByRole('button', { name: 'Сумма' }));

    await waitFor(() => expect(lastList(api).get('sort')).toBe('amount'));
    expect(screen.getByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
    release({ status: 200, body: { deals: [dealSummary()], nextBefore: null } });
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Сделки' })).not.toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
  });

  it('offers each manager in the filter by the holder of a deal', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    const assignee = screen.getByRole('combobox', { name: 'Ответственный' });
    await within(assignee).findByRole('option', { name: BAKYT.name });
    await user.selectOptions(assignee, BAKYT.id);

    await waitFor(() => expect(addressNow().get('assignee')).toBe(BAKYT.id));
    await waitFor(() => expect(lastList(api).get('assignee')).toBe(BAKYT.id));
  });

  it('names a manager of a link who is not in the list as «Один менеджер»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(`/deals?assignee=${BAKYT.id}`);
    await screen.findByRole('table', { name: 'Сделки' });

    expect(
      within(screen.getByRole('combobox', { name: 'Ответственный' })).getByRole('option', {
        name: 'Один менеджер',
      }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/deals-address-update.spec.tsx`

Expected: FAIL. Настоящий вывод: `Tests  4 failed | 1 passed (5)`: поле потеряно при одновременном нажатии (`expected null to be 'Айгуль'`), сортировка не сработала с одного нажатия (`expected null to be 'amount'`), таблицы нет на экране во время загрузки, менеджера нет в списке`.

- [ ] **Step 3: Адрес от последнего значения и таблица на экране**

Замените содержимое `apps/admin/src/deals/deals-keys.ts`:

```ts
/**
 * Cache keys of the «Сделки» section (stage 8, part 5). A file of their own: the live updates
 * (`use-realtime.ts`, the main file of the panel) read them, and nothing else of the section.
 */
export const DEALS_KEY = ['deals'] as const;
export const dealListsKey = () => [...DEALS_KEY, 'list'] as const;
export const dealCountsKey = () => [...DEALS_KEY, 'counts'] as const;
export const dealFiltersKey = () => [...DEALS_KEY, 'filters'] as const;
export const dealAssigneesKey = () => [...DEALS_KEY, 'assignees'] as const;
export const dealCardsKey = () => [...DEALS_KEY, 'card'] as const;
export const dealCardKey = (id: string) => [...dealCardsKey(), id] as const;
```

Замените содержимое `apps/admin/src/deals/use-deals.ts`:

```ts
import type { DealFilterCreate } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createDealFilter,
  dealCounts,
  deleteDealFilter,
  listAssignees,
  listDealFilters,
  listDeals,
} from '../api/deals.js';
import { countParams, type DealsAddress, listParams } from './deal-address.js';
import { dealAssigneesKey, dealCountsKey, dealFiltersKey, dealListsKey } from './deals-keys.js';

/**
 * The list page by page. The filters and the order are in the key, so another order is another
 * list that starts without a cursor: a cursor of another order is refused (400). The old rows stay
 * on screen while a new list loads, so a press on the table is not lost with it; the page shows no
 * «Показать ещё» meanwhile (`isPlaceholderData`): that button would ask the old list's next page.
 */
export function useDeals(address: DealsAddress) {
  const query = listParams(address).toString();
  return useInfiniteQuery({
    queryKey: [...dealListsKey(), query],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams(query);
      if (pageParam !== undefined) params.set('before', pageParam);
      return listDeals(params.toString(), signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** The counters under the same filters; the old numbers stay on screen until the new ones come. */
export function useDealCounts(address: DealsAddress) {
  const query = countParams(address).toString();
  return useQuery({
    queryKey: [...dealCountsKey(), query],
    queryFn: ({ signal }) => dealCounts(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** Who a deal can be given to: `[]` until known, and after a failure (the list still works). */
export function useAssignees() {
  return useQuery({
    queryKey: dealAssigneesKey(),
    queryFn: ({ signal }) => listAssignees(signal),
  });
}

export function useDealFilters() {
  return useQuery({
    queryKey: dealFiltersKey(),
    queryFn: ({ signal }) => listDealFilters(signal),
  });
}

export function useSaveDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealFilterCreate) => createDealFilter(body),
    onSuccess: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}

export function useDeleteDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDealFilter(id),
    onSettled: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}
```

Замените содержимое `apps/admin/src/api/deals.ts`:

```ts
import {
  type DealAssigneesResponse,
  DealAssigneesResponseSchema,
  type DealCounts,
  DealCountsSchema,
  type DealFilterCreate,
  type DealFiltersResponse,
  DealFiltersResponseSchema,
  type DealFilterView,
  DealFilterViewSchema,
  type DealsResponse,
  DealsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);

/** A page of the list; `query` comes from `listParams` with the cursor of the page, if any. */
export function listDeals(query: string, signal?: AbortSignal): Promise<DealsResponse> {
  return apiRequest(withQuery('/deals', query), { schema: DealsResponseSchema, signal });
}

/** The counters of the stages; `query` comes from `countParams`. */
export function dealCounts(query: string, signal?: AbortSignal): Promise<DealCounts> {
  return apiRequest(withQuery('/deals/counts', query), { schema: DealCountsSchema, signal });
}

/** Who a deal can be given to: the active accounts, id and name. */
export function listAssignees(signal?: AbortSignal): Promise<DealAssigneesResponse> {
  return apiRequest('/deals/assignees', { schema: DealAssigneesResponseSchema, signal });
}

/** The manager's own saved filters. */
export function listDealFilters(signal?: AbortSignal): Promise<DealFiltersResponse> {
  return apiRequest('/deal-filters', { schema: DealFiltersResponseSchema, signal });
}

export function createDealFilter(body: DealFilterCreate): Promise<DealFilterView> {
  return apiRequest('/deal-filters', {
    method: 'POST',
    body,
    schema: DealFilterViewSchema,
  });
}

export function deleteDealFilter(id: string): Promise<undefined> {
  return apiRequest(`/deal-filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
```

Замените содержимое `apps/admin/src/deals/deal-counters.tsx`:

```tsx
import type { DealCounts, DealStage } from '@amin/contracts';
import { Button, Group } from '@mantine/core';
import { type ChangeAddress, type DealsAddress, stagesOfView } from './deal-address.js';
import { STAGE_COLOR } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/**
 * The counters of the stages of the view (the spec of the CRM, section 8.3): each one switches its
 * stage in the filter of the table, «Все» takes the filter off.
 */
export function DealCounters({
  address,
  counts,
  onChange,
}: {
  address: DealsAddress;
  counts: DealCounts;
  onChange: ChangeAddress;
}) {
  const { t } = useDealsTranslation();
  const toggle = (stage: DealStage) =>
    onChange((current) => ({
      ...current,
      stages: current.stages.includes(stage)
        ? current.stages.filter((other) => other !== stage)
        : [...current.stages, stage],
    }));
  return (
    <Group gap="xs" role="group" aria-label={t('counters')}>
      <Button
        size="compact-sm"
        variant={address.stages.length === 0 ? 'filled' : 'default'}
        aria-pressed={address.stages.length === 0}
        onClick={() => onChange((current) => ({ ...current, stages: [] }))}
      >
        {t('total', { value: counts.total })}
      </Button>
      {stagesOfView(address.view).map((stage) => {
        const pressed = address.stages.includes(stage);
        return (
          <Button
            key={stage}
            size="compact-sm"
            color={STAGE_COLOR[stage]}
            variant={pressed ? 'filled' : 'light'}
            aria-pressed={pressed}
            onClick={() => toggle(stage)}
          >
            {t('counter', { stage: t(`stages.${stage}`), value: counts.counts[stage] })}
          </Button>
        );
      })}
    </Group>
  );
}
```

Замените содержимое `apps/admin/src/deals/deal-filter-bar.tsx`:

```tsx
import {
  CONVERSATION_CHANNELS,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  DEAL_DESTINATION_MAX,
  DEAL_FILTER_DAYS_MAX,
  DEAL_SORTS,
  DEAL_VIEWS,
  DEALS_SEARCH_MAX,
} from '@amin/contracts';
import { Button, NativeSelect, SimpleGrid, Stack } from '@mantine/core';
import { useState } from 'react';
import { CommitInput } from './commit-input.js';
import {
  ASSIGNEE_ALL,
  ASSIGNEE_DEFAULT,
  type ChangeAddress,
  type DealsAddress,
  isFilterDays,
  isTripMonth,
} from './deal-address.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useAssignees } from './use-deals.js';

/** Who holds the deals: the choices every manager has; then each manager by name (`assignees`). */
const ASSIGNEES = [ASSIGNEE_DEFAULT, 'me', 'none', ASSIGNEE_ALL] as const;
const ANY = '';

/**
 * The filters of the table (the spec of the CRM, section 7.1), each written straight into the
 * address. A change of the view takes the stages off: those of the old view may not exist in it.
 * A change is a function of the address as it is at that moment (`ChangeAddress`), not as it was
 * when the bar rendered: a field and a press can land in one moment.
 */
export function DealFilterBar({
  address,
  onChange,
}: {
  address: DealsAddress;
  onChange: ChangeAddress;
}) {
  const { t, common } = useDealsTranslation();
  const people = useAssignees().data?.managers ?? [];
  const known =
    ASSIGNEES.some((value) => value === address.assignee) ||
    people.some((person) => person.id === address.assignee);
  // The fields used less often take the place of the rows of the table until they are asked for.
  const inUse = [
    address.channel,
    address.source,
    address.destination,
    address.tripMonth,
    address.minSilentDays,
    address.minIdleDays,
    address.tag,
  ].some((value) => value !== undefined);
  const [open, setOpen] = useState(inUse);
  if (inUse && !open) setOpen(true);
  const days = (field: 'minSilentDays' | 'minIdleDays') => ({
    type: 'number',
    min: 0,
    max: DEAL_FILTER_DAYS_MAX,
    value: String(address[field] ?? ''),
    isValid: isFilterDays,
    invalidText: t('filters.daysInvalid'),
    onCommit: (text: string) =>
      onChange((current) => ({ ...current, [field]: text === '' ? undefined : Number(text) })),
  });
  const text = (field: 'q' | 'destination' | 'tag' | 'tripMonth') => ({
    value: address[field] ?? '',
    onCommit: (value: string) =>
      onChange((current) => ({ ...current, [field]: value === '' ? undefined : value })),
  });

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
        <CommitInput
          label={t('filters.search')}
          placeholder={t('filters.searchHint')}
          maxLength={DEALS_SEARCH_MAX}
          {...text('q')}
        />
        <NativeSelect
          label={t('filters.view')}
          data={DEAL_VIEWS.map((value) => ({ value, label: t(`filters.views.${value}`) }))}
          value={address.view}
          onChange={(event) => {
            const view = DEAL_VIEWS.find((value) => value === event.currentTarget.value);
            if (view !== undefined) onChange((current) => ({ ...current, view, stages: [] }));
          }}
        />
        <NativeSelect
          label={t('filters.assignee')}
          data={[
            ...ASSIGNEES.map((value) => ({ value, label: t(`filters.assignees.${value}`) })),
            ...people.map((person) => ({ value: person.id, label: person.name })),
            ...(known ? [] : [{ value: address.assignee, label: t('filters.assignees.one') }]),
          ]}
          value={address.assignee}
          onChange={(event) => {
            const assignee = event.currentTarget.value;
            onChange((current) => ({ ...current, assignee }));
          }}
        />
        <NativeSelect
          label={t('filters.sort')}
          data={DEAL_SORTS.map((value) => ({ value, label: t(`sorts.${value}`) }))}
          value={address.sort}
          onChange={(event) => {
            const sort = DEAL_SORTS.find((value) => value === event.currentTarget.value);
            if (sort !== undefined) onChange((current) => ({ ...current, sort }));
          }}
        />
      </SimpleGrid>
      {open && (
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
          <NativeSelect
            label={t('filters.channel')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CONVERSATION_CHANNELS.map((value) => ({
                value,
                label: common(`conversations.channels.${value}`),
              })),
            ]}
            value={address.channel ?? ANY}
            onChange={(event) => {
              const channel = CONVERSATION_CHANNELS.find(
                (value) => value === event.currentTarget.value,
              );
              onChange((current) => ({ ...current, channel }));
            }}
          />
          <NativeSelect
            label={t('filters.source')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
            ]}
            value={address.source ?? ANY}
            onChange={(event) => {
              const source = CUSTOMER_SOURCES.find((value) => value === event.currentTarget.value);
              onChange((current) => ({ ...current, source }));
            }}
          />
          <CommitInput
            label={t('filters.destination')}
            maxLength={DEAL_DESTINATION_MAX}
            {...text('destination')}
          />
          <CommitInput
            label={t('filters.tripMonth')}
            type="month"
            isValid={isTripMonth}
            invalidText={t('filters.tripMonthInvalid')}
            {...text('tripMonth')}
          />
          <CommitInput label={t('filters.minSilentDays')} {...days('minSilentDays')} />
          <CommitInput label={t('filters.minIdleDays')} {...days('minIdleDays')} />
          <CommitInput label={t('filters.tag')} maxLength={CUSTOMER_TAG_MAX} {...text('tag')} />
        </SimpleGrid>
      )}
      {!inUse && (
        <Button
          size="compact-sm"
          variant="subtle"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setOpen(!open)}
        >
          {t(open ? 'filters.less' : 'filters.more')}
        </Button>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/deals-page.tsx`:

```tsx
import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import {
  addressOf,
  type ChangeAddress,
  isDefaultAddress,
  searchOf,
  uniqueDeals,
} from '../deals/deal-address.js';
import { DealFilterBar } from '../deals/deal-filter-bar.js';
import { DealSavedFilters } from '../deals/deal-saved-filters.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { DealsTable } from '../deals/deals-table.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';

/**
 * The «Сделки» section (stage 8, part 5; the spec of the CRM, section 8.3): the counters of the
 * stages, the filters — all of them in the address, so a link shows a colleague the same list —
 * saved and ready filters, and the table of the deals page by page. Every signed-in manager sees
 * every deal; by default — their own and nobody's. The list keeps itself up to date (`deal.*`).
 * Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const selected = params.get('deal');
  const deals = useDeals(address);
  const counts = useDealCounts(address);
  // While a new list loads the rows are the old list's and `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(deals.dataUpdatedAt);
  if (deals.dataUpdatedAt !== 0 && deals.dataUpdatedAt !== readAt) setReadAt(deals.dataUpdatedAt);

  // The address as last written: a change starts from it, not from this render. A field left and a
  // counter pressed land in one moment, and the page has not seen the first change yet.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  const write = (next: URLSearchParams, replace: boolean) => {
    latest.current = next;
    setParams(next, { replace });
  };
  const change: ChangeAddress = (update) =>
    write(searchOf(update(addressOf(latest.current)), latest.current.get('deal')), true);
  const select = (id: string | null) => write(searchOf(addressOf(latest.current), id), false);

  let list: ReactNode;
  if (deals.data === undefined && !deals.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (deals.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
        <Button onClick={() => void deals.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = uniqueDeals(deals.data.pages);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t('empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DealsTable
            deals={rows}
            address={address}
            selected={selected}
            now={readAt}
            busy={deals.isPlaceholderData}
            onSort={(sort) => change((current) => ({ ...current, sort }))}
            onSelect={select}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && !deals.isPlaceholderData && (
            <Button
              variant="default"
              loading={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap">
          <Title order={2}>{t('title')}</Title>
          {!isDefaultAddress(address) && (
            <Button
              size="compact-sm"
              variant="subtle"
              onClick={() => change(() => addressOf(new URLSearchParams()))}
            >
              {t('filters.reset')}
            </Button>
          )}
        </Group>
        <Text c="dimmed">{t('intro')}</Text>
      </Stack>
      {counts.data !== undefined && (
        <DealCounters address={address} counts={counts.data} onChange={change} />
      )}
      {counts.data === undefined && counts.isError && (
        <Stack align="flex-start">
          <Alert color="red" role="alert">
            {errorMessage(counts.error, common)}
          </Alert>
          <Button onClick={() => void counts.refetch()}>{common('errors.retry')}</Button>
        </Stack>
      )}
      <DealSavedFilters address={address} onChange={change} />
      <DealFilterBar address={address} onChange={change} />
      {list}
    </Stack>
  );
}
```

Внесите правки в адрес, сохранённые фильтры и таблицу:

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

edit('apps/admin/src/deals/deal-address.ts', [
    ("const { shape } = DealsFilterSchema;\n",
     "/**\n * A change of the filters: a function of the address at the moment it applies, not at the render\n"
     " * that made the button. A field left and a counter pressed land in one moment (a phone does it).\n */\n"
     "export type ChangeAddress = (update: (current: DealsAddress) => DealsAddress) => void;\n\n"
     "const { shape } = DealsFilterSchema;\n"),
])

edit('apps/admin/src/deals/deal-saved-filters.tsx', [
    ("import {\n  type DealsAddress,", "import {\n  type ChangeAddress,\n  type DealsAddress,"),
    ("  address: DealsAddress;\n  onChange: (next: DealsAddress) => void;\n}) {\n  const { t, common } = useDealsTranslation();\n  const filters = useDealFilters();",
     "  address: DealsAddress;\n  onChange: ChangeAddress;\n}) {\n  const { t, common } = useDealsTranslation();\n  const filters = useDealFilters();"),
    ("  const apply = (filter: SavedDealFilter) => onChange(fromSaved(filter, address.sort));\n",
     "  const apply = (filter: SavedDealFilter) => onChange((current) => fromSaved(filter, current.sort));\n"),
])

edit('apps/admin/src/deals/deals-table.tsx', [
    ("""        <Anchor component={Link} to={{ search: searchOf(address, deal.id).toString() }} fw={600}>
          {title}
        </Anchor>
""", """        <Anchor
          component={Link}
          to={{ search: searchOf(address, deal.id).toString() }}
          fw={600}
          onClick={(event) => {
            // The address may have changed in this very moment: the page writes it, not the link.
            // A new tab (a modifier key) stays with the browser.
            if (
              event.button === 0 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            ) {
              event.preventDefault();
              onSelect(deal.id);
            }
          }}
        >
          {title}
        </Anchor>
"""),
    (" * a kanban: it stays readable with many customers. A click on a row chooses the deal (`?deal=<id>`),\n * the card that opens from it is part 6; the channel leads to the conversation meanwhile.\n */",
     " * a kanban: it stays readable with many customers. A click on a row chooses the deal (`?deal=<id>`)\n * and the page opens its card (part 6); the channel leads to the conversation. `busy` — the rows of\n * the list before, while the next list loads: they stay, so a press on the table is not lost.\n */"),
    ("  now,\n  onSort,\n  onSelect,\n}: {\n  deals: readonly DealSummary[];", "  now,\n  busy,\n  onSort,\n  onSelect,\n}: {\n  deals: readonly DealSummary[];"),
    ("  now: number;\n  onSort: (sort: DealSort) => void;", "  now: number;\n  busy: boolean;\n  onSort: (sort: DealSort) => void;"),
    ("      <Table striped highlightOnHover aria-label={t('table')}>\n", "      <Table\n        striped\n        highlightOnHover\n        aria-label={t('table')}\n        aria-busy={busy}\n        opacity={busy ? 0.6 : undefined}\n      >\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/pages/deals apps/admin/src/deals apps/admin/src/realtime/realtime-deals.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  6 passed (6)`, `Tests  60 passed (60)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md
git commit -m "fix(admin): the address of the deals changes from its last value, the table stays while a list loads, a manager in the filter

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Панель по адресу: клиент, переписка, заявки, заметки, история

**Files:**
- Create: `apps/admin/src/deals/use-deal.ts`, `deal-drawer.tsx`, `deal-controls.tsx` (пока только показывает стадию и ответственного, управление — задача 5), `deal-notes.tsx`, `deal-history.tsx`, `apps/admin/src/pages/deal-drawer.spec.tsx`, `apps/admin/src/realtime/realtime-deal-card.spec.tsx`
- Modify: `apps/admin/src/api/deals.ts`, `deals-error.ts`, `apps/admin/src/pages/deals-page.tsx`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/realtime/use-realtime.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/deal-drawer.spec.tsx`:

```tsx
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AT,
  calls,
  conversation,
  customer,
  ID,
  message,
  OTHER,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  addressNow,
  DEAL,
  dealCard,
  dealLead,
  EVENT,
  LEAD,
  lastList,
  listCalls,
  NOTE,
  renderAt,
  withDrawer,
} from '../test/deals.js';

const MESSAGES = `GET /api/conversations/${ID}/messages`;

/** The card of a deal beside the list (stage 8, part 6; the spec of the CRM, section 8.4). */
describe('the card of a deal', () => {
  beforeAll(() => import('./deals-page.js'));

  const panelOf = () => screen.findByRole('dialog', { name: 'Сделка' });

  it('opens from the address over the list, and the list is read without it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Сделки', hidden: true });
    expect(lastList(api).has('deal')).toBe(false);
    expect(addressNow().get('assignee')).toBe('all');
  });

  it('opens on a click on a row and closes, the list not read again and the filters kept', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    const { user } = renderAt('/deals?assignee=all');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    const lists = listCalls(api).length;

    await user.click(within(table).getByRole('row', { name: /Айгуль/ }));

    const panel = await panelOf();
    expect(addressNow().get('deal')).toBe(DEAL);
    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Сделка' })).not.toBeInTheDocument(),
    );
    expect(addressNow().has('deal')).toBe(false);
    expect(addressNow().get('assignee')).toBe('all');
    expect(listCalls(api)).toHaveLength(lists);
  });

  it('stays open after a click beside it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt(`/deals?assignee=all&deal=${DEAL}`);
    const panel = await panelOf();

    const overlay = document.querySelector('.mantine-Drawer-overlay');
    if (overlay === null) throw new Error('the card has no background');
    fireEvent.click(overlay);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panel).toBeInTheDocument();
    expect(addressNow().get('deal')).toBe(DEAL);
  });

  it('opens nothing for an empty `deal` in the address', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt('/deals?deal=');

    await screen.findByRole('table', { name: 'Сделки' });
    expect(screen.queryByRole('dialog', { name: 'Сделка' })).not.toBeInTheDocument();
  });

  it('shows the conversation as on its page and marks it read', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    withConversation(api, conversation({ unreadCount: 2 }), [message({ text: 'Хочу в Турцию' })]);
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Взять себе' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Отправить' })).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('has a tab for each conversation of the customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(
      api,
      dealCard({
        conversations: [
          { id: ID, channel: 'whatsapp', status: 'open' },
          { id: OTHER, channel: 'instagram', status: 'open' },
        ],
      }),
    );
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
    const { user } = renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    await user.click(await within(panel).findByRole('tab', { name: 'Instagram' }));

    expect(await within(panel).findByText('Из Instagram')).toBeInTheDocument();
  });

  it('lists the leads with a link to each and the main one marked', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ mainLeadId: LEAD, leads: [dealLead()] }));
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    const link = await within(panel).findByRole('link', { name: 'Rixos Premium' });
    expect(link).toHaveAttribute('href', `/leads/${LEAD}`);
    expect(within(panel).getByText('Основная')).toBeInTheDocument();
    expect(within(panel).getByText('В работе')).toBeInTheDocument();
  });

  it('adds a note and deletes the manager’s own, not a colleague’s', async () => {
    const api = signedIn(STAFF);
    const mine = {
      id: NOTE,
      dealId: DEAL,
      manager: { id: STAFF.id, name: 'Анна' },
      text: 'Перезвонить',
      createdAt: AT,
    };
    const theirs = {
      id: EVENT,
      dealId: DEAL,
      manager: { id: LEAD, name: 'Бакыт' },
      text: 'Просил скидку',
      createdAt: AT,
    };
    let notes = [theirs];
    withDrawer(api);
    api.on('GET', `/deals/${DEAL}`, () => ({
      status: 200,
      body: dealCard({ notes }),
    }));
    api.on('POST', `/deals/${DEAL}/notes`, () => {
      notes = [mine, theirs];
      return { status: 201, body: mine };
    });
    api.on('DELETE', `/notes/${NOTE}`, () => {
      notes = [theirs];
      return { status: 204 };
    });
    const { user } = renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    await user.type(await within(panel).findByRole('textbox', { name: 'Новая заметка' }), 'Позже');
    await user.click(within(panel).getByRole('button', { name: 'Добавить заметку' }));

    expect(await within(panel).findByText('Перезвонить')).toBeInTheDocument();
    expect(calls(api, `POST /api/deals/${DEAL}/notes`)[0]?.body).toEqual({ text: 'Позже' });
    expect(within(panel).getAllByRole('button', { name: 'Удалить заметку' })).toHaveLength(1);

    await user.click(within(panel).getByRole('button', { name: 'Удалить заметку' }));
    await waitFor(() => expect(within(panel).queryByText('Перезвонить')).not.toBeInTheDocument());
    expect(listCalls(api)).toHaveLength(1);
  });

  it('says in the history who was given the deal and when it was taken off', async () => {
    const api = signedIn(STAFF);
    withDrawer(
      api,
      dealCard({
        events: [
          {
            id: EVENT,
            at: AT,
            kind: 'assigned',
            actor: 'manager',
            manager: { id: LEAD, name: 'Бакыт' },
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: NOTE,
            at: AT,
            kind: 'assigned',
            actor: 'auto',
            manager: null,
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: LEAD,
            at: AT,
            kind: 'stage',
            actor: 'auto',
            manager: null,
            fromStage: 'new_contact',
            toStage: 'lead',
            fact: 'lead_created',
            comment: null,
          },
        ],
      }),
    );
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Назначен: Бакыт')).toBeInTheDocument();
    expect(within(panel).getByText('Ответственный снят')).toBeInTheDocument();
    expect(within(panel).getByText('Новый контакт → Заявка')).toBeInTheDocument();
  });

  it('shows no conversation and no notes of an erased customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ customer: customer({ name: null, phone: null, erasedAt: AT }) }));
    withConversation(
      api,
      conversation({ customer: customer({ name: null, phone: null, erasedAt: AT }) }),
      [],
    );
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(
      await within(panel).findByRole('heading', { name: 'Удалённый клиент' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/Данные клиента удалены/)).toBeInTheDocument();
    expect(calls(api, MESSAGES)).toHaveLength(0);
    expect(within(panel).queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
  });

  it('says that a deal is gone, and can try again', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    api.on('GET', `/deals/${DEAL}`, {
      status: 404,
      body: { statusCode: 404, code: 'DEAL_NOT_FOUND', message: 'No such deal' },
    });
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Этой сделки уже нет')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});
```

Создайте `apps/admin/src/realtime/realtime-deal-card.spec.tsx`:

```tsx
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, ID, signedIn, STAFF } from '../test/conversations.js';
import { DEAL, renderAt, withDrawer } from '../test/deals.js';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

const CARD = `GET /api/deals/${DEAL}`;
const CUSTOMER = conversation().customer.id;

/** The open card follows the events (stage 8, part 6). */
describe('the card of a deal in the live updates', () => {
  beforeAll(() => import('../pages/deals-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER },
    { type: 'customer.updated', customerId: CUSTOMER },
    { type: 'lead.updated', leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01', conversationId: ID },
  ])('reads it again on $type', async (event) => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt(`/deals?deal=${DEAL}`);
    await screen.findByRole('heading', { name: 'Айгуль' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    FakeSocket.instances.at(-1)!.open();
    const before = api.calls().filter((call) => call.route === CARD).length;

    FakeSocket.instances.at(-1)!.deliver(event);

    await waitFor(() =>
      expect(api.calls().filter((call) => call.route === CARD)).toHaveLength(before + 1),
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/deal-drawer.spec.tsx apps/admin/src/realtime/realtime-deal-card.spec.tsx`

Expected: FAIL: панели нет. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  12 failed (12)`.

- [ ] **Step 3: Написать запросы, панель и подписку на события**

Замените содержимое `apps/admin/src/api/deals.ts`:

```ts
import {
  type DealAssigneesResponse,
  DealAssigneesResponseSchema,
  type DealCard,
  DealCardSchema,
  type DealCounts,
  DealCountsSchema,
  type DealFilterCreate,
  type DealFiltersResponse,
  DealFiltersResponseSchema,
  type DealFilterView,
  DealFilterViewSchema,
  type DealLose,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
  type DealReopen,
  type DealsResponse,
  DealsResponseSchema,
  type DealUpdate,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);
const dealPath = (id: string) => `/deals/${encodeURIComponent(id)}`;

/** A page of the list; `query` comes from `listParams` with the cursor of the page, if any. */
export function listDeals(query: string, signal?: AbortSignal): Promise<DealsResponse> {
  return apiRequest(withQuery('/deals', query), { schema: DealsResponseSchema, signal });
}

/** The counters of the stages; `query` comes from `countParams`. */
export function dealCounts(query: string, signal?: AbortSignal): Promise<DealCounts> {
  return apiRequest(withQuery('/deals/counts', query), { schema: DealCountsSchema, signal });
}

/** Who a deal can be given to: the active accounts, id and name. */
export function listAssignees(signal?: AbortSignal): Promise<DealAssigneesResponse> {
  return apiRequest('/deals/assignees', { schema: DealAssigneesResponseSchema, signal });
}

export function getDeal(id: string, signal?: AbortSignal): Promise<DealCard> {
  return apiRequest(dealPath(id), { schema: DealCardSchema, signal });
}

/** Each change answers with the card as it is after it. */
export function updateDeal(id: string, change: DealUpdate): Promise<DealCard> {
  return apiRequest(dealPath(id), { method: 'PATCH', body: change, schema: DealCardSchema });
}

export function loseDeal(id: string, body: DealLose): Promise<DealCard> {
  return apiRequest(`${dealPath(id)}/lose`, { method: 'POST', body, schema: DealCardSchema });
}

export function reopenDeal(id: string, body: DealReopen): Promise<DealCard> {
  return apiRequest(`${dealPath(id)}/reopen`, { method: 'POST', body, schema: DealCardSchema });
}

export function addDealNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
  return apiRequest(`${dealPath(id)}/notes`, {
    method: 'POST',
    body,
    schema: DealNoteViewSchema,
  });
}

export function deleteDealNote(id: string): Promise<undefined> {
  return apiRequest(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** The manager's own saved filters. */
export function listDealFilters(signal?: AbortSignal): Promise<DealFiltersResponse> {
  return apiRequest('/deal-filters', { schema: DealFiltersResponseSchema, signal });
}

export function createDealFilter(body: DealFilterCreate): Promise<DealFilterView> {
  return apiRequest('/deal-filters', {
    method: 'POST',
    body,
    schema: DealFilterViewSchema,
  });
}

export function deleteDealFilter(id: string): Promise<undefined> {
  return apiRequest(`/deal-filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
```

Создайте `apps/admin/src/deals/use-deal.ts`:

```ts
import type { DealLose, DealNoteCreate, DealReopen, DealUpdate } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDealNote,
  deleteDealNote,
  getDeal,
  loseDeal,
  reopenDeal,
  updateDeal,
} from '../api/deals.js';
import { dealCardKey } from './deals-keys.js';

export function useDeal(id: string) {
  return useQuery({
    queryKey: dealCardKey(id),
    queryFn: ({ signal }) => getDeal(id, signal),
  });
}

/*
 * A change answers with the card: it is kept as is. The lists are never read again from here —
 * that would cancel a page of «Показать ещё»; `deal.updated` reaches them through `use-realtime.ts`.
 */

export function useUpdateDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: DealUpdate) => updateDeal(id, change),
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

export function useLoseDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealLose) => loseDeal(id, body),
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

/** Back to work; the date payment is due goes in a second request (`reopen` takes only a stage). */
export function useReopenDeal(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      stage,
      paymentDueOn,
    }: {
      stage: DealReopen['stage'];
      paymentDueOn?: string | undefined;
    }) => {
      const card = await reopenDeal(id, { stage });
      return paymentDueOn === undefined ? card : updateDeal(id, { paymentDueOn });
    },
    onSuccess: (card) => client.setQueryData(dealCardKey(id), card),
  });
}

export function useAddDealNote(dealId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealNoteCreate) => addDealNote(dealId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: dealCardKey(dealId) }),
  });
}

export function useDeleteDealNote(dealId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) => deleteDealNote(noteId),
    onSuccess: () => client.invalidateQueries({ queryKey: dealCardKey(dealId) }),
  });
}
```

Замените содержимое `apps/admin/src/deals/deals-error.ts`:

```ts
import { DEAL_FILTERS_MAX, DealErrorCode, DealFilterErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change of the saved filters, by the API's code. */
export function dealFilterErrorMessage(
  error: unknown,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, DealFilterErrorCode.nameTaken)) return t('saved.errors.nameTaken');
  if (isApiRequestError(error, DealFilterErrorCode.limitReached)) {
    return t('saved.errors.limitReached', { max: DEAL_FILTERS_MAX });
  }
  if (isApiRequestError(error, DealFilterErrorCode.notFound)) return t('saved.errors.notFound');
  return errorMessage(error, common);
}

/** Every refusal of a change of a deal or of its lead, by its key in the texts (`drawer.errors`). */
const DEAL_ERRORS = [
  'notFound',
  'closed',
  'notClosed',
  'openExists',
  'customerErased',
  'paidConfirmRequired',
  'lostReasonRequired',
  'managerUnknown',
  'datesInverted',
  'noteNotFound',
  'noteForbidden',
] as const satisfies readonly (keyof typeof DealErrorCode)[];

/** The text for a refused change of a deal, or of its lead, by the API's code. */
export function dealErrorMessage(error: unknown, t: TFunction<'deals'>, common: TFunction): string {
  const key = DEAL_ERRORS.find((name) => isApiRequestError(error, DealErrorCode[name]));
  return key === undefined ? errorMessage(error, common) : t(`drawer.errors.${key}`);
}
```

Создайте `apps/admin/src/deals/deal-drawer.tsx`:

```tsx
import { type DealCard, formatPhoneNumber } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Drawer,
  Group,
  Loader,
  Paper,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDay } from '../format.js';
import { STATUS_COLOR } from '../leads/lead-text.js';
import { priceText } from '../search/search-text.js';
import { DealControls } from './deal-controls.js';
import { DealHistory } from './deal-history.js';
import { DealNotes } from './deal-notes.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useDeal } from './use-deal.js';

/** The conversation of the deal; with a tab for each, when the customer wrote in several channels. */
function DealConversations({ card }: { card: DealCard }) {
  const { common } = useDealsTranslation();
  const [chosen, setChosen] = useState(card.conversationId);
  if (card.conversations.length < 2) {
    return <ConversationThread compact conversationId={card.conversationId} />;
  }
  const active = card.conversations.some((item) => item.id === chosen)
    ? chosen
    : card.conversationId;
  return (
    <Tabs
      value={active}
      keepMounted={false}
      onChange={(value) => {
        if (value !== null) setChosen(value);
      }}
    >
      <Tabs.List>
        {card.conversations.map((item) => (
          <Tabs.Tab key={item.id} value={item.id}>
            {common(`conversations.channels.${item.channel}`)}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {card.conversations.map((item) => (
        <Tabs.Panel key={item.id} value={item.id} pt="xs">
          <ConversationThread compact conversationId={item.id} />
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/** The leads of the deal, newest first, each a link to its own card. */
function DealLeads({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.leads')}</Title>
      {card.leads.length === 0 ? (
        <Text c="dimmed">{t('drawer.noLeads')}</Text>
      ) : (
        card.leads.map((lead) => (
          <Paper key={lead.id} withBorder p="xs">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={0}>
                <Anchor component={Link} to={`/leads/${lead.id}`} size="sm" fw={600}>
                  {lead.hotel}
                </Anchor>
                <Text size="xs" c="dimmed">
                  {lead.resort},{' '}
                  {common('leads.card.datesValue', {
                    date: formatDay(lead.checkIn),
                    nights: lead.nights,
                  })}
                </Text>
                <Text size="sm">{priceText(lead.price, lead.currency)}</Text>
              </Stack>
              <Group gap={6}>
                {lead.id === card.mainLeadId && (
                  <Badge variant="outline" color="gray">
                    {t('drawer.mainLead')}
                  </Badge>
                )}
                <Badge variant="light" color={STATUS_COLOR[lead.status]}>
                  {common(`leads.statuses.${lead.status}`)}
                </Badge>
              </Group>
            </Group>
          </Paper>
        ))
      )}
    </Stack>
  );
}

function DealPanel({ id }: { id: string }) {
  const { t, common } = useDealsTranslation();
  const deal = useDeal(id);
  if (deal.data === undefined && !deal.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  if (deal.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {dealErrorMessage(deal.error, t, common)}
        </Alert>
        <Button onClick={() => void deal.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  }
  const card = deal.data;
  const title = customerTitle(card.customer, common);
  const { phone } = card.customer;
  const erased = card.customer.erasedAt !== null;
  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        <Stack gap={0}>
          <Title order={3}>{title}</Title>
          {phone !== null && title !== formatPhoneNumber(phone) && (
            <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
          )}
        </Stack>
        {!erased && (
          <Anchor component={Link} to={`/conversations/${card.conversationId}`} size="sm">
            {t('drawer.openConversation')}
          </Anchor>
        )}
      </Group>
      <DealControls card={card} />
      <Stack gap="xs">
        <Title order={4}>{t('drawer.conversation')}</Title>
        {erased ? (
          <Alert color="gray">{common('conversations.customer.erase.done')}</Alert>
        ) : (
          <DealConversations card={card} />
        )}
      </Stack>
      <DealLeads card={card} />
      {!erased && <DealNotes card={card} />}
      <DealHistory card={card} />
    </Stack>
  );
}

/**
 * The card of a deal beside the list (stage 8, part 6; the spec of the CRM, section 8.4), open
 * while the address has `?deal=<id>`; the list under it keeps its rows, its filters and its scroll.
 * Only the × closes it: Esc would close an inner dialog together with the card, and a click beside
 * it would take the reply being typed with it.
 */
export function DealDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useDealsTranslation();
  return (
    <Drawer
      opened={id !== null}
      onClose={onClose}
      position="right"
      size={760}
      title={t('drawer.title')}
      closeOnEscape={false}
      closeOnClickOutside={false}
      closeButtonProps={{ 'aria-label': t('drawer.close') }}
    >
      {id !== null && <DealPanel key={id} id={id} />}
    </Drawer>
  );
}
```

Создайте `apps/admin/src/deals/deal-controls.tsx`:

```tsx
import type { DealCard } from '@amin/contracts';
import { Badge, Group, Text } from '@mantine/core';
import { STAGE_COLOR } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/** What the deal is at and who holds it; the changes are in the next task of the part. */
export function DealControls({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  return (
    <Group gap="xs">
      <Badge variant="light" color={STAGE_COLOR[card.stage]}>
        {t(`stages.${card.stage}`)}
      </Badge>
      <Text size="sm">{card.assignedManager?.name ?? t('nobody')}</Text>
    </Group>
  );
}
```

Создайте `apps/admin/src/deals/deal-notes.tsx`:

```tsx
import { CUSTOMER_NOTE_MAX, type DealCard, type DealNoteView } from '@amin/contracts';
import {
  Alert,
  Button,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useAddDealNote, useDeleteDealNote } from './use-deal.js';

/**
 * The notes of the customer, newest first (section 4.2): a note written here also remembers the
 * deal. Only its author or an administrator deletes one; there is no editing.
 */
export function DealNotes({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const add = useAddDealNote(card.id);
  const remove = useDeleteDealNote(card.id);
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const mayDelete = (note: DealNoteView) =>
    me.data?.role === 'admin' || (note.manager !== null && note.manager.id === me.data?.id);
  const error = add.error ?? remove.error;

  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.notes.title')}</Title>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '') return;
          add.mutate({ text: trimmed }, { onSuccess: () => setText('') });
        }}
      >
        <Stack gap="xs">
          <Textarea
            label={t('drawer.notes.new')}
            rows={2}
            maxLength={CUSTOMER_NOTE_MAX}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
          <Group>
            <Button
              type="submit"
              size="compact-sm"
              disabled={trimmed === ''}
              loading={add.isPending}
            >
              {t('drawer.notes.add')}
            </Button>
          </Group>
        </Stack>
      </form>
      {error !== null && (
        <Alert color="red" role="alert">
          {dealErrorMessage(error, t, common)}
        </Alert>
      )}
      {card.notes.length === 0 ? (
        <Text c="dimmed">{t('drawer.notes.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {card.notes.map((note) => (
            <Paper key={note.id} component="li" withBorder p="xs">
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Text size="xs" c="dimmed">
                  {t('drawer.notes.by', {
                    who: note.manager?.name ?? t('actors.manager'),
                    date: formatDateTime(note.createdAt),
                  })}
                  {note.dealId !== card.id && ` · ${t('drawer.notes.otherDeal')}`}
                </Text>
                {mayDelete(note) && (
                  <CloseButton
                    size="sm"
                    aria-label={t('drawer.notes.delete')}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(note.id)}
                  />
                )}
              </Group>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {note.text}
              </Text>
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
```

Создайте `apps/admin/src/deals/deal-history.tsx`:

```tsx
import type { DealCard, DealEventView } from '@amin/contracts';
import { Paper, Stack, Text, Title } from '@mantine/core';
import type { TFunction } from 'i18next';
import { formatDateTime } from '../format.js';
import { useDealsTranslation } from './deals-i18n.js';

/** A history entry in words. In `assigned`, `manager` is the new holder (empty — taken off). */
function eventText(event: DealEventView, t: TFunction<'deals'>): string {
  const stage = (key: DealEventView['fromStage']) => (key === null ? '—' : t(`stages.${key}`));
  switch (event.kind) {
    case 'created':
      return t('drawer.history.created');
    case 'stage':
      return t('drawer.history.stage', { from: stage(event.fromStage), to: stage(event.toStage) });
    case 'assigned':
      return event.manager === null
        ? t('drawer.history.unassigned')
        : t('drawer.history.assigned', { name: event.manager.name });
    case 'details':
      return t('drawer.history.details');
    case 'lost':
      return t('drawer.history.lost', { from: stage(event.fromStage) });
    case 'reopened':
      return t('drawer.history.reopened', { to: stage(event.toStage) });
    case 'comment':
      return t('drawer.history.comment');
  }
}

/**
 * Who did it. In `assigned` the manager of the entry is the new holder, so only the actor is known
 * (section 5.7); elsewhere the manager is who did it.
 */
function eventAuthor(event: DealEventView, t: TFunction<'deals'>): string {
  if (event.kind !== 'assigned' && event.manager !== null) return event.manager.name;
  return t(`actors.${event.actor}`);
}

/** The history of the deal, newest first; the fact behind an automatic move, in words. */
export function DealHistory({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  const newestFirst = [...card.events].reverse();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.history.title')}</Title>
      {newestFirst.length === 0 ? (
        <Text c="dimmed">{t('drawer.history.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ol" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {newestFirst.map((event) => (
            <Paper key={event.id} component="li" withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t('drawer.history.by', {
                  who: eventAuthor(event, t),
                  date: formatDateTime(event.at),
                })}
                {event.fact !== null && ` · ${t(`drawer.history.facts.${event.fact}`)}`}
              </Text>
              <Text size="sm">{eventText(event, t)}</Text>
              {event.comment !== null && (
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {event.comment}
                </Text>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/deals-page.tsx`:

```tsx
import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import {
  addressOf,
  type ChangeAddress,
  isDefaultAddress,
  searchOf,
  uniqueDeals,
} from '../deals/deal-address.js';
import { DealDrawer } from '../deals/deal-drawer.js';
import { DealFilterBar } from '../deals/deal-filter-bar.js';
import { DealSavedFilters } from '../deals/deal-saved-filters.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { DealsTable } from '../deals/deals-table.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';

/**
 * The «Сделки» section (stage 8, part 5; the spec of the CRM, section 8.3): the counters of the
 * stages, the filters — all of them in the address, so a link shows a colleague the same list —
 * saved and ready filters, and the table of the deals page by page. Every signed-in manager sees
 * every deal; by default — their own and nobody's. The list keeps itself up to date (`deal.*`).
 * `?deal=<id>` opens the card of a deal beside the list (part 6). Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const deals = useDeals(address);
  const counts = useDealCounts(address);
  // While a new list loads the rows are the old list's and `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(deals.dataUpdatedAt);
  if (deals.dataUpdatedAt !== 0 && deals.dataUpdatedAt !== readAt) setReadAt(deals.dataUpdatedAt);

  // The address as last written: a change starts from it, not from this render. A field left and a
  // counter pressed land in one moment, and the page has not seen the first change yet.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  const write = (next: URLSearchParams, replace: boolean) => {
    latest.current = next;
    setParams(next, { replace });
  };
  const change: ChangeAddress = (update) =>
    write(searchOf(update(addressOf(latest.current)), latest.current.get('deal')), true);
  const select = (id: string | null) => write(searchOf(addressOf(latest.current), id), false);

  let list: ReactNode;
  if (deals.data === undefined && !deals.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (deals.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
        <Button onClick={() => void deals.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = uniqueDeals(deals.data.pages);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t('empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DealsTable
            deals={rows}
            address={address}
            selected={selected}
            now={readAt}
            busy={deals.isPlaceholderData}
            onSort={(sort) => change((current) => ({ ...current, sort }))}
            onSelect={select}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && !deals.isPlaceholderData && (
            <Button
              variant="default"
              loading={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap">
          <Title order={2}>{t('title')}</Title>
          {!isDefaultAddress(address) && (
            <Button
              size="compact-sm"
              variant="subtle"
              onClick={() => change(() => addressOf(new URLSearchParams()))}
            >
              {t('filters.reset')}
            </Button>
          )}
        </Group>
        <Text c="dimmed">{t('intro')}</Text>
      </Stack>
      {counts.data !== undefined && (
        <DealCounters address={address} counts={counts.data} onChange={change} />
      )}
      {counts.data === undefined && counts.isError && (
        <Stack align="flex-start">
          <Alert color="red" role="alert">
            {errorMessage(counts.error, common)}
          </Alert>
          <Button onClick={() => void counts.refetch()}>{common('errors.retry')}</Button>
        </Stack>
      )}
      <DealSavedFilters address={address} onChange={change} />
      <DealFilterBar address={address} onChange={change} />
      {list}
      <DealDrawer id={selected} onClose={() => select(null)} />
    </Stack>
  );
}
```

Внесите правки в тексты и подписку на события:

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

edit('apps/admin/src/i18n/ru-deals.ts', [
    ("  ready: {\n    myNew: 'Мои новые',",
     """  drawer: {
    title: 'Сделка',
    close: 'Закрыть карточку',
    openConversation: 'Открыть диалог',
    conversation: 'Переписка',
    leads: 'Заявки',
    noLeads: 'Заявок нет.',
    mainLead: 'Основная',
    stage: 'Стадия',
    bookedWithoutBooking:
      'Сделка на стадии «Бронь», но брони среди заявок нет. Поставьте нужную стадию вручную.',
    stageDialog: {
      title: 'Стадия «{{stage}}»',
      paidWarning:
        'Основная заявка сейчас «Оплачена». После смены стадии её статус станет «{{status}}», отметка об оплате снимется.',
      paidOnWarning:
        'Основная заявка будет отмечена как оплаченная. Подтвердите, что оплата получена.',
      paidOnClosingWarning:
        'Сделка закроется, основная заявка будет отмечена как оплаченная. Подтвердите, что оплата получена.',
      dueDate: 'Срок оплаты',
      confirm: 'Подтвердить',
      cancel: 'Отмена',
    },
    lost: {
      button: 'Проиграна',
      title: 'Сделка проиграна',
      reason: 'Причина',
      choose: 'Выберите причину',
      comment: 'Комментарий',
      commentRequired: 'Обязателен для причины «Другое»',
      paid: 'В сделке есть оплата. Оплаченные заявки останутся оплаченными, остальные отменятся; решение о деньгах за менеджером.',
      submit: 'Закрыть как проигранную',
      cancel: 'Отмена',
    },
    leadCancel: {
      title: 'Заявка была последней в сделке',
      hint: 'Сделка закроется как проигранная: укажите причину.',
      submit: 'Отменить заявку и закрыть сделку',
    },
    reopen: {
      button: 'Вернуть в работу',
      title: 'Вернуть сделку в работу',
      stage: 'На стадию',
      submit: 'Вернуть',
      cancel: 'Отмена',
    },
    assignee: {
      label: 'Ответственный',
      nobody: 'Никто',
      offTitle: 'Снять ответственного?',
      offWarning:
        'Диалог закреплён за менеджером {{name}}. Если диалог останется за ним, при следующем чтении сделки задачей он снова станет ответственным.',
      off: 'Снять',
      cancel: 'Отмена',
    },
    details: {
      title: 'Поездка и оплата',
      destination: 'Куда',
      tripFrom: 'С',
      tripTo: 'По',
      amount: 'Сумма',
      currency: 'Валюта',
      paymentDueOn: 'Срок оплаты',
      save: 'Сохранить',
      invalid: {
        destination: 'Слишком длинное название',
        tripFrom: 'Укажите дату, годы 2000–2100',
        tripTo: 'Дата не раньше начала, годы 2000–2100',
        amount: 'Укажите сумму числом, до двух знаков после запятой',
        currency: 'Сумма и валюта заполняются вместе, валюта — три латинские буквы',
        paymentDueOn: 'Укажите дату, годы 2000–2100',
      },
    },
    notes: {
      title: 'Заметки',
      new: 'Новая заметка',
      add: 'Добавить заметку',
      delete: 'Удалить заметку',
      empty: 'Заметок нет.',
      by: '{{who}}, {{date}}',
      otherDeal: 'из другой сделки',
    },
    history: {
      title: 'История',
      empty: 'Записей нет.',
      by: '{{who}}, {{date}}',
      created: 'Сделка создана',
      stage: '{{from}} → {{to}}',
      assigned: 'Назначен: {{name}}',
      unassigned: 'Ответственный снят',
      details: 'Изменены поездка или оплата',
      lost: 'Проиграна (была стадия «{{from}}»)',
      reopened: 'Возвращена в работу на стадию «{{to}}»',
      comment: 'Комментарий',
      // By the fact behind an automatic move (DEAL_EVENT_FACTS, @amin/contracts).
      facts: {
        customer_message: 'написал клиент',
        ai_or_manager_reply: 'ответ AI или менеджера',
        offers_shown: 'показаны варианты',
        offer_chosen: 'выбран вариант',
        lead_created: 'создана заявка',
        lead_status: 'статус заявки',
        migration: 'перенос данных',
      },
    },
    // By the key of DealErrorCode (@amin/contracts).
    errors: {
      notFound: 'Этой сделки уже нет',
      closed: 'Сделка закрыта: стадию меняет только «Вернуть в работу»',
      notClosed: 'Сделка уже открыта',
      openExists: 'У клиента уже есть открытая сделка',
      customerErased: 'Данные клиента удалены: комментарий и заметку записать нельзя',
      paidConfirmRequired: 'В сделке есть оплата: подтвердите закрытие',
      lostReasonRequired: 'Сделка закроется: нужна причина',
      managerUnknown: 'Этого менеджера нет среди активных',
      datesInverted: 'Дата окончания раньше даты начала',
      noteNotFound: 'Этой заметки уже нет',
      noteForbidden: 'Удалить заметку может её автор или администратор',
    },
  },
  ready: {
    myNew: 'Мои новые',"""),
])

edit('apps/admin/src/realtime/use-realtime.ts', [
    ("import { DEALS_KEY, dealCountsKey, dealListsKey } from '../deals/deals-keys.js';",
     "import {\n  DEALS_KEY,\n  dealCardKey,\n  dealCardsKey,\n  dealCountsKey,\n  dealListsKey,\n} from '../deals/deals-keys.js';"),
    ("      add(leadListsKey());\n      add(leadKey(event.leadId));\n      return;\n",
     "      add(leadListsKey());\n      add(leadKey(event.leadId));\n      // A lead may change without its deal moving; an open card shows it.\n      add(dealCardsKey());\n      return;\n"),
    ("      add(dealCountsKey());\n      return;\n    // The card of a customer reads this (stage 8, part 8); nothing yet.\n    case 'customer.updated':\n      return;\n",
     "      add(dealCountsKey());\n      add(dealCardKey(event.dealId));\n      return;\n    // The notes are the customer's: an open card shows them.\n    case 'customer.updated':\n      add(dealCardsKey());\n      return;\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/pages/deal-drawer.spec.tsx apps/admin/src/realtime apps/admin/src/pages/deals apps/admin/src/pages/conversation`

Expected: PASS. Настоящий вывод: `Test Files  24 passed (24)`, `Tests  118 passed (118)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md
git commit -m "feat(admin): the card of a deal beside the list: the conversation, the leads, the notes, the history

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Стадия, ответственный, поездка и оплата, «Проиграна», «Вернуть в работу»

**Files:**
- Create: `apps/admin/src/deals/deal-card.ts`, `deal-card.spec.ts`, `deal-lost-dialog.tsx`, `deal-details-form.tsx`, `apps/admin/src/pages/deal-drawer-actions.spec.tsx`
- Modify: `apps/admin/src/deals/deal-controls.tsx`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/deals/deal-card.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { dealCard, dealLead, LEAD, LEAD_2 } from '../test/deals.js';
import {
  bookedWithoutBooking,
  detailsChange,
  draftOf,
  hasMoney,
  paidLeadBecomes,
  rebaseDraft,
  reopenStageOf,
  sameDraft,
} from './deal-card.js';

const paidCard = (overrides = {}) =>
  dealCard({ mainLeadId: LEAD, leads: [dealLead({ status: 'paid' })], ...overrides });

describe('what a stage does to a paid main lead (the first table of 5.6)', () => {
  it('takes the payment off on «Заявка» and «Бронь» only', () => {
    expect(paidLeadBecomes(paidCard(), 'lead')).toBe('in_progress');
    expect(paidLeadBecomes(paidCard(), 'booked')).toBe('booked');
    for (const stage of ['new_contact', 'tour_chosen', 'paid', 'in_trip', 'returned'] as const) {
      expect(paidLeadBecomes(paidCard(), stage)).toBeUndefined();
    }
  });

  it('warns about nothing when the main lead is not paid', () => {
    expect(
      paidLeadBecomes(dealCard({ mainLeadId: LEAD, leads: [dealLead()] }), 'lead'),
    ).toBeUndefined();
    expect(paidLeadBecomes(dealCard(), 'booked')).toBeUndefined();
  });

  it('puts the payment on at «Оплата», «В поездке» and «Вернулся»', () => {
    const booked = dealCard({ mainLeadId: LEAD, leads: [dealLead({ status: 'booked' })] });
    for (const stage of ['paid', 'in_trip', 'returned'] as const) {
      expect(paidLeadBecomes(booked, stage)).toBe('paid');
    }
    for (const stage of ['new_contact', 'tour_chosen', 'lead', 'booked'] as const) {
      expect(paidLeadBecomes(booked, stage)).toBeUndefined();
    }
  });

  it('warns about nothing when the deal has no main lead', () => {
    expect(paidLeadBecomes(dealCard(), 'paid')).toBeUndefined();
  });
});

describe('money on a deal, as `confirmPaid` needs it', () => {
  it('is a paid lead, the stage «Оплата» or «В поездке»', () => {
    expect(hasMoney(paidCard({ stage: 'lead' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'paid' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'in_trip' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'booked', leads: [dealLead()] }))).toBe(false);
  });
});

describe('a booking stage with no booking among the leads', () => {
  it('is said only at «Бронь» and only when there are leads', () => {
    const cancelled = [dealLead({ status: 'cancelled' })];
    expect(bookedWithoutBooking(dealCard({ stage: 'booked', leads: cancelled }))).toBe(true);
    expect(bookedWithoutBooking(dealCard({ stage: 'booked', leads: [] }))).toBe(false);
    expect(
      bookedWithoutBooking(
        dealCard({
          stage: 'booked',
          leads: [dealLead({ id: LEAD_2, status: 'booked' }), ...cancelled],
        }),
      ),
    ).toBe(false);
    expect(bookedWithoutBooking(dealCard({ stage: 'lead', leads: cancelled }))).toBe(false);
  });
});

describe('where a closed deal goes back to', () => {
  it('is the stage it was lost from, or the trip for a returned one', () => {
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: 'booked' }))).toBe('booked');
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: 'returned' }))).toBe('lead');
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: null }))).toBe('lead');
    expect(reopenStageOf(dealCard({ stage: 'returned' }))).toBe('in_trip');
  });
});

describe('what the form of a trip sends', () => {
  const base = draftOf(dealCard());

  it('sends only what changed', () => {
    expect(detailsChange(base, { ...base, destination: 'Египет' })).toEqual({
      destination: 'Египет',
    });
    expect(detailsChange(base, base)).toEqual({});
  });

  it('clears with null', () => {
    expect(detailsChange(base, { ...base, destination: ' ' })).toEqual({ destination: null });
    expect(detailsChange(base, { ...base, tripFrom: '' })).toEqual({ tripFrom: null });
  });

  it('sends a sum with its currency, whichever changed', () => {
    expect(detailsChange(base, { ...base, amount: '1 500,5'.replace(' ', '') })).toEqual({
      amount: 1500.5,
      currency: 'USD',
    });
    expect(detailsChange(base, { ...base, currency: 'eur' })).toEqual({
      amount: 1000,
      currency: 'EUR',
    });
    expect(detailsChange(base, { ...base, amount: '', currency: '' })).toEqual({
      amount: null,
      currency: null,
    });
  });

  it('sends not-a-number for a sum that is not one, for the schema to refuse', () => {
    expect(detailsChange(base, { ...base, amount: 'много' })).toEqual({
      amount: Number.NaN,
      currency: 'USD',
    });
  });

  it('compares two drafts', () => {
    expect(sameDraft(base, { ...base })).toBe(true);
    expect(sameDraft(base, { ...base, currency: 'EUR' })).toBe(false);
  });

  it('keeps what was typed and takes the rest from the deal', () => {
    const empty = draftOf(dealCard());
    const typed = { ...empty, destination: 'Анталья' };
    const fresh = { ...empty, amount: '500', currency: 'USD' };
    const next = rebaseDraft(typed, empty, fresh);
    expect(next).toEqual({ ...fresh, destination: 'Анталья' });
    expect(detailsChange(fresh, next)).toEqual({ destination: 'Анталья' });
  });

  it('keeps a sum and its currency together when either was typed', () => {
    const base = draftOf(dealCard());
    const typed = { ...base, amount: '1500' };
    const fresh = { ...base, amount: '900', currency: 'EUR' };
    const next = rebaseDraft(typed, base, fresh);
    expect(next).toEqual({ ...fresh, amount: '1500', currency: 'USD' });
    expect(detailsChange(fresh, next)).toEqual({ amount: 1500, currency: 'USD' });
  });
});
```

Создайте `apps/admin/src/pages/deal-drawer-actions.spec.tsx`:

```tsx
import type { DealCard } from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AT,
  calls,
  conversation,
  customer,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  BAKYT,
  DEAL,
  dealCard,
  dealLead,
  LEAD,
  listCalls,
  renderAt,
  withDrawer,
} from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const PATCH = `PATCH /api/deals/${DEAL}`;
const LOSE = `POST /api/deals/${DEAL}/lose`;
const REOPEN = `POST /api/deals/${DEAL}/reopen`;
const stageOf = (panel: HTMLElement) => within(panel).findByRole('combobox', { name: 'Стадия' });

async function opened(card: DealCard = dealCard(), prepare?: (api: FetchMock) => void) {
  const api = signedIn(STAFF);
  withDrawer(api, card);
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
  api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: card });
  prepare?.(api);
  const view = renderAt(`/deals?deal=${DEAL}`);
  const panel = await screen.findByRole('dialog', { name: 'Сделка' });
  return { api, panel, user: view.user };
}

const paid = () =>
  dealCard({ stage: 'paid', mainLeadId: LEAD, leads: [dealLead({ status: 'paid' })] });

/** The dimmed background of the window on top: a click on it is a click beside the window. */
const clickBeside = () => {
  const overlay = [...document.querySelectorAll('.mantine-Modal-overlay')].at(-1);
  if (overlay === undefined) throw new Error('no window is open');
  fireEvent.click(overlay);
};

/** A WebSocket the test drives, for what a colleague changes meanwhile. */
class FakeSocket {
  static last: FakeSocket | undefined;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

/** What a manager changes in the card of a deal (stage 8, part 6). */
describe('the card of a deal, changing it', () => {
  beforeAll(() => import('./deals-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets a stage at once, and does not read the list again', async () => {
    const { api, panel, user } = await opened();
    const lists = listCalls(api).length;

    await user.selectOptions(await stageOf(panel), 'offers_shown');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'offers_shown' });
    expect(listCalls(api)).toHaveLength(lists);
  });

  it('asks the date payment is due for «Бронь»', async () => {
    const { api, panel, user } = await opened();

    await user.selectOptions(await stageOf(panel), 'booked');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Бронь»' });
    const confirm = within(dialog).getByRole('button', { name: 'Подтвердить' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Срок оплаты/), {
      target: { value: '2026-11-20' },
    });
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'booked', paymentDueOn: '2026-11-20' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Стадия «Бронь»' })).not.toBeInTheDocument(),
    );
  });

  it.each([
    { stage: 'lead', name: 'Заявка', status: 'В работе' },
    { stage: 'booked', name: 'Бронь', status: 'Забронирована' },
  ])('warns what happens to a paid lead on «$name»', async ({ stage, name, status }) => {
    const { api, panel, user } = await opened(paid());

    await user.selectOptions(await stageOf(panel), stage);

    const dialog = await screen.findByRole('dialog', { name: `Стадия «${name}»` });
    expect(within(dialog).getByText(new RegExp(`статус станет «${status}»`))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(calls(api, PATCH)).toHaveLength(0);
  });

  it('sends the stage over a paid lead once it is confirmed', async () => {
    const { api, panel, user } = await opened(paid());

    await user.selectOptions(await stageOf(panel), 'lead');
    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Заявка»' });
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'lead' });
  });

  it('asks nothing for a stage that leaves a paid lead as it is', async () => {
    const { api, panel, user } = await opened(paid());
    await user.selectOptions(await stageOf(panel), 'in_trip');
    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: /^Стадия/ })).not.toBeInTheDocument();
  });

  it('asks before a stage marks a booked lead as paid', async () => {
    const booked = dealCard({
      stage: 'booked',
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'booked' })],
    });
    const { api, panel, user } = await opened(booked);

    await user.selectOptions(await stageOf(panel), 'paid');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Оплата»' });
    expect(within(dialog).getByText(/будет отмечена как оплаченная/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'paid' });
  });

  it('says the deal closes when «Вернулся» marks the lead as paid', async () => {
    const booked = dealCard({
      stage: 'booked',
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'booked' })],
    });
    const { panel, user } = await opened(booked);

    await user.selectOptions(await stageOf(panel), 'returned');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Вернулся»' });
    expect(within(dialog).getByText(/Сделка закроется/)).toBeInTheDocument();
  });

  it('keeps the date being typed after a click beside its window', async () => {
    const { panel, user } = await opened();
    await user.selectOptions(await stageOf(panel), 'booked');
    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Бронь»' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('keeps the reason being typed after a click beside its window', async () => {
    const { panel, user } = await opened();
    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('warns when going back to a stage marks the lead as paid', async () => {
    const back = dealCard({
      stage: 'returned',
      closedAt: AT,
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'in_progress' })],
    });
    const { panel, user } = await opened(back);
    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });

    expect(within(dialog).getByText(/будет отмечена как оплаченная/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'На стадию' }), 'lead');
    expect(within(dialog).queryByText(/будет отмечена как оплаченная/)).not.toBeInTheDocument();
  });

  it('keeps the choice of a stage to return to after a click beside its window', async () => {
    const lost = dealCard({ stage: 'lost', lostReason: 'silent', closedAt: AT });
    const { panel, user } = await opened(lost);
    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('closes a deal only with a reason, and «Другое» only with a comment', async () => {
    const { api, panel, user } = await opened(dealCard(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 200,
        body: dealCard({ stage: 'lost', lostReason: 'other', closedAt: AT }),
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    const submit = within(dialog).getByRole('button', { name: 'Закрыть как проигранную' });
    expect(submit).toBeDisabled();

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'other');
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Комментарий/ }), 'Передумал');
    await user.click(submit);

    await waitFor(() => expect(calls(api, LOSE)).toHaveLength(1));
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'other', comment: 'Передумал' });
  });

  it('needs the tick for a deal with money on it', async () => {
    const { api, panel, user } = await opened(paid(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 200,
        body: dealCard({ stage: 'lost', lostReason: 'silent', closedAt: AT }),
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'silent');
    const submit = within(dialog).getByRole('button', { name: 'Закрыть как проигранную' });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole('checkbox', { name: /В сделке есть оплата/ }));
    await user.click(submit);

    await waitFor(() => expect(calls(api, LOSE)).toHaveLength(1));
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'silent', confirmPaid: true });
  });

  it('asks for the tick when the server finds money the card did not know of', async () => {
    const { api, panel, user } = await opened(dealCard(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_PAID_CONFIRM_REQUIRED', message: 'money' },
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'silent');
    await user.click(within(dialog).getByRole('button', { name: 'Закрыть как проигранную' }));

    expect(
      await within(dialog).findByRole('checkbox', { name: /В сделке есть оплата/ }),
    ).toBeInTheDocument();
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'silent' });
  });

  it('returns a closed deal to work on the stage it left', async () => {
    const lost = dealCard({
      stage: 'lost',
      lostReason: 'silent',
      lostFromStage: 'lead',
      closedAt: AT,
    });
    const { api, panel, user } = await opened(lost, (mock) => {
      mock.on('POST', `/deals/${DEAL}/reopen`, { status: 200, body: dealCard() });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });
    expect(within(dialog).getByRole('combobox', { name: 'На стадию' })).toHaveValue('lead');
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть' }));

    await waitFor(() => expect(calls(api, REOPEN)).toHaveLength(1));
    expect(calls(api, REOPEN)[0]?.body).toEqual({ stage: 'lead' });
  });

  it('says a refusal in words', async () => {
    const { panel, user } = await opened(dealCard(), (mock) => {
      mock.on('PATCH', `/deals/${DEAL}`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_CLOSED', message: 'closed' },
      });
    });

    await user.selectOptions(await stageOf(panel), 'discovery');

    expect(await within(panel).findByText(/стадию меняет только/)).toBeInTheDocument();
  });

  it('gives the deal to a manager of the list', async () => {
    const { api, panel, user } = await opened();
    const assignee = await within(panel).findByRole('combobox', { name: 'Ответственный' });
    await within(assignee).findByRole('option', { name: BAKYT.name });

    await user.selectOptions(assignee, BAKYT.id);

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ assignedManagerId: BAKYT.id });
  });

  it('warns when the conversation holds the manager being taken off', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { api, panel, user } = await opened(held, (mock) => {
      withConversation(
        mock,
        conversation({ assignedManager: { id: BAKYT.id, name: BAKYT.name } }),
        [message()],
      );
    });
    await within(panel).findByText('Здравствуйте');

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');

    const dialog = await screen.findByRole('dialog', { name: 'Снять ответственного?' });
    expect(within(dialog).getByText(/за менеджером Бакыт/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Снять' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ assignedManagerId: null });
  });

  it('says a refusal inside the window of taking a manager off', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { panel, user } = await opened(held, (mock) => {
      withConversation(
        mock,
        conversation({ assignedManager: { id: BAKYT.id, name: BAKYT.name } }),
        [message()],
      );
      mock.on('PATCH', `/deals/${DEAL}`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_CLOSED', message: 'closed' },
      });
    });
    await within(panel).findByText('Здравствуйте');
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');
    const dialog = await screen.findByRole('dialog', { name: 'Снять ответственного?' });

    await user.click(within(dialog).getByRole('button', { name: 'Снять' }));

    expect(await within(dialog).findByText(/стадию меняет только/)).toBeInTheDocument();
    expect(screen.getAllByText(/стадию меняет только/)).toHaveLength(1);
  });

  it('takes a manager off at once when the conversation does not hold them', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { api, panel, user } = await opened(held);
    await within(panel).findByText('Здравствуйте');

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: 'Снять ответственного?' })).not.toBeInTheDocument();
  });

  it('saves only the trip fields that changed', async () => {
    const { api, panel, user } = await opened();
    const field = await within(panel).findByRole('textbox', { name: 'Куда' });
    await user.clear(field);
    await user.type(field, 'Египет');

    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ destination: 'Египет' });
  });

  it('saves what was typed and leaves alone what a colleague changed meanwhile', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { api, panel, user } = await opened();
    await user.type(await within(panel).findByRole('textbox', { name: 'Куда' }), 'Анталья');
    await waitFor(() => expect(FakeSocket.last).toBeDefined());
    FakeSocket.last?.open();
    api.on('GET', `/deals/${DEAL}`, {
      status: 200,
      body: dealCard({ stage: 'discovery', amount: 500 }),
    });

    FakeSocket.last?.deliver({ type: 'deal.updated', dealId: DEAL, customerId: customer().id });
    await waitFor(() =>
      expect(within(panel).getByRole('combobox', { name: 'Стадия' })).toHaveValue('discovery'),
    );
    expect(within(panel).getByRole('textbox', { name: 'Сумма' })).toHaveValue('500');
    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    const body = calls(api, PATCH)[0]?.body;
    expect(body).toHaveProperty('destination', expect.stringContaining('Анталья'));
    expect(body).not.toHaveProperty('amount');
    expect(body).not.toHaveProperty('currency');
  });

  it('refuses a sum without its currency before asking the server', async () => {
    const { api, panel, user } = await opened();
    await user.clear(await within(panel).findByRole('textbox', { name: 'Валюта' }));

    await user.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await within(panel).findByText(/заполняются вместе/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
  });

  it('says that a booking stage has no booking left', async () => {
    const { panel } = await opened(
      dealCard({ stage: 'booked', leads: [dealLead({ status: 'cancelled' })] }),
    );
    expect(await within(panel).findByText(/брони среди заявок нет/)).toBeInTheDocument();
  });

  it('leaves an erased customer’s deal to close without a comment, and nothing else', async () => {
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    const { panel, user } = await opened(dealCard({ customer: erased }));

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });

    expect(
      within(within(dialog).getByRole('combobox', { name: 'Причина' })).queryByRole('option', {
        name: 'Другое',
      }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: /Комментарий/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Куда' })).toBeDisabled();
  });

  it('offers no way back for an erased customer', async () => {
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    const { panel } = await opened(
      dealCard({ customer: erased, stage: 'lost', lostReason: 'customer_erased', closedAt: AT }),
    );
    await within(panel).findByRole('heading', { name: 'Удалённый клиент' });
    expect(
      within(panel).queryByRole('button', { name: 'Вернуть в работу' }),
    ).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Проиграна' })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/deals/deal-card.spec.ts apps/admin/src/pages/deal-drawer-actions.spec.tsx`

Expected: FAIL. Настоящий вывод: `Failed Tests 18` в `deal-drawer-actions.spec.tsx`, файл `deal-card.spec.ts` не загрузился (нет модуля `deal-card.js`)`.

- [ ] **Step 3: Написать правила и управление**

Создайте `apps/admin/src/deals/deal-card.ts`:

```ts
import {
  DEAL_OPEN_STAGES,
  type DealCard,
  type DealLeadView,
  type DealReopen,
  type DealStage,
  type LeadStatus,
} from '@amin/contracts';
import { parseDecimal } from '../format.js';

/** A stage a manager sets; `lost` goes through closing with a reason. */
export type SettableStage = Exclude<DealStage, 'lost'>;

const mainLeadOf = (card: DealCard): DealLeadView | undefined =>
  card.leads.find((lead) => lead.id === card.mainLeadId);

/**
 * The status the main lead gets if a manager sets this stage, when that puts the payment on or
 * takes it off (the first table of 5.6, the same as `mainLeadStatusFor` in the API); undefined when
 * the stage leaves the payment as it is.
 */
export function paidLeadBecomes(card: DealCard, stage: SettableStage): LeadStatus | undefined {
  const main = mainLeadOf(card);
  if (main === undefined) return undefined;
  if (main.status === 'paid') {
    if (stage === 'lead') return 'in_progress';
    if (stage === 'booked') return 'booked';
    return undefined;
  }
  return stage === 'paid' || stage === 'in_trip' || stage === 'returned' ? 'paid' : undefined;
}

/** Closing this deal as lost needs `confirmPaid` (section 5.7). */
export const hasMoney = (card: DealCard): boolean =>
  card.stage === 'paid' ||
  card.stage === 'in_trip' ||
  card.leads.some((lead) => lead.status === 'paid');

/**
 * The deal stays at «Бронь» with no lead in it booked: the second of two bookings went while it was
 * not the main one, and the rule does not take the stage off by itself (the carry-over of part 4).
 */
export const bookedWithoutBooking = (card: DealCard): boolean =>
  card.stage === 'booked' &&
  card.leads.length > 0 &&
  !card.leads.some((lead) => lead.status === 'booked' || lead.status === 'paid');

/** Where a closed deal goes back to by default: the stage it was lost from, or the trip. */
export function reopenStageOf(card: DealCard): DealReopen['stage'] {
  const left = DEAL_OPEN_STAGES.find((stage) => stage === card.lostFromStage);
  if (left !== undefined) return left;
  return card.stage === 'returned' ? 'in_trip' : 'lead';
}

/** The fields of the form of a trip, as typed. */
export interface DealDetailsDraft {
  destination: string;
  tripFrom: string;
  tripTo: string;
  amount: string;
  currency: string;
  paymentDueOn: string;
}

export const draftOf = (card: DealCard): DealDetailsDraft => ({
  destination: card.destination ?? '',
  tripFrom: card.tripFrom ?? '',
  tripTo: card.tripTo ?? '',
  amount: card.amount === null ? '' : String(card.amount).replace('.', ','),
  currency: card.currency ?? '',
  paymentDueOn: card.paymentDueOn ?? '',
});

export const sameDraft = (a: DealDetailsDraft, b: DealDetailsDraft): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The form after the deal changed under it: what the manager typed stays, every field they did not
 * touch takes the new value; otherwise a save would send the old values back.
 */
export function rebaseDraft(
  draft: DealDetailsDraft,
  base: DealDetailsDraft,
  fresh: DealDetailsDraft,
): DealDetailsDraft {
  const next = { ...fresh };
  for (const field of Object.keys(fresh) as (keyof DealDetailsDraft)[]) {
    if (draft[field] !== base[field]) next[field] = draft[field];
  }
  // A sum is one value with its currency: touching either keeps both as the manager has them.
  if (draft.amount !== base.amount || draft.currency !== base.currency) {
    next.amount = draft.amount;
    next.currency = draft.currency;
  }
  return next;
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/**
 * What the form changes, for `DealUpdateSchema` to check: only what differs from `base`, a sum
 * always with its currency. A sum that is no number stays NaN, so the schema refuses it.
 */
export function detailsChange(
  base: DealDetailsDraft,
  draft: DealDetailsDraft,
): Record<string, unknown> {
  const change: Record<string, unknown> = {};
  for (const field of ['destination', 'tripFrom', 'tripTo', 'paymentDueOn'] as const) {
    if (orNull(draft[field]) !== orNull(base[field])) change[field] = orNull(draft[field]);
  }
  if (
    orNull(draft.amount) !== orNull(base.amount) ||
    orNull(draft.currency) !== orNull(base.currency)
  ) {
    change.amount = parseDecimal(draft.amount) ?? null;
    change.currency = orNull(draft.currency)?.toUpperCase() ?? null;
  }
  return change;
}
```

Создайте `apps/admin/src/deals/deal-lost-dialog.tsx`:

```tsx
import { DEAL_COMMENT_MAX, DEAL_LOST_REASONS, type DealLose } from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useState } from 'react';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';

/** What the dialog gives back: the reason, and a comment when one is typed. */
export interface LostChoice {
  reason: DealLose['reason'];
  comment?: string | undefined;
}

const NO_REASON = '';

/**
 * Why a deal is lost (the card of a deal; the card of a lead when its last lead is cancelled,
 * section 8.5). The reason is required, «Другое» also needs a comment. `noComment` — the customer's
 * data were erased, so no comment and no «Другое»; `confirmPaid` — the deal has money on it, and
 * the tick says the manager knows.
 */
export function DealLostDialog({
  title,
  hint,
  submit,
  noComment = false,
  confirmPaid = false,
  pending,
  error,
  onClose,
  onSubmit,
}: {
  title: string;
  hint?: string | undefined;
  submit: string;
  noComment?: boolean | undefined;
  confirmPaid?: boolean | undefined;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (choice: LostChoice) => void;
}) {
  const { t, common } = useDealsTranslation();
  const [reason, setReason] = useState<DealLose['reason'] | typeof NO_REASON>(NO_REASON);
  const [comment, setComment] = useState('');
  const [ticked, setTicked] = useState(false);
  const reasons = DEAL_LOST_REASONS.filter((value) => !noComment || value !== 'other');
  const text = comment.trim();
  const ready =
    reason !== NO_REASON && (reason !== 'other' || text !== '') && (!confirmPaid || ticked);

  return (
    <Modal opened onClose={onClose} title={title} closeOnClickOutside={false}>
      <Stack
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          // A dialog is a portal, but the events of React still bubble to a form around it: the
          // card of a lead sends its own form otherwise.
          event.stopPropagation();
          if (reason === NO_REASON || !ready) return;
          onSubmit({ reason, ...(noComment || text === '' ? {} : { comment: text }) });
        }}
      >
        {hint !== undefined && <Text size="sm">{hint}</Text>}
        <NativeSelect
          label={t('drawer.lost.reason')}
          required
          data={[
            { value: NO_REASON, label: t('drawer.lost.choose') },
            ...reasons.map((value) => ({ value, label: t(`lostReasons.${value}`) })),
          ]}
          value={reason}
          onChange={(event) =>
            setReason(
              DEAL_LOST_REASONS.find((value) => value === event.currentTarget.value) ?? NO_REASON,
            )
          }
        />
        {!noComment && (
          <Textarea
            label={t('drawer.lost.comment')}
            description={reason === 'other' ? t('drawer.lost.commentRequired') : undefined}
            rows={2}
            maxLength={DEAL_COMMENT_MAX}
            value={comment}
            onChange={(event) => setComment(event.currentTarget.value)}
          />
        )}
        {confirmPaid && (
          <Checkbox
            label={t('drawer.lost.paid')}
            checked={ticked}
            onChange={(event) => setTicked(event.currentTarget.checked)}
          />
        )}
        {error !== null && error !== undefined && (
          <Alert color="red" role="alert">
            {dealErrorMessage(error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.lost.cancel')}
          </Button>
          <Button type="submit" disabled={!ready} loading={pending}>
            {submit}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
```

Создайте `apps/admin/src/deals/deal-details-form.tsx`:

```tsx
import { type DealCard, DEAL_DESTINATION_MAX, DealUpdateSchema } from '@amin/contracts';
import { Alert, Button, Group, SimpleGrid, Stack, TextInput, Title } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import {
  type DealDetailsDraft,
  detailsChange,
  draftOf,
  rebaseDraft,
  sameDraft,
} from './deal-card.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useUpdateDeal } from './use-deal.js';

type Field = keyof DealDetailsDraft;

/**
 * The place, the dates, the sum and the date payment is due: one form, one request, only what
 * changed. What the deal says changes under the form when a colleague or the job writes it; the
 * form takes it over field by field: what the manager typed stays. An erased customer: read only.
 */
export function DealDetailsForm({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const [base, setBase] = useState(() => draftOf(card));
  const [draft, setDraft] = useState(base);
  const [invalid, setInvalid] = useState<readonly string[]>([]);
  const fresh = draftOf(card);
  if (!sameDraft(fresh, base)) {
    setBase(fresh);
    setDraft(rebaseDraft(draft, base, fresh));
  }
  const readOnly = card.customer.erasedAt !== null;
  const empty = Object.keys(detailsChange(base, draft)).length === 0;

  const set = (field: Field, value: string) => {
    setDraft({ ...draft, [field]: value });
    setInvalid([]);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    const parsed = DealUpdateSchema.safeParse(detailsChange(base, draft));
    if (!parsed.success) {
      setInvalid(parsed.error.issues.map((issue) => String(issue.path[0])));
      return;
    }
    update.mutate(parsed.data, {
      onSuccess: (saved) => {
        const now = draftOf(saved);
        setBase(now);
        setDraft(now);
      },
    });
  };

  const input = (field: Field) => ({
    label: t(`drawer.details.${field}`),
    value: draft[field],
    disabled: readOnly,
    error: invalid.includes(field) ? t(`drawer.details.invalid.${field}`) : undefined,
    onChange: (event: { currentTarget: { value: string } }) =>
      set(field, event.currentTarget.value),
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={4}>{t('drawer.details.title')}</Title>
        <TextInput {...input('destination')} maxLength={DEAL_DESTINATION_MAX} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="xs">
          <TextInput type="date" {...input('tripFrom')} />
          <TextInput type="date" {...input('tripTo')} />
          <TextInput inputMode="decimal" {...input('amount')} />
          <TextInput maxLength={3} {...input('currency')} />
          <TextInput type="date" {...input('paymentDueOn')} />
        </SimpleGrid>
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        {!readOnly && (
          <Group>
            <Button type="submit" size="compact-sm" disabled={empty} loading={update.isPending}>
              {t('drawer.details.save')}
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
}
```

Замените содержимое `apps/admin/src/deals/deal-controls.tsx`:

```tsx
import {
  DEAL_OPEN_STAGES,
  DEAL_STAGES,
  type DealCard,
  DealErrorCode,
  type DealReopen,
  type DealUpdate,
  DealUpdateSchema,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { useConversation } from '../conversations/use-conversations.js';
import {
  bookedWithoutBooking,
  hasMoney,
  paidLeadBecomes,
  reopenStageOf,
  type SettableStage,
} from './deal-card.js';
import { DealDetailsForm } from './deal-details-form.js';
import { DealLostDialog } from './deal-lost-dialog.js';
import { STAGE_COLOR } from './deal-text.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useLoseDeal, useReopenDeal, useUpdateDeal } from './use-deal.js';
import { useAssignees } from './use-deals.js';

const isDate = (value: string): boolean =>
  DealUpdateSchema.safeParse({ paymentDueOn: value }).success;

/** The date payment is due: required at «Бронь» in the panel (section 8.4). */
function DueDateInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useDealsTranslation();
  return (
    <TextInput
      type="date"
      required
      label={t('drawer.stageDialog.dueDate')}
      value={value}
      error={value === '' || isDate(value) ? undefined : t('drawer.details.invalid.paymentDueOn')}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

/**
 * Asked before a stage is set when it needs more: the date payment is due at «Бронь», and what
 * happens to the payment of the main lead (the first table of 5.6 puts it on or takes it off
 * without asking). A click beside it closes it unless a date is being typed.
 */
function StageDialog({
  card,
  stage,
  onClose,
}: {
  card: DealCard;
  stage: SettableStage;
  onClose: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const [due, setDue] = useState(card.paymentDueOn ?? '');
  const needsDue = stage === 'booked';
  const becomes = paidLeadBecomes(card, stage);
  const body: DealUpdate = { stage, ...(needsDue ? { paymentDueOn: due } : {}) };
  return (
    <Modal
      opened
      onClose={onClose}
      title={t('drawer.stageDialog.title', { stage: t(`stages.${stage}`) })}
      closeOnClickOutside={!needsDue}
    >
      <Stack>
        {becomes !== undefined && (
          <Alert color="orange">
            {becomes === 'paid'
              ? t(
                  stage === 'returned'
                    ? 'drawer.stageDialog.paidOnClosingWarning'
                    : 'drawer.stageDialog.paidOnWarning',
                )
              : t('drawer.stageDialog.paidWarning', {
                  status: common(`leads.statuses.${becomes}`),
                })}
          </Alert>
        )}
        {needsDue && <DueDateInput value={due} onChange={setDue} />}
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.stageDialog.cancel')}
          </Button>
          <Button
            disabled={!DealUpdateSchema.safeParse(body).success}
            loading={update.isPending}
            onClick={() => update.mutate(body, { onSuccess: onClose })}
          >
            {t('drawer.stageDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** «Вернуть в работу»: an open stage; at «Бронь» the date payment is due too. */
function ReopenDialog({ card, onClose }: { card: DealCard; onClose: () => void }) {
  const { t, common } = useDealsTranslation();
  const reopen = useReopenDeal(card.id);
  const [stage, setStage] = useState<DealReopen['stage']>(reopenStageOf(card));
  const [due, setDue] = useState(card.paymentDueOn ?? '');
  const needsDue = stage === 'booked';
  const marksPaid = paidLeadBecomes(card, stage) === 'paid';
  return (
    <Modal opened onClose={onClose} title={t('drawer.reopen.title')} closeOnClickOutside={false}>
      <Stack>
        <NativeSelect
          label={t('drawer.reopen.stage')}
          data={DEAL_OPEN_STAGES.map((value) => ({ value, label: t(`stages.${value}`) }))}
          value={stage}
          onChange={(event) =>
            setStage(DEAL_OPEN_STAGES.find((value) => value === event.currentTarget.value) ?? stage)
          }
        />
        {marksPaid && <Alert color="orange">{t('drawer.stageDialog.paidOnWarning')}</Alert>}
        {needsDue && <DueDateInput value={due} onChange={setDue} />}
        {reopen.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(reopen.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('drawer.reopen.cancel')}
          </Button>
          <Button
            disabled={needsDue && !isDate(due)}
            loading={reopen.isPending}
            onClick={() =>
              reopen.mutate(
                { stage, ...(needsDue ? { paymentDueOn: due } : {}) },
                { onSuccess: onClose },
              )
            }
          >
            {t('drawer.reopen.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The stage of an open deal, «Проиграна»; of a closed one, «Вернуть в работу». */
function StageControl({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const lose = useLoseDeal(card.id);
  const [asked, setAsked] = useState<SettableStage>();
  const [losing, setLosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const erased = card.customer.erasedAt !== null;
  // The server may know of money the card was read without: it then asks the same tick.
  const needsTick =
    hasMoney(card) || isApiRequestError(lose.error, DealErrorCode.paidConfirmRequired);

  const choose = (stage: SettableStage) => {
    if (stage === 'booked' || paidLeadBecomes(card, stage) !== undefined) setAsked(stage);
    else update.mutate({ stage });
  };

  if (card.stage === 'returned' || card.stage === 'lost') {
    return (
      <Stack gap="xs">
        <Group gap="xs">
          <Badge variant="light" color={STAGE_COLOR[card.stage]}>
            {t(`stages.${card.stage}`)}
          </Badge>
          {card.lostReason !== null && <Text size="sm">{t(`lostReasons.${card.lostReason}`)}</Text>}
          {!erased && (
            <Button size="compact-sm" variant="default" onClick={() => setReopening(true)}>
              {t('drawer.reopen.button')}
            </Button>
          )}
        </Group>
        {card.lostComment !== null && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {card.lostComment}
          </Text>
        )}
        {reopening && <ReopenDialog card={card} onClose={() => setReopening(false)} />}
      </Stack>
    );
  }

  return (
    <Stack gap="xs">
      {bookedWithoutBooking(card) && (
        <Alert color="orange">{t('drawer.bookedWithoutBooking')}</Alert>
      )}
      <Group align="flex-end" wrap="nowrap">
        <NativeSelect
          style={{ flexGrow: 1 }}
          label={t('drawer.stage')}
          data={DEAL_STAGES.map((value) => ({ value, label: t(`stages.${value}`) }))}
          value={card.stage}
          disabled={update.isPending}
          onChange={(event) => {
            const stage = DEAL_STAGES.find((value) => value === event.currentTarget.value);
            if (stage !== undefined) choose(stage);
          }}
        />
        <Button variant="default" color="red" onClick={() => setLosing(true)}>
          {t('drawer.lost.button')}
        </Button>
      </Group>
      {update.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
      {asked !== undefined && (
        <StageDialog card={card} stage={asked} onClose={() => setAsked(undefined)} />
      )}
      {losing && (
        <DealLostDialog
          title={t('drawer.lost.title')}
          submit={t('drawer.lost.submit')}
          noComment={erased}
          confirmPaid={needsTick}
          pending={lose.isPending}
          error={lose.error}
          onClose={() => {
            lose.reset();
            setLosing(false);
          }}
          onSubmit={(choice) =>
            lose.mutate(
              { ...choice, ...(needsTick ? { confirmPaid: true } : {}) },
              { onSuccess: () => setLosing(false) },
            )
          }
        />
      )}
    </Stack>
  );
}

/**
 * Who holds the deal. Taking a manager off warns when the conversation of the deal is theirs: the
 * job would give the deal back to whoever holds the conversation (section 5.5).
 */
function AssigneeControl({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const assignees = useAssignees();
  const conversation = useConversation(card.conversationId);
  const [warning, setWarning] = useState(false);
  const holder = conversation.data?.assignedManager ?? null;
  const people = assignees.data?.managers ?? [];
  const current = card.assignedManager;
  const options = [
    { value: '', label: t('drawer.assignee.nobody') },
    ...people.map((person) => ({ value: person.id, label: person.name })),
    // The holder may have been switched off since: still named here.
    ...(current !== null && !people.some((person) => person.id === current.id)
      ? [{ value: current.id, label: current.name }]
      : []),
  ];

  return (
    <Stack gap="xs">
      <NativeSelect
        label={t('drawer.assignee.label')}
        data={options}
        value={current?.id ?? ''}
        disabled={update.isPending}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === '' && holder !== null) setWarning(true);
          else update.mutate({ assignedManagerId: value === '' ? null : value });
        }}
      />
      {update.error && !warning && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
      {warning && holder !== null && (
        <Modal opened onClose={() => setWarning(false)} title={t('drawer.assignee.offTitle')}>
          <Stack>
            <Text size="sm">{t('drawer.assignee.offWarning', { name: holder.name })}</Text>
            {update.error && (
              <Alert color="red" role="alert">
                {dealErrorMessage(update.error, t, common)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setWarning(false)}>
                {t('drawer.assignee.cancel')}
              </Button>
              <Button
                loading={update.isPending}
                onClick={() =>
                  update.mutate({ assignedManagerId: null }, { onSuccess: () => setWarning(false) })
                }
              >
                {t('drawer.assignee.off')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}

/** What a manager changes in a deal: the stage, who holds it, the trip and the payment. */
export function DealControls({ card }: { card: DealCard }) {
  return (
    <Stack>
      <StageControl card={card} />
      <AssigneeControl card={card} />
      <DealDetailsForm card={card} />
    </Stack>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/deals apps/admin/src/pages/deal-drawer`

Expected: PASS. Настоящий вывод: `Test Files  5 passed (5)`, `Tests  61 passed (61)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/admin/src docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md
git commit -m "feat(admin): the stage, the holder, the trip and the closing of a deal in its card

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Причина при отмене заявки, документы, итоговая сверка

**Files:**
- Create: `apps/admin/src/pages/lead-lost-reason.spec.tsx`
- Modify: `apps/admin/src/pages/lead-page.tsx`, `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/lead-lost-reason.spec.tsx`:

```tsx
import type { LeadDetails } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AT, ID, signedIn, STAFF } from '../test/conversations.js';
import { LEAD } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { renderApp } from '../test/render-app.js';

const ROUTE = `PATCH /api/leads/${LEAD}`;

const lead: LeadDetails = {
  id: LEAD,
  conversationId: ID,
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  source: 'ai',
  status: 'in_progress',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Downtown',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  priceAtSearch: 1_000,
  priceAtRecheck: null,
  recheckStatus: 'same',
  currency: 'USD',
  assignedManager: null,
  createdAt: AT,
  updatedAt: AT,
  offer: {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
    supplier: 'kompas',
    hotel: 'Rixos Downtown',
    resort: 'Анталья',
    stars: 5,
    category: '5*',
    room: 'Standard',
    meal: 'AI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1_000,
    currency: 'USD',
    priceKgs: 87_000,
    kgsRate: 87,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    hotelLink: null,
    tourLink: null,
  },
  supplierBookingRef: null,
  commissionAmount: null,
  note: null,
  events: [],
};

const patches = (api: FetchMock) => api.calls().filter((call) => call.route === ROUTE);

function opened() {
  const api = signedIn(STAFF);
  api.on('GET', `/leads/${LEAD}`, { status: 200, body: lead });
  api.on('PATCH', `/leads/${LEAD}`, (init) => {
    const body = JSON.parse(init.body as string) as { lostReason?: string; status: string };
    return body.lostReason === undefined
      ? {
          status: 409,
          body: { statusCode: 409, code: 'DEAL_LOST_REASON_REQUIRED', message: 'reason' },
        }
      : { status: 200, body: { ...lead, status: body.status } };
  });
  return { api, user: renderApp(`/leads/${LEAD}`).user };
}

async function cancel(user: ReturnType<typeof opened>['user']) {
  await screen.findByRole('heading', { name: /Айгуль/ });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'cancelled');
  await user.click(screen.getByRole('button', { name: 'Сохранить статус' }));
  return screen.findByRole('dialog', { name: 'Заявка была последней в сделке' });
}

/** The last lead of a deal cancelled in its own card: the reason (section 8.5). */
describe('the card of a lead when its deal would close', () => {
  it('asks the reason, and sends it with the same change', async () => {
    const { api, user } = opened();

    const dialog = await cancel(user);

    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Причина' }),
      'competitor',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Отменить заявку и закрыть сделку' }),
    );

    await waitFor(() => expect(patches(api)).toHaveLength(2));
    expect(patches(api)[0]?.body).toEqual({ status: 'cancelled' });
    expect(patches(api)[1]?.body).toEqual({ status: 'cancelled', lostReason: 'competitor' });
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Заявка была последней в сделке' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('shows no raw refusal behind the question, and «Другое» needs a comment', async () => {
    const { user } = opened();

    const dialog = await cancel(user);

    expect(screen.queryByText('Сделка закроется: нужна причина')).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'other');
    expect(
      within(dialog).getByRole('button', { name: 'Отменить заявку и закрыть сделку' }),
    ).toBeDisabled();
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/pages/lead-lost-reason.spec.tsx`

Expected: FAIL: диалога нет. Настоящий вывод: `Failed Tests 2`, `Unable to find role="dialog" and name "Заявка была последней в сделке"`.

- [ ] **Step 3: Спросить причину в карточке заявки, поправить документы**

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/pages/lead-page.tsx', [
    ("import {\n  formatPhoneNumber,\n", "import {\n  DealErrorCode,\n  formatPhoneNumber,\n"),
    ("import { errorMessage } from '../api/error-message.js';\nimport { formatDateTime",
     "import { errorMessage } from '../api/error-message.js';\nimport { DealLostDialog, type LostChoice } from '../deals/deal-lost-dialog.js';\nimport { dealErrorMessage } from '../deals/deals-error.js';\nimport { useDealsTranslation } from '../deals/deals-i18n.js';\nimport { formatDateTime"),
    ("""/** A new status, with a comment for the history; or a comment alone. */
function StatusForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const update = useUpdateLead(lead.id);
""", """/**
 * A new status, with a comment for the history; or a comment alone. Cancelling the last lead of a
 * deal closes the deal: the server says so, and the form asks the reason (section 8.5).
 */
function StatusForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const { t: deals } = useDealsTranslation();
  const update = useUpdateLead(lead.id);
  const [asking, setAsking] = useState(false);
"""),
    ("""  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    update.mutate(change, {
      onSuccess: (saved) => {
        setBase(saved.status);
        setStatus(saved.status);
        setComment('');
      },
    });
  };
""", """  const needsReason = isApiRequestError(update.error, DealErrorCode.lostReasonRequired);

  const send = (body: LeadUpdate) =>
    update.mutate(body, {
      onSuccess: (saved) => {
        setBase(saved.status);
        setStatus(saved.status);
        setComment('');
        setAsking(false);
      },
      onError: (error) => {
        if (isApiRequestError(error, DealErrorCode.lostReasonRequired)) setAsking(true);
      },
    });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    send(change);
  };

  const withReason = ({ reason, comment: lostComment }: LostChoice) =>
    send({
      ...change,
      lostReason: reason,
      ...(lostComment === undefined ? {} : { lostComment }),
    });
"""),
    ("""        {update.error && (
          <Alert color="red" role="alert">
            {changeError(update.error, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveStatus')}
          </Button>
        </Group>
      </Stack>
    </form>
""", """        {update.error && !needsReason && (
          <Alert color="red" role="alert">
            {isApiRequestError(update.error, 'NOT_FOUND')
              ? changeError(update.error, t)
              : dealErrorMessage(update.error, deals, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveStatus')}
          </Button>
        </Group>
      </Stack>
      {asking && (
        <DealLostDialog
          title={deals('drawer.leadCancel.title')}
          hint={deals('drawer.leadCancel.hint')}
          submit={deals('drawer.leadCancel.submit')}
          pending={update.isPending}
          error={needsReason ? null : update.error}
          onClose={() => {
            update.reset();
            setAsking(false);
          }}
          onSubmit={withReason}
        />
      )}
    </form>
"""),
])

CRM = 'docs/superpowers/specs/2026-11-09-crm-funnel-design.md'
edit(CRM, [
    ("| `GET /deals/:id` | Карточка: сделка, клиент,", "| `GET /deals/assignees` | Кому можно передать сделку: активные менеджеры, только `id` и `name`, для обеих ролей. `GET /managers` остаётся у `admin` **[решение автора]** |\n| `GET /deals/:id` | Карточка: сделка, клиент,"),
    ("«Проиграна» — диалог с обязательной причиной. На `booked` форма просит срок оплаты: в интерфейсе обязательно, в API необязательно, потому что статус можно поставить и из карточки заявки.\n",
     """«Проиграна» — диалог с обязательной причиной. На `booked` форма просит срок оплаты: в интерфейсе обязательно, в API необязательно, потому что статус можно поставить и из карточки заявки.

Уточнения части 6 **[решение автора]**:

- Ручная смена стадии на «Заявка» или «Бронь», когда основная заявка оплачена: диалог называет новый статус заявки, кнопки «Отмена» и «Подтвердить». Таблица 5.6 снимает оплату без вопроса или ставит оплату: основная заявка становится «Оплачена» при стадиях «Оплата», «В поездке», «Вернулся»; тогда диалог просит подтвердить, что оплата получена; то же при «Вернуть в работу» на «Оплата» и «В поездке», если основная заявка не оплачена.
- Сделка с оплатой (заявка `paid`, стадия `paid` или `in_trip`) закрывается как проигранная только с галочкой, она шлёт `confirmPaid`. Ответ `DEAL_PAID_CONFIRM_REQUIRED` показывает ту же галочку.
- «Вернуть в работу» на «Бронь» спрашивает срок оплаты; он записывается вторым запросом.
- Снятие ответственного предупреждает, только если у диалога сделки есть ответственный.
- На «Бронь» при заявках, среди которых нет `booked` и `paid`, панель подсказывает поставить стадию вручную.
- Стёртый клиент: нет переписки и заметок, запросов сообщений нет, детали только для чтения; стадию и закрытие можно, причины «другое» нет, «Вернуть в работу» нет.
- Пока нет страницы клиента (часть 8), в шапке карточки только «Открыть диалог».
- Панель закрывается только крестиком: Esc закрыл бы и вложенное окно, клик мимо стёр бы черновик ответа и поля. Закрытие — новая запись истории.
- История — новые записи сверху.
- Детали — одна форма с кнопкой «Сохранить», шлёт только изменённое; чужая правка подставляется в нетронутые поля формы; сумма и валюта считаются одним полем.
- Старые строки таблицы видны, пока грузится новый список; «Показать ещё» на это время скрыта.
- Карточка перечитывается при `deal.*`, `lead.*` и `customer.updated`.
- Смена фильтра строится от адреса на момент применения, а не на момент отрисовки.
- В карточке заявки при отмене последней заявки сделки — диалог причины; ссылка на сделку из карточки заявки в часть 6 не вошла: для неё нужно поле `dealId` в ответе `GET /leads/:id`.
"""),
])

path = Path(CRM)
text = path.read_text()
marker = '\n\nРешения координатора (пробелы'
if text.count(marker) != 1:
    raise SystemExit('no single place for the decisions of part 6')
head, tail = text.split(marker)
last = int(re.findall(r'^\| (\d+) \|', head, re.M)[-1])
rows = [
    ('Справочник `GET /deals/assignees`: активные менеджеры, только `id` и `name`, для обеих ролей', '7'),
    ('Ручная смена стадии на «Заявка» или «Бронь» при оплаченной основной заявке — подтверждение с новым статусом заявки; то же, когда стадия ставит оплату: основная заявка становится «Оплачена» при стадиях «Оплата», «В поездке», «Вернулся»; то же при «Вернуть в работу» на «Оплата» и «В поездке», если основная заявка не оплачена', '8.4'),
    ('Закрытие сделки с оплатой — галочка `confirmPaid`; ответ сервера показывает её же', '8.4'),
    ('«Вернуть в работу» на «Бронь» спрашивает срок оплаты, вторым запросом', '8.4'),
    ('Предупреждение о снятии ответственного — только при ответственном у диалога; подсказка о «живой брони»', '8.4'),
    ('Стёртый клиент: без переписки и заметок, детали только для чтения, закрыть можно без комментария', '8.4, 11.1'),
    ('Панель закрывается только крестиком, не по Esc и не кликом мимо; закрытие — новая запись истории; история новыми сверху', '8.4'),
    ('Детали — одна форма с кнопкой; чужая правка подставляется в нетронутые поля формы; сумма и валюта считаются одним полем; старые строки таблицы видны при загрузке нового списка', '8.3, 8.4'),
    ('Карточка перечитывается при `deal.*`, `lead.*` и `customer.updated`', '9'),
]
added = ''.join(f'\n| {last + i + 1} | {row} | {section} |' for i, (row, section) in enumerate(rows))
path.write_text(head + added + marker + tail)

MAIN = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
edit(MAIN, [
    ("| `POST /deals`, `PATCH /deals/:id`, `POST /deals/:id/lose`, `POST /deals/:id/reopen` |",
     "| `GET /deals/assignees` | Кому можно передать сделку (этап 8): активные менеджеры, только `id` и `name`, для обеих ролей |\n| `POST /deals`, `PATCH /deals/:id`, `POST /deals/:id/lose`, `POST /deals/:id/reopen` |"),
    ("| Сделки | Таблица сделок всех написавших клиентов (этап 8): счётчики по стадиям, фильтры в адресе, сохранённые и готовые фильтры, поиск, сортировка, «Показать ещё»; обновляется сама |",
     "| Сделки | Таблица сделок всех написавших клиентов (этап 8): счётчики по стадиям, фильтры в адресе, сохранённые и готовые фильтры, поиск, сортировка, «Показать ещё»; обновляется сама. Карточка сделки сбоку, `?deal=<id>`: стадия, ответственный, поездка и оплата, переписка, заявки, заметки, история |"),
])

MAP = 'docs/superpowers/plans/2026-11-09-stage-8/README.md'
path = Path(MAP)
text = path.read_text()
marker = '\n\n## 6. Учесть из этапов 1–7'
if text.count(marker) != 1:
    raise SystemExit('no single place for the carry-overs of part 6')
head, tail = text.split(marker)
added = '''
| Часть 6 | В шапке карточки сделки только «Открыть диалог»: ссылку на клиента добавить вместе со страницей `/customers/:id` | Часть 8 |
| Часть 6 | Ссылка на сделку из карточки заявки (раздел 8.5) требует поля `dealId` в `GET /leads/:id`: в часть 6 не вошла | Отдельная мелкая правка |
| Часть 6 | Панель открывается только со страницы «Сделки»: «Сегодня» (часть 7) подключает `DealDrawer` со своим адресом | Часть 7 |
| Часть 6 | Черновик ответа теряется при смене вкладки канала и появлении второго диалога (`keepMounted={false}`, другая ветка дерева): ключить черновик по диалогу | Часть 9 |
| Часть 6 | Заявка стала `paid` за миллисекунды до выбора стадии «Заявка» или «Бронь»: сервер снимет оплату молча, у `PATCH /deals` нет `confirmPaid` | Отдельная мелкая правка |
| Часть 6 | Заметка удаляется одним нажатием без подтверждения (`deal-notes.tsx`) | Отдельная мелкая правка |
| Часть 6 | После закрытия вложенного окна фокус уходит на `body`: условный `<Modal opened>` без возврата фокуса; тот же приём в `erase-customer.tsx` | Отдельная мелкая правка |
| Часть 6 | Карточка заявки стёртого клиента предлагает причину «Другое» с комментарием, сервер отвечает 409 `DEAL_CUSTOMER_ERASED` | Отдельная мелкая правка |
| Часть 6 | «Вернуть в работу» на «Бронь»: `reopen` прошёл, запись срока оплаты упала — сделка открыта без срока, повтор отвечает 409 `DEAL_NOT_CLOSED`; принимать `paymentDueOn` в `POST /reopen` одним запросом | Отдельная мелкая правка |'''
path.write_text(head + added + marker + tail)
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm --filter @amin/admin typecheck && pnpm vitest run apps/admin/src/pages/lead-lost-reason.spec.tsx apps/admin/src/pages/leads-page.spec.tsx`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  26 passed (26)` (вместе с `deal-drawer-actions`)`.

- [ ] **Step 5: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`.

- [ ] **Step 6: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий результат: `Tests  1 failed | 4234 passed (4235)`, `Test Files  1 failed | 434 passed (435)`; упал только `samo-prices.spec.ts › a large answer`, отдельно с `--maxWorkers=2` `Tests  60 passed (60)`; типы, линтер и формат в этом прогоне прошли, `pnpm build` из-за падения теста в нём не запускался, сборка — в шаге 7`.

- [ ] **Step 7: Размер основного файла и сборка**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; ls apps/admin/dist/assets | grep -E 'deals-page|conversation-page'; grep -l 'Закрыть как проигранную\|Выясняем потребности' apps/admin/dist/assets/index-*.js; bash scripts/e2e-smoke.sh
```

Expected: основной файл — не больше чем на 1 000 байт `gzip -9` больше числа из шага 1 задачи 1; `grep -l` не называет основной файл; `e2e-smoke` зелёный. Настоящий вывод: `assets/index-CXHCIdTq.js   135521` (+127 байт при пределе 1 000); `deals-page-DPYFdi2J.js` 9 997 байт `gzip -9`, `conversation-page-DEYEUSb6.js` 316 байт; `grep -l` основной файл не назвал; `migrate: "applied":48`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 8: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/06-deal-drawer.md .`

Expected: `0 problem(s)`. Настоящий вывод: `26 files, 0 problem(s)`.

- [ ] **Step 9: Коммит**

```bash
git add apps/admin/src docs
git commit -m "feat(admin): the card of a lead asks the reason of a closing deal; the card of a deal in the specs, carry-overs of part 6

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
