import { CUSTOMER_NOTE_MAX, type DealCard, type DealNoteView } from '@amin/contracts';
import {
  Alert,
  Button,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useAddDealNote, useDeleteDealNote } from './use-deal.js';

/**
 * The notes of the customer, newest first (section 4.2): a note written here also remembers the
 * deal. Only its author or an administrator deletes one; there is no editing.
 */
export function DealNotes({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const add = useAddDealNote(card.id);
  const remove = useDeleteDealNote(card.id);
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const mayDelete = (note: DealNoteView) =>
    me.data?.role === 'admin' || (note.manager !== null && note.manager.id === me.data?.id);
  const error = add.error ?? remove.error;

  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.notes.title')}</Title>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '') return;
          add.mutate({ text: trimmed }, { onSuccess: () => setText('') });
        }}
      >
        <Stack gap="xs">
          <Textarea
            label={t('drawer.notes.new')}
            rows={2}
            maxLength={CUSTOMER_NOTE_MAX}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
          <Group>
            <Button
              type="submit"
              size="compact-sm"
              disabled={trimmed === ''}
              loading={add.isPending}
            >
              {t('drawer.notes.add')}
            </Button>
          </Group>
        </Stack>
      </form>
      {error !== null && (
        <Alert color="red" role="alert">
          {dealErrorMessage(error, t, common)}
        </Alert>
      )}
      {card.notes.length === 0 ? (
        <Text c="dimmed">{t('drawer.notes.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {card.notes.map((note) => (
            <Paper key={note.id} component="li" withBorder p="xs">
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Text size="xs" c="dimmed">
                  {t('drawer.notes.by', {
                    who: note.manager?.name ?? t('actors.manager'),
                    date: formatDateTime(note.createdAt),
                  })}
                  {note.dealId !== card.id && ` · ${t('drawer.notes.otherDeal')}`}
                </Text>
                {mayDelete(note) && (
                  <CloseButton
                    size="sm"
                    aria-label={t('drawer.notes.delete')}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(note.id)}
                  />
                )}
              </Group>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {note.text}
              </Text>
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
