import { FOLLOW_UP_MANAGER_OUTCOMES, type FollowUpRow } from '@amin/contracts';
import { Button, Group, Menu, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { SilentButton } from '../crm/crm-list.js';
import { followUpErrorMessage, shiftedDay } from './follow-up-text.js';
import { useFollowUpActions } from './use-follow-ups.js';

/** The stages a deal closes from by «Молчит — закрыть»: not a booking, not paid, not on the trip. */
const SILENT_CLOSES = new Set(['new_contact', 'discovery', 'offers_shown', 'tour_chosen', 'lead']);

/**
 * What a manager does with one follow-up (stage 10, part 107): «Написать» (the conversation),
 * «Перенести» (+1 день, +3 дня, a day of one's own), «Готово» with its outcome, «Изменить»,
 * «Удалить» a wrong one (asked once more), and «Молчит — закрыть» of the deal, as in «Нужно
 * действие». What the manager may not do is not offered.
 */
export function FollowUpActions({
  row,
  today,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  /** Opens the dialog of the change (a day of one's own too). */
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const actions = useFollowUpActions();
  const [deleting, setDeleting] = useState(false);
  const open = row.doneAt === null;
  const busy = actions.update.isPending || actions.done.isPending || actions.remove.isPending;
  const error = actions.update.error ?? actions.done.error ?? actions.remove.error;
  const move = (days: number) =>
    actions.update.mutate({ id: row.id, body: { dueOn: shiftedDay(row.dueOn, today, days) } });
  const silent =
    open &&
    row.reason === 'silent' &&
    row.deal !== null &&
    row.deal.closedAt === null &&
    SILENT_CLOSES.has(row.deal.stage);
  return (
    <Group gap={4} wrap="wrap" onClick={(event) => event.stopPropagation()}>
      {row.conversationId !== null && (
        <Button
          size="compact-xs"
          variant="light"
          component={Link}
          to={`/conversations/${row.conversationId}`}
        >
          {t('followUps.write')}
        </Button>
      )}
      {open && row.canChange && (
        <Menu position="bottom-start">
          <Menu.Target>
            <Button size="compact-xs" variant="light" color="gray" disabled={busy}>
              {t('followUps.move')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item onClick={() => move(1)}>{t('followUps.moves.plus1')}</Menu.Item>
            <Menu.Item onClick={() => move(3)}>{t('followUps.moves.plus3')}</Menu.Item>
            <Menu.Item onClick={onEdit}>{t('followUps.moves.pick')}</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
      {open && row.canChange && (
        <Menu position="bottom-start">
          <Menu.Target>
            <Button size="compact-xs" variant="light" color="green" disabled={busy}>
              {t('followUps.done')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {FOLLOW_UP_MANAGER_OUTCOMES.map((outcome) => (
              <Menu.Item key={outcome} onClick={() => actions.done.mutate({ id: row.id, outcome })}>
                {t(`followUps.outcomes.${outcome}`)}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
      {open && row.canChange && (
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onEdit}>
          {t('followUps.edit')}
        </Button>
      )}
      {row.canDelete &&
        (deleting ? (
          <>
            <Text size="xs">{t('followUps.removeAsk')}</Text>
            <Button
              size="compact-xs"
              variant="light"
              color="red"
              loading={actions.remove.isPending}
              onClick={() => actions.remove.mutate(row.id)}
            >
              {t('followUps.removeYes')}
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => setDeleting(false)}
            >
              {t('followUps.removeNo')}
            </Button>
          </>
        ) : (
          <Button size="compact-xs" variant="subtle" color="red" onClick={() => setDeleting(true)}>
            {t('followUps.remove')}
          </Button>
        ))}
      {silent && row.deal !== null && <SilentButton dealId={row.deal.id} />}
      {error && (
        <Text size="xs" c="red" role="alert">
          {followUpErrorMessage(error, t)}
        </Text>
      )}
    </Group>
  );
}
