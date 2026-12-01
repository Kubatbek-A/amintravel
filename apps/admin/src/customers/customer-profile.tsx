import {
  CUSTOMER_CITY_MAX,
  CUSTOMER_EMAIL_MAX,
  CUSTOMER_NAME_MAX,
  CUSTOMER_PHONES_MAX,
  CUSTOMER_SOURCE_NOTE_MAX,
  CUSTOMER_SOURCES,
  CUSTOMER_TAG_MAX,
  CUSTOMER_TAGS_MAX,
  type CustomerCard,
  CustomerErrorCode,
  type CustomerUpdateInput,
  formatPhoneNumber,
  normalizeInstagramUsername,
  normalizePhoneNumber,
} from '@amin/contracts';
import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Loader,
  NativeSelect,
  Stack,
  TagsInput,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconArrowUp, IconPlus, IconX } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type KeyboardEvent, useState } from 'react';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { formatDay } from '../format.js';
import { InlineField } from '../ui/inline-field.js';
import { normalTags } from './customer-card.js';
import { fieldsOfError } from './field-errors.js';
import { useCrmTags, useUpdateCustomer } from './use-customer.js';

type ProfileField =
  | 'name'
  | 'phones'
  | 'instagram'
  | 'email'
  | 'birthday'
  | 'city'
  | 'source'
  | 'sourceNote'
  | 'tags';

/** The text under a field whose change the server refused. */
function refusalOf(
  error: unknown,
  field: ProfileField,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, CustomerErrorCode.contactTaken)) {
    return t(`customer.profile.taken.${field === 'instagram' ? 'instagram' : 'phone'}`);
  }
  if (fieldsOfError(error).has(field)) return t(`customer.profile.invalid.${field}`);
  return dealErrorMessage(error, t, common);
}

/** A typed text as the request has it: empty — null. */
const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/**
 * The numbers of a customer: the main one first; a number is added by Enter, taken away by ×, made
 * the main one by ↑. Each change is saved at once, as a whole list; its error is under the list.
 */
function PhonesField({
  phones,
  save,
}: {
  phones: readonly string[];
  save: (phones: string[]) => Promise<void>;
}) {
  const { t } = useDealsTranslation();
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (next: string[]) => {
    setBusy(true);
    try {
      await save(next);
      setError(null);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async () => {
    if (typed.trim() === '') {
      setAdding(false);
      return;
    }
    const phone = normalizePhoneNumber(typed.trim());
    if (phone === undefined) {
      setError(t('customer.profile.invalid.phones'));
      return;
    }
    if (await run([...phones, phone])) {
      setTyped('');
      setAdding(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void add();
    } else if (event.key === 'Escape') {
      setAdding(false);
      setTyped('');
      setError(null);
    }
  };
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Text size="sm" fw={500}>
          {t('customer.profile.phones')}
        </Text>
        {busy && <Loader size="xs" />}
      </Group>
      {phones.length === 0 && !adding && (
        <Text size="sm" c="dimmed">
          {t('customer.profile.none')}
        </Text>
      )}
      {phones.map((phone, index) => (
        <Group key={phone} gap={4} wrap="nowrap">
          <Text size="sm" style={{ flex: 1 }}>
            {formatPhoneNumber(phone)}
            {index === 0 && phones.length > 1 && (
              <Text span size="xs" c="dimmed">
                {' '}
                · {t('customer.profile.mainPhone')}
              </Text>
            )}
          </Text>
          {index > 0 && (
            <Tooltip label={t('customer.profile.makeMain')}>
              <ActionIcon
                variant="subtle"
                size="sm"
                aria-label={t('customer.profile.makeMainOf', { phone: formatPhoneNumber(phone) })}
                disabled={busy}
                onClick={() => void run([phone, ...phones.filter((value) => value !== phone)])}
              >
                <IconArrowUp size={14} />
              </ActionIcon>
            </Tooltip>
          )}
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t('customer.profile.removePhone', { phone: formatPhoneNumber(phone) })}
            disabled={busy}
            onClick={() => void run(phones.filter((value) => value !== phone))}
          >
            <IconX size={14} />
          </ActionIcon>
        </Group>
      ))}
      {adding ? (
        <TextInput
          aria-label={t('customer.profile.newPhone')}
          placeholder="+996 555 123 456"
          type="tel"
          autoFocus
          value={typed}
          disabled={busy}
          onChange={(event) => {
            setTyped(event.currentTarget.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => void add()}
        />
      ) : (
        phones.length < CUSTOMER_PHONES_MAX && (
          <Group>
            <Button
              variant="subtle"
              size="compact-sm"
              leftSection={<IconPlus size={14} aria-hidden />}
              onClick={() => setAdding(true)}
            >
              {t('customer.profile.addPhone')}
            </Button>
          </Group>
        )
      )}
      {error !== null && (
        <Text size="xs" c="red" role="alert">
          {error}
          {error === t('customer.profile.taken.phone') && (
            <>
              {' '}
              <Anchor component={Link} size="xs" to={`/customers?q=${encodeURIComponent(typed)}`}>
                {t('customer.profile.findOwner')}
              </Anchor>
            </>
          )}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The profile of a customer changed in place (stage 10, part 46; task 3, items 4 and 7): the name,
 * the numbers, Instagram, the e-mail, the birthday, the city, the source and its note, the tags.
 * Each field is saved by itself, at once; its error is under it. What the card says after the change
 * is the server's answer. No passport data (the owner's decision of 2026-12-01).
 */
export function CustomerProfile({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateCustomer(card.customer.id);
  const [typedTag, setTypedTag] = useState('');
  const [tagsError, setTagsError] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const suggestions = useCrmTags(typedTag);

  /** Saves one change; rejects with the text to show under the field. */
  const saver = (field: ProfileField) => async (change: CustomerUpdateInput) => {
    try {
      await update.mutateAsync(change);
    } catch (error) {
      throw new Error(refusalOf(error, field, t, common), { cause: error });
    }
  };
  const textField = (field: 'name' | 'email' | 'city' | 'sourceNote') => (text: string) =>
    saver(field)({ [field]: orNull(text) });

  return (
    <Stack gap="sm">
      <Title order={4}>{t('customer.profile.title')}</Title>
      <InlineField
        label={t('customer.profile.name')}
        value={card.customer.manualName ?? ''}
        placeholder={t('customer.profile.namePlaceholder')}
        maxLength={CUSTOMER_NAME_MAX}
        onSave={textField('name')}
      />
      <PhonesField phones={card.phones} save={(phones) => saver('phones')({ phones })} />
      <InlineField
        label={t('customer.profile.instagram')}
        value={card.instagram ?? ''}
        display={card.instagram === null ? undefined : `@${card.instagram}`}
        placeholder={t('customer.profile.none')}
        check={(text) =>
          text.trim() !== '' && normalizeInstagramUsername(text) === undefined
            ? t('customer.profile.invalid.instagram')
            : null
        }
        onSave={(text) => saver('instagram')({ instagram: orNull(text) })}
      />
      <InlineField
        label={t('customer.profile.email')}
        type="email"
        value={card.email ?? ''}
        placeholder={t('customer.profile.none')}
        maxLength={CUSTOMER_EMAIL_MAX}
        onSave={textField('email')}
      />
      <InlineField
        label={t('customer.profile.birthday')}
        type="date"
        value={card.birthday ?? ''}
        display={card.birthday === null ? undefined : formatDay(card.birthday)}
        placeholder={t('customer.profile.none')}
        onSave={(text) => saver('birthday')({ birthday: orNull(text) })}
      />
      <InlineField
        label={t('customer.profile.city')}
        value={card.city ?? ''}
        placeholder={t('customer.profile.none')}
        maxLength={CUSTOMER_CITY_MAX}
        onSave={textField('city')}
      />
      <NativeSelect
        label={t('customer.profile.source')}
        value={card.source ?? ''}
        error={sourceError}
        disabled={update.isPending}
        data={[
          { value: '', label: t('customer.profile.sourceNone') },
          ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
        ]}
        onChange={(event) => {
          const source = CUSTOMER_SOURCES.find((value) => value === event.currentTarget.value);
          saver('source')({ source: source ?? null }).then(
            () => setSourceError(null),
            (error: Error) => setSourceError(error.message),
          );
        }}
      />
      <InlineField
        label={t('customer.profile.sourceNote')}
        value={card.sourceNote ?? ''}
        placeholder={t('customer.profile.none')}
        maxLength={CUSTOMER_SOURCE_NOTE_MAX}
        onSave={textField('sourceNote')}
      />
      <TagsInput
        label={t('customer.profile.tags')}
        description={t('customer.profile.tagsHint', { max: CUSTOMER_TAGS_MAX })}
        value={[...card.tags]}
        error={tagsError}
        data={(suggestions.data?.tags ?? []).filter((tag) => !card.tags.includes(tag))}
        maxTags={CUSTOMER_TAGS_MAX}
        maxLength={CUSTOMER_TAG_MAX}
        searchValue={typedTag}
        onSearchChange={setTypedTag}
        onChange={(next) => {
          saver('tags')({ tags: normalTags(next) }).then(
            () => setTagsError(null),
            (error: Error) => setTagsError(error.message),
          );
        }}
      />
    </Stack>
  );
}
