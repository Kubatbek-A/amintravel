import {
  PROMPT_CONTENT_MAX,
  PromptsErrorCode,
  type PromptSummary,
  type PromptVersionSummary,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import {
  useActivatePromptVersion,
  useAddPromptVersion,
  usePrompts,
  usePromptVersion,
  usePromptVersions,
} from './use-ai.js';

/** The text of a version as it is: line breaks kept, a long one scrolls. */
function PromptText({ content, label }: { content: string; label: string }) {
  return (
    <Text
      component="pre"
      size="sm"
      aria-label={label}
      mah={240}
      p="xs"
      bg="var(--mantine-color-default-hover)"
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        overflowY: 'auto',
        fontFamily: 'inherit',
        margin: 0,
      }}
    >
      {content}
    </Text>
  );
}

/** The text of a refused edit: another administrator's change is named. */
function editErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, PromptsErrorCode.changed)) return t('ai.prompts.changed');
  return errorMessage(error, t);
}

/**
 * A new version of the prompt: its text starts as the active one's. The text and the version it
 * started from are kept as the dialog opened (stage 5, part 1): a change another administrator
 * makes meanwhile is refused by the API (409), not written over; an unchanged text is not offered
 * for saving.
 */
function EditDialog({ prompt, onClose }: { prompt: PromptSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const add = useAddPromptVersion(prompt.key);
  const [start] = useState(() => ({
    content: prompt.active?.content ?? '',
    version: prompt.active?.version ?? null,
  }));
  const [content, setContent] = useState(start.content);
  const [invalid, setInvalid] = useState(false);
  const label = t(`ai.prompts.keys.${prompt.key}.label`);
  const unchanged = content === start.content;
  const unchangedId = useId();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (unchanged) return;
    if (content.trim() === '' || content.length > PROMPT_CONTENT_MAX) {
      setInvalid(true);
      return;
    }
    add.mutate({ content, baseVersion: start.version }, { onSuccess: onClose });
  };

  return (
    <Modal opened onClose={onClose} title={t('ai.prompts.editTitle', { label })} size="xl">
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm">{t(`ai.prompts.keys.${prompt.key}.hint`)}</Text>
          <Text size="sm" c="dimmed">
            {t('ai.prompts.editHint')}
          </Text>
          <Textarea
            label={t('ai.prompts.text')}
            description={t('ai.prompts.length', {
              length: formatDecimal(content.length, 0),
              max: formatDecimal(PROMPT_CONTENT_MAX, 0),
            })}
            // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
            rows={14}
            value={content}
            onChange={(event) => {
              setContent(event.currentTarget.value);
              setInvalid(false);
            }}
            error={
              invalid
                ? t('ai.prompts.invalid', { max: formatDecimal(PROMPT_CONTENT_MAX, 0) })
                : undefined
            }
            data-autofocus
          />
          {add.error && (
            <Alert color="red" role="alert">
              {editErrorMessage(add.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            {unchanged && (
              <Text id={unchangedId} size="sm" c="dimmed">
                {t('ai.prompts.unchanged')}
              </Text>
            )}
            <Button variant="default" onClick={onClose}>
              {t('ai.cancel')}
            </Button>
            <Button
              type="submit"
              loading={add.isPending}
              disabled={unchanged || isApiRequestError(add.error, PromptsErrorCode.changed)}
              aria-describedby={unchanged ? unchangedId : undefined}
            >
              {t('ai.prompts.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** One version of the history: its text on request, and the way back to it. */
function VersionRow({
  version,
  onShow,
  onActivate,
}: {
  version: PromptVersionSummary;
  onShow: () => void;
  onActivate: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Table.Tr>
      <Table.Td>{version.version}</Table.Td>
      <Table.Td>{formatDateTime(version.createdAt)}</Table.Td>
      <Table.Td>{version.createdBy ?? t('ai.prompts.byMigration')}</Table.Td>
      <Table.Td>{formatDecimal(version.length, 0)}</Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          {version.active && (
            <Badge variant="light" color="green">
              {t('ai.prompts.activeBadge')}
            </Badge>
          )}
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('ai.prompts.showVersion', { version: version.version })}
            onClick={onShow}
          >
            {t('ai.prompts.show')}
          </Button>
          {!version.active && (
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label={t('ai.prompts.activateVersion', { version: version.version })}
              onClick={onActivate}
            >
              {t('ai.prompts.activate')}
            </Button>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/** The versions of a prompt, newest first: read one, make an earlier one active again. */
function HistoryDialog({ prompt, onClose }: { prompt: PromptSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const versions = usePromptVersions(prompt.key, true);
  const activate = useActivatePromptVersion(prompt.key);
  const [shown, setShown] = useState<number>();
  const [confirm, setConfirm] = useState<number>();
  const text = usePromptVersion(prompt.key, shown);
  const label = t(`ai.prompts.keys.${prompt.key}.label`);

  let list: ReactNode;
  if (versions.data === undefined && !versions.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (versions.data === undefined) {
    list = (
      <Alert color="red" role="alert">
        {errorMessage(versions.error, t)}
      </Alert>
    );
  } else {
    list = (
      <Stack align="flex-start">
        <Table.ScrollContainer minWidth={560} w="100%">
          <Table striped aria-label={t('ai.prompts.historyTable')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('ai.prompts.version')}</Table.Th>
                <Table.Th>{t('ai.prompts.when')}</Table.Th>
                <Table.Th>{t('ai.prompts.who')}</Table.Th>
                <Table.Th>{t('ai.prompts.characters')}</Table.Th>
                <Table.Th>{t('ai.prompts.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {versions.data.pages
                .flatMap((page) => page.versions)
                .map((version) => (
                  <VersionRow
                    key={version.version}
                    version={version}
                    onShow={() => setShown(version.version)}
                    onActivate={() => setConfirm(version.version)}
                  />
                ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {versions.hasNextPage && (
          <Button
            variant="default"
            loading={versions.isFetchingNextPage}
            onClick={() => void versions.fetchNextPage()}
          >
            {t('ai.more')}
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Modal opened onClose={onClose} title={t('ai.prompts.historyTitle', { label })} size="xl">
      <Stack>
        {confirm !== undefined && (
          <Alert color="yellow" title={t('ai.prompts.confirmTitle', { version: confirm })}>
            <Stack gap="xs">
              <Text size="sm">{t('ai.prompts.confirmText')}</Text>
              {activate.error && (
                <Text size="sm" c="red" role="alert">
                  {errorMessage(activate.error, t)}
                </Text>
              )}
              <Group gap="xs">
                <Button
                  size="xs"
                  loading={activate.isPending}
                  onClick={() =>
                    activate.mutate(confirm, { onSuccess: () => setConfirm(undefined) })
                  }
                >
                  {t('ai.prompts.confirm')}
                </Button>
                <Button size="xs" variant="default" onClick={() => setConfirm(undefined)}>
                  {t('ai.cancel')}
                </Button>
              </Group>
            </Stack>
          </Alert>
        )}
        {list}
        {shown !== undefined && (
          <Stack gap={4}>
            <Title order={4}>{t('ai.prompts.versionText', { version: shown })}</Title>
            {text.data === undefined ? (
              text.isError ? (
                <Alert color="red" role="alert">
                  {errorMessage(text.error, t)}
                </Alert>
              ) : (
                <Loader size="sm" aria-label={t('app.loading')} />
              )
            ) : (
              <PromptText
                content={text.data.content}
                label={t('ai.prompts.versionText', { version: shown })}
              />
            )}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}

/** One prompt: what it is for, its active version, and the ways to change it. */
function PromptCard({ prompt }: { prompt: PromptSummary }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<'edit' | 'history'>();
  const label = t(`ai.prompts.keys.${prompt.key}.label`);
  const { active } = prompt;
  return (
    <Paper withBorder p="md" component="section" aria-label={label}>
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Title order={3}>{label}</Title>
            <Text size="sm" c="dimmed">
              {t(`ai.prompts.keys.${prompt.key}.hint`)}
            </Text>
            <Text size="xs" c="dimmed" ff="monospace">
              {t('ai.prompts.key', { key: prompt.key })}
            </Text>
          </Stack>
          <Group gap="xs">
            <Button size="xs" onClick={() => setDialog('edit')}>
              {t('ai.prompts.edit')}
            </Button>
            <Button size="xs" variant="default" onClick={() => setDialog('history')}>
              {t('ai.prompts.history', { count: prompt.versions })}
            </Button>
          </Group>
        </Group>
        {active === null ? (
          <Text c="dimmed">{t('ai.prompts.noActive')}</Text>
        ) : (
          <>
            <Text size="xs" c="dimmed">
              {t('ai.prompts.activeLine', {
                version: active.version,
                date: formatDateTime(active.createdAt),
                who: active.createdBy ?? t('ai.prompts.byMigration'),
              })}
            </Text>
            <PromptText content={active.content} label={t('ai.prompts.activeText', { label })} />
          </>
        )}
      </Stack>
      {dialog === 'edit' && <EditDialog prompt={prompt} onClose={() => setDialog(undefined)} />}
      {dialog === 'history' && (
        <HistoryDialog prompt={prompt} onClose={() => setDialog(undefined)} />
      )}
    </Paper>
  );
}

/**
 * The prompts of the AI (spec, sections 4 «Управление» and 9; stage 4, part 5): each part with its
 * plain name, what to write in it and its key in small print (stage 5, part 1), and its active
 * text; an edit is a new version made active at once, the history goes back to an earlier one. The
 * rules of prices, leads and safety are code: no text here can drop them.
 */
export function PromptsTab() {
  const { t } = useTranslation();
  const prompts = usePrompts();
  if (prompts.data === undefined && !prompts.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (prompts.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(prompts.error, t)}
        </Alert>
        <Button onClick={() => void prompts.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  return (
    <Stack>
      <Text c="dimmed">{t('ai.prompts.intro')}</Text>
      {prompts.data.prompts.map((prompt) => (
        <PromptCard key={prompt.key} prompt={prompt} />
      ))}
    </Stack>
  );
}
