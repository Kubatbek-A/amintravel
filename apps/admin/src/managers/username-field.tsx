import {
  type Manager,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  UsernameSchema,
} from '@amin/contracts';
import { TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

/**
 * What is wrong with a username, checked in the form at once: against the rule, and against the
 * accounts of the list already loaded (another account with the name in any case). The server
 * checks again: a name taken in between comes back as MANAGER_USERNAME_TAKEN.
 */
export function usernameProblem(
  value: string,
  accounts: readonly Manager[] | undefined,
  ownId: string | undefined,
  t: TFunction,
): string | undefined {
  const parsed = UsernameSchema.safeParse(value);
  if (!parsed.success) {
    return t('managers.form.usernameRule', { min: USERNAME_MIN_LENGTH, max: USERNAME_MAX_LENGTH });
  }
  const taken = accounts?.some(
    (account) => account.id !== ownId && account.username === parsed.data,
  );
  return taken ? t('managers.errors.usernameTaken') : undefined;
}

/**
 * The «Имя пользователя» field. A name already taken shows as soon as it is typed; the rule of the
 * characters — once the field is left or the form sent (`checked`), not at the first letter.
 */
export function UsernameField({
  value,
  onChange,
  accounts,
  ownId,
  checked,
  onBlur,
  serverTaken,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  accounts: readonly Manager[] | undefined;
  ownId?: string;
  /** True once the field was left or the form sent: the rule shows from then on. */
  checked: boolean;
  onBlur: () => void;
  /** The server answered MANAGER_USERNAME_TAKEN for this very value. */
  serverTaken: boolean;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const problem = usernameProblem(value, accounts, ownId, t);
  const takenText = t('managers.errors.usernameTaken');
  const shown =
    problem === takenText || (checked && problem !== undefined)
      ? problem
      : serverTaken
        ? takenText
        : undefined;
  return (
    <TextInput
      label={t('managers.username')}
      description={t('managers.form.usernameHint')}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      onBlur={onBlur}
      error={shown}
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      required
      data-autofocus={autoFocus || undefined}
    />
  );
}
