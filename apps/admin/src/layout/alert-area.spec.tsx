import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertRow } from '../alerts/alert-row.js';
import { renderUi } from '../test/render-ui.js';
import { AlertArea } from './alert-area.js';

describe('the alerts above the page', () => {
  it('shows one alert in one line, its full text and time on a click', async () => {
    const { user } = renderUi(
      <AlertArea>
        <AlertRow color="red" title="WhatsApp не работает" since="с 12.11 10:00">
          Отвечайте клиентам с телефона, пока канал не вернётся.
        </AlertRow>
      </AlertArea>,
    );

    expect(screen.getByText('WhatsApp не работает')).toBeVisible();
    const text = screen.getByText('Отвечайте клиентам с телефона, пока канал не вернётся.');
    expect(text).toHaveStyle({ whiteSpace: 'nowrap' });
    expect(screen.queryByText('с 12.11 10:00')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(screen.getByText('с 12.11 10:00')).toBeVisible();
    expect(
      screen.getByText('Отвечайте клиентам с телефона, пока канал не вернётся.'),
    ).not.toHaveStyle({ whiteSpace: 'nowrap' });
  });

  it('folds two alerts and more into one line «Оповещений: N» that opens them', async () => {
    const { user } = renderUi(
      <AlertArea>
        <AlertRow color="red" title="WhatsApp не работает">
          Отвечайте с телефона.
        </AlertRow>
        <AlertRow color="orange" title="Мало места на диске">
          Освободите место.
        </AlertRow>
      </AlertArea>,
    );

    const line = await screen.findByRole('button', { name: /Оповещений: 2/ });
    expect(screen.getByText('WhatsApp не работает').closest('[data-alert-item]')).not.toBeVisible();
    expect(screen.getByText('Мало места на диске').closest('[data-alert-item]')).not.toBeVisible();

    await user.click(line);
    expect(screen.getByText('WhatsApp не работает')).toBeVisible();
    expect(screen.getByText('Мало места на диске')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Свернуть оповещения' }));
    expect(screen.getByText('WhatsApp не работает').closest('[data-alert-item]')).not.toBeVisible();
  });
});
