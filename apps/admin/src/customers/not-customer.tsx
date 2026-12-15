import {
  type CustomerCard,
  CustomerErrorCode,
  DealErrorCode,
  NOT_CUSTOMER_KINDS,
  NOT_CUSTOMER_NOTE_MAX,
  type NotCustomerKind,
  type NotCustomerMarkInput,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Radio, Stack, Text, Textarea } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { markNotCustomer, unmarkNotCustomer } from '../api/customers.js';
import { errorMessage } from '../api/error-message.js';
import { CONVERSATIONS_KEY } from '../conversations/use-conversations.js';
import { customerCardKey, DEALS_KEY } from '../deals/deals-keys.js';
import { formatDateTime } from '../format.js';
import { UNHELD_KEY } from './responsible.js';

/*
 * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): a manager marks a contact of
 * «Диалоги» who is not a customer — in the card of the customer and in the head of the chat — and
 * takes the mark away («Это клиент»). The same window and the same line everywhere.
 */

/**
 * The mark and its removal: the card that comes back is kept, and every list is read again — the
 * contact leaves the CRM or comes back, the conversations have their notes, «Без ответственного»
 * changes.
 */
export function useNotCustomer(customerId: string) {
  const client = useQueryClient();
  const after = async (card: CustomerCard) => {
    client.setQueryData(customerCardKey(customerId), card);
    await Promise.all(
      [CONVERSATIONS_KEY, DEALS_KEY, UNHELD_KEY].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
  };
  const mark = useMutation({
    mutationFn: (body: NotCustomerMarkInput) => markNotCustomer(customerId, body),
    onSuccess: after,
  });
  const unmark = useMutation({
    mutationFn: () => unmarkNotCustomer(customerId),
    onSuccess: after,
  });
  return { mark, unmark };
}

/** The text of a refused mark: a booking or money, an erased customer. */
function notCustomerError(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, CustomerErrorCode.notCustomerBooked)) {
    return t('notCustomer.errors.booked');
  }
  if (isApiRequestError(error, DealErrorCode.customerErased)) return t('notCustomer.errors.erased');
  return errorMessage(error, t);
}

/** The window «Отметить: не клиент»: who the contact is, a few words, what will happen. */
export function NotCustomerDialog({
  customerId,
  onClose,
}: {
  customerId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { mark } = useNotCustomer(customerId);
  const [kind, setKind] = useState<NotCustomerKind | null>(null);
  const [note, setNote] = useState('');
  const words = note.trim();
  const tooLong = words.length > NOT_CUSTOMER_NOTE_MAX;
  return (
    <Modal opened onClose={onClose} title={t('notCustomer.title')} centered>
      <Stack
        component="form"
        gap="sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (kind === null || tooLong) return;
          mark.mutate({ kind, ...(words === '' ? {} : { note: words }) }, { onSuccess: onClose });
        }}
      >
        <Text size="sm">{t('notCustomer.intro')}</Text>
        <Radio.Group
          label={t('notCustomer.kind')}
          value={kind ?? ''}
          onChange={(value) => setKind(NOT_CUSTOMER_KINDS.find((item) => item === value) ?? null)}
        >
          <Stack gap={8} mt={6}>
            {NOT_CUSTOMER_KINDS.map((value) => (
              <Radio key={value} value={value} label={t(`notCustomer.kinds.${value}`)} />
            ))}
          </Stack>
        </Radio.Group>
        <Textarea
          label={t('notCustomer.note')}
          description={t('notCustomer.noteHint')}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
          autosize
          minRows={2}
          error={tooLong ? t('notCustomer.noteTooLong', { max: NOT_CUSTOMER_NOTE_MAX }) : undefined}
        />
        <Text size="sm" c="dimmed">
          {t('notCustomer.deals')}
        </Text>
        {mark.error && (
          <Alert color="red" role="alert">
            {notCustomerError(mark.error, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('notCustomer.cancel')}
          </Button>
          <Button type="submit" disabled={kind === null || tooLong} loading={mark.isPending}>
            {t('notCustomer.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The mark as a line of the card or of the chat: the kind, the words, who marked and when (as far
 * as they are known: the chat knows the kind alone), and «Это клиент».
 */
export function NotCustomerNotice({
  customerId,
  kind,
  note = null,
  by = null,
  at = null,
}: {
  customerId: string;
  kind: NotCustomerKind;
  note?: string | null;
  by?: string | null;
  at?: string | null;
}) {
  const { t } = useTranslation();
  const { unmark } = useNotCustomer(customerId);
  const when =
    at === null
      ? ''
      : ` · ${
          by === null
            ? t('notCustomer.markedAt', { time: formatDateTime(at) })
            : t('notCustomer.markedBy', { name: by, time: formatDateTime(at) })
        }`;
  return (
    <Alert color="gray" variant="light" py={6} px="sm">
      <Group justify="space-between" wrap="wrap" gap="xs" align="center">
        <Stack gap={0} style={{ minWidth: 0, flex: '1 1 14rem' }}>
          <Text size="sm" fw={600}>
            {t('notCustomer.marked', { kind: t(`notCustomer.kinds.${kind}`) })}
          </Text>
          {note !== null && (
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {note}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {t('notCustomer.hint')}
            {when}
          </Text>
        </Stack>
        <Button
          size="xs"
          variant="default"
          loading={unmark.isPending}
          onClick={() => unmark.mutate()}
        >
          {t('notCustomer.back')}
        </Button>
      </Group>
      {unmark.error && (
        <Text size="sm" c="red" role="alert" mt={4}>
          {notCustomerError(unmark.error, t)}
        </Text>
      )}
    </Alert>
  );
}
