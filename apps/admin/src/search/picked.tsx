import { OFFER_TEXT_MAX } from '@amin/contracts';
import { Checkbox, Tooltip } from '@mantine/core';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The variants marked «в подборку» of one search (stage 10, part 58 — the owner, 2026-12-07:
 * «несколько вариантов одной подборкой»): their ids in the order marked, OFFER_TEXT_MAX at most;
 * kept by the results of the search, gone with them.
 */
export interface Picked {
  ids: readonly string[];
  toggle: (offerId: string) => void;
}

export const PickedContext = createContext<Picked | null>(null);

/** The variants marked of the results the window or the card is in; none — outside of a search. */
export const usePicked = (): Picked | null => useContext(PickedContext);

/** «В подборку»: the mark of a variant; the sixth is not taken — the text holds five. */
export function PickCheckbox({
  offerId,
  name,
  compact = false,
}: {
  offerId: string;
  /** What the variant is, for a reader of the screen: «Superior, 8 дек., 1 275,80 USD». */
  name: string;
  /** In a row of variants: the box alone. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const picked = usePicked();
  if (picked === null) return null;
  const checked = picked.ids.includes(offerId);
  const full = !checked && picked.ids.length >= OFFER_TEXT_MAX;
  const box = (
    <Checkbox
      size="sm"
      checked={checked}
      disabled={full}
      onChange={() => picked.toggle(offerId)}
      label={compact ? undefined : t('search.pick.add')}
      aria-label={t('search.pick.addOne', { name })}
    />
  );
  return full ? (
    <Tooltip label={t('search.pick.full', { max: OFFER_TEXT_MAX })}>
      <span>{box}</span>
    </Tooltip>
  ) : (
    box
  );
}
