import {
  CONVERSATION_CHANNELS,
  DEAL_ALL_STAGES,
  FOLLOW_UP_RANGE_MAX,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  type FollowUpRow,
  type FollowUpScope,
  followUpToday,
  monthStart,
  shiftDay,
  shiftMonths,
  weekStart,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  Menu,
  NativeSelect,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
  useMatches,
} from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { IconChevronLeft, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import {
  CalendarLegend,
  dayOfRow,
  MonthGrid,
  monthGridRange,
  useDragMove,
  WeekColumns,
  weekdayName,
} from '../follow-ups/calendar-grids.js';
import { FollowUpCard, FollowUpPanel } from '../follow-ups/follow-up-card.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import {
  followUpErrorMessage,
  monthTitle,
  shortDay,
  weekTitle,
} from '../follow-ups/follow-up-text.js';
import { useFollowUpActions, useFollowUps } from '../follow-ups/use-follow-ups.js';
import { Page } from '../ui/page.js';

/** The views of the calendar: a month first, as a calendar opens (stage 10, part 109). */
const VIEWS = ['month', 'week', 'today', 'overdue'] as const;
type View = (typeof VIEWS)[number];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The done follow-ups the view «Просрочено» shows: of these last days. */
const DONE_DAYS = 30;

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
    view: VIEWS.find((value) => value === params.get('view')) ?? 'month',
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
  if (filters.view !== 'month') params.set('view', filters.view);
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
      return monthGridRange(at);
  }
}

/** The query of `GET /follow-ups` of the filters: a week and a month — every row of their days. */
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
  if (filters.view === 'week' || filters.view === 'month') {
    query.set('limit', String(FOLLOW_UP_RANGE_MAX));
  }
  return query.toString();
}

/** «Ср, 16.12 · сегодня»; a past day red. */
function DayHead({ day, today }: { day: string; today: string }) {
  const { common } = useDealsTranslation();
  return (
    <Text fw={700} size="sm" c={day < today ? 'red' : undefined}>
      {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {shortDay(day)}
      {day === today ? ` · ${common('followUps.page.today')}` : ''}
    </Text>
  );
}

/** The rows under their days. */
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
  const days = [...new Set(rows.map(dayOfRow))];
  return (
    <Stack gap="md">
      {days.map((day) => (
        <Stack key={day} gap={6} role="group" aria-label={shortDay(day)}>
          <DayHead day={day} today={today} />
          {rows
            .filter((row) => dayOfRow(row) === day)
            .map((row) => (
              <FollowUpCard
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

/**
 * «Календарь» (stage 10, part 107 — the owner: «мне бы добавить календарь очень удобный чтобы
 * отслеживать это все очень удобно. с фильтрами»; part 109 — «а почему календарь выглядит не как
 * календарь? а просто как список»): the follow-ups of the customers. It opens on a month from
 * Monday — the names in the days with the colour of why, a day's list under it, a follow-up opened
 * in a panel or dragged to another day; a week in seven columns; today and the overdue as lists; on
 * a phone a month of dots and a week as a list. The filters — whose, the manager, why, the channel,
 * the stage, the place, only the overdue, the done ones — in the address; many at once in the
 * lists. A manager writes to the customer: the bot only sets follow-ups.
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
  const [opened, setOpened] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [day, setDay] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState('');
  // The follow-ups dragged to a day stand there until the calendar is read again after the change.
  const [moved, setMoved] = useState<ReadonlyMap<string, string>>(new Map());

  const write = (next: Partial<CalendarFilters>) => {
    setChosen(new Set());
    setDay(null);
    setOpened(null);
    setParams(paramsOf({ ...filters, ...next }, defaultScope), { replace: true });
  };
  // The place goes to the address when the manager stops typing.
  const writeDestination = useDebouncedCallback((value: string) => {
    if (value.trim() !== filters.destination) write({ destination: value.trim() });
  }, 400);

  const rows = (list.data?.rows ?? []).map((row) => {
    const dueOn = moved.get(row.id);
    return dueOn === undefined ? row : { ...row, dueOn };
  });
  const moveTo = (row: FollowUpRow, dueOn: string) => {
    setMoved((now) => new Map(now).set(row.id, dueOn));
    void actions.update
      .mutateAsync({ id: row.id, body: { dueOn } })
      .catch(() => undefined)
      .finally(() =>
        setMoved((now) => {
          const next = new Map(now);
          next.delete(row.id);
          return next;
        }),
      );
  };
  const drag = useDragMove(today, moveTo);
  const at = filters.at ?? today;
  const range = rangeOf(filters, today);
  const month = filters.view === 'month';
  const columns = filters.view === 'week' && wide;
  // The day listed under a month: the one chosen; on a phone — today, when the grid has it.
  const listedDay = !month
    ? null
    : (day ?? (!wide && range !== null && today >= range[0] && today <= range[1] ? today : null));
  const listed = listedDay === null ? rows : rows.filter((row) => dayOfRow(row) === listedDay);
  const open = opened === null ? null : (rows.find((row) => row.id === opened) ?? null);
  const ids = [...chosen].filter((id) => rows.some((row) => row.id === id));
  const choose = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };
  const bulk = (action: Parameters<typeof actions.bulk.mutate>[0]['action']) =>
    actions.bulk.mutate({ ids, action }, { onSuccess: () => setChosen(new Set()) });
  const step = (forward: boolean) =>
    write({
      at:
        filters.view === 'week'
          ? shiftDay(weekStart(at), forward ? 7 : -7)
          : shiftMonths(monthStart(at), forward ? 1 : -1),
    });
  const title = month
    ? monthTitle(at, common)
    : range === null
      ? ''
      : weekTitle(range[0], range[1], common);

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
              write({ view: VIEWS.find((item) => item === value) ?? 'month', at: null })
            }
            data={VIEWS.map((value) => ({
              value,
              label: common(`followUps.page.views.${value}`),
            }))}
          />
          {(filters.view === 'week' || month) && (
            <Group gap={4} wrap="nowrap">
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.prev')}
                onClick={() => step(false)}
              >
                <IconChevronLeft size={16} aria-hidden />
              </ActionIcon>
              <Title order={3} fz="md" miw={wide ? 200 : undefined} ta="center">
                {title}
              </Title>
              <ActionIcon
                variant="default"
                aria-label={common('followUps.page.next')}
                onClick={() => step(true)}
              >
                <IconChevronRight size={16} aria-hidden />
              </ActionIcon>
              <Button size="compact-sm" variant="default" onClick={() => write({ at: null })}>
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
          {(filters.view === 'week' || month) && !filters.done && (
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
            {(month || columns) && <CalendarLegend movable={wide} />}
            {actions.update.error && (
              <Alert color="red" role="alert">
                {followUpErrorMessage(actions.update.error, common)}
              </Alert>
            )}
            {month && (
              <MonthGrid
                at={at}
                rows={rows}
                today={today}
                wide={wide}
                day={listedDay}
                onDay={(next) => setDay(wide && day === next ? null : next)}
                onOpen={(row) => setOpened(row.id)}
                drag={drag}
              />
            )}
            {columns && range !== null && (
              <WeekColumns
                from={range[0]}
                rows={rows}
                today={today}
                onOpen={(row) => setOpened(row.id)}
                drag={drag}
              />
            )}
            {month && listedDay !== null && (
              <Stack
                gap={6}
                role="region"
                aria-label={common('followUps.page.dayOf', { day: shortDay(listedDay) })}
              >
                <Group justify="space-between" wrap="nowrap">
                  <DayHead day={listedDay} today={today} />
                  {wide && (
                    <Button
                      size="compact-sm"
                      variant="subtle"
                      color="gray"
                      onClick={() => setDay(null)}
                    >
                      {common('followUps.page.hideDay')}
                    </Button>
                  )}
                </Group>
                {listed.length === 0 ? (
                  <Text size="sm" c="dimmed">
                    {common('followUps.page.empty')}
                  </Text>
                ) : (
                  listed.map((row) => (
                    <FollowUpCard
                      key={row.id}
                      row={row}
                      today={today}
                      selected={chosen.has(row.id)}
                      onSelect={(on) => choose(row.id, on)}
                      onEdit={() => setEditing(row)}
                    />
                  ))
                )}
              </Stack>
            )}
            {month && listedDay === null && !wide && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.pickDay')}
              </Text>
            )}
            {!month &&
              !columns &&
              (listed.length === 0 ? (
                <Text c="dimmed">{common('followUps.page.empty')}</Text>
              ) : (
                <DayList
                  rows={listed}
                  today={today}
                  chosen={chosen}
                  onChoose={choose}
                  onEdit={setEditing}
                />
              ))}
            {list.data.more && (
              <Text size="sm" c="dimmed">
                {common('followUps.page.more', { count: rows.length })}
              </Text>
            )}
          </>
        )}
      </Stack>
      {open !== null && (
        <FollowUpPanel
          row={open}
          today={today}
          onEdit={() => {
            setOpened(null);
            setEditing(open);
          }}
          onClose={() => setOpened(null)}
        />
      )}
      {adding && <FollowUpDialog onClose={() => setAdding(false)} />}
      {editing !== null && <FollowUpDialog followUp={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
