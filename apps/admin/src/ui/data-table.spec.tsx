import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderUi } from '../test/render-ui.js';
import { type Column, DataTable } from './data-table.js';

interface Row {
  id: string;
  name: string;
  note: string;
}
const ROWS: Row[] = [
  { id: 'a', name: 'Айгуль', note: 'первая' },
  { id: 'b', name: 'Бакыт', note: 'вторая' },
];
const COLUMNS: Column<Row>[] = [
  { key: 'name', header: 'Клиент', cell: (row) => row.name },
  { key: 'note', header: 'Заметка', cell: (row) => row.note, from: 1400 },
  { key: 'link', header: 'Ссылка', cell: (row) => <a href={`#${row.id}`}>ссылка</a>, from: 1200 },
];

function table() {
  return (
    <DataTable
      rows={ROWS}
      rowKey={(row) => row.id}
      columns={COLUMNS}
      rowHref={(row) => `/items/${row.id}`}
      label="Список"
    />
  );
}

describe('DataTable', () => {
  it('opens a row by a click anywhere on it', async () => {
    const { user } = renderUi(table(), '/items');
    await user.click(screen.getByText('вторая'));
    expect(screen.getByTestId('location')).toHaveTextContent('/items/b');
  });

  it('opens a row by Enter', async () => {
    const { user } = renderUi(table(), '/items');
    const row = screen.getByRole('row', { name: /Айгуль/, hidden: true });
    row.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('location')).toHaveTextContent('/items/a');
  });

  it('leaves a click on a link inside the row to the link', async () => {
    const { user } = renderUi(table(), '/items');
    const row = screen.getByRole('row', { name: /Айгуль/, hidden: true });
    await user.click(within(row).getByRole('link', { name: 'ссылка', hidden: true }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/items$/);
  });

  it('hides the columns of the wide windows by their class', () => {
    const { container } = renderUi(table());
    const header = (text: string) =>
      Array.from(container.querySelectorAll('th')).find((th) => th.textContent === text)!;
    expect(header('Заметка').className).toContain('mantine-visible-from-xl');
    expect(header('Ссылка').className).toContain('mantine-visible-from-lg');
    expect(header('Клиент').className).not.toContain('mantine-visible-from');
  });
});
