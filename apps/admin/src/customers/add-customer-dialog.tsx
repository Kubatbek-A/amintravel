import {
  CUSTOMER_NAME_MAX,
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  type CustomerCreateInput,
  type CustomerCreateResponse,
  type CustomerListItem,
  normalizeInstagramUsername,
  normalizePhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  TagsInput,
  TextInput,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { customerTitle } from '../conversations/conversation-text.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { fieldsOfError } from './field-errors.js';
import { useCreateCustomer, useCrmTags, useUpdateCustomer } from './use-customer.js';

/** The fields of the form, as typed. */
interface Draft {
  name: string;
  phone: string;
  instagram: string;
  source: string;
  sourceNote: string;
  tags: string[];
}

const EMPTY: Draft = { name: '', phone: '', instagram: '', source: '', sourceNote: '', tags: [] };

type Field = 'name' | 'phone' | 'instagram' | 'sourceNote' | 'tags';

/** What the form finds wrong before it asks the server: a field each. */
function problemsOf(draft: Draft): Field[] {
  const problems: Field[] = [];
  if (draft.name.trim() === '') problems.push('name');
  if (draft.phone.trim() !== '' && normalizePhoneNumber(draft.phone.trim()) === undefined) {
    problems.push('phone');
  }
  if (draft.instagram.trim() !== '' && normalizeInstagramUsername(draft.instagram) === undefined) {
    problems.push('instagram');
  }
  if (draft.sourceNote.trim().length > CUSTOMER_SOURCE_NOTE_MAX) problems.push('sourceNote');
  if (draft.tags.length > CUSTOMER_TAGS_MAX) problems.push('tags');
  return problems;
}

/** The body of `POST /customers`: only what was typed. */
function bodyOf(draft: Draft): CustomerCreateInput {
  const text = (value: string) => (value.trim() === '' ? undefined : value.trim());
  const source = CUSTOMER_SOURCES.find((value) => value === draft.source);
  return {
    name: draft.name.trim(),
    ...(text(draft.phone) === undefined ? {} : { phone: draft.phone.trim() }),
    ...(text(draft.instagram) === undefined ? {} : { instagram: draft.instagram.trim() }),
    ...(source === undefined ? {} : { source }),
    ...(text(draft.sourceNote) === undefined ? {} : { sourceNote: draft.sourceNote.trim() }),
    ...(draft.tags.length === 0 ? {} : { tags: draft.tags }),
  };
}

/** «Вернуть из архива» for a customer the form found there: then their card opens. */
function RestoreFromArchive({
  customer,
  onRestored,
}: {
  customer: CustomerListItem;
  onRestored: (customer: CustomerListItem) => void;
}) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(customer.customer.id);
  return (
    <>
      <Button
        size="xs"
        variant="light"
        loading={update.isPending}
        onClick={() =>
          update.mutate(
            { archived: false },
            { onSuccess: () => onRestored({ ...customer, archivedAt: null }) },
          )
        }
      >
        {t('customers.add.found.restore')}
      </Button>
      {update.error !== null && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
    </>
  );
}

export interface AddCustomerFormProps {
  /** Added: the new customer. */
  onAdded: (customer: CustomerListItem) => void;
  /** «Открыть карточку» of a customer who has the number or the username already. */
  onOpen: (customer: CustomerListItem) => void;
  onCancel: () => void;
  /** The text of the main button. */
  submitLabel?: string;
}

/**
 * The form of a customer by hand (stage 10, part 46): the name, the number, the Instagram username,
 * the source and its note, the tags. Each error is under its field — what the form sees itself, and
 * what the server refused. A number or a username another customer has already: the form names
 * that customer and offers to open them; nobody is added twice.
 */
export function AddCustomerForm({ onAdded, onOpen, onCancel, submitLabel }: AddCustomerFormProps) {
  const { t, common } = useDealsTranslation();
  const create = useCreateCustomer();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [shown, setShown] = useState<readonly Field[]>([]);
  const [found, setFound] = useState<CustomerCreateResponse | null>(null);
  const [typedTag, setTypedTag] = useState('');
  const suggestions = useCrmTags(typedTag);
  const serverFields = fieldsOfError(create.error);
  const errorOf = (field: Field) =>
    shown.includes(field) || (serverFields.has(field) && !create.isPending)
      ? t(`customers.add.invalid.${field}`, {
          max: field === 'tags' ? CUSTOMER_TAGS_MAX : CUSTOMER_SOURCE_NOTE_MAX,
        })
      : undefined;
  const edit = (change: Partial<Draft>) => {
    setDraft({ ...draft, ...change });
    setFound(null);
    // A field typed again is judged again on the next «Добавить».
    setShown(shown.filter((field) => !(field in change)));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const problems = problemsOf(draft);
    setShown(problems);
    if (problems.length > 0) return;
    create.mutate(bodyOf(draft), {
      onSuccess: (response) => {
        if (response.created) onAdded(response.customer);
        else setFound(response);
      },
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="sm">
        <TextInput
          label={t('customers.add.name')}
          required
          data-autofocus
          maxLength={CUSTOMER_NAME_MAX}
          value={draft.name}
          error={errorOf('name')}
          onChange={(event) => edit({ name: event.currentTarget.value })}
        />
        <TextInput
          label={t('customers.add.phone')}
          description={t('customers.add.phoneHint')}
          type="tel"
          inputMode="tel"
          value={draft.phone}
          error={errorOf('phone')}
          onChange={(event) => edit({ phone: event.currentTarget.value })}
        />
        <TextInput
          label={t('customers.add.instagram')}
          description={t('customers.add.instagramHint')}
          value={draft.instagram}
          error={errorOf('instagram')}
          onChange={(event) => edit({ instagram: event.currentTarget.value })}
        />
        <NativeSelect
          label={t('customers.add.source')}
          value={draft.source}
          data={[
            { value: '', label: t('customers.add.sourceNone') },
            ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
          ]}
          onChange={(event) => edit({ source: event.currentTarget.value })}
        />
        <TextInput
          label={t('customers.add.sourceNote')}
          maxLength={CUSTOMER_SOURCE_NOTE_MAX}
          value={draft.sourceNote}
          error={errorOf('sourceNote')}
          onChange={(event) => edit({ sourceNote: event.currentTarget.value })}
        />
        <TagsInput
          label={t('customers.add.tags')}
          value={draft.tags}
          data={(suggestions.data?.tags ?? []).filter((tag) => !draft.tags.includes(tag))}
          maxTags={CUSTOMER_TAGS_MAX}
          maxLength={CUSTOMER_TAG_MAX}
          searchValue={typedTag}
          onSearchChange={setTypedTag}
          error={errorOf('tags')}
          onChange={(tags) =>
            edit({ tags: [...new Set(tags.map((tag) => tag.trim().toLowerCase()))] })
          }
        />
        {found !== null && (
          <Alert color="yellow" role="status">
            <Stack gap="xs" align="flex-start">
              {t(`customers.add.found.${found.matchedBy ?? 'phone'}`, {
                name: customerTitle(found.customer.customer, common),
              })}
              {found.customer.archivedAt !== null && (
                <>
                  {t('customers.add.found.archived')}
                  <RestoreFromArchive customer={found.customer} onRestored={onOpen} />
                </>
              )}
              <Button size="xs" variant="light" onClick={() => onOpen(found.customer)}>
                {t('customers.add.found.open')}
              </Button>
            </Stack>
          </Alert>
        )}
        {create.error !== null && serverFields.size === 0 && (
          <Alert color="red" role="alert">
            {dealErrorMessage(create.error, t, common)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onCancel}>
            {t('customers.add.cancel')}
          </Button>
          <Button type="submit" loading={create.isPending}>
            {submitLabel ?? t('customers.add.submit')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export interface AddCustomerDialogProps {
  opened: boolean;
  onClose: () => void;
  onAdded: (customer: CustomerListItem) => void;
  onOpen: (customer: CustomerListItem) => void;
}

/** «Добавить клиента» as a window: the form is new each time it opens. */
export function AddCustomerDialog({ opened, onClose, onAdded, onOpen }: AddCustomerDialogProps) {
  const { t } = useDealsTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('customers.add.title')} size="md">
      {opened && <AddCustomerForm onAdded={onAdded} onOpen={onOpen} onCancel={onClose} />}
    </Modal>
  );
}
