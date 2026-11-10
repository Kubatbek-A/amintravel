import { DEAL_FILTER_NAME_MAX, type SavedDealFilter } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import {
  type ChangeAddress,
  type DealsAddress,
  fromSaved,
  READY_FILTERS,
  sameFilter,
  savedFilterOf,
} from './deal-address.js';
import { dealFilterErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useDealFilters, useDeleteDealFilter, useSaveDealFilter } from './use-deals.js';

/** The form that saves the filters of the list under a name: never the search and the order. */
function SaveFilterDialog({ address, onClose }: { address: DealsAddress; onClose: () => void }) {
  const { t, common } = useDealsTranslation();
  const save = useSaveDealFilter();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  return (
    <Modal opened onClose={onClose} title={t('saved.dialogTitle')}>
      <Stack
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '') return;
          save.mutate({ name: trimmed, filter: savedFilterOf(address) }, { onSuccess: onClose });
        }}
      >
        <TextInput
          label={t('saved.name')}
          required
          maxLength={DEAL_FILTER_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <Text size="sm" c="dimmed">
          {t('saved.hint')}
        </Text>
        {save.error && (
          <Alert color="red" role="alert">
            {dealFilterErrorMessage(save.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('saved.cancel')}
          </Button>
          <Button type="submit" disabled={trimmed === ''} loading={save.isPending}>
            {t('saved.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The quick filters above the table: the ready ones (constants of the panel), then the manager's
 * own (section 4.2). A click puts one over the filters of the address.
 */
export function DealSavedFilters({
  address,
  onChange,
}: {
  address: DealsAddress;
  onChange: ChangeAddress;
}) {
  const { t, common } = useDealsTranslation();
  const filters = useDealFilters();
  const remove = useDeleteDealFilter();
  const [saving, setSaving] = useState(false);
  const apply = (filter: SavedDealFilter) => onChange((current) => fromSaved(filter, current.sort));
  const variantOf = (filter: SavedDealFilter) =>
    sameFilter(address, filter) ? 'filled' : 'default';

  return (
    <Stack gap="xs">
      <Group gap="xs" role="group" aria-label={t('saved.title')}>
        {READY_FILTERS.map(({ key, filter }) => (
          <Button
            key={key}
            size="compact-sm"
            variant={variantOf(filter)}
            aria-pressed={sameFilter(address, filter)}
            onClick={() => apply(filter)}
          >
            {t(`ready.${key}`)}
          </Button>
        ))}
        {filters.data?.filters.map((saved) => (
          <Button.Group key={saved.id}>
            <Button
              size="compact-sm"
              variant={variantOf(saved.filter)}
              aria-pressed={sameFilter(address, saved.filter)}
              onClick={() => apply(saved.filter)}
            >
              {saved.name}
            </Button>
            <Button
              size="compact-sm"
              variant="default"
              disabled={remove.isPending}
              aria-label={t('saved.delete', { name: saved.name })}
              onClick={() => remove.mutate(saved.id)}
            >
              ×
            </Button>
          </Button.Group>
        ))}
        <Button size="compact-sm" variant="subtle" onClick={() => setSaving(true)}>
          {t('saved.save')}
        </Button>
      </Group>
      {filters.data === undefined && filters.isError && (
        <Group gap="xs">
          <Text size="sm" c="red">
            {t('saved.loadFailed')}
          </Text>
          <Button size="compact-sm" variant="default" onClick={() => void filters.refetch()}>
            {common('errors.retry')}
          </Button>
        </Group>
      )}
      {remove.error && (
        <Alert color="red" role="alert">
          {dealFilterErrorMessage(remove.error, t, common)}
        </Alert>
      )}
      {saving && <SaveFilterDialog address={address} onClose={() => setSaving(false)} />}
    </Stack>
  );
}
