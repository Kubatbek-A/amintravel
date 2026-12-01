/** The fields of a lead a manager changes besides its status and comment. */
export interface LeadFields {
  supplierBookingRef: string | null;
  commissionAmount: number | null;
  note: string | null;
  /* What a manager writes over the offer (stage 10, part 46); absent in the older callers. */
  hotelName?: string | null;
  resortName?: string | null;
  checkIn?: string | null;
  nights?: number | null;
  adults?: number | null;
  childrenAges?: number[] | null;
  amount?: number | null;
  currency?: string;
  paymentDueOn?: string | null;
  tour?: string | null;
  /** The name of the manager who holds the lead; null — nobody. */
  assignedManager?: string | null;
}

// Two decimals at most, without grouping: `1234.5` → `1234,5`.
const amountFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

const amountText = (value: number | null): string =>
  value === null ? 'не задана' : amountFormat.format(value);

/** `2027-06-01` → `01.06.2027`. */
const dayText = (date: string): string => date.split('-').reverse().join('.');

/**
 * What a manager's change does to the fields of a lead, a line each, for its history (stage 4, part
 * 5: the commission is money, and its change must leave a trace; stage 10, part 46: every field a
 * manager writes — the hotel, the place, the dates, who travels, the sum, the tour, the manager);
 * null when it changes none of them. `before` — the lead as it was; `after` — the fields the change
 * sets (a field it leaves out does not change). The note is told by what happened to it, never by
 * its text: the card shows the text.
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
  const line = <T>(
    label: string,
    was: T | null | undefined,
    next: T | null | undefined,
    text: (value: T) => string,
    none: string,
  ) => {
    if (next === undefined) return;
    const a = was === null || was === undefined ? none : text(was);
    const b = next === null ? none : text(next);
    if (a !== b) lines.push(`${label}: ${a} → ${b}`);
  };
  const plain = (value: string | number) => String(value);
  line('Отель', before.hotelName, after.hotelName, plain, 'не задан');
  line('Направление', before.resortName, after.resortName, plain, 'не задано');
  line('Заезд', before.checkIn, after.checkIn, dayText, 'не задан');
  line('Ночей', before.nights, after.nights, plain, 'не задано');
  line('Взрослых', before.adults, after.adults, plain, 'не задано');
  line('Дети', before.childrenAges, after.childrenAges, (ages) => ages.join(', '), 'не заданы');
  if (after.amount !== undefined || after.currency !== undefined) {
    const sum = (amount: number | null | undefined, currency: string | undefined) =>
      amount === null || amount === undefined
        ? 'не задана'
        : `${amountFormat.format(amount)} ${currency ?? ''}`.trim();
    const was = sum(before.amount, before.currency);
    const next = sum(
      after.amount === undefined ? before.amount : after.amount,
      after.currency ?? before.currency,
    );
    if (was !== next) lines.push(`Сумма: ${was} → ${next}`);
  }
  line('Срок оплаты', before.paymentDueOn, after.paymentDueOn, dayText, 'не задан');
  line('Тур', before.tour, after.tour, plain, 'не задан');
  line('Менеджер', before.assignedManager, after.assignedManager, plain, 'никто');
  return lines.length === 0 ? null : lines.join('\n');
}
