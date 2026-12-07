import {
  LEAD_HOTEL_MAX,
  LEAD_RESORT_MAX,
  LEAD_TOUR_MAX,
  type LeadCreate,
  LeadCreateSchema,
  type OfferDetails,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { type ChosenCustomer, CustomerPicker } from '../deals/new-deal-dialog.js';
import { useCreateLead } from '../leads/use-leads.js';
import { priceText } from './search-text.js';

/** The price of the tour as the window shows it: with the required extras, or the tour's own. */
export interface LeadPrice {
  amount: number;
  /** What the sum leaves out: the extras not known, or in another currency; empty — nothing. */
  caveat: string | null;
}

const cut = (text: string, max: number) => text.slice(0, max);

/** The body of `POST /leads` for a tour: what the window shows of it, in the lead's own fields. */
export function leadOfOffer(
  customerId: string,
  offer: OfferDetails,
  price: LeadPrice,
  comment: string,
): LeadCreate | undefined {
  const tour = [offer.room, offer.meal, offer.tour, offer.supplierName]
    .filter((part): part is string => part !== null && part.trim() !== '')
    .join(', ');
  const parsed = LeadCreateSchema.safeParse({
    customerId,
    hotel: cut(offer.hotel, LEAD_HOTEL_MAX),
    resort: cut(offer.resort, LEAD_RESORT_MAX),
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    ...(offer.childrenAges.length === 0 ? {} : { childrenAges: offer.childrenAges }),
    amount: Math.round(price.amount * 100) / 100,
    currency: offer.currency.toUpperCase(),
    ...(tour === '' ? {} : { tour: cut(tour, LEAD_TOUR_MAX) }),
    ...(comment.trim() === '' ? {} : { note: comment.trim() }),
  });
  return parsed.success ? parsed.data : undefined;
}

function OfferLeadForm({
  offer,
  price,
  preset,
  onClose,
}: {
  offer: OfferDetails;
  price: LeadPrice;
  preset: ChosenCustomer | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { t: deals, common } = useDealsTranslation();
  const [chosen, setChosen] = useState<ChosenCustomer | undefined>(preset);
  const [comment, setComment] = useState('');
  const [refused, setRefused] = useState(false);
  const create = useCreateLead(chosen?.id);

  if (chosen === undefined) return <CustomerPicker onChoose={setChosen} />;

  const made = create.data;
  const submit = () => {
    // What the sum leaves out goes into the note of the lead, before the manager's words.
    const note = [price.caveat, comment.trim()].filter((part) => part !== null && part !== '');
    const body = leadOfOffer(chosen.id, offer, price, note.join('\n'));
    setRefused(body === undefined);
    if (body !== undefined) create.mutate(body);
  };
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text>
          {t('search.lead.for')} <b>{chosen.title}</b>
        </Text>
        {preset === undefined && made === undefined && (
          <Button variant="subtle" size="compact-sm" onClick={() => setChosen(undefined)}>
            {t('search.lead.another')}
          </Button>
        )}
      </Group>
      <Text size="sm">
        {`${offer.hotel}, ${offer.resort}`}
        {' · '}
        {priceText(price.amount, offer.currency)}
      </Text>
      {price.caveat !== null && (
        <Text size="sm" c="orange">
          {price.caveat}
        </Text>
      )}
      {chosen.openDealId !== null && (
        <Text size="sm" c="dimmed">
          {t('search.lead.joinsDeal')}
        </Text>
      )}
      {made === undefined && (
        <Textarea
          autosize
          minRows={2}
          label={t('search.lead.comment')}
          value={comment}
          onChange={(event) => setComment(event.currentTarget.value)}
        />
      )}
      {refused && (
        <Alert color="red" role="alert">
          {t('search.lead.invalid')}
        </Alert>
      )}
      {create.error !== null && (
        <Alert color="red" role="alert">
          {dealErrorMessage(create.error, deals, common)}
        </Alert>
      )}
      {made !== undefined && (
        <Alert color="green" role="status">
          <Group gap="xs">
            {t('search.lead.created')}
            <Link to={`/leads/${made.id}`}>{t('search.lead.open')}</Link>
          </Group>
        </Alert>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          {made === undefined ? t('search.lead.cancel') : t('search.lead.close')}
        </Button>
        {made === undefined && (
          <Button loading={create.isPending} onClick={submit}>
            {t('search.lead.submit')}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

/**
 * «Создать заявку» in the window of a tour on the search page (stage 10, part 46; task 3, joined to
 * task 2): a lead by hand (`POST /leads`) of this tour — the hotel, the place, the days and nights,
 * who travels, the room, the meal and the supplier in the tour's line, the sum as the window shows
 * it (the required extras in). The customer is the page's («Подобрать тур» from their card), or
 * found by a name or a number, or added in the same window. After it, a link to the lead.
 */
export function OfferLeadButton({
  offer,
  price,
  customer,
  size = 'xs',
  fullWidth = false,
}: {
  offer: OfferDetails;
  /** The window of a tour shows it larger, the whole width of its column (stage 10, part 58). */
  size?: 'xs' | 'sm';
  fullWidth?: boolean;
  /** Undefined — the extras are still asked: the button waits. */
  price: LeadPrice | undefined;
  customer: ChosenCustomer | undefined;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <>
      <Button
        size={size}
        fullWidth={fullWidth}
        variant="filled"
        disabled={price === undefined}
        onClick={() => setOpened(true)}
      >
        {t('search.lead.button')}
      </Button>
      <Modal
        opened={opened && price !== undefined}
        onClose={() => setOpened(false)}
        title={t('search.lead.title')}
        size="md"
      >
        {opened && price !== undefined && (
          <OfferLeadForm
            offer={offer}
            price={price}
            preset={customer}
            onClose={() => setOpened(false)}
          />
        )}
      </Modal>
    </>
  );
}
