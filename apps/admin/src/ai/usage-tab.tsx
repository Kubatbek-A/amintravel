import type { UsageMediaDay } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDay, formatDecimal } from '../format.js';
import { HotelPhotoCoverage } from '../priority-hotels/hotel-photo-coverage.js';
import { dollars } from './ai-text.js';
import { useAiToday, useUsage } from './use-ai.js';

/** Today against the daily limit, whether the AI answers, and who waits because it does not. */
function Today() {
  const { t } = useTranslation();
  const today = useAiToday(true);
  if (today.data === undefined) {
    return today.isError ? (
      <Alert color="red" role="alert">
        {errorMessage(today.error, t)}
      </Alert>
    ) : (
      <Loader aria-label={t('app.loading')} />
    );
  }
  const { data } = today;
  const share = data.dailyBudgetUsd === 0 ? 100 : (data.spentUsd / data.dailyBudgetUsd) * 100;
  const waiting = data.waiting.noKey + data.waiting.budget;
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <Title order={3}>{t('ai.usage.todayTitle', { date: formatDay(data.date) })}</Title>
        <Badge variant="light" color={data.enabled ? 'green' : 'gray'}>
          {data.enabled ? t('ai.usage.enabled') : t('ai.usage.disabled')}
        </Badge>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
        <Paper withBorder p="md">
          <Stack gap={6}>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
              {t('ai.usage.tiles.spent')}
            </Text>
            <Text fw={600}>
              {t('ai.usage.spent', {
                spent: dollars(data.spentUsd),
                budget: dollars(data.dailyBudgetUsd),
              })}
            </Text>
            <Progress
              value={Math.min(100, share)}
              color={data.budgetSpent ? 'red' : 'blue'}
              aria-label={t('ai.usage.budgetBar')}
            />
            {data.budgetSpent && (
              <Text size="sm" c="red">
                {t('ai.usage.budgetSpent')}
              </Text>
            )}
          </Stack>
        </Paper>
        <Paper withBorder p="md">
          <Stack gap={6}>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
              {t('ai.usage.tiles.model')}
            </Text>
            <Text size="sm">{t('ai.usage.model', { model: data.model, effort: data.effort })}</Text>
          </Stack>
        </Paper>
        <Paper withBorder p="md">
          <Stack gap={6}>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
              {t('ai.usage.tiles.waiting')}
            </Text>
            {waiting > 0 ? (
              <Text size="sm">
                {t('ai.usage.waiting', { noKey: data.waiting.noKey, budget: data.waiting.budget })}
              </Text>
            ) : (
              <Text size="sm" c="dimmed">
                {t('ai.usage.tiles.nobody')}
              </Text>
            )}
          </Stack>
        </Paper>
      </SimpleGrid>
    </Stack>
  );
}

/**
 * The requests about the customers' files by day (stage 5, parts 4 and 5): «Голосовые» — the
 * recognition of speech, by minutes of audio; «Фото» — the descriptions, by tokens. They count
 * against the same daily limit as the turns.
 */
function MediaDays({ media }: { media: readonly UsageMediaDay[] }) {
  const { t } = useTranslation();
  return (
    <Table.ScrollContainer minWidth={760}>
      <Table striped aria-label={t('ai.usage.mediaTable')}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('ai.usage.date')}</Table.Th>
            <Table.Th>{t('ai.usage.kind')}</Table.Th>
            <Table.Th>{t('ai.usage.modelColumn')}</Table.Th>
            <Table.Th>{t('ai.usage.requests')}</Table.Th>
            <Table.Th>{t('ai.usage.minutes')}</Table.Th>
            <Table.Th>{t('ai.usage.input')}</Table.Th>
            <Table.Th>{t('ai.usage.output')}</Table.Th>
            <Table.Th>{t('ai.usage.cost')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {media.map((day) => (
            <Table.Tr key={`${day.date}-${day.kind}-${day.model}`}>
              <Table.Td>{formatDay(day.date)}</Table.Td>
              <Table.Td>{t(`ai.usage.kinds.${day.kind}`)}</Table.Td>
              <Table.Td>{day.model}</Table.Td>
              <Table.Td>{formatDecimal(day.runs, 0)}</Table.Td>
              <Table.Td>
                {day.kind === 'transcribe' ? formatDecimal(day.audioSeconds / 60, 1) : '—'}
              </Table.Td>
              <Table.Td>
                {day.kind === 'describe' ? formatDecimal(day.inputTokens, 0) : '—'}
              </Table.Td>
              <Table.Td>
                {day.kind === 'describe' ? formatDecimal(day.outputTokens, 0) : '—'}
              </Table.Td>
              <Table.Td>{dollars(day.costUsd)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/**
 * What the AI costs (spec, sections 9 «AI» and 15; stage 4, part 5): today against the daily
 * limit, then the last 30 days by day, model and source (the passes of the test chat, stage 6,
 * part 5b, marked «тест») — passes, tokens and dollars, by the prices of the models at the time of
 * each pass; then the voice messages and the photos (stage 5, parts 4 and 5), in the total too.
 */
export function UsageTab({ days: period }: { days?: number } = {}) {
  const { t } = useTranslation();
  const usage = useUsage(period);
  let days: ReactNode;
  if (usage.data === undefined && !usage.isError) {
    days = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (usage.data === undefined) {
    days = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(usage.error, t)}
        </Alert>
        <Button onClick={() => void usage.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const { from, to, totalUsd } = usage.data;
    days = (
      <Stack>
        <Text>
          {t('ai.usage.total', {
            from: formatDay(from),
            to: formatDay(to),
            total: dollars(totalUsd),
          })}
        </Text>
        {usage.data.days.length === 0 && usage.data.media.length === 0 && (
          <Text c="dimmed">{t('ai.usage.empty')}</Text>
        )}
        {usage.data.days.length > 0 && (
          <Table.ScrollContainer minWidth={760}>
            <Table striped aria-label={t('ai.usage.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('ai.usage.date')}</Table.Th>
                  <Table.Th>{t('ai.usage.modelColumn')}</Table.Th>
                  <Table.Th>{t('ai.usage.runs')}</Table.Th>
                  <Table.Th>{t('ai.usage.input')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheRead')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheWrite')}</Table.Th>
                  <Table.Th>{t('ai.usage.output')}</Table.Th>
                  <Table.Th>{t('ai.usage.cost')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {usage.data.days.map((day) => (
                  <Table.Tr key={`${day.date}-${day.model}-${day.source}`}>
                    <Table.Td>{formatDay(day.date)}</Table.Td>
                    <Table.Td>
                      {day.model}
                      {day.source === 'test_chat' && (
                        <Badge ml="xs" size="xs" variant="light">
                          {t('ai.usage.testChat')}
                        </Badge>
                      )}
                      {day.source === 'hotel_link' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelLinks')}
                        </Badge>
                      )}
                      {day.source === 'hotel_facts' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelFacts')}
                        </Badge>
                      )}
                      {day.source === 'hotel_photo' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelPhotos')}
                        </Badge>
                      )}
                      {day.source === 'hotel_question' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelQuestions')}
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>{formatDecimal(day.runs, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.inputTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheReadTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheWriteTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.outputTokens, 0)}</Table.Td>
                    <Table.Td>{dollars(day.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        {usage.data.media.length > 0 && (
          <>
            <Title order={4}>{t('ai.usage.mediaTitle')}</Title>
            <MediaDays media={usage.data.media} />
          </>
        )}
      </Stack>
    );
  }
  return (
    <Stack gap="lg">
      <Today />
      {/* The photos of the hotels shown to the customers (stage 10, part 61). */}
      <HotelPhotoCoverage />
      <Stack gap="xs">
        <Title order={3}>{t('ai.usage.daysTitle')}</Title>
        {days}
      </Stack>
    </Stack>
  );
}
