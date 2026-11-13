import { DEAL_FILTER_NAME_MAX, type SavedDealFilter } from '@amin/contracts';
import {
  Alert,
  Box,
  Button,
  Divider,
  Group,
  Modal,
  Popover,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconBookmark, IconPlus } from '@tabler/icons-react';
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
 * The quick filters of the table in one place, «Мои фильтры» (stage 9, part 2): the ready ones
 * (constants of the panel), then the manager's own (section 4.2), and the saving of the filters as
 * they are. A click puts one over the filters of the address.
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

  const active = [
    ...READY_FILTERS.map(({ filter }) => filter),
    ...(filters.data?.filters.map((saved) => saved.filter) ?? []),
  ].some((filter) => sameFilter(address, filter));

  return (
    <>
      <Popover position="bottom-end" width={300} shadow="md" withinPortal>
        <Popover.Target>
          <Button
            variant={active ? 'light' : 'default'}
            aria-label={t('saved.open')}
            title={t('saved.open')}
            px="sm"
          >
            <IconBookmark size={16} aria-hidden />
            <Box component="span" ml={8} visibleFrom="lg">
              {t('saved.open')}
            </Box>
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="xs" role="group" aria-label={t('saved.title')}>
            <Text size="xs" c="dimmed" fw={600} tt="uppercase">
              {t('saved.ready')}
            </Text>
            <Group gap={6}>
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
            </Group>
            {(filters.data?.filters.length ?? 0) > 0 && (
              <>
                <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                  {t('saved.own')}
                </Text>
                <Group gap={6}>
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
                </Group>
              </>
            )}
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
            <Divider />
            <Button
              size="compact-sm"
              variant="subtle"
              leftSection={<IconPlus size={14} aria-hidden />}
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setSaving(true)}
            >
              {t('saved.save')}
            </Button>
          </Stack>
        </Popover.Dropdown>
      </Popover>
      {saving && <SaveFilterDialog address={address} onClose={() => setSaving(false)} />}
    </>
  );
}
