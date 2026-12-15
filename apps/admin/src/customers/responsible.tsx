import type { CustomerHolderResponse } from '@amin/contracts';
import { Alert, Button, Group, NativeSelect, Text } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { changeCustomerHolder } from '../api/customers.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { CONVERSATIONS_KEY } from '../conversations/use-conversations.js';
import { DEALS_KEY } from '../deals/deals-keys.js';
import { useAssignees } from '../deals/use-deals.js';
import { LEADS_KEY } from '../leads/use-leads.js';

/** A manager as the panel names them. */
export interface HolderRef {
  id: string;
  name: string;
}

/**
 * «Ответственный» of a customer (stage 10, part 57; task 10): the change of the holder and «Взять
 * себе», one action for every section. Whatever it did, every list and card that shows the holder
 * is read again: the conversations, the leads, the deals, the customers and «Сегодня».
 */
export function useChangeHolder(customerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { managerId: string | null; expected?: string | null }) =>
      changeCustomerHolder(customerId, body),
    onSettled: async () => {
      await Promise.all(
        [CONVERSATIONS_KEY, LEADS_KEY, DEALS_KEY, UNHELD_KEY].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
}

/** The list «Без ответственного» (stage 10, part 57). */
export const UNHELD_KEY = ['customers', 'unheld'] as const;

/**
 * The holder of a customer, the same in every section (stage 10, part 57): who it is, the choice of
 * another (any active account, or nobody), «Взять себе» while it is not the manager signed in, and
 * the warning that the customer is another's. Two pressing «Взять себе» at once — the second is
 * told who took the customer. Made to move as it is into the page of the CRM (task 11).
 */
export function Responsible({
  customerId,
  holder,
  compact = false,
  bare = false,
  disabled = false,
}: {
  customerId: string;
  holder: HolderRef | null;
  /** Without the choice of another: the name and «Взять себе» only (a row of a list). */
  compact?: boolean;
  /**
   * `compact` in a column «Ответственный»: the name without the label (stage 10, part 103: not
   * «Ответственный: Никто» under the header «Ответственный»).
   */
  bare?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const me = useCurrentManager().data ?? null;
  const assignees = useAssignees();
  const change = useChangeHolder(customerId);
  const [held, setHeld] = useState<CustomerHolderResponse['holder'] | undefined>(undefined);
  const people = assignees.data?.managers ?? [];
  const known = holder === null || people.some((person) => person.id === holder.id);
  const mine = me !== null && holder?.id === me.id;
  const run = (managerId: string | null, expected: string | null) => {
    setHeld(undefined);
    change.mutate(
      { managerId, expected },
      {
        onSuccess: (done) => {
          if (done.outcome === 'held') setHeld(done.holder);
        },
      },
    );
  };
  return (
    <div>
      <Group gap="xs" wrap="wrap" align="flex-end">
        {compact ? (
          <Text size="sm">
            {!bare && `${t('responsible.label')}: `}
            {holder?.name ?? t('responsible.nobody')}
          </Text>
        ) : (
          <NativeSelect
            size="xs"
            label={t('responsible.label')}
            disabled={disabled || change.isPending}
            data={[
              { value: '', label: t('responsible.nobody') },
              ...people.map((person) => ({ value: person.id, label: person.name })),
              ...(known || holder === null ? [] : [{ value: holder.id, label: holder.name }]),
            ]}
            value={holder?.id ?? ''}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const next = value === '' ? null : value;
              if (next !== (holder?.id ?? null)) run(next, holder?.id ?? null);
            }}
          />
        )}
        {me !== null && !mine && (
          <Button
            size="xs"
            variant="light"
            disabled={disabled}
            loading={change.isPending}
            onClick={() => run(me.id, holder?.id ?? null)}
          >
            {t('responsible.take')}
          </Button>
        )}
      </Group>
      {holder !== null && !mine && me !== null && (
        <Text size="xs" c="orange" mt={4}>
          {t('responsible.heldBy', { name: holder.name })}
        </Text>
      )}
      {held !== undefined && held !== null && (
        <Text size="xs" c="red" mt={4} role="status">
          {t('responsible.takenBy', { name: held.name })}
        </Text>
      )}
      {change.isError && (
        <Alert color="red" role="alert" mt={4}>
          {errorMessage(change.error, t)}
        </Alert>
      )}
    </div>
  );
}
