import type { OfferAvailability } from '@amin/contracts';
import { Badge } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

/** The colour of places left: there are — green, few — orange, on request — yellow, none — red. */
const AVAILABILITY_COLOR: Record<OfferAvailability, string> = {
  yes: 'teal',
  few: 'orange',
  request: 'yellow',
  no: 'red',
  unknown: 'gray',
};

/**
 * The places of a hotel or a flight as a mark with a word (stage 10, part 58 — the owner's remark
 * 14: «одно из главных сведений»): «Отель: мало», «Туда: есть»; «неизвестно» plain.
 */
export function AvailabilityBadge({ value, label }: { value: OfferAvailability; label: string }) {
  const { t } = useTranslation();
  return (
    <Badge
      size="sm"
      variant={value === 'unknown' ? 'outline' : 'light'}
      color={AVAILABILITY_COLOR[value]}
      style={{ textTransform: 'none' }}
    >
      {`${label}: ${t(`search.availability.${value}`)}`}
    </Badge>
  );
}

/** The word of a rating of the guests out of 10, as the sample of the owner shows it. */
export function ratingWord(score: number, t: TFunction): string {
  if (score >= 9) return t('search.rating.superb');
  if (score >= 8) return t('search.rating.great');
  if (score >= 7) return t('search.rating.good');
  if (score >= 6) return t('search.rating.fair');
  return t('search.rating.plain');
}
