import { Table, UnstyledButton, useMatches } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconArrowsSort } from '@tabler/icons-react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { useNavigate } from 'react-router';

/** Where a click belongs to a control inside the row, not to the row. */
const INTERACTIVE = 'a, button, input, select, textarea, label, [role="menuitem"], [role="switch"]';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** From which width of the window the column shows: always, from 1200 px, from 1400 px. */
  from?: 'always' | 1200 | 1400;
  align?: 'left' | 'right';
  width?: number | string;
  /** `direction` — none when the order has its own (`aria-sort` is then `other`). */
  sort?: { active: boolean; direction?: 'asc' | 'desc'; onToggle: () => void; label?: string };
}

export interface DataTableProps<T> {
  rows: readonly T[];
  rowKey: (row: T) => string;
  columns: readonly Column<T>[];
  /** What a click or Enter on the row does. */
  onRowClick?: (row: T) => void;
  /** Where the row leads: a click opens it, Ctrl or ⌘ and a click — in a new tab. */
  rowHref?: (row: T) => string;
  /** The name of the table for assistive technology. */
  label: string;
  /** Rows to set apart (dimmed): switched off, closed. */
  dimmed?: (row: T) => boolean;
  /** A row to mark (bold): unread. */
  strong?: (row: T) => boolean;
  /** The row whose card is open. */
  selected?: (row: T) => boolean;
  /** The rows of the list before, while the next one loads. */
  busy?: boolean;
}

/** Mantine's class of the column: shown from `lg` (1200 px) or `xl` (1400 px, theme.ts). */
function visibility(from: Column<unknown>['from']) {
  if (from === 1200) return { visibleFrom: 'lg' } as const;
  if (from === 1400) return { visibleFrom: 'xl' } as const;
  return {};
}

/**
 * A table of the panel (stage 9, part 2): the header sticks to the top of the page area, a row is
 * a link — a click or Enter anywhere on it opens what it stands for — and the columns have a
 * priority: on a window of 1000 px only those shown always, the rest from 1200 and 1400 px. No
 * table scrolls sideways; what a hidden column says is in the card of the row.
 */
export function DataTable<T>({
  rows,
  rowKey,
  columns,
  onRowClick,
  rowHref,
  label,
  dimmed,
  strong,
  selected,
  busy = false,
}: DataTableProps<T>) {
  const navigate = useNavigate();
  // On a phone the columns cannot fit: the table scrolls sideways in its own frame there, and only
  // there — from 768 px its header sticks to the page area, which a frame of its own would stop.
  const phone = useMatches({ base: true, sm: false });
  const linked = onRowClick !== undefined || rowHref !== undefined;

  const open = (row: T, newTab: boolean) => {
    if (onRowClick !== undefined) {
      onRowClick(row);
      return;
    }
    if (rowHref === undefined) return;
    const href = rowHref(row);
    if (newTab) window.open(href, '_blank', 'noopener');
    else void navigate(href);
  };
  const onClick = (row: T) => (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(INTERACTIVE) !== null && target.closest(INTERACTIVE) !== event.currentTarget)
      return;
    // A selection of the text of a row is not a click on it.
    if ((window.getSelection()?.toString() ?? '') !== '') return;
    open(row, event.ctrlKey || event.metaKey);
  };
  const onKeyDown = (row: T) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
    event.preventDefault();
    open(row, false);
  };

  const table = (
    <Table
      stickyHeader
      stickyHeaderOffset={0}
      aria-label={label}
      aria-busy={busy}
      opacity={busy ? 0.6 : undefined}
      layout="auto"
    >
      <Table.Thead>
        <Table.Tr>
          {columns.map((column) => (
            <Table.Th
              key={column.key}
              ta={column.align ?? 'left'}
              w={column.width}
              {...visibility(column.from)}
              aria-sort={
                column.sort?.active !== true
                  ? undefined
                  : column.sort.direction === undefined
                    ? 'other'
                    : column.sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
              }
              style={{ whiteSpace: 'nowrap' }}
            >
              {column.sort === undefined ? (
                column.header
              ) : (
                <UnstyledButton
                  onClick={column.sort.onToggle}
                  aria-label={column.sort.label}
                  fz="sm"
                  fw={700}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {column.header}
                  {!column.sort.active ? (
                    <IconArrowsSort size={14} aria-hidden opacity={0.5} />
                  ) : column.sort.direction === undefined ? (
                    <IconArrowDown size={14} aria-hidden />
                  ) : column.sort.direction === 'asc' ? (
                    <IconArrowUp size={14} aria-hidden />
                  ) : (
                    <IconArrowDown size={14} aria-hidden />
                  )}
                </UnstyledButton>
              )}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((row) => (
          <Table.Tr
            key={rowKey(row)}
            data-row-link={linked ? '' : undefined}
            data-selected={selected?.(row) === true ? '' : undefined}
            bg={selected?.(row) === true ? 'var(--mantine-primary-color-light)' : undefined}
            tabIndex={linked ? 0 : undefined}
            onClick={linked ? onClick(row) : undefined}
            onKeyDown={linked ? onKeyDown(row) : undefined}
            style={{
              cursor: linked ? 'pointer' : undefined,
              opacity: dimmed?.(row) === true ? 0.6 : undefined,
              fontWeight: strong?.(row) === true ? 600 : undefined,
            }}
          >
            {columns.map((column) => (
              <Table.Td
                key={column.key}
                ta={column.align ?? 'left'}
                w={column.width}
                {...visibility(column.from)}
              >
                {column.cell(row)}
              </Table.Td>
            ))}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
  return phone ? <Table.ScrollContainer minWidth={640}>{table}</Table.ScrollContainer> : table;
}
