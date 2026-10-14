import {
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TITLE_MAX,
  type KnowledgeArticleSummary,
  type KnowledgeLanguage,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  NativeSelect,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeFilter } from '../api/knowledge.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { ArticleDialog } from './article-dialog.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeArticles } from './use-knowledge.js';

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

/** One article of the list: title and tags, language, length, last change, state; its actions. */
function ArticleRow({ article, onEdit }: { article: KnowledgeArticleSummary; onEdit: () => void }) {
  const { t } = useKnowledgeTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text size="sm" fw={500}>
          {article.title}
        </Text>
        {article.tags.length > 0 && (
          <Text size="xs" c="dimmed">
            {t('tags', { tags: article.tags.join(', ') })}
          </Text>
        )}
      </Table.Td>
      <Table.Td>{t(`languages.${article.language}`)}</Table.Td>
      <Table.Td>{formatDecimal(article.length, 0)}</Table.Td>
      <Table.Td>{formatDateTime(article.updatedAt)}</Table.Td>
      <Table.Td>
        <Badge variant="light" color={article.active ? 'green' : 'gray'}>
          {article.active ? t('active') : t('inactive')}
        </Badge>
      </Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('editArticle', { title: article.title })}
            onClick={onEdit}
          >
            {t('edit')}
          </Button>
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The knowledge base of the AI (spec, sections 4 «Управление», 7 and 9; stage 5, part 3),
 * administrators only: the articles page by page, newest first, found by the words of a title or a
 * tag, by language and by state; an article written or edited in its dialog.
 */
export function KnowledgeTab() {
  const { t, common } = useKnowledgeTranslation();
  const [query, setQuery] = useState('');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const [language, setLanguage] = useState<KnowledgeLanguage | null>(null);
  const [state, setState] = useState<StateFilter>(ANY);
  // undefined: no dialog; null: a new article; an id: that article.
  const [editing, setEditing] = useState<string | null>();
  const filter: KnowledgeFilter = {
    q: words,
    language,
    active: state === ANY ? null : state === 'on',
  };
  const articles = useKnowledgeArticles(filter);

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
  } else {
    const rows = articles.data.pages.flatMap((page) => page.articles);
    const filtered = words !== '' || language !== null || state !== ANY;
    if (rows.length === 0 && !filtered) {
      list = <EmptyBase onCreate={() => setEditing(null)} />;
    } else if (rows.length === 0) {
      list = <Text c="dimmed">{t('nothingFound')}</Text>;
    } else {
      list = (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={760} w="100%">
            <Table striped aria-label={t('table')} aria-busy={articles.isPlaceholderData}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('title')}</Table.Th>
                  <Table.Th>{t('language')}</Table.Th>
                  <Table.Th>{t('characters')}</Table.Th>
                  <Table.Th>{t('updated')}</Table.Th>
                  <Table.Th>{t('state')}</Table.Th>
                  <Table.Th>{t('actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((article) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    onEdit={() => setEditing(article.id)}
                  />
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {articles.hasNextPage && (
            <Button
              variant="default"
              loading={articles.isFetchingNextPage}
              onClick={() => void articles.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
    }
  }

  return (
    <Stack>
      <Text c="dimmed">{t('intro')}</Text>
      <Group align="flex-end" wrap="wrap">
        <TextInput
          label={t('filters.query')}
          description={t('filters.queryHint')}
          value={query}
          maxLength={KNOWLEDGE_TITLE_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          w={280}
        />
        <NativeSelect
          label={t('filters.language')}
          value={language ?? ANY}
          data={[
            { value: ANY, label: t('filters.anyLanguage') },
            ...KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) })),
          ]}
          onChange={(event) =>
            setLanguage(
              KNOWLEDGE_LANGUAGES.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          label={t('filters.state')}
          value={state}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) =>
            setState(STATES.find((item) => item === event.currentTarget.value) ?? ANY)
          }
        />
        <Button onClick={() => setEditing(null)}>{t('create')}</Button>
      </Group>
      {list}
      {editing !== undefined && (
        <ArticleDialog id={editing} onClose={() => setEditing(undefined)} />
      )}
    </Stack>
  );
}
