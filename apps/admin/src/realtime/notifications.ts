import { useState } from 'react';

/** What the browser allows: `unsupported` — it has no notifications at all. */
export type NotificationState = NotificationPermission | 'unsupported';

function current(): NotificationState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/**
 * A notification of the browser while the panel's tab is hidden (spec, section 9: a sound and a
 * notification of the browser while the tab is open). Nothing when the manager looks at the panel
 * or did not allow notifications. It names no customer and holds no text: the screen of the
 * computer may be seen by others. A click brings the tab forward and runs `onClick`.
 */
export function showNotification(
  title: string,
  options: { body: string; tag: string; onClick?: () => void },
): void {
  if (current() !== 'granted' || document.visibilityState === 'visible') return;
  let notification: Notification;
  try {
    notification = new Notification(title, { body: options.body, tag: options.tag });
  } catch {
    // A browser that shows notifications only through a service worker (Chrome on Android).
    return;
  }
  notification.onclick = () => {
    window.focus();
    options.onClick?.();
    notification.close();
  };
}

/** Whether notifications are allowed, and the way to ask (a browser asks only after a click). */
export function useNotificationPermission() {
  const [state, setState] = useState<NotificationState>(current);
  const request = () => {
    if (typeof Notification === 'undefined') return;
    void Notification.requestPermission().then(setState);
  };
  return { state, request };
}
