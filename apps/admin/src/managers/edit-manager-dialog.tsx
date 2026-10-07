import {
  type Manager,
  MANAGER_NAME_MAX_LENGTH,
  ManagerNameSchema,
  type ManagerRole,
  type UpdateManagerRequest,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { managersErrorMessage } from './managers-error.js';
import { RolePicker } from './role-picker.js';
import { useUpdateManager } from './use-managers.js';

/** Renames an account and changes its role. An administrator cannot change their own role. */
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
  const [name, setName] = useState(manager.name);
  const [role, setRole] = useState<ManagerRole>(manager.role);
  const [nameError, setNameError] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsedName = ManagerNameSchema.safeParse(name);
    if (!parsedName.success) {
      setNameError(t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH }));
      return;
    }
    setNameError(undefined);
    const body: UpdateManagerRequest = {
      ...(parsedName.data !== manager.name ? { name: parsedName.data } : {}),
      ...(role !== manager.role ? { role } : {}),
    };
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    update.mutate({ id: manager.id, body }, { onSuccess: onClose });
  };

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
          <RolePicker
            value={role}
            onChange={setRole}
            disabled={isSelf}
            description={isSelf ? t('managers.edit.ownRole') : undefined}
          />
          {update.error && (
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
