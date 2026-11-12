import { CustomerErrorCode, formatPhoneNumber, type CustomerCard } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { Suspense, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { useCurrentManager } from '../auth/session.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerNameEditor } from '../conversations/customer-name.js';
import { CustomerProfileForm } from '../customers/customer-profile-form.js';
import {
  CustomerConversations,
  CustomerDeals,
  CustomerNotes,
} from '../customers/customer-sections.js';
import { useCustomer } from '../customers/use-customer.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';

/** The window of a merge: rarely opened, a file of its own. */
const MergeCustomersDialog = lazySection(() =>
  import('../customers/merge-customers.js').then((module) => module.MergeCustomersDialog),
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
        size="lg"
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
        {!erased && (
          <CustomerNameEditor conversationId={card.conversations[0]?.id} customer={customer} />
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

/**
 * The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6): the name and the
 * number, the source, the tags, the notes, every conversation and every deal; `?deal=<id>` opens
 * the card of a deal beside it. A file of its own. An erased customer: the accounts only.
 */
export function CustomerPage() {
  const { t, common } = useDealsTranslation();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const customer = useCustomer(id);
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  // The card's file is asked for the first time a deal is chosen; then it stays, closes and opens.
  const [drawerWanted, setDrawerWanted] = useState(selected !== null);
  if (selected !== null && !drawerWanted) setDrawerWanted(true);
  const me = useCurrentManager();
  const [merging, setMerging] = useState(false);
  const [merged, setMerged] = useState(false);

  const back = (
    <Anchor component={Link} to="/deals" size="sm">
      {t('customer.back')}
    </Anchor>
  );

  if (customer.data === undefined && !customer.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  if (customer.data === undefined) {
    return (
      <Stack align="flex-start">
        {back}
        <Alert color="red" role="alert">
          {isApiRequestError(customer.error, CustomerErrorCode.notFound)
            ? t('customer.notFound')
            : errorMessage(customer.error, common)}
        </Alert>
        <Button onClick={() => void customer.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  }

  const card = customer.data;
  // A record merged into another: its address goes on to the one that stayed (part 9).
  if (card.customer.id !== id) {
    return <Navigate replace to={`/customers/${card.customer.id}`} />;
  }
  const erased = card.customer.erasedAt !== null;
  return (
    <Stack>
      {back}
      <Profile card={card} />
      {merged && <Alert color="green">{t('customer.merge.done')}</Alert>}
      {!erased && me.data?.role === 'admin' && (
        <Group>
          <Button variant="default" size="compact-sm" onClick={() => setMerging(true)}>
            {t('customer.merge.open')}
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
      {erased && <Alert color="gray">{t('customer.erased')}</Alert>}
      {!erased && <CustomerProfileForm card={card} />}
      {!erased && <CustomerNotes card={card} />}
      <CustomerConversations card={card} />
      <CustomerDeals card={card} />
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer
            id={selected}
            onClose={() => {
              const next = new URLSearchParams(params);
              next.delete('deal');
              next.delete('tab');
              setParams(next);
            }}
          />
        </Suspense>
      )}
    </Stack>
  );
}
