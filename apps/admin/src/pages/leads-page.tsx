import { formatPhoneNumber, LEAD_STATUSES, type LeadStatus } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Loader,
  NativeSelect,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay } from '../format.js';
import { priceLine, STATUS_COLOR } from '../leads/lead-text.js';
import { useLeads } from '../leads/use-leads.js';

const ALL = 'all';

/**
 * The «Заявки» section (spec, section 9; stage 4, part 5): the queue of the leads, newest first,
 * all or of one status, page by page — who, which tour, the price as found and as rechecked, the
 * status and who holds it. Every signed-in manager sees every lead (the owner's answer 4); the
 * card of one opens from the customer's name. The list keeps itself up to date (`lead.*`).
 */
export function LeadsPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<LeadStatus>();
  const leads = useLeads(status);

  let list: ReactNode;
  if (leads.data === undefined && !leads.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (leads.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(leads.error, t)}
        </Alert>
        <Button onClick={() => void leads.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = leads.data.pages.flatMap((page) => page.leads);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t(status === undefined ? 'leads.empty' : 'leads.emptyStatus')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={860} w="100%">
            <Table striped aria-label={t('leads.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('leads.columns.createdAt')}</Table.Th>
                  <Table.Th>{t('leads.columns.customer')}</Table.Th>
                  <Table.Th>{t('leads.columns.tour')}</Table.Th>
                  <Table.Th>{t('leads.columns.price')}</Table.Th>
                  <Table.Th>{t('leads.columns.status')}</Table.Th>
                  <Table.Th>{t('leads.columns.assigned')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((lead) => (
                  <Table.Tr key={lead.id}>
                    <Table.Td>{formatDateTime(lead.createdAt)}</Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/leads/${lead.id}`}>
                        {lead.customerName}
                      </Anchor>
                      {lead.phone !== null && (
                        <Text size="xs" c="dimmed">
                          {formatPhoneNumber(lead.phone)}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{lead.hotel}</Text>
                      <Text size="xs" c="dimmed">
                        {t('leads.tourLine', {
                          resort: lead.resort,
                          date: formatDay(lead.checkIn),
                          nights: lead.nights,
                        })}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{priceLine(lead, t)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={STATUS_COLOR[lead.status]}>
                        {t(`leads.statuses.${lead.status}`)}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{lead.assignedManager?.name ?? t('leads.nobody')}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {leads.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(leads.error, t)}
            </Alert>
          )}
          {leads.hasNextPage && (
            <Button
              variant="default"
              loading={leads.isFetchingNextPage}
              onClick={() => void leads.fetchNextPage()}
            >
              {t('leads.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('leads.title')}</Title>
        <Text c="dimmed">{t('leads.intro')}</Text>
      </Stack>
      <NativeSelect
        label={t('leads.filter')}
        maw={280}
        data={[
          { value: ALL, label: t('leads.all') },
          ...LEAD_STATUSES.map((value) => ({ value, label: t(`leads.statuses.${value}`) })),
        ]}
        value={status ?? ALL}
        onChange={(event) =>
          setStatus(LEAD_STATUSES.find((value) => value === event.currentTarget.value))
        }
      />
      {list}
    </Stack>
  );
}
