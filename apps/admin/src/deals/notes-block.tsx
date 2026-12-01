import { CUSTOMER_NOTE_MAX, type DealNoteView } from '@amin/contracts';
import {
  ActionIcon,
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
import { IconPencil } from '@tabler/icons-react';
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

interface EditNote {
  mutate(body: { noteId: string; text: string }, options: { onSuccess: () => void }): void;
  isPending: boolean;
  error: unknown;
}

/**
 * The notes of a customer, newest first (section 4.2), on the card of a deal and on the card of the
 * customer. Only its author or an administrator deletes one or, given `edit` (stage 10, part 46),
 * changes its text in place. `remark` tells what the small line beside the author says, when there
 * is more to say.
 */
export function NotesBlock({
  notes,
  add,
  remove,
  edit,
  remark,
}: {
  notes: readonly DealNoteView[];
  add: AddNote;
  remove: RemoveNote;
  edit?: EditNote;
  remark?: (note: DealNoteView) => string | undefined;
}) {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const trimmed = text.trim();
  const mayDelete = (note: DealNoteView) =>
    me.data?.role === 'admin' || (note.manager !== null && note.manager.id === me.data?.id);
  const error = add.error ?? remove.error ?? edit?.error;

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
                    <Group gap={2} wrap="nowrap">
                      {edit !== undefined && editing?.id !== note.id && (
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="sm"
                          aria-label={t('drawer.notes.edit')}
                          onClick={() => setEditing({ id: note.id, text: note.text })}
                        >
                          <IconPencil size={14} />
                        </ActionIcon>
                      )}
                      <CloseButton
                        size="sm"
                        aria-label={t('drawer.notes.delete')}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(note.id)}
                      />
                    </Group>
                  )}
                </Group>
                {edit !== undefined && editing?.id === note.id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const changed = editing.text.trim();
                      if (changed === '') return;
                      edit.mutate(
                        { noteId: note.id, text: changed },
                        { onSuccess: () => setEditing(null) },
                      );
                    }}
                  >
                    <Stack gap="xs">
                      <Textarea
                        aria-label={t('drawer.notes.edit')}
                        autosize
                        minRows={2}
                        maxLength={CUSTOMER_NOTE_MAX}
                        autoFocus
                        value={editing.text}
                        onChange={(event) =>
                          setEditing({ id: note.id, text: event.currentTarget.value })
                        }
                      />
                      <Group gap="xs">
                        <Button
                          type="submit"
                          size="compact-sm"
                          disabled={editing.text.trim() === ''}
                          loading={edit.isPending}
                        >
                          {t('drawer.notes.save')}
                        </Button>
                        <Button variant="subtle" size="compact-sm" onClick={() => setEditing(null)}>
                          {t('drawer.notes.cancel')}
                        </Button>
                      </Group>
                    </Stack>
                  </form>
                ) : (
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {note.text}
                  </Text>
                )}
              </Paper>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
