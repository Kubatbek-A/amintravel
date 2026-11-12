import type { AiRunView, AiToolCallView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Code,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { getAiTrace } from '../api/ai-trace.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';

/** The tools the panel names in words; another one shows by its name in the code. */
const KNOWN_TOOLS = [
  'get_search_options',
  'search_tours',
  'get_offer_details',
  'create_lead',
  'handoff_to_human',
  'search_knowledge_base',
] as const;

/** Cache key of the trace of a reply: a trace does not change once its turn is over. */
export const aiTraceKey = (messageId: string) => ['ai-trace', messageId] as const;

const COLOR: Record<AiRunView['status'], string> = {
  running: 'blue',
  replied: 'green',
  superseded: 'gray',
  failed: 'red',
  interrupted: 'orange',
};

/** `search_tours` → `Поиск туров (search_tours)`. */
function toolName(name: string, t: TFunction): string {
  const known = KNOWN_TOOLS.find((tool) => tool === name);
  return known === undefined ? name : `${t(`conversations.trace.tools.${known}`)} (${name})`;
}

const seconds = (ms: number): string => formatDecimal(ms / 1000, 1);

/** Lines of a long JSON shown before «Показать полностью». */
export const JSON_PREVIEW_LINES = 8;

/**
 * What a tool was given or gave back, as the model saw it: the first lines, and the rest on
 * «Показать полностью» — in the conversation itself, never in a box of its own that scrolls.
 */
function Json({ label, value }: { label: string; value: unknown }) {
  const { t } = useTranslation();
  const [full, setFull] = useState(false);
  const lines = JSON.stringify(value, null, 2).split('\n');
  const long = lines.length > JSON_PREVIEW_LINES;
  const shown = full || !long ? lines : lines.slice(0, JSON_PREVIEW_LINES);
  return (
    <Stack gap={2}>
      <Text size="xs" fw={600}>
        {label}
      </Text>
      <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {shown.join('\n')}
        {long && !full ? '\n…' : ''}
      </Code>
      {long && (
        <Button
          variant="subtle"
          size="compact-xs"
          w="fit-content"
          onClick={() => setFull((value) => !value)}
        >
          {full ? t('ui.collapse') : t('ui.showAll')}
        </Button>
      )}
    </Stack>
  );
}

function ToolCall({ call }: { call: AiToolCallView }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="xs" radius="sm">
      <Stack gap={4}>
        <Group gap="xs">
          <Text size="sm" fw={600}>
            {t('conversations.trace.call', {
              step: call.step,
              name: toolName(call.name, t),
              seconds: seconds(call.durationMs),
            })}
          </Text>
          <Badge size="xs" variant="light" color={call.status === 'ok' ? 'green' : 'red'}>
            {call.status === 'ok'
              ? t('conversations.trace.callOk')
              : t('conversations.trace.callError', { code: call.error ?? '—' })}
          </Badge>
        </Group>
        <Json label={t('conversations.trace.input')} value={call.input} />
        {call.output === null ? (
          <Text size="xs" c="dimmed">
            {t('conversations.trace.noOutput')}
          </Text>
        ) : (
          <Json label={t('conversations.trace.output')} value={call.output} />
        )}
      </Stack>
    </Paper>
  );
}

function Run({ run, number, count }: { run: AiRunView; number: number; count: number }) {
  const { t } = useTranslation();
  const versions = Object.entries(run.promptVersions)
    .map(([key, version]) => `${key} v${version}`)
    .join(', ');
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Text size="sm" fw={600}>
          {t('conversations.trace.run', { number, count })}
        </Text>
        <Badge size="xs" variant="light" color={COLOR[run.status]}>
          {t(`conversations.trace.statuses.${run.status}`)}
        </Badge>
        {run.reply && (
          <Badge size="xs" variant="outline">
            {t('conversations.trace.thisReply')}
          </Badge>
        )}
        <Text size="xs" c="dimmed">
          {formatDateTime(run.createdAt)}
        </Text>
      </Group>
      <Text size="xs">
        {t('conversations.trace.model', { model: run.model, effort: run.effort })}
      </Text>
      <Text size="xs">
        {t('conversations.trace.usage', {
          steps: run.steps,
          input: formatDecimal(run.inputTokens),
          cacheRead: formatDecimal(run.cacheReadTokens),
          cacheWrite: formatDecimal(run.cacheWriteTokens),
          output: formatDecimal(run.outputTokens),
          reasoning: formatDecimal(run.reasoningTokens),
        })}
      </Text>
      <Text size="xs">
        {run.durationMs === null
          ? t('conversations.trace.costOnly', { cost: formatDecimal(run.costUsd, 6) })
          : t('conversations.trace.time', {
              seconds: seconds(run.durationMs),
              cost: formatDecimal(run.costUsd, 6),
            })}
      </Text>
      {versions !== '' && (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.prompts', { versions })}
        </Text>
      )}
      {run.error !== null && (
        <Text size="xs" c="red">
          {t('conversations.trace.error', { code: run.error })}
        </Text>
      )}
      {run.toolCallsRemoved ? (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.removed')}
        </Text>
      ) : run.toolCalls.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.noCalls')}
        </Text>
      ) : (
        run.toolCalls.map((call) => <ToolCall key={call.id} call={call} />)
      )}
    </Stack>
  );
}

/**
 * The trace of the AI's turn behind a reply (spec, section 9: «трассировка действий AI»; stage 4,
 * part 5): every pass of the turn with its model, tokens, time and cost, and the calls of tools
 * with what they were given and gave back. Read when opened, kept while the conversation is open.
 */
export function AiTracePanel({ messageId, id }: { messageId: string; id: string }) {
  const { t } = useTranslation();
  const trace = useQuery({
    queryKey: aiTraceKey(messageId),
    queryFn: ({ signal }) => getAiTrace(messageId, signal),
    staleTime: 60_000,
  });
  let content: ReactNode;
  if (trace.data === undefined && !trace.isError) {
    content = (
      <Center py="xs">
        <Loader size="sm" aria-label={t('app.loading')} />
      </Center>
    );
  } else if (trace.data === undefined) {
    content = (
      <Alert color={isApiRequestError(trace.error, 'NOT_FOUND') ? 'gray' : 'red'}>
        {isApiRequestError(trace.error, 'NOT_FOUND')
          ? t('conversations.trace.none')
          : errorMessage(trace.error, t)}
      </Alert>
    );
  } else {
    const { runs } = trace.data;
    content = runs.map((run, index) => (
      <Run key={run.id} run={run} number={index + 1} count={runs.length} />
    ));
  }
  return (
    <Stack
      id={id}
      gap="xs"
      role="region"
      aria-label={t('conversations.trace.label')}
      pt="xs"
      style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
    >
      {content}
    </Stack>
  );
}
