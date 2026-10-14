import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  KnowledgeErrorCode,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import {
  type ArticleForm,
  articleInput,
  articleProblems,
  charCount,
  formOf,
  languageOf,
  NEW_ARTICLE,
  sameArticle,
} from './knowledge-form.js';
import { useKnowledgeTranslation } from './knowledge-i18n.js';
import { useKnowledgeArticle, useSaveKnowledgeArticle } from './use-knowledge.js';

const count = (value: number) => formatDecimal(value, 0);

/** The text of a failed read or save: another administrator's change and a gone article named. */
function articleErrorMessage(error: unknown, t: TFunction<'knowledge'>, common: TFunction): string {
  if (isApiRequestError(error, KnowledgeErrorCode.changed)) return t('form.changed');
  if (isApiRequestError(error, KnowledgeErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/** An article edited: its id and the version the dialog opened at. */
interface Edit {
  id: string;
  baseVersion: number;
}

/**
 * The fields of an article. What it started from and the version are kept as the dialog opened
 * (as for the prompts, stage 5, part 1): an article read again meanwhile changes neither — a change
 * another administrator made is refused by the API (409), not written over. An unchanged article
 * is not offered for saving; a missing field is named once a save was tried, a limit passed at once.
 */
function ArticleFields({
  start,
  edit,
  onClose,
}: {
  start: ArticleForm;
  edit: Edit | null;
  onClose: () => void;
}) {
  const { t, common } = useKnowledgeTranslation();
  const save = useSaveKnowledgeArticle();
  const [opened] = useState(() => ({ start, edit }));
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const unchangedId = useId();
  const unchanged = sameArticle(form, opened.start);
  const problems = articleProblems(form);
  const shown = (problem: string | undefined) =>
    problem !== undefined && (tried || problem !== 'required');
  const change = <K extends keyof ArticleForm>(field: K, value: ArticleForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const titleError = !shown(problems.title)
    ? undefined
    : problems.title === 'required'
      ? t('form.invalid.titleRequired')
      : t('form.invalid.titleTooLong', { max: count(KNOWLEDGE_TITLE_MAX) });
  const contentError = !shown(problems.content)
    ? undefined
    : problems.content === 'required'
      ? t('form.invalid.contentRequired')
      : t('form.invalid.contentTooLong', { max: count(KNOWLEDGE_CONTENT_MAX) });
  const tagsError =
    problems.tags === undefined
      ? undefined
      : problems.tags === 'tooMany'
        ? t('form.invalid.tooManyTags', { max: KNOWLEDGE_TAGS_MAX })
        : t('form.invalid.tagTooLong', { max: KNOWLEDGE_TAG_MAX });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (unchanged) return;
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const article = articleInput(form);
    save.mutate(
      opened.edit === null
        ? { id: null, article }
        : { id: opened.edit.id, article, baseVersion: opened.edit.baseVersion },
      { onSuccess: onClose },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack>
        <Text size="sm" c="dimmed">
          {t('form.hint')}
        </Text>
        <TextInput
          label={t('form.title')}
          description={t('form.titleHint')}
          value={form.title}
          onChange={(event) => change('title', event.currentTarget.value)}
          error={titleError}
          data-autofocus
        />
        <NativeSelect
          label={t('form.language')}
          description={t('form.languageHint')}
          value={form.language}
          data={KNOWLEDGE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) }))}
          onChange={(event) => change('language', languageOf(event.currentTarget.value))}
        />
        <TextInput
          label={t('form.tags')}
          description={form.language === 'ky' ? t('form.tagsHintKy') : t('form.tagsHint')}
          value={form.tags}
          onChange={(event) => change('tags', event.currentTarget.value)}
          error={tagsError}
        />
        <Textarea
          label={t('form.content')}
          description={t('form.length', {
            length: count(charCount(form.content)),
            max: count(KNOWLEDGE_CONTENT_MAX),
          })}
          // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
          rows={14}
          value={form.content}
          onChange={(event) => change('content', event.currentTarget.value)}
          error={contentError}
        />
        <Checkbox
          label={t('form.active')}
          checked={form.active}
          onChange={(event) => change('active', event.currentTarget.checked)}
        />
        {save.error && (
          <Alert color="red" role="alert">
            {articleErrorMessage(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          {unchanged && (
            <Text id={unchangedId} size="sm" c="dimmed">
              {opened.edit === null ? t('form.empty') : t('form.unchanged')}
            </Text>
          )}
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            loading={save.isPending}
            disabled={unchanged || isApiRequestError(save.error, KnowledgeErrorCode.changed)}
            aria-describedby={unchanged ? unchangedId : undefined}
          >
            {t('form.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/**
 * The dialog of an article (stage 5, part 3): a new one (`id` null), or one read afresh when the
 * dialog opens — the list has no texts, and the version the edit begins from is the one read now.
 */
export function ArticleDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, common } = useKnowledgeTranslation();
  const article = useKnowledgeArticle(id);
  let body: ReactNode;
  if (id === null) {
    body = <ArticleFields start={NEW_ARTICLE} edit={null} onClose={onClose} />;
  } else if (article.data !== undefined) {
    body = (
      <ArticleFields
        start={formOf(article.data)}
        edit={{ id, baseVersion: article.data.version }}
        onClose={onClose}
      />
    );
  } else if (article.isError) {
    body = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {articleErrorMessage(article.error, t, common)}
        </Alert>
        <Button onClick={() => void article.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    body = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  }
  return (
    <Modal
      opened
      onClose={onClose}
      title={id === null ? t('form.newTitle') : t('form.editTitle')}
      size="xl"
      // A click beside the dialog must not lose a text typed in it: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      {body}
    </Modal>
  );
}
