import { Button, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

export function ForbiddenPage() {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Title order={2}>{t('errors.forbidden')}</Title>
      <Text>{t('errors.forbiddenHint')}</Text>
      <Button component={Link} to="/">
        {t('errors.toHome')}
      </Button>
    </Stack>
  );
}
