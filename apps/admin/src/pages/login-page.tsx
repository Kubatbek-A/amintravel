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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  if (me.data) return <Navigate to={returnPath(location.state)} replace />;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setFieldErrors({
        email: invalid.has('email') ? t('login.invalidEmail') : undefined,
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
            label={t('login.email')}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.currentTarget.value)}
            error={fieldErrors.email}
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
