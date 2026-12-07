import type { Manager } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { IssuedPassword } from './issued-password.js';
import { managersErrorMessage } from './managers-error.js';
import { useResetManagerPassword } from './use-managers.js';

/** Issues a new password after a confirmation, and shows it once. */
export function ResetPasswordDialog({
  manager,
  onClose,
}: {
  manager: Manager;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const reset = useResetManagerPassword();
  const issued = reset.data?.temporaryPassword;
  // As in CreateManagerDialog: only «Готово» closes once a password is (or is about to be) shown.
  const locked = issued !== undefined || reset.isPending;
  return (
    <Modal
      opened
      onClose={onClose}
      title={issued ? t('managers.issued.title') : t('managers.reset.title')}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
    >
      {issued ? (
        <IssuedPassword
          name={manager.name}
          username={manager.username}
          password={issued}
          onDone={onClose}
        />
      ) : (
        <Stack>
          <Text>{t('managers.reset.message', { name: manager.name })}</Text>
          {reset.error && (
            <Alert color="red" role="alert">
              {managersErrorMessage(reset.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={reset.isPending}>
              {t('managers.cancel')}
            </Button>
            <Button color="red" loading={reset.isPending} onClick={() => reset.mutate(manager.id)}>
              {t('managers.reset.submit')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
