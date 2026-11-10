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
          <Title order={3} style={{ overflowWrap: 'anywhere' }}>
            {title}
          </Title>
          {phone !== null && title !== formatPhoneNumber(phone) && (
            <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
          )}
        </Stack>
        {!erased && (
          <Group gap="md">
            <Anchor component={Link} to={`/customers/${card.customer.id}`} size="sm">
              {t('drawer.openCustomer')}
            </Anchor>
            <Anchor component={Link} to={`/conversations/${card.conversationId}`} size="sm">
              {t('drawer.openConversation')}
            </Anchor>
          </Group>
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
