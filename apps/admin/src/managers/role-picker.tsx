import type { ManagerRole } from '@amin/contracts';
import { Group, Radio } from '@mantine/core';
import { useTranslation } from 'react-i18next';

export function RolePicker({
  value,
  onChange,
  disabled,
  description,
}: {
  value: ManagerRole;
  onChange: (role: ManagerRole) => void;
  disabled?: boolean;
  description?: string;
}) {
  const { t } = useTranslation();
  return (
    <Radio.Group
      label={t('managers.role')}
      description={description}
      value={value}
      onChange={onChange}
    >
      <Group mt="xs">
        <Radio value="manager" label={t('roles.manager')} disabled={disabled} />
        <Radio value="admin" label={t('roles.admin')} disabled={disabled} />
      </Group>
    </Radio.Group>
  );
}
