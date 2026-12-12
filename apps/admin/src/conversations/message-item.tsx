import {
  type AttachmentView,
  EDIT_WINDOW_MINUTES,
  LONG_DEFERRAL_MINUTES,
  type MessageStatus,
  type MessageView,
  REPLY_MAX_LENGTH,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Image,
  Paper,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { attachmentUrl } from '../api/conversations.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime, formatTime } from '../format.js';
import { AiTracePanel } from './ai-trace-panel.js';
import { sendsOnEnter } from './composer-keys.js';
import { authorLabel, isAudio, isInlineImage, quoteText } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { useEditMessage } from './use-conversations.js';

/** At least this long, or this many lines, a transcript or a description is folded to three lines. */
const FOLDED_CHARS = 240;
const FOLDED_LINES = 3;

/** Why a file has no transcript or description, as the manager is told it. */
type ExtractReason = 'tooLong' | 'disabled' | 'budget' | 'noKey' | 'seriesLimit' | 'failed';

/**
 * Why a file has no transcript or description, as the manager reads it: a key of
 * `conversations.extract`; null when there is nothing for them to know (a sticker, a file from before
 * stage 5, a contact off the list).
 */
function extractReason(error: string | null): ExtractReason | null {
  switch (error) {
    case 'too_long':
    case 'too_large':
      return 'tooLong';
    case 'disabled':
      return 'disabled';
    case 'budget':
      return 'budget';
    case 'no_key':
      return 'noKey';
    case 'series_limit':
      return 'seriesLimit';
    case 'before_voice':
    case 'before_photo':
    case 'not_voice':
    case 'not_photo':
    case 'not_listed':
    case 'sticker':
    case 'animation':
      return null;
    default:
      return 'failed';
  }
}

/**
 * What the AI read of a file of the customer (stage 5, parts 4 and 5): the transcript of a voice
 * message or the description of a photo — folded after three lines — while it is made, or why there
 * is none. The manager reads it faster than they listen, and sees what the AI answered to.
 */
function ExtractNote({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const textId = useId();
  const { extract } = file;
  if (extract === null) return null;
  const kind = isAudio(file.mimeType) ? 'voice' : 'photo';
  if (extract.status === 'pending') {
    return (
      <Text size="xs" c="dimmed">
        {t(`conversations.extract.${kind}.pending`)}
      </Text>
    );
  }
  if (extract.status !== 'done') {
    const reason = extractReason(extract.error);
    return reason === null ? null : (
      <Text size="xs" c="dimmed">
        {t(`conversations.extract.${kind}.${reason}`)}
      </Text>
    );
  }
  const text = extract.text ?? '';
  const long = text.length > FOLDED_CHARS || text.split('\n').length > FOLDED_LINES;
  return (
    <Paper p={6} radius="sm" bg="var(--mantine-color-default-hover)">
      <Stack gap={2} align="flex-start">
        <Text size="xs" c="dimmed">
          {t(`conversations.extract.${kind}.label`)}
        </Text>
        <Text
          id={textId}
          size="sm"
          lineClamp={long && !open ? FOLDED_LINES : undefined}
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {text}
        </Text>
        {long && (
          <Button
            size="compact-xs"
            variant="subtle"
            aria-expanded={open}
            aria-controls={textId}
            onClick={() => setOpen(!open)}
          >
            {open ? t('conversations.extract.less') : t('conversations.extract.more')}
          </Button>
        )}
      </Stack>
    </Paper>
  );
}

/**
 * A file of a message: a picture in place, a voice message to play, anything else to download; under
 * it, what the AI read of it.
 */
export function MessageAttachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'linked') {
    // A photo of a hotel sent to the customer (stage 6, part 5c): at its address, no file of ours.
    if (file.sourceUrl === undefined || file.sourceUrl === null) return null;
    // The PDF of the program of an excursion tour (stage 10, part 99): a link with its name.
    if (!isInlineImage(file.mimeType)) {
      return (
        <Anchor href={file.sourceUrl} target="_blank" rel="noreferrer" size="sm">
          {t('conversations.files.sent', { name: file.fileName ?? t('conversations.files.file') })}
        </Anchor>
      );
    }
    return (
      <Image src={file.sourceUrl} alt={t('conversations.files.hotelPhoto')} maw={320} radius="sm" />
    );
  }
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
  if (file.status === 'expired') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.files.expired')}
      </Text>
    );
  }
  const url = attachmentUrl(file.id);
  if (isInlineImage(file.mimeType)) {
    return (
      <Stack gap={4}>
        <Image src={url} alt={t('conversations.files.image')} maw={320} radius="sm" />
        <ExtractNote file={file} />
      </Stack>
    );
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
      <ExtractNote file={file} />
    </Stack>
  );
}

/** The message a message answers, quoted above its text. */
function Quote({ quoted }: { quoted: NonNullable<MessageView['replyTo']> }) {
  const { t } = useTranslation();
  return (
    <Paper
      p={6}
      radius="sm"
      bg="var(--mantine-color-default-hover)"
      style={{ borderLeft: '3px solid var(--mantine-color-blue-5)' }}
    >
      <Text size="xs" c="dimmed">
        {t('conversations.quote.label', {
          author: t(`conversations.quote.authors.${quoted.author}`),
        })}
      </Text>
      <Text size="sm" lineClamp={2} fs={quoted.deleted ? 'italic' : undefined}>
        {quoteText(quoted, t)}
      </Text>
    </Paper>
  );
}

/**
 * Whether WhatsApp has the message, so a reply may quote it (the API checks the same). A note of
 * the system never went to WhatsApp.
 */
export function canQuote(message: MessageView): boolean {
  return (
    message.author !== 'system' &&
    ['received', 'sent', 'delivered', 'read'].includes(message.status) &&
    message.deletedAt === null
  );
}

/**
 * The ticks of an outgoing message, as in WhatsApp (stage 4, part 7): a clock while it waits, one
 * tick sent, two delivered, two blue read. Blue ticks need the customer's and the agency's read
 * receipts on: WhatsApp sends none otherwise.
 */
const TICKS: Partial<Record<MessageStatus, { mark: string; color: string }>> = {
  queued: { mark: '🕓', color: 'dimmed' },
  sent: { mark: '✓', color: 'dimmed' },
  delivered: { mark: '✓✓', color: 'dimmed' },
  read: { mark: '✓✓', color: 'blue' },
};

/**
 * What became of an outgoing message: its ticks, named by the status in words (`aria-label`, the
 * hint); held for the channel, failed with its reason, or cancelled — in words. Nothing for an
 * incoming one.
 */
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
  // Stage 10, part 36: it waits for the limit of a contact in an hour, not hung.
  if (message.status === 'queued' && message.deferredUntil !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.deferred', { time: formatTime(message.deferredUntil) })}
      </Text>
    );
  }
  if (message.status === 'cancelled' && message.cancelReason === 'stale') {
    return (
      <Text size="xs" c="dimmed">
        {t('conversations.message.stale')}
      </Text>
    );
  }
  if (message.status === 'failed') {
    return (
      <Group gap={4} wrap="nowrap">
        <Text size="xs" c="red" aria-hidden>
          ⚠
        </Text>
        <Text size="xs" c="red">
          {t('conversations.message.statuses.failed')}
          {message.error !== null &&
            ` ${t('conversations.message.reason', { reason: message.error })}`}
        </Text>
      </Group>
    );
  }
  const word = t(`conversations.message.statuses.${message.status}`);
  const ticks = TICKS[message.status];
  if (ticks === undefined) {
    return (
      <Text size="xs" c="dimmed">
        {word}
      </Text>
    );
  }
  return (
    <Text
      size="xs"
      fw={700}
      c={ticks.color}
      role="img"
      aria-label={word}
      title={word}
      data-status={message.status}
      style={{ letterSpacing: '-0.2em' }}
    >
      {ticks.mark}
    </Text>
  );
}

/**
 * The first reply of the AI, of `messages` oldest first, that waits for the limit of a contact in
 * an hour longer than LONG_DEFERRAL_MINUTES after it was written (stage 10, part 36): it would go
 * late, and the manager is told so. Not held for the channel; undefined for none.
 */
export function longDeferredReply(messages: readonly MessageView[]): MessageView | undefined {
  return messages.find(
    (message) =>
      message.author === 'ai' &&
      message.status === 'queued' &&
      message.heldAt === null &&
      message.deferredUntil !== null &&
      Date.parse(message.deferredUntil) - Date.parse(message.occurredAt) >
        LONG_DEFERRAL_MINUTES * 60_000,
  );
}

/**
 * Whether the manager `managerId` may edit the message now: their own text sent from the panel,
 * gone out, not deleted, within WhatsApp's EDIT_WINDOW_MINUTES (the API checks the same).
 */
export function canEdit(message: MessageView, managerId: string | undefined, now: number): boolean {
  return (
    managerId !== undefined &&
    message.author === 'manager' &&
    message.managerId === managerId &&
    message.type === 'text' &&
    ['sent', 'delivered', 'read'].includes(message.status) &&
    message.deletedAt === null &&
    now - Date.parse(message.occurredAt) < EDIT_WINDOW_MINUTES * 60_000
  );
}

/** The field of a new text of a message, with its save and cancel. */
function EditForm({
  conversationId,
  message,
  onDone,
}: {
  conversationId: string;
  message: MessageView;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const save = useEditMessage(conversationId);
  const [text, setText] = useState(message.text ?? '');
  const trimmed = text.trim();
  // Enter and the button save alike: nothing empty, nothing while a save is under way.
  const submit = () => {
    if (trimmed === '' || save.isPending) return;
    save.mutate({ messageId: message.id, text: trimmed }, { onSuccess: onDone });
  };
  return (
    <Stack gap={4}>
      <Textarea
        label={t('conversations.message.editLabel')}
        description={t('conversations.message.editHint')}
        rows={3}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          // Enter saves, Shift+Enter is a new line, as in the field of a reply (2026-11-19).
          if (!sendsOnEnter(event)) return;
          event.preventDefault();
          submit();
        }}
        maxLength={REPLY_MAX_LENGTH}
      />
      {save.error && (
        <Alert color="red" role="alert">
          {conversationsErrorMessage(save.error, t)}
        </Alert>
      )}
      <Group gap="xs" justify="flex-end">
        <Button size="compact-sm" variant="default" onClick={onDone}>
          {t('conversations.message.cancel')}
        </Button>
        <Button
          size="compact-sm"
          loading={save.isPending}
          disabled={trimmed === ''}
          onClick={submit}
        >
          {t('conversations.message.save')}
        </Button>
      </Group>
    </Stack>
  );
}

/**
 * A note of the system in the conversation (stage 4, part 3: who answers changed — a lead, the AI
 * handing over, a manager taking it): in the middle, without a status or actions, since it never
 * went to the customer. What the AI wrote of the conversation for the manager follows «Кратко:».
 */
function SystemNote({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  const date = formatDateTime(message.occurredAt);
  return (
    <Paper
      component="article"
      p="xs"
      mx="auto"
      maw="90%"
      radius="md"
      bg="var(--mantine-color-default-hover)"
      aria-label={t('conversations.message.label', {
        author: t('conversations.authors.system'),
        date,
      })}
    >
      <Text size="xs" c="dimmed" ta="center">
        {date}
      </Text>
      <Text size="sm" ta="center" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {message.text}
      </Text>
    </Paper>
  );
}

/**
 * One message of a conversation: who wrote it and when, its text and files, and its marks — edited
 * (the earlier versions open on a click), deleted by the customer (the text stays for the manager),
 * the customer's reaction, and for an outgoing message what became of it (held for the channel,
 * failed and why). A reply of the AI opens the trace of its turn (stage 4, part 5); a note of the
 * system is drawn as such.
 */
export function MessageItem(props: {
  conversationId: string;
  message: MessageView;
  /** «Ответить»: the reply quotes this message; none — the button is not offered. */
  onReply?: (message: MessageView) => void;
}) {
  if (props.message.author === 'system') return <SystemNote message={props.message} />;
  return <AuthoredMessage {...props} />;
}

function AuthoredMessage({
  conversationId,
  message,
  onReply,
}: {
  conversationId: string;
  message: MessageView;
  /** «Ответить»: the reply quotes this message; none — the button is not offered. */
  onReply?: (message: MessageView) => void;
}) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const [history, setHistory] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tracing, setTracing] = useState(false);
  const traceId = useId();
  const outgoing = message.direction === 'out';
  // Read when the message is drawn: a message that turns 15 minutes old meanwhile is refused by the
  // API (409) and the manager is told so.
  const [now] = useState(() => Date.now());
  const editable = canEdit(message, me.data?.id, now);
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
        {message.replyTo !== null && <Quote quoted={message.replyTo} />}
        {editing ? (
          <EditForm
            conversationId={conversationId}
            message={message}
            onDone={() => setEditing(false)}
          />
        ) : (
          message.text !== null &&
          message.text !== '' && (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {message.text}
            </Text>
          )
        )}
        {message.attachments.map((file) => (
          <MessageAttachment key={file.id} file={file} />
        ))}
        {!editing && (message.text ?? '') === '' && message.attachments.length === 0 && (
          <Text size="sm" c="dimmed" fs="italic">
            {t('conversations.message.notShown')}
          </Text>
        )}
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
        <Group justify="space-between" gap="xs">
          <StatusLine message={message} />
          <Group gap={4}>
            {onReply !== undefined && canQuote(message) && (
              <Button size="compact-xs" variant="subtle" onClick={() => onReply(message)}>
                {t('conversations.message.reply')}
              </Button>
            )}
            {editable && !editing && (
              <Button size="compact-xs" variant="subtle" onClick={() => setEditing(true)}>
                {t('conversations.message.edit')}
              </Button>
            )}
            {message.author === 'ai' && (
              <Button
                size="compact-xs"
                variant="subtle"
                aria-expanded={tracing}
                aria-controls={tracing ? traceId : undefined}
                data-trace-toggle
                onClick={() => setTracing(!tracing)}
              >
                {t('conversations.trace.open')}
              </Button>
            )}
          </Group>
        </Group>
        {tracing && <AiTracePanel messageId={message.id} id={traceId} />}
      </Stack>
    </Paper>
  );
}
