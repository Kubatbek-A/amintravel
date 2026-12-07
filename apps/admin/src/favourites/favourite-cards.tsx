import {
  FAVOURITE_NOTE_MAX,
  FAVOURITE_SEARCH_NAME_MAX,
  type FavouriteCustomer,
  type FavouriteSearchView,
  type FavouriteTourView,
  type RecheckResponse,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Group,
  Image,
  Modal,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconPhotoOff } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { type ChosenCustomer, CustomerPicker } from '../deals/new-deal-dialog.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { Stars } from '../search/hotel-card.js';
import { bishkekDate } from '../search/search-form-values.js';
import { priceText, recheckText } from '../search/search-text.js';
import { daysText, hotelTitle, mealLine, nightsText, partyLine } from '../search/search-words.js';
import { SEARCH_LOOK } from '../theme.js';
import { favouriteErrorText } from './favourite-heart.js';
import { paramsLine, searchPassed, similarForm, tourPassed } from './favourite-words.js';
import type { SearchPageState } from './saved-tour-window.js';
import {
  useChangeSearch,
  useChangeTour,
  useRecheckFavourite,
  useRemoveSearch,
  useRemoveTour,
} from './use-favourites.js';

/** The name of the customer of a favourite; none — null. */
export function favouriteCustomerName(customer: FavouriteCustomer | null, t: TFunction): string {
  return customer === null ? '' : customerTitle(customer, t);
}

/**
 * What «Проверить цену» found of a saved tour (the task 8, point 5): the same, changed (the old and
 * the new), no more, or not confirmed.
 */
export function favouriteRecheckText(
  result: RecheckResponse,
  t: TFunction,
): { text: string; color: string } {
  switch (result.status) {
    case 'same':
      return {
        text: t('favourites.recheckResult.same', {
          price: priceText(result.price, result.currency),
        }),
        color: 'green',
      };
    case 'changed':
      return {
        text: t('favourites.recheckResult.changed', {
          old: priceText(result.price, result.currency),
          price: priceText(result.newPrice ?? result.price, result.newCurrency ?? result.currency),
        }),
        color: 'orange',
      };
    case 'unavailable':
      return { text: t('favourites.recheckResult.unavailable'), color: 'red' };
    case 'unconfirmed':
      return recheckText(result, t);
  }
}

/** «Удалить» with one confirming button (the task 8, point 6). */
export function ConfirmRemove({
  name,
  opened,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  name: string;
  opened: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('favourites.remove')} size="sm">
      <Stack gap="sm">
        <Text size="sm">{t('favourites.confirmRemove', { name })}</Text>
        {error !== null && error !== undefined && (
          <Alert color="red" role="alert">
            {errorMessage(error, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('favourites.cancel')}
          </Button>
          <Button color="red" loading={pending} onClick={onConfirm}>
            {t('favourites.confirmRemoveYes')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The note (and the name of a search) of a favourite, changed in a small window. */
function EditWindow({
  opened,
  title,
  name,
  note,
  pending,
  error,
  onSave,
  onClose,
}: {
  opened: boolean;
  title: string;
  name?: string;
  note: string;
  pending: boolean;
  error: unknown;
  onSave: (change: { name?: string; note: string }) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [typedName, setTypedName] = useState(name ?? '');
  const [typedNote, setTypedNote] = useState(note);
  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <Stack gap="sm">
        {name !== undefined && (
          <TextInput
            label={t('favourites.saveSearch.name')}
            value={typedName}
            maxLength={FAVOURITE_SEARCH_NAME_MAX}
            onChange={(event) => setTypedName(event.currentTarget.value)}
            data-autofocus
          />
        )}
        <TextInput
          label={t('favourites.note')}
          placeholder={t('favourites.notePlaceholder')}
          value={typedNote}
          maxLength={FAVOURITE_NOTE_MAX}
          onChange={(event) => setTypedNote(event.currentTarget.value)}
          {...(name === undefined ? { 'data-autofocus': true } : {})}
        />
        {error !== null && error !== undefined && (
          <Alert color="red" role="alert">
            {favouriteErrorText(error, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('favourites.cancel')}
          </Button>
          <Button
            loading={pending}
            disabled={name !== undefined && typedName.trim() === ''}
            onClick={() =>
              onSave({
                ...(name === undefined ? {} : { name: typedName.trim() }),
                note: typedNote.trim(),
              })
            }
          >
            {t('favourites.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** The customer of a favourite: linked later, or unlinked (the task 8, point 8). */
function CustomerLine({
  customer,
  pending,
  onChange,
}: {
  customer: FavouriteCustomer | null;
  pending: boolean;
  onChange: (customerId: string | null) => void;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  return (
    <Group gap="xs" wrap="wrap">
      {customer === null ? (
        <Text size="xs" c="dimmed">
          {t('favourites.noCustomer')}
        </Text>
      ) : (
        <Text size="xs">
          {t('favourites.customer', { name: '' })}
          <Anchor component={Link} to={`/customers/${customer.id}`} size="xs" fw={600}>
            {customerTitle(customer, t)}
          </Anchor>
        </Text>
      )}
      <Button
        size="compact-xs"
        variant="subtle"
        loading={pending}
        onClick={() => (customer === null ? setPicking(true) : onChange(null))}
      >
        {customer === null ? t('favourites.linkCustomer') : t('favourites.unlinkCustomer')}
      </Button>
      <Modal
        opened={picking}
        onClose={() => setPicking(false)}
        title={t('favourites.linkCustomer')}
      >
        {picking && (
          <CustomerPicker
            onChoose={(chosen: ChosenCustomer) => {
              setPicking(false);
              onChange(chosen.id);
            }}
          />
        )}
      </Modal>
    </Group>
  );
}

/** The photo of a saved tour, or a quiet place for it. */
function TourPhoto({ url }: { url: string | null }) {
  const { t } = useTranslation();
  const size = { w: 160, h: 112 };
  if (url === null) {
    return (
      <Center
        {...size}
        bg="var(--mantine-color-default-hover)"
        style={{ borderRadius: 'var(--mantine-radius-md)', flexShrink: 0 }}
        aria-label={t('search.panel.noPhoto')}
      >
        <IconPhotoOff size={28} color="var(--mantine-color-dimmed)" aria-hidden />
      </Center>
    );
  }
  return (
    <Image
      src={url}
      alt=""
      {...size}
      radius="md"
      fit="cover"
      referrerPolicy="no-referrer"
      style={{ flexShrink: 0 }}
    />
  );
}

/**
 * A saved tour as a card of the list (the task 8, point 6), like a hotel of the search page: the
 * photo, the hotel, the place, the days and the nights, the meal, the party, the price when it was
 * saved, when, the customer, the note; «Открыть», «Проверить цену», «Удалить»; the departure passed —
 * «дата прошла».
 */
export function TourCard({
  tour,
  onOpen,
  extra,
}: {
  tour: FavouriteTourView;
  onOpen: (id: string) => void;
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const recheck = useRecheckFavourite();
  const remove = useRemoveTour();
  const change = useChangeTour();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const offer = tour.offer;
  const passed = tourPassed(tour, bishkekDate(0));
  const found = recheck.data === undefined ? undefined : favouriteRecheckText(recheck.data, t);
  const similar = () => {
    const state: SearchPageState = { form: similarForm(tour, bishkekDate(0)) };
    void navigate(tour.customer === null ? '/search' : `/search?customer=${tour.customer.id}`, {
      state,
    });
  };
  return (
    <Paper withBorder p="sm" radius="md" component="li" style={{ listStyle: 'none' }}>
      <Group align="flex-start" gap="md" wrap="wrap">
        <TourPhoto url={tour.photo} />
        <Stack gap={4} style={{ flex: '1 1 240px', minWidth: 0 }}>
          <Group gap={6} wrap="wrap">
            <Stars count={offer.stars} />
            {passed && (
              <Badge color="gray" variant="light" size="sm">
                {t('favourites.passed')}
              </Badge>
            )}
          </Group>
          <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
            {hotelTitle(offer.hotel)}
          </Text>
          <Text size="sm" c="dimmed">
            {[tour.query?.country, offer.resort].filter((part) => part !== undefined).join(', ')}
          </Text>
          <Text size="sm">
            {`${daysText(offer.checkIn, offer.checkOut)}, ${nightsText(offer.nights)}`}
          </Text>
          <Text size="sm">{`${mealLine(offer.meal)} · ${partyLine(offer.adults, offer.childrenAges)}`}</Text>
          <CustomerLine
            customer={tour.customer}
            pending={change.isPending}
            onChange={(customerId) => change.mutate({ id: tour.id, change: { customerId } })}
          />
          {tour.note !== '' && (
            <Text size="sm" fs="italic" style={{ overflowWrap: 'anywhere' }}>
              {tour.note}
            </Text>
          )}
          {extra}
        </Stack>
        <Stack gap={4} align="flex-end" style={{ flex: '0 0 auto', marginLeft: 'auto' }}>
          <Text {...SEARCH_LOOK.text.price}>{priceText(offer.price, offer.currency)}</Text>
          {offer.priceKgs !== null && (
            <Text size="xs" c="dimmed">
              {t('search.results.priceKgs', { value: formatDecimal(offer.priceKgs, 0) })}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {t('favourites.priceThen')}
          </Text>
          <Text size="xs" c="dimmed">
            {t('favourites.savedAt', { date: formatDateTime(tour.savedAt) })}
          </Text>
        </Stack>
      </Group>
      <Group gap="xs" mt="sm" wrap="wrap">
        <Button size="compact-sm" onClick={() => onOpen(tour.id)}>
          {t('favourites.open')}
        </Button>
        <Button
          size="compact-sm"
          variant="light"
          loading={recheck.isPending}
          onClick={() => recheck.mutate(tour.id)}
        >
          {t('favourites.recheck')}
        </Button>
        <Button size="compact-sm" variant="subtle" onClick={() => setEditing(true)}>
          {t('favourites.editNote')}
        </Button>
        <Button size="compact-sm" variant="subtle" color="red" onClick={() => setConfirming(true)}>
          {t('favourites.remove')}
        </Button>
        {found !== undefined && (
          <Text size="sm" c={found.color} role="status">
            {found.text}
          </Text>
        )}
        {recheck.data?.status === 'unavailable' && (
          <Button size="compact-sm" variant="default" onClick={similar}>
            {t('favourites.window.similar')}
          </Button>
        )}
        {recheck.error !== null && (
          <Text size="sm" c="red" role="alert">
            {errorMessage(recheck.error, t)}
          </Text>
        )}
      </Group>
      <ConfirmRemove
        name={hotelTitle(offer.hotel)}
        opened={confirming}
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setConfirming(false)}
        onConfirm={() => remove.mutate(tour.id, { onSuccess: () => setConfirming(false) })}
      />
      {editing && (
        <EditWindow
          opened
          title={t('favourites.editNote')}
          note={tour.note}
          pending={change.isPending}
          error={change.error}
          onClose={() => setEditing(false)}
          onSave={({ note }) =>
            change.mutate({ id: tour.id, change: { note } }, { onSuccess: () => setEditing(false) })
          }
        />
      )}
    </Paper>
  );
}

/**
 * A saved search as a row of the list (the task 8, point 6): the name, the parameters in one line,
 * the customer, when saved, the note; «Открыть» (the page of the search, searched again),
 * «Переименовать», «Удалить».
 */
export function SearchRow({ search }: { search: FavouriteSearchView }) {
  const { t } = useTranslation();
  const remove = useRemoveSearch();
  const change = useChangeSearch();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const passed = searchPassed(search.params, bishkekDate(0));
  return (
    <Paper withBorder p="sm" radius="md" component="li" style={{ listStyle: 'none' }}>
      <Stack gap={4}>
        <Group justify="space-between" gap="xs" wrap="wrap" align="flex-start">
          <Box style={{ minWidth: 0, flex: '1 1 240px' }}>
            <Group gap={6} wrap="wrap">
              <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
                {search.name}
              </Text>
              {passed && (
                <Badge color="gray" variant="light" size="sm">
                  {t('favourites.passed')}
                </Badge>
              )}
            </Group>
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {paramsLine(search.params)}
            </Text>
          </Box>
          <Text size="xs" c="dimmed">
            {t('favourites.savedAt', { date: formatDateTime(search.savedAt) })}
          </Text>
        </Group>
        <CustomerLine
          customer={search.customer}
          pending={change.isPending}
          onChange={(customerId) => change.mutate({ id: search.id, change: { customerId } })}
        />
        {search.note !== '' && (
          <Text size="sm" fs="italic" style={{ overflowWrap: 'anywhere' }}>
            {search.note}
          </Text>
        )}
        <Group gap="xs" wrap="wrap">
          <Button
            size="compact-sm"
            component={Link}
            to={`/search?saved=${search.id}${search.customer === null ? '' : `&customer=${search.customer.id}`}`}
          >
            {t('favourites.open')}
          </Button>
          <Button size="compact-sm" variant="subtle" onClick={() => setEditing(true)}>
            {t('favourites.rename')}
          </Button>
          <Button
            size="compact-sm"
            variant="subtle"
            color="red"
            onClick={() => setConfirming(true)}
          >
            {t('favourites.remove')}
          </Button>
        </Group>
      </Stack>
      <ConfirmRemove
        name={search.name}
        opened={confirming}
        pending={remove.isPending}
        error={remove.error}
        onClose={() => setConfirming(false)}
        onConfirm={() => remove.mutate(search.id, { onSuccess: () => setConfirming(false) })}
      />
      {editing && (
        <EditWindow
          opened
          title={t('favourites.rename')}
          name={search.name}
          note={search.note}
          pending={change.isPending}
          error={change.error}
          onClose={() => setEditing(false)}
          onSave={(edit) =>
            change.mutate({ id: search.id, change: edit }, { onSuccess: () => setEditing(false) })
          }
        />
      )}
    </Paper>
  );
}
