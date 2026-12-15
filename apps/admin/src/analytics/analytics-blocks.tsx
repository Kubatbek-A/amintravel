import { type AnalyticsMetric, type AnalyticsOverview, type AnalyticsPair } from '@amin/contracts';
import {
  ActionIcon,
  Anchor,
  Badge,
  Group,
  Paper,
  Popover,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconHelpCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { formatDecimal } from '../format.js';
import { useAnalyticsTranslation } from './analytics-i18n.js';
import {
  biggestDrop,
  changeOf,
  type Duration,
  durationOf,
  monthName,
  percentOf,
} from './analytics-text.js';

/** Opens the list of the customers behind a number: its metric, its title, its value. */
export type OpenList = (metric: AnalyticsMetric, label: string, value?: string) => void;

interface BlockProps {
  data: AnalyticsOverview;
  open: OpenList;
}

/** The short definition of a number, opened by a tap (a tooltip does not open on a phone). */
function Hint({ label, text }: { label: string; text: string }) {
  const { t } = useAnalyticsTranslation();
  return (
    <Popover width={300} withArrow shadow="md" position="bottom-start">
      <Popover.Target>
        <ActionIcon variant="subtle" color="gray" size="sm" aria-label={`${t('hint')}: ${label}`}>
          <IconHelpCircle size={16} stroke={1.6} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm">{text}</Text>
      </Popover.Dropdown>
    </Popover>
  );
}

/** A number; with any behind it — a button that opens their list. */
function Count({
  value,
  label,
  onOpen,
  size = 'xl',
  color,
}: {
  value: number;
  label: string;
  onOpen?: () => void;
  size?: string;
  /** `red`: a number that asks for attention (customers who wait). */
  color?: string;
}) {
  const { t } = useAnalyticsTranslation();
  const text = formatDecimal(value, 0);
  if (value === 0 || onOpen === undefined) {
    return (
      <Text fw={700} fz={size} lh={1.2} c={color}>
        {text}
      </Text>
    );
  }
  return (
    <Anchor
      component="button"
      type="button"
      w="fit-content"
      fw={700}
      fz={size}
      lh={1.2}
      c={color}
      onClick={onOpen}
      aria-label={t('showList', { label, count: value })}
    >
      {text}
    </Anchor>
  );
}

/** The number against the period before: «▲ 12 % · было 25». */
function Change({ pair }: { pair: AnalyticsPair }) {
  const { t } = useAnalyticsTranslation();
  const change = changeOf(pair);
  switch (change.kind) {
    case 'same':
      return (
        <Text size="xs" c="dimmed">
          {t('change.same')}
        </Text>
      );
    case 'fromZero':
      return (
        <Text size="xs" c="teal">
          {t('change.fromZero')}
        </Text>
      );
    default:
      return (
        <Text size="xs" c={change.kind === 'up' ? 'teal' : 'red'}>
          {t(`change.${change.kind}`, { percent: change.percent })} ·{' '}
          {t('change.was', { count: pair.previous })}
        </Text>
      );
  }
}

function DurationText({ seconds }: { seconds: number | null }) {
  const { t } = useAnalyticsTranslation();
  const duration: Duration = durationOf(seconds);
  const { key, ...values } = duration;
  return <>{t(`duration.${key}`, values)}</>;
}

/** A tile of a number: its name, its definition, the number and below it what else it says. */
function Tile({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap={4}>
        <Group gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
            {label}
          </Text>
          <Hint label={label} text={hint} />
        </Group>
        {children}
      </Stack>
    </Paper>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Stack gap="xs" component="section" aria-label={title}>
      <Group gap={4}>
        <Title order={3}>{title}</Title>
        {hint !== undefined && <Hint label={title} text={hint} />}
      </Group>
      {children}
    </Stack>
  );
}

const SUMMARY = ['deals', 'leads', 'booked', 'paid'] as const;

/** «Итог периода»: the new customers (by channel), the requests, the leads, the bookings, the payments, their sums. */
export function SummaryBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { summary } = data;
  const money = (rows: readonly { currency: string; amount: number }[]) =>
    rows.map((row) => `${formatDecimal(row.amount, 0)} ${row.currency}`);
  return (
    <Section title={t('summary.title')}>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
        <Tile label={t('summary.customers')} hint={t('hints.customers')}>
          <Count
            value={summary.customers.current}
            label={t('summary.customers')}
            onOpen={() => open('customers', t('summary.customers'))}
          />
          <Change pair={summary.customers} />
          {(['customersWhatsapp', 'customersInstagram'] as const).map((key) => (
            <Group key={key} gap={6} wrap="nowrap" align="baseline">
              <Text size="sm">{t(`summary.${key}`)}</Text>
              <Count
                size="sm"
                value={summary[key].current}
                label={`${t('summary.customers')}, ${t(`summary.${key}`)}`}
                onOpen={() =>
                  open(
                    key === 'customersWhatsapp' ? 'customers_whatsapp' : 'customers_instagram',
                    `${t('summary.customers')}, ${t(`summary.${key}`)}`,
                  )
                }
              />
              <Hint label={t(`summary.${key}`)} text={t(`hints.${key}`)} />
            </Group>
          ))}
        </Tile>
        {SUMMARY.map((key) => (
          <Tile key={key} label={t(`summary.${key}`)} hint={t(`hints.${key}`)}>
            <Count
              value={summary[key].current}
              label={t(`summary.${key}`)}
              onOpen={() => open(key, t(`summary.${key}`))}
            />
            <Change pair={summary[key]} />
          </Tile>
        ))}
        <Tile label={t('summary.sums')} hint={t('hints.sums')}>
          {summary.paidSums.current.length === 0 ? (
            <Text fw={700} fz="lg">
              {t('summary.noSums')}
            </Text>
          ) : (
            money(summary.paidSums.current).map((line) => (
              <Text key={line} fw={700} fz="lg" lh={1.2}>
                {line}
              </Text>
            ))
          )}
          {summary.paidWithoutSum > 0 && (
            <Text size="xs" c="dimmed">
              {t('summary.withoutSum', { count: summary.paidWithoutSum })}
            </Text>
          )}
          {summary.paidSums.previous.length > 0 && (
            <Text size="xs" c="dimmed">
              {t('summary.wasSums', { sums: money(summary.paidSums.previous).join(', ') })}
            </Text>
          )}
        </Tile>
      </SimpleGrid>
    </Section>
  );
}

/** «Воронка»: the requests of the period by the furthest stage, the biggest drop, the reasons. */
export function FunnelBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { steps, lost } = data.funnel;
  const counts = steps.map((step) => step.count);
  const drop = biggestDrop(counts);
  const first = counts[0] ?? 0;
  return (
    <Section title={t('funnel.title')} hint={t('hints.funnel')}>
      <Paper withBorder p="sm" radius="md">
        <Stack gap="sm">
          {steps.map((step, index) => {
            const label = t(`funnel.stages.${step.stage}`);
            const dropped = index === drop;
            return (
              <Stack key={step.stage} gap={2}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={dropped ? 600 : undefined}>
                    {label}
                  </Text>
                  <Count
                    size="md"
                    value={step.count}
                    label={label}
                    onOpen={() => open('stage', label, step.stage)}
                  />
                </Group>
                <Progress
                  value={percentOf(step.count, first)}
                  color={dropped ? 'red' : 'blue'}
                  size="sm"
                  aria-label={label}
                />
                {index > 0 && (
                  <Text size="xs" c={dropped ? 'red' : 'dimmed'}>
                    {t('funnel.ofPrevious', { percent: percentOf(step.count, counts[index - 1]!) })}
                    {dropped ? ` · ${t('funnel.drop')}` : ''}
                  </Text>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Paper>
      <Group gap={4}>
        <Text fw={600}>{t('funnel.lost')}</Text>
        <Hint label={t('funnel.lost')} text={t('hints.lost')} />
      </Group>
      {lost.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('funnel.noLost')}
        </Text>
      ) : (
        <Paper withBorder p="sm" radius="md">
          <Stack gap={6}>
            {lost.map((row) => {
              const label = t(`funnel.reasons.${row.reason}`);
              return (
                <Group key={row.reason} justify="space-between" wrap="nowrap">
                  <Text size="sm">{label}</Text>
                  <Count
                    size="md"
                    value={row.count}
                    label={`${t('funnel.lost')}: ${label}`}
                    onOpen={() => open('lost', `${t('funnel.lost')}: ${label}`, row.reason)}
                  />
                </Group>
              );
            })}
          </Stack>
        </Paper>
      )}
    </Section>
  );
}

/** A line of a card: a name and its number (a button, when it opens a list). */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      {children}
    </Group>
  );
}

/** «Скорость и работа команды»: the answers of the bot and of the managers, each manager. */
export function TeamBlock({ data, open }: BlockProps) {
  const { t } = useAnalyticsTranslation();
  const { team } = data;
  const replies = [
    ['bot', team.bot],
    ['managers', team.managers],
  ] as const;
  return (
    <Section title={t('team.title')}>
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="xs">
        {replies.map(([key, reply]) => (
          <Tile key={key} label={t(`team.${key}`)} hint={t(`hints.${key}`)}>
            <Text fw={700} fz="xl" lh={1.2}>
              <DurationText seconds={reply.medianSeconds} />
            </Text>
            <Text size="xs" c="dimmed">
              {reply.count === 0
                ? t('team.noAnswers')
                : `${t('team.median')}, ${t('team.answers', { count: reply.count })}`}
            </Text>
          </Tile>
        ))}
        {(['botLeads', 'botHandoffs'] as const).map((key) => (
          <Tile key={key} label={t(`team.${key}`)} hint={t(`hints.${key}`)}>
            <Count
              value={team[key]}
              label={t(`team.${key}`)}
              onOpen={() =>
                open(key === 'botLeads' ? 'bot_leads' : 'bot_handoffs', t(`team.${key}`))
              }
            />
          </Tile>
        ))}
      </SimpleGrid>
      <Group gap={4}>
        <Text fw={600}>{t('team.people')}</Text>
        <Hint label={t('team.people')} text={t('hints.people')} />
      </Group>
      {team.people.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('team.nobody')}
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
          {team.people.map((person) => (
            <Paper
              key={person.id}
              withBorder
              p="sm"
              radius="md"
              component="article"
              aria-label={person.name}
            >
              <Stack gap={4}>
                <Group gap="xs">
                  <Text fw={600}>{person.name}</Text>
                  {!person.active && (
                    <Badge size="xs" variant="light" color="gray">
                      {t('team.inactive')}
                    </Badge>
                  )}
                </Group>
                <Line label={t('team.open')}>
                  <Count
                    size="sm"
                    value={person.open}
                    label={`${person.name}: ${t('team.open')}`}
                    onOpen={() =>
                      open('manager_open', `${person.name}: ${t('team.open')}`, person.id)
                    }
                  />
                </Line>
                <Line label={t('team.paid')}>
                  <Count
                    size="sm"
                    value={person.paid}
                    label={`${person.name}: ${t('team.paid')}`}
                    onOpen={() =>
                      open('manager_paid', `${person.name}: ${t('team.paid')}`, person.id)
                    }
                  />
                </Line>
                <Line label={t('team.conversion')}>
                  <Text size="sm" fw={600}>
                    {person.cohort === 0
                      ? t('duration.none')
                      : t('team.conversionValue', {
                          percent: percentOf(person.cohortPaid, person.cohort),
                          paid: person.cohortPaid,
                          all: person.cohort,
                        })}
                  </Text>
                </Line>
                <Line label={t('team.reply')}>
                  <Text size="sm" fw={600}>
                    <DurationText seconds={person.reply.medianSeconds} />
                  </Text>
                </Line>
                <Line label={t('team.waiting')}>
                  <Count
                    size="sm"
                    color={person.waiting > 0 ? 'red' : undefined}
                    value={person.waiting}
                    label={`${person.name}: ${t('team.waiting')}`}
                    onOpen={() =>
                      open('waiting', `${person.name}: ${t('team.waiting')}`, person.id)
                    }
                  />
                </Line>
              </Stack>
            </Paper>
          ))}
        </SimpleGrid>
      )}
      <Group gap="xs" wrap="nowrap">
        <Text size="sm">{t('team.unheld')}</Text>
        <Count
          size="sm"
          color={team.unheldWaiting > 0 ? 'red' : undefined}
          value={team.unheldWaiting}
          label={t('team.unheld')}
          onOpen={() => open('waiting', t('team.unheld'), 'none')}
        />
      </Group>
    </Section>
  );
}

/** Bars of a list: a name, its number, its share of the largest. */
function Bars({
  rows,
  footer,
}: {
  rows: readonly { key: string; label: string; count: number; onOpen: () => void }[];
  footer?: string;
}) {
  const { t } = useAnalyticsTranslation();
  const largest = Math.max(0, ...rows.map((row) => row.count));
  return (
    <Stack gap={6}>
      {rows.length === 0 && (
        <Text size="sm" c="dimmed">
          {t('demand.none')}
        </Text>
      )}
      {rows.map((row) => (
        <Stack key={row.key} gap={2}>
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">{row.label}</Text>
            <Count size="sm" value={row.count} label={row.label} onOpen={row.onOpen} />
          </Group>
          <Progress value={percentOf(row.count, largest)} size="xs" aria-label={row.label} />
        </Stack>
      ))}
      {footer !== undefined && (
        <Text size="xs" c="dimmed">
          {footer}
        </Text>
      )}
    </Stack>
  );
}

/** «Спрос»: the places, the months, the kinds of the leads, where the bot found nothing. */
export function DemandBlock({
  data,
  open,
  searchesPartial,
}: BlockProps & { searchesPartial: boolean }) {
  const { t } = useAnalyticsTranslation();
  const { demand } = data;
  const card = (key: 'destinations' | 'months' | 'kinds' | 'empty', body: ReactNode) => (
    <Paper withBorder p="sm" radius="md" component="article" aria-label={t(`demand.${key}`)}>
      <Stack gap="xs">
        <Group gap={4}>
          <Text fw={600}>{t(`demand.${key}`)}</Text>
          <Hint label={t(`demand.${key}`)} text={t(`hints.${key}`)} />
        </Group>
        {body}
      </Stack>
    </Paper>
  );
  return (
    <Section title={t('demand.title')}>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {card(
          'destinations',
          <Bars
            rows={demand.destinations.map((row) => ({
              key: row.name,
              label: row.name,
              count: row.count,
              onOpen: () => open('destination', row.name, row.name),
            }))}
            footer={
              demand.noDestination > 0
                ? t('demand.noDestination', { count: demand.noDestination })
                : undefined
            }
          />,
        )}
        {card(
          'months',
          <Bars
            rows={demand.months.map((row) => ({
              key: row.month,
              label: monthName(row.month),
              count: row.count,
              onOpen: () => open('month', monthName(row.month), row.month),
            }))}
            footer={demand.noMonth > 0 ? t('demand.noMonth', { count: demand.noMonth }) : undefined}
          />,
        )}
        {card(
          'kinds',
          <Bars
            rows={(['excursion', 'hotel'] as const).map((key) => ({
              key,
              label: t(`demand.${key}`),
              count: demand[key],
              onOpen: () => open(key, t(`demand.${key}`)),
            }))}
          />,
        )}
        {card(
          'empty',
          <Stack gap={6}>
            {demand.empty.length === 0 ? (
              <Text size="sm" c="dimmed">
                {t('demand.noEmpty')}
              </Text>
            ) : (
              demand.empty.map((row) => (
                <Group key={row.country} justify="space-between" wrap="nowrap">
                  <Text size="sm">{row.country}</Text>
                  <Group gap={4} wrap="nowrap">
                    <Count
                      size="sm"
                      value={row.empty}
                      label={`${t('demand.empty')}: ${row.country}`}
                      onOpen={() =>
                        open('empty', `${t('demand.empty')}: ${row.country}`, row.country)
                      }
                    />
                    <Text size="sm" c="dimmed">
                      {t('demand.emptyOf', { searched: row.searched })}
                    </Text>
                  </Group>
                </Group>
              ))
            )}
            {searchesPartial && (
              <Text size="xs" c="dimmed">
                {t('searchesKept')}
              </Text>
            )}
          </Stack>,
        )}
      </SimpleGrid>
    </Section>
  );
}
