import { Alert, Anchor, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { bishkekDate } from '../search/search-form-values.js';
import { TourCard } from './favourite-cards.js';
import { paramsLine, shownSearches, shownTours } from './favourite-words.js';
import { SavedTourModal } from './saved-tour-window.js';
import { useFavouriteSearches, useFavouriteTours } from './use-favourites.js';

/**
 * «Избранные туры» of the card of a customer (the task 8, point 8): the tours and the searches the
 * signed-in manager saved for this customer — theirs only, as everywhere in «Избранное». A block on
 * its own with one property: the coordinator puts it on the tab «Тур и заявки» of the card.
 */
export function CustomerFavourites({ customerId }: { customerId: string }) {
  const { t } = useTranslation();
  const tours = useFavouriteTours(customerId);
  const searches = useFavouriteSearches(customerId);
  const [opened, setOpened] = useState<string>();
  const today = bishkekDate(0);
  const tourList = shownTours(tours.data?.tours ?? [], today, '', null, () => '');
  const searchList = shownSearches(searches.data?.searches ?? [], '', null, () => '');
  const error = tours.error ?? searches.error;
  return (
    <Paper withBorder p="sm" component="section" aria-label={t('favourites.customerBlock.title')}>
      <Stack gap="sm">
        <Group justify="space-between" gap="xs">
          <Title order={4}>{t('favourites.customerBlock.title')}</Title>
          <Anchor component={Link} to="/favourites" size="sm">
            {t('favourites.customerBlock.all')}
          </Anchor>
        </Group>
        {error !== null && (
          <Alert color="red" role="alert">
            {errorMessage(error, t)}
          </Alert>
        )}
        {tours.data !== undefined && tourList.length === 0 && searchList.length === 0 && (
          <Text size="sm" c="dimmed">
            {t('favourites.customerBlock.empty')}
          </Text>
        )}
        {tourList.length > 0 && (
          <Stack gap="xs" component="ul" p={0} m={0}>
            {tourList.map((tour) => (
              <TourCard key={tour.id} tour={tour} onOpen={setOpened} />
            ))}
          </Stack>
        )}
        {searchList.length > 0 && (
          <Stack gap={4}>
            <Text size="sm" fw={600}>
              {t('favourites.customerBlock.searches')}
            </Text>
            {searchList.map((search) => (
              <Group key={search.id} gap="xs" wrap="nowrap" justify="space-between">
                <Stack gap={0} style={{ minWidth: 0 }}>
                  <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                    {search.name}
                  </Text>
                  <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                    {paramsLine(search.params)}
                  </Text>
                </Stack>
                <Button
                  size="compact-sm"
                  variant="light"
                  component={Link}
                  to={`/search?saved=${search.id}&customer=${customerId}`}
                >
                  {t('favourites.open')}
                </Button>
              </Group>
            ))}
          </Stack>
        )}
      </Stack>
      <SavedTourModal tourId={opened} onClose={() => setOpened(undefined)} />
    </Paper>
  );
}
