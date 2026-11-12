import {
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticleSummary,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconEyeOff, IconHistory, IconPencil, IconPlus, IconSearch } from '@tabler/icons-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeFilter } from '../api/knowledge.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { EmptyState, LoadMore } from '../ui/list-state.js';
import { ArticleDialog } from './article-dialog.js';
import { HistoryDialog } from './history-dialog.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { SearchCheck } from './search-check.js';
import { useDisableKnowledgeArticle, useKnowledgeArticles } from './use-knowledge.js';

/** What customers ask an agency besides tours: the topics an empty knowledge base suggests. */
const TOPICS = ['visa', 'documents', 'payment', 'cancel', 'insurance'] as const;
const ANY = 'any';
const STATES = [ANY, 'on', 'off'] as const;
type StateFilter = (typeof STATES)[number];
/** The list asks again this long after the last key of its search, not on every key. */
export const QUERY_DEBOUNCE_MS = 300;

/** No article yet: what to begin with, and the way to the first one. */
function EmptyBase({ onCreate }: { onCreate: () => void }) {
  const { t } = useKnowledgeTranslation();
  return (
    <Paper withBorder p="md" component="section" aria-label={t('empty.title')}>
      <Stack gap="xs" align="flex-start">
        <Title order={3}>{t('empty.title')}</Title>
        <Text size="sm">{t('empty.text')}</Text>
        <List size="sm" spacing={4}>
          {TOPICS.map((topic) => (
            <List.Item key={topic}>{t(`empty.topics.${topic}`)}</List.Item>
          ))}
        </List>
        <Button onClick={onCreate}>{t('empty.first')}</Button>
      </Stack>
    </Paper>
  );
}

/** The actions of an article: edit, its history, switching it off — in the menu of its row. */
function ArticleMenu({
  article,
  onEdit,
  onHistory,
  onDisable,
}: {
  article: KnowledgeArticleSummary;
  onEdit: () => void;
  onHistory: () => void;
  onDisable: () => void;
}) {
  const { t } = useKnowledgeTranslation();
  return (
    <Group gap={2} wrap="nowrap" justify="flex-end">
      <Tooltip label={t('edit')}>
        <ActionIcon aria-label={t('editArticle', { title: article.title })} onClick={onEdit}>
          <IconPencil size={16} aria-hidden />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t('history')}>
        <ActionIcon aria-label={t('historyOf', { title: article.title })} onClick={onHistory}>
          <IconHistory size={16} aria-hidden />
        </ActionIcon>
      </Tooltip>
      {article.active && (
        <Tooltip label={t('disable')}>
          <ActionIcon
            color="red"
            aria-label={t('disableArticle', { title: article.title })}
            onClick={onDisable}
          >
            <IconEyeOff size={16} aria-hidden />
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  );
}

/** Switching an article off, after a question: the AI no longer finds it, its versions stay. */
function DisableDialog({
  article,
  onClose,
}: {
  article: KnowledgeArticleSummary;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const disable = useDisableKnowledgeArticle();
  return (
    <Modal opened onClose={onClose} title={t('disableDialog.title')}>
      <Stack>
        <Text size="sm">{t('disableDialog.text', { title: article.title })}</Text>
        {disable.error && (
          <Alert color="red" role="alert">
            {errorMessage(disable.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={disable.isPending}
            onClick={() => disable.mutate(article.id, { onSuccess: onClose })}
          >
            {t('disableDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The dialog open over the list, if any. */
type Dialog =
  | { kind: 'edit'; id: string | null }
  | { kind: 'history'; article: KnowledgeArticleSummary }
  | { kind: 'disable'; article: KnowledgeArticleSummary };

/**
 * The knowledge base of the AI (spec, sections 4 «Управление», 7 and 9; stage 5, part 3),
 * administrators only: the articles page by page, newest first, found by the words of a title or a
 * tag, by language and by state — all three in the address (`?q`, `?lang`, `?state`; stage 9,
 * part 2); a click on a row opens it; an article written or edited in its dialog, its history and the
 * way back, switching it off; «Проверить поиск» — what the AI would get for a question.
 */
export function KnowledgeTab() {
  const { t, common } = useKnowledgeTranslation();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const language = KNOWLEDGE_LANGUAGES.find((item) => item === params.get('lang')) ?? null;
  const state: StateFilter = STATES.find((item) => item === params.get('state')) ?? ANY;
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => setDialog(undefined);
  const write = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (words !== (params.get('q') ?? '')) write('q', words);
    // Only the typing writes the search into the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);
  const filter: KnowledgeFilter = {
    q: words,
    language,
    active: state === ANY ? null : state === 'on',
  };
  const articles = useKnowledgeArticles(filter);
  const rows = articles.data?.pages.flatMap((page) => page.articles) ?? [];
  const filtered = words !== '' || language !== null || state !== ANY;
  const columns: Column<KnowledgeArticleSummary>[] = [
    {
      key: 'title',
      header: t('title'),
      cell: (article) => (
        <>
          <Text size="sm" fw={500}>
            {article.title}
          </Text>
          {article.tags.length > 0 && (
            <Text size="xs" c="dimmed">
              {t('tags', { tags: article.tags.join(', ') })}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'language',
      header: t('language'),
      cell: (article) => <Text size="sm">{t(`languages.${article.language}`)}</Text>,
    },
    {
      key: 'state',
      header: t('state'),
      cell: (article) => (
        <Badge variant="light" color={article.active ? 'green' : 'gray'}>
          {article.active ? t('active') : t('inactive')}
        </Badge>
      ),
    },
    {
      key: 'characters',
      header: t('characters'),
      from: 1200,
      align: 'right',
      cell: (article) => <Text size="sm">{formatDecimal(article.length, 0)}</Text>,
    },
    {
      key: 'updated',
      header: t('updated'),
      from: 1200,
      cell: (article) => (
        <Text size="xs" c="dimmed">
          {formatDateTime(article.updatedAt)}
        </Text>
      ),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('actions')}</VisuallyHidden>,
      width: 120,
      cell: (article) => (
        <ArticleMenu
          article={article}
          onEdit={() => setDialog({ kind: 'edit', id: article.id })}
          onHistory={() => setDialog({ kind: 'history', article })}
          onDisable={() => setDialog({ kind: 'disable', article })}
        />
      ),
    },
  ];

  let list: ReactNode;
  if (articles.data === undefined && !articles.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (articles.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(articles.error, common)}
        </Alert>
        <Button onClick={() => void articles.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else if (rows.length === 0 && !filtered) {
    list = <EmptyBase onCreate={() => setDialog({ kind: 'edit', id: null })} />;
  } else if (rows.length === 0) {
    list = <EmptyState title={t('nothingFound')} />;
  } else {
    list = (
      <>
        <DataTable
          rows={rows}
          rowKey={(article) => article.id}
          columns={columns}
          label={t('table')}
          busy={articles.isPlaceholderData}
          dimmed={(article) => !article.active}
          onRowClick={(article) => setDialog({ kind: 'edit', id: article.id })}
        />
        <LoadMore
          hasNextPage={articles.hasNextPage}
          isFetchingNextPage={articles.isFetchingNextPage}
          fetchNextPage={() => void articles.fetchNextPage()}
          shown={rows.length}
        />
      </>
    );
  }

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed" mt={-8}>
        {t('intro')}
      </Text>
      <SearchCheck />
      <Group align="flex-end" wrap="wrap" gap="sm">
        <TextInput
          aria-label={t('filters.query')}
          placeholder={t('filters.queryHint')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={query}
          maxLength={KNOWLEDGE_TITLE_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          style={{ flex: '1 1 220px' }}
        />
        <NativeSelect
          aria-label={t('filters.language')}
          value={language ?? ANY}
          w={150}
          data={[
            { value: ANY, label: t('filters.anyLanguage') },
            ...KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) })),
          ]}
          onChange={(event) =>
            write(
              'lang',
              KNOWLEDGE_LANGUAGES.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          aria-label={t('filters.state')}
          value={state}
          w={150}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) => {
            const value = STATES.find((item) => item === event.currentTarget.value) ?? ANY;
            write('state', value === ANY ? null : value);
          }}
        />
        <Button
          ml="auto"
          leftSection={<IconPlus size={16} aria-hidden />}
          onClick={() => setDialog({ kind: 'edit', id: null })}
          data-article-new
        >
          {t('create')}
        </Button>
      </Group>
      {list}
      {dialog?.kind === 'edit' && <ArticleDialog id={dialog.id} onClose={close} />}
      {dialog?.kind === 'history' && <HistoryDialog article={dialog.article} onClose={close} />}
      {dialog?.kind === 'disable' && <DisableDialog article={dialog.article} onClose={close} />}
    </Stack>
  );
}
