import type { KgsRateStatus } from '@amin/contracts';
import { Alert, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getKgsRates, refreshKgsRates } from '../api/settings.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { formatNumber } from './setting-text.js';
import { SETTINGS_KEY } from './use-settings.js';

/** Under the settings: a change of a setting (the switch, the rates by hand) refreshes it too. */
export const KGS_RATES_KEY = [...SETTINGS_KEY, 'kgs-rates'] as const;

/** One currency: its rate, where it came from and when, and a value refused. */
function RateLine({ status, fromKompas }: { status: KgsRateStatus; fromKompas: boolean }) {
  const { t } = useTranslation();
  const rate =
    status.rate === null
      ? t('settings.kgsRates.none')
      : t('settings.kgsRates.rate', { rate: formatNumber(status.rate) });
  const origin =
    !fromKompas || status.source === null || status.fetchedAt === null
      ? null
      : t(status.derived ? 'settings.kgsRates.originDerived' : 'settings.kgsRates.origin', {
          source: t(`settings.kgsRates.sources.${status.source}`),
          date: formatDateTime(status.fetchedAt),
        });
  return (
    <Stack gap={4}>
      <Text size="sm">
        <Text span fw={600}>
          {status.currency}
        </Text>{' '}
        {rate}
        {origin !== null && (
          <>
            {' · '}
            <Text span c="dimmed" size="sm">
              {origin}
            </Text>
          </>
        )}
      </Text>
      {fromKompas && status.refused !== null && (
        <Alert color="orange" role="alert" p="xs">
          {t('settings.kgsRates.refused', {
            currency: status.currency,
            rate: formatNumber(status.refused.rate),
            kept: formatNumber(status.refused.kept),
            date: formatDateTime(status.refused.at),
          })}
        </Alert>
      )}
    </Stack>
  );
}

/**
 * The block «Курс сома» over the settings of the group «Бизнес» (stage 10, part 59): the rates of
 * dollars and euros in force, the date and the source «Компас», what was refused, the alert of no
 * update for two days, and «Обновить сейчас». The switch «Брать курс у Компаса» and the rates by
 * hand are the settings below it.
 */
export function KgsRatesPanel() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const status = useQuery({
    queryKey: KGS_RATES_KEY,
    queryFn: ({ signal }) => getKgsRates(signal),
  });
  const refresh = useMutation({
    mutationFn: refreshKgsRates,
    onSuccess: (response) => {
      client.setQueryData(KGS_RATES_KEY, response.status);
      void client.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
  });
  const data = status.data;
  return (
    <Paper withBorder p="md" aria-label={t('settings.kgsRates.title')} component="section">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start">
          <Title order={4}>{t('settings.kgsRates.title')}</Title>
          {data?.fromKompas === true && (
            <Button
              size="xs"
              variant="light"
              loading={refresh.isPending}
              onClick={() => refresh.mutate()}
            >
              {t('settings.kgsRates.refresh')}
            </Button>
          )}
        </Group>
        {status.isError && (
          <Alert color="red" role="alert">
            {errorMessage(status.error, t)}
          </Alert>
        )}
        {data !== undefined && (
          <>
            <Text size="sm" c="dimmed">
              {t(data.fromKompas ? 'settings.kgsRates.fromKompas' : 'settings.kgsRates.byHand')}
            </Text>
            {data.currencies.map((one) => (
              <RateLine key={one.currency} status={one} fromKompas={data.fromKompas} />
            ))}
            {data.fromKompas && data.stale && (
              <Alert color="orange" role="alert" p="xs">
                {t('settings.kgsRates.stale')}
              </Alert>
            )}
          </>
        )}
        {refresh.isError && (
          <Alert color="red" role="alert" p="xs">
            {errorMessage(refresh.error, t)}
          </Alert>
        )}
        {refresh.data !== undefined && (
          <Text size="sm" role="status">
            {t(`settings.kgsRates.outcomes.${refresh.data.outcome}`)}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
