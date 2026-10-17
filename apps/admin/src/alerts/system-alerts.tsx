import { lazy, Suspense } from 'react';
import { useCurrentManager } from '../auth/session.js';
import { useAlerts } from './use-alerts.js';

/** The list and its texts: a file of its own, fetched only when an alert of the platform is open. */
const SystemAlertList = lazy(() => import('./system-alert-list.js'));

/**
 * The alerts of the platform above every page (stage 6, part 2): an administrator's only, from the
 * answer the alerts of the channels come in (`GET /api/alerts`, its `system`). Nothing while none
 * is open, or while they cannot be read; nothing for a manager, whatever came.
 */
export function SystemAlerts() {
  const me = useCurrentManager();
  const alerts = useAlerts(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );
  const system = alerts.data?.system ?? [];
  if (me.data?.role !== 'admin' || system.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <SystemAlertList alerts={system} />
    </Suspense>
  );
}
