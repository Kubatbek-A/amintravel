import {
  EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  type ExcursionCurrency,
  type ExcursionDatesMode,
  ExcursionTourErrorCode,
  type ExcursionTourSummary,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  NativeSelect,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { priceText } from '../search/search-text.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { readSchedule } from './schedule-text.js';
import {
  useDeleteExcursionDate,
  useExcursionTour,
  useSetExcursionDates,
} from './use-excursions.js';

/**
 * The dates and the prices of a tour (stage 10, part 97): those it has, the past dimmed and said so,
 * each deleted by its button; the schedule pasted below, read as it is typed (readSchedule) — the
 * dates to save in a table, the lines not read in a list; saved in place of every date, or added
 * (a day the tour has — its new price). Nothing is saved while a line is not read.
 */
export function ExcursionDatesDialog({
  tour,
  onClose,
}: {
  tour: Pick<ExcursionTourSummary, 'id' | 'name'>;
  onClose: () => void;
}) {
  const { t, common } = useExcursionsTranslation();
  const full = useExcursionTour(tour.id);
  const setDates = useSetExcursionDates();
  const removeDate = useDeleteExcursionDate();
  const [text, setText] = useState('');
  const [currency, setCurrency] = useState<ExcursionCurrency>('USD');
  const schedule = readSchedule(text, currency);
  const ready = schedule.errors.length === 0 && schedule.dates.length > 0;
  const save = (mode: ExcursionDatesMode) =>
    setDates.mutate(
      { id: tour.id, dates: { mode, dates: schedule.dates } },
      { onSuccess: () => setText('') },
    );
  const failure = setDates.error ?? removeDate.error;

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('dates.title', { name: tour.name })}
      size="lg"
      closeOnClickOutside={false}
    >
      <Stack>
        {full.data === undefined ? (
          full.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(full.error, common)}
            </Alert>
          ) : (
            <Center py="md">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : full.data.dates.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('dates.none')}
          </Text>
        ) : (
          <Table aria-label={t('dates.current')} striped withTableBorder>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('dates.date')}</Table.Th>
                <Table.Th>{t('dates.price')}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {full.data.dates.map((one) => {
                const past = one.departsOn <= full.data.today;
                return (
                  <Table.Tr key={one.departsOn} style={past ? { opacity: 0.5 } : undefined}>
                    <Table.Td>
                      {formatDay(one.departsOn)}
                      {past && (
                        <Text span size="xs" c="dimmed" ml="xs">
                          {t('dates.past')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>{priceText(one.price, one.currency)}</Table.Td>
                    <Table.Td>
                      <Tooltip label={t('dates.removeDate', { date: formatDay(one.departsOn) })}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          aria-label={t('dates.removeDate', { date: formatDay(one.departsOn) })}
                          loading={removeDate.isPending}
                          onClick={() => removeDate.mutate({ id: tour.id, day: one.departsOn })}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        )}
        <Group grow align="flex-start">
          <Textarea
            label={t('dates.paste')}
            description={t('dates.pasteHint')}
            autosize
            minRows={4}
            maxRows={12}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
        </Group>
        <NativeSelect
          label={t('dates.currency')}
          value={currency}
          data={[...EXCURSION_CURRENCIES]}
          onChange={(event) =>
            setCurrency(
              EXCURSION_CURRENCIES.find((one) => one === event.currentTarget.value) ?? 'USD',
            )
          }
        />
        {schedule.errors.length > 0 && (
          <Alert color="orange" title={t('dates.errorsTitle')}>
            <List size="sm">
              {schedule.errors.map((one, at) => (
                <List.Item key={`${at}-${one.text}`}>
                  {t('dates.errorLine', { text: one.text, reason: t(`dates.errors.${one.error}`) })}
                </List.Item>
              ))}
            </List>
          </Alert>
        )}
        {schedule.dates.length > 0 && (
          <Stack gap={4}>
            <Title order={6}>{t('dates.preview', { count: schedule.dates.length })}</Title>
            <Table
              aria-label={t('dates.preview', { count: schedule.dates.length })}
              withTableBorder
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('dates.date')}</Table.Th>
                  <Table.Th>{t('dates.price')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {schedule.dates.map((one) => (
                  <Table.Tr key={one.departsOn}>
                    <Table.Td>{formatDay(one.departsOn)}</Table.Td>
                    <Table.Td>{priceText(one.price, one.currency)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Stack>
        )}
        {failure && (
          <Alert color="red" role="alert">
            {isApiRequestError(failure, ExcursionTourErrorCode.tooManyDates)
              ? t('dates.tooMany', { max: EXCURSION_DATES_MAX })
              : errorMessage(failure, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('dates.close')}
          </Button>
          <Button
            variant="light"
            color="red"
            disabled={!ready}
            loading={setDates.isPending}
            onClick={() => save('replace')}
          >
            {t('dates.replace')}
          </Button>
          <Button disabled={!ready} loading={setDates.isPending} onClick={() => save('add')}>
            {t('dates.add')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
