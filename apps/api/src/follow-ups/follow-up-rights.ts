import type { ManagerRole } from '@amin/contracts';

/** Who asks: a manager and their role. */
export interface Actor {
  readonly id: string;
  readonly role: ManagerRole;
}

/** Who writes and whether that manager still works: as the queue «Нужно действие» counts it. */
export interface HolderOf {
  readonly holderId: string | null;
  readonly holderActive: boolean | null;
}

/**
 * A manager changes the follow-ups of their own customers and of nobody's (a switched-off
 * manager's are nobody's, stage 8, part 8); an administrator — everybody's (stage 10, part 107: «как
 * в «Нужно действие»).
 */
export function mayChange(actor: Actor, holder: HolderOf): boolean {
  return (
    actor.role === 'admin' ||
    holder.holderId === null ||
    holder.holderId === actor.id ||
    holder.holderActive === false
  );
}

/**
 * A wrong follow-up is deleted by an administrator, any; by a manager — their own and the bot's of
 * the customers they may change.
 */
export function mayDelete(
  actor: Actor,
  row: HolderOf & { readonly author: 'bot' | 'manager'; readonly createdBy: string | null },
): boolean {
  if (actor.role === 'admin') return true;
  return mayChange(actor, row) && (row.author === 'bot' || row.createdBy === actor.id);
}
