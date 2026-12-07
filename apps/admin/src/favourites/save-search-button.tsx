import {
  FAVOURITE_NOTE_MAX,
  FAVOURITE_SEARCH_NAME_MAX,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import { Alert, Anchor, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { IconBookmark } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { favouriteErrorText } from './favourite-heart.js';
import { defaultSearchName, paramsLine, paramsOf } from './favourite-words.js';
import { useSaveSearch } from './use-favourites.js';

/**
 * «Сохранить поиск» beside the results (the task 8, point 2): the parameters of the form of the
 * search shown, a name made by itself (the manager may change it), a note, the customer of the page.
 * The results are not kept: the prices age.
 */
export function SaveSearchButton({
  asked,
  customer,
}: {
  asked: SearchPanelRequestInput;
  customer: { id: string; title: string } | undefined;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const params = paramsOf(asked);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const save = useSaveSearch();
  const open = () => {
    save.reset();
    setName(defaultSearchName(params));
    setNote('');
    setOpened(true);
  };
  const submit = () => {
    if (name.trim() === '') return;
    save.mutate({
      name: name.trim(),
      params,
      ...(customer === undefined ? {} : { customerId: customer.id }),
      ...(note.trim() === '' ? {} : { note: note.trim() }),
    });
  };
  return (
    <>
      <Button
        variant="default"
        size="compact-sm"
        leftSection={<IconBookmark size={14} aria-hidden />}
        onClick={open}
      >
        {t('favourites.saveSearch.open')}
      </Button>
      <Modal
        opened={opened}
        onClose={() => setOpened(false)}
        title={t('favourites.saveSearch.title')}
      >
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            {paramsLine(params)}
          </Text>
          {customer !== undefined && (
            <Text size="sm">
              {t('favourites.saveSearch.forCustomer', { name: customer.title })}
            </Text>
          )}
          {save.data === undefined ? (
            <>
              <TextInput
                label={t('favourites.saveSearch.name')}
                value={name}
                maxLength={FAVOURITE_SEARCH_NAME_MAX}
                onChange={(event) => setName(event.currentTarget.value)}
                data-autofocus
              />
              <TextInput
                label={t('favourites.note')}
                placeholder={t('favourites.notePlaceholder')}
                value={note}
                maxLength={FAVOURITE_NOTE_MAX}
                onChange={(event) => setNote(event.currentTarget.value)}
              />
            </>
          ) : (
            <Alert color="green" role="status">
              <Group gap="xs">
                {t('favourites.saveSearch.saved')}
                <Anchor component={Link} to="/favourites?tab=searches">
                  {t('favourites.saveSearch.goTo')}
                </Anchor>
              </Group>
            </Alert>
          )}
          {save.error !== null && (
            <Alert color="red" role="alert">
              {favouriteErrorText(save.error, t)}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setOpened(false)}>
              {save.data === undefined ? t('favourites.cancel') : t('search.window.close')}
            </Button>
            {save.data === undefined && (
              <Button loading={save.isPending} disabled={name.trim() === ''} onClick={submit}>
                {t('favourites.save')}
              </Button>
            )}
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
