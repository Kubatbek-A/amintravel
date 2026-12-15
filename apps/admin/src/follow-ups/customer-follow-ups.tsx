import type { FollowUpRow } from '@amin/contracts';
import { Anchor, Badge, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { IconBellPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime, formatDay } from '../format.js';
import { FollowUpActions } from './follow-up-actions.js';
import { FollowUpDialog } from './follow-up-dialog.js';
import { followUpErrorMessage, followUpLine, historyLine } from './follow-up-text.js';
import { useCustomerFollowUps } from './use-follow-ups.js';

/** The colour of the badge of a reason: the same in the calendar and the card. */
export const REASON_COLOR = {
  thinking: 'blue',
  will_write: 'teal',
  silent: 'orange',
  manager: 'grape',
} as const;

/** One follow-up of the card: why and since when, the day, the words, who writes, the actions. */
function Item({
  row,
  today,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  onEdit: (row: FollowUpRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap={6} wrap="wrap">
        <Badge variant="light" color={REASON_COLOR[row.reason]}>
          {t(`followUps.reasons.${row.reason}`)}
        </Badge>
        <Text size="sm" fw={500}>
          {formatDay(row.dueOn)}
        </Text>
      </Group>
      <Text size="sm">{followUpLine(row, today, t)}</Text>
      {row.note !== null && (
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          {row.note}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {t('followUps.holder', { name: row.holder?.name ?? t('followUps.nobody') })}
        {row.doneAt === null
          ? ''
          : ` · ${t('followUps.doneLine', {
              outcome: row.outcome === null ? '' : t(`followUps.outcomes.${row.outcome}`),
              time: formatDateTime(row.doneAt),
            })}`}
      </Text>
      <FollowUpActions row={row} today={today} onEdit={() => onEdit(row)} />
    </Paper>
  );
}

/**
 * «Отметки» of the card of a customer (stage 10, part 107): the open ones with what a manager does
 * with them, «Добавить», the done ones on demand.
 */
export function CustomerFollowUps({
  customer,
  canAdd,
}: {
  customer: { id: string; title: string };
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  const data = useCustomerFollowUps(customer.id);
  const [editing, setEditing] = useState<FollowUpRow | 'new' | null>(null);
  const [showDone, setShowDone] = useState(false);
  const body = data.data;
  return (
    <Stack gap="xs" role="region" aria-label={t('followUps.block')}>
      <Group justify="space-between">
        <Title order={5}>{t('followUps.block')}</Title>
        {canAdd && (
          <Button
            size="xs"
            variant="light"
            leftSection={<IconBellPlus size={14} aria-hidden />}
            onClick={() => setEditing('new')}
          >
            {t('followUps.add')}
          </Button>
        )}
      </Group>
      {body === undefined ? (
        data.isError ? (
          <Text size="sm" c="red" role="alert">
            {followUpErrorMessage(data.error, t)}
          </Text>
        ) : (
          <Loader size="sm" aria-label={t('app.loading')} />
        )
      ) : (
        <>
          {body.open.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('followUps.none')}
            </Text>
          ) : (
            body.open.map((row) => (
              <Item key={row.id} row={row} today={body.today} onEdit={setEditing} />
            ))
          )}
          {body.done.length > 0 && (
            <Anchor
              component="button"
              type="button"
              size="sm"
              onClick={() => setShowDone(!showDone)}
            >
              {showDone
                ? t('followUps.doneHide')
                : t('followUps.doneShow', { count: body.done.length })}
            </Anchor>
          )}
          {showDone &&
            body.done.map((row) => (
              <Item key={row.id} row={row} today={body.today} onEdit={setEditing} />
            ))}
        </>
      )}
      {editing !== null && (
        <FollowUpDialog
          customer={customer}
          followUp={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Stack>
  );
}

/** The history of the follow-ups of a customer: who set, moved, did, deleted which, and when. */
export function FollowUpHistory({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const data = useCustomerFollowUps(customerId);
  const history = data.data?.history ?? [];
  if (data.data === undefined) return null;
  return (
    <Stack gap={2}>
      {history.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('followUps.history.empty')}
        </Text>
      ) : (
        history.map((event) => (
          <Text key={event.id} size="sm">
            <Text span size="xs" c="dimmed">
              {formatDateTime(event.at)}
            </Text>{' '}
            {historyLine(event, t)}
          </Text>
        ))
      )}
    </Stack>
  );
}
