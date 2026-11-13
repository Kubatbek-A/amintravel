import { Button } from '@mantine/core';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderUi } from '../test/render-ui.js';
import { ListState, LoadMore } from './list-state.js';

const idle = { isPending: false, isError: false, error: null, refetch: () => undefined };

describe('ListState', () => {
  it('shows a loader while the list loads', () => {
    renderUi(
      <ListState query={{ ...idle, isPending: true }} empty emptyTitle="Пусто">
        <p>rows</p>
      </ListState>,
    );
    expect(screen.getByLabelText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByText('rows')).not.toBeInTheDocument();
  });

  it('says what failed and retries', async () => {
    const refetch = vi.fn();
    const { user } = renderUi(
      <ListState
        query={{ ...idle, isError: true, error: new Error('x'), refetch }}
        empty
        emptyTitle="Пусто"
      >
        <p>rows</p>
      </ListState>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Что-то пошло не так');
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('explains an empty list instead of an empty table', () => {
    renderUi(
      <ListState
        query={idle}
        empty
        emptyTitle="Сделок пока нет"
        emptyText="Здесь появятся клиенты"
        emptyAction={<Button>Сбросить</Button>}
      >
        <p>rows</p>
      </ListState>,
    );
    expect(screen.getByText('Сделок пока нет')).toBeInTheDocument();
    expect(screen.getByText('Здесь появятся клиенты')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сбросить' })).toBeInTheDocument();
    expect(screen.queryByText('rows')).not.toBeInTheDocument();
  });

  it('shows the list otherwise, even when a refresh in the background failed', () => {
    renderUi(
      <ListState query={{ ...idle, isError: true }} empty={false} emptyTitle="Пусто">
        <p>rows</p>
      </ListState>,
    );
    expect(screen.getByText('rows')).toBeInTheDocument();
  });
});

describe('LoadMore', () => {
  it('asks for the next page and says how many are shown', async () => {
    const fetchNextPage = vi.fn();
    const { user } = renderUi(
      <LoadMore
        hasNextPage
        isFetchingNextPage={false}
        fetchNextPage={fetchNextPage}
        shown={50}
        total={120}
      />,
    );
    expect(screen.getByText('Показано 50 из 120')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it('is gone when there is no next page', () => {
    renderUi(
      <LoadMore
        hasNextPage={false}
        isFetchingNextPage={false}
        fetchNextPage={() => undefined}
        shown={3}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });
});
