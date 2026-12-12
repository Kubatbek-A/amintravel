import type { ExcursionTourSummary } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconCalendarEvent, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState } from '../ui/list-state.js';
import { ExcursionDatesDialog } from './excursion-dates-dialog.js';
import { ExcursionTourDialog } from './excursion-tour-dialog.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { useDeleteExcursionTour, useExcursionTours } from './use-excursions.js';

/** The dialog open over the list, if any. */
type Dialog =
  | { kind: 'edit'; id: string | null }
  | { kind: 'dates'; tour: ExcursionTourSummary }
  | { kind: 'remove'; tour: ExcursionTourSummary };

/**
 * What of its files a tour lacks, why the bot sends none (stage 10, part 100; the owner: «не
 * отправляет фото туров и документы»): «нет фото афиши», «нет PDF программы»; '' — nothing.
 */
function missingOf(
  tour: ExcursionTourSummary,
  t: ReturnType<typeof useExcursionsTranslation>['t'],
): string {
  return [
    ...(tour.postersWithoutPhoto === 0
      ? []
      : [
          tour.postersWithoutPhoto === 1
            ? t('missing.posterPhoto')
            : t('missing.posterPhotos', { n: tour.postersWithoutPhoto }),
        ]),
    ...(tour.program ? [] : [t('missing.program')]),
  ].join(' · ');
}

/** Deleting a tour with its dates, after a question. */
function RemoveDialog({ tour, onClose }: { tour: ExcursionTourSummary; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const remove = useDeleteExcursionTour();
  return (
    <Modal opened onClose={onClose} title={t('removeDialog.title')}>
      <Stack>
        <Text size="sm">{t('removeDialog.text', { name: tour.name })}</Text>
        {remove.error && (
          <Alert color="red" role="alert">
            {errorMessage(remove.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() => remove.mutate(tour.id, { onSuccess: onClose })}
          >
            {t('removeDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»), kept by the managers and the administrators: every tour by country and name with its
 * nearest date after today, its lowest price after today and how many dates are ahead and past; a
 * tour switched off dimmed. A click on a row edits the tour; its dates and prices — their own
 * window, where a schedule is pasted; a tour is deleted with its dates after a question.
 */
export function ExcursionToursTab() {
  const { t } = useExcursionsTranslation();
  const tours = useExcursionTours();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const rows = tours.data?.tours ?? [];

  const columns: Column<ExcursionTourSummary>[] = [
    {
      key: 'tour',
      header: t('columns.tour'),
      cell: (tour) => (
        <Stack gap={0}>
          <Text size="sm" fw={600}>
            {tour.name}
          </Text>
          <Text size="xs" c="dimmed">
            {tour.route}
          </Text>
          {missingOf(tour, t) !== '' && (
            <Text size="xs" c="orange">
              {missingOf(tour, t)}
            </Text>
          )}
        </Stack>
      ),
    },
    { key: 'country', header: t('columns.country'), cell: (tour) => tour.country },
    {
      key: 'departure',
      header: t('columns.departure'),
      cell: (tour) => t('departure', { city: tour.departureCity, nights: tour.nights }),
      from: 1200,
    },
    {
      key: 'next',
      header: t('columns.next'),
      cell: (tour) =>
        tour.next === null ? (
          <Text size="sm" c="dimmed">
            {t('noDates')}
          </Text>
        ) : (
          `${formatDay(tour.next.departsOn)} · ${priceText(tour.next.price, tour.next.currency)}`
        ),
    },
    {
      key: 'from',
      header: t('columns.from'),
      cell: (tour) => (tour.from === null ? '—' : priceText(tour.from.price, tour.from.currency)),
    },
    {
      key: 'dates',
      header: t('columns.dates'),
      cell: (tour) => t('datesCount', { upcoming: tour.upcoming, past: tour.past }),
      from: 1200,
    },
    {
      key: 'state',
      header: t('columns.state'),
      cell: (tour) => (
        <Badge variant="light" color={tour.active ? 'green' : 'gray'}>
          {tour.active ? t('on') : t('off')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (tour) => (
        <Group gap={4} justify="flex-end" wrap="nowrap">
          <Tooltip label={t('editDates', { name: tour.name })}>
            <ActionIcon
              variant="subtle"
              aria-label={t('editDates', { name: tour.name })}
              onClick={() => setDialog({ kind: 'dates', tour })}
            >
              <IconCalendarEvent size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('remove', { name: tour.name })}>
            <ActionIcon
              variant="subtle"
              color="red"
              aria-label={t('remove', { name: tour.name })}
              onClick={() => setDialog({ kind: 'remove', tour })}
            >
              <IconTrash size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      ),
    },
  ];

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t('intro')}
      </Text>
      <Group justify="flex-end">
        <Button
          leftSection={<IconPlus size={16} />}
          onClick={() => setDialog({ kind: 'edit', id: null })}
        >
          {t('create')}
        </Button>
      </Group>
      <ListState
        query={tours}
        empty={rows.length === 0}
        emptyTitle={t('empty')}
        emptyText={t('emptyText')}
      >
        <DataTable
          rows={rows}
          rowKey={(tour) => tour.id}
          columns={columns}
          label={t('table')}
          dimmed={(tour) => !tour.active}
          onRowClick={(tour) => setDialog({ kind: 'edit', id: tour.id })}
        />
      </ListState>
      {dialog?.kind === 'edit' && <ExcursionTourDialog id={dialog.id} onClose={close} />}
      {dialog?.kind === 'dates' && <ExcursionDatesDialog tour={dialog.tour} onClose={close} />}
      {dialog?.kind === 'remove' && <RemoveDialog tour={dialog.tour} onClose={close} />}
    </Stack>
  );
}
