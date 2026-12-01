import { CUSTOMER_NOTE_MAX, DEAL_STAGES, type DealSummary } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NativeSelect,
  Popover,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { IconDotsVertical } from '@tabler/icons-react';
import { useState } from 'react';
import { customerTitle } from '../conversations/conversation-text.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useAddDealNote, useUpdateDeal } from './use-deal.js';
import { useAssignees } from './use-deals.js';

/**
 * What a manager does with a deal from its row (stage 10, part 46; task 3, item 7) without opening
 * the card: the stage (any open one, both ways — the closing with a reason is the card's), the
 * manager, a note. Each is saved at once; the list follows `deal.updated`. A stage the card asks
 * more for (the date payment is due, a paid lead) is the card's too: those stages open it.
 */
export function DealQuickActions({
  deal,
  onOpen,
}: {
  deal: DealSummary;
  /** Opens the card of the deal, for what the row does not do. */
  onOpen: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const [opened, setOpened] = useState(false);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);
  const update = useUpdateDeal(deal.id);
  const addNote = useAddDealNote(deal.id);
  const assignees = useAssignees();
  const closed = deal.closedAt !== null;
  const erased = deal.customer.erasedAt !== null;
  const people = assignees.data?.managers ?? [];
  const holder = deal.assignedManager;
  const error = update.error ?? addNote.error;

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      width={300}
      withinPortal
      trapFocus
    >
      <Popover.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={t('quick.open', { name: customerTitle(deal.customer, common) })}
          onClick={() => {
            setSaved(false);
            setOpened((value) => !value);
          }}
        >
          <IconDotsVertical size={16} />
        </ActionIcon>
      </Popover.Target>
      {/* A portal still passes its events to the row in React: they stop here. */}
      <Popover.Dropdown
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <Stack gap="xs" role="group" aria-label={t('quick.title')}>
          {!closed && (
            <NativeSelect
              label={t('quick.stage')}
              value={deal.stage}
              disabled={update.isPending}
              data={DEAL_STAGES.map((value) => ({ value, label: t(`stages.${value}`) }))}
              onChange={(event) => {
                const stage = DEAL_STAGES.find((value) => value === event.currentTarget.value);
                if (stage === undefined || stage === deal.stage) return;
                // These ask for a date or a confirmation in the card (section 8.4).
                if (
                  stage === 'booked' ||
                  stage === 'paid' ||
                  stage === 'in_trip' ||
                  stage === 'returned'
                ) {
                  setOpened(false);
                  onOpen(deal.id);
                  return;
                }
                update.mutate({ stage }, { onSuccess: () => setSaved(true) });
              }}
            />
          )}
          <NativeSelect
            label={t('quick.manager')}
            value={holder?.id ?? ''}
            disabled={update.isPending}
            data={[
              { value: '', label: t('drawer.assignee.nobody') },
              ...people.map((person) => ({ value: person.id, label: person.name })),
              ...(holder !== null && !people.some((person) => person.id === holder.id)
                ? [{ value: holder.id, label: holder.name }]
                : []),
            ]}
            onChange={(event) => {
              const value = event.currentTarget.value;
              update.mutate(
                { assignedManagerId: value === '' ? null : value },
                { onSuccess: () => setSaved(true) },
              );
            }}
          />
          {!erased && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (note.trim() === '') return;
                addNote.mutate(
                  { text: note.trim() },
                  {
                    onSuccess: () => {
                      setNote('');
                      setSaved(true);
                    },
                  },
                );
              }}
            >
              <Stack gap={6}>
                <Textarea
                  label={t('quick.note')}
                  autosize
                  minRows={2}
                  maxLength={CUSTOMER_NOTE_MAX}
                  value={note}
                  onChange={(event) => setNote(event.currentTarget.value)}
                />
                <Group justify="space-between">
                  <Button
                    type="submit"
                    size="compact-sm"
                    disabled={note.trim() === ''}
                    loading={addNote.isPending}
                  >
                    {t('drawer.notes.add')}
                  </Button>
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    onClick={() => {
                      setOpened(false);
                      onOpen(deal.id);
                    }}
                  >
                    {t('quick.card')}
                  </Button>
                </Group>
              </Stack>
            </form>
          )}
          {saved && error === null && (
            <Text size="xs" c="green" role="status">
              {t('quick.saved')}
            </Text>
          )}
          {error !== null && (
            <Alert color="red" role="alert" p="xs">
              {dealErrorMessage(error, t, common)}
            </Alert>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
