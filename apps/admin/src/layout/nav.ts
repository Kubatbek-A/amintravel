import type { ManagerRole } from '@amin/contracts';
import {
  IconAddressBook,
  IconAlertTriangle,
  IconBook2,
  IconBuildingSkyscraper,
  IconBuildingStore,
  IconCalendarEvent,
  IconChartBar,
  IconChecklist,
  IconHeart,
  IconMessageChatbot,
  IconMessages,
  IconPlugConnected,
  IconReportAnalytics,
  IconRoute,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconUsers,
  IconAdjustmentsHorizontal,
  type Icon,
} from '@tabler/icons-react';

/** The key of a text of the menu (`ui.nav.*`). */
export type NavLabel =
  | 'conversations'
  | 'customers'
  | 'calendar'
  | 'search'
  | 'favourites'
  | 'analytics'
  | 'aiPrompts'
  | 'aiKnowledge'
  | 'aiHotels'
  | 'aiExcursions'
  | 'aiTestChat'
  | 'aiEval'
  | 'aiSettings'
  | 'aiUsage'
  | 'channels'
  | 'suppliers'
  | 'managers'
  | 'settings'
  | 'errors';

export interface NavItem {
  to: string;
  label: NavLabel;
  icon: Icon;
  /** Active only on this exact address (the home page). */
  end?: boolean;
  /**
   * A count beside it: the unread conversations; the cases of «Нужно действие» of the manager, with
   * the customers nobody holds who wait for a manager (stage 10, parts 57 and 62).
   */
  badge?: 'unread' | 'action' | 'calendar';
  /**
   * Of a group of the administrators, opened to the managers too: they see it at the end of «Работа»
   * (stage 10, part 61: «Отели турфирмы» — the photos of the hotels).
   */
  forManagers?: true;
  /**
   * Of the group «Работа», the administrators' only (stage 10, part 105: «Аналитика» — the numbers
   * of the customers and of the managers' work).
   */
  adminOnly?: true;
}

export interface NavGroup {
  key: 'work' | 'ai' | 'system';
  /** Who sees the group: everyone, or the administrators only. */
  role: ManagerRole | 'any';
  items: readonly NavItem[];
}

/**
 * The menu (stage 9, part 2): three groups in the order of the work — what a manager does every
 * day, how the AI is set up, how the platform runs. A manager sees «Работа» only; the sections of
 * the other two are the administrator's (the routes refuse the others too, app.tsx).
 */
export const NAV: readonly NavGroup[] = [
  {
    key: 'work',
    role: 'any',
    items: [
      // The CRM on one page (stage 10, part 62; task 11, item 7): «Сегодня», «Клиенты»,
      // «Сделки» and «Заявки» are its tabs and its card; their addresses open it (app.tsx).
      { to: '/', label: 'customers', icon: IconAddressBook, end: true, badge: 'action' },
      // Stage 10, part 107: the calendar of the follow-ups, «сегодня + просрочено» beside it.
      { to: '/calendar', label: 'calendar', icon: IconCalendarEvent, badge: 'calendar' },
      { to: '/conversations', label: 'conversations', icon: IconMessages, badge: 'unread' },
      { to: '/search', label: 'search', icon: IconSearch },
      { to: '/favourites', label: 'favourites', icon: IconHeart },
      { to: '/analytics', label: 'analytics', icon: IconReportAnalytics, adminOnly: true },
    ],
  },
  {
    key: 'ai',
    role: 'admin',
    items: [
      { to: '/ai/prompts', label: 'aiPrompts', icon: IconSparkles },
      { to: '/ai/knowledge', label: 'aiKnowledge', icon: IconBook2 },
      { to: '/ai/hotels', label: 'aiHotels', icon: IconBuildingSkyscraper, forManagers: true },
      // Stage 10, part 97: the agency's excursion tours — the managers keep them.
      { to: '/ai/excursions', label: 'aiExcursions', icon: IconRoute, forManagers: true },
      { to: '/ai/test-chat', label: 'aiTestChat', icon: IconMessageChatbot },
      { to: '/ai/eval', label: 'aiEval', icon: IconChecklist },
      { to: '/ai/settings', label: 'aiSettings', icon: IconAdjustmentsHorizontal },
      { to: '/ai/usage', label: 'aiUsage', icon: IconChartBar },
    ],
  },
  {
    key: 'system',
    role: 'admin',
    items: [
      { to: '/channels', label: 'channels', icon: IconPlugConnected },
      { to: '/suppliers', label: 'suppliers', icon: IconBuildingStore },
      { to: '/managers', label: 'managers', icon: IconUsers },
      { to: '/settings', label: 'settings', icon: IconSettings },
      { to: '/errors', label: 'errors', icon: IconAlertTriangle },
    ],
  },
];

/**
 * The groups a manager of this role sees, in order; a manager's «Работа» ends with the sections of
 * the other groups opened to the managers (`forManagers`).
 */
export function navFor(role: ManagerRole | undefined): readonly NavGroup[] {
  const own = NAV.filter((group) => group.role === 'any' || group.role === role);
  if (role === 'admin') return own;
  const opened = NAV.filter((group) => !own.includes(group)).flatMap((group) =>
    group.items.filter((item) => item.forManagers === true),
  );
  return own.map((group) =>
    group.key === 'work'
      ? { ...group, items: [...group.items.filter((item) => item.adminOnly !== true), ...opened] }
      : group,
  );
}

/** The addresses of the administrators' sections a manager may open too (app.tsx). */
export const MANAGER_OPEN_PATHS: readonly string[] = NAV.flatMap((group) =>
  group.items.filter((item) => item.forManagers === true).map((item) => item.to),
);
