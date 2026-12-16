import type { FollowUpRow } from '@amin/contracts';
import { Anchor, Badge, Checkbox, Group, Modal, Paper, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { REASON_COLOR } from './customer-follow-ups.js';
import { FollowUpActions } from './follow-up-actions.js';
import { daysSince, followUpLine, offerText } from './follow-up-text.js';

/**
 * Everything of one follow-up (stage 10, part 107; parts of the card and the panel since part 109):
 * the time, who (a link to the card, unless the panel names them), why, the bot, why and since when,
 * the customer's words, what was offered, the stage and the place, the channel, who writes, how
 * long the customer is silent, the outcome — and what to do with it.
 */
function FollowUpDetails({
  row,
  today,
  named,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  /** The name as a link to the card: in a list; the panel has it in its title. */
  named: boolean;
  onEdit: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const silent =
    row.lastCustomerMessageAt === null ? null : daysSince(row.lastCustomerMessageAt, today);
  return (
    <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
      <Group gap={6} wrap="wrap">
        {row.dueTime !== null && (
          <Text size="sm" fw={700}>
            {row.dueTime}
          </Text>
        )}
        {named && (
          <Anchor component={Link} to={customerHref(row.customer.id)} fw={600} size="sm">
            {customerTitle(row.customer, common)}
          </Anchor>
        )}
        <Badge variant="light" color={REASON_COLOR[row.reason]}>
          {common(`followUps.reasons.${row.reason}`)}
        </Badge>
        {row.author === 'bot' && (
          <Badge variant="outline" color="gray" size="xs">
            {common('followUps.byBot')}
          </Badge>
        )}
      </Group>
      <Text size="sm">{followUpLine(row, today, common)}</Text>
      {row.note !== null && (
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          {row.note}
        </Text>
      )}
      {row.offer !== null && (
        <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
          {offerText(row.offer, common)}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {[
          row.deal === null
            ? null
            : [t(`stages.${row.deal.stage}`), row.deal.destination].filter(Boolean).join(', '),
          row.channel === null ? null : common(`conversations.channels.${row.channel}`),
          common('followUps.holder', {
            name: row.holder?.name ?? common('followUps.nobody'),
          }),
          silent === null
            ? null
            : common('followUps.silentDays', {
                days: common('followUps.days', { count: silent }),
              }),
          row.doneAt === null || row.outcome === null
            ? null
            : common(`followUps.outcomes.${row.outcome}`),
        ]
          .filter((part) => part !== null && part !== '')
          .join(' · ')}
      </Text>
      <FollowUpActions row={row} today={today} onEdit={onEdit} />
    </Stack>
  );
}

/** One follow-up of a list: chosen for the actions on many, when the manager may change it. */
export function FollowUpCard({
  row,
  today,
  selected = false,
  onSelect,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  selected?: boolean;
  /** Chosen or not; none — nothing to choose. */
  onSelect?: (on: boolean) => void;
  onEdit: () => void;
}) {
  const { common } = useDealsTranslation();
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap="xs" align="flex-start" wrap="nowrap">
        {onSelect !== undefined && row.doneAt === null && row.canChange && (
          <Checkbox
            mt={2}
            checked={selected}
            onChange={(event) => onSelect(event.currentTarget.checked)}
            aria-label={common('followUps.page.select', {
              name: customerTitle(row.customer, common),
            })}
          />
        )}
        <FollowUpDetails row={row} today={today} named onEdit={onEdit} />
      </Group>
    </Paper>
  );
}

/**
 * A follow-up of the grid opened (stage 10, part 109): the customer in the title, all of the
 * follow-up and what to do with it, the card of the customer.
 */
export function FollowUpPanel({
  row,
  today,
  onEdit,
  onClose,
}: {
  row: FollowUpRow;
  today: string;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { common } = useDealsTranslation();
  return (
    <Modal opened onClose={onClose} title={customerTitle(row.customer, common)}>
      <Stack gap="sm" data-follow-up={row.id}>
        <FollowUpDetails row={row} today={today} named={false} onEdit={onEdit} />
        <Anchor component={Link} to={customerHref(row.customer.id)} size="sm" w="fit-content">
          {common('followUps.page.openCard')}
        </Anchor>
      </Stack>
    </Modal>
  );
}
