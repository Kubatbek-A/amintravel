import { Alert, Button, CopyButton, Group, Stack, Text, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/**
 * A password the server has just issued. It exists only in this response: once the dialog closes,
 * nobody can see it again (a new one can be issued).
 */
export function IssuedPassword({
  name,
  password,
  onDone,
}: {
  name: string;
  password: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Stack>
      <Text>{t('managers.issued.intro', { name })}</Text>
      <Group gap="xs" wrap="nowrap" align="flex-end">
        <TextInput
          label={t('managers.issued.password')}
          value={password}
          readOnly
          flex={1}
          styles={{ input: { fontFamily: 'monospace' } }}
          onFocus={(event) => event.currentTarget.select()}
        />
        <CopyButton value={password}>
          {({ copied, copy }) => (
            <Button variant="light" size="xs" onClick={copy}>
              {copied ? t('managers.issued.copied') : t('managers.issued.copy')}
            </Button>
          )}
        </CopyButton>
      </Group>
      <Alert color="yellow">{t('managers.issued.once')}</Alert>
      <Group justify="flex-end">
        <Button onClick={onDone}>{t('managers.issued.done')}</Button>
      </Group>
    </Stack>
  );
}
