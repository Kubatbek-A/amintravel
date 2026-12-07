import type { Manager } from '@amin/contracts';
import { Alert, Button, Group, Modal, NativeSelect, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAssignees } from '../deals/use-deals.js';
import { managersErrorMessage } from './managers-error.js';
import { useUpdateManager } from './use-managers.js';

/** The choice «nobody» (a value of the select that is no account). */
const NOBODY = 'nobody';

/**
 * Switching an account off ends its sessions at once, so it is confirmed first. Stage 10, part 57
 * (task 10, item 8): the administrator chooses whom the customers of the account go to — another
 * active account, or nobody (the list «Без ответственного»).
 */
export function SwitchOffDialog({ manager, onClose }: { manager: Manager; onClose: () => void }) {
  const { t } = useTranslation();
  const update = useUpdateManager();
  const assignees = useAssignees();
  // '' — not chosen yet: the choice is made on purpose, the button waits for it.
  const [customersTo, setCustomersTo] = useState('');
  const others = (assignees.data?.managers ?? []).filter((person) => person.id !== manager.id);
  return (
    <Modal opened onClose={onClose} title={t('managers.switchOff.title')}>
      <Stack>
        <Text>{t('managers.switchOff.message', { name: manager.name })}</Text>
        <NativeSelect
          label={t('managers.switchOff.customersTo')}
          description={t('managers.switchOff.customersToHint')}
          value={customersTo}
          data={[
            { value: '', label: t('managers.switchOff.choose'), disabled: true },
            { value: NOBODY, label: t('managers.switchOff.nobody') },
            ...others.map((person) => ({ value: person.id, label: person.name })),
          ]}
          onChange={(event) => setCustomersTo(event.currentTarget.value)}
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
          <Button
            color="red"
            loading={update.isPending}
            disabled={customersTo === ''}
            onClick={() =>
              update.mutate(
                {
                  id: manager.id,
                  body: { active: false, customersTo: customersTo === NOBODY ? null : customersTo },
                },
                { onSuccess: onClose },
              )
            }
          >
            {t('managers.switchOff.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
