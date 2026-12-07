import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
} from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { bishkekDate } from '../search/search-form-values.js';
import { Page } from '../ui/page.js';
import { ConfirmRemove, favouriteCustomerName, SearchRow, TourCard } from './favourite-cards.js';
import { shownSearches, shownTours } from './favourite-words.js';
import { SavedTourModal } from './saved-tour-window.js';
import {
  useFavouriteSearches,
  useFavouriteTours,
  useRemovePassedSearches,
  useRemovePassedTours,
} from './use-favourites.js';

type Tab = 'tours' | 'searches';

/**
 * «Избранное» (stage 10, part 63 — the task 8, point 6): the manager's own saved tours and searches,
 * two tabs with their counts; the search by the hotel, the name of the search and the customer;
 * the filter by a customer; the newest first, the tours whose departure passed at the bottom;
 * «Удалить все с прошедшей датой». The tab is in the address (`?tab=searches`).
 */
export function FavouritesPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'searches' ? 'searches' : 'tours';
  const [words, setWords] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [opened, setOpened] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const tours = useFavouriteTours();
  const searches = useFavouriteSearches();
  const passedTours = useRemovePassedTours();
  const passedSearches = useRemovePassedSearches();
  const removePassed = tab === 'tours' ? passedTours : passedSearches;
  const today = bishkekDate(0);

  const tourList = tours.data?.tours ?? [];
  const searchList = searches.data?.searches ?? [];
  const customers = new Map<string, string>();
  for (const one of [...tourList, ...searchList]) {
    if (one.customer !== null)
      customers.set(one.customer.id, favouriteCustomerName(one.customer, t));
  }
  const toursShown = shownTours(tourList, today, words, customerId, (tour) =>
    favouriteCustomerName(tour.customer, t),
  );
  const searchesShown = shownSearches(searchList, words, customerId, (search) =>
    favouriteCustomerName(search.customer, t),
  );
  const current = tab === 'tours' ? tours : searches;

  return (
    <Page title={t('favourites.title')} description={t('favourites.intro')}>
      <Tabs
        value={tab}
        onChange={(value) =>
          setParams((now) => {
            const next = new URLSearchParams(now);
            if (value === 'searches') next.set('tab', 'searches');
            else next.delete('tab');
            return next;
          })
        }
      >
        <Tabs.List>
          <Tabs.Tab value="tours">
            {t('favourites.tabs.tours', { count: tourList.length })}
          </Tabs.Tab>
          <Tabs.Tab value="searches">
            {t('favourites.tabs.searches', { count: searchList.length })}
          </Tabs.Tab>
        </Tabs.List>
      </Tabs>
      <Group gap="sm" align="flex-end" wrap="wrap">
        <TextInput
          label={t('favourites.filterWords')}
          placeholder={t('favourites.filterWordsPlaceholder')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={words}
          onChange={(event) => setWords(event.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Select
          label={t('favourites.filterCustomer')}
          placeholder={t('favourites.anyCustomer')}
          data={[...customers].map(([value, label]) => ({ value, label }))}
          value={customerId}
          onChange={setCustomerId}
          clearable
          searchable
          style={{ flex: '1 1 200px' }}
        />
        <Button variant="subtle" color="red" onClick={() => setConfirming(true)}>
          {t('favourites.removePassed')}
        </Button>
      </Group>
      {removePassed.data !== undefined && (
        <Text size="sm" c="dimmed" role="status">
          {t('favourites.removedPassed', { count: removePassed.data.removed })}
        </Text>
      )}
      {current.isError ? (
        <Alert color="red" role="alert">
          {errorMessage(current.error, t)}
        </Alert>
      ) : current.isPending ? (
        <Center p="xl">
          <Loader size="sm" aria-label={t('app.loading')} />
        </Center>
      ) : tab === 'tours' ? (
        tourList.length === 0 ? (
          <Text c="dimmed">{t('favourites.toursEmpty')}</Text>
        ) : toursShown.length === 0 ? (
          <Text c="dimmed">{t('favourites.nothingFound')}</Text>
        ) : (
          <Stack
            gap="sm"
            component="ul"
            p={0}
            m={0}
            aria-label={t('favourites.tabs.tours', { count: toursShown.length })}
          >
            {toursShown.map((tour) => (
              <TourCard key={tour.id} tour={tour} onOpen={setOpened} />
            ))}
          </Stack>
        )
      ) : searchList.length === 0 ? (
        <Text c="dimmed">{t('favourites.searchesEmpty')}</Text>
      ) : searchesShown.length === 0 ? (
        <Text c="dimmed">{t('favourites.nothingFound')}</Text>
      ) : (
        <Stack
          gap="sm"
          component="ul"
          p={0}
          m={0}
          aria-label={t('favourites.tabs.searches', { count: searchesShown.length })}
        >
          {searchesShown.map((search) => (
            <SearchRow key={search.id} search={search} />
          ))}
        </Stack>
      )}
      <ConfirmRemove
        name={t('favourites.removePassed')}
        opened={confirming}
        pending={removePassed.isPending}
        error={removePassed.error}
        onClose={() => setConfirming(false)}
        onConfirm={() => removePassed.mutate(undefined, { onSuccess: () => setConfirming(false) })}
      />
      <SavedTourModal tourId={opened} onClose={() => setOpened(undefined)} />
    </Page>
  );
}
