import {
  type Manager,
  MANAGER_NAME_MAX_LENGTH,
  ManagerNameSchema,
  type ManagerRole,
  ManagersErrorCode,
  type UpdateManagerRequest,
  UsernameSchema,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { managersErrorMessage } from './managers-error.js';
import { RolePicker } from './role-picker.js';
import { useManagers, useUpdateManager } from './use-managers.js';
import { UsernameField, usernameProblem } from './username-field.js';

/**
 * Renames an account (the name and the username) and changes its role. An administrator cannot
 * change their own role. A new username is for the next sign-in: the manager stays signed in.
 */
export function EditManagerDialog({
  manager,
  isSelf,
  onClose,
}: {
  manager: Manager;
  isSelf: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateManager();
  const managers = useManagers();
  const [username, setUsername] = useState(manager.username);
  const [usernameChecked, setUsernameChecked] = useState(false);
  const [name, setName] = useState(manager.name);
  const [role, setRole] = useState<ManagerRole>(manager.role);
  const [nameError, setNameError] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setUsernameChecked(true);
    const parsedName = ManagerNameSchema.safeParse(name);
    setNameError(
      parsedName.success
        ? undefined
        : t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH }),
    );
    const parsedUsername = UsernameSchema.safeParse(username);
    if (
      !parsedName.success ||
      !parsedUsername.success ||
      usernameProblem(username, managers.data, manager.id, t) !== undefined
    ) {
      return;
    }
    const body: UpdateManagerRequest = {
      ...(parsedUsername.data !== manager.username ? { username: parsedUsername.data } : {}),
      ...(parsedName.data !== manager.name ? { name: parsedName.data } : {}),
      ...(role !== manager.role ? { role } : {}),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    update.mutate({ id: manager.id, body }, { onSuccess: onClose });
  };

  const usernameTaken = isApiRequestError(update.error, ManagersErrorCode.usernameTaken);

  return (
    <Modal opened onClose={onClose} title={t('managers.edit.title')}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('managers.name')}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            error={nameError}
            required
            data-autofocus
          />
          <UsernameField
            value={username}
            onChange={(value) => {
              setUsername(value);
              if (usernameTaken) update.reset();
            }}
            accounts={managers.data}
            ownId={manager.id}
            checked={usernameChecked}
            onBlur={() => setUsernameChecked((was) => was || username.trim() !== '')}
            serverTaken={usernameTaken}
          />
          <RolePicker
            value={role}
            onChange={setRole}
            disabled={isSelf}
            description={isSelf ? t('managers.edit.ownRole') : undefined}
          />
          {update.error && !usernameTaken && (
            <Alert color="red" role="alert">
              {managersErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('managers.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('managers.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
