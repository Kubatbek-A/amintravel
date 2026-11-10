import { CUSTOMER_NOTE_MAX, type DealNoteView } from '@amin/contracts';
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

interface AddNote {
  mutate(body: { text: string }, options: { onSuccess: () => void }): void;
  isPending: boolean;
  error: unknown;
}

interface RemoveNote {
  mutate(noteId: string): void;
  isPending: boolean;
  error: unknown;
}

/**
 * The notes of a customer, newest first (section 4.2), on the card of a deal and on the card of the
 * customer. Only its author or an administrator deletes one; there is no editing. `remark` tells what
 * the small line beside the author says, when there is more to say.
 */
export function NotesBlock({
  notes,
  add,
  remove,
  remark,
}: {
  notes: readonly DealNoteView[];
  add: AddNote;
  remove: RemoveNote;
  remark?: (note: DealNoteView) => string | undefined;
}) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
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
      {error !== null && error !== undefined && (
        <Alert color="red" role="alert">
          {dealErrorMessage(error, t, common)}
        </Alert>
      )}
      {notes.length === 0 ? (
        <Text c="dimmed">{t('drawer.notes.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {notes.map((note) => {
            const said = remark?.(note);
            return (
              <Paper key={note.id} component="li" withBorder p="xs">
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Text size="xs" c="dimmed">
                    {t('drawer.notes.by', {
                      who: note.manager?.name ?? t('actors.manager'),
                      date: formatDateTime(note.createdAt),
                    })}
                    {said !== undefined && ` · ${said}`}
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
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
