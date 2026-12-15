import { type CrmRow, type DealSort, followUpToday, formatPhoneNumber } from '@amin/contracts';
import {
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  UnstyledButton,
  useMatches,
  VisuallyHidden,
} from '@mantine/core';
import { IconBell, IconBellPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { Responsible } from '../customers/responsible.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { followUpsKey, todayKey } from '../deals/deals-keys.js';
import { useLoseDeal } from '../deals/use-deal.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  followUpErrorMessage,
  followUpLine,
  lineOfReminder,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions } from '../follow-ups/use-follow-ups.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { useConversationAction } from '../conversations/use-conversations.js';
import { amountText, idleDays, NOTHING, STAGE_COLOR, tripDates } from '../deals/deal-text.js';
import { DealQuickActions } from '../deals/deal-quick-actions.js';
import { DealsBoard } from '../deals/deals-board.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { formatDateTime } from '../format.js';
import { priceText } from '../search/search-text.js';
import { paymentDueText, reasonText } from '../today/today-text.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { type CrmAddress, crmSearchOf } from './crm-address.js';

/*
 * The list of the CRM page (stage 10, part 62; task 11, items 2 and 4): one row — one customer with
 * the current affair; a table, or a board by stage, under the same filters.
 */

/**
 * What is to be done now, and since when: the case of the queue, a payment under it (stage 10, part
 * 103), or nobody holds the customer. «Передан менеджеру» once: nobody holds a customer the AI
 * handed over — the column «Ответственный» says it; the line «Без ответственного» stays for a lead
 * and for a row without a case.
 */
export function TodoText({ row, now }: { row: CrmRow; now: number }) {
  const { t, common } = useDealsTranslation();
  const { action } = row;
  const unheld =
    row.unheld !== null && (action === null || row.unheld.reason === 'lead') ? row.unheld : null;
  if (action === null && unheld === null) {
    return (
      <Text size="sm" c="dimmed">
        {NOTHING}
      </Text>
    );
  }
  return (
    <Stack gap={0}>
      {action !== null && (
        <Text size="sm" fw={500} c={action.kind === 'customer_waiting' ? 'orange' : undefined}>
          {reasonText(action, now, t, common)}
        </Text>
      )}
      {action !== null &&
        action.kind !== 'payment_due' &&
        action.also?.includes('payment_due') === true && (
          <Text size="xs">{paymentDueText(action.paymentDueOn, now, t)}</Text>
        )}
      {action?.reminder != null && (
        <ReminderLine reminder={action.reminder} riding={action.kind !== 'reminder'} now={now} />
      )}
      {unheld !== null && (
        <Text size="xs" c={unheld.overdue ? 'red' : 'orange'}>
          {common(`responsible.unheld.${unheld.reason}`)} ·{' '}
          {common('responsible.unheld.since', { time: formatDateTime(unheld.since) })}
        </Text>
      )}
      <CaseActions row={row} />
    </Stack>
  );
}

/**
 * What a row of the queue does at once (stage 10, part 103): «Ответ не нужен» — a case of a
 * conversation closes it (the action «Закрыть диалог»; the customer's next message opens it again);
 * «Снять вопрос» — the bot's questions need no answer; «Молчит — закрыть» — a stuck deal closes with
 * the reason «Молчит», as in the card. A button is no click on the row: the card stays closed.
 */
function CaseActions({ row }: { row: CrmRow }) {
  const { action, deal } = row;
  if (action === null) return null;
  const chat = action.conversationId ?? null;
  const ofChat =
    chat !== null && (action.kind === 'customer_waiting' || action.kind === 'handed_over');
  // «Молчит — закрыть» of a stuck deal, and of «Молчит» of the calendar (stage 10, part 107).
  const silent =
    (action.kind === 'deal_stuck' ||
      (action.kind === 'reminder' && action.reminder?.reason === 'silent')) &&
    deal !== null &&
    deal.closedAt === null &&
    deal.stage !== 'booked' &&
    deal.customer.erasedAt === null;
  return (
    <Group gap={4} mt={4} wrap="wrap">
      {ofChat && chat !== null && (
        <ChatButtons conversationId={chat} question={action.cause === 'ai_question'} />
      )}
      {silent && deal !== null && <SilentButton dealId={deal.id} />}
      {row.customer.erasedAt === null && <MarkButton row={row} />}
    </Group>
  );
}

/** «Отметка» of a row of the queue (stage 10, part 107): a follow-up of this customer. */
function MarkButton({ row }: { row: CrmRow }) {
  const { common } = useDealsTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="compact-xs"
        variant="subtle"
        color="gray"
        leftSection={<IconBellPlus size={12} aria-hidden />}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {common('followUps.mark')}
      </Button>
      {open && (
        <FollowUpDialog
          customer={{ id: row.customer.id, title: customerTitle(row.customer, common) }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** «Снять вопрос» (a question of the bot) and «Ответ не нужен» of the chat of a case. */
function ChatButtons({ conversationId, question }: { conversationId: string; question: boolean }) {
  const { t, common } = useDealsTranslation();
  const act = useConversationAction(conversationId);
  return (
    <>
      {question && (
        <Button
          size="compact-xs"
          variant="light"
          loading={act.isPending && act.variables === 'dismiss-questions'}
          onClick={() => act.mutate('dismiss-questions')}
        >
          {t('today.actions.dismissQuestion')}
        </Button>
      )}
      <Button
        size="compact-xs"
        variant="light"
        color="gray"
        loading={act.isPending && act.variables === 'close'}
        onClick={() => act.mutate('close')}
      >
        {t('today.actions.noAnswer')}
      </Button>
      {act.error && (
        <Text size="xs" c="red" role="alert">
          {conversationsErrorMessage(act.error, common)}
        </Text>
      )}
    </>
  );
}

/**
 * «Молчит — закрыть»: asked once more (a tap on a phone is easily a wrong one; the leads of the deal
 * are cancelled with it), then the deal closes with the reason «Молчит»; the queue reads itself again.
 */
export function SilentButton({ dealId }: { dealId: string }) {
  const { t, common } = useDealsTranslation();
  const lose = useLoseDeal(dealId);
  const client = useQueryClient();
  const [asked, setAsked] = useState(false);
  return (
    <>
      {asked ? (
        <>
          <Text size="xs">{t('today.actions.silentAsk')}</Text>
          <Button
            size="compact-xs"
            variant="light"
            color="red"
            loading={lose.isPending}
            onClick={() =>
              lose.mutate(
                { reason: 'silent' },
                {
                  onSuccess: () => {
                    void client.invalidateQueries({ queryKey: todayKey() });
                    // The follow-ups of the deal end with it (stage 10, part 107).
                    void client.invalidateQueries({ queryKey: followUpsKey() });
                  },
                },
              )
            }
          >
            {t('today.actions.silentYes')}
          </Button>
          <Button
            size="compact-xs"
            variant="subtle"
            color="gray"
            disabled={lose.isPending}
            onClick={() => setAsked(false)}
          >
            {t('today.actions.silentNo')}
          </Button>
        </>
      ) : (
        <Button size="compact-xs" variant="light" color="gray" onClick={() => setAsked(true)}>
          {t('today.actions.silent')}
        </Button>
      )}
      {lose.error && (
        <Text size="xs" c="red" role="alert">
          {dealErrorMessage(lose.error, t, common)}
        </Text>
      )}
    </>
  );
}

/**
 * The follow-up that is due (stage 10, part 107; before it — the reminder of the deal of part 46):
 * why, when riding along another case, and its words, with «Готово» that marks it done; the list
 * reads itself again after it.
 */
function ReminderLine({
  reminder,
  riding,
  now,
}: {
  reminder: NonNullable<NonNullable<CrmRow['action']>['reminder']>;
  riding: boolean;
  now: number;
}) {
  const { t, common } = useDealsTranslation();
  const { done } = useFollowUpActions();
  const id = reminder.id;
  return (
    <Group gap={4} wrap="nowrap" align="center" onClick={(event) => event.stopPropagation()}>
      <IconBell size={12} aria-hidden />
      <Text size="xs" style={{ flex: 1, overflowWrap: 'anywhere' }}>
        {[
          riding
            ? followUpLine(lineOfReminder(reminder, now), followUpToday(new Date(now)), common)
            : '',
          reminder.text === '' ? '' : t('today.reminder', { text: reminder.text }),
        ]
          .filter((part) => part !== '')
          .join(' · ')}
      </Text>
      {id !== undefined && (
        <Button
          size="compact-xs"
          variant="light"
          loading={done.isPending}
          onClick={() => done.mutate({ id, outcome: 'done' })}
        >
          {t('today.reminderDone')}
        </Button>
      )}
      {done.error && (
        <Text size="xs" c="red" role="alert">
          {followUpErrorMessage(done.error, common)}
        </Text>
      )}
    </Group>
  );
}

/**
 * The name opens the card; the number, the Instagram name under it; on a phone what is to be done
 * too (`todo`, stage 10, part 103).
 */
function CustomerCell({
  row,
  address,
  onSelect,
  todo,
}: {
  row: CrmRow;
  address: CrmAddress;
  onSelect: (id: string) => void;
  todo?: ReactNode;
}) {
  const { t, common } = useDealsTranslation();
  const title = customerTitle(row.customer, common);
  const { phone } = row.customer;
  return (
    <>
      <Anchor
        component={Link}
        to={{ search: crmSearchOf(address, { customer: row.customer.id }).toString() }}
        fw={600}
        size="sm"
        style={{ overflowWrap: 'anywhere' }}
        onClick={(event) => {
          // A new tab (a modifier key) stays with the browser; otherwise the page keeps its list.
          if (
            event.button === 0 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.shiftKey &&
            !event.altKey
          ) {
            event.preventDefault();
            onSelect(row.customer.id);
          }
        }}
      >
        {title}
      </Anchor>
      {phone !== null && title !== formatPhoneNumber(phone) && (
        <Text size="xs" c="dimmed">
          {formatPhoneNumber(phone)}
        </Text>
      )}
      {row.instagram !== null && (
        <Text size="xs" c="dimmed">
          @{row.instagram}
        </Text>
      )}
      {row.archivedAt !== null && (
        <Badge size="xs" color="yellow" variant="light">
          {t('crm.archived')}
        </Badge>
      )}
      {todo !== undefined && <Box mt={4}>{todo}</Box>}
    </>
  );
}

function StageCell({ row }: { row: CrmRow }) {
  const { t } = useDealsTranslation();
  if (row.deal === null) {
    return (
      <Text size="sm" c="dimmed">
        {t('crm.noDeal')}
      </Text>
    );
  }
  return (
    <>
      <Badge
        variant="light"
        color={STAGE_COLOR[row.deal.stage]}
        styles={{ label: { overflow: 'visible' } }}
      >
        {t(`stages.${row.deal.stage}`)}
      </Badge>
      {row.deal.lostReason !== null && (
        <Text size="xs" c="dimmed">
          {t(`lostReasons.${row.deal.lostReason}`)}
        </Text>
      )}
    </>
  );
}

/**
 * The trip or the request: the place, the dates, the sum of the deal; under them the sum of the
 * newest lead (task 11, item 2: the price of a lead stays in the list without the «Заявки» section).
 */
function TripCell({ row }: { row: CrmRow }) {
  const { t } = useDealsTranslation();
  const leadPrice =
    row.lead === null || row.lead.price === null
      ? null
      : t('crm.leadPrice', { price: priceText(row.lead.price, row.lead.currency) });
  if (row.deal === null) {
    return <Text size="sm">{leadPrice ?? NOTHING}</Text>;
  }
  const amount = amountText(row.deal);
  return (
    <>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {row.deal.destination ?? NOTHING}
      </Text>
      <Text size="xs" c="dimmed">
        {tripDates(row.deal)}
      </Text>
      {amount !== NOTHING && <Text size="xs">{amount}</Text>}
      {leadPrice !== null && (
        <Text size="xs" c="dimmed">
          {leadPrice}
        </Text>
      )}
    </>
  );
}

function LeadCell({ row }: { row: CrmRow }) {
  const { t, common } = useDealsTranslation();
  if (row.lead === null) return <Text size="sm">{NOTHING}</Text>;
  return (
    <>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {row.lead.hotel === '' ? t('drawer.leadWithoutHotel') : row.lead.hotel}
      </Text>
      <Text size="xs" c="dimmed">
        {common(`leads.statuses.${row.lead.status}`)}
        {row.lead.count > 1 ? ` · ${t('crm.leadMore', { count: row.lead.count - 1 })}` : ''}
      </Text>
    </>
  );
}

function LastMessageCell({ row }: { row: CrmRow }) {
  const { t } = useDealsTranslation();
  const message = row.lastMessage;
  if (message === null) return <Text size="sm">{NOTHING}</Text>;
  return (
    <>
      <Text size="xs" lineClamp={2} style={{ overflowWrap: 'anywhere' }}>
        <Text span size="xs" c="dimmed">
          {t(`crm.authors.${message.author}`)}:{' '}
        </Text>
        {message.text ?? t('crm.media')}
      </Text>
      <Text size="xs" c="dimmed">
        {formatDateTime(message.at)}
      </Text>
    </>
  );
}

/**
 * The table: from the narrowest window — the customer, what is to be done (stage 10, part 103: the
 * second column; under the name on a phone, below 768 px, where the table scrolls sideways), the
 * stage, the trip and who holds the customer; from 1200 px the lead and the last message; from
 * 1400 px the channel and the tags. A row opens the card; ⋮ — the stage, the holder, a note.
 */
export function CrmTable({
  rows,
  address,
  selected,
  now,
  busy,
  onSort,
  onSelect,
}: {
  rows: readonly CrmRow[];
  address: CrmAddress;
  selected: string | null;
  now: number;
  busy: boolean;
  onSort: (sort: DealSort) => void;
  onSelect: (customerId: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  // «Нужно действие» keeps the order of the queue.
  const sortBy = (sort: DealSort) =>
    address.tab === 'action'
      ? undefined
      : { active: address.sort === sort, onToggle: () => onSort(sort) };
  const phone = useMatches({ base: true, sm: false });
  const todo = (row: CrmRow) => <TodoText row={row} now={now} />;
  const columns: Column<CrmRow>[] = [
    {
      key: 'customer',
      header: t('crm.columns.customer'),
      width: 180,
      cell: (row) => (
        <CustomerCell
          row={row}
          address={address}
          onSelect={onSelect}
          todo={phone ? todo(row) : undefined}
        />
      ),
    },
    ...(phone ? [] : [{ key: 'todo', header: t('crm.columns.todo'), cell: todo }]),
    {
      key: 'stage',
      header: t('crm.columns.stage'),
      sort: sortBy('stage'),
      cell: (row) => <StageCell row={row} />,
    },
    {
      key: 'trip',
      header: t('crm.columns.trip'),
      sort: sortBy('tripFrom'),
      cell: (row) => <TripCell row={row} />,
    },
    {
      key: 'holder',
      header: t('crm.columns.holder'),
      cell: (row) =>
        row.holder === null && row.customer.erasedAt === null ? (
          // «Взять себе» in the row, as the list «Без ответственного» had it (stage 10, part 57).
          <Box onClick={(event) => event.stopPropagation()}>
            <Responsible customerId={row.customer.id} holder={null} compact bare />
          </Box>
        ) : (
          <Text size="sm">{row.holder?.name ?? t('nobody')}</Text>
        ),
    },
    {
      key: 'lead',
      header: t('crm.columns.lead'),
      from: 1200,
      cell: (row) => <LeadCell row={row} />,
    },
    {
      key: 'last',
      header: t('crm.columns.last'),
      sort: sortBy('moved'),
      from: 1200,
      width: 220,
      cell: (row) => <LastMessageCell row={row} />,
    },
    {
      key: 'channel',
      header: t('columns.channel'),
      from: 1400,
      cell: (row) =>
        row.conversationId === null || row.channel === null ? (
          <Text size="sm" c="dimmed">
            {t('noConversation')}
          </Text>
        ) : (
          <Anchor component={Link} to={`/conversations/${row.conversationId}`} size="sm">
            {common(`conversations.channels.${row.channel}`)}
          </Anchor>
        ),
    },
    {
      key: 'tags',
      header: t('crm.columns.tags'),
      from: 1400,
      cell: (row) => (
        <>
          {row.tags.length > 0 && (
            <Group gap={4}>
              {row.tags.map((tag) => (
                <Badge key={tag} variant="outline" size="sm">
                  {tag}
                </Badge>
              ))}
            </Group>
          )}
          {row.source !== null && (
            <Text size="xs" c="dimmed">
              {t(`sources.${row.source}`)}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'idle',
      header: t('columns.idle'),
      from: 1400,
      align: 'right',
      cell: (row) => (
        <Text size="sm">{row.deal === null ? NOTHING : idleDays(row.deal.movedAt, now)}</Text>
      ),
    },
    {
      key: 'lastAction',
      header: t('columns.lastAction'),
      from: 1400,
      cell: (row) =>
        row.deal?.lastAction == null ? (
          NOTHING
        ) : (
          <Text size="xs">
            {t('lastAction', {
              who: row.deal.lastAction.manager?.name ?? t(`actors.${row.deal.lastAction.actor}`),
              date: formatDateTime(row.deal.lastAction.at),
            })}
          </Text>
        ),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('quick.title')}</VisuallyHidden>,
      align: 'right',
      width: 44,
      cell: (row) =>
        row.deal === null ? null : (
          <DealQuickActions deal={row.deal} onOpen={() => onSelect(row.customer.id)} />
        ),
    },
  ];
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.customer.id}
      columns={columns}
      label={t('crm.table')}
      onRowClick={(row) => onSelect(row.customer.id)}
      selected={(row) => row.customer.id === selected}
      busy={busy}
    />
  );
}

/**
 * The board: the customers with an open deal by stage (a card is dragged to another stage, as on
 * «Сделки»), the customers without a deal in a column of their own before it.
 */
export function CrmBoard({
  rows,
  onSelect,
}: {
  rows: readonly CrmRow[];
  onSelect: (customerId: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const customerOfDeal = new Map(
    rows.flatMap((row) => (row.deal === null ? [] : [[row.deal.id, row.customer.id] as const])),
  );
  const bare = rows.filter((row) => row.deal === null);
  return (
    <Stack gap="xs">
      {bare.length > 0 && (
        <Paper withBorder p="xs" role="group" aria-label={t('crm.noDealColumn')}>
          <Group gap={6} mb={6}>
            <Badge variant="light" color="gray">
              {t('crm.noDealColumn')}
            </Badge>
            <Text size="xs" c="dimmed">
              {bare.length}
            </Text>
          </Group>
          <Group gap={6}>
            {bare.map((row) => (
              <UnstyledButton
                key={row.customer.id}
                onClick={() => onSelect(row.customer.id)}
                px="xs"
                py={4}
                style={{
                  border: '1px solid var(--mantine-color-default-border)',
                  borderRadius: 'var(--mantine-radius-sm)',
                }}
              >
                <Text size="sm" fw={600}>
                  {customerTitle(row.customer, common)}
                </Text>
              </UnstyledButton>
            ))}
          </Group>
        </Paper>
      )}
      <Box>
        <DealsBoard
          deals={rows.flatMap((row) => row.deal ?? [])}
          onSelect={(dealId) => {
            const customerId = customerOfDeal.get(dealId);
            if (customerId !== undefined) onSelect(customerId);
          }}
        />
      </Box>
    </Stack>
  );
}
