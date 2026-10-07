import type { Manager } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { managersErrorMessage } from './managers-error.js';
import { useUpdateManager } from './use-managers.js';

/** Switching an account off ends its sessions at once, so it is confirmed first. */
export function SwitchOffDialog({ manager, onClose }: { manager: Manager; onClose: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateManager();
  return (
    <Modal opened onClose={onClose} title={t('managers.switchOff.title')}>
      <Stack>
        <Text>{t('managers.switchOff.message', { name: manager.name })}</Text>
        {update.error && (
          <Alert color="red" role="alert">
            {managersErrorMessage(update.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('managers.cancel')}
          </Button>
          <Button
            color="red"
            loading={update.isPending}
            onClick={() =>
              update.mutate({ id: manager.id, body: { active: false } }, { onSuccess: onClose })
            }
          >
            {t('managers.switchOff.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
