/** The fields of a lead a manager changes besides its status and comment. */
export interface LeadFields {
  supplierBookingRef: string | null;
  commissionAmount: number | null;
  note: string | null;
}

// Two decimals at most, without grouping: `1234.5` → `1234,5`.
const amountFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

const amountText = (value: number | null): string =>
  value === null ? 'не задана' : amountFormat.format(value);

/**
 * What a manager's change does to the commission, the booking number and the note of a lead, a line
 * each, for its history (stage 4, part 5: the commission is money, and its change must leave a
 * trace); null when it changes none of them. `before` — the lead as it was; `after` — the fields the
 * change sets (a field it leaves out does not change). The note is told by what happened to it,
 * never by its text: the card shows the text.
 */
export function fieldChangesText(before: LeadFields, after: Partial<LeadFields>): string | null {
  const lines: string[] = [];
  const { commissionAmount, supplierBookingRef, note } = after;
  if (commissionAmount !== undefined && commissionAmount !== before.commissionAmount) {
    lines.push(
      `Комиссия: ${amountText(before.commissionAmount)} → ${amountText(commissionAmount)}`,
    );
  }
  if (supplierBookingRef !== undefined && supplierBookingRef !== before.supplierBookingRef) {
    lines.push(
      `Номер у поставщика: ${before.supplierBookingRef ?? 'не задан'} → ${supplierBookingRef ?? 'не задан'}`,
    );
  }
  if (note !== undefined && note !== before.note) {
    lines.push(
      before.note === null
        ? 'Заметка добавлена'
        : note === null
          ? 'Заметка удалена'
          : 'Заметка изменена',
    );
  }
  return lines.length === 0 ? null : lines.join('\n');
}
