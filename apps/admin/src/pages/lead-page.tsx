import {
  DealErrorCode,
  formatPhoneNumber,
  LEAD_BOOKING_REF_MAX,
  LEAD_COMMENT_MAX,
  LEAD_NOTE_MAX,
  LEAD_STATUSES,
  type LeadDetails,
  type LeadUpdate,
  LeadUpdateSchema,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Grid,
  Group,
  Loader,
  NativeSelect,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  useMatches,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { DealLostDialog, type LostChoice } from '../deals/deal-lost-dialog.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { formatDateTime, formatDay, formatDecimal, parseDecimal } from '../format.js';
import { priceLine, STATUS_COLOR } from '../leads/lead-text.js';
import { useLead, useUpdateLead } from '../leads/use-leads.js';
import { OfferDetailsModal } from '../search/offer-details.js';
import { priceText } from '../search/search-text.js';
import { Page } from '../ui/page.js';

/** A line of the card: what, and its value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div">
        {children}
      </Text>
    </Stack>
  );
}

/** The error of a change, in words: a lead gone meanwhile is said as such. */
function changeError(error: unknown, t: TFunction): string {
  return isApiRequestError(error, 'NOT_FOUND') ? t('leads.card.notFound') : errorMessage(error, t);
}

/**
 * A new status, with a comment for the history; or a comment alone. Cancelling the last lead of a
 * deal closes the deal: the server says so, and the form asks the reason (section 8.5).
 */
function StatusForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const { t: deals } = useDealsTranslation();
  const update = useUpdateLead(lead.id);
  const [asking, setAsking] = useState(false);
  // What the form started from: a change is measured against it, not against a lead another
  // manager has changed meanwhile, so that what this manager did not touch is not sent back.
  const [base, setBase] = useState(lead.status);
  const [status, setStatus] = useState(lead.status);
  const [comment, setComment] = useState('');
  const change: LeadUpdate = {
    ...(status === base ? {} : { status }),
    ...(comment.trim() === '' ? {} : { comment: comment.trim() }),
  };
  const empty = Object.keys(change).length === 0;

  const needsReason = isApiRequestError(update.error, DealErrorCode.lostReasonRequired);

  const send = (body: LeadUpdate) =>
    update.mutate(body, {
      onSuccess: (saved) => {
        setBase(saved.status);
        setStatus(saved.status);
        setComment('');
        setAsking(false);
      },
      onError: (error) => {
        if (isApiRequestError(error, DealErrorCode.lostReasonRequired)) setAsking(true);
      },
    });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    send(change);
  };

  const withReason = ({ reason, comment: lostComment }: LostChoice) =>
    send({
      ...change,
      lostReason: reason,
      ...(lostComment === undefined ? {} : { lostComment }),
    });

  return (
    <form onSubmit={onSubmit}>
      <Stack gap="xs">
        <Title order={4}>{t('leads.card.statusTitle')}</Title>
        <NativeSelect
          label={t('leads.card.status')}
          data={LEAD_STATUSES.map((value) => ({ value, label: t(`leads.statuses.${value}`) }))}
          value={status}
          onChange={(event) =>
            setStatus(
              LEAD_STATUSES.find((value) => value === event.currentTarget.value) ?? lead.status,
            )
          }
        />
        <Textarea
          label={t('leads.card.comment')}
          description={t('leads.card.commentHint')}
          rows={2}
          maxLength={LEAD_COMMENT_MAX}
          value={comment}
          onChange={(event) => setComment(event.currentTarget.value)}
        />
        {update.error && !needsReason && (
          <Alert color="red" role="alert">
            {isApiRequestError(update.error, 'NOT_FOUND')
              ? changeError(update.error, t)
              : dealErrorMessage(update.error, deals, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveStatus')}
          </Button>
        </Group>
      </Stack>
      {asking && (
        <DealLostDialog
          title={deals('drawer.leadCancel.title')}
          hint={deals('drawer.leadCancel.hint')}
          submit={deals('drawer.leadCancel.submit')}
          pending={update.isPending}
          error={needsReason ? null : update.error}
          onClose={() => {
            update.reset();
            setAsking(false);
          }}
          onSubmit={withReason}
        />
      )}
    </form>
  );
}

/** The text of a field as typed: empty is "none". */
const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/** The booking number at the supplier, the commission and the note; each written in the history. */
function FieldsForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const update = useUpdateLead(lead.id);
  const [bookingRef, setBookingRef] = useState(lead.supplierBookingRef ?? '');
  const [commission, setCommission] = useState(
    lead.commissionAmount === null ? '' : String(lead.commissionAmount).replace('.', ','),
  );
  const [note, setNote] = useState(lead.note ?? '');
  const [invalid, setInvalid] = useState(false);
  // What the form started from (see StatusForm): the fields another manager changed are not sent back.
  const [base, setBase] = useState(() => ({
    bookingRef: lead.supplierBookingRef,
    commission: lead.commissionAmount,
    note: lead.note,
  }));

  const amount = parseDecimal(commission);
  const change: LeadUpdate = {
    ...(orNull(bookingRef) === base.bookingRef ? {} : { supplierBookingRef: orNull(bookingRef) }),
    ...((amount ?? null) === base.commission ? {} : { commissionAmount: amount ?? null }),
    ...(orNull(note) === base.note ? {} : { note: orNull(note) }),
  };
  const empty = Object.keys(change).length === 0;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    const parsed = LeadUpdateSchema.safeParse(change);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    update.mutate(parsed.data, {
      onSuccess: (saved) =>
        setBase({
          bookingRef: saved.supplierBookingRef,
          commission: saved.commissionAmount,
          note: saved.note,
        }),
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={4}>{t('leads.card.fieldsTitle')}</Title>
        <TextInput
          label={t('leads.card.bookingRef')}
          maxLength={LEAD_BOOKING_REF_MAX}
          value={bookingRef}
          onChange={(event) => setBookingRef(event.currentTarget.value)}
        />
        <TextInput
          label={t('leads.card.commission', { currency: lead.currency })}
          description={t('leads.card.commissionHint')}
          inputMode="decimal"
          value={commission}
          onChange={(event) => {
            setCommission(event.currentTarget.value);
            setInvalid(false);
          }}
          error={invalid ? t('leads.card.commissionInvalid') : undefined}
        />
        <Textarea
          label={t('leads.card.note')}
          rows={3}
          maxLength={LEAD_NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        {update.error && (
          <Alert color="red" role="alert">
            {changeError(update.error, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveFields')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** The history of the lead, oldest first: who changed what, and their comments. */
function History({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('leads.card.historyTitle')}</Title>
      {lead.events.length === 0 ? (
        <Text c="dimmed">{t('leads.card.noHistory')}</Text>
      ) : (
        <Stack gap="xs" component="ol" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {lead.events.map((event) => (
            <Paper key={event.id} component="li" withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t('leads.card.event', {
                  date: formatDateTime(event.createdAt),
                  who: event.manager?.name ?? t('leads.card.byAi'),
                })}
              </Text>
              {event.fromStatus === null ? (
                <Text size="sm">
                  {t('leads.card.created', { status: t(`leads.statuses.${event.toStatus}`) })}
                </Text>
              ) : (
                event.fromStatus !== event.toStatus && (
                  <Text size="sm">
                    {t('leads.card.statusChange', {
                      from: t(`leads.statuses.${event.fromStatus}`),
                      to: t(`leads.statuses.${event.toStatus}`),
                    })}
                  </Text>
                )
              )}
              {event.comment !== null && (
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {event.comment}
                </Text>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

/**
 * The card of a lead (spec, section 9: the tour with the price as found and as rechecked, the
 * status, the booking number at the supplier, the commission, the manager who holds it; stage 4,
 * part 5): what the AI took from the customer, the offer as it was found (all of it in «Подробнее
 * о туре», part 7), the way to the conversation, a change of status with a comment, the fields a
 * manager fills, and the history. The customer's number is shown here in full: a lead is where a
 * manager calls back.
 */
export function LeadPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const lead = useLead(id);
  const [card, setCard] = useState<string>();
  const wide = useMatches({ base: false, lg: true });

  if (lead.data === undefined) {
    return (
      <Page title={t('leads.title')} back={{ to: '/leads', label: t('leads.card.back') }}>
        {lead.isError ? (
          <Stack align="flex-start">
            <Alert color="red" role="alert">
              {changeError(lead.error, t)}
            </Alert>
            <Button onClick={() => void lead.refetch()}>{t('errors.retry')}</Button>
          </Stack>
        ) : (
          <Center py="xl">
            <Loader aria-label={t('app.loading')} />
          </Center>
        )}
      </Page>
    );
  }

  const current = lead.data;
  const { offer } = current;
  const facts = (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="md" verticalSpacing="sm">
          <Fact label={t('leads.card.customer')}>{current.customerName}</Fact>
          <Fact label={t('leads.card.phone')}>
            {current.phone === null ? t('leads.card.noPhone') : formatPhoneNumber(current.phone)}
          </Fact>
          <Fact label={t('leads.card.assigned')}>
            {current.assignedManager?.name ?? t('leads.nobody')}
          </Fact>
          <Fact label={t('leads.card.hotel')}>
            {offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}
          </Fact>
          <Fact label={t('leads.card.resort')}>{offer.resort}</Fact>
          <Fact label={t('leads.card.supplier')}>{offer.supplier}</Fact>
          <Fact label={t('leads.card.dates')}>
            {t('leads.card.datesValue', { date: formatDay(offer.checkIn), nights: offer.nights })}
          </Fact>
          <Fact label={t('leads.card.party')}>
            {offer.childrenAges.length === 0
              ? t('leads.card.adults', { adults: offer.adults })
              : t('leads.card.adultsChildren', {
                  adults: offer.adults,
                  ages: offer.childrenAges.join(', '),
                })}
          </Fact>
          <Fact label={t('leads.card.room')}>{`${offer.room}, ${offer.meal}`}</Fact>
          <Fact label={t('leads.card.prices')}>{priceLine(current, t)}</Fact>
          <Fact label={t('leads.card.priceKgs')}>
            {offer.priceKgs === null
              ? t('leads.card.noKgs')
              : t('leads.card.kgs', { value: formatDecimal(offer.priceKgs, 0) })}
          </Fact>
          <Fact label={t('leads.card.commissionNow')}>
            {current.commissionAmount === null
              ? t('leads.card.none')
              : priceText(current.commissionAmount, current.currency)}
          </Fact>
          <Fact label={t('leads.card.createdAt')}>{formatDateTime(current.createdAt)}</Fact>
          <Fact label={t('leads.card.bookingRefNow')}>
            {current.supplierBookingRef ?? t('leads.card.none')}
          </Fact>
        </SimpleGrid>
        <Text size="xs" c="dimmed">
          {t('leads.card.priceNote')}
        </Text>
      </Stack>
    </Paper>
  );
  const forms = (
    <Stack gap="md">
      <Paper withBorder p="md">
        <StatusForm key={`status-${current.id}`} lead={current} />
      </Paper>
      <Paper withBorder p="md">
        <FieldsForm key={`fields-${current.id}`} lead={current} />
      </Paper>
    </Stack>
  );
  const history = <History lead={current} />;

  return (
    <Page
      back={{ to: '/leads', label: t('leads.card.back') }}
      title={
        <Group gap="sm" wrap="wrap">
          <Title order={2}>{t('leads.card.title', { name: current.customerName })}</Title>
          <Badge variant="light" color={STATUS_COLOR[current.status]}>
            {t(`leads.statuses.${current.status}`)}
          </Badge>
          <Badge variant="outline" color="gray">
            {t(`leads.sources.${current.source}`)}
          </Badge>
        </Group>
      }
      actions={
        <>
          <Button variant="default" onClick={() => setCard(offer.id)}>
            {t('search.card.title')}
          </Button>
          <Button component={Link} to={`/conversations/${current.conversationId}`}>
            {t('leads.card.conversation')}
          </Button>
        </>
      }
    >
      <OfferDetailsModal offerId={card} onClose={() => setCard(undefined)} />
      {wide ? (
        <Grid gap="md" align="flex-start">
          <Grid.Col span={7}>
            <Stack gap="md">
              {facts}
              {history}
            </Stack>
          </Grid.Col>
          <Grid.Col span={5}>{forms}</Grid.Col>
        </Grid>
      ) : (
        <Stack gap="md">
          {facts}
          {forms}
          {history}
        </Stack>
      )}
    </Page>
  );
}
