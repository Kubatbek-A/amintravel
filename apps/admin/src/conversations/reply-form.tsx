import { REPLY_MAX_LENGTH } from '@amin/contracts';
import { Alert, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendsOnEnter } from './composer-keys.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { useReply } from './use-conversations.js';

/**
 * A manager's reply. It goes through the queue of the number, at its pace (a few seconds of
 * "typing…" first): the message shows at once as queued, then sent. Replying hands the
 * conversation to the manager — the AI stops answering it, its replies not sent yet are cancelled.
 * Enter sends, Shift+Enter is a new line (composer-keys.ts). `blocked`: why no reply can go (the
 * contact is no longer on the allow-list); the form is off.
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
        <Group justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {t('conversations.reply.hint')}
          </Text>
          <Button type="submit" loading={reply.isPending} disabled={blocked !== undefined}>
            {t('conversations.reply.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
