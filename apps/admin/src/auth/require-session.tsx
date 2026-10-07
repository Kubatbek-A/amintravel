import { Alert, Button, Center, Loader, Stack } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager, wasSignedOutOnPurpose } from './session.js';

export interface RequireSessionProps {
  children: ReactNode;
  /** The page stays open while the issued password still has to be replaced. */
  allowPasswordChangeRequired?: boolean;
}

/**
 * Shows the page only to a signed-in manager: anyone else goes to the sign-in form (and comes
 * back here after it), and a manager with an issued password goes to the password form first.
 */
export function RequireSession({
  children,
  allowPasswordChangeRequired = false,
}: RequireSessionProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const me = useCurrentManager();
  const client = useQueryClient();

  // Only a session that was never loaded blocks the page. A background check that fails (laptop
  // waking up, a deploy answering 502) keeps the last known manager and the page with its forms.
  if (me.data === undefined && !me.isError) {
    return (
      <Center h="100vh">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (me.data === undefined) {
    return (
      <Center h="100vh">
        <Stack align="center">
          <Alert color="red">{errorMessage(me.error, t)}</Alert>
          <Button onClick={() => void me.refetch()}>{t('errors.retry')}</Button>
        </Stack>
      </Center>
    );
  }
  if (me.data === null) {
    return (
      <Navigate
        to="/login"
        replace
        // After a sign-out on purpose, whoever signs in next starts at home, even when this page
        // renders once more at its old address before the router reaches the sign-in form.
        state={
          wasSignedOutOnPurpose(client)
            ? undefined
            : { from: location.pathname + location.search + location.hash }
        }
      />
    );
  }
  if (me.data.mustChangePassword && !allowPasswordChangeRequired) {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}
