import type { FavouriteTourView, PanelHotel, RecheckResponse } from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  CloseButton,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { OfferCard, type TourContext } from '../search/offer-details.js';
import { OfferSourceContext, type OfferSource } from '../search/offer-source.js';
import { bishkekDate } from '../search/search-form-values.js';
import { SEARCH_LOOK } from '../theme.js';
import { similarForm } from './favourite-words.js';
import { useFavouriteTour } from './use-favourites.js';

/** What the search page takes from «Искать похожие»: the form to fill (router state). */
export interface SearchPageState {
  form?: ReturnType<typeof similarForm>;
}

/** The hotel of a saved tour as the window shows its head: what the snapshot keeps of it. */
function hotelOf(tour: FavouriteTourView): PanelHotel {
  return {
    key: '',
    name: tour.offer.hotel,
    stars: tour.offer.stars,
    category: tour.offer.category,
    resort: tour.offer.resort,
    rating: null,
    reviews: null,
    photos: tour.photo === null ? [] : [tour.photo],
    description: null,
    agency: null,
    beachLine: tour.beachLine === null ? null : Math.min(3, Math.max(1, tour.beachLine)),
  };
}

/**
 * A saved tour in the window of a tour (the task 8, point 5): the same window as on the search page,
 * its requests by the saved tour (the live offer, or the snapshot when its search is gone), with
 * «сохранено <дата>, цена на тот момент» above; a recheck that finds no tour — «Искать похожие».
 */
export function SavedTourView({ tour }: { tour: FavouriteTourView }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [recheck, setRecheck] = useState<RecheckResponse>();
  const source = useMemo<OfferSource>(
    () => ({ base: 'favourites/tours', id: tour.id, onRecheck: setRecheck }),
    [tour.id],
  );
  const context: TourContext = {
    ...(tour.query === null
      ? {}
      : { query: { departure: tour.query.departure, country: tour.query.country } }),
    hotel: hotelOf(tour),
    charges: tour.charges,
    ...(tour.flightKind === null ? {} : { flightKind: tour.flightKind }),
    lead: {
      ...(tour.customer === null
        ? {}
        : {
            customer: {
              id: tour.customer.id,
              title: customerTitle(tour.customer, t),
              openDealId: null,
            },
          }),
    },
  };
  const similar = () => {
    const state: SearchPageState = { form: similarForm(tour, bishkekDate(0)) };
    void navigate(tour.customer === null ? '/search' : `/search?customer=${tour.customer.id}`, {
      state,
    });
  };
  return (
    <Stack gap="sm">
      <Alert color="gray" variant="light" p="xs">
        <Stack gap={2}>
          <Text size="sm">
            {t('favourites.window.saved', { date: formatDateTime(tour.savedAt) })}
          </Text>
          {!tour.live && (
            <Text size="xs" c="dimmed">
              {t('favourites.window.snapshot')}
            </Text>
          )}
          {tour.note !== '' && (
            <Text size="sm" fs="italic">
              {tour.note}
            </Text>
          )}
        </Stack>
      </Alert>
      {recheck?.status === 'unavailable' && (
        <Alert color="red" role="status" p="xs">
          <Group justify="space-between" gap="xs">
            <Text size="sm">{t('favourites.window.gone')}</Text>
            <Button
              size="compact-sm"
              leftSection={<IconSearch size={14} aria-hidden />}
              onClick={similar}
            >
              {t('favourites.window.similar')}
            </Button>
          </Group>
        </Alert>
      )}
      <OfferSourceContext.Provider value={source}>
        <OfferCard offer={tour.offer} context={context} />
      </OfferSourceContext.Provider>
    </Stack>
  );
}

/** The window of the saved tour `tourId`; none — closed. On a phone — the whole screen. */
export function SavedTourModal({
  tourId,
  onClose,
}: {
  tourId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const tour = useFavouriteTour(tourId);
  return (
    <Modal.Root
      opened={tourId !== undefined}
      onClose={onClose}
      size={SEARCH_LOOK.windowWidth}
      fullScreen={phone}
      centered={!phone}
      returnFocus
    >
      <Modal.Overlay />
      <Modal.Content aria-label={t('search.card.title')}>
        <Modal.Header py="xs" mih={0}>
          <Group justify="space-between" w="100%" gap="xs" wrap="nowrap">
            <Modal.Title>
              <Text {...SEARCH_LOOK.text.caption}>{t('search.card.title')}</Text>
            </Modal.Title>
            <CloseButton aria-label={t('search.window.close')} onClick={onClose} />
          </Group>
        </Modal.Header>
        <Modal.Body>
          {tour.data !== undefined && tour.data.id === tourId ? (
            <SavedTourView key={tour.data.id} tour={tour.data} />
          ) : tour.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(tour.error, t)}
            </Alert>
          ) : (
            <Center p="xl">
              <Loader size="sm" aria-label={t('app.loading')} />
            </Center>
          )}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}
