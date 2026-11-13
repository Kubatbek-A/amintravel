import {
  KNOWLEDGE_ARTICLE_CHARS,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_QUERY_MAX,
  KNOWLEDGE_RESULTS_CHARS,
  KNOWLEDGE_RESULTS_MAX,
  type KnowledgeLanguage,
  type KnowledgeSearchResponse,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Collapse,
  Group,
  Loader,
  NativeSelect,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconSearch } from '@tabler/icons-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import type { KnowledgeQuestion } from '../api/knowledge.js';
import { formatDay, formatDecimal } from '../format.js';
import { ArticleText } from './article-text.js';
import { charCount, languageOf } from './knowledge-form.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeSearch } from './use-knowledge.js';

/** The answer of the search as the AI gets it: the articles, or what to do when there are none. */
function Answer({ answer }: { answer: KnowledgeSearchResponse }) {
  const { t } = useKnowledgeTranslation();
  if (answer.status === 'not_found') {
    return (
      <Stack gap={4}>
        <Text role="status">{t('check.notFound')}</Text>
        <ArticleText content={answer.message ?? ''} label={t('check.answer')} />
      </Stack>
    );
  }
  return (
    <Stack gap="xs">
      <Text role="status">{t('check.found', { n: answer.articles.length })}</Text>
      {answer.articles.map((article) => (
        <Paper key={article.id} withBorder p="sm" component="article" aria-label={article.title}>
          <Stack gap={4}>
            <Text fw={600}>{article.title}</Text>
            <Text size="xs" c="dimmed">
              {t('check.updated', { date: formatDay(article.updated) })}
            </Text>
            <ArticleText
              content={article.content}
              label={t('check.articleText', { title: article.title })}
            />
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

/**
 * «Проверить поиск» (stage 5, part 3): a question as a customer would ask it, in the customer's
 * language, and exactly what the tool `search_knowledge_base` would give the AI for it — at most
 * KNOWLEDGE_RESULTS_MAX articles, cut as the AI reads them. A question asked while another is in
 * flight drops the earlier request; the same question again asks again (an article may have
 * changed).
 */
export function SearchCheck() {
  const { t, common } = useKnowledgeTranslation();
  /** Folded at first: the list of the articles is what the page is for (stage 9, part 2). */
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<KnowledgeLanguage>('ru');
  const [problem, setProblem] = useState<'required' | 'tooLong'>();
  const [question, setQuestion] = useState<KnowledgeQuestion | null>(null);
  const search = useKnowledgeSearch(question);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const q = text.trim();
    if (q === '') {
      setProblem('required');
      return;
    }
    if (charCount(q) > KNOWLEDGE_QUERY_MAX) {
      setProblem('tooLong');
      return;
    }
    if (question !== null && question.q === q && question.language === language) {
      void search.refetch();
      return;
    }
    setQuestion({ q, language });
  };

  let answer: ReactNode = null;
  if (question !== null) {
    if (search.isError) {
      answer = (
        <Alert color="red" role="alert">
          {errorMessage(search.error, common)}
        </Alert>
      );
    } else if (search.data === undefined) {
      answer = <Loader size="sm" aria-label={common('app.loading')} />;
    } else {
      answer = <Answer answer={search.data} />;
    }
  }

  return (
    <Paper withBorder p="sm" component="section" aria-label={t('check.title')}>
      <UnstyledButton
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        w="100%"
        data-check-toggle
      >
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <IconSearch size={18} aria-hidden />
            <Title order={4}>{t('check.title')}</Title>
          </Group>
          {open ? (
            <IconChevronUp size={18} aria-hidden />
          ) : (
            <IconChevronDown size={18} aria-hidden />
          )}
        </Group>
      </UnstyledButton>
      <Collapse expanded={open}>
        <Stack gap="sm" pt="sm">
          <Text size="sm" c="dimmed">
            {t('check.intro', {
              results: KNOWLEDGE_RESULTS_MAX,
              article: formatDecimal(KNOWLEDGE_ARTICLE_CHARS, 0),
              total: formatDecimal(KNOWLEDGE_RESULTS_CHARS, 0),
            })}
          </Text>
          <form onSubmit={onSubmit} noValidate>
            <Stack gap="xs" align="flex-start">
              <Group align="flex-start" wrap="wrap" w="100%">
                <TextInput
                  flex={1}
                  miw={240}
                  label={t('check.query')}
                  description={t('check.queryHint')}
                  value={text}
                  onChange={(event) => {
                    setText(event.currentTarget.value);
                    setProblem(undefined);
                  }}
                  error={
                    problem === undefined
                      ? undefined
                      : problem === 'required'
                        ? t('check.required')
                        : t('check.tooLong', { max: formatDecimal(KNOWLEDGE_QUERY_MAX, 0) })
                  }
                />
                <NativeSelect
                  label={t('check.language')}
                  description={t('check.languageHint')}
                  value={language}
                  data={KNOWLEDGE_LANGUAGES.map((value) => ({
                    value,
                    label: t(`languages.${value}`),
                  }))}
                  onChange={(event) => setLanguage(languageOf(event.currentTarget.value))}
                />
              </Group>
              {/* Not disabled while a question is in flight: another may be asked, dropping it. */}
              <Button type="submit" variant="default">
                {t('check.run')}
              </Button>
            </Stack>
          </form>
          <div>{answer}</div>
        </Stack>
      </Collapse>
    </Paper>
  );
}
