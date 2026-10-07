import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { ManagersPage } from './pages/managers-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { SettingsPage } from './pages/settings-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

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
        <Route index element={<HomePage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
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
