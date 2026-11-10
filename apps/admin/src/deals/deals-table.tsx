import { type DealSort, type DealSummary, formatPhoneNumber } from '@amin/contracts';
import { Anchor, Badge, Table, Text, UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { type DealsAddress, searchOf } from './deal-address.js';
import { amountText, idleDays, NOTHING, STAGE_COLOR, tripDates } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/** A column the table can be ordered by. The direction is the order's own, so `aria-sort` is `other`. */
function SortHeader({
  sort,
  current,
  onSort,
  children,
}: {
  sort: DealSort;
  current: DealSort;
  onSort: (sort: DealSort) => void;
  children: ReactNode;
}) {
  const active = sort === current;
  return (
    <Table.Th aria-sort={active ? 'other' : undefined}>
      <UnstyledButton fw={700} fz="sm" onClick={() => onSort(sort)}>
        {children}
        {active && <span aria-hidden="true"> ▾</span>}
      </UnstyledButton>
    </Table.Th>
  );
}

function DealRow({
  deal,
  address,
  selected,
  now,
  onSelect,
}: {
  deal: DealSummary;
  address: DealsAddress;
  selected: boolean;
  now: number;
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const title = customerTitle(deal.customer, common);
  const { phone } = deal.customer;
  const action = deal.lastAction;
  return (
    <Table.Tr
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      data-selected={selected || undefined}
      style={{ cursor: 'pointer' }}
      onClick={(event) => {
        // The links of the row do their own work.
        if ((event.target as Element).closest('a') === null) onSelect(deal.id);
      }}
    >
      <Table.Td style={{ overflowWrap: 'anywhere' }}>
        <Anchor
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
        {phone !== null && title !== formatPhoneNumber(phone) && (
          <Text size="xs" c="dimmed">
            {formatPhoneNumber(phone)}
          </Text>
        )}
      </Table.Td>
      <Table.Td>
        <Anchor component={Link} to={`/conversations/${deal.conversationId}`} size="sm">
          {common(`conversations.channels.${deal.channel}`)}
        </Anchor>
      </Table.Td>
      <Table.Td>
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
      </Table.Td>
      <Table.Td style={{ overflowWrap: 'anywhere' }}>{deal.destination ?? NOTHING}</Table.Td>
      <Table.Td>{tripDates(deal)}</Table.Td>
      <Table.Td>{amountText(deal)}</Table.Td>
      <Table.Td>{deal.assignedManager?.name ?? t('nobody')}</Table.Td>
      <Table.Td>
        {action === null ? (
          NOTHING
        ) : (
          <Text size="sm">
            {t('lastAction', {
              who: action.manager?.name ?? t(`actors.${action.actor}`),
              date: formatDateTime(action.at),
            })}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{idleDays(deal.movedAt, now)}</Table.Td>
    </Table.Tr>
  );
}

/**
 * The table of the deals (the spec of the CRM, section 8.3). The owner asked for a table instead of
 * a kanban: it stays readable with many customers. A click on a row chooses the deal (`?deal=<id>`)
 * and the page opens its card (part 6); the channel leads to the conversation. `busy` — the rows of
 * the list before, while the next list loads: they stay, so a press on the table is not lost.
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
  const { t } = useDealsTranslation();
  const header = { current: address.sort, onSort };
  return (
    <Table.ScrollContainer minWidth={1100} w="100%">
      <Table
        striped
        highlightOnHover
        aria-label={t('table')}
        aria-busy={busy}
        opacity={busy ? 0.6 : undefined}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('columns.customer')}</Table.Th>
            <Table.Th>{t('columns.channel')}</Table.Th>
            <SortHeader sort="stage" {...header}>
              {t('columns.stage')}
            </SortHeader>
            <Table.Th>{t('columns.destination')}</Table.Th>
            <SortHeader sort="tripFrom" {...header}>
              {t('columns.dates')}
            </SortHeader>
            <SortHeader sort="amount" {...header}>
              {t('columns.amount')}
            </SortHeader>
            <Table.Th>{t('columns.assigned')}</Table.Th>
            <Table.Th>{t('columns.lastAction')}</Table.Th>
            <SortHeader sort="moved" {...header}>
              {t('columns.idle')}
            </SortHeader>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {deals.map((deal) => (
            <DealRow
              key={deal.id}
              deal={deal}
              address={address}
              selected={deal.id === selected}
              now={now}
              onSelect={onSelect}
            />
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
