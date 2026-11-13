import { type MessageView, REPLY_MAX_LENGTH } from '@amin/contracts';
import {
  Alert,
  Box,
  Button,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core';
import { IconSend } from '@tabler/icons-react';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendsOnEnter } from './composer-keys.js';
import { quoteText } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { EmojiPicker } from './emoji-picker.js';
import { useReplyDraft } from './reply-draft.js';
import { useReply } from './use-conversations.js';

/**
 * A manager's reply. It goes through the queue of the number, at its pace (a few seconds of
 * "typing…" first): the message shows at once as queued, then sent. Replying hands the
 * conversation to the manager — the AI stops answering it, its replies not sent yet are cancelled.
 * Enter sends, Shift+Enter is a new line (composer-keys.ts); a smiley goes where the cursor is
 * (EmojiPicker). `replyTo`: the message the reply quotes (MessageItem's «Ответить»), shown above
 * the field until it is sent or `onCancelReply`. `blocked`: why no reply can go (the contact is no
 * longer on the allow-list); the form is off.
 */
export function ReplyForm({
  conversationId,
  blocked,
  replyTo,
  onCancelReply,
}: {
  conversationId: string;
  blocked: string | undefined;
  replyTo?: MessageView | undefined;
  onCancelReply?: () => void;
}) {
  const { t } = useTranslation();
  const reply = useReply(conversationId);
  const [text, setText] = useReplyDraft(conversationId);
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
    reply.mutate(
      { text: trimmed, ...(replyTo === undefined ? {} : { replyToId: replyTo.id }) },
      {
        onSuccess: () => {
          setText('');
          onCancelReply?.();
        },
      },
    );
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
    <form onSubmit={onSubmit} noValidate style={{ flex: '0 0 auto' }} data-composer>
      <Stack gap={6} pt="xs">
        {blocked !== undefined && (
          <Alert color="gray" py={6}>
            {blocked}
          </Alert>
        )}
        {replyTo !== undefined && (
          <Paper
            withBorder
            px="xs"
            py={4}
            style={{ borderLeft: '3px solid var(--mantine-color-blue-5)' }}
          >
            <Group justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" lineClamp={1}>
                {t('conversations.reply.replyingTo', {
                  author: t(`conversations.quote.authors.${replyTo.author}`),
                  text: quoteText(
                    {
                      type: replyTo.type,
                      text: replyTo.text,
                      deleted: replyTo.deletedAt !== null,
                    },
                    t,
                  ),
                })}
              </Text>
              <CloseButton
                size="sm"
                aria-label={t('conversations.reply.cancelReply')}
                onClick={() => onCancelReply?.()}
              />
            </Group>
          </Paper>
        )}
        {reply.error && (
          <Alert color="red" role="alert" py={6}>
            {conversationsErrorMessage(reply.error, t)}
          </Alert>
        )}
        <Group gap="xs" wrap="nowrap" align="flex-end">
          <EmojiPicker onPick={insert} disabled={blocked !== undefined} />
          <Textarea
            ref={field}
            aria-label={t('conversations.reply.label')}
            placeholder={t('conversations.reply.placeholder')}
            autosize
            minRows={1}
            maxRows={6}
            value={text}
            disabled={blocked !== undefined}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setInvalid(undefined);
            }}
            onKeyDown={onKeyDown}
            error={invalid}
            style={{ flex: 1 }}
          />
          <Tooltip label={t('conversations.reply.hint')} multiline w={320}>
            <Button
              type="submit"
              loading={reply.isPending}
              disabled={blocked !== undefined}
              aria-label={t('conversations.reply.submit')}
              px="sm"
              style={{ flexShrink: 0 }}
            >
              <IconSend size={18} aria-hidden />
              <Box component="span" ml={6} visibleFrom="lg">
                {t('conversations.reply.submit')}
              </Box>
            </Button>
          </Tooltip>
        </Group>
      </Stack>
    </form>
  );
}
