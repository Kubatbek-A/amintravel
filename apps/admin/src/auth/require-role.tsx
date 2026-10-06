import type { ManagerRole } from '@amin/contracts';
import type { ReactNode } from 'react';
import { ForbiddenPage } from '../pages/forbidden-page.js';
import { useCurrentManager } from './session.js';

/**
 * Shows the page only to a manager with this role; the others see that it is not for them. The
 * server refuses the requests anyway: this only spares them a page of errors. Used inside
 * RequireSession, so the manager is known.
 */
export function RequireRole({ role, children }: { role: ManagerRole; children: ReactNode }) {
  const me = useCurrentManager();
  if (me.data?.role !== role) return <ForbiddenPage />;
  return children;
}
