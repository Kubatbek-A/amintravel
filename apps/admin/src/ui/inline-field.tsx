import { ActionIcon, Group, Loader, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { type KeyboardEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface InlineFieldProps {
  label: string;
  /** The value as stored; empty — none. */
  value: string;
  /** How the value reads when not edited; the value itself by default. */
  display?: ReactNode;
  /** What is shown when there is no value. */
  placeholder: string;
  /**
   * Saves the typed text: resolves when saved, rejects with the text of the error to show under
   * the field. The field leaves the editing only once saved.
   */
  onSave: (text: string) => Promise<void>;
  /** A problem the panel sees before asking the server; null — none. */
  check?: (text: string) => string | null;
  type?: 'text' | 'email' | 'tel' | 'date';
  maxLength?: number;
  /** Nobody may change it (an erased customer). */
  readOnly?: boolean;
}

/**
 * A field changed in place (stage 10, part 46; task 3, item 7): the value with a pencil; a click
 * opens the input, Enter or leaving the field saves at once, Escape gives up. No form and no
 * «Сохранить» for the whole card: each field is saved by itself, and its error is under it.
 */
export function InlineField({
  label,
  value,
  display,
  placeholder,
  onSave,
  check,
  type = 'text',
  maxLength,
  readOnly = false,
}: InlineFieldProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const start = () => {
    setText(value);
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    if (saving) return;
    if (text.trim() === value.trim()) {
      setEditing(false);
      setError(null);
      return;
    }
    const problem = check?.(text) ?? null;
    if (problem !== null) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await onSave(text);
      setEditing(false);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setEditing(false);
      setError(null);
    }
  };

  if (editing) {
    return (
      <TextInput
        label={label}
        type={type}
        value={text}
        maxLength={maxLength}
        error={error}
        autoFocus
        disabled={saving}
        rightSection={saving ? <Loader size="xs" aria-label={t('app.loading')} /> : undefined}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={onKeyDown}
        onBlur={() => void save()}
      />
    );
  }
  return (
    <Stack gap={2}>
      <Text size="sm" fw={500}>
        {label}
      </Text>
      <Group gap={4} wrap="nowrap" align="flex-start">
        {readOnly ? (
          <Text
            size="sm"
            c={value === '' ? 'dimmed' : undefined}
            style={{ overflowWrap: 'anywhere' }}
          >
            {value === '' ? placeholder : (display ?? value)}
          </Text>
        ) : (
          <>
            <UnstyledButton
              onClick={start}
              aria-label={t('ui.inline.edit', { label })}
              style={{ minWidth: 0, flex: 1 }}
            >
              <Text
                size="sm"
                c={value === '' ? 'dimmed' : undefined}
                style={{ overflowWrap: 'anywhere' }}
              >
                {value === '' ? placeholder : (display ?? value)}
              </Text>
            </UnstyledButton>
            <ActionIcon variant="subtle" size="sm" aria-hidden tabIndex={-1} onClick={start}>
              <IconPencil size={14} />
            </ActionIcon>
          </>
        )}
      </Group>
      {error !== null && (
        <Text size="xs" c="red" role="alert">
          {error}
        </Text>
      )}
    </Stack>
  );
}
