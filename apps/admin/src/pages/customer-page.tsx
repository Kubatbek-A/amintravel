import { CustomerErrorCode, formatPhoneNumber, type CustomerCard } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Avatar,
  Button,
  Center,
  Grid,
  Group,
  Loader,
  Menu,
  Paper,
  Stack,
  Tabs,
  Text,
  Title,
  useMatches,
} from '@mantine/core';
import {
  IconArchive,
  IconArchiveOff,
  IconArrowMerge,
  IconBriefcase,
  IconDots,
  IconFileText,
  IconMessages,
  IconSearch,
} from '@tabler/icons-react';
import { type MouseEvent, Suspense, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { useCurrentManager } from '../auth/session.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerAiOffSwitch } from '../customers/customer-ai-off.js';
import { Responsible } from '../customers/responsible.js';
import { CustomerHistory } from '../customers/customer-history.js';
import { CustomerProfile } from '../customers/customer-profile.js';
import {
  CustomerConversations,
  CustomerDeals,
  CustomerNotes,
} from '../customers/customer-sections.js';
import { useCustomer, useUpdateCustomer } from '../customers/use-customer.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { formatDay } from '../format.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';
import { Page } from '../ui/page.js';

/** The window of a merge: rarely opened, a file of its own. */
const MergeCustomersDialog = lazySection(() =>
  import('../customers/merge-customers.js').then((module) => module.MergeCustomersDialog),
);

/** «Новая сделка» (stage 10, part 46): rarely opened, a file of its own. */
const NewDealDialog = lazySection(() =>
  import('../deals/new-deal-dialog.js').then((module) => module.NewDealDialog),
);

/** «Новая заявка» (stage 10, part 46): a file of its own. */
const NewLeadDialog = lazySection(() =>
  import('../leads/new-lead-dialog.js').then((module) => module.NewLeadDialog),
);

/** The card of a deal: the conversation with it is heavy, a file of its own. */
const DealDrawer = lazySection(() =>
  import('../deals/deal-drawer.js').then((module) => module.DealDrawer),
);

function Profile({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const { customer } = card;
  const title = customerTitle(customer, common);
  const erased = customer.erasedAt !== null;
  return (
    <Group align="flex-start" wrap="nowrap">
      <Avatar
        src={customer.avatarUrl}
        alt={common('conversations.customer.avatar')}
        size={48}
        radius="xl"
      />
      <Stack gap={4} style={{ minWidth: 0 }}>
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {title}
        </Title>
        {customer.phone !== null && title !== formatPhoneNumber(customer.phone) && (
          <Text c="dimmed">{formatPhoneNumber(customer.phone)}</Text>
        )}
        {customer.whatsappName !== null && customer.whatsappName !== title && (
          <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
            {common('conversations.customer.whatsappName', { name: customer.whatsappName })}
          </Text>
        )}
        {erased && card.source !== null && (
          <Text size="sm">
            {t('customer.profile.source')}: {t(`sources.${card.source}`)}
          </Text>
        )}
      </Stack>
    </Group>
  );
}

/** The tabs of the right column; the first is the default and stays out of the address. */
const TABS = ['conversations', 'deals', 'notes', 'history'] as const;
type CustomerTab = (typeof TABS)[number];

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6): on the left the
 * profile — the name and the number, the source, the tags —, on the right the conversations, the
 * deals and the notes as tabs (`?ctab=`); from 1200 px side by side, under each other on a narrower
 * window (stage 9, part 2). «Объединить» is in the menu «⋯» of an administrator. The link back
 * goes where the manager came from, «Сделки» otherwise. `?deal=<id>` opens the card of a deal
 * beside it. A file of its own. An erased customer: the accounts only.
 */
export function CustomerPage() {
  const { t, common } = useDealsTranslation();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const customer = useCustomer(id);
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const tab: CustomerTab = TABS.find((item) => item === params.get('ctab')) ?? 'conversations';
  // The card's file is asked for the first time a deal is chosen; then it stays, closes and opens.
  const [drawerWanted, setDrawerWanted] = useState(selected !== null);
  if (selected !== null && !drawerWanted) setDrawerWanted(true);
  const me = useCurrentManager();
  const [merging, setMerging] = useState(false);
  const [merged, setMerged] = useState(false);
  const archive = useUpdateCustomer(id);
  const [creatingDeal, setCreatingDeal] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const wide = useMatches({ base: false, lg: true });

  // Where the manager came from: the browser's history, when this tab has one.
  const back = {
    to: '/deals',
    label: t('customer.back'),
    onClick: (event: MouseEvent) => {
      const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      if (index > 0) {
        event.preventDefault();
        void navigate(-1);
      }
    },
  };

  if (customer.data === undefined) {
    return (
      <Page title={t('customer.title')} back={back}>
        {customer.isError ? (
          <Stack align="flex-start">
            <Alert color="red" role="alert">
              {isApiRequestError(customer.error, CustomerErrorCode.notFound)
                ? t('customer.notFound')
                : errorMessage(customer.error, common)}
            </Alert>
            <Button onClick={() => void customer.refetch()}>{common('errors.retry')}</Button>
          </Stack>
        ) : (
          <Center py="xl">
            <Loader aria-label={common('app.loading')} />
          </Center>
        )}
      </Page>
    );
  }

  const card = customer.data;
  // A record merged into another: its address goes on to the one that stayed (part 9).
  if (card.customer.id !== id) {
    return <Navigate replace to={`/customers/${card.customer.id}`} />;
  }
  const erased = card.customer.erasedAt !== null;
  // The conversation the customer wrote to last: the card lists them so, newest first.
  const latestChat = card.conversations[0];
  const chooseTab = (value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === 'conversations') next.delete('ctab');
    else next.set('ctab', value);
    setParams(next, { replace: true });
  };

  const profile = (
    <Stack gap="md">
      {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
      {!erased && card.archivedAt !== null && (
        <Alert color="yellow">
          {t('customer.archive.banner', { date: formatDay(card.archivedAt.slice(0, 10)) })}
        </Alert>
      )}
      {archive.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(archive.error, t, common)}
        </Alert>
      )}
      {!erased && (
        <Paper withBorder p="md">
          <CustomerProfile card={card} />
        </Paper>
      )}
      {!erased && (
        <Paper withBorder p="md">
          <Responsible customerId={card.customer.id} holder={card.assignedManager} />
        </Paper>
      )}
      {!erased && (
        <Paper withBorder p="md">
          <CustomerAiOffSwitch card={card} />
        </Paper>
      )}
    </Stack>
  );
  const sections = (
    <Tabs value={tab} onChange={chooseTab}>
      <Tabs.List mb="sm">
        <Tabs.Tab value="conversations">
          {t('customer.tabs.conversations', { count: card.conversations.length })}
        </Tabs.Tab>
        <Tabs.Tab value="deals">{t('customer.tabs.deals', { count: card.deals.length })}</Tabs.Tab>
        {!erased && (
          <Tabs.Tab value="notes">
            {t('customer.tabs.notes', { count: card.notes.length })}
          </Tabs.Tab>
        )}
        {!erased && (
          <Tabs.Tab value="history">
            {t('customer.history.tab', { count: card.changes.length })}
          </Tabs.Tab>
        )}
      </Tabs.List>
      <Tabs.Panel value="conversations">
        <CustomerConversations card={card} />
      </Tabs.Panel>
      <Tabs.Panel value="deals">
        <CustomerDeals card={card} />
      </Tabs.Panel>
      {!erased && (
        <Tabs.Panel value="notes">
          <CustomerNotes card={card} />
        </Tabs.Panel>
      )}
      {!erased && (
        <Tabs.Panel value="history">
          <CustomerHistory card={card} />
        </Tabs.Panel>
      )}
    </Tabs>
  );

  return (
    <Page
      back={back}
      title={<Profile card={card} />}
      actions={
        erased ? undefined : (
          <>
            <Button
              variant="default"
              leftSection={
                card.archivedAt === null ? (
                  <IconArchive size={16} aria-hidden />
                ) : (
                  <IconArchiveOff size={16} aria-hidden />
                )
              }
              loading={archive.isPending}
              onClick={() => archive.mutate({ archived: card.archivedAt === null })}
            >
              {card.archivedAt === null ? t('customer.archive.put') : t('customer.archive.back')}
            </Button>
            {me.data?.role === 'admin' && (
              <Menu position="bottom-end">
                <Menu.Target>
                  <ActionIcon variant="default" size={36} aria-label={common('ui.more')}>
                    <IconDots size={18} aria-hidden />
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
          </>
        )
      }
    >
      {merged && <Alert color="green">{t('customer.merge.done')}</Alert>}
      {!erased && (
        <Group gap="xs" wrap="wrap" role="group" aria-label={t('customer.actions.title')}>
          {latestChat !== undefined && (
            <Button
              component={Link}
              to={`/conversations/${latestChat.id}`}
              variant="light"
              leftSection={<IconMessages size={16} aria-hidden />}
            >
              {t('customer.actions.conversation')}
            </Button>
          )}
          <Button
            variant="light"
            leftSection={<IconBriefcase size={16} aria-hidden />}
            onClick={() => setCreatingDeal(true)}
          >
            {t('newDeal.open')}
          </Button>
          <Button
            variant="light"
            leftSection={<IconFileText size={16} aria-hidden />}
            onClick={() => setCreatingLead(true)}
          >
            {common('leads.create.open')}
          </Button>
          <Button
            component={Link}
            to={`/search?customer=${encodeURIComponent(card.customer.id)}`}
            variant="light"
            leftSection={<IconSearch size={16} aria-hidden />}
          >
            {t('customer.actions.search')}
          </Button>
        </Group>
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
      {wide ? (
        <Grid gap="lg" align="flex-start">
          <Grid.Col span={5}>{profile}</Grid.Col>
          <Grid.Col span={7}>{sections}</Grid.Col>
        </Grid>
      ) : (
        <Stack gap="lg">
          {profile}
          {sections}
        </Stack>
      )}
      {creatingLead && (
        <Suspense fallback={null}>
          <NewLeadDialog
            opened
            owner={{ customerId: card.customer.id }}
            dealStage={card.deals.find((deal) => deal.closedAt === null)?.stage ?? null}
            onClose={() => setCreatingLead(false)}
            onCreated={(leadId) => void navigate(`/leads/${leadId}`)}
          />
        </Suspense>
      )}
      {creatingDeal && (
        <Suspense fallback={null}>
          <NewDealDialog
            opened
            onClose={() => setCreatingDeal(false)}
            customer={{
              id: card.customer.id,
              title: customerTitle(card.customer, common),
              openDealId: card.deals.find((deal) => deal.closedAt === null)?.id ?? null,
            }}
            onOpened={(dealId) => {
              setCreatingDeal(false);
              const next = new URLSearchParams(params);
              next.set('deal', dealId);
              setParams(next, { replace: true });
            }}
          />
        </Suspense>
      )}
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer
            id={selected}
            onClose={() => {
              const next = new URLSearchParams(params);
              next.delete('deal');
              next.delete('tab');
              // In place: «Назад» of the card goes where the manager came from, not to this deal.
              setParams(next, { replace: true });
            }}
          />
        </Suspense>
      )}
    </Page>
  );
}
