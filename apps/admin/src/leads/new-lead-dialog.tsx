import {
  type DealStage,
  LEAD_HOTEL_MAX,
  LEAD_NOTE_MAX,
  LEAD_RESORT_MAX,
  LEAD_TOUR_MAX,
  type LeadCreate,
  LeadCreateSchema,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { agesOf, sumOf } from '../deals/deal-card.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useCreateLead } from './use-leads.js';

type Field =
  | 'hotel'
  | 'resort'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'amount'
  | 'paymentDueOn'
  | 'tour'
  | 'note';

const FIELDS: readonly Field[] = [
  'hotel',
  'resort',
  'checkIn',
  'nights',
  'adults',
  'childrenAges',
  'amount',
  'paymentDueOn',
  'tour',
  'note',
];

type Draft = Record<Field, string>;
const EMPTY = Object.fromEntries(FIELDS.map((field) => [field, ''])) as Draft;

/** The body of `POST /leads` from what was typed, or the fields it could not read. */
function bodyOf(
  owner: { dealId: string } | { customerId: string },
  draft: Draft,
): { body: LeadCreate } | { wrong: Field[] } {
  const wrong: Field[] = [];
  const text = (field: Field) => (draft[field].trim() === '' ? undefined : draft[field].trim());
  const number = (field: 'nights' | 'adults') =>
    text(field) === undefined ? undefined : Number(text(field));
  const sum = sumOf(draft.amount, null);
  if (sum === undefined) wrong.push('amount');
  const ages = text('childrenAges') === undefined ? undefined : agesOf(draft.childrenAges);
  if (ages === undefined && text('childrenAges') !== undefined) wrong.push('childrenAges');
  const raw = {
    ...owner,
    hotel: text('hotel'),
    resort: text('resort'),
    checkIn: text('checkIn'),
    nights: number('nights'),
    adults: number('adults'),
    childrenAges: ages === undefined || ages.length === 0 ? undefined : ages,
    ...(sum === null || sum === undefined ? {} : { amount: sum.amount, currency: sum.currency }),
    paymentDueOn: text('paymentDueOn'),
    tour: text('tour'),
    note: text('note'),
  };
  const body = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== undefined));
  const parsed = LeadCreateSchema.safeParse(body);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === 'currency' ? 'amount' : issue.path[0];
      const field = FIELDS.find((name) => name === key);
      if (field !== undefined && !wrong.includes(field)) wrong.push(field);
    }
  }
  if (wrong.length > 0 || !parsed.success) return { wrong };
  return { body: parsed.data };
}

export interface NewLeadDialogProps {
  opened: boolean;
  onClose: () => void;
  /** Of a deal, or of a customer: their open deal, or a new one at «Заявка». */
  owner: { dealId: string } | { customerId: string };
  /** The stage of the deal the lead joins; null — a deal will be opened with it. */
  dealStage: DealStage | null;
  onCreated: (leadId: string) => void;
}

/**
 * «Новая заявка» (stage 10, part 46; task 3, item 6): a lead by hand from the card of a customer or
 * of a deal, without the search — the hotel, the place, the date and the nights, who travels, the
 * sum, the date payment is due, the tour, a note. Says which deal it joins. Each error is under its
 * field; the server's refusal (a closed deal, an erased customer) above the buttons.
 */
export function NewLeadDialog({
  opened,
  onClose,
  owner,
  dealStage,
  onCreated,
}: NewLeadDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('leads.create.title')} size="lg">
      {opened && (
        <NewLeadForm owner={owner} dealStage={dealStage} onClose={onClose} onCreated={onCreated} />
      )}
    </Modal>
  );
}

function NewLeadForm({ owner, dealStage, onClose, onCreated }: Omit<NewLeadDialogProps, 'opened'>) {
  const { t } = useTranslation();
  const { t: deals } = useDealsTranslation();
  const create = useCreateLead('customerId' in owner ? owner.customerId : undefined);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [wrong, setWrong] = useState<readonly Field[]>([]);
  const field = (name: Field) => ({
    label: t(`leads.fields.${name === 'note' ? 'note' : name}`),
    value: draft[name],
    error: wrong.includes(name) ? t(`leads.fields.invalid.${name}`) : undefined,
    onChange: (event: { currentTarget: { value: string } }) => {
      setDraft({ ...draft, [name]: event.currentTarget.value });
      setWrong(wrong.filter((item) => item !== name));
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const made = bodyOf(owner, draft);
    if ('wrong' in made) {
      setWrong(made.wrong);
      return;
    }
    setWrong([]);
    create.mutate(made.body, { onSuccess: (lead) => onCreated(lead.id) });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {dealStage === null
            ? t('leads.create.newDeal')
            : t('leads.create.toDeal', { stage: deals(`stages.${dealStage}`) })}
        </Text>
        <TextInput {...field('hotel')} maxLength={LEAD_HOTEL_MAX} data-autofocus />
        <TextInput {...field('resort')} maxLength={LEAD_RESORT_MAX} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="xs">
          <TextInput type="date" {...field('checkIn')} />
          <TextInput inputMode="numeric" {...field('nights')} />
          <TextInput inputMode="numeric" {...field('adults')} />
          <TextInput placeholder="5, 9" {...field('childrenAges')} />
          <TextInput placeholder="1500 USD" {...field('amount')} />
          <TextInput type="date" {...field('paymentDueOn')} />
        </SimpleGrid>
        <TextInput {...field('tour')} maxLength={LEAD_TOUR_MAX} />
        <Textarea autosize minRows={2} maxLength={LEAD_NOTE_MAX} {...field('note')} />
        {create.error !== null && (
          <Alert color="red" role="alert">
            {dealErrorMessage(create.error, deals, t)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('leads.create.cancel')}
          </Button>
          <Button type="submit" loading={create.isPending}>
            {t('leads.create.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
