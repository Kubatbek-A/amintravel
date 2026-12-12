import {
  EXCURSION_PHOTO_MAX_BYTES,
  EXCURSION_PHOTO_TYPES,
  EXCURSION_POSTER_FACTS_MAX,
  EXCURSION_POSTER_PHOTOS_MAX,
  EXCURSION_POSTER_TEXT_MAX,
  EXCURSION_POSTER_TITLE_MAX,
  EXCURSION_POSTERS_MAX,
  EXCURSION_PROGRAM_MAX_BYTES,
  EXCURSION_PROGRAM_TYPE,
  type ExcursionPoster,
  type ExcursionTour,
  ExcursionTourErrorCode,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  FileButton,
  Group,
  Image,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { IconFileTypePdf, IconPencil, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type FormEvent, useId, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import {
  useDeleteExcursionFile,
  useDeleteExcursionPoster,
  useSaveExcursionPoster,
  useUploadExcursionProgram,
  useUploadPosterPhoto,
} from './use-excursions.js';

/** Megabytes of a limit, as the managers read it. */
const megabytes = (bytes: number) => Math.round(bytes / (1024 * 1024));

/** What the API's refusal of a poster or a file says to a manager. */
function mediaError(error: unknown, t: TFunction<'excursions'>, common: TFunction): string {
  if (isApiRequestError(error, ExcursionTourErrorCode.posterOverlap)) return t('media.overlap');
  if (isApiRequestError(error, ExcursionTourErrorCode.fileType)) return t('media.fileType');
  if (
    isApiRequestError(error, ExcursionTourErrorCode.fileTooLarge) ||
    (isApiRequestError(error) && error.status === 413)
  ) {
    return t('media.tooLarge', { mb: megabytes(EXCURSION_PROGRAM_MAX_BYTES) });
  }
  if (isApiRequestError(error, ExcursionTourErrorCode.tooManyPhotos)) {
    return t('media.tooManyPhotos', { max: EXCURSION_POSTER_PHOTOS_MAX });
  }
  if (isApiRequestError(error, ExcursionTourErrorCode.tooManyPosters)) {
    return t('media.tooManyPosters', { max: EXCURSION_POSTERS_MAX });
  }
  if (isApiRequestError(error, ExcursionTourErrorCode.noStorage)) return t('media.noStorage');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/** The fields of a poster as typed. */
interface PosterForm {
  title: string;
  text: string;
  facts: string;
  startsOn: string;
  endsOn: string;
}

const formOf = (poster: ExcursionPoster | null): PosterForm => ({
  title: poster?.title ?? '',
  text: poster?.text ?? '',
  facts: poster?.facts ?? '',
  startsOn: poster?.startsOn ?? '',
  endsOn: poster?.endsOn ?? '',
});

/** The form of a poster: a new one (`poster` null) or one to change. */
function PosterFields({
  tourId,
  poster,
  onDone,
}: {
  tourId: string;
  poster: ExcursionPoster | null;
  onDone: () => void;
}) {
  const { t, common } = useExcursionsTranslation();
  const save = useSaveExcursionPoster(tourId);
  const [form, setForm] = useState(() => formOf(poster));
  const [tried, setTried] = useState(false);
  const titleId = useId();
  const change = <K extends keyof PosterForm>(field: K, value: PosterForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));
  const required = (value: string) =>
    tried && value.trim() === '' ? t('form.required') : undefined;
  const reversed = form.startsOn !== '' && form.endsOn !== '' && form.endsOn < form.startsOn;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setTried(true);
    const empty = [form.title, form.text, form.startsOn, form.endsOn].some((v) => v.trim() === '');
    if (empty || reversed) return;
    save.mutate(
      {
        posterId: poster?.id ?? null,
        poster: {
          title: form.title.trim(),
          text: form.text,
          facts: form.facts.trim() === '' ? null : form.facts.trim(),
          startsOn: form.startsOn,
          endsOn: form.endsOn,
        },
      },
      { onSuccess: onDone },
    );
  };

  return (
    <Box component="form" onSubmit={onSubmit} noValidate aria-labelledby={titleId}>
      <Stack gap="sm">
        <Text id={titleId} fw={600} size="sm">
          {poster === null ? t('media.newPoster') : t('media.editPoster', { title: poster.title })}
        </Text>
        <TextInput
          label={t('media.title')}
          description={t('media.titleHint')}
          value={form.title}
          maxLength={EXCURSION_POSTER_TITLE_MAX}
          onChange={(event) => change('title', event.currentTarget.value)}
          error={required(form.title)}
        />
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <TextInput
            type="date"
            label={t('media.startsOn')}
            value={form.startsOn}
            onChange={(event) => change('startsOn', event.currentTarget.value)}
            error={required(form.startsOn)}
          />
          <TextInput
            type="date"
            label={t('media.endsOn')}
            value={form.endsOn}
            onChange={(event) => change('endsOn', event.currentTarget.value)}
            error={required(form.endsOn) ?? (reversed ? t('media.reversed') : undefined)}
          />
        </SimpleGrid>
        <Textarea
          label={t('media.text')}
          description={t('media.textHint', {
            length: [...form.text].length,
            max: EXCURSION_POSTER_TEXT_MAX,
          })}
          autosize
          minRows={6}
          maxRows={16}
          maxLength={EXCURSION_POSTER_TEXT_MAX}
          value={form.text}
          onChange={(event) => change('text', event.currentTarget.value)}
          error={required(form.text)}
        />
        <Textarea
          label={t('media.facts')}
          description={t('media.factsHint')}
          autosize
          minRows={2}
          maxRows={6}
          maxLength={EXCURSION_POSTER_FACTS_MAX}
          value={form.facts}
          onChange={(event) => change('facts', event.currentTarget.value)}
        />
        {save.error && (
          <Alert color="red" role="alert">
            {mediaError(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onDone}>
            {t('cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {t('media.savePoster')}
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

/**
 * A file chosen by a manager, checked for its size before it is sent: too large — `onTooLarge`
 * instead. The input is labelled for screen readers and the tests.
 */
function UploadButton({
  label,
  text,
  accept,
  maxBytes,
  loading,
  onFile,
  onTooLarge,
}: {
  label: string;
  text: string;
  accept: string;
  maxBytes: number;
  loading: boolean;
  onFile: (file: File) => void;
  onTooLarge: () => void;
}) {
  return (
    <FileButton
      accept={accept}
      inputProps={{ 'aria-label': label }}
      onChange={(file) => {
        if (file === null) return;
        if (file.size > maxBytes) onTooLarge();
        else onFile(file);
      }}
    >
      {(props) => (
        <Button
          {...props}
          size="xs"
          variant="light"
          leftSection={<IconUpload size={14} />}
          loading={loading}
        >
          {text}
        </Button>
      )}
    </FileButton>
  );
}

/** A poster: its period, its photos, what the AI knows of it; changed and deleted here. */
function PosterCard({ tour, poster }: { tour: ExcursionTour; poster: ExcursionPoster }) {
  const { t, common } = useExcursionsTranslation();
  const [editing, setEditing] = useState(false);
  const [tooLarge, setTooLarge] = useState(false);
  const upload = useUploadPosterPhoto(tour.id);
  const removeFile = useDeleteExcursionFile(tour.id);
  const remove = useDeleteExcursionPoster(tour.id);
  const titleId = useId();
  const failure = upload.error ?? removeFile.error ?? remove.error;
  return (
    <Card withBorder padding="sm" component="section" aria-labelledby={titleId}>
      <VisuallyHidden id={titleId}>
        {t('media.posterLabel', { title: poster.title })}
      </VisuallyHidden>
      {editing ? (
        <PosterFields tourId={tour.id} poster={poster} onDone={() => setEditing(false)} />
      ) : (
        <Stack gap="xs">
          <Group justify="space-between" wrap="wrap" gap="xs">
            <Stack gap={0}>
              <Text fw={600}>{poster.title}</Text>
              <Text size="sm" c="dimmed">
                {`${formatDay(poster.startsOn)} — ${formatDay(poster.endsOn)}`}
              </Text>
            </Stack>
            <Group gap={4} wrap="nowrap">
              <Tooltip label={t('media.edit', { title: poster.title })}>
                <ActionIcon
                  variant="subtle"
                  aria-label={t('media.edit', { title: poster.title })}
                  onClick={() => setEditing(true)}
                >
                  <IconPencil size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t('media.remove', { title: poster.title })}>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={t('media.remove', { title: poster.title })}
                  loading={remove.isPending}
                  onClick={() => {
                    if (window.confirm(t('media.removeConfirm', { title: poster.title }))) {
                      remove.mutate(poster.id);
                    }
                  }}
                >
                  <IconTrash size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          {poster.facts !== null && (
            <Text size="xs" c="dimmed">
              {t('media.factsShown', { facts: poster.facts })}
            </Text>
          )}
          <Text
            size="xs"
            style={{ whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'auto' }}
            c="dimmed"
          >
            {poster.text}
          </Text>
          <Group gap="xs" wrap="wrap">
            {poster.photos.map((photo) => (
              <Box key={photo.id} pos="relative">
                <Image src={photo.url} alt={photo.fileName} w={96} h={96} fit="cover" radius="sm" />
                <ActionIcon
                  pos="absolute"
                  top={2}
                  right={2}
                  size="sm"
                  color="red"
                  variant="filled"
                  aria-label={t('media.removePhoto', { name: photo.fileName })}
                  onClick={() => removeFile.mutate(photo.id)}
                >
                  <IconTrash size={12} />
                </ActionIcon>
              </Box>
            ))}
            {poster.photos.length === 0 && (
              <Text size="xs" c="orange">
                {t('media.noPhoto')}
              </Text>
            )}
          </Group>
          {poster.photos.length < EXCURSION_POSTER_PHOTOS_MAX && (
            <Group>
              <UploadButton
                label={t('media.uploadPhoto', { title: poster.title })}
                text={t('media.uploadPhotoShort')}
                accept={EXCURSION_PHOTO_TYPES.join(',')}
                maxBytes={EXCURSION_PHOTO_MAX_BYTES}
                loading={upload.isPending}
                onTooLarge={() => setTooLarge(true)}
                onFile={(file) => {
                  setTooLarge(false);
                  upload.mutate({ posterId: poster.id, file });
                }}
              />
            </Group>
          )}
          {tooLarge && (
            <Alert color="red" role="alert">
              {t('media.tooLarge', { mb: megabytes(EXCURSION_PHOTO_MAX_BYTES) })}
            </Alert>
          )}
          {failure && (
            <Alert color="red" role="alert">
              {mediaError(failure, t, common)}
            </Alert>
          )}
        </Stack>
      )}
    </Card>
  );
}

/** The PDF of the program: a link to it, replaced or deleted here. */
function ProgramFile({ tour }: { tour: ExcursionTour }) {
  const { t, common } = useExcursionsTranslation();
  const upload = useUploadExcursionProgram(tour.id);
  const remove = useDeleteExcursionFile(tour.id);
  const [tooLarge, setTooLarge] = useState(false);
  const file = tour.programFile;
  const failure = upload.error ?? remove.error;
  return (
    <Stack gap="xs">
      <Text fw={600} size="sm">
        {t('media.program')}
      </Text>
      <Text size="xs" c="dimmed">
        {t('media.programHint')}
      </Text>
      <Group gap="xs" wrap="wrap">
        {file === null ? (
          <Text size="sm" c="orange">
            {t('media.noProgram')}
          </Text>
        ) : (
          <Group gap={4} wrap="nowrap">
            <IconFileTypePdf size={18} />
            <Anchor href={file.url} target="_blank" rel="noreferrer" size="sm">
              {file.fileName}
            </Anchor>
            <ActionIcon
              variant="subtle"
              color="red"
              aria-label={t('media.removeProgram')}
              loading={remove.isPending}
              onClick={() => remove.mutate(file.id)}
            >
              <IconTrash size={16} />
            </ActionIcon>
          </Group>
        )}
        <UploadButton
          label={t('media.uploadProgram')}
          text={file === null ? t('media.uploadProgramShort') : t('media.replaceProgram')}
          accept={EXCURSION_PROGRAM_TYPE}
          maxBytes={EXCURSION_PROGRAM_MAX_BYTES}
          loading={upload.isPending}
          onTooLarge={() => setTooLarge(true)}
          onFile={(chosen) => {
            setTooLarge(false);
            upload.mutate(chosen);
          }}
        />
      </Group>
      {tooLarge && (
        <Alert color="red" role="alert">
          {t('media.tooLarge', { mb: megabytes(EXCURSION_PROGRAM_MAX_BYTES) })}
        </Alert>
      )}
      {failure && (
        <Alert color="red" role="alert">
          {mediaError(failure, t, common)}
        </Alert>
      )}
    </Stack>
  );
}

/**
 * What the customer gets of a tour besides the list (stage 10, part 99; the owner: «Клиенту нужно
 * отправлять такие шаблоны … фото нужного тура … документ pdf»): the posters — the text sent as it
 * is, the period of the dates it is of, the photos, what the AI knows of it —, the dates of the tour
 * no poster holds, the PDF of the program. Each change is saved at once. One column on a phone.
 */
export function ExcursionTourMedia({ tour }: { tour: ExcursionTour }) {
  const { t } = useExcursionsTranslation();
  const [adding, setAdding] = useState(false);
  return (
    <Stack gap="sm">
      <Title order={4}>{t('media.heading')}</Title>
      <Text size="sm" c="dimmed">
        {t('media.intro')}
      </Text>
      {tour.uncovered.length > 0 && (
        <Alert color="orange">
          {t('media.uncovered', { dates: tour.uncovered.map((day) => formatDay(day)).join(', ') })}
        </Alert>
      )}
      {tour.posters.map((poster) => (
        <PosterCard key={poster.id} tour={tour} poster={poster} />
      ))}
      {tour.posters.length === 0 && (
        <Badge variant="light" color="gray">
          {t('media.noPosters')}
        </Badge>
      )}
      {adding ? (
        <Card withBorder padding="sm">
          <PosterFields tourId={tour.id} poster={null} onDone={() => setAdding(false)} />
        </Card>
      ) : (
        tour.posters.length < EXCURSION_POSTERS_MAX && (
          <Group>
            <Button
              variant="light"
              leftSection={<IconPlus size={16} />}
              onClick={() => setAdding(true)}
            >
              {t('media.addPoster')}
            </Button>
          </Group>
        )
      )}
      <ProgramFile tour={tour} />
    </Stack>
  );
}
