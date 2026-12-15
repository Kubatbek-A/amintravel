import {
  ANALYTICS_MAX_DAYS,
  ANALYTICS_PERIODS,
  type AnalyticsMetric,
  type AnalyticsPeriod,
  analyticsRange,
  daysBetween,
} from '@amin/contracts';
import {
  Alert,
  Center,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  DemandBlock,
  FunnelBlock,
  type OpenList,
  SummaryBlock,
  TeamBlock,
} from '../analytics/analytics-blocks.js';
import { useAnalyticsTranslation } from '../analytics/analytics-i18n.js';
import { bishkekToday } from '../analytics/analytics-text.js';
import { MetricList, type OpenedList } from '../analytics/metric-list.js';
import { useAnalytics } from '../analytics/use-analytics.js';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { Page } from '../ui/page.js';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * «Аналитика» (stage 10, part 105): the administrator's page of the numbers of the work with the
 * customers — the period (in the address: `period`, `from`, `to`; the month by default) against the
 * period before, four blocks, a list of the customers behind each number. The day of Bishkek ends
 * the period.
 */
export function AnalyticsPage() {
  const { t, common } = useAnalyticsTranslation();
  const [params, setParams] = useSearchParams();
  const period: AnalyticsPeriod =
    ANALYTICS_PERIODS.find((value) => value === params.get('period')) ?? 'month';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const today = bishkekToday();
  const chosen = ISO_DAY.test(from) && ISO_DAY.test(to);
  const tooLong = chosen && Math.abs(daysBetween(from, to)) + 1 > ANALYTICS_MAX_DAYS;
  const range =
    period !== 'custom'
      ? analyticsRange(period, today)
      : chosen && !tooLong
        ? analyticsRange('custom', today, { from, to })
        : null;
  const overview = useAnalytics(range);
  const [opened, setOpened] = useState<OpenedList | null>(null);

  const setPeriod = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('period', value);
    if (value !== 'custom') {
      next.delete('from');
      next.delete('to');
    } else if (!chosen) {
      const month = analyticsRange('month', today);
      next.set('from', month.from);
      next.set('to', month.to);
    }
    setParams(next, { replace: true });
  };
  const setDay = (name: 'from' | 'to', value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const open: OpenList = (metric: AnalyticsMetric, label: string, value?: string) => {
    if (range === null) return;
    setOpened({
      label,
      query: { from: range.from, to: range.to, metric, ...(value === undefined ? {} : { value }) },
    });
  };

  const data = overview.data;
  const dealsDay =
    data?.dealsSince === null || data === undefined
      ? null
      : bishkekToday(new Date(data.dealsSince));
  const searchesDay = data === undefined ? null : bishkekToday(new Date(data.searchesSince));

  return (
    <Page title={t('title')}>
      <Stack gap="xs">
        <SegmentedControl
          value={period}
          onChange={setPeriod}
          aria-label={t('period')}
          fullWidth
          data={ANALYTICS_PERIODS.map((value) => ({ value, label: t(`periods.${value}`) }))}
        />
        {period === 'custom' && (
          <Group grow gap="xs">
            <TextInput
              type="date"
              label={t('from')}
              value={from}
              max={today}
              onChange={(event) => setDay('from', event.currentTarget.value)}
            />
            <TextInput
              type="date"
              label={t('to')}
              value={to}
              max={today}
              onChange={(event) => setDay('to', event.currentTarget.value)}
            />
          </Group>
        )}
        {range !== null && (
          <Text size="sm" c="dimmed">
            {t('range', { from: formatDay(range.from), to: formatDay(range.to) })} ·{' '}
            {t('compared', { from: formatDay(range.compareFrom), to: formatDay(range.compareTo) })}
          </Text>
        )}
        {period === 'custom' && !chosen && (
          <Text size="sm" c="dimmed">
            {t('datesNeeded')}
          </Text>
        )}
        {tooLong && <Alert color="yellow">{t('tooLong', { days: ANALYTICS_MAX_DAYS })}</Alert>}
      </Stack>
      {range !== null &&
        (data === undefined ? (
          overview.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(overview.error, common)}
            </Alert>
          ) : (
            <Center py="xl">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : (
          <Stack gap="lg" style={{ opacity: overview.isPlaceholderData ? 0.6 : 1 }}>
            {data.dealsSince === null ? (
              <Text size="xs" c="dimmed">
                {t('noDeals')}
              </Text>
            ) : (
              dealsDay !== null &&
              range.compareFrom < dealsDay && (
                <Text size="xs" c="dimmed">
                  {t('dealsSince', { date: formatDay(dealsDay) })}
                </Text>
              )
            )}
            <SummaryBlock data={data} open={open} />
            <FunnelBlock data={data} open={open} />
            <TeamBlock data={data} open={open} />
            <DemandBlock
              data={data}
              open={open}
              searchesPartial={searchesDay !== null && range.from < searchesDay}
            />
          </Stack>
        ))}
      <MetricList opened={opened} onClose={() => setOpened(null)} />
    </Page>
  );
}
