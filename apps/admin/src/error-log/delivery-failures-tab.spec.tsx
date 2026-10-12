import type { DeliveryFailure, ErrorLogSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const AT = '2026-10-10T08:00:00.000Z';
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const CURSOR = `1791435600000000_${'019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02'}`;
const SUMMARY: ErrorLogSummary = { suppliers: [], jobs: { total: 0, sources: [] } };

const failure = (overrides: Partial<DeliveryFailure> = {}): DeliveryFailure => ({
  messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  conversationId: CONVERSATION,
  customer: { name: 'Айгуль', phone: '996555123456' },
  author: 'ai',
  managerName: null,
  error: 'WAHA refused the message: HTTP 422',
  occurredAt: AT,
  ...overrides,
});

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/errors/summary', { status: 200, body: SUMMARY });
  api.on('GET', '/errors/suppliers', { status: 200, body: { entries: [], nextBefore: null } });
  return api;
}

describe('the failures of message delivery in «Ошибки»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the messages that did not go out: when, whose conversation, who wrote, why', async () => {
    const api = signedInAdmin();
    api.on('GET', '/errors/deliveries', (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? {
            failures: [
              failure({
                messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
                customer: { name: null, phone: '77012345678' },
                author: 'manager',
                managerName: null,
                error: null,
              }),
            ],
            nextBefore: null,
          }
        : {
            failures: [
              failure(),
              failure({
                messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
                author: 'manager',
                managerName: 'Анна',
                error: 'the contact is not on the allow-list',
              }),
            ],
            nextBefore: CURSOR,
          },
    }));
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'Доставка' }));
    const table = await screen.findByRole('table', { name: 'Сбои доставки сообщений' });
    const [first, second] = within(table).getAllByRole('row').slice(1);
    expect(within(first!).getByText(formatDateTime(AT))).toBeInTheDocument();
    expect(within(first!).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/conversations/${CONVERSATION}`,
    );
    expect(within(first!).getByText('AI')).toBeInTheDocument();
    expect(within(first!).getByText('WAHA refused the message: HTTP 422')).toBeInTheDocument();
    expect(within(second!).getByText('Анна')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    const third = await waitFor(() => within(table).getAllByRole('row')[3]!);
    expect(within(third).getByRole('link', { name: '+77012345678' })).toBeInTheDocument();
    expect(within(third).getByText('Менеджер с телефона')).toBeInTheDocument();
    expect(within(third).getByText('причина не записана')).toBeInTheDocument();
    const asked = api.calls().filter((call) => call.route === 'GET /api/errors/deliveries');
    expect(asked.map((call) => call.search)).toEqual(['', `?before=${CURSOR}`]);
  });

  it('says when every message went out', async () => {
    const api = signedInAdmin();
    api.on('GET', '/errors/deliveries', { status: 200, body: { failures: [], nextBefore: null } });
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'Доставка' }));

    expect(await screen.findByText('Сбоев доставки нет.')).toBeInTheDocument();
  });
});
