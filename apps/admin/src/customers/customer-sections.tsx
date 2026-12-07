import type { CustomerCard } from '@amin/contracts';
import { Anchor, Badge, Group, Paper, Stack, Text } from '@mantine/core';
import { Link, useSearchParams } from 'react-router';
import { amountText, NOTHING, STAGE_COLOR, tripDates } from '../deals/deal-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { NotesBlock } from '../deals/notes-block.js';
import { formatDateTime } from '../format.js';
import { useAddCustomerNote, useDeleteCustomerNote, useEditCustomerNote } from './use-customer.js';

/** Every conversation of the customer, each a link to its page. */
export function CustomerConversations({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  return (
    <Stack gap="xs">
      {card.conversations.length === 0 ? (
        <Text c="dimmed">{t('customer.noConversations')}</Text>
      ) : (
        card.conversations.map((chat) => (
          <Paper key={chat.id} withBorder p="xs">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Anchor component={Link} to={`/conversations/${chat.id}`} fw={600}>
                {common(`conversations.channels.${chat.channel}`)}
              </Anchor>
              <Group gap={6}>
                {chat.whatsappNumber !== null && (
                  <Badge variant="light" color="green">
                    {common('conversations.number', { name: chat.whatsappNumber.name })}
                  </Badge>
                )}
                <Badge variant="light" color="gray">
                  {common(`conversations.modes.${chat.mode}`)}
                </Badge>
                <Badge variant="outline" color="gray">
                  {common(`conversations.statuses.${chat.status}`)}
                </Badge>
                {chat.lastMessageAt !== null && (
                  <Text size="xs" c="dimmed">
                    {formatDateTime(chat.lastMessageAt)}
                  </Text>
                )}
              </Group>
            </Group>
          </Paper>
        ))
      )}
    </Stack>
  );
}

/** Every deal of the customer, newest first; a click opens the card of the deal beside the page. */
export function CustomerDeals({ card }: { card: CustomerCard }) {
  const { t } = useDealsTranslation();
  const [params] = useSearchParams();
  /** The address of the card of a deal: the page as it is, with the deal. */
  const withDeal = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('deal', id);
    return `?${next.toString()}`;
  };
  return (
    <Stack gap="xs">
      {card.deals.length === 0 ? (
        <Text c="dimmed">{t('customer.noDeals')}</Text>
      ) : (
        card.deals.map((deal) => (
          <Paper key={deal.id} withBorder p="xs">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Stack gap={0} style={{ minWidth: 0, flex: '1 1 14rem' }}>
                <Anchor
                  component={Link}
                  to={withDeal(deal.id)}
                  replace
                  fw={600}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {deal.destination ?? t(`stages.${deal.stage}`)}
                </Anchor>
                <Text size="sm" c="dimmed">
                  {tripDates(deal)}
                </Text>
              </Stack>
              <Group gap={6}>
                {amountText(deal) !== NOTHING && <Text size="sm">{amountText(deal)}</Text>}
                <Badge variant="light" color={STAGE_COLOR[deal.stage]}>
                  {t(`stages.${deal.stage}`)}
                </Badge>
              </Group>
            </Group>
          </Paper>
        ))
      )}
    </Stack>
  );
}

/** The notes on the card of the customer: written here, they remember no deal. */
export function CustomerNotes({ card }: { card: CustomerCard }) {
  const add = useAddCustomerNote(card.customer.id);
  const remove = useDeleteCustomerNote(card.customer.id);
  const edit = useEditCustomerNote(card.customer.id);
  return <NotesBlock notes={card.notes} add={add} remove={remove} edit={edit} />;
}
