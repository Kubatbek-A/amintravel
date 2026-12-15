import {
  Alert,
  AppShell,
  Badge,
  Box,
  Burger,
  Center,
  Group,
  Loader,
  NavLink,
  ScrollArea,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink as RouterNavLink, Outlet } from 'react-router';
import { AiAlerts } from '../alerts/ai-alerts.js';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { SystemAlerts } from '../alerts/system-alerts.js';
import { useUnheldCustomers } from '../customers/unheld-customers.js';
import { crmAddressOf } from '../crm/crm-address.js';
import { useCrmCounts } from '../crm/use-crm.js';
import { useFollowUpCounts } from '../follow-ups/use-follow-ups.js';

/**
 * The CRM page as it opens: «Нужно действие», no filter — everybody's cases for an administrator
 * (stage 10, part 103).
 */
const DEFAULT_CRM = crmAddressOf(new URLSearchParams());
const ADMIN_CRM = crmAddressOf(new URLSearchParams(), 'all');
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useUnreadConversations } from '../conversations/use-conversations.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { AccountMenu } from './account-menu.js';
import { AlertArea } from './alert-area.js';
import { navFor } from './nav.js';
import { SectionBoundary } from './section-boundary.js';

/** The height of the header; the page area is the rest of the window. */
const HEADER = 56;
/** The width of the menu on a wide window; under `sm` it slides out (the burger). */
const NAVBAR = 220;

/**
 * The frame of every signed-in page (stage 9, part 2): the header with the account menu, the menu
 * on the left in three groups (layout/nav.ts), and in the middle a column as high as the window —
 * the alerts on top, which do not scroll, and under them the page area, the only part of an
 * ordinary page that scrolls (`data-scroll="page"`). The document itself never scrolls. A page that
 * divides the height itself (a conversation, the test chat) fills the area instead (ui/page.tsx).
 * It keeps the live updates of the tab open (useRealtime) and says when they are lost; «Диалоги»
 * carries how many conversations are unread.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  // A manager who may use the panel: the live updates, and the count of the unread conversations.
  const active = me.data !== undefined && me.data !== null && !me.data.mustChangePassword;
  const live = useRealtime(active);
  const unread = useUnreadConversations(active);
  const unheld = useUnheldCustomers(active).data?.count ?? 0;
  // «Нужно действие» of this manager (stage 10, part 62): the count of its tab without filters, as
  // the CRM page reads it (one request, the same cache).
  const action =
    useCrmCounts(me.data?.role === 'admin' ? ADMIN_CRM : DEFAULT_CRM, active).data?.tabs.action ??
    0;
  // «Календарь» (stage 10, part 107): today's and the overdue follow-ups of the default scope.
  const followUps = useFollowUpCounts(
    me.data?.role === 'admin' ? 'all' : 'mine_or_none',
    active,
  ).data;
  const calendar = (followUps?.today ?? 0) + (followUps?.overdue ?? 0);
  const groups = navFor(me.data?.role);

  return (
    <AppShell
      header={{ height: HEADER }}
      navbar={{ width: NAVBAR, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding={0}
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3} fz={20}>
              <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
                {t('app.name')}
              </Link>
            </Title>
          </Group>
          <Group gap="sm" wrap="nowrap">
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            <AccountMenu logout={logout} />
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar aria-label={t('layout.menu')}>
        <ScrollArea type="auto" px="xs" py="xs" style={{ flex: 1 }}>
          {groups.map((group, index) => (
            <Box key={group.key} mt={index === 0 ? 0 : 'sm'}>
              {groups.length > 1 && (
                <Text
                  size="xs"
                  fw={700}
                  c="dimmed"
                  tt="uppercase"
                  px="sm"
                  mb={4}
                  style={{ letterSpacing: 0.4 }}
                >
                  {t(`ui.nav.groups.${group.key}`)}
                </Text>
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  component={RouterNavLink}
                  to={item.to}
                  end={item.end ?? false}
                  label={t(`ui.nav.${item.label}`)}
                  leftSection={<item.icon size={18} stroke={1.6} aria-hidden />}
                  py={5}
                  style={{ borderRadius: 6 }}
                  rightSection={
                    item.badge === 'action' && (action > 0 || unheld > 0) ? (
                      <Group gap={4} wrap="nowrap">
                        {action > 0 && (
                          <Badge
                            size="sm"
                            circle={action < 10}
                            color="red"
                            aria-label={t('layout.action', { count: action })}
                          >
                            {action > 99 ? '99+' : action}
                          </Badge>
                        )}
                        {unheld > 0 && (
                          <Badge
                            size="sm"
                            circle={unheld < 10}
                            color="orange"
                            aria-label={t('layout.unheld', { count: unheld })}
                          >
                            {unheld > 99 ? '99+' : unheld}
                          </Badge>
                        )}
                      </Group>
                    ) : item.badge === 'calendar' && calendar > 0 ? (
                      <Badge
                        size="sm"
                        circle={calendar < 10}
                        color="red"
                        aria-label={t('layout.calendar', { count: calendar })}
                      >
                        {calendar > 99 ? '99+' : calendar}
                      </Badge>
                    ) : item.badge === 'unread' && unread > 0 ? (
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
            </Box>
          ))}
        </ScrollArea>
      </AppShell.Navbar>
      <AppShell.Main
        style={{
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <AlertArea>
          <ChannelAlerts />
          <SystemAlerts />
          <AiAlerts />
          {logout.isError && (
            <Alert color="red" role="alert" data-alert-item py={6} mb={6}>
              {t('layout.logoutFailed')}
            </Alert>
          )}
        </AlertArea>
        {/*
          `position: relative`: what is placed absolutely inside a page (a hidden label of a column)
          stays inside this area instead of stretching the document.
        */}
        <Box
          data-scroll="page"
          pos="relative"
          style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}
        >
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
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}
