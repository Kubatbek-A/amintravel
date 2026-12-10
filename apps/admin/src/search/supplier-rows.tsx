import {
  SEARCH_ROW_REASONS,
  SEARCH_ROW_SAMPLES_MAX,
  type SearchRowSample,
  type SearchRowsResponse,
  type SupplierRowReport,
} from '@amin/contracts';
import {
  Badge,
  Button,
  Group,
  List,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { supplierColor } from './panel-text.js';

/*
 * What each supplier's answers to the search held (stage 10, part 83 — the owner, 2026-12-10: the
 * green rows of Kompas, «в компасе есть но у нас в админке не отображаются»): the rows that came,
 * those shown, those dropped and why, an answer with dynamic tours, the pages read; the window of
 * the dropped with a search by the hotel. The administrator's alone: the page neither asks nor
 * shows it to a manager.
 */

type Reported = SearchRowsResponse['suppliers'][number] & { report: SupplierRowReport };

/** The rows a report dropped: every row not kept. */
export const droppedOf = (report: SupplierRowReport): number => report.rows - report.kept;

/** Why a row was dropped, in words; an unreadable one with the field it failed on. */
export function reasonText(
  sample: Pick<SearchRowSample, 'reason' | 'field'>,
  t: TFunction,
): string {
  const reason = t(`search.panel.rows.reason.${sample.reason}`);
  if (sample.reason !== 'unreadable' || sample.field === null) return reason;
  return t('search.panel.rows.field', {
    reason,
    field: sample.field === '' ? t('search.panel.rows.wholeRow') : sample.field,
  });
}

/** The supplier's values of a row as one line: `stopSale="" stopSpog="1"`. */
export const rawLine = (raw: Readonly<Record<string, string>>): string =>
  Object.entries(raw)
    .map(([name, value]) => `${name}=${value}`)
    .join(' ');

/** Whether the hotel of a row has `words` in its name, any case; no words — every row. */
export function hotelHas(sample: Pick<SearchRowSample, 'hotel'>, words: string): boolean {
  const needle = words.trim().toLocaleLowerCase('ru');
  return needle === '' || sample.hotel.toLocaleLowerCase('ru').includes(needle);
}

const PRICE = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function SupplierBadge({ supplier, order }: { supplier: Reported; order: readonly string[] }) {
  return (
    <Badge
      color={supplierColor(supplier.supplier, order)}
      variant="light"
      radius="sm"
      style={{ textTransform: 'none' }}
    >
      {supplier.name}
    </Badge>
  );
}

/** The block under the summary: a line of each supplier kept, and the window of the dropped. */
export function SupplierRows({
  rows,
  order,
}: {
  rows: SearchRowsResponse;
  order: readonly string[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const reported = rows.suppliers.filter((one): one is Reported => one.report !== null);
  // A search a manager ran keeps no rows: the administrator is told how to get them.
  if (reported.length === 0) {
    return (
      <Text size="xs" c="dimmed" mt="sm" role="note">
        {t('search.panel.rows.none')}
      </Text>
    );
  }
  return (
    <Stack
      gap={6}
      mt="sm"
      pt="sm"
      style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
      role="group"
      aria-label={t('search.panel.rows.title')}
    >
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Text size="sm" fw={600}>
          {t('search.panel.rows.title')}
        </Text>
        <Button size="compact-sm" variant="light" onClick={() => setOpen(true)}>
          {t('search.panel.rows.open')}
        </Button>
      </Group>
      {reported.map((one) => (
        <SupplierRowsLine key={one.supplier} supplier={one} order={order} />
      ))}
      <DroppedRowsWindow
        opened={open}
        onClose={() => setOpen(false)}
        suppliers={reported}
        order={order}
      />
    </Stack>
  );
}

/** One supplier: the counts, the dynamic tours, the pages, why the rows were dropped (folded). */
function SupplierRowsLine({ supplier, order }: { supplier: Reported; order: readonly string[] }) {
  const { t } = useTranslation();
  const { report } = supplier;
  const dropped = droppedOf(report);
  // The unreadable are told by their fields.
  const reasons = SEARCH_ROW_REASONS.flatMap((reason) => {
    const count = report.reasons[reason] ?? 0;
    return reason === 'unreadable' || count === 0 ? [] : [{ reason, count }];
  });
  return (
    <Stack gap={2}>
      <Group gap={6} wrap="wrap">
        <SupplierBadge supplier={supplier} order={order} />
        <Text size="xs">
          {t('search.panel.rows.counts', { rows: report.rows, kept: report.kept, dropped })}
        </Text>
      </Group>
      {report.dynamic && (
        <Text size="xs" c="orange">
          {t('search.panel.rows.dynamic')}
        </Text>
      )}
      {report.pages.total > report.pages.read && (
        <Text size="xs" c="dimmed">
          {t('search.panel.rows.pages', { read: report.pages.read, total: report.pages.total })}
        </Text>
      )}
      {dropped > 0 && (
        <details>
          <summary>
            <Text span size="xs" c="dimmed">
              {t('search.panel.rows.reasons')}
            </Text>
          </summary>
          <List size="xs" spacing={0} ml="sm">
            {reasons.map(({ reason, count }) => (
              <List.Item key={reason}>
                {t('search.panel.rows.reasonCount', {
                  reason: t(`search.panel.rows.reason.${reason}`),
                  count,
                })}
              </List.Item>
            ))}
            {Object.entries(report.oddFlags).map(([value, count]) => (
              <List.Item key={`odd:${value}`}>
                {t('search.panel.rows.oddFlag', { value, count })}
              </List.Item>
            ))}
            {Object.entries(report.unreadable).map(([field, count]) => (
              <List.Item key={`field:${field}`}>
                {t('search.panel.rows.unreadableField', {
                  field: field === '' ? t('search.panel.rows.wholeRow') : field,
                  count,
                })}
              </List.Item>
            ))}
          </List>
        </details>
      )}
    </Stack>
  );
}

/** The price of a row as the table shows it. */
const priceLine = (sample: SearchRowSample): string =>
  sample.price === null ? '—' : `${PRICE.format(sample.price)} ${sample.currency ?? ''}`.trim();

/** The date and nights of a row as the supplier gave them. */
function dateLine(sample: SearchRowSample, t: TFunction): string {
  if (sample.checkIn === null) return '—';
  return sample.nights === null
    ? sample.checkIn
    : t('search.panel.rows.date', { date: sample.checkIn, nights: sample.nights });
}

/** The window «Отброшенные варианты»: every row kept of every supplier, by the name of the hotel. */
function DroppedRowsWindow({
  opened,
  onClose,
  suppliers,
  order,
}: {
  opened: boolean;
  onClose: () => void;
  suppliers: readonly Reported[];
  order: readonly string[];
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const [words, setWords] = useState('');
  const all = suppliers.flatMap((supplier) =>
    supplier.report.samples.map((sample, at) => ({
      key: `${supplier.supplier}:${at}`,
      supplier,
      sample,
    })),
  );
  const shown = all.filter(({ sample }) => hotelHas(sample, words));
  const cut = suppliers.some((one) => droppedOf(one.report) > one.report.samples.length);
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('search.panel.rows.window')}
      size="90%"
      fullScreen={phone}
    >
      <Stack gap="sm">
        <TextInput
          label={t('search.panel.rows.hotelSearch')}
          value={words}
          onChange={(event) => setWords(event.currentTarget.value)}
          data-autofocus
        />
        <Text size="xs" c="dimmed">
          {t('search.panel.rows.shown', { shown: shown.length, all: all.length })}
          {cut ? ` ${t('search.panel.rows.cut', { count: SEARCH_ROW_SAMPLES_MAX })}` : ''}
        </Text>
        {shown.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('search.panel.rows.nothing')}
          </Text>
        ) : phone ? (
          // A table of seven columns does not fit a phone: a card of a row, the reason in it.
          <Stack gap="xs">
            {shown.map(({ key, supplier, sample }) => (
              <Paper key={key} withBorder p="xs" radius="sm">
                <Group gap={6} wrap="wrap">
                  <SupplierBadge supplier={supplier} order={order} />
                  <Text size="xs" fw={600}>
                    {sample.hotel === '' ? '—' : sample.hotel}
                  </Text>
                </Group>
                <Text size="xs">
                  {[sample.room, sample.meal].filter((one) => one !== '').join(' / ') || '—'} ·{' '}
                  {dateLine(sample, t)}
                </Text>
                <Text size="xs">{priceLine(sample)}</Text>
                <Text size="xs" fw={600}>
                  {reasonText(sample, t)}
                </Text>
                <Text size="xs" c="dimmed" ff="monospace" style={{ wordBreak: 'break-all' }}>
                  {rawLine(sample.raw)}
                </Text>
              </Paper>
            ))}
          </Stack>
        ) : (
          <Table.ScrollContainer minWidth={960}>
            <Table
              striped
              withTableBorder
              verticalSpacing={4}
              fz="xs"
              aria-label={t('search.panel.rows.window')}
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('search.panel.rows.col.supplier')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.hotel')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.room')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.date')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.price')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.reason')}</Table.Th>
                  <Table.Th>{t('search.panel.rows.col.raw')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {shown.map(({ key, supplier, sample }) => (
                  <Table.Tr key={key}>
                    <Table.Td>
                      <SupplierBadge supplier={supplier} order={order} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" fw={600}>
                        {sample.hotel === '' ? '—' : sample.hotel}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {[sample.category ?? '', sample.resort]
                          .filter((one) => one !== '')
                          .join(' · ')}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {[sample.room, sample.meal].filter((one) => one !== '').join(' / ') || '—'}
                    </Table.Td>
                    <Table.Td>{dateLine(sample, t)}</Table.Td>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{priceLine(sample)}</Table.Td>
                    <Table.Td>{reasonText(sample, t)}</Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed" ff="monospace" style={{ wordBreak: 'break-all' }}>
                        {rawLine(sample.raw)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    </Modal>
  );
}
