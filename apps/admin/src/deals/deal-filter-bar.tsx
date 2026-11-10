import {
  CONVERSATION_CHANNELS,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  DEAL_DESTINATION_MAX,
  DEAL_FILTER_DAYS_MAX,
  DEAL_SORTS,
  DEAL_VIEWS,
  DEALS_SEARCH_MAX,
} from '@amin/contracts';
import { Button, NativeSelect, SimpleGrid, Stack } from '@mantine/core';
import { useState } from 'react';
import { CommitInput } from './commit-input.js';
import {
  ASSIGNEE_ALL,
  ASSIGNEE_DEFAULT,
  type ChangeAddress,
  type DealsAddress,
  isFilterDays,
  isTripMonth,
} from './deal-address.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useAssignees } from './use-deals.js';

/** Who holds the deals: the choices every manager has; then each manager by name (`assignees`). */
const ASSIGNEES = [ASSIGNEE_DEFAULT, 'me', 'none', ASSIGNEE_ALL] as const;
const ANY = '';

/**
 * The filters of the table (the spec of the CRM, section 7.1), each written straight into the
 * address. A change of the view takes the stages off: those of the old view may not exist in it.
 * A change is a function of the address as it is at that moment (`ChangeAddress`), not as it was
 * when the bar rendered: a field and a press can land in one moment.
 */
export function DealFilterBar({
  address,
  onChange,
}: {
  address: DealsAddress;
  onChange: ChangeAddress;
}) {
  const { t, common } = useDealsTranslation();
  const people = useAssignees().data?.managers ?? [];
  const known =
    ASSIGNEES.some((value) => value === address.assignee) ||
    people.some((person) => person.id === address.assignee);
  // The fields used less often take the place of the rows of the table until they are asked for.
  const inUse = [
    address.channel,
    address.source,
    address.destination,
    address.tripMonth,
    address.minSilentDays,
    address.minIdleDays,
    address.tag,
  ].some((value) => value !== undefined);
  const [open, setOpen] = useState(inUse);
  if (inUse && !open) setOpen(true);
  const days = (field: 'minSilentDays' | 'minIdleDays') => ({
    type: 'number',
    min: 0,
    max: DEAL_FILTER_DAYS_MAX,
    value: String(address[field] ?? ''),
    isValid: isFilterDays,
    invalidText: t('filters.daysInvalid'),
    onCommit: (text: string) =>
      onChange((current) => ({ ...current, [field]: text === '' ? undefined : Number(text) })),
  });
  const text = (field: 'q' | 'destination' | 'tag' | 'tripMonth') => ({
    value: address[field] ?? '',
    onCommit: (value: string) =>
      onChange((current) => ({ ...current, [field]: value === '' ? undefined : value })),
  });

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
        <CommitInput
          label={t('filters.search')}
          placeholder={t('filters.searchHint')}
          maxLength={DEALS_SEARCH_MAX}
          {...text('q')}
        />
        <NativeSelect
          label={t('filters.view')}
          data={DEAL_VIEWS.map((value) => ({ value, label: t(`filters.views.${value}`) }))}
          value={address.view}
          onChange={(event) => {
            const view = DEAL_VIEWS.find((value) => value === event.currentTarget.value);
            if (view !== undefined) onChange((current) => ({ ...current, view, stages: [] }));
          }}
        />
        <NativeSelect
          label={t('filters.assignee')}
          data={[
            ...ASSIGNEES.map((value) => ({ value, label: t(`filters.assignees.${value}`) })),
            ...people.map((person) => ({ value: person.id, label: person.name })),
            ...(known ? [] : [{ value: address.assignee, label: t('filters.assignees.one') }]),
          ]}
          value={address.assignee}
          onChange={(event) => {
            const assignee = event.currentTarget.value;
            onChange((current) => ({ ...current, assignee }));
          }}
        />
        <NativeSelect
          label={t('filters.sort')}
          data={DEAL_SORTS.map((value) => ({ value, label: t(`sorts.${value}`) }))}
          value={address.sort}
          onChange={(event) => {
            const sort = DEAL_SORTS.find((value) => value === event.currentTarget.value);
            if (sort !== undefined) onChange((current) => ({ ...current, sort }));
          }}
        />
      </SimpleGrid>
      {open && (
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm" verticalSpacing="xs">
          <NativeSelect
            label={t('filters.channel')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CONVERSATION_CHANNELS.map((value) => ({
                value,
                label: common(`conversations.channels.${value}`),
              })),
            ]}
            value={address.channel ?? ANY}
            onChange={(event) => {
              const channel = CONVERSATION_CHANNELS.find(
                (value) => value === event.currentTarget.value,
              );
              onChange((current) => ({ ...current, channel }));
            }}
          />
          <NativeSelect
            label={t('filters.source')}
            data={[
              { value: ANY, label: t('filters.any') },
              ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
            ]}
            value={address.source ?? ANY}
            onChange={(event) => {
              const source = CUSTOMER_SOURCES.find((value) => value === event.currentTarget.value);
              onChange((current) => ({ ...current, source }));
            }}
          />
          <CommitInput
            label={t('filters.destination')}
            maxLength={DEAL_DESTINATION_MAX}
            {...text('destination')}
          />
          <CommitInput
            label={t('filters.tripMonth')}
            type="month"
            isValid={isTripMonth}
            invalidText={t('filters.tripMonthInvalid')}
            {...text('tripMonth')}
          />
          <CommitInput label={t('filters.minSilentDays')} {...days('minSilentDays')} />
          <CommitInput label={t('filters.minIdleDays')} {...days('minIdleDays')} />
          <CommitInput label={t('filters.tag')} maxLength={CUSTOMER_TAG_MAX} {...text('tag')} />
        </SimpleGrid>
      )}
      {!inUse && (
        <Button
          size="compact-sm"
          variant="subtle"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setOpen(!open)}
        >
          {t(open ? 'filters.less' : 'filters.more')}
        </Button>
      )}
    </Stack>
  );
}
