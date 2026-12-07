import {
  CreateManagerRequestSchema,
  type CreateManagerResponse,
  MANAGER_NAME_MAX_LENGTH,
  type ManagerRole,
  ManagersErrorCode,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { IssuedPassword } from './issued-password.js';
import { managersErrorMessage } from './managers-error.js';
import { RolePicker } from './role-picker.js';
import { useCreateManager, useManagers } from './use-managers.js';
import { UsernameField, usernameProblem } from './username-field.js';

/** Opens an account; the generated password is shown once, right here. */
export function CreateManagerDialog({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const create = useCreateManager();
  const managers = useManagers();
  const [username, setUsername] = useState('');
  const [usernameChecked, setUsernameChecked] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState<ManagerRole>('manager');
  const [nameError, setNameError] = useState<string>();
  const [created, setCreated] = useState<CreateManagerResponse>();

  const close = () => {
    setUsername('');
    setUsernameChecked(false);
    setName('');
    setRole('manager');
    setNameError(undefined);
    setCreated(undefined);
    create.reset();
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setUsernameChecked(true);
    const parsed = CreateManagerRequestSchema.safeParse({ username, name, role });
    const nameInvalid = !parsed.success && parsed.error.issues.some((i) => i.path[0] === 'name');
    setNameError(
      nameInvalid ? t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH }) : undefined,
    );
    if (!parsed.success || usernameProblem(username, managers.data, undefined, t) !== undefined) {
      return;
    }
    create.mutate(parsed.data, { onSuccess: setCreated });
  };

  const usernameTaken = isApiRequestError(create.error, ManagersErrorCode.usernameTaken);
  // A password shown once, or a request on its way (its answer carries the password), must not
  // be lost to Esc, the close button or a stray click: only «Готово» closes then.
  const locked = created !== undefined || create.isPending;

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={created ? t('managers.issued.title') : t('managers.create.title')}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
    >
      {created ? (
        <IssuedPassword
          name={created.manager.name}
          username={created.manager.username}
          password={created.temporaryPassword}
          onDone={close}
        />
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <Stack>
            <UsernameField
              value={username}
              onChange={(value) => {
                setUsername(value);
                if (usernameTaken) create.reset();
              }}
              accounts={managers.data}
              checked={usernameChecked}
              onBlur={() => setUsernameChecked((was) => was || username.trim() !== '')}
              serverTaken={usernameTaken}
              autoFocus
            />
            <TextInput
              label={t('managers.name')}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              error={nameError}
              required
            />
            <RolePicker value={role} onChange={setRole} />
            {create.error && !usernameTaken && (
              <Alert color="red" role="alert">
                {managersErrorMessage(create.error, t)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={close} disabled={create.isPending}>
                {t('managers.cancel')}
              </Button>
              <Button type="submit" loading={create.isPending}>
                {t('managers.create.submit')}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}
