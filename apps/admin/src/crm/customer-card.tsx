import {
  type CustomerCard,
  CustomerErrorCode,
  type DealCard,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Avatar,
  Badge,
  Box,
  Button,
  Center,
  Drawer,
  Group,
  Loader,
  Menu,
  Paper,
  Stack,
  Tabs,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconArchive,
  IconArchiveOff,
  IconArrowMerge,
  IconBellPlus,
  IconBriefcase,
  IconDots,
  IconFileText,
  IconMessages,
  IconSearch,
  IconUserOff,
} from '@tabler/icons-react';
import { Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { ConversationThread } from '../conversations/conversation-thread.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerAiOffSwitch } from '../customers/customer-ai-off.js';
import { CustomerHistory } from '../customers/customer-history.js';
import { CustomerProfile } from '../customers/customer-profile.js';
import { CustomerNotes } from '../customers/customer-sections.js';
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
import { Responsible } from '../customers/responsible.js';
import { useCustomer, useUpdateCustomer } from '../customers/use-customer.js';
import { DealControls } from '../deals/deal-controls.js';
import { DealDetailsForm } from '../deals/deal-details-form.js';
import { DealHistory } from '../deals/deal-history.js';
import { CustomerFollowUps, FollowUpHistory } from '../follow-ups/customer-follow-ups.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import { amountText, NOTHING, STAGE_COLOR, tripDates } from '../deals/deal-text.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useDeal } from '../deals/use-deal.js';
import { formatDay } from '../format.js';
import { lazySection } from '../layout/section-boundary.js';
import { LeadView } from '../leads/lead-view.js';
import { STATUS_COLOR, tripLine } from '../leads/lead-text.js';
import { CustomerFavourites } from '../favourites/customer-favourites.js';
import { NewLeadDialog } from '../leads/new-lead-dialog.js';
import { priceText } from '../search/search-text.js';
import { CARD_TABS, type CardTab } from './crm-address.js';

/*
 * One card of a customer (stage 10, part 62; task 11, item 5): the same wherever it is opened —
 * from a row of the list, a card of the board, the queue, a conversation. Its head — who, the
 * contacts, the holder, the stage, what is done in one press — stays; the tabs share the rest.
 * It replaces the page of a customer, the page of a lead and the card of a deal.
 */

/** «Новая сделка», the merge: rarely opened, files of their own. */
const NewDealDialog = lazySection(() =>
  import('../deals/new-deal-dialog.js').then((module) => module.NewDealDialog),
);
const MergeCustomersDialog = lazySection(() =>
  import('../customers/merge-customers.js').then((module) => module.MergeCustomersDialog),
);

/** A column that takes the height left to it. */
const FILL = { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } as const;
/** A tab whose body scrolls by itself. */
const SCROLL = { flex: 1, minHeight: 0, overflowY: 'auto' } as const;

/** The deal the card shows: the open one, else the newest. */
export function currentDealOf(card: CustomerCard): string | null {
  return (card.deals.find((deal) => deal.closedAt === null) ?? card.deals[0])?.id ?? null;
}

/**
 * The conversations of the customer: one — as it is; several — a switch over them, one per
 * conversation, whatever the channel or the number it came to (task 1 adds a second number of
 * WhatsApp: its conversations come here as they are).
 */
function CustomerChats({ card, first }: { card: CustomerCard; first: string | null }) {
  const { t, common } = useDealsTranslation();
  const chats = card.conversations;
  const [chosen, setChosen] = useState(first ?? chats[0]?.id ?? null);
  if (chats.length === 0 || chosen === null) {
    return <Text c="dimmed">{t('crm.card.noChats')}</Text>;
  }
  if (chats.length === 1) {
    return <ConversationThread compact conversationId={chats[0]!.id} />;
  }
  const active = chats.some((chat) => chat.id === chosen) ? chosen : chats[0]!.id;
  return (
    <Tabs
      value={active}
      variant="pills"
      onChange={(value) => {
        if (value !== null) setChosen(value);
      }}
      style={FILL}
    >
      <Tabs.List mb="xs" aria-label={t('crm.card.chats')}>
        {chats.map((chat) => (
          <Tabs.Tab key={chat.id} value={chat.id}>
            {common(`conversations.channels.${chat.channel}`)}
            {/* The number of WhatsApp (stage 10, part 54). */}
            {chat.whatsappNumber !== null &&
              ` · ${common('conversations.number', { name: chat.whatsappNumber.name })}`}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {chats.map((chat) => (
        <Tabs.Panel key={chat.id} value={chat.id} style={FILL}>
          <ConversationThread compact conversationId={chat.id} />
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

/**
 * «Тур и заявки»: the leads of the current deal, newest first — the price, the status, the chosen
 * one; a lead opens in place with its recheck of the price, its status and fields. Under them the
 * favourite tours and the saved searches of the customer (task 8, stage 10, part 63).
 */
function TourTab({
  customerId,
  deal,
  lead,
  onLead,
}: {
  customerId: string;
  deal: DealCard | null;
  lead: string | null;
  onLead: (id: string | null) => void;
}) {
  const { t, common } = useDealsTranslation();
  if (lead !== null) return <LeadView id={lead} onClose={() => onLead(null)} />;
  const leads = deal?.leads ?? [];
  return (
    <Stack gap="xs">
      <Title order={5}>{t('crm.card.leads')}</Title>
      {leads.length === 0 ? (
        <Text c="dimmed">{t('crm.card.noLeads')}</Text>
      ) : (
        leads.map((item) => (
          <Paper key={item.id} withBorder p="xs">
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Stack gap={0} style={{ minWidth: 0 }}>
                <Anchor
                  component="button"
                  type="button"
                  size="sm"
                  fw={600}
                  ta="left"
                  onClick={() => onLead(item.id)}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {item.hotel === '' ? t('drawer.leadWithoutHotel') : item.hotel}
                </Anchor>
                {tripLine(item, common) !== '' && (
                  <Text size="xs" c="dimmed">
                    {tripLine(item, common)}
                  </Text>
                )}
                <Text size="sm">
                  {item.price === null
                    ? common('leads.prices.none')
                    : priceText(item.price, item.currency)}
                </Text>
              </Stack>
              <Group gap={6} justify="flex-end">
                {item.id === deal?.mainLeadId && (
                  <Badge variant="outline" color="gray">
                    {t('crm.card.chosen')}
                  </Badge>
                )}
                <Badge variant="light" color={STATUS_COLOR[item.status]}>
                  {common(`leads.statuses.${item.status}`)}
                </Badge>
              </Group>
            </Group>
          </Paper>
        ))
      )}
      <CustomerFavourites customerId={customerId} />
    </Stack>
  );
}

/** A past deal of the customer, its history and leads opened on demand. */
function PastDeal({ id }: { id: string }) {
  const { t, common } = useDealsTranslation();
  const deal = useDeal(id);
  if (deal.data === undefined) {
    return deal.isError ? (
      <Text size="sm" c="red" role="alert">
        {dealErrorMessage(deal.error, t, common)}
      </Text>
    ) : (
      <Loader size="sm" aria-label={common('app.loading')} />
    );
  }
  return (
    <Stack gap="xs">
      {deal.data.leads.map((lead) => (
        <Text key={lead.id} size="sm">
          {lead.hotel === '' ? t('drawer.leadWithoutHotel') : lead.hotel} ·{' '}
          {common(`leads.statuses.${lead.status}`)}
        </Text>
      ))}
      <DealHistory card={deal.data} />
    </Stack>
  );
}

/** «История»: the way of the current deal, the changes of the customer, the past deals. */
function HistoryTab({
  card,
  deal,
  erased,
}: {
  card: CustomerCard;
  deal: DealCard | null;
  erased: boolean;
}) {
  const { t, common } = useDealsTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const past = card.deals.filter((item) => item.id !== deal?.id);
  return (
    <Stack gap="lg">
      {deal !== null && (
        <Stack gap="xs">
          <Title order={5}>{t('crm.card.current')}</Title>
          <DealHistory card={deal} />
        </Stack>
      )}
      {!erased && (
        <Stack gap="xs">
          <Title order={5}>{t('crm.card.changes')}</Title>
          <CustomerHistory card={card} />
        </Stack>
      )}
      {/* Stage 10, part 107: who set, moved, did which follow-up. */}
      <Stack gap="xs">
        <Title order={5}>{common('followUps.history.title')}</Title>
        <FollowUpHistory customerId={card.customer.id} />
      </Stack>
      <Stack gap="xs">
        <Title order={5}>{t('crm.card.past')}</Title>
        {past.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('crm.card.noPast')}
          </Text>
        ) : (
          past.map((item) => (
            <Paper key={item.id} withBorder p="xs">
              <UnstyledButton
                w="100%"
                aria-expanded={open === item.id}
                onClick={() => setOpen(open === item.id ? null : item.id)}
              >
                <Group justify="space-between" wrap="wrap" gap="xs">
                  <Stack gap={0} style={{ minWidth: 0, flex: '1 1 12rem' }}>
                    <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                      {item.destination ?? t(`stages.${item.stage}`)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {tripDates(item)}
                      {item.closedAt === null ? '' : ` · ${formatDay(item.closedAt.slice(0, 10))}`}
                    </Text>
                  </Stack>
                  <Group gap={6}>
                    {amountText(item) !== NOTHING && <Text size="sm">{amountText(item)}</Text>}
                    <Badge variant="light" color={STAGE_COLOR[item.stage]}>
                      {t(`stages.${item.stage}`)}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {open === item.id ? t('crm.card.hide') : t('crm.card.show')}
                    </Text>
                  </Group>
                </Group>
              </UnstyledButton>
              {open === item.id && (
                <Box mt="xs">
                  <PastDeal id={item.id} />
                </Box>
              )}
            </Paper>
          ))
        )}
      </Stack>
    </Stack>
  );
}

export interface CustomerPanelProps {
  customerId: string;
  tab: CardTab;
  onTab: (tab: CardTab) => void;
  /** The lead open in «Тур и заявки»; null — the list. */
  lead: string | null;
  onLead: (id: string | null) => void;
  /** The record was merged into another: its address goes on to the one that stayed. */
  onMoved: (customerId: string) => void;
  /** Beside a conversation: its own thread is the chat, so the card has no «Чат». */
  besideChat?: string;
  /** The conversation the chat opens first. */
  firstChat?: string | null;
}

/** The body of the card: in the drawer over the list, or beside a conversation. */
export function CustomerPanel({
  customerId,
  tab: asked,
  onTab,
  lead,
  onLead,
  onMoved,
  besideChat,
  firstChat = null,
}: CustomerPanelProps) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const customer = useCustomer(customerId);
  const card = customer.data;
  const dealId = card === undefined ? null : currentDealOf(card);
  const deal = useDeal(dealId ?? '');
  const archive = useUpdateCustomer(customerId);
  const [creatingLead, setCreatingLead] = useState(false);
  const [creatingDeal, setCreatingDeal] = useState(false);
  const [merging, setMerging] = useState(false);
  const [merged, setMerged] = useState(false);
  // «Не клиент» (stage 10, part 106): its window.
  const [marking, setMarking] = useState(false);
  // A follow-up of the calendar (stage 10, part 107): its window.
  const [following, setFollowing] = useState(false);
  const tabs = CARD_TABS.filter((item) => besideChat === undefined || item !== 'chat');
  const tab: CardTab = tabs.includes(asked) ? asked : tabs[0]!;
  const movedTo = card !== undefined && card.customer.id !== customerId ? card.customer.id : null;
  useEffect(() => {
    if (movedTo !== null) onMoved(movedTo);
  }, [movedTo, onMoved]);

  if (card === undefined) {
    return customer.isError ? (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {isApiRequestError(customer.error, CustomerErrorCode.notFound)
            ? t('crm.card.notFound')
            : errorMessage(customer.error, common)}
        </Alert>
        <Button onClick={() => void customer.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    ) : (
      <Center py="xl">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  if (movedTo !== null) return null;
  const dealCard = dealId === null ? null : (deal.data ?? null);
  const title = customerTitle(card.customer, common);
  const erased = card.customer.erasedAt !== null;
  const openDeal = card.deals.find((item) => item.closedAt === null) ?? null;
  const latestChat = card.conversations[0];
  // «Не клиент» (stage 10, part 106): no deal and no lead for such a contact.
  const mark = card.notCustomer ?? null;

  return (
    <Box style={FILL} data-customer-card={card.customer.id}>
      <Stack gap="sm" style={{ flex: '0 0 auto' }}>
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Group gap="sm" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
            <Avatar
              src={card.customer.avatarUrl}
              alt={common('conversations.customer.avatar')}
              size={40}
              radius="xl"
            />
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Title order={3} style={{ overflowWrap: 'anywhere' }}>
                {title}
              </Title>
              {card.customer.phone !== null && title !== formatPhoneNumber(card.customer.phone) && (
                <Text size="sm" c="dimmed">
                  {formatPhoneNumber(card.customer.phone)}
                </Text>
              )}
              {card.customer.whatsappName !== null && card.customer.whatsappName !== title && (
                <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                  {common('conversations.customer.whatsappName', {
                    name: card.customer.whatsappName,
                  })}
                </Text>
              )}
              {card.instagram !== null && (
                <Text size="xs" c="dimmed">
                  @{card.instagram}
                </Text>
              )}
              <Group gap={4} mt={2}>
                {card.conversations.map((chat) => (
                  <Badge key={chat.id} size="sm" variant="outline" color="gray">
                    {common(`conversations.channels.${chat.channel}`)}
                    {chat.whatsappNumber !== null &&
                      ` · ${common('conversations.number', { name: chat.whatsappNumber.name })}`}
                  </Badge>
                ))}
                {card.archivedAt !== null && (
                  <Badge size="sm" color="yellow" variant="light">
                    {t('crm.archived')}
                  </Badge>
                )}
                {mark !== null && (
                  <Badge size="sm" color="gray" variant="filled">
                    {common('notCustomer.badge', {
                      kind: common(`notCustomer.kinds.${mark.kind}`),
                    })}
                  </Badge>
                )}
              </Group>
            </Stack>
          </Group>
          {!erased && (
            <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
              <ActionIcon
                variant="default"
                size={32}
                aria-label={
                  card.archivedAt === null ? t('customer.archive.put') : t('customer.archive.back')
                }
                title={
                  card.archivedAt === null ? t('customer.archive.put') : t('customer.archive.back')
                }
                loading={archive.isPending}
                onClick={() => archive.mutate({ archived: card.archivedAt === null })}
              >
                {card.archivedAt === null ? (
                  <IconArchive size={16} aria-hidden />
                ) : (
                  <IconArchiveOff size={16} aria-hidden />
                )}
              </ActionIcon>
              {me.data?.role === 'admin' && (
                <Menu position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="default" size={32} aria-label={common('ui.more')}>
                      <IconDots size={16} aria-hidden />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item
                      leftSection={<IconArrowMerge size={16} aria-hidden />}
                      onClick={() => setMerging(true)}
                    >
                      {t('customer.merge.open')}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              )}
            </Group>
          )}
        </Group>
        {merged && <Alert color="green">{t('customer.merge.done')}</Alert>}
        {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
        {!erased && mark !== null && (
          <NotCustomerNotice
            customerId={card.customer.id}
            kind={mark.kind}
            note={mark.note}
            by={mark.by?.name ?? null}
            at={mark.at}
          />
        )}
        {erased && card.source !== null && (
          <Text size="sm">
            {t('customer.profile.source')}: {t(`sources.${card.source}`)}
          </Text>
        )}
        {archive.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(archive.error, t, common)}
          </Alert>
        )}
        {dealCard !== null ? (
          <DealControls card={dealCard} />
        ) : (
          !erased && <Responsible customerId={card.customer.id} holder={card.assignedManager} />
        )}
        {dealId !== null && deal.isError && (
          <Alert color="red" role="alert">
            {dealErrorMessage(deal.error, t, common)}
          </Alert>
        )}
        {!erased && (
          <Group gap="xs" wrap="wrap" role="group" aria-label={t('crm.card.actions')}>
            <Button
              size="xs"
              variant="light"
              component={Link}
              to={`/search?customer=${encodeURIComponent(card.customer.id)}`}
              leftSection={<IconSearch size={14} aria-hidden />}
            >
              {t('crm.card.search')}
            </Button>
            {mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconFileText size={14} aria-hidden />}
                onClick={() => setCreatingLead(true)}
              >
                {t('crm.card.newLead')}
              </Button>
            )}
            {mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBellPlus size={14} aria-hidden />}
                onClick={() => setFollowing(true)}
              >
                {common('followUps.mark')}
              </Button>
            )}
            {openDeal === null && mark === null && (
              <Button
                size="xs"
                variant="light"
                leftSection={<IconBriefcase size={14} aria-hidden />}
                onClick={() => setCreatingDeal(true)}
              >
                {t('newDeal.open')}
              </Button>
            )}
            {latestChat !== undefined && besideChat === undefined && (
              <Button
                size="xs"
                variant="subtle"
                component={Link}
                to={`/conversations/${latestChat.id}`}
                leftSection={<IconMessages size={14} aria-hidden />}
              >
                {t('crm.card.openChat')}
              </Button>
            )}
            {mark === null && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconUserOff size={14} aria-hidden />}
                onClick={() => setMarking(true)}
              >
                {common('notCustomer.open')}
              </Button>
            )}
          </Group>
        )}
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => {
          const next = CARD_TABS.find((item) => item === value);
          if (next !== undefined) onTab(next);
        }}
        mt="sm"
        style={FILL}
      >
        <Tabs.List style={{ flex: '0 0 auto' }}>
          {tabs.map((item) => (
            <Tabs.Tab key={item} value={item}>
              {t(`crm.card.tabs.${item}`)}
              {item === 'tour' && (dealCard?.leads.length ?? 0) > 0
                ? ` · ${dealCard?.leads.length}`
                : ''}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {besideChat === undefined && (
          <Tabs.Panel value="chat" pt="xs" style={FILL}>
            {erased ? (
              <Alert color="gray">{common('conversations.customer.erase.done')}</Alert>
            ) : (
              <CustomerChats card={card} first={firstChat ?? dealCard?.conversationId ?? null} />
            )}
          </Tabs.Panel>
        )}
        <Tabs.Panel value="tour" pt="sm" style={SCROLL} data-scroll="tab">
          <TourTab customerId={card.customer.id} deal={dealCard} lead={lead} onLead={onLead} />
        </Tabs.Panel>
        <Tabs.Panel value="details" pt="sm" style={SCROLL} data-scroll="tab">
          <Stack gap="lg">
            {!erased && (
              <CustomerFollowUps
                customer={{ id: card.customer.id, title }}
                canAdd={mark === null}
              />
            )}
            {dealCard === null ? (
              <Text size="sm" c="dimmed">
                {t('crm.card.noDeal')}
              </Text>
            ) : (
              <Stack gap="sm">
                <Title order={5}>{t('crm.card.trip')}</Title>
                <DealDetailsForm card={dealCard} />
              </Stack>
            )}
            {!erased && (
              <Stack gap="sm">
                <Title order={5}>{t('crm.card.profile')}</Title>
                <CustomerProfile card={card} />
                <CustomerAiOffSwitch card={card} />
              </Stack>
            )}
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="notes" pt="sm" style={SCROLL} data-scroll="tab">
          {erased ? (
            <Alert color="gray">{common('conversations.customer.erase.done')}</Alert>
          ) : (
            <CustomerNotes card={card} />
          )}
        </Tabs.Panel>
        <Tabs.Panel value="history" pt="sm" style={SCROLL} data-scroll="tab">
          <HistoryTab card={card} deal={dealCard} erased={erased} />
        </Tabs.Panel>
      </Tabs>
      {creatingLead && (
        <NewLeadDialog
          opened
          owner={openDeal === null ? { customerId: card.customer.id } : { dealId: openDeal.id }}
          dealStage={openDeal?.stage ?? null}
          onClose={() => setCreatingLead(false)}
          onCreated={(leadId) => {
            setCreatingLead(false);
            onTab('tour');
            onLead(leadId);
          }}
        />
      )}
      {creatingDeal && (
        <Suspense fallback={null}>
          <NewDealDialog
            opened
            onClose={() => setCreatingDeal(false)}
            customer={{
              id: card.customer.id,
              title,
              openDealId: openDeal?.id ?? null,
            }}
            onOpened={() => setCreatingDeal(false)}
          />
        </Suspense>
      )}
      {merging && (
        <Suspense fallback={null}>
          <MergeCustomersDialog
            survivorId={card.customer.id}
            onClose={() => setMerging(false)}
            onMerged={() => setMerged(true)}
          />
        </Suspense>
      )}
      {marking && (
        <NotCustomerDialog customerId={card.customer.id} onClose={() => setMarking(false)} />
      )}
      {following && (
        <FollowUpDialog
          customer={{ id: card.customer.id, title }}
          onClose={() => setFollowing(false)}
        />
      )}
    </Box>
  );
}

/**
 * The card as a drawer over the list: 760 px wide, the whole window on a narrower one than
 * 1100 px (a phone too). Only the × closes it: Esc would close an inner dialog with it, and a click
 * beside it would take the reply being typed.
 */
export function CustomerDrawer({
  customerId,
  onClose,
  ...panel
}: Omit<CustomerPanelProps, 'customerId'> & { customerId: string | null; onClose: () => void }) {
  const { t } = useDealsTranslation();
  const narrow = useMediaQuery('(max-width: 1100px)');
  return (
    <Drawer
      opened={customerId !== null}
      onClose={onClose}
      position="right"
      size={narrow === true ? '100%' : 760}
      title={t('crm.card.title')}
      closeOnEscape={false}
      closeOnClickOutside={false}
      closeButtonProps={{ 'aria-label': t('crm.card.close') }}
      styles={{
        content: { display: 'flex', flexDirection: 'column' },
        body: { ...FILL, paddingBottom: 'var(--mantine-spacing-sm)' },
      }}
    >
      {customerId !== null && <CustomerPanel key={customerId} customerId={customerId} {...panel} />}
    </Drawer>
  );
}
