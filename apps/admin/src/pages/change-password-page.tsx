import { AuthErrorCode, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@amin/contracts';
import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useChangePassword, useCurrentManager, useLogout } from '../auth/session.js';

export function ChangePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useCurrentManager();
  const change = useChangePassword();
  const logout = useLogout();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [currentError, setCurrentError] = useState<string>();
  const [nextError, setNextError] = useState<string>();
  const [confirmError, setConfirmError] = useState<string>();
  const [done, setDone] = useState(false);

  const limits = { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH };
  const forced = me.data?.mustChangePassword === true;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    setCurrentError(current === '' ? t('changePassword.currentRequired') : undefined);
    const tooShort = next.length < PASSWORD_MIN_LENGTH;
    const tooLong = next.length > PASSWORD_MAX_LENGTH;
    setNextError(
      tooShort
        ? t('changePassword.tooShort', limits)
        : tooLong
          ? t('changePassword.tooLong', limits)
          : undefined,
    );
    setConfirmError(next !== confirm ? t('changePassword.mismatch') : undefined);
    if (tooShort || tooLong || next !== confirm || current === '') return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent('');
          setNext('');
          setConfirm('');
          setDone(true);
          if (forced) void navigate('/', { replace: true });
        },
      },
    );
  };

  const failure = change.error;
  const failureText = isApiRequestError(failure, AuthErrorCode.invalidCurrentPassword)
    ? t('changePassword.invalidCurrent')
    : isApiRequestError(failure, AuthErrorCode.passwordUnchanged)
      ? t('changePassword.unchanged')
      : failure
        ? errorMessage(failure, t)
        : undefined;

  return (
    <Center mih={forced ? '100vh' : undefined} py="xl" px="md">
      <Paper withBorder p="xl" w="100%" maw={420} component="form" onSubmit={onSubmit} noValidate>
        <Stack>
          <Title order={2}>{t('changePassword.title')}</Title>
          {forced && <Text>{t('changePassword.required')}</Text>}
          {done && !forced && (
            <Alert color="green" role="status">
              {t('changePassword.done')}
            </Alert>
          )}
          {failureText && (
            <Alert color="red" role="alert">
              {failureText}
            </Alert>
          )}
          <PasswordInput
            label={t('changePassword.current')}
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.currentTarget.value)}
            error={currentError}
            required
          />
          <PasswordInput
            label={t('changePassword.new')}
            description={t('changePassword.hint', limits)}
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.currentTarget.value)}
            error={nextError}
            required
          />
          <PasswordInput
            label={t('changePassword.confirm')}
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.currentTarget.value)}
            error={confirmError}
            required
          />
          <Button type="submit" loading={change.isPending}>
            {t('changePassword.submit')}
          </Button>
          {forced && (
            // Leaving without changing the password is allowed: the server lets sign-out through.
            <Button variant="subtle" onClick={() => logout.mutate()} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          )}
          {logout.isError && (
            <Alert color="red" role="alert">
              {t('layout.logoutFailed')}
            </Alert>
          )}
        </Stack>
      </Paper>
    </Center>
  );
}
