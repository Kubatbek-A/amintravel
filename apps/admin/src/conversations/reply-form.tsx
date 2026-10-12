import { REPLY_MAX_LENGTH } from '@amin/contracts';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendsOnEnter } from './composer-keys.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { EmojiPicker } from './emoji-picker.js';
import { useReply } from './use-conversations.js';

/**
 * A manager's reply. It goes through the queue of the number, at its pace (a few seconds of
 * "typing…" first): the message shows at once as queued, then sent. Replying hands the
 * conversation to the manager — the AI stops answering it, its replies not sent yet are cancelled.
 * Enter sends, Shift+Enter is a new line (composer-keys.ts); a smiley goes where the cursor is
 * (EmojiPicker). `blocked`: why no reply can go (the contact is no longer on the allow-list); the
 * form is off.
 */
export function ReplyForm({
  conversationId,
  blocked,
}: {
  conversationId: string;
  blocked: string | undefined;
}) {
  const { t } = useTranslation();
  const reply = useReply(conversationId);
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const field = useRef<HTMLTextAreaElement>(null);
  /** Where the cursor goes once a smiley is in the text: right after it. */
  const caret = useRef<number | null>(null);

  useEffect(() => {
    const element = field.current;
    const at = caret.current;
    if (element === null || at === null) return;
    caret.current = null;
    element.focus();
    element.setSelectionRange(at, at);
  }, [text]);

  /** Puts a smiley where the cursor was (over the selected text, if any), at the end otherwise. */
  const insert = (emoji: string) => {
    const start = field.current?.selectionStart ?? text.length;
    const end = field.current?.selectionEnd ?? start;
    setText(text.slice(0, start) + emoji + text.slice(end));
    setInvalid(undefined);
    caret.current = start + emoji.length;
  };

  const send = () => {
    // One reply at a time: an Enter held down, or pressed twice, sends it once.
    if (reply.isPending) return;
    const trimmed = text.trim();
    if (trimmed === '') {
      setInvalid(t('conversations.reply.empty'));
      return;
    }
    if (trimmed.length > REPLY_MAX_LENGTH) {
      setInvalid(t('conversations.reply.tooLong', { max: REPLY_MAX_LENGTH }));
      return;
    }
    reply.mutate(trimmed, { onSuccess: () => setText('') });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!sendsOnEnter(event)) return;
    event.preventDefault();
    send();
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        {blocked !== undefined && <Alert color="gray">{blocked}</Alert>}
        <Textarea
          ref={field}
          label={t('conversations.reply.label')}
          placeholder={t('conversations.reply.placeholder')}
          rows={3}
          value={text}
          disabled={blocked !== undefined}
          onChange={(event) => {
            setText(event.currentTarget.value);
            setInvalid(undefined);
          }}
          onKeyDown={onKeyDown}
          error={invalid}
        />
        {reply.error && (
          <Alert color="red" role="alert">
            {conversationsErrorMessage(reply.error, t)}
          </Alert>
        )}
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="xs" wrap="nowrap" align="flex-start">
            <EmojiPicker onPick={insert} disabled={blocked !== undefined} />
            <Text size="xs" c="dimmed">
              {t('conversations.reply.hint')}
            </Text>
          </Group>
          <Button type="submit" loading={reply.isPending} disabled={blocked !== undefined}>
            {t('conversations.reply.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
