import { Avatar, Group, Menu, Stack, Switch, Text, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconKey, IconLogout } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useSoundSetting } from '../realtime/sound.js';

/** Two letters of a name for the avatar. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * The account in the header (stage 9, part 2): the name and the role; its menu holds the chime of
 * the notifications, the change of the password and the sign-out — not the side menu.
 */
export function AccountMenu({ logout }: { logout: ReturnType<typeof useLogout> }) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const sound = useSoundSetting();
  if (!me.data) return null;
  return (
    <Menu position="bottom-end" width={260} closeOnItemClick={false}>
      <Menu.Target>
        <UnstyledButton aria-label={t('ui.account.open')} px={6} py={4} style={{ borderRadius: 8 }}>
          <Group gap="xs" wrap="nowrap">
            <Avatar size={32} radius="xl" color="blue">
              {initials(me.data.name)}
            </Avatar>
            <Stack gap={0} visibleFrom="sm">
              <Text size="sm" fw={500} lh={1.2} truncate maw={180}>
                {me.data.name}
              </Text>
              <Text size="xs" c="dimmed" lh={1.2}>
                {t(`roles.${me.data.role}`)}
              </Text>
            </Stack>
            <IconChevronDown size={14} aria-hidden />
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label hiddenFrom="sm">
          {me.data.name} · {t(`roles.${me.data.role}`)}
        </Menu.Label>
        <Menu.Item component="div" closeMenuOnClick={false}>
          <Switch
            label={t('ui.account.sound')}
            description={t('ui.account.soundHint')}
            checked={sound.on}
            onChange={sound.toggle}
          />
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item
          component={Link}
          to="/change-password"
          leftSection={<IconKey size={16} aria-hidden />}
        >
          {t('ui.account.changePassword')}
        </Menu.Item>
        <Menu.Item
          color="red"
          leftSection={<IconLogout size={16} aria-hidden />}
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
        >
          {t('ui.account.logout')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
