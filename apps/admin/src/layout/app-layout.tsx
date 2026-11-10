import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { AiAlerts } from '../alerts/ai-alerts.js';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { SystemAlerts } from '../alerts/system-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useUnreadConversations } from '../conversations/use-conversations.js';
import { useSoundSetting } from '../realtime/sound.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels (and of the AI, for an administrator) and the page — or a loader while a section
 * loaded on demand arrives, or a message if it fails — in the middle. It keeps the live updates of the tab open (useRealtime) for a manager
 * who may use the panel, and says when they are lost; the switch of its chime is in the header.
 * «Диалоги» in the menu carries how many conversations are unread (stage 5, part 6c).
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  const sound = useSoundSetting();
  // A manager who may use the panel: the live updates, and the count of the unread conversations.
  const active = me.data !== undefined && me.data !== null && !me.data.mustChangePassword;
  const live = useRealtime(active);
  const unread = useUnreadConversations(active);

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/deals', label: t('layout.deals'), end: false },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/leads', label: t('layout.leads'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/ai', label: t('layout.ai'), end: false },
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            <Button
              variant="subtle"
              size="xs"
              aria-pressed={sound.on}
              title={t('layout.soundHint')}
              onClick={sound.toggle}
            >
              {sound.on ? t('layout.soundOn') : t('layout.soundOff')}
            </Button>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            rightSection={
              item.to === '/conversations' && unread > 0 ? (
                <Badge
                  size="sm"
                  circle={unread < 10}
                  color="red"
                  aria-label={t('layout.unread', { count: unread })}
                >
                  {unread > 99 ? '99+' : unread}
                </Badge>
              ) : undefined
            }
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        <SystemAlerts />
        <AiAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
