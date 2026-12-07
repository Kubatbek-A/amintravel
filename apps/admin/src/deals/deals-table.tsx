import { type DealSort, type DealSummary, formatPhoneNumber } from '@amin/contracts';
import { Anchor, Badge, Text, VisuallyHidden } from '@mantine/core';
import { Link } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { type DealsAddress, searchOf } from './deal-address.js';
import { amountText, idleDays, NOTHING, STAGE_COLOR, tripDates } from './deal-text.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { DealQuickActions } from './deal-quick-actions.js';
import { useDealsTranslation } from './deals-i18n.js';

/** The customer of a row: the name is the link that opens the card, the number under it. */
function CustomerCell({
  deal,
  address,
  onSelect,
}: {
  deal: DealSummary;
  address: DealsAddress;
  onSelect: (id: string) => void;
}) {
  const { common } = useDealsTranslation();
  const title = customerTitle(deal.customer, common);
  const { phone } = deal.customer;
  return (
    <>
      <Anchor
        component={Link}
        to={{ search: searchOf(address, deal.id).toString() }}
        fw={600}
        size="sm"
        style={{ overflowWrap: 'anywhere' }}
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
      {phone !== null && title !== formatPhoneNumber(phone) && (
        <Text size="xs" c="dimmed">
          {formatPhoneNumber(phone)}
        </Text>
      )}
    </>
  );
}

/**
 * The table of the deals (the spec of the CRM, section 8.3). The owner asked for a table instead of
 * a kanban: it stays readable with many customers. A click on a row chooses the deal (`?deal=<id>`)
 * and the page opens its card (part 6); the channel leads to the conversation. On a window of
 * 1000 px it shows the customer, the stage, the trip, the sum and who holds the deal; from 1200 px
 * the channel and the days without movement; from 1400 px the last action (stage 9, part 2). `busy`
 * — the rows of the list before, while the next list loads: they stay, so a press on the table is
 * not lost.
 */
export function DealsTable({
  deals,
  address,
  selected,
  now,
  busy,
  onSort,
  onSelect,
}: {
  deals: readonly DealSummary[];
  address: DealsAddress;
  selected: string | null;
  /** When the rows were read: the count of days follows them in a tab left open for days. */
  now: number;
  busy: boolean;
  onSort: (sort: DealSort) => void;
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const sortBy = (sort: DealSort) => ({
    active: address.sort === sort,
    onToggle: () => onSort(sort),
  });
  const columns: Column<DealSummary>[] = [
    {
      key: 'customer',
      header: t('columns.customer'),
      width: 180,
      cell: (deal) => <CustomerCell deal={deal} address={address} onSelect={onSelect} />,
    },
    {
      key: 'stage',
      header: t('columns.stage'),
      sort: sortBy('stage'),
      cell: (deal) => (
        <>
          <Badge
            variant="light"
            color={STAGE_COLOR[deal.stage]}
            styles={{ label: { overflow: 'visible' } }}
          >
            {t(`stages.${deal.stage}`)}
          </Badge>
          {deal.lostReason !== null && (
            <Text size="xs" c="dimmed">
              {t(`lostReasons.${deal.lostReason}`)}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'trip',
      header: t('columns.trip'),
      sort: sortBy('tripFrom'),
      cell: (deal) => (
        <>
          <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
            {deal.destination ?? NOTHING}
          </Text>
          <Text size="xs" c="dimmed">
            {tripDates(deal)}
          </Text>
        </>
      ),
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      sort: sortBy('amount'),
      align: 'right',
      cell: (deal) => (
        <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
          {amountText(deal)}
        </Text>
      ),
    },
    {
      key: 'assigned',
      header: t('columns.assigned'),
      cell: (deal) => <Text size="sm">{deal.assignedManager?.name ?? t('nobody')}</Text>,
    },
    {
      key: 'channel',
      header: t('columns.channel'),
      from: 1200,
      cell: (deal) =>
        deal.conversationId === null || deal.channel === null ? (
          <Text size="sm" c="dimmed">
            {t('noConversation')}
          </Text>
        ) : (
          <Anchor component={Link} to={`/conversations/${deal.conversationId}`} size="sm">
            {common(`conversations.channels.${deal.channel}`)}
            {deal.numberName != null && ` · ${deal.numberName}`}
          </Anchor>
        ),
    },
    {
      key: 'idle',
      header: t('columns.idle'),
      sort: sortBy('moved'),
      from: 1200,
      align: 'right',
      cell: (deal) => <Text size="sm">{idleDays(deal.movedAt, now)}</Text>,
    },
    {
      key: 'lastAction',
      header: t('columns.lastAction'),
      from: 1400,
      cell: (deal) =>
        deal.lastAction === null ? (
          NOTHING
        ) : (
          <Text size="xs">
            {t('lastAction', {
              who: deal.lastAction.manager?.name ?? t(`actors.${deal.lastAction.actor}`),
              date: formatDateTime(deal.lastAction.at),
            })}
          </Text>
        ),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('quick.title')}</VisuallyHidden>,
      align: 'right',
      width: 44,
      cell: (deal) => <DealQuickActions deal={deal} onOpen={onSelect} />,
    },
  ];
  return (
    <DataTable
      rows={deals}
      rowKey={(deal) => deal.id}
      columns={columns}
      label={t('table')}
      onRowClick={(deal) => onSelect(deal.id)}
      selected={(deal) => deal.id === selected}
      busy={busy}
    />
  );
}
