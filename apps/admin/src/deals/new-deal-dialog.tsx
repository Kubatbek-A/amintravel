import {
  type CustomerListItem,
  DEAL_COMMENT_MAX,
  DEAL_DESTINATION_MAX,
  DealCreateSchema,
  DealErrorCode,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch, IconUserPlus } from '@tabler/icons-react';
import { type FormEvent, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { AddCustomerForm } from '../customers/add-customer-dialog.js';
import { useCustomers } from '../customers/use-customer.js';
import { agesOf, sumOf } from './deal-card.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useCreateDeal } from './use-deal.js';

/** The customer a deal is opened for. */
export interface ChosenCustomer {
  id: string;
  title: string;
  /** The open deal they have already, when known. */
  openDealId: string | null;
}

const chosenOf = (item: CustomerListItem, title: string): ChosenCustomer => ({
  id: item.customer.id,
  title,
  openDealId: item.openDeal?.id ?? null,
});

/** Finds a customer by a name, a number or Instagram; or adds a new one in the same window. */
export function CustomerPicker({ onChoose }: { onChoose: (customer: ChosenCustomer) => void }) {
  const { t, common } = useDealsTranslation();
  const [typed, setTyped] = useState('');
  const [adding, setAdding] = useState(false);
  const [q] = useDebouncedValue(typed.trim(), 300);
  const found = useCustomers({ q }, q.length >= 2);
  const items = q.length < 2 ? [] : (found.data?.pages[0]?.customers.slice(0, 8) ?? []);

  if (adding) {
    return (
      <AddCustomerForm
        submitLabel={t('newDeal.addAndChoose')}
        onCancel={() => setAdding(false)}
        onAdded={(item) => onChoose(chosenOf(item, customerTitle(item.customer, common)))}
        onOpen={(item) => onChoose(chosenOf(item, customerTitle(item.customer, common)))}
      />
    );
  }
  return (
    <Stack gap="xs">
      <TextInput
        label={t('newDeal.customer')}
        placeholder={t('newDeal.customerPlaceholder')}
        leftSection={<IconSearch size={16} aria-hidden />}
        rightSection={found.isFetching && q.length >= 2 ? <Loader size="xs" /> : undefined}
        data-autofocus
        value={typed}
        onChange={(event) => setTyped(event.currentTarget.value)}
      />
      {q.length >= 2 && !found.isFetching && items.length === 0 && (
        <Text size="sm" c="dimmed">
          {t('newDeal.nobody')}
        </Text>
      )}
      {items.length > 0 && (
        <Stack gap={2} role="list" aria-label={t('newDeal.found')}>
          {items.map((item) => {
            const title = customerTitle(item.customer, common);
            return (
              <UnstyledButton
                key={item.customer.id}
                role="listitem"
                px="xs"
                py={6}
                style={{ borderRadius: 4, border: '1px solid var(--mantine-color-default-border)' }}
                onClick={() => onChoose(chosenOf(item, title))}
              >
                <Text size="sm" fw={600}>
                  {title}
                </Text>
                <Text size="xs" c="dimmed">
                  {[
                    item.customer.phone === null ? null : formatPhoneNumber(item.customer.phone),
                    item.instagram === null ? null : `@${item.instagram}`,
                    item.openDeal === null ? null : t('newDeal.hasOpen'),
                  ]
                    .filter((part) => part !== null)
                    .join(' · ')}
                </Text>
              </UnstyledButton>
            );
          })}
        </Stack>
      )}
      <Group>
        <Button
          variant="subtle"
          leftSection={<IconUserPlus size={16} aria-hidden />}
          onClick={() => setAdding(true)}
        >
          {t('newDeal.newCustomer')}
        </Button>
      </Group>
    </Stack>
  );
}

type Field =
  'destination' | 'tripFrom' | 'tripTo' | 'adults' | 'childrenAges' | 'amount' | 'comment';

interface Draft {
  destination: string;
  tripFrom: string;
  tripTo: string;
  adults: string;
  childrenAges: string;
  amount: string;
  comment: string;
}

const EMPTY: Draft = {
  destination: '',
  tripFrom: '',
  tripTo: '',
  adults: '',
  childrenAges: '',
  amount: '',
  comment: '',
};

/** The body of `POST /deals` from what was typed; the fields it could not read. */
function bodyOf(customerId: string, draft: Draft): { body?: unknown; wrong: Field[] } {
  const wrong: Field[] = [];
  const text = (value: string) => (value.trim() === '' ? undefined : value.trim());
  const sum = sumOf(draft.amount, null);
  if (sum === undefined) wrong.push('amount');
  const ages = draft.childrenAges.trim() === '' ? undefined : agesOf(draft.childrenAges);
  if (ages === undefined && draft.childrenAges.trim() !== '') wrong.push('childrenAges');
  const adults = text(draft.adults) === undefined ? undefined : Number(draft.adults.trim());
  const body = {
    customerId,
    ...(text(draft.destination) === undefined ? {} : { destination: draft.destination.trim() }),
    ...(text(draft.tripFrom) === undefined ? {} : { tripFrom: draft.tripFrom }),
    ...(text(draft.tripTo) === undefined ? {} : { tripTo: draft.tripTo }),
    ...(adults === undefined ? {} : { adults }),
    ...(ages === undefined || ages.length === 0 ? {} : { childrenAges: ages }),
    ...(sum === null || sum === undefined ? {} : { amount: sum.amount, currency: sum.currency }),
    ...(text(draft.comment) === undefined ? {} : { comment: draft.comment.trim() }),
  };
  const parsed = DealCreateSchema.safeParse(body);
  if (!parsed.success) {
    // The union reports each of its branches; the customer's one names the fields.
    for (const issue of parsed.error.issues) {
      const paths =
        issue.code === 'invalid_union'
          ? issue.errors.flat().map((inner) => inner.path[0])
          : [issue.path[0]];
      for (const path of paths) {
        const field = path === 'currency' ? 'amount' : path;
        if (
          typeof field === 'string' &&
          field in EMPTY &&
          field !== 'conversationId' &&
          !wrong.includes(field as Field)
        ) {
          wrong.push(field as Field);
        }
      }
    }
  }
  return wrong.length > 0 ? { wrong } : { body: parsed.success ? parsed.data : body, wrong };
}

export interface NewDealDialogProps {
  opened: boolean;
  onClose: () => void;
  /** The customer, when the window opens from their card; otherwise it is chosen in it. */
  customer?: ChosenCustomer;
  /** The deal opened, or the open one the customer has already. */
  onOpened: (dealId: string) => void;
}

/**
 * «Новая сделка» (stage 10, part 46; task 3, item 5): for a customer found by a name, a number or
 * Instagram, or added in the same window, with what is known already — where, when, who travels,
 * the sum, a comment. No conversation is needed. A customer with an open deal is told so, and the
 * deal is offered instead. Each error is under its field.
 */
export function NewDealDialog({ opened, onClose, customer, onOpened }: NewDealDialogProps) {
  const { t } = useDealsTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('newDeal.title')} size="lg">
      {opened && <NewDealForm preset={customer} onClose={onClose} onOpened={onOpened} />}
    </Modal>
  );
}

function NewDealForm({
  preset,
  onClose,
  onOpened,
}: {
  preset: ChosenCustomer | undefined;
  onClose: () => void;
  onOpened: (dealId: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const create = useCreateDeal();
  const [chosen, setChosen] = useState<ChosenCustomer | undefined>(preset);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [wrong, setWrong] = useState<readonly Field[]>([]);

  if (chosen === undefined) return <CustomerPicker onChoose={setChosen} />;

  const field = (name: Field) => ({
    label: t(`newDeal.fields.${name}`),
    value: draft[name],
    error: wrong.includes(name) ? t(`newDeal.invalid.${name}`) : undefined,
    onChange: (event: { currentTarget: { value: string } }) => {
      setDraft({ ...draft, [name]: event.currentTarget.value });
      setWrong(wrong.filter((item) => item !== name));
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const made = bodyOf(chosen.id, draft);
    setWrong(made.wrong);
    if (made.body === undefined) return;
    create.mutate(made.body as Parameters<typeof create.mutate>[0], {
      onSuccess: (card) => onOpened(card.id),
    });
  };
  const openExists = isApiRequestError(create.error, DealErrorCode.openExists);

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Text>
            {t('newDeal.for')} <b>{chosen.title}</b>
          </Text>
          {preset === undefined && (
            <Button variant="subtle" size="compact-sm" onClick={() => setChosen(undefined)}>
              {t('newDeal.another')}
            </Button>
          )}
        </Group>
        {chosen.openDealId !== null && (
          <Alert color="yellow">
            <Stack gap="xs" align="flex-start">
              {t('newDeal.alreadyOpen')}
              <Button size="xs" variant="light" onClick={() => onOpened(chosen.openDealId!)}>
                {t('newDeal.openIt')}
              </Button>
            </Stack>
          </Alert>
        )}
        <TextInput {...field('destination')} maxLength={DEAL_DESTINATION_MAX} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm" verticalSpacing="xs">
          <TextInput type="date" {...field('tripFrom')} />
          <TextInput type="date" {...field('tripTo')} />
          <TextInput inputMode="numeric" {...field('adults')} />
          <TextInput placeholder="5, 9" {...field('childrenAges')} />
          <TextInput placeholder="1500 USD" {...field('amount')} />
        </SimpleGrid>
        <Textarea autosize minRows={2} maxLength={DEAL_COMMENT_MAX} {...field('comment')} />
        {create.error !== null && (
          <Alert color="red" role="alert">
            {openExists ? t('drawer.errors.openExists') : dealErrorMessage(create.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('newDeal.cancel')}
          </Button>
          <Button type="submit" loading={create.isPending} disabled={chosen.openDealId !== null}>
            {t('newDeal.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
