import { type DealCard, formatPhoneNumber } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Box,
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
import { useMediaQuery } from '@mantine/hooks';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { STATUS_COLOR, tripLine } from '../leads/lead-text.js';
import { NewLeadDialog } from '../leads/new-lead-dialog.js';
import { priceText } from '../search/search-text.js';
import { DealControls } from './deal-controls.js';
import { DealDetailsForm } from './deal-details-form.js';
import { DealHistory } from './deal-history.js';
import { DealReminder } from './deal-reminder.js';
import { DealNotes } from './deal-notes.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useDeal } from './use-deal.js';

/**
 * The conversation of the deal, as high as the tab; with a tab for each channel when the customer
 * wrote in several.
 */
function DealConversations({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const [chosen, setChosen] = useState(card.conversationId);
  if (card.conversationId === null) {
    return <Text c="dimmed">{t('drawer.noConversation')}</Text>;
  }
  if (card.conversations.length < 2) {
    return <ConversationThread compact conversationId={card.conversationId} />;
  }
  const active = card.conversations.some((item) => item.id === chosen)
    ? chosen
    : card.conversationId;
  return (
    <Tabs
      value={active}
      variant="pills"
      onChange={(value) => {
        if (value !== null) setChosen(value);
      }}
      style={FILL}
    >
      <Tabs.List mb="xs">
        {card.conversations.map((item) => (
          <Tabs.Tab key={item.id} value={item.id}>
            {common(`conversations.channels.${item.channel}`)}
            {item.numberName != null && ` · ${item.numberName}`}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {card.conversations.map((item) => (
        <Tabs.Panel key={item.id} value={item.id} style={FILL}>
          <ConversationThread compact conversationId={item.id} />
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/**
 * The leads of the deal, newest first, each a link to its own card; «Новая заявка» adds one by hand
 * to an open deal (stage 10, part 46).
 */
function DealLeads({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const open = card.closedAt === null && card.customer.erasedAt === null;
  return (
    <Stack gap="xs">
      {open && (
        <Group>
          <Button
            size="compact-sm"
            variant="light"
            leftSection={<IconPlus size={14} aria-hidden />}
            onClick={() => setCreating(true)}
          >
            {common('leads.create.open')}
          </Button>
        </Group>
      )}
      {creating && (
        <NewLeadDialog
          opened
          owner={{ dealId: card.id }}
          dealStage={card.stage}
          onClose={() => setCreating(false)}
          onCreated={(leadId) => {
            setCreating(false);
            void navigate(`/leads/${leadId}`);
          }}
        />
      )}
      {card.leads.length === 0 ? (
        <Text c="dimmed">{t('drawer.noLeads')}</Text>
      ) : (
        card.leads.map((lead) => (
          <Paper key={lead.id} withBorder p="xs">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={0}>
                <Anchor component={Link} to={`/leads/${lead.id}`} size="sm" fw={600}>
                  {lead.hotel === '' ? t('drawer.leadWithoutHotel') : lead.hotel}
                </Anchor>
                {tripLine(lead, common) !== '' && (
                  <Text size="xs" c="dimmed">
                    {tripLine(lead, common)}
                  </Text>
                )}
                <Text size="sm">
                  {lead.price === null
                    ? common('leads.prices.none')
                    : priceText(lead.price, lead.currency)}
                </Text>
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

/** The tabs of the card; the first is the default and stays out of the address. */
const TABS = ['chat', 'details', 'leads', 'notes', 'history'] as const;
type DealTab = (typeof TABS)[number];

/** A column that takes the height left to it. */
const FILL = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } as const;

function DealPanel({ id }: { id: string }) {
  const { t, common } = useDealsTranslation();
  const deal = useDeal(id);
  const [params, setParams] = useSearchParams();
  const tab: DealTab = TABS.find((item) => item === params.get('tab')) ?? 'chat';
  const chooseTab = (value: string | null) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value === null || value === 'chat') next.delete('tab');
        else next.set('tab', value);
        return next;
      },
      { replace: true },
    );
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
    <Box style={FILL}>
      <Stack gap="sm" style={{ flex: '0 0 auto' }}>
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Title order={3} style={{ overflowWrap: 'anywhere' }}>
              {title}
            </Title>
            {phone !== null && title !== formatPhoneNumber(phone) && (
              <Text size="sm" c="dimmed">
                {formatPhoneNumber(phone)}
              </Text>
            )}
          </Stack>
          {!erased && (
            <Group gap="md" wrap="nowrap" style={{ flexShrink: 0 }}>
              <Anchor component={Link} to={`/customers/${card.customer.id}`} size="sm">
                {t('drawer.openCustomer')}
              </Anchor>
              {card.conversationId !== null && (
                <Anchor component={Link} to={`/conversations/${card.conversationId}`} size="sm">
                  {t('drawer.openConversation')}
                </Anchor>
              )}
            </Group>
          )}
        </Group>
        <DealControls card={card} />
      </Stack>
      <Tabs value={tab} onChange={chooseTab} mt="sm" style={FILL}>
        <Tabs.List style={{ flex: '0 0 auto' }}>
          {TABS.map((item) => (
            <Tabs.Tab key={item} value={item}>
              {t(`drawer.tabs.${item}`)}
              {item === 'leads' && card.leads.length > 0 ? ` · ${card.leads.length}` : ''}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="chat" pt="xs" style={FILL}>
          {erased ? (
            <Alert color="gray">{common('conversations.customer.erase.done')}</Alert>
          ) : (
            <DealConversations card={card} />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="details" pt="sm" style={SCROLL} data-scroll="tab">
          <Stack gap="lg">
            <DealDetailsForm card={card} />
            <DealReminder key={card.reminder?.on ?? 'none'} card={card} />
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="leads" pt="sm" style={SCROLL} data-scroll="tab">
          <DealLeads card={card} />
        </Tabs.Panel>
        <Tabs.Panel value="notes" pt="sm" style={SCROLL} data-scroll="tab">
          {erased ? (
            <Alert color="gray">{common('conversations.customer.erase.done')}</Alert>
          ) : (
            <DealNotes card={card} />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="history" pt="sm" style={SCROLL} data-scroll="tab">
          <DealHistory card={card} />
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}

/** A tab whose body scrolls by itself. */
const SCROLL = { flex: 1, minHeight: 0, overflowY: 'auto' } as const;

/**
 * The card of a deal beside the list (stage 8, part 6; the spec of the CRM, section 8.4), open
 * while the address has `?deal=<id>`; the list under it keeps its rows, its filters and its scroll.
 * Its head — the customer and the controls of the deal — stays, the tabs share the rest (stage 9,
 * part 2): «Переписка» is the conversation as high as the card, with the reply at the bottom, the
 * other tabs scroll on their own; the tab is in the address (`&tab=`). 760 px wide, the whole
 * window on one narrower than 1100 px. Only the × closes it: Esc would close an inner dialog
 * together with the card, and a click beside it would take the reply being typed with it.
 */
export function DealDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useDealsTranslation();
  const narrow = useMediaQuery('(max-width: 1100px)');
  return (
    <Drawer
      opened={id !== null}
      onClose={onClose}
      position="right"
      size={narrow === true ? '100%' : 760}
      title={t('drawer.title')}
      closeOnEscape={false}
      closeOnClickOutside={false}
      closeButtonProps={{ 'aria-label': t('drawer.close') }}
      styles={{
        content: { display: 'flex', flexDirection: 'column' },
        body: { ...FILL, paddingBottom: 'var(--mantine-spacing-sm)' },
      }}
    >
      {id !== null && <DealPanel key={id} id={id} />}
    </Drawer>
  );
}
