import { FavouriteErrorCode, type FavouriteTourContext } from '@amin/contracts';
import { ActionIcon, Button, Stack, Text, Tooltip } from '@mantine/core';
import { IconHeart, IconHeartFilled } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { SEARCH_LOOK } from '../theme.js';
import { useFavouriteTours, useRemoveTour, useSaveTour } from './use-favourites.js';

/**
 * The customer the search page picks tours for (`?customer=`): a tour saved there is linked to
 * them (the task 8, point 8). Given by the page; none — no customer.
 */
export const FavouriteCustomerContext = createContext<string | null>(null);

/** Why a save failed, in words. */
export function favouriteErrorText(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, FavouriteErrorCode.toursLimit)) return t('favourites.limitTours');
  if (isApiRequestError(error, FavouriteErrorCode.searchesLimit)) {
    return t('favourites.limitSearches');
  }
  if (isApiRequestError(error, FavouriteErrorCode.offerNotFound)) return t('favourites.offerGone');
  if (isApiRequestError(error, FavouriteErrorCode.customerNotFound)) {
    return t('favourites.customerGone');
  }
  return errorMessage(error, t);
}

/**
 * The heart of a variant (the task 8, point 4): in the table of the variants (`compact`) and in the
 * window of the tour. Pressed — the tour is saved with what the page knows of it; pressed again —
 * removed. Which variants are saved — by the list of the manager's saved tours.
 */
export function FavouriteHeart({
  offerId,
  context,
  compact = false,
}: {
  offerId: string;
  context?: FavouriteTourContext;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const customerId = useContext(FavouriteCustomerContext);
  const tours = useFavouriteTours();
  const save = useSaveTour();
  const remove = useRemoveTour();
  const saved = tours.data?.tours.find((tour) => tour.live && tour.offer.id === offerId);
  const pending = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  const label = saved === undefined ? t('favourites.heart.add') : t('favourites.heart.remove');
  const onClick = () => {
    if (pending) return;
    save.reset();
    remove.reset();
    if (saved !== undefined) remove.mutate(saved.id);
    else
      save.mutate({
        offerId,
        ...(customerId === null ? {} : { customerId }),
        context: context ?? {},
      });
  };
  const icon =
    saved === undefined ? (
      <IconHeart size={16} aria-hidden />
    ) : (
      <IconHeartFilled size={16} aria-hidden color={SEARCH_LOOK.color.mark} />
    );
  return (
    <Stack gap={2}>
      {compact ? (
        <Tooltip label={label}>
          <ActionIcon
            variant="subtle"
            color={saved === undefined ? 'gray' : 'red'}
            aria-label={label}
            aria-pressed={saved !== undefined}
            loading={pending}
            onClick={onClick}
          >
            {icon}
          </ActionIcon>
        </Tooltip>
      ) : (
        <Button
          variant={saved === undefined ? 'default' : 'light'}
          color={saved === undefined ? undefined : 'red'}
          fullWidth
          leftSection={icon}
          aria-pressed={saved !== undefined}
          loading={pending}
          onClick={onClick}
        >
          {saved === undefined ? t('favourites.heart.add') : t('favourites.heart.added')}
        </Button>
      )}
      {error !== null && (
        <Text size="xs" c="red" role="alert" maw={compact ? 200 : undefined}>
          {favouriteErrorText(error, t)}
        </Text>
      )}
    </Stack>
  );
}
