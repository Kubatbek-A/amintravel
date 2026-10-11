import type { AttachmentView, MessageView } from '@amin/contracts';
import { Anchor, Badge, Button, Group, Image, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { attachmentUrl } from '../api/conversations.js';
import { formatDateTime } from '../format.js';
import { authorLabel, isAudio, isInlineImage } from './conversation-text.js';

/** A file of a message: a picture in place, a voice message to play, anything else to download. */
function Attachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'pending') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.files.pending')}
      </Text>
    );
  }
  if (file.status === 'failed') {
    return (
      <Text size="sm" c="red">
        {t('conversations.files.failed')}
      </Text>
    );
  }
  const url = attachmentUrl(file.id);
  if (isInlineImage(file.mimeType)) {
    return <Image src={url} alt={t('conversations.files.image')} maw={320} radius="sm" />;
  }
  return (
    <Stack gap={4}>
      {isAudio(file.mimeType) && (
        <audio controls preload="none" src={url} aria-label={t('conversations.files.audio')} />
      )}
      <Anchor href={url} download size="sm">
        {t('conversations.files.download', {
          name: file.fileName ?? t('conversations.files.file'),
        })}
      </Anchor>
    </Stack>
  );
}

/** What became of an outgoing message, in words; nothing for an incoming one. */
function StatusLine({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  if (message.direction === 'in') return null;
  if (message.status === 'queued' && message.heldAt !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.held')}
      </Text>
    );
  }
  if (message.status === 'failed') {
    return (
      <Text size="xs" c="red">
        {t('conversations.message.statuses.failed')}
        {message.error !== null &&
          ` ${t('conversations.message.reason', { reason: message.error })}`}
      </Text>
    );
  }
  return (
    <Text size="xs" c="dimmed">
      {t(`conversations.message.statuses.${message.status}`)}
    </Text>
  );
}

/**
 * One message of a conversation: who wrote it and when, its text and files, and its marks — edited
 * (the earlier versions open on a click), deleted by the customer (the text stays for the manager),
 * the customer's reaction, and for an outgoing message what became of it (held for the channel,
 * failed and why).
 */
export function MessageItem({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  const [history, setHistory] = useState(false);
  const outgoing = message.direction === 'out';
  return (
    <Paper
      component="article"
      withBorder
      p="sm"
      maw="80%"
      ml={outgoing ? 'auto' : 0}
      bg={outgoing ? 'var(--mantine-color-blue-light)' : undefined}
      aria-label={t('conversations.message.label', {
        author: authorLabel(message, t),
        date: formatDateTime(message.occurredAt),
      })}
    >
      <Stack gap={4}>
        <Group gap="xs">
          <Text size="xs" fw={600}>
            {authorLabel(message, t)}
          </Text>
          <Text size="xs" c="dimmed">
            {formatDateTime(message.occurredAt)}
          </Text>
          {message.editedAt !== null && (
            <Badge size="xs" variant="light" color="gray">
              {t('conversations.message.edited')}
            </Badge>
          )}
          {message.deletedAt !== null && (
            <Badge size="xs" variant="light" color="red">
              {t('conversations.message.deleted')}
            </Badge>
          )}
        </Group>
        {message.text !== null && message.text !== '' && (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {message.text}
          </Text>
        )}
        {message.attachments.map((file) => (
          <Attachment key={file.id} file={file} />
        ))}
        {message.editHistory.length > 0 && (
          <Stack gap={2} align="flex-start">
            <Button size="compact-xs" variant="subtle" onClick={() => setHistory(!history)}>
              {t('conversations.message.history', { count: message.editHistory.length })}
            </Button>
            {history &&
              message.editHistory.map((version) => (
                <Text key={version.replacedAt} size="xs" c="dimmed">
                  {t('conversations.message.version', {
                    date: formatDateTime(version.replacedAt),
                    text: version.text ?? t('conversations.message.noText'),
                  })}
                </Text>
              ))}
          </Stack>
        )}
        {message.reaction !== null && (
          <Text size="xs">{t('conversations.message.reaction', { emoji: message.reaction })}</Text>
        )}
        <StatusLine message={message} />
      </Stack>
    </Paper>
  );
}
