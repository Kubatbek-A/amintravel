import {
  FOLLOW_UP_REASONS,
  type FollowUpRow,
  followUpToday,
  monthEnd,
  monthStart,
  shiftDay,
  weekdayOf,
  weekStart,
} from '@amin/contracts';
import { Badge, Box, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type CSSProperties, type DragEvent, type KeyboardEvent, useState } from 'react';
import { customerTitle } from '../conversations/conversation-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { REASON_COLOR } from './customer-follow-ups.js';
import { byTime, monthTitle, shortDay, weekTitle } from './follow-up-text.js';

/*
 * The grids of the calendar (stage 10, part 109 — the owner: «а почему календарь выглядит не как
 * календарь? а просто как список»): a month from Monday with the names in its days, the colour of
 * why, «ещё N»; a week in seven columns; a follow-up dragged to another day (on a computer).
 */

/** The days of the week from Monday, by their names of `followUps.page.weekdays`. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
/** The name of the day of the week of `day`. */
export const weekdayName = (day: string) => WEEKDAYS[weekdayOf(day) - 1] ?? 'mon';

/** The day a row stands under: its day, or the day it was done. */
export const dayOfRow = (row: FollowUpRow) =>
  row.doneAt === null ? row.dueOn : followUpToday(new Date(row.doneAt));

/** The days of the grid of the month of `day`: from the Monday of its first week to the Sunday of its last. */
export function monthGridRange(day: string): [string, string] {
  return [weekStart(monthStart(day)), shiftDay(weekStart(monthEnd(day)), 6)];
}

/** The follow-ups a day of a month shows by name; the rest — «ещё N». */
const CELL_MAX = 3;
/** The dots a day shows on a phone; more — their number too. */
const DOTS_MAX = 4;
const BORDER = '1px solid var(--mantine-color-default-border)';
/** A day a follow-up is dragged over. */
const OVER = 'var(--mantine-color-green-light)';
const NAME: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
  flex: 1,
};

/** The days from `from` to `to`, both included. */
function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day);
  return days;
}

/** The rows under their days: of no time first, then by the time. */
function rowsByDay(rows: readonly FollowUpRow[]): Map<string, FollowUpRow[]> {
  const days = new Map<string, FollowUpRow[]>();
  for (const row of rows) {
    const day = dayOfRow(row);
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  for (const [day, ofDay] of days) days.set(day, byTime(ofDay));
  return days;
}

/** How a follow-up looks: open and past its day — red; done — dim and struck through. */
function lookOf(row: FollowUpRow, today: string) {
  const done = row.doneAt !== null;
  const overdue = !done && row.dueOn < today;
  return { done, overdue, color: overdue ? 'red' : REASON_COLOR[row.reason] };
}

/** What a follow-up of a grid is read out by: who, why, the time, «примерно», late, the outcome. */
function chipLabel(row: FollowUpRow, today: string, t: TFunction): string {
  return [
    customerTitle(row.customer, t),
    t(`followUps.reasons.${row.reason}`),
    row.dueTime,
    row.approx ? t('followUps.approx') : null,
    lookOf(row, today).overdue ? t('followUps.page.overdueMark') : null,
    row.outcome === null ? null : t(`followUps.outcomes.${row.outcome}`),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** A follow-up of a grid opens on a click, Enter or Space: a `div`, as Firefox drags no `button`. */
function pressable(onPress: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onPress();
      }
    },
  };
}

/** The dot of a colour. */
export function Dot({ color }: { color: string }) {
  return (
    <Box
      component="span"
      aria-hidden
      w={8}
      h={8}
      style={{
        display: 'inline-block',
        flexShrink: 0,
        borderRadius: '50%',
        background: `var(--mantine-color-${color}-filled)`,
      }}
    />
  );
}

/** Moving follow-ups to another day by dragging them (HTML drag and drop; on a computer). */
export interface DragMove {
  /** The day a follow-up is dragged over; null — none. */
  over: string | null;
  /** The props of a follow-up: dragged when it is open and the manager may change it. */
  source: (row: FollowUpRow) => {
    draggable: boolean;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** The props of a day a follow-up is dropped on: today or later, not its own day. */
  target: (day: string) => {
    onDragOver: (event: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (event: DragEvent) => void;
  };
}

export function useDragMove(
  today: string,
  onMove: (row: FollowUpRow, day: string) => void,
): DragMove {
  const [dragging, setDragging] = useState<FollowUpRow | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const takes = (day: string) => dragging !== null && day >= today && day !== dragging.dueOn;
  const end = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    over,
    source: (row) => {
      const movable = row.doneAt === null && row.canChange;
      return {
        draggable: movable,
        onDragStart: (event) => {
          if (!movable) {
            event.preventDefault();
            return;
          }
          // An event made by a test has no data (happy-dom); Firefox drags nothing without it.
          const data = event.dataTransfer as DataTransfer | null | undefined;
          if (data) {
            data.setData('text/plain', row.id);
            data.effectAllowed = 'move';
          }
          setDragging(row);
        },
        onDragEnd: end,
      };
    },
    target: (day) => ({
      onDragOver: (event) => {
        if (!takes(day)) return;
        event.preventDefault();
        const data = event.dataTransfer as DataTransfer | null | undefined;
        if (data) data.dropEffect = 'move';
        setOver(day);
      },
      onDragLeave: () => setOver((now) => (now === day ? null : now)),
      onDrop: (event) => {
        event.preventDefault();
        if (dragging !== null && takes(day)) onMove(dragging, day);
        end();
      },
    }),
  };
}

/** The number of a day: today in a blue circle, a day of another month dim. */
function DayNumber({ day, today, inMonth }: { day: string; today: string; inMonth: boolean }) {
  const isToday = day === today;
  return (
    <Box
      component="span"
      w={24}
      h={24}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: '50%',
        fontSize: 'var(--mantine-font-size-xs)',
        fontWeight: isToday ? 700 : 500,
        background: isToday ? 'var(--mantine-color-blue-filled)' : undefined,
        color: isToday
          ? 'var(--mantine-color-white)'
          : inMonth
            ? undefined
            : 'var(--mantine-color-dimmed)',
      }}
    >
      {Number(day.slice(8, 10))}
    </Box>
  );
}

/** A follow-up in a day of a month: the dot of why, the time, the name, «≈». */
function MonthChip({
  row,
  today,
  onOpen,
  drag,
}: {
  row: FollowUpRow;
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const { done, overdue, color } = lookOf(row, today);
  const source = drag.source(row);
  const label = chipLabel(row, today, common);
  return (
    <Box
      {...pressable(() => onOpen(row))}
      {...source}
      aria-label={label}
      title={label}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      px={4}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        minWidth: 0,
        borderRadius: 4,
        fontSize: 'var(--mantine-font-size-xs)',
        lineHeight: 1.6,
        background: `var(--mantine-color-${color}-light)`,
        color: overdue ? 'var(--mantine-color-red-light-color)' : undefined,
        opacity: done ? 0.6 : 1,
        textDecoration: done ? 'line-through' : undefined,
        cursor: source.draggable ? 'grab' : 'pointer',
        userSelect: 'none',
      }}
    >
      <Dot color={REASON_COLOR[row.reason]} />
      {row.dueTime !== null && (
        <span style={{ fontWeight: 600, flexShrink: 0 }}>{row.dueTime}</span>
      )}
      <span style={NAME}>{customerTitle(row.customer, common)}</span>
      {row.approx && (
        <span aria-hidden style={{ flexShrink: 0 }}>
          ≈
        </span>
      )}
    </Box>
  );
}

/**
 * A month from Monday, whole weeks (stage 10, part 109). On a computer a day names up to three
 * follow-ups — «ещё N» and its number open the list of the day — and takes a follow-up dragged to
 * it; on a phone a day shows the dots of why and opens its list.
 */
export function MonthGrid({
  at,
  rows,
  today,
  wide,
  day,
  onDay,
  onOpen,
  drag,
}: {
  /** A day of the month shown. */
  at: string;
  rows: readonly FollowUpRow[];
  today: string;
  wide: boolean;
  /** The day whose list is under the grid; null — none. */
  day: string | null;
  onDay: (day: string) => void;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const [first, last] = monthGridRange(at);
  const days = daysOf(first, last);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );
  const byDay = rowsByDay(rows);
  return (
    <Box
      role="grid"
      aria-label={monthTitle(at, common)}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
        borderTop: BORDER,
        borderLeft: BORDER,
        borderRadius: 'var(--mantine-radius-sm)',
        overflow: 'hidden',
      }}
    >
      <div role="row" style={{ display: 'contents' }}>
        {WEEKDAYS.map((weekday) => (
          <Text
            key={weekday}
            role="columnheader"
            size="xs"
            fw={600}
            c="dimmed"
            ta="center"
            py={4}
            style={{ borderRight: BORDER, borderBottom: BORDER }}
          >
            {common(`followUps.page.weekdays.${weekday}`)}
          </Text>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} role="row" style={{ display: 'contents' }}>
          {week.map((cell) => {
            const ofDay = byDay.get(cell) ?? [];
            const inMonth = cell.slice(0, 7) === at.slice(0, 7);
            const chosen = day === cell;
            const showDay = common('followUps.page.showDay', { day: shortDay(cell) });
            return (
              <Box
                key={cell}
                role="gridcell"
                aria-label={common('followUps.page.dayCount', {
                  day: shortDay(cell),
                  count: ofDay.length,
                })}
                aria-current={cell === today ? 'date' : undefined}
                aria-selected={chosen}
                data-day={cell}
                {...(wide ? drag.target(cell) : {})}
                p={wide ? 4 : 2}
                mih={wide ? 116 : 56}
                style={{
                  minWidth: 0,
                  borderRight: BORDER,
                  borderBottom: BORDER,
                  background:
                    drag.over === cell
                      ? OVER
                      : chosen
                        ? 'var(--mantine-color-blue-light)'
                        : inMonth
                          ? undefined
                          : 'var(--mantine-color-default-hover)',
                  boxShadow:
                    cell === today ? 'inset 0 0 0 2px var(--mantine-color-blue-filled)' : undefined,
                }}
              >
                {wide ? (
                  <Stack gap={2}>
                    <UnstyledButton
                      aria-label={showDay}
                      onClick={() => onDay(cell)}
                      style={{ alignSelf: 'flex-start', borderRadius: '50%' }}
                    >
                      <DayNumber day={cell} today={today} inMonth={inMonth} />
                    </UnstyledButton>
                    {ofDay.slice(0, CELL_MAX).map((row) => (
                      <MonthChip key={row.id} row={row} today={today} onOpen={onOpen} drag={drag} />
                    ))}
                    {ofDay.length > CELL_MAX && (
                      <UnstyledButton
                        onClick={() => onDay(cell)}
                        px={4}
                        fz="xs"
                        fw={600}
                        c="blue"
                        style={{ alignSelf: 'flex-start' }}
                      >
                        {common('followUps.page.moreInDay', { count: ofDay.length - CELL_MAX })}
                      </UnstyledButton>
                    )}
                  </Stack>
                ) : (
                  <UnstyledButton
                    aria-label={showDay}
                    onClick={() => onDay(cell)}
                    w="100%"
                    h="100%"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    <DayNumber day={cell} today={today} inMonth={inMonth} />
                    {ofDay.length > 0 && (
                      <Group gap={2} justify="center" wrap="nowrap">
                        {ofDay.slice(0, DOTS_MAX).map((row) => (
                          <Dot key={row.id} color={lookOf(row, today).color} />
                        ))}
                      </Group>
                    )}
                    {ofDay.length > DOTS_MAX && (
                      <Text fz={10} lh={1} c="dimmed">
                        {ofDay.length}
                      </Text>
                    )}
                  </UnstyledButton>
                )}
              </Box>
            );
          })}
        </div>
      ))}
    </Box>
  );
}

/** A follow-up of a week: the time and the name, why, who writes. */
function WeekCard({
  row,
  today,
  onOpen,
  drag,
}: {
  row: FollowUpRow;
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const { done, overdue, color } = lookOf(row, today);
  const source = drag.source(row);
  const label = chipLabel(row, today, common);
  const name = customerTitle(row.customer, common);
  return (
    <Box
      {...pressable(() => onOpen(row))}
      {...source}
      aria-label={label}
      title={label}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
      p={6}
      style={{
        minWidth: 0,
        borderRadius: 4,
        border: BORDER,
        borderLeft: `3px solid var(--mantine-color-${color}-filled)`,
        background: overdue ? 'var(--mantine-color-red-light)' : 'var(--mantine-color-body)',
        opacity: done ? 0.6 : 1,
        textDecoration: done ? 'line-through' : undefined,
        cursor: source.draggable ? 'grab' : 'pointer',
        userSelect: 'none',
      }}
    >
      <Text size="xs" fw={700} c={overdue ? 'red' : undefined} style={NAME}>
        {row.dueTime === null ? '' : `${row.dueTime} `}
        {name}
        {row.approx ? ' ≈' : ''}
      </Text>
      <Badge size="xs" variant="light" color={REASON_COLOR[row.reason]} maw="100%">
        {common(`followUps.reasons.${row.reason}`)}
      </Badge>
      <Text size="xs" c="dimmed" style={NAME}>
        {common('followUps.holder', { name: row.holder?.name ?? common('followUps.nobody') })}
      </Text>
    </Box>
  );
}

/**
 * A week in seven columns from Monday (stage 10, part 109): the follow-ups of a day as cards, those
 * of no time on top; today's column marked; a card dragged to another day.
 */
export function WeekColumns({
  from,
  rows,
  today,
  onOpen,
  drag,
}: {
  /** The Monday of the week. */
  from: string;
  rows: readonly FollowUpRow[];
  today: string;
  onOpen: (row: FollowUpRow) => void;
  drag: DragMove;
}) {
  const { common } = useDealsTranslation();
  const days = daysOf(from, shiftDay(from, 6));
  const byDay = rowsByDay(rows);
  return (
    <Box
      role="grid"
      aria-label={weekTitle(from, shiftDay(from, 6), common)}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6 }}
    >
      <div role="row" style={{ display: 'contents' }}>
        {days.map((day) => {
          const ofDay = byDay.get(day) ?? [];
          const isToday = day === today;
          return (
            <Stack
              key={day}
              role="gridcell"
              aria-label={common('followUps.page.dayCount', {
                day: shortDay(day),
                count: ofDay.length,
              })}
              aria-current={isToday ? 'date' : undefined}
              data-day={day}
              {...drag.target(day)}
              gap={4}
              p={4}
              mih={320}
              style={{
                minWidth: 0,
                borderRadius: 'var(--mantine-radius-sm)',
                border: isToday ? '2px solid var(--mantine-color-blue-filled)' : BORDER,
                background:
                  drag.over === day
                    ? OVER
                    : isToday
                      ? 'var(--mantine-color-blue-light)'
                      : undefined,
              }}
            >
              <Text
                size="xs"
                fw={700}
                ta="center"
                c={isToday ? 'blue' : day < today ? 'dimmed' : undefined}
              >
                {common(`followUps.page.weekdays.${weekdayName(day)}`)}, {Number(day.slice(8, 10))}
              </Text>
              {ofDay.map((row) => (
                <WeekCard key={row.id} row={row} today={today} onOpen={onOpen} drag={drag} />
              ))}
            </Stack>
          );
        })}
      </div>
    </Box>
  );
}

/** What the colours and the marks of a grid mean; on a computer — that a follow-up is dragged. */
export function CalendarLegend({ movable }: { movable: boolean }) {
  const { common } = useDealsTranslation();
  return (
    <Group gap="sm" wrap="wrap" role="note" aria-label={common('followUps.page.legend')}>
      {FOLLOW_UP_REASONS.map((reason) => (
        <Group key={reason} gap={4} wrap="nowrap">
          <Dot color={REASON_COLOR[reason]} />
          <Text size="xs">{common(`followUps.reasons.${reason}`)}</Text>
        </Group>
      ))}
      <Group gap={4} wrap="nowrap">
        <Dot color="red" />
        <Text size="xs" c="red">
          {common('followUps.page.overdueLegend')}
        </Text>
      </Group>
      <Text size="xs">{common('followUps.page.approxLegend')}</Text>
      {movable && (
        <Text size="xs" c="dimmed">
          {common('followUps.page.dragHint')}
        </Text>
      )}
    </Group>
  );
}
