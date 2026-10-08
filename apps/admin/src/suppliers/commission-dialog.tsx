import { CommissionPercentSchema, type SupplierView } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDecimal, parseDecimal } from '../format.js';
import { suppliersErrorMessage } from './suppliers-error.js';
import { useUpdateSupplier } from './use-suppliers.js';

/**
 * Sets the supplier's commission, or clears it with an empty field. Checked with the schema the
 * server applies before anything is sent.
 */
export function CommissionDialog({
  supplier,
  onClose,
}: {
  supplier: SupplierView;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSupplier();
  const [text, setText] = useState(() =>
    supplier.commissionPercent === null ? '' : formatDecimal(supplier.commissionPercent),
  );
  const [refused, setRefused] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const value = parseDecimal(text);
    const parsed = value === undefined ? undefined : CommissionPercentSchema.safeParse(value);
    if (parsed !== undefined && !parsed.success) {
      setRefused(true);
      return;
    }
    setRefused(false);
    update.mutate(
      { id: supplier.id, body: { commissionPercent: parsed === undefined ? null : parsed.data } },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal opened onClose={onClose} title={t('suppliers.edit.title', { name: supplier.name })}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('suppliers.edit.label')}
            description={t('suppliers.edit.hint')}
            inputMode="decimal"
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            error={refused ? t('suppliers.edit.invalid') : undefined}
            data-autofocus
          />
          {update.error && (
            <Alert color="red" role="alert">
              {suppliersErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('suppliers.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('suppliers.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
