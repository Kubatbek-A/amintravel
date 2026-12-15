import '@mantine/core/styles.css';
// The calendar of the dates of «Поиск туров» (stage 10, part 74).
import '@mantine/dates/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { MANAGER_OPEN_PATHS } from './layout/nav.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { OldCustomer, OldCustomers, OldDeals, OldLead, OldLeads } from './crm/old-addresses.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);
const FavouritesPage = lazySection(() =>
  import('./favourites/favourites-page.js').then((module) => module.FavouritesPage),
);
const ErrorsPage = lazySection(() =>
  import('./pages/errors-page.js').then((module) => module.ErrorsPage),
);
const ChannelsPage = lazySection(() =>
  import('./pages/channels-page.js').then((module) => module.ChannelsPage),
);
const ConversationsPage = lazySection(() =>
  import('./pages/conversations-page.js').then((module) => module.ConversationsPage),
);
const ConversationPage = lazySection(() =>
  import('./pages/conversation-page.js').then((module) => module.ConversationPage),
);
/** «Аналитика» (stage 10, part 105): the administrators' only. */
const AnalyticsPage = lazySection(() =>
  import('./pages/analytics-page.js').then((module) => module.AnalyticsPage),
);
/** «Календарь» (stage 10, part 107): the follow-ups of the customers, both roles. */
const CalendarPage = lazySection(() =>
  import('./pages/calendar-page.js').then((module) => module.CalendarPage),
);
/** The CRM on one page (stage 10, part 62): «Клиенты», the home page of the panel. */
const CrmPage = lazySection(() => import('./pages/crm-page.js').then((module) => module.CrmPage));
const AiPromptsPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiPromptsPage),
);
const AiKnowledgePage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiKnowledgePage),
);
const AiHotelsPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiHotelsPage),
);
/** The agency's excursion tours (stage 10, part 97). */
const AiExcursionsPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiExcursionsPage),
);
const AiTestChatPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiTestChatPage),
);
const AiEvalPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiEvalPage),
);
const AiSettingsPage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiSettingsPage),
);
const AiUsagePage = lazySection(() =>
  import('./pages/ai-page.js').then((module) => module.AiUsagePage),
);

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<CrmPage />} />
        {/* The sections the CRM page replaced: their addresses open it (task 11, item 6). */}
        <Route path="deals" element={<OldDeals />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="conversations/:id" element={<ConversationPage />} />
        <Route path="customers" element={<OldCustomers />} />
        <Route path="customers/:id" element={<OldCustomer />} />
        <Route path="leads" element={<OldLeads />} />
        <Route path="leads/:id" element={<OldLead />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="favourites" element={<FavouritesPage />} />
        <Route
          path="analytics"
          element={
            <RequireRole role="admin">
              <AnalyticsPage />
            </RequireRole>
          }
        />
        <Route
          path="ai"
          element={
            <RequireRole role="admin" open={MANAGER_OPEN_PATHS}>
              <Outlet />
            </RequireRole>
          }
        >
          <Route index element={<Navigate to="/ai/prompts" replace />} />
          <Route path="prompts" element={<AiPromptsPage />} />
          <Route path="knowledge" element={<AiKnowledgePage />} />
          <Route path="hotels" element={<AiHotelsPage />} />
          <Route path="excursions" element={<AiExcursionsPage />} />
          <Route path="test-chat" element={<AiTestChatPage />} />
          <Route path="eval" element={<AiEvalPage />} />
          <Route path="settings" element={<AiSettingsPage />} />
          <Route path="usage" element={<AiUsagePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <Outlet />
            </RequireRole>
          }
        >
          <Route index element={<Navigate to="/settings/business" replace />} />
          <Route path=":group" element={<SettingsPage />} />
        </Route>
        <Route
          path="channels"
          element={
            <RequireRole role="admin">
              <ChannelsPage />
            </RequireRole>
          }
        />
        <Route
          path="errors"
          element={
            <RequireRole role="admin">
              <Outlet />
            </RequireRole>
          }
        >
          <Route index element={<Navigate to="/errors/suppliers" replace />} />
          <Route path=":tab" element={<ErrorsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
