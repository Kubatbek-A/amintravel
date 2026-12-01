import {
  type DealCard,
  DEAL_DESTINATION_MAX,
  type DealUpdateInput,
  DealUpdateSchema,
  TOURISTS_ADULTS_MAX,
} from '@amin/contracts';
import { SimpleGrid, Stack } from '@mantine/core';
import { formatDay } from '../format.js';
import { InlineField } from '../ui/inline-field.js';
import { agesOf, sumOf } from './deal-card.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { amountText } from './deal-text.js';
import { useUpdateDeal } from './use-deal.js';

type Field =
  'destination' | 'tripFrom' | 'tripTo' | 'amount' | 'paymentDueOn' | 'adults' | 'childrenAges';

/**
 * The trip and the payment, each field changed in place (stage 10, part 46; task 3, item 7): the
 * place, the dates, who travels, the sum with its currency, the date payment is due. Enter or
 * leaving the field saves it at once; the field's error is under it, checked by the schema of the
 * API before the request. What the deal says comes from the server's answer. An erased customer:
 * read only.
 */
export function DealDetailsForm({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const readOnly = card.customer.erasedAt !== null;

  /** Checks the change with the API's own schema, saves it; rejects with the text of the field. */
  const save = (field: Field) => async (change: DealUpdateInput | undefined) => {
    const parsed = change === undefined ? undefined : DealUpdateSchema.safeParse(change);
    if (parsed === undefined || !parsed.success) {
      throw new Error(t(`drawer.details.invalid.${field === 'childrenAges' ? 'children' : field}`));
    }
    try {
      await update.mutateAsync(parsed.data);
    } catch (error) {
      throw new Error(dealErrorMessage(error, t, common), { cause: error });
    }
  };
  const orNull = (text: string) => (text.trim() === '' ? null : text.trim());
  const date = (field: 'tripFrom' | 'tripTo' | 'paymentDueOn') => (
    <InlineField
      label={t(`drawer.details.${field}`)}
      type="date"
      value={card[field] ?? ''}
      display={card[field] === null ? undefined : formatDay(card[field])}
      placeholder={t('drawer.details.none')}
      readOnly={readOnly}
      onSave={(text) => save(field)({ [field]: orNull(text) })}
    />
  );

  return (
    <Stack gap="sm">
      <InlineField
        label={t('drawer.details.destination')}
        value={card.destination ?? ''}
        placeholder={t('drawer.details.none')}
        maxLength={DEAL_DESTINATION_MAX}
        readOnly={readOnly}
        onSave={(text) => save('destination')({ destination: orNull(text) })}
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="sm">
        {date('tripFrom')}
        {date('tripTo')}
        <InlineField
          label={t('drawer.details.adults')}
          value={card.adults === null ? '' : String(card.adults)}
          placeholder={t('drawer.details.none')}
          readOnly={readOnly}
          onSave={(text) => {
            const adults = text.trim() === '' ? null : Number(text.trim());
            return save('adults')(
              adults !== null && (!Number.isInteger(adults) || adults > TOURISTS_ADULTS_MAX)
                ? undefined
                : { adults },
            );
          }}
        />
        <InlineField
          label={t('drawer.details.children')}
          value={card.childrenAges === null ? '' : card.childrenAges.join(', ')}
          display={
            card.childrenAges === null || card.childrenAges.length === 0
              ? t('drawer.details.noChildren')
              : undefined
          }
          placeholder={t('drawer.details.none')}
          readOnly={readOnly}
          onSave={(text) => {
            const ages = text.trim() === '' ? null : agesOf(text);
            return save('childrenAges')(ages === undefined ? undefined : { childrenAges: ages });
          }}
        />
        <InlineField
          label={t('drawer.details.amount')}
          value={card.amount === null ? '' : `${card.amount} ${card.currency ?? ''}`.trim()}
          display={card.amount === null ? undefined : amountText(card)}
          placeholder={t('drawer.details.none')}
          readOnly={readOnly}
          onSave={(text) => {
            const sum = sumOf(text, card.currency);
            return save('amount')(
              sum === undefined
                ? undefined
                : sum === null
                  ? { amount: null, currency: null }
                  : { amount: sum.amount, currency: sum.currency },
            );
          }}
        />
        {date('paymentDueOn')}
      </SimpleGrid>
    </Stack>
  );
}
