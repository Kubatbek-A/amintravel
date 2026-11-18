import {
  PRIORITY_HOTEL_BEACH_LINES,
  PRIORITY_HOTEL_COUNTRY_MAX,
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_NAME_MAX,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_RESORT_MAX,
  PRIORITY_HOTEL_SEGMENTS,
  type PriorityHotel,
  PriorityHotelErrorCode,
  type PriorityHotelInput,
  type PriorityHotelKind,
  type PriorityHotelMark,
  type PriorityHotelSegment,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useId, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { beachLineWord, usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import { useSavePriorityHotel } from './use-priority-hotels.js';

/** The ages the owner's lists name; another age of a row stays among them. */
const AGES = [12, 16, 18] as const;
const NONE = 'none';

/** The fields as the form keeps them: texts as typed. */
interface HotelForm {
  country: string;
  resort: string;
  name: string;
  kind: PriorityHotelKind;
  aliases: string;
  segment: PriorityHotelSegment | null;
  mark: PriorityHotelMark;
  adultsOnlyFrom: number | null;
  /** The line of the beach (stage 10, part 7); null — not known. A hotel's only. */
  beachLine: number | null;
  note: string;
  active: boolean;
}

function formOf(hotel: PriorityHotel | null): HotelForm {
  return {
    country: hotel?.country ?? '',
    resort: hotel?.resort ?? '',
    name: hotel?.name ?? '',
    kind: hotel?.kind ?? 'hotel',
    aliases: hotel?.aliases.join(', ') ?? '',
    segment: hotel?.segment ?? null,
    mark: hotel === null ? 'listed' : hotel.first ? 'first' : hotel.last ? 'last' : 'listed',
    adultsOnlyFrom: hotel?.adultsOnlyFrom ?? null,
    beachLine: hotel?.beachLine ?? null,
    note: hotel?.note ?? '',
    active: hotel?.active ?? true,
  };
}

/** The row as the API takes it: the texts trimmed, an empty resort and note none. */
function inputOfForm(form: HotelForm): PriorityHotelInput {
  const resort = form.resort.trim();
  const note = form.note.trim();
  return {
    country: form.country.trim(),
    resort: resort === '' ? null : resort,
    name: form.name.trim(),
    kind: form.kind,
    aliases: form.aliases
      .split(',')
      .map((alias) => alias.trim())
      .filter((alias) => alias !== ''),
    segment: form.segment,
    first: form.mark === 'first',
    last: form.mark === 'last',
    adultsOnlyFrom: form.adultsOnlyFrom,
    beachLine: form.kind === 'hotel' ? form.beachLine : null,
    note: note === '' ? null : note,
    active: form.active,
  };
}

function saveErrorMessage(
  error: unknown,
  t: TFunction<'priorityHotels'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, PriorityHotelErrorCode.exists)) return t('form.exists');
  if (isApiRequestError(error, PriorityHotelErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/**
 * The window of a row of the agency's list (stage 10, part 1): a new one (`hotel` null) or one of
 * the list as it was read. The country and the name are required (said once a save was tried).
 */
export function PriorityHotelDialog({
  hotel,
  countries,
  onClose,
}: {
  hotel: PriorityHotel | null;
  countries: readonly string[];
  onClose: () => void;
}) {
  const { t, common } = usePriorityHotelsTranslation();
  const save = useSavePriorityHotel();
  const [form, setForm] = useState(() => formOf(hotel));
  const [tried, setTried] = useState(false);
  const countriesId = useId();
  const change = <K extends keyof HotelForm>(field: K, value: HotelForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));
  const required = (value: string) =>
    tried && value.trim() === '' ? t('form.required') : undefined;
  const ages = [
    ...new Set([...AGES, ...(form.adultsOnlyFrom === null ? [] : [form.adultsOnlyFrom])]),
  ].sort((one, other) => one - other);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (form.country.trim() === '' || form.name.trim() === '') return;
    save.mutate({ id: hotel?.id ?? null, hotel: inputOfForm(form) }, { onSuccess: onClose });
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={hotel === null ? t('form.newTitle') : t('form.editTitle')}
      size="lg"
      // A click beside the window must not lose what was typed: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <TextInput
            label={t('form.country')}
            description={t('form.countryHint')}
            value={form.country}
            maxLength={PRIORITY_HOTEL_COUNTRY_MAX}
            list={countriesId}
            onChange={(event) => change('country', event.currentTarget.value)}
            error={required(form.country)}
            data-autofocus
          />
          <datalist id={countriesId}>
            {countries.map((country) => (
              <option key={country} value={country} />
            ))}
          </datalist>
          <TextInput
            label={t('form.name')}
            description={t('form.nameHint')}
            value={form.name}
            maxLength={PRIORITY_HOTEL_NAME_MAX}
            onChange={(event) => change('name', event.currentTarget.value)}
            error={required(form.name)}
          />
          <Group grow align="flex-start">
            <NativeSelect
              label={t('form.kind')}
              value={form.kind}
              data={PRIORITY_HOTEL_KINDS.map((value) => ({ value, label: t(`kinds.${value}`) }))}
              onChange={(event) => {
                const kind =
                  PRIORITY_HOTEL_KINDS.find((value) => value === event.currentTarget.value) ??
                  'hotel';
                // A chain has no line of the beach (stage 10, part 7).
                setForm((current) => ({
                  ...current,
                  kind,
                  beachLine: kind === 'hotel' ? current.beachLine : null,
                }));
              }}
            />
            <NativeSelect
              label={t('form.mark')}
              value={form.mark}
              data={(['first', 'listed', 'last'] as const).map((value) => ({
                value,
                label: t(`marks.${value}`),
              }))}
              onChange={(event) =>
                change(
                  'mark',
                  event.currentTarget.value === 'first'
                    ? 'first'
                    : event.currentTarget.value === 'last'
                      ? 'last'
                      : 'listed',
                )
              }
            />
          </Group>
          <TextInput
            label={t('form.resort')}
            description={t('form.resortHint')}
            value={form.resort}
            maxLength={PRIORITY_HOTEL_RESORT_MAX}
            onChange={(event) => change('resort', event.currentTarget.value)}
          />
          <TextInput
            label={t('form.aliases')}
            description={t('form.aliasesHint')}
            value={form.aliases}
            onChange={(event) => change('aliases', event.currentTarget.value)}
          />
          <Group grow align="flex-start">
            <NativeSelect
              label={t('form.segment')}
              value={form.segment ?? NONE}
              data={[
                { value: NONE, label: t('segments.none') },
                ...PRIORITY_HOTEL_SEGMENTS.map((value) => ({
                  value,
                  label: t(`segments.${value}`),
                })),
              ]}
              onChange={(event) =>
                change(
                  'segment',
                  PRIORITY_HOTEL_SEGMENTS.find((value) => value === event.currentTarget.value) ??
                    null,
                )
              }
            />
            <NativeSelect
              label={t('form.adults')}
              value={form.adultsOnlyFrom === null ? NONE : String(form.adultsOnlyFrom)}
              data={[
                { value: NONE, label: t('form.adultsNone') },
                ...ages.map((age) => ({
                  value: String(age),
                  label: t('form.adultsFrom', { age }),
                })),
              ]}
              onChange={(event) =>
                change(
                  'adultsOnlyFrom',
                  event.currentTarget.value === NONE ? null : Number(event.currentTarget.value),
                )
              }
            />
          </Group>
          <NativeSelect
            label={t('form.beach')}
            description={t('form.beachHint')}
            value={form.beachLine === null ? NONE : String(form.beachLine)}
            disabled={form.kind !== 'hotel'}
            data={[
              { value: NONE, label: t('beachLines.none') },
              ...PRIORITY_HOTEL_BEACH_LINES.map((line) => ({
                value: String(line),
                label: t(`beachLines.${beachLineWord(line)!}`),
              })),
            ]}
            onChange={(event) =>
              change(
                'beachLine',
                PRIORITY_HOTEL_BEACH_LINES.find(
                  (line) => String(line) === event.currentTarget.value,
                ) ?? null,
              )
            }
          />
          <Textarea
            label={t('form.note')}
            description={t('form.noteHint', {
              length: [...form.note].length,
              max: PRIORITY_HOTEL_NOTE_MAX,
            })}
            rows={3}
            maxLength={PRIORITY_HOTEL_NOTE_MAX}
            value={form.note}
            onChange={(event) => change('note', event.currentTarget.value)}
          />
          <Checkbox
            label={t('form.active')}
            checked={form.active}
            onChange={(event) => change('active', event.currentTarget.checked)}
          />
          {save.error && (
            <Alert color="red" role="alert">
              {saveErrorMessage(save.error, t, common)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t('form.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
