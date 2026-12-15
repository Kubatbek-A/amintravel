import {
  CONVERSATION_CHANNELS,
  DEAL_ALL_STAGES,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  type FollowUpRow,
  type FollowUpScope,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  shiftMonths,
  weekdayOf,
  weekStart,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Menu,
  NativeSelect,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  useMatches,
} from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import { REASON_COLOR } from '../follow-ups/customer-follow-ups.js';
import { FollowUpActions } from '../follow-ups/follow-up-actions.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  daysSince,
  followUpErrorMessage,
  followUpLine,
  offerText,
  shortDay,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions, useFollowUps } from '../follow-ups/use-follow-ups.js';
import { Page } from '../ui/page.js';

/** The views of the calendar: today, the overdue, a week, a month. */
const VIEWS = ['today', 'overdue', 'week', 'month'] as const;
type View = (typeof VIEWS)[number];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The done follow-ups the view «Просрочено» shows: of these last days. */
const DONE_DAYS = 30;
/** The days of the week from Monday, by their names of `followUps.page.weekdays`. */
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** The name of the day of the week of `day`. */
const weekdayName = (day: string) => WEEKDAYS[weekdayOf(day) - 1] ?? 'mon';

/** The filters of the calendar, as its address has them. */
interface CalendarFilters {
  view: View;
  /** A day of the week or month shown; none — today's. */
  at: string | null;
  done: boolean;
  overdueOnly: boolean;
  scope: FollowUpScope;
  manager: string;
  reason: string;
  channel: string;
  stage: string;
  destination: string;
}

const FILTER_KEYS = ['manager', 'reason', 'channel', 'stage', 'destination'] as const;

function filtersOf(params: URLSearchParams, defaultScope: FollowUpScope): CalendarFilters {
  const at = params.get('at');
  return {
    view: VIEWS.find((value) => value === params.get('view')) ?? 'today',
    at: at !== null && ISO_DAY.test(at) ? at : null,
    done: params.get('done') === '1',
    overdueOnly: params.get('overdue') === '1',
    scope: FOLLOW_UP_SCOPES.find((value) => value === params.get('scope')) ?? defaultScope,
    manager: params.get('manager') ?? '',
    reason: params.get('reason') ?? '',
    channel: params.get('channel') ?? '',
    stage: params.get('stage') ?? '',
    destination: params.get('destination') ?? '',
  };
}

/** The address of the page: nothing that is a default. */
function paramsOf(filters: CalendarFilters, defaultScope: FollowUpScope): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.view !== 'today') params.set('view', filters.view);
  if (filters.at !== null && (filters.view === 'week' || filters.view === 'month')) {
    params.set('at', filters.at);
  }
  if (filters.done) params.set('done', '1');
  if (filters.overdueOnly) params.set('overdue', '1');
  if (filters.scope !== defaultScope) params.set('scope', filters.scope);
  for (const key of FILTER_KEYS) if (filters[key] !== '') params.set(key, filters[key]);
  return params;
}

/** The days the view shows: [from, to]; none — the overdue (all before today). */
function rangeOf(filters: CalendarFilters, today: string): [string, string] | null {
  const at = filters.at ?? today;
  switch (filters.view) {
    case 'today':
      return [today, today];
    case 'overdue':
      return filters.done ? [shiftDay(today, -DONE_DAYS), today] : null;
    case 'week':
      return [weekStart(at), shiftDay(weekStart(at), 6)];
    case 'month':
      return [monthStart(at), monthEnd(at)];
  }
}

/** The query of `GET /follow-ups` of the filters. */
function queryOf(filters: CalendarFilters, today: string): string {
  const query = new URLSearchParams();
  if (filters.done) query.set('status', 'done');
  const range = rangeOf(filters, today);
  if (range !== null) {
    query.set('from', range[0]);
    query.set('to', range[1]);
  }
  if (!filters.done && (filters.view === 'overdue' || filters.overdueOnly)) {
    query.set('overdue', '1');
  }
  query.set('scope', filters.scope);
  for (const key of FILTER_KEYS) if (filters[key] !== '') query.set(key, filters[key]);
  return query.toString();
}

/** The day a row stands under: its day, or the day it was done. */
const dayOfRow = (row: FollowUpRow) =>
  row.doneAt === null ? row.dueOn : followUpToday(new Date(row.doneAt));

/** One follow-up of the calendar: who, why, what was offered, the channel, who writes, actions. */
function CalendarRow({
  row,
  today,
  selected,
  onSelect,
  onEdit,
}: {
  row: FollowUpRow;
  today: string;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onEdit: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const title = customerTitle(row.customer, common);
  const silent =
    row.lastCustomerMessageAt === null ? null : daysSince(row.lastCustomerMessageAt, today);
  return (
    <Paper withBorder p="xs" data-follow-up={row.id}>
      <Group gap="xs" align="flex-start" wrap="nowrap">
        {row.doneAt === null && row.canChange && (
          <Checkbox
            mt={2}
            checked={selected}
            onChange={(event) => onSelect(event.currentTarget.checked)}
            aria-label={common('followUps.page.select', { name: title })}
          />
        )}
        <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
          <Group gap={6} wrap="wrap">
            {row.dueTime !== null && (
              <Text size="sm" fw={700}>
                {row.dueTime}
              </Text>
            )}
            <Anchor component={Link} to={customerHref(row.customer.id)} fw={600} size="sm">
              {title}
            </Anchor>
            <Badge variant="light" color={REASON_COLOR[row.reason]}>
              {common(`followUps.reasons.${row.reason}`)}
            </Badge>
            {row.author === 'bot' && (
              <Badge variant="outline" color="gray" size="xs">
                {common('followUps.byBot')}
              </Badge>
            )}
          </Group>
          <Text size="sm">{followUpLine(row, today, common)}</Text>
          {row.note !== null && (
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {row.note}
            </Text>
          )}
          {row.offer !== null && (
            <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
              {offerText(row.offer, common)}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {[
              row.deal === null
                ? null
                : [t(`stages.${row.deal.stage}`), row.deal.destination].filter(Boolean).join(', '),
              row.channel === null ? null : common(`conversations.channels.${row.channel}`),
              common('followUps.holder', {
                name: row.holder?.name ?? common('followUps.nobody'),
              }),
              silent === null
                ? null
                : common('followUps.silentDays', {
                    days: common('followUps.days', { count: silent }),
                  }),
              row.doneAt === null || row.outcome === null
                ? null
                : common(`followUps.outcomes.${row.outcome}`),
            ]
              .filter((part) => part !== null && part !== '')
              .join(' · ')}
          </Text>
          <FollowUpActions row={row} today={today} onEdit={onEdit} />
        </Stack>
      </Group>
    </Paper>
  );
}

/** The rows under their days: «Вт, 15.12 · сегодня». */
function DayList({
  rows,
  today,
  chosen,
  onChoose,
  onEdit,
}: {
  rows: readonly FollowUpRow[];
  today: string;
  chosen: ReadonlySet<string>;
  onChoose: (id: string, on: boolean) => void;
  onEdit: (row: FollowUpRow) => void;
}) {
  const { common } = useDealsTranslation();
  const days = [...new Set(rows.map(dayOfRow))];
  return (
    <Stack gap="md">
      {days.map((day) => (
        <Stack key={day} gap={6} role="group" aria-label={shortDay(day)}>
          <Text fw={700} size="sm" c={day < today ? 'red' : undefined}>
            {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {shortDay(day)}
            {day === today ? ` · ${common('followUps.page.today')}` : ''}
          </Text>
          {rows
            .filter((row) => dayOfRow(row) === day)
            .map((row) => (
              <CalendarRow
                key={row.id}
                row={row}
                today={today}
                selected={chosen.has(row.id)}
                onSelect={(on) => onChoose(row.id, on)}
                onEdit={() => onEdit(row)}
              />
            ))}
        </Stack>
      ))}
    </Stack>
  );
}

/** A month on a wide screen: the days with how many follow-ups each; a day opens its list. */
function MonthGrid({
  from,
  rows,
  today,
  day,
  onDay,
}: {
  from: string;
  rows: readonly FollowUpRow[];
  today: string;
  day: string | null;
  onDay: (day: string) => void;
}) {
  const { common } = useDealsTranslation();
  const first = weekStart(from);
  const last = monthEnd(from);
  const cells: string[] = [];
  for (let at = first; at <= last || weekdayOf(at) !== 1; at = shiftDay(at, 1)) cells.push(at);
  return (
    <SimpleGrid cols={7} spacing={4} role="grid" aria-label={common('followUps.page.views.month')}>
      {WEEKDAYS.map((weekday) => (
        <Text key={weekday} size="xs" c="dimmed" ta="center">
          {common(`followUps.page.weekdays.${weekday}`)}
        </Text>
      ))}
      {cells.map((cell) => {
        const ofDay = rows.filter((row) => dayOfRow(row) === cell);
        const inMonth = cell.slice(0, 7) === from.slice(0, 7);
        return (
          <UnstyledButton
            key={cell}
            onClick={() => onDay(cell)}
            aria-pressed={day === cell}
            aria-label={common('followUps.page.dayCount', {
              day: shortDay(cell),
              count: ofDay.length,
            })}
            p={4}
            mih={64}
            style={{
              border: '1px solid var(--mantine-color-default-border)',
              borderRadius: 'var(--mantine-radius-sm)',
              opacity: inMonth ? 1 : 0.45,
              background:
                day === cell
                  ? 'var(--mantine-color-blue-light)'
                  : cell === today
                    ? 'var(--mantine-color-yellow-light)'
                    : undefined,
            }}
          >
            <Text size="xs" fw={cell === today ? 700 : 400}>
              {Number(cell.slice(8, 10))}
            </Text>
            {ofDay.length > 0 && (
              <Group gap={2}>
                {FOLLOW_UP_REASONS.map((reason) => {
                  const count = ofDay.filter((row) => row.reason === reason).length;
                  return count === 0 ? null : (
                    <Badge key={reason} size="xs" variant="light" color={REASON_COLOR[reason]}>
                      {count}
                    </Badge>
                  );
                })}
              </Group>
            )}
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}

/**
 * «Календарь» (stage 10, part 107 — the owner: «мне бы добавить календарь очень удобный чтобы
 * отслеживать это все очень удобно. с фильтрами»): the follow-ups of the customers — today, the
 * overdue, a week, a month (a grid on a wide screen, the list by days on a phone); the filters —
 * whose, the manager, why, the channel, the stage, the place, only the overdue, the done ones — in
 * the address; a row — who, why and since when, what was offered, what to do; many at once —
 * «Перенести», «Готово», «Назначить ответственного». «Добавить» finds the customer. A manager writes
 * to the customer: the bot only sets follow-ups.
 */
export function CalendarPage() {
  const { t, common } = useDealsTranslation();
  const me = useCurrentManager();
  const defaultScope: FollowUpScope = me.data?.role === 'admin' ? 'all' : 'mine_or_none';
  const [params, setParams] = useSearchParams();
  const filters = filtersOf(params, defaultScope);
  const today = followUpToday();
  const [typed, setTyped] = useState(filters.destination);
  const list = useFollowUps(queryOf(filters, today));
  const people = useAssignees().data?.managers ?? [];
  const actions = useFollowUpActions();
  const wide = useMatches({ base: false, md: true });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FollowUpRow | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState('');

  const write = (next: Partial<CalendarFilters>) => {
    setChosen(new Set());
    setDay(null);
    setParams(paramsOf({ ...filters, ...next }, defaultScope), { replace: true });
  };
  // The place goes to the address when the manager stops typing.
  const writeDestination = useDebouncedCallback((value: string) => {
    if (value.trim() !== filters.destination) write({ destination: value.trim() });
  }, 400);

  const rows = list.data?.rows ?? [];
  const range = rangeOf(filters, today);
  const shown =
    filters.view === 'month' && wide && day !== null
      ? rows.filter((row) => dayOfRow(row) === day)
      : rows;
  const ids = [...chosen].filter((id) => rows.some((row) => row.id === id));
  const choose = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const bulk = (action: Parameters<typeof actions.bulk.mutate>[0]['action']) =>
    actions.bulk.mutate({ ids, action }, { onSuccess: () => setChosen(new Set()) });
  const step = (forward: boolean) => {
    const at = filters.at ?? today;
    write({
      at:
        filters.view === 'week'
          ? shiftDay(weekStart(at), forward ? 7 : -7)
          : shiftMonths(monthStart(at), forward ? 1 : -1),
    });
  };

  return (
    <Page
      title={common('followUps.title')}
      description={common('followUps.intro')}
      actions={
        <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={() => setAdding(true)}>
          {common('followUps.add')}
        </Button>
      }
    >
      <Stack gap="sm">
        <Group gap="xs" wrap="wrap">
          <SegmentedControl
            aria-label={common('followUps.page.view')}
            value={filters.view}
            onChange={(value) =>
              write({ view: VIEWS.find((item) => item === value) ?? 'today', at: null })
            }
            data={VIEWS.map((value) => ({
              value,
              label: common(`followUps.page.views.${value}`),
            }))}
          />
          {(filters.view === 'week' || filters.view === 'month') && range !== null && (
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.prev')}
                onClick={() => step(false)}
              >
                <IconChevronLeft size={16} aria-hidden />
              </ActionIcon>
              <Text size="sm" fw={600}>
                {shortDay(range[0])} – {shortDay(range[1])}
              </Text>
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.next')}
                onClick={() => step(true)}
              >
                <IconChevronRight size={16} aria-hidden />
              </ActionIcon>
              <Button size="compact-sm" variant="subtle" onClick={() => write({ at: null })}>
                {common('followUps.page.toToday')}
              </Button>
            </Group>
          )}
          <SegmentedControl
            aria-label={common('followUps.page.scope')}
            value={filters.scope}
            onChange={(value) => write({ scope: value === 'all' ? 'all' : 'mine_or_none' })}
            data={FOLLOW_UP_SCOPES.map((value) => ({
              value,
              label: common(`followUps.page.scopes.${value}`),
            }))}
          />
        </Group>
        <Group
          gap="xs"
          wrap="wrap"
          align="flex-end"
          role="group"
          aria-label={common('followUps.page.filters.title')}
        >
          <NativeSelect
            aria-label={common('followUps.page.filters.manager')}
            value={filters.manager}
            onChange={(event) => write({ manager: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyManager') },
              { value: 'none', label: common('followUps.page.filters.noManager') },
              ...people.map((person) => ({ value: person.id, label: person.name })),
            ]}
            w={170}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.reason')}
            value={filters.reason}
            onChange={(event) => write({ reason: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyReason') },
              ...FOLLOW_UP_REASONS.map((value) => ({
                value,
                label: common(`followUps.reasons.${value}`),
              })),
            ]}
            w={190}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.channel')}
            value={filters.channel}
            onChange={(event) => write({ channel: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyChannel') },
              ...CONVERSATION_CHANNELS.map((value) => ({
                value,
                label: common(`conversations.channels.${value}`),
              })),
            ]}
            w={150}
          />
          <NativeSelect
            aria-label={common('followUps.page.filters.stage')}
            value={filters.stage}
            onChange={(event) => write({ stage: event.currentTarget.value })}
            data={[
              { value: '', label: common('followUps.page.filters.anyStage') },
              ...DEAL_ALL_STAGES.map((value) => ({ value, label: t(`stages.${value}`) })),
            ]}
            w={190}
          />
          <TextInput
            aria-label={common('followUps.page.filters.destination')}
            placeholder={common('followUps.page.filters.destination')}
            value={typed}
            onChange={(event) => {
              setTyped(event.currentTarget.value);
              writeDestination(event.currentTarget.value);
            }}
            w={160}
          />
          {(filters.view === 'week' || filters.view === 'month') && !filters.done && (
            <Checkbox
              label={common('followUps.page.filters.overdueOnly')}
              checked={filters.overdueOnly}
              onChange={(event) => write({ overdueOnly: event.currentTarget.checked })}
            />
          )}
          <Checkbox
            label={common('followUps.page.filters.done')}
            checked={filters.done}
            onChange={(event) => write({ done: event.currentTarget.checked })}
          />
        </Group>
        {ids.length > 0 && (
          <Paper withBorder p="xs" role="toolbar" aria-label={common('followUps.page.bulk')}>
            <Group gap="xs" wrap="wrap">
              <Text size="sm" fw={600}>
                {common('followUps.page.selected', { count: ids.length })}
              </Text>
              <Menu position="bottom-start">
                <Menu.Target>
                  <Button size="compact-sm" variant="light" loading={actions.bulk.isPending}>
                    {common('followUps.move')}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => bulk({ kind: 'shift', days: 1 })}>
                    {common('followUps.moves.plus1')}
                  </Menu.Item>
                  <Menu.Item onClick={() => bulk({ kind: 'shift', days: 3 })}>
                    {common('followUps.moves.plus3')}
                  </Menu.Item>
                  <Menu.Item onClick={() => bulk({ kind: 'move', dueOn: shiftDay(today, 7) })}>
                    {common('followUps.moves.week')}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
              <Button
                size="compact-sm"
                variant="light"
                color="green"
                loading={actions.bulk.isPending}
                onClick={() => bulk({ kind: 'done', outcome: 'done' })}
              >
                {common('followUps.done')}
              </Button>
              <NativeSelect
                aria-label={common('followUps.page.assignTo')}
                value={assignTo}
                onChange={(event) => setAssignTo(event.currentTarget.value)}
                data={[
                  { value: '', label: common('followUps.dialog.assigneeHolder') },
                  ...people.map((person) => ({ value: person.id, label: person.name })),
                ]}
                size="xs"
                w={180}
              />
              <Button
                size="compact-sm"
                variant="light"
                loading={actions.bulk.isPending}
                onClick={() =>
                  bulk({ kind: 'assign', assigneeId: assignTo === '' ? null : assignTo })
                }
              >
                {common('followUps.page.assign')}
              </Button>
              <Button
                size="compact-sm"
                variant="subtle"
                color="gray"
                onClick={() => setChosen(new Set())}
              >
                {common('followUps.page.clear')}
              </Button>
            </Group>
          </Paper>
        )}
        {actions.bulk.data !== undefined && (
          <Text size="sm" c="dimmed">
            {common('followUps.page.bulkDone', actions.bulk.data)}
          </Text>
        )}
        {actions.bulk.error && (
          <Alert color="red" role="alert">
            {followUpErrorMessage(actions.bulk.error, common)}
          </Alert>
        )}
        {list.data === undefined ? (
          list.isError ? (
            <Alert color="red" role="alert">
              <Group gap="xs">
                <Text size="sm">{followUpErrorMessage(list.error, common)}</Text>
                <Button size="compact-sm" variant="default" onClick={() => void list.refetch()}>
                  {common('errors.retry')}
                </Button>
              </Group>
            </Alert>
          ) : (
            <Center py="xl">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )
        ) : (
          <>
            {filters.view === 'month' && wide && range !== null && (
              <MonthGrid
                from={range[0]}
                rows={rows}
                today={today}
                day={day}
                onDay={(next) => setDay(day === next ? null : next)}
              />
            )}
            {shown.length === 0 ? (
              <Text c="dimmed">{common('followUps.page.empty')}</Text>
            ) : (
              <Box>
                <DayList
                  rows={shown}
                  today={today}
                  chosen={chosen}
                  onChoose={choose}
                  onEdit={setEditing}
                />
              </Box>
            )}
            {list.data.more && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.more', { count: rows.length })}
              </Text>
            )}
          </>
        )}
      </Stack>
      {adding && <FollowUpDialog onClose={() => setAdding(false)} />}
      {editing !== null && <FollowUpDialog followUp={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
