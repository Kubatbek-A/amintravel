import {
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  type CustomerCard,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  NativeSelect,
  Stack,
  TagsInput,
  TextInput,
  Title,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { draftChange, draftOf, normalTags, rebaseDraft, sameDraft } from './customer-card.js';
import { useCrmTags, useUpdateCustomer } from './use-customer.js';

/**
 * The source of a customer and the tags: one form, one request, only what changed. What the card
 * says changes under the form when a colleague saves: the fields not touched take it, the tags
 * are merged, in the other fields what the manager typed stays (as the details of a deal do).
 */
export function CustomerProfileForm({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(card.customer.id);
  const [base, setBase] = useState(() => draftOf(card));
  const [draft, setDraft] = useState(base);
  const [typed, setTyped] = useState('');
  const fresh = draftOf(card);
  if (!sameDraft(fresh, base)) {
    setBase(fresh);
    setDraft(rebaseDraft(draft, base, fresh));
  }
  const suggestions = useCrmTags(typed);
  const change = draftChange(base, draft);
  const empty = Object.keys(change).length === 0;
  const tooMany = draft.tags.length > CUSTOMER_TAGS_MAX;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty || tooMany) return;
    update.mutate(change, {
      onSuccess: (saved) => {
        const now = draftOf(saved);
        setBase(now);
        setDraft(now);
      },
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={4}>{t('customer.profile.title')}</Title>
        <NativeSelect
          label={t('customer.profile.source')}
          value={draft.source}
          data={[
            { value: '', label: t('customer.profile.sourceNone') },
            ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
          ]}
          onChange={(event) => setDraft({ ...draft, source: event.currentTarget.value })}
        />
        <TextInput
          label={t('customer.profile.sourceNote')}
          maxLength={CUSTOMER_SOURCE_NOTE_MAX}
          value={draft.sourceNote}
          onChange={(event) => setDraft({ ...draft, sourceNote: event.currentTarget.value })}
        />
        <TagsInput
          label={t('customer.profile.tags')}
          description={t('customer.profile.tagsHint', { max: CUSTOMER_TAGS_MAX })}
          error={
            tooMany ? t('customer.profile.tagsTooMany', { max: CUSTOMER_TAGS_MAX }) : undefined
          }
          value={[...draft.tags]}
          data={(suggestions.data?.tags ?? []).filter((tag) => !draft.tags.includes(tag))}
          maxTags={CUSTOMER_TAGS_MAX}
          maxLength={CUSTOMER_TAG_MAX}
          searchValue={typed}
          onSearchChange={setTyped}
          onChange={(next) => setDraft({ ...draft, tags: normalTags(next) })}
        />
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        <Group>
          <Button
            type="submit"
            size="compact-sm"
            disabled={empty || tooMany}
            loading={update.isPending}
          >
            {t('customer.profile.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
