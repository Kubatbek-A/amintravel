import { TextInput, type TextInputProps } from '@mantine/core';
import { useState } from 'react';

/**
 * A field of the filters: what is typed is applied on Enter or on leaving the field, and only when
 * it is valid. Each application is a change of the address and a request, so not on every key. When
 * the address changes on its own (a filter applied, a reset), the field follows it.
 */
export function CommitInput({
  value,
  onCommit,
  isValid,
  invalidText,
  ...input
}: {
  value: string;
  onCommit: (text: string) => void;
  isValid?: (text: string) => boolean;
  invalidText?: string;
} & Omit<TextInputProps, 'value' | 'onChange' | 'error'>) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const text = draft.trim();
  const valid = text === '' || isValid === undefined || isValid(text);
  const commit = () => {
    if (valid && text !== value) onCommit(text);
  };
  return (
    <TextInput
      {...input}
      value={draft}
      error={valid ? undefined : invalidText}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
    />
  );
}
