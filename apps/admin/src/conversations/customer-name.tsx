import { type ConversationSummary, CUSTOMER_NAME_MAX } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useCustomerName } from './use-conversations.js';

/**
 * The name a manager gives the customer (stage 5, part 6c; the owner's decision: WhatsApp gives no
 * names of the phone's address book): «Изменить имя» opens the field with the name given, if any;
 * «Сохранить» keeps it, «Убрать имя» takes it away and the automatic name is shown again. It is
 * shown before every other name, in the conversation and in the lists, to every manager.
 */
export function CustomerNameEditor({
  conversationId,
  customer,
}: {
  /** The conversation to read again; the card of a customer may have none. */
  conversationId?: string | undefined;
  customer: ConversationSummary['customer'];
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const save = useCustomerName(conversationId);

  if (!editing) {
    return (
      <Group>
        <Button
          variant="subtle"
          size="compact-sm"
          onClick={() => {
            save.reset();
            setValue(customer.manualName ?? '');
            setEditing(true);
          }}
        >
          {t('conversations.customer.name.edit')}
        </Button>
      </Group>
    );
  }
  const submit = (name: string) =>
    save.mutate({ customerId: customer.id, name }, { onSuccess: () => setEditing(false) });
  return (
    <Stack
      gap="xs"
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <TextInput
        label={t('conversations.customer.name.label')}
        description={t('conversations.customer.name.hint')}
        value={value}
        maxLength={CUSTOMER_NAME_MAX}
        onChange={(event) => setValue(event.currentTarget.value)}
        data-autofocus
      />
      <Group gap="xs">
        <Button type="submit" loading={save.isPending}>
          {t('conversations.customer.name.save')}
        </Button>
        {customer.manualName !== null && (
          <Button variant="default" disabled={save.isPending} onClick={() => submit('')}>
            {t('conversations.customer.name.clear')}
          </Button>
        )}
        <Button variant="subtle" disabled={save.isPending} onClick={() => setEditing(false)}>
          {t('conversations.customer.name.cancel')}
        </Button>
      </Group>
      {save.error && (
        <Alert color="red" role="alert">
          {errorMessage(save.error, t)}
        </Alert>
      )}
    </Stack>
  );
}

/**
 * The same form in a dialog (stage 9, part 2): the conversation opens it from its menu «⋯»
 * («Изменить имя»), so the header stays one line.
 */
export function CustomerNameDialog({
  opened,
  onClose,
  conversationId,
  customer,
}: {
  opened: boolean;
  onClose: () => void;
  conversationId: string;
  customer: ConversationSummary['customer'];
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(customer.manualName ?? '');
  const save = useCustomerName(conversationId);
  const submit = (name: string) =>
    save.mutate({ customerId: customer.id, name }, { onSuccess: onClose });
  return (
    <Modal opened={opened} onClose={onClose} title={t('conversations.customer.name.edit')}>
      <Stack
        gap="sm"
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          submit(value);
        }}
      >
        <TextInput
          label={t('conversations.customer.name.label')}
          description={t('conversations.customer.name.hint')}
          value={value}
          maxLength={CUSTOMER_NAME_MAX}
          onChange={(event) => setValue(event.currentTarget.value)}
          data-autofocus
        />
        {save.error && (
          <Alert color="red" role="alert">
            {errorMessage(save.error, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="subtle" disabled={save.isPending} onClick={onClose}>
            {t('conversations.customer.name.cancel')}
          </Button>
          {customer.manualName !== null && (
            <Button variant="default" disabled={save.isPending} onClick={() => submit('')}>
              {t('conversations.customer.name.clear')}
            </Button>
          )}
          <Button type="submit" loading={save.isPending}>
            {t('conversations.customer.name.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
