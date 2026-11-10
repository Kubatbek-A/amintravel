import type { DealCard } from '@amin/contracts';
import { useDealsTranslation } from './deals-i18n.js';
import { NotesBlock } from './notes-block.js';
import { useAddDealNote, useDeleteDealNote } from './use-deal.js';

/** The notes of the customer on the card of a deal: a note written here also remembers the deal. */
export function DealNotes({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  const add = useAddDealNote(card.id);
  const remove = useDeleteDealNote(card.id);
  return (
    <NotesBlock
      notes={card.notes}
      add={add}
      remove={remove}
      remark={(note) => (note.dealId === card.id ? undefined : t('drawer.notes.otherDeal'))}
    />
  );
}
