import { type DealCard, DEAL_DESTINATION_MAX, DealUpdateSchema } from '@amin/contracts';
import { Alert, Button, Group, SimpleGrid, Stack, TextInput, Title } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import {
  type DealDetailsDraft,
  detailsChange,
  draftOf,
  rebaseDraft,
  sameDraft,
} from './deal-card.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useUpdateDeal } from './use-deal.js';

type Field = keyof DealDetailsDraft;

/**
 * The place, the dates, the sum and the date payment is due: one form, one request, only what
 * changed. What the deal says changes under the form when a colleague or the job writes it; the
 * form takes it over field by field: what the manager typed stays. An erased customer: read only.
 */
export function DealDetailsForm({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const [base, setBase] = useState(() => draftOf(card));
  const [draft, setDraft] = useState(base);
  const [invalid, setInvalid] = useState<readonly string[]>([]);
  const fresh = draftOf(card);
  if (!sameDraft(fresh, base)) {
    setBase(fresh);
    setDraft(rebaseDraft(draft, base, fresh));
  }
  const readOnly = card.customer.erasedAt !== null;
  const empty = Object.keys(detailsChange(base, draft)).length === 0;

  const set = (field: Field, value: string) => {
    setDraft({ ...draft, [field]: value });
    setInvalid([]);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    const parsed = DealUpdateSchema.safeParse(detailsChange(base, draft));
    if (!parsed.success) {
      setInvalid(parsed.error.issues.map((issue) => String(issue.path[0])));
      return;
    }
    update.mutate(parsed.data, {
      onSuccess: (saved) => {
        const now = draftOf(saved);
        setBase(now);
        setDraft(now);
      },
    });
  };

  const input = (field: Field) => ({
    label: t(`drawer.details.${field}`),
    value: draft[field],
    disabled: readOnly,
    error: invalid.includes(field) ? t(`drawer.details.invalid.${field}`) : undefined,
    onChange: (event: { currentTarget: { value: string } }) =>
      set(field, event.currentTarget.value),
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={4}>{t('drawer.details.title')}</Title>
        <TextInput {...input('destination')} maxLength={DEAL_DESTINATION_MAX} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="xs">
          <TextInput type="date" {...input('tripFrom')} />
          <TextInput type="date" {...input('tripTo')} />
          <TextInput inputMode="decimal" {...input('amount')} />
          <TextInput maxLength={3} {...input('currency')} />
          <TextInput type="date" {...input('paymentDueOn')} />
        </SimpleGrid>
        {update.error && (
          <Alert color="red" role="alert">
            {dealErrorMessage(update.error, t, common)}
          </Alert>
        )}
        {!readOnly && (
          <Group>
            <Button type="submit" size="compact-sm" disabled={empty} loading={update.isPending}>
              {t('drawer.details.save')}
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
}
