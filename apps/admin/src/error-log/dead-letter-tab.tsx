import type { DeadLetterJob, DeadLetterSource, JobDataField } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import { IconPlayerPlay, IconTrash } from '@tabler/icons-react';
import { DataTable } from '../ui/data-table.js';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { queueLabel } from './error-log-text.js';
import { useDeadLetterJobs, useDeleteJob, useRedriveJob } from './use-error-log.js';

type JobAction = 'redrive' | 'remove';

/** What the panel tells after an action: good news in green, the rest in yellow. */
interface Notice {
  text: string;
  done: boolean;
}

/** A field of the job's data: the name of what an id refers to, the id, or that it is hidden. */
function fieldText(field: JobDataField, t: TFunction): string {
  return `${field.key}: ${field.label ?? field.value ?? t('errorLog.jobs.hidden')}`;
}

/** Both actions change what runs, so each is confirmed first. */
function JobActionDialog({
  action,
  job,
  onClose,
  onDone,
}: {
  action: JobAction;
  job: DeadLetterJob;
  onClose: () => void;
  onDone: (notice: Notice) => void;
}) {
  const { t } = useTranslation();
  const redrive = useRedriveJob();
  const remove = useDeleteJob();
  const pending = redrive.isPending || remove.isPending;
  const failure = redrive.error ?? remove.error;

  const submit = () => {
    if (action === 'redrive') {
      redrive.mutate(job.id, {
        onSuccess: ({ outcome }) =>
          onDone({ text: t(`errorLog.jobs.outcomes.${outcome}`), done: outcome === 'redriven' }),
      });
    } else {
      remove.mutate(job.id, {
        onSuccess: ({ deleted }) =>
          onDone({
            text: t(
              deleted ? 'errorLog.jobs.outcomes.deleted' : 'errorLog.jobs.outcomes.alreadyDeleted',
            ),
            done: deleted,
          }),
      });
    }
  };

  return (
    <Modal opened onClose={onClose} title={t(`errorLog.jobs.${action}.title`)}>
      <Stack>
        <Text>{t(`errorLog.jobs.${action}.message`, { job: queueLabel(job.source, t) })}</Text>
        {failure && (
          <Alert color="red" role="alert">
            {errorMessage(failure, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('errorLog.jobs.cancel')}
          </Button>
          <Button
            color={action === 'remove' ? 'red' : undefined}
            loading={pending}
            onClick={submit}
          >
            {t(`errorLog.jobs.${action}.submit`)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The jobs that failed for good (the dead-letter queue), newest first, by the queue they came
 * from; each can be sent back to its queue or deleted.
 */
export function DeadLetterTab({ sources }: { sources: DeadLetterSource[] }) {
  const { t } = useTranslation();
  // The queue chosen lives in the address (stage 9, part 2): `?queue=`.
  const [params, setParams] = useSearchParams();
  const chosen = params.get('queue') ?? undefined;
  const setChosen = (value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value === undefined) next.delete('queue');
    else next.set('queue', value);
    setParams(next, { replace: true });
  };
  // A queue with no jobs left is no longer an option: its filter goes with it, not stays set on
  // a list that is empty and a select that shows «Все».
  const source = sources.some((entry) => entry.name === chosen) ? chosen : undefined;
  const [acting, setActing] = useState<{ action: JobAction; job: DeadLetterJob }>();
  const [notice, setNotice] = useState<Notice>();
  const jobs = useDeadLetterJobs({ source });

  let list: ReactNode;
  if (jobs.data === undefined && !jobs.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (jobs.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(jobs.error, t)}
        </Alert>
        <Button onClick={() => void jobs.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = jobs.data.pages.flatMap((page) => page.jobs);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.jobs.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DataTable
            rows={entries}
            rowKey={(job) => job.id}
            label={t('errorLog.jobs.table')}
            columns={[
              {
                key: 'when',
                header: t('errorLog.jobs.when'),
                width: 150,
                cell: (job) => <Text size="sm">{formatDateTime(job.failedAt)}</Text>,
              },
              {
                key: 'job',
                header: t('errorLog.jobs.job'),
                cell: (job) => (
                  <>
                    <Text size="sm">{queueLabel(job.source, t)}</Text>
                    {job.redriveConflict && (
                      <Badge color="yellow" variant="light">
                        {t('errorLog.jobs.conflict')}
                      </Badge>
                    )}
                  </>
                ),
              },
              {
                key: 'error',
                header: t('errorLog.jobs.error'),
                cell: (job) => (
                  <>
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      {job.error.message ?? t('errorLog.jobs.noError')}
                    </Text>
                    {job.error.name !== null && (
                      <Text size="xs" c="dimmed">
                        {job.error.name}
                      </Text>
                    )}
                  </>
                ),
              },
              {
                key: 'data',
                header: t('errorLog.jobs.data'),
                from: 1200,
                cell: (job) => (
                  <>
                    {job.data.length === 0 ? (
                      <Text size="sm">{t('errorLog.jobs.noData')}</Text>
                    ) : (
                      job.data.map((field) => (
                        <Text key={field.key} size="xs" style={{ overflowWrap: 'anywhere' }}>
                          {fieldText(field, t)}
                        </Text>
                      ))
                    )}
                    {job.moreFields > 0 && (
                      <Text size="xs" c="dimmed">
                        {t('errorLog.jobs.moreFields', { value: job.moreFields })}
                      </Text>
                    )}
                  </>
                ),
              },
              {
                key: 'attempts',
                header: t('errorLog.jobs.attempts'),
                from: 1200,
                align: 'right',
                cell: (job) => <Text size="sm">{job.attempts ?? '—'}</Text>,
              },
              {
                key: 'actions',
                header: <VisuallyHidden>{t('errorLog.jobs.actions')}</VisuallyHidden>,
                width: 84,
                cell: (job) => (
                  <Group gap={2} wrap="nowrap" justify="flex-end">
                    <Tooltip label={t('errorLog.jobs.redrive.open')}>
                      <ActionIcon
                        aria-label={t('errorLog.jobs.redrive.open')}
                        onClick={() => setActing({ action: 'redrive', job })}
                      >
                        <IconPlayerPlay size={16} aria-hidden />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={t('errorLog.jobs.remove.open')}>
                      <ActionIcon
                        color="red"
                        aria-label={t('errorLog.jobs.remove.open')}
                        onClick={() => setActing({ action: 'remove', job })}
                      >
                        <IconTrash size={16} aria-hidden />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                ),
              },
            ]}
          />
          {jobs.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(jobs.error, t)}
            </Alert>
          )}
          {jobs.hasNextPage && (
            <Button
              variant="default"
              loading={jobs.isFetchingNextPage}
              onClick={() => void jobs.fetchNextPage()}
            >
              {t('errorLog.jobs.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t('errorLog.jobs.intro')}
      </Text>
      <NativeSelect
        label={t('errorLog.jobs.filterQueue')}
        value={source ?? ''}
        w={360}
        data={[
          { value: '', label: t('errorLog.jobs.all') },
          // A job whose queue was not recorded cannot be picked by its queue; it shows under «Все».
          ...sources.flatMap((entry) =>
            entry.name === null
              ? []
              : [
                  {
                    value: entry.name,
                    label: t('errorLog.jobs.option', {
                      label: queueLabel(entry.name, t),
                      number: entry.count,
                    }),
                  },
                ],
          ),
        ]}
        onChange={(event) => {
          const value = event.currentTarget.value;
          setChosen(value === '' ? undefined : value);
        }}
      />
      {notice && (
        <Alert
          color={notice.done ? 'green' : 'yellow'}
          role="status"
          withCloseButton
          onClose={() => setNotice(undefined)}
        >
          {notice.text}
        </Alert>
      )}
      {list}
      {acting && (
        <JobActionDialog
          key={`${acting.action}-${acting.job.id}`}
          action={acting.action}
          job={acting.job}
          onClose={() => setActing(undefined)}
          onDone={(next) => {
            setActing(undefined);
            setNotice(next);
          }}
        />
      )}
    </Stack>
  );
}
