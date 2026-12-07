import type { ManagerRole } from '@amin/contracts';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ForbiddenPage } from '../pages/forbidden-page.js';
import { useCurrentManager } from './session.js';

/**
 * Shows the page only to a manager with this role; the others see that it is not for them. The
 * server refuses the requests anyway: this only spares them a page of errors. Used inside
 * RequireSession, so the manager is known. `open` — the addresses under it any manager may open
 * (stage 10, part 61: «Отели турфирмы»).
 */
export function RequireRole({
  role,
  open = [],
  children,
}: {
  role: ManagerRole;
  open?: readonly string[];
  children: ReactNode;
}) {
  const me = useCurrentManager();
  const { pathname } = useLocation();
  const opened = open.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (me.data?.role !== role && !(opened && me.data != null)) return <ForbiddenPage />;
  return children;
}
