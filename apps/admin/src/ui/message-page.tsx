import { Button, Center, Paper, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/**
 * «Нет доступа», «Не найдено»: a card in the middle of the page area with one way out, home — the
 * same card, title and margins as the sign-in and the change of the password.
 */
export function MessagePage({ title, text }: { title: string; text?: string }) {
  const { t } = useTranslation();
  return (
    <Center py={64} px="md">
      <Paper withBorder p="xl" w="100%" maw={420}>
        <Stack gap="md">
          <Title order={2}>{title}</Title>
          {text !== undefined && <Text c="dimmed">{text}</Text>}
          <Button component={Link} to="/" fullWidth>
            {t('errors.toHome')}
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
