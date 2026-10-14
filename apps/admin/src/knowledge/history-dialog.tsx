import type { KnowledgeArticleSummary, KnowledgeVersionSummary } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { ArticleText } from './article-text.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import {
  useActivateKnowledgeVersion,
  useKnowledgeVersion,
  useKnowledgeVersions,
} from './use-knowledge.js';

/** One version of the history: its text on request, and the way back to it. */
function VersionRow({
  version,
  current,
  onShow,
  onRestore,
}: {
  version: KnowledgeVersionSummary;
  current: boolean;
  onShow: () => void;
  onRestore: () => void;
}) {
  const { t } = useKnowledgeTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        {version.version}
        {version.restoredFrom !== null && (
          <Text span size="xs" c="dimmed">
            {` (${t('versions.copyOf', { version: version.restoredFrom })})`}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{formatDateTime(version.createdAt)}</Table.Td>
      <Table.Td>{version.createdBy ?? t('versions.removedAccount')}</Table.Td>
      <Table.Td>{version.title}</Table.Td>
      <Table.Td>{formatDecimal(version.length, 0)}</Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          {current && (
            <Badge variant="light" color="green">
              {t('versions.current')}
            </Badge>
          )}
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('versions.showVersion', { version: version.version })}
            onClick={onShow}
          >
            {t('versions.show')}
          </Button>
          {!current && (
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label={t('versions.restoreVersion', { version: version.version })}
              onClick={onRestore}
            >
              {t('versions.restore')}
            </Button>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The versions of an article, newest first (stage 5, part 3): read one, go back to an earlier one —
 * its copy becomes the next version, after a question. Every edit and every way back is the next
 * number, so the newest version is the current one.
 */
export function HistoryDialog({
  article,
  onClose,
}: {
  article: KnowledgeArticleSummary;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const versions = useKnowledgeVersions(article.id);
  const restore = useActivateKnowledgeVersion(article.id);
  const [shown, setShown] = useState<number>();
  const [confirm, setConfirm] = useState<number>();
  const text = useKnowledgeVersion(article.id, shown);

  let list: ReactNode;
  if (versions.data === undefined && !versions.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (versions.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(versions.error, common)}
        </Alert>
        <Button onClick={() => void versions.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const all = versions.data.pages.flatMap((page) => page.versions);
    const current = all[0]?.version;
    list = (
      <Stack align="flex-start">
        <Table.ScrollContainer minWidth={640} w="100%">
          <Table striped aria-label={t('versions.table')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('versions.version')}</Table.Th>
                <Table.Th>{t('versions.when')}</Table.Th>
                <Table.Th>{t('versions.who')}</Table.Th>
                <Table.Th>{t('title')}</Table.Th>
                <Table.Th>{t('characters')}</Table.Th>
                <Table.Th>{t('actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {all.map((version) => (
                <VersionRow
                  key={version.version}
                  version={version}
                  current={version.version === current}
                  onShow={() => setShown(version.version)}
                  onRestore={() => {
                    setConfirm(version.version);
                    setShown(version.version);
                  }}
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
            {t('more')}
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('versions.heading', { title: article.title })}
      size="xl"
    >
      <Stack>
        {confirm !== undefined && (
          <Alert color="yellow" title={t('versions.confirmTitle', { version: confirm })}>
            <Stack gap="xs">
              <Text size="sm">
                {article.active ? t('versions.confirmText') : t('versions.confirmTextOff')}
              </Text>
              {restore.error && (
                <Text size="sm" c="red" role="alert">
                  {errorMessage(restore.error, common)}
                </Text>
              )}
              <Group gap="xs">
                <Button
                  size="xs"
                  // The question is above the list: focus (and the screen) goes to it.
                  autoFocus
                  loading={restore.isPending}
                  onClick={() =>
                    restore.mutate(confirm, { onSuccess: () => setConfirm(undefined) })
                  }
                >
                  {t('versions.confirm')}
                </Button>
                <Button size="xs" variant="default" onClick={() => setConfirm(undefined)}>
                  {t('cancel')}
                </Button>
              </Group>
            </Stack>
          </Alert>
        )}
        {list}
        {shown !== undefined && (
          <Stack gap={4}>
            <Title order={4}>{t('versions.versionText', { version: shown })}</Title>
            {text.data === undefined ? (
              text.isError ? (
                <Alert color="red" role="alert">
                  {errorMessage(text.error, common)}
                </Alert>
              ) : (
                <Loader size="sm" aria-label={common('app.loading')} />
              )
            ) : (
              <>
                <Text fw={500}>{text.data.title}</Text>
                <Text size="xs" c="dimmed">
                  {`${t(`languages.${text.data.language}`)} · ${
                    text.data.tags.length > 0
                      ? t('tags', { tags: text.data.tags.join(', ') })
                      : t('versions.noTags')
                  }`}
                </Text>
                <ArticleText
                  content={text.data.content}
                  label={t('versions.versionText', { version: shown })}
                />
              </>
            )}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
