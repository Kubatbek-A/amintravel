import { AuthErrorCode, LoginRequestSchema, PASSWORD_MAX_LENGTH } from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Paper,
  PasswordInput,
  Stack,
  TextInput,
  Title,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage, retryMinutes } from '../api/error-message.js';
import { useCurrentManager, useLogin } from '../auth/session.js';

/** Where to go after signing in: the page that sent the manager here, never another site. */
function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const me = useCurrentManager();
  const login = useLogin();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({});

  if (me.data) return <Navigate to={returnPath(location.state)} replace />;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = LoginRequestSchema.safeParse({ username, password });
    if (!parsed.success) {
      const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setFieldErrors({
        username: invalid.has('username') ? t('login.usernameRequired') : undefined,
        password: !invalid.has('password')
          ? undefined
          : password.length > PASSWORD_MAX_LENGTH
            ? t('login.passwordTooLong', { max: PASSWORD_MAX_LENGTH })
            : t('login.passwordRequired'),
      });
      return;
    }
    setFieldErrors({});
    login.mutate(parsed.data, {
      onSuccess: ({ manager }) => {
        void navigate(
          manager.mustChangePassword ? '/change-password' : returnPath(location.state),
          {
            replace: true,
          },
        );
      },
    });
  };

  const failure = login.error;
  const failureText = isApiRequestError(failure, AuthErrorCode.invalidCredentials)
    ? t('login.invalidCredentials')
    : isApiRequestError(failure, AuthErrorCode.tooManyAttempts)
      ? t('login.tooManyAttempts', { minutes: retryMinutes(failure.retryAfterSeconds) })
      : failure
        ? errorMessage(failure, t)
        : undefined;

  return (
    <Center mih="100vh" px="md">
      <Paper withBorder p="xl" w="100%" maw={380} component="form" onSubmit={onSubmit} noValidate>
        <Stack>
          <Title order={2}>{t('login.title')}</Title>
          {failureText && (
            <Alert color="red" role="alert">
              {failureText}
            </Alert>
          )}
          <TextInput
            label={t('login.username')}
            description={t('login.usernameHint')}
            inputWrapperOrder={['label', 'input', 'description', 'error']}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.currentTarget.value)}
            error={fieldErrors.username}
            required
          />
          <PasswordInput
            label={t('login.password')}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
            error={fieldErrors.password}
            required
          />
          <Button type="submit" loading={login.isPending}>
            {t('login.submit')}
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
