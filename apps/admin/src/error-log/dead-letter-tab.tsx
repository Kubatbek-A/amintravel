import type { DeadLetterJob, DeadLetterSource, JobDataField } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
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
  const [chosen, setChosen] = useState<string>();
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
          <Table.ScrollContainer minWidth={880} w="100%">
            <Table striped aria-label={t('errorLog.jobs.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.jobs.when')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.job')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.error')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.data')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.attempts')}</Table.Th>
                  <Table.Th>{t('errorLog.jobs.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((job) => (
                  <Table.Tr key={job.id}>
                    <Table.Td>{formatDateTime(job.failedAt)}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{queueLabel(job.source, t)}</Text>
                      {job.redriveConflict && (
                        <Badge color="yellow" variant="light">
                          {t('errorLog.jobs.conflict')}
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{job.error.message ?? t('errorLog.jobs.noError')}</Text>
                      {job.error.name !== null && (
                        <Text size="xs" c="dimmed">
                          {job.error.name}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {job.data.length === 0 ? (
                        <Text size="sm">{t('errorLog.jobs.noData')}</Text>
                      ) : (
                        job.data.map((field) => (
                          <Text key={field.key} size="xs">
                            {fieldText(field, t)}
                          </Text>
                        ))
                      )}
                      {job.moreFields > 0 && (
                        <Text size="xs" c="dimmed">
                          {t('errorLog.jobs.moreFields', { value: job.moreFields })}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>{job.attempts ?? '—'}</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button
                          size="xs"
                          variant="subtle"
                          onClick={() => setActing({ action: 'redrive', job })}
                        >
                          {t('errorLog.jobs.redrive.open')}
                        </Button>
                        <Button
                          size="xs"
                          variant="subtle"
                          color="red"
                          onClick={() => setActing({ action: 'remove', job })}
                        >
                          {t('errorLog.jobs.remove.open')}
                        </Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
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
      <Text c="dimmed">{t('errorLog.jobs.intro')}</Text>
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
