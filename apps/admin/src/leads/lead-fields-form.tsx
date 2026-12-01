import {
  LEAD_BOOKING_REF_MAX,
  LEAD_HOTEL_MAX,
  LEAD_NOTE_MAX,
  LEAD_RESORT_MAX,
  LEAD_TOUR_MAX,
  type LeadDetails,
  type LeadUpdateInput,
  LeadUpdateSchema,
} from '@amin/contracts';
import { NativeSelect, SimpleGrid, Stack, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agesOf, sumOf } from '../deals/deal-card.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import { formatDay, parseDecimal } from '../format.js';
import { priceText } from '../search/search-text.js';
import { InlineField } from '../ui/inline-field.js';
import { useUpdateLead } from './use-leads.js';

type Field =
  | 'hotel'
  | 'resort'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'amount'
  | 'paymentDueOn'
  | 'tour'
  | 'supplierBookingRef'
  | 'commissionAmount'
  | 'note';

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/**
 * Everything a manager writes in a lead, each field changed in place (stage 10, part 46; task 3,
 * items 6 and 7): the hotel, the place, the date and the nights, who travels, the sum with its
 * currency, the date payment is due, the tour, the manager, the booking number at the supplier, the
 * commission, the note. Enter or leaving the field saves it; the error is under it. Each change is a
 * line in the history of the lead.
 */
export function LeadFieldsForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const { t: deals } = useDealsTranslation();
  const update = useUpdateLead(lead.id);
  const assignees = useAssignees();
  const [managerError, setManagerError] = useState<string | null>(null);

  /** Checks the change with the API's own schema, saves it; rejects with the text of the field. */
  const save = (field: Field) => async (change: LeadUpdateInput | undefined) => {
    const parsed = change === undefined ? undefined : LeadUpdateSchema.safeParse(change);
    if (parsed === undefined || !parsed.success) {
      throw new Error(t(`leads.fields.invalid.${field}`));
    }
    try {
      await update.mutateAsync(parsed.data);
    } catch (error) {
      throw new Error(dealErrorMessage(error, deals, t), { cause: error });
    }
  };
  const text = (field: 'hotel' | 'resort' | 'tour' | 'supplierBookingRef' | 'note') => {
    const max = {
      hotel: LEAD_HOTEL_MAX,
      resort: LEAD_RESORT_MAX,
      tour: LEAD_TOUR_MAX,
      supplierBookingRef: LEAD_BOOKING_REF_MAX,
      note: LEAD_NOTE_MAX,
    }[field];
    const value = { ...lead, supplierBookingRef: lead.supplierBookingRef }[field] ?? '';
    return (
      <InlineField
        label={t(`leads.fields.${field}`)}
        value={value}
        placeholder={t('leads.card.none')}
        maxLength={max}
        onSave={(typed) => save(field)({ [field]: orNull(typed) })}
      />
    );
  };
  const date = (field: 'checkIn' | 'paymentDueOn') => (
    <InlineField
      label={t(`leads.fields.${field}`)}
      type="date"
      value={lead[field] ?? ''}
      display={lead[field] === null ? undefined : formatDay(lead[field])}
      placeholder={t('leads.card.none')}
      onSave={(typed) => save(field)({ [field]: orNull(typed) })}
    />
  );
  const whole = (field: 'nights' | 'adults') => (
    <InlineField
      label={t(`leads.fields.${field}`)}
      value={lead[field] === null ? '' : String(lead[field])}
      placeholder={t('leads.card.none')}
      onSave={(typed) => {
        const value = typed.trim() === '' ? null : Number(typed.trim());
        return save(field)(
          value !== null && !Number.isInteger(value) ? undefined : { [field]: value },
        );
      }}
    />
  );
  const people = assignees.data?.managers ?? [];
  const holder = lead.assignedManager;

  return (
    <Stack gap="sm">
      <Title order={4}>{t('leads.fields.title')}</Title>
      {text('hotel')}
      {text('resort')}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="sm">
        {date('checkIn')}
        {whole('nights')}
        {whole('adults')}
        <InlineField
          label={t('leads.fields.childrenAges')}
          value={lead.childrenAges === null ? '' : lead.childrenAges.join(', ')}
          placeholder={t('leads.card.none')}
          onSave={(typed) => {
            const ages = typed.trim() === '' ? null : agesOf(typed);
            return save('childrenAges')(ages === undefined ? undefined : { childrenAges: ages });
          }}
        />
        <InlineField
          label={t('leads.fields.amount')}
          value={lead.amount === null ? '' : `${lead.amount} ${lead.currency}`}
          display={lead.amount === null ? undefined : priceText(lead.amount, lead.currency)}
          placeholder={t('leads.fields.amountNone')}
          onSave={(typed) => {
            const sum = sumOf(typed, lead.currency);
            // The sum of a lead with an offer is in the currency of the offer's prices.
            if (lead.offerId !== null && sum !== undefined && sum !== null) {
              if (sum.currency !== lead.currency) {
                throw new Error(t('leads.fields.amountCurrency', { currency: lead.currency }));
              }
            }
            return save('amount')(
              sum === undefined
                ? undefined
                : sum === null
                  ? { amount: null }
                  : { amount: sum.amount, currency: sum.currency },
            );
          }}
        />
        {date('paymentDueOn')}
      </SimpleGrid>
      {text('tour')}
      <NativeSelect
        label={t('leads.fields.manager')}
        value={holder?.id ?? ''}
        error={managerError}
        disabled={update.isPending}
        data={[
          { value: '', label: t('leads.nobody') },
          ...people.map((person) => ({ value: person.id, label: person.name })),
          ...(holder !== null && !people.some((person) => person.id === holder.id)
            ? [{ value: holder.id, label: holder.name }]
            : []),
        ]}
        onChange={(event) => {
          const value = event.currentTarget.value;
          save('note')({ assignedManagerId: value === '' ? null : value }).then(
            () => setManagerError(null),
            (error: Error) => setManagerError(error.message),
          );
        }}
      />
      {text('supplierBookingRef')}
      <InlineField
        label={t('leads.card.commission', { currency: lead.currency })}
        value={lead.commissionAmount === null ? '' : String(lead.commissionAmount)}
        display={
          lead.commissionAmount === null
            ? undefined
            : priceText(lead.commissionAmount, lead.currency)
        }
        placeholder={t('leads.card.none')}
        onSave={(typed) => {
          const amount = parseDecimal(typed);
          return save('commissionAmount')(
            amount !== undefined && Number.isNaN(amount)
              ? undefined
              : { commissionAmount: amount ?? null },
          );
        }}
      />
      {text('note')}
    </Stack>
  );
}
