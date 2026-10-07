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
import { useCreateManager } from './use-managers.js';

/** Opens an account; the generated password is shown once, right here. */
export function CreateManagerDialog({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const create = useCreateManager();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<ManagerRole>('manager');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; name?: string }>({});
  const [created, setCreated] = useState<CreateManagerResponse>();

  const close = () => {
    setEmail('');
    setName('');
    setRole('manager');
    setFieldErrors({});
    setCreated(undefined);
    create.reset();
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = CreateManagerRequestSchema.safeParse({ email, name, role });
    if (!parsed.success) {
      const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setFieldErrors({
        email: invalid.has('email') ? t('managers.form.invalidEmail') : undefined,
        name: invalid.has('name')
          ? t('managers.form.nameRequired', { max: MANAGER_NAME_MAX_LENGTH })
          : undefined,
      });
      return;
    }
    setFieldErrors({});
    create.mutate(parsed.data, { onSuccess: setCreated });
  };

  const emailTaken = isApiRequestError(create.error, ManagersErrorCode.emailTaken);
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
          password={created.temporaryPassword}
          onDone={close}
        />
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <Stack>
            <TextInput
              label={t('managers.email')}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              error={
                fieldErrors.email ?? (emailTaken ? t('managers.errors.emailTaken') : undefined)
              }
              required
              data-autofocus
            />
            <TextInput
              label={t('managers.name')}
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              error={fieldErrors.name}
              required
            />
            <RolePicker value={role} onChange={setRole} />
            {create.error && !emailTaken && (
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
