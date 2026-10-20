import { CUSTOMER_ERASE_WORD } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useEraseCustomer } from './use-conversations.js';

/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator's, at the customer's request. It
 * cannot be undone, so the dialog says what goes and what stays, and the button erases only once
 * the word CUSTOMER_ERASE_WORD is typed (the server asks for it too). Once erased, the conversation
 * loads again and shows the customer as erased.
 */
export function EraseCustomerButton({
  conversationId,
  customerId,
}: {
  conversationId: string;
  customerId: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const erase = useEraseCustomer(conversationId);
  const confirmed = typed.trim().toLowerCase() === CUSTOMER_ERASE_WORD;
  const close = () => {
    setOpen(false);
    setTyped('');
    erase.reset();
  };
  return (
    <>
      <Group>
        <Button variant="subtle" color="red" size="compact-sm" onClick={() => setOpen(true)}>
          {t('conversations.customer.erase.open')}
        </Button>
      </Group>
      {open && (
        <Modal opened onClose={close} title={t('conversations.customer.erase.title')}>
          <Stack
            component="form"
            onSubmit={(event) => {
              event.preventDefault();
              if (confirmed) erase.mutate(customerId, { onSuccess: close });
            }}
          >
            <Text>{t('conversations.customer.erase.message')}</Text>
            <TextInput
              label={t('conversations.customer.erase.label')}
              value={typed}
              onChange={(event) => setTyped(event.currentTarget.value)}
              data-autofocus
            />
            {erase.error && (
              <Alert color="red" role="alert">
                {errorMessage(erase.error, t)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" disabled={erase.isPending} onClick={close}>
                {t('conversations.customer.erase.cancel')}
              </Button>
              <Button type="submit" color="red" disabled={!confirmed} loading={erase.isPending}>
                {t('conversations.customer.erase.submit')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  );
}
