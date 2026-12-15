import {
  FOLLOW_UP_NOTE_MAX,
  FOLLOW_UP_REASONS,
  type FollowUpReason,
  type FollowUpRow,
  type FollowUpUpdateInput,
  followUpToday,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { customerTitle } from '../conversations/conversation-text.js';
import { CustomerPicker } from '../deals/new-deal-dialog.js';
import { useAssignees } from '../deals/use-deals.js';
import { followUpErrorMessage, QUICK_DAYS, quickDay, shortDay } from './follow-up-text.js';
import { useFollowUpActions } from './use-follow-ups.js';

/**
 * A new follow-up or a change of one (stage 10, part 107 — the owner: «чтобы менеджер мог тоже сам
 * это добавлять»): the customer (found by a name or a number, when not given), the day — with
 * «Завтра», «Через 3 дня», «Через неделю», «В понедельник» — a time if any, why, a few words, who
 * writes (the customer's holder by default, or the manager who sets it when nobody holds them).
 */
export function FollowUpDialog({
  customer,
  followUp,
  onClose,
}: {
  /** The customer of a new one; none — the dialog asks for one. */
  customer?: { id: string; title: string };
  /** The follow-up to change; none — a new one. */
  followUp?: FollowUpRow;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const today = followUpToday();
  const actions = useFollowUpActions();
  const people = useAssignees().data?.managers ?? [];
  const [chosen, setChosen] = useState(
    customer ??
      (followUp === undefined
        ? undefined
        : { id: followUp.customer.id, title: customerTitle(followUp.customer, t) }),
  );
  const [dueOn, setDueOn] = useState(followUp?.dueOn ?? quickDay('tomorrow', today));
  const [dueTime, setDueTime] = useState(followUp?.dueTime ?? '');
  const [reason, setReason] = useState<FollowUpReason>(followUp?.reason ?? 'manager');
  const [note, setNote] = useState(followUp?.note ?? '');
  const [assignee, setAssignee] = useState(followUp?.assignee?.id ?? '');
  const words = note.trim();
  const tooLong = words.length > FOLLOW_UP_NOTE_MAX;
  const past = dueOn < today && dueOn !== followUp?.dueOn;
  const saving = followUp === undefined ? actions.create : actions.update;
  const valid = chosen !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(dueOn) && !past && !tooLong;

  const submit = () => {
    if (!valid) return;
    if (followUp === undefined) {
      actions.create.mutate(
        {
          customerId: chosen.id,
          dueOn,
          dueTime: dueTime === '' ? null : dueTime,
          reason,
          note: words === '' ? null : words,
          ...(assignee === '' ? {} : { assigneeId: assignee }),
        },
        { onSuccess: onClose },
      );
      return;
    }
    const body: FollowUpUpdateInput = {
      ...(dueOn === followUp.dueOn ? {} : { dueOn }),
      ...((dueTime === '' ? null : dueTime) === followUp.dueTime
        ? {}
        : { dueTime: dueTime === '' ? null : dueTime }),
      ...(reason === followUp.reason ? {} : { reason }),
      ...((words === '' ? null : words) === followUp.note
        ? {}
        : { note: words === '' ? null : words }),
      ...((assignee === '' ? null : assignee) === (followUp.assignee?.id ?? null)
        ? {}
        : { assigneeId: assignee === '' ? null : assignee }),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    actions.update.mutate({ id: followUp.id, body }, { onSuccess: onClose });
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={
        followUp === undefined ? t('followUps.dialog.addTitle') : t('followUps.dialog.editTitle')
      }
      centered
    >
      {chosen === undefined ? (
        <Stack gap="xs">
          <Text size="sm">{t('followUps.dialog.chooseCustomer')}</Text>
          <CustomerPicker
            onChoose={(picked) => setChosen({ id: picked.id, title: picked.title })}
          />
        </Stack>
      ) : (
        <Stack
          component="form"
          gap="sm"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Text size="sm" fw={600}>
            {t('followUps.dialog.customer')}: {chosen.title}
          </Text>
          <Group gap={4} wrap="wrap" role="group" aria-label={t('followUps.dialog.quick.label')}>
            {QUICK_DAYS.map((kind) => (
              <Button
                key={kind}
                size="compact-xs"
                variant={dueOn === quickDay(kind, today) ? 'filled' : 'light'}
                onClick={() => setDueOn(quickDay(kind, today))}
              >
                {t(`followUps.dialog.quick.${kind}`)}
              </Button>
            ))}
          </Group>
          <Group gap="xs" align="flex-start" wrap="wrap">
            <TextInput
              type="date"
              label={t('followUps.dialog.day')}
              value={dueOn}
              min={today}
              onChange={(event) => setDueOn(event.currentTarget.value)}
              error={past ? t('followUps.dialog.pastDay') : undefined}
              description={/^\d{4}-\d{2}-\d{2}$/.test(dueOn) ? shortDay(dueOn) : undefined}
              w={170}
            />
            <TextInput
              type="time"
              label={t('followUps.dialog.time')}
              description={t('followUps.dialog.timeHint')}
              value={dueTime}
              onChange={(event) => setDueTime(event.currentTarget.value)}
              w={130}
            />
          </Group>
          <NativeSelect
            label={t('followUps.dialog.reason')}
            value={reason}
            onChange={(event) =>
              setReason(
                FOLLOW_UP_REASONS.find((value) => value === event.currentTarget.value) ?? 'manager',
              )
            }
            data={FOLLOW_UP_REASONS.map((value) => ({
              value,
              label: t(`followUps.reasons.${value}`),
            }))}
          />
          <Textarea
            label={t('followUps.dialog.note')}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
            autosize
            minRows={2}
            error={
              tooLong ? t('followUps.dialog.noteTooLong', { max: FOLLOW_UP_NOTE_MAX }) : undefined
            }
          />
          <NativeSelect
            label={t('followUps.dialog.assignee')}
            value={assignee}
            onChange={(event) => setAssignee(event.currentTarget.value)}
            data={[
              {
                value: '',
                label:
                  followUp === undefined
                    ? t('followUps.dialog.assigneeDefault')
                    : t('followUps.dialog.assigneeHolder'),
              },
              ...people.map((person) => ({ value: person.id, label: person.name })),
            ]}
          />
          {saving.error && (
            <Alert color="red" role="alert">
              {followUpErrorMessage(saving.error, t)}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={onClose}>
              {t('followUps.dialog.cancel')}
            </Button>
            <Button type="submit" disabled={!valid} loading={saving.isPending}>
              {t('followUps.dialog.save')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
