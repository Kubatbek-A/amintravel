import {
  TEST_CHAT_POLL_MS,
  TEST_CHAT_TEXT_MAX,
  type TestChatMessage,
  type TestChatReport,
  type TestChatSent,
  type TestChatTool,
  type TestChatTurn,
  TestChatErrorCode,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Image,
  List,
  Loader,
  Paper,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { IconFileTypePdf, IconRefresh } from '@tabler/icons-react';
import { queryOptions, useMutation, useQueries } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { getTestTurn, startTestTurn } from '../api/test-chat.js';
import { sendsOnEnter } from '../conversations/composer-keys.js';
import { formatDecimal } from '../format.js';
import { Page } from '../ui/page.js';
import { dollars } from './ai-text.js';
import { whatsAppPieces } from './whatsapp-text.js';

/** A turn sent: its id on the server and the message it answers. */
interface SentTurn {
  id: string;
  message: TestChatMessage;
}

const TEST_CHAT_KEY = ['test-chat', 'turns'] as const;

const isOver = (turn: TestChatTurn | undefined): boolean =>
  turn !== undefined && (turn.status === 'done' || turn.status === 'failed');

/** The turn `id`, asked again every TEST_CHAT_POLL_MS until it is over (the server times it out). */
const turnQuery = (id: string) =>
  queryOptions({
    queryKey: [...TEST_CHAT_KEY, id],
    queryFn: ({ signal }) => getTestTurn(id, signal),
    refetchInterval: (query) => (isOver(query.state.data) ? false : TEST_CHAT_POLL_MS),
    staleTime: Number.POSITIVE_INFINITY,
  });

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/** One line of «Что сделал AI» for a call of a tool: by its name, from its summary. */
function toolLine(tool: TestChatTool, t: TFunction): string {
  const { summary } = tool;
  if (tool.status === 'error' || typeof summary['error'] === 'string') {
    return t('ai.testChat.tools.error', {
      name: tool.name,
      error: tool.error ?? str(summary['error']),
    });
  }
  switch (tool.name) {
    case 'search_tours': {
      const status = str(summary['status']);
      const statusText =
        status === 'found'
          ? t('ai.testChat.searchStatus.found')
          : status === 'nothing_found'
            ? t('ai.testChat.searchStatus.nothing_found')
            : status === 'unknown_name'
              ? t('ai.testChat.searchStatus.unknown_name')
              : status;
      const line = t('ai.testChat.tools.search_tours', {
        status: statusText,
        found: formatDecimal(num(summary['found']), 0),
        offers: strings(summary['offers']).join(', ') || '—',
      });
      return summary['partial'] === true ? `${line}; ${t('ai.testChat.tools.partial')}` : line;
    }
    case 'get_search_options':
      return t('ai.testChat.tools.get_search_options', {
        countries: num(summary['countries']),
        resorts: num(summary['resorts']),
      });
    case 'get_offer_details':
      return t('ai.testChat.tools.get_offer_details', {
        offer: str(summary['offer']),
        hotel: str(summary['hotel']) || '—',
      });
    case 'search_knowledge_base':
      return str(summary['status']) === 'found'
        ? t('ai.testChat.tools.search_knowledge_base', {
            titles: strings(summary['titles']).join(', ') || '—',
          })
        : t('ai.testChat.tools.knowledgeNotFound');
    case 'create_lead':
      return t('ai.testChat.tools.create_lead', {
        offer: str(summary['offer']),
        name: str(summary['customerName']),
        status: str(summary['status']),
      });
    case 'handoff_to_human':
      return t('ai.testChat.tools.handoff_to_human', { topic: str(summary['topic']) });
    default:
      return t('ai.testChat.tools.other', { name: tool.name });
  }
}

/** What the AI would have done with the conversation after the reply. */
function handoffLine(report: TestChatReport, t: TFunction): string | null {
  const { handoff } = report;
  if (handoff === null) return null;
  if (handoff.reason === 'lead') {
    return t(handoff.again ? 'ai.testChat.handoff.leadAgain' : 'ai.testChat.handoff.lead', {
      offer: handoff.offer,
      name: handoff.customerName,
    });
  }
  return t('ai.testChat.handoff.asked', {
    topic: t(`ai.testChat.topics.${handoff.topic}`),
    summary: handoff.summary,
  });
}

/** «Что сделал AI» under a reply: closed until asked. */
function Details({ report }: { report: TestChatReport }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const handoff = handoffLine(report, t);
  const versions = Object.entries(report.promptVersions)
    .map(([key, version]) => `${key} v${version}`)
    .join(', ');
  return (
    <Stack gap={4} align="flex-start">
      <Button variant="subtle" size="compact-xs" onClick={() => setOpen((before) => !before)}>
        {open ? t('ai.testChat.hideDetails') : t('ai.testChat.details')}
      </Button>
      {open && (
        <Stack gap={4}>
          {report.tools.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('ai.testChat.noTools')}
            </Text>
          ) : (
            <List size="sm">
              {report.tools.map((tool) => (
                <List.Item key={`${tool.step}-${tool.name}`}>{toolLine(tool, t)}</List.Item>
              ))}
            </List>
          )}
          {handoff !== null && (
            <Text size="sm" fw={500}>
              {handoff}
            </Text>
          )}
          <Text size="sm" c="dimmed">
            {t('ai.testChat.prompts', { versions: versions || '—' })}
          </Text>
          <Text size="sm" c="dimmed">
            {t('ai.testChat.stats', {
              steps: report.steps,
              input: formatDecimal(report.inputTokens, 0),
              cached: formatDecimal(report.cacheReadTokens, 0),
              output: formatDecimal(report.outputTokens, 0),
              reasoning: formatDecimal(report.reasoningTokens, 0),
              cost: dollars(report.costUsd),
              seconds: formatDecimal(report.durationMs / 1_000, 1),
            })}
          </Text>
          <Text size="sm" c="dimmed">
            {t('ai.testChat.language', {
              language: t(`ai.testChat.languages.${report.language ?? 'none'}`),
            })}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}

/** The administrator's message as the customer. */
function CustomerMessage({ message }: { message: TestChatMessage }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="sm" ml="xl">
      <Group gap="xs">
        <Text size="sm" fw={500}>
          {t('ai.testChat.customer')}
        </Text>
        {message.voice && (
          <Badge size="xs" variant="light">
            {t('ai.testChat.voiceMark')}
          </Badge>
        )}
      </Group>
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.text}</Text>
    </Paper>
  );
}

/**
 * A message the customer would get (stage 10, part 100; the owner: «можно ли проверять через
 * тестовый чат … Чтобы также работало»), as WhatsApp shows it: a text with its marks, a photo as a
 * picture at the address of its file, a PDF as a link to its file with its name and caption. On a
 * phone a photo takes the width there is.
 */
function SentMessage({ message }: { message: TestChatSent }) {
  const { t } = useTranslation();
  if (message.kind === 'image') {
    return (
      <Anchor href={message.url} target="_blank" rel="noreferrer" maw={320}>
        <Image
          src={message.url}
          alt={t('ai.testChat.photo', { name: message.fileName })}
          w="100%"
          maw={320}
          radius="sm"
        />
      </Anchor>
    );
  }
  if (message.kind === 'document') {
    return (
      <Paper withBorder p="xs" maw={320}>
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <IconFileTypePdf size={20} aria-hidden />
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Anchor
              href={message.url}
              download={message.fileName}
              size="sm"
              style={{ overflowWrap: 'anywhere' }}
            >
              {message.fileName}
            </Anchor>
            {message.caption !== null && (
              <Text size="xs" c="dimmed">
                {message.caption}
              </Text>
            )}
          </Stack>
        </Group>
      </Paper>
    );
  }
  return (
    <Paper withBorder p="xs">
      <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {whatsAppPieces(message.text)}
      </Text>
    </Paper>
  );
}

/** What became of a turn: the reply with its report, a failure, or the wait. */
function TurnOutcome({ turn, error }: { turn: TestChatTurn | undefined; error: unknown }) {
  const { t } = useTranslation();
  if (error !== null && error !== undefined) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(error, t)}
      </Alert>
    );
  }
  if (turn === undefined || !isOver(turn)) {
    return (
      <Group gap="xs">
        <Loader size="sm" />
        <Text size="sm" c="dimmed" role="status">
          {t('ai.testChat.typing')}
        </Text>
      </Group>
    );
  }
  if (turn.status === 'failed') {
    return (
      <Stack gap={4}>
        <Alert color="red" role="alert">
          {turn.error === 'timeout'
            ? t('ai.testChat.timeout')
            : t('ai.testChat.failed', { code: turn.error ?? 'unknown' })}
        </Alert>
        {turn.report !== null && <Details report={turn.report} />}
      </Stack>
    );
  }
  // Stage 10, part 100: the messages as the customer gets them; a turn before it — its reply.
  const sent = turn.report?.messages ?? [];
  return (
    <Paper withBorder p="sm" mr="xl" bg="var(--mantine-color-default-hover)">
      <Text size="sm" fw={500}>
        {t('ai.testChat.ai')}
      </Text>
      {sent.length === 0 ? (
        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{turn.reply}</Text>
      ) : (
        <Stack gap="xs" mt={4}>
          {sent.map((message, at) => (
            <SentMessage key={at} message={message} />
          ))}
        </Stack>
      )}
      {turn.report !== null && <Details report={turn.report} />}
    </Paper>
  );
}

/** Why a turn was not queued: its own words for the one code of the test chat. */
function sendError(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, TestChatErrorCode.busy)) return t('ai.testChat.busy');
  return errorMessage(error, t);
}

/**
 * The test chat (stage 6, part 5b): the administrator writes as a customer, the same AI answers.
 * The history and the offers shown live here, in the tab: every turn sends them all (the server
 * keeps a turn a day, for the reply). A turn sent is asked about every second until it is over;
 * meanwhile the form waits. «Начать заново» forgets everything.
 */
export function TestChatTab() {
  const { t } = useTranslation();
  const [turns, setTurns] = useState<SentTurn[]>([]);
  const [text, setText] = useState('');
  const [voice, setVoice] = useState(false);
  const results = useQueries({ queries: turns.map((turn) => turnQuery(turn.id)) });

  const waiting = results.some((result) => !result.isError && !isOver(result.data));
  // The history for the next turn: every message sent and every reply that came.
  const messages: TestChatMessage[] = turns.flatMap((turn, index) => {
    const data = results[index]?.data;
    const reply =
      data !== undefined && data.status === 'done' && data.reply !== null
        ? [{ author: 'ai' as const, text: data.reply, voice: false }]
        : [];
    return [turn.message, ...reply];
  });
  const shown =
    results
      .map((result) => result.data)
      .filter((data) => data !== undefined && data.status === 'done')
      .at(-1)?.shown ?? [];

  const send = useMutation({
    mutationFn: (message: TestChatMessage) =>
      startTestTurn({ messages: [...messages, message], shown }),
    onSuccess: (started, message) => {
      setTurns((before) => [...before, { id: started.id, message }]);
      setText('');
      setVoice(false);
    },
  });
  const busy = send.isPending || waiting;

  // Enter and the button send alike: nothing empty, nothing while a turn is under way.
  const submit = () => {
    const trimmed = text.trim();
    if (trimmed === '' || busy) return;
    send.mutate({ author: 'customer', text: trimmed, voice });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };
  // Enter sends, Shift+Enter is a new line, as in the field of a reply (the owner, 2026-11-19).
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!sendsOnEnter(event)) return;
    event.preventDefault();
    submit();
  };
  const restart = () => {
    setTurns([]);
    setText('');
    setVoice(false);
    send.reset();
  };

  return (
    <Page
      fill
      title={t('ai.testChat.title')}
      description={t('ai.testChat.intro')}
      actions={
        <Button
          variant="default"
          leftSection={<IconRefresh size={16} aria-hidden />}
          onClick={restart}
          disabled={busy || turns.length === 0}
        >
          {t('ai.testChat.restart')}
        </Button>
      }
    >
      <Paper withBorder style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <Box data-scroll="test-chat" p="sm" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <Stack aria-label={t('ai.testChat.chat')}>
            {turns.length === 0 && <Text c="dimmed">{t('ai.testChat.empty')}</Text>}
            {turns.map((turn, index) => (
              <Stack key={turn.id} gap="xs">
                <CustomerMessage message={turn.message} />
                <TurnOutcome turn={results[index]?.data} error={results[index]?.error} />
              </Stack>
            ))}
          </Stack>
        </Box>
        <Box
          component="form"
          onSubmit={onSubmit}
          noValidate
          p="sm"
          style={{ flex: '0 0 auto', borderTop: '1px solid var(--mantine-color-default-border)' }}
        >
          <Stack gap={6}>
            {send.error !== null && (
              <Alert color="red" role="alert" py={6}>
                {sendError(send.error, t)}
              </Alert>
            )}
            <Group gap="xs" wrap="nowrap" align="flex-end">
              <Textarea
                aria-label={t('ai.testChat.message')}
                placeholder={t('ai.testChat.placeholder')}
                autosize
                minRows={1}
                maxRows={5}
                maxLength={TEST_CHAT_TEXT_MAX}
                value={text}
                onChange={(event) => setText(event.currentTarget.value)}
                onKeyDown={onKeyDown}
                disabled={busy}
                style={{ flex: 1 }}
              />
              <Button type="submit" loading={busy} disabled={text.trim() === ''}>
                {t('ai.testChat.send')}
              </Button>
            </Group>
            <Checkbox
              size="xs"
              label={t('ai.testChat.asVoice')}
              title={t('ai.testChat.asVoiceHint')}
              checked={voice}
              onChange={(event) => setVoice(event.currentTarget.checked)}
              disabled={busy}
            />
          </Stack>
        </Box>
      </Paper>
    </Page>
  );
}
