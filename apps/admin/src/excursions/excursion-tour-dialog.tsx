import {
  EXCURSION_CITY_MAX,
  EXCURSION_COUNTRY_MAX,
  EXCURSION_FACTS_MAX,
  EXCURSION_FEE_MAX,
  EXCURSION_INCLUDES_MAX,
  EXCURSION_NAME_MAX,
  EXCURSION_NIGHTS_MAX,
  EXCURSION_NOTE_MAX,
  EXCURSION_PARTNER_MAX,
  EXCURSION_PROGRAM_MAX,
  EXCURSION_ROUTE_MAX,
  type ExcursionTour,
  ExcursionTourErrorCode,
  type ExcursionTourInput,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Checkbox,
  Divider,
  Group,
  Loader,
  Modal,
  NumberInput,
  SimpleGrid,
  Stack,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { SEARCH_LOOK } from '../theme.js';
import { ExcursionTourMedia } from './excursion-media.js';
import { useExcursionsTranslation } from './excursions-i18n.js';
import { useExcursionTour, useSaveExcursionTour } from './use-excursions.js';

/** The fields as the form keeps them: texts as typed. */
interface TourForm {
  name: string;
  country: string;
  route: string;
  departureCity: string;
  nights: number;
  includes: string;
  arrivalFee: string;
  singleFee: string;
  program: string;
  partner: string;
  note: string;
  facts: string;
  active: boolean;
}

function formOf(tour: ExcursionTour | null): TourForm {
  return {
    name: tour?.name ?? '',
    country: tour?.country ?? '',
    route: tour?.route ?? '',
    departureCity: tour?.departureCity ?? 'Бишкек',
    nights: tour?.nights ?? 7,
    includes: tour?.includes ?? '',
    arrivalFee: tour?.arrivalFee ?? '',
    singleFee: tour?.singleFee ?? '',
    program: tour?.program ?? '',
    partner: tour?.partner ?? '',
    note: tour?.note ?? '',
    facts: tour?.facts ?? '',
    active: tour?.active ?? true,
  };
}

/** A text of the form as the API takes it: trimmed, empty — none. */
const textOf = (value: string): string | null => (value.trim() === '' ? null : value.trim());

function inputOfForm(form: TourForm): ExcursionTourInput {
  return {
    name: form.name.trim(),
    country: form.country.trim(),
    route: form.route.trim(),
    departureCity: form.departureCity.trim(),
    nights: form.nights,
    includes: textOf(form.includes),
    arrivalFee: textOf(form.arrivalFee),
    singleFee: textOf(form.singleFee),
    program: textOf(form.program),
    partner: textOf(form.partner),
    note: textOf(form.note),
    facts: textOf(form.facts),
    active: form.active,
  };
}

function saveErrorMessage(error: unknown, t: TFunction<'excursions'>, common: TFunction): string {
  if (isApiRequestError(error, ExcursionTourErrorCode.exists)) return t('form.exists');
  if (isApiRequestError(error, ExcursionTourErrorCode.notFound)) return t('form.notFound');
  if (isApiRequestError(error) && error.status === 400) return t('form.rejected');
  return errorMessage(error, common);
}

/** The form of a tour, once its texts are known. */
function TourFields({ tour, onClose }: { tour: ExcursionTour | null; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const save = useSaveExcursionTour();
  const [form, setForm] = useState(() => formOf(tour));
  const [tried, setTried] = useState(false);
  const change = <K extends keyof TourForm>(field: K, value: TourForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));
  const required = (value: string) =>
    tried && value.trim() === '' ? t('form.required') : undefined;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if ([form.name, form.country, form.route, form.departureCity].some((v) => v.trim() === '')) {
      return;
    }
    save.mutate({ id: tour?.id ?? null, tour: inputOfForm(form) }, { onSuccess: onClose });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack>
        <TextInput
          label={t('form.name')}
          description={t('form.nameHint')}
          value={form.name}
          maxLength={EXCURSION_NAME_MAX}
          onChange={(event) => change('name', event.currentTarget.value)}
          error={required(form.name)}
          data-autofocus
        />
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <TextInput
            label={t('form.country')}
            description={t('form.countryHint')}
            value={form.country}
            maxLength={EXCURSION_COUNTRY_MAX}
            onChange={(event) => change('country', event.currentTarget.value)}
            error={required(form.country)}
          />
          <TextInput
            label={t('form.departureCity')}
            value={form.departureCity}
            maxLength={EXCURSION_CITY_MAX}
            onChange={(event) => change('departureCity', event.currentTarget.value)}
            error={required(form.departureCity)}
          />
          <NumberInput
            label={t('form.nights')}
            value={form.nights}
            min={1}
            max={EXCURSION_NIGHTS_MAX}
            allowDecimal={false}
            onChange={(value) => change('nights', typeof value === 'number' ? value : 1)}
          />
        </SimpleGrid>
        <TextInput
          label={t('form.route')}
          description={t('form.routeHint')}
          value={form.route}
          maxLength={EXCURSION_ROUTE_MAX}
          onChange={(event) => change('route', event.currentTarget.value)}
          error={required(form.route)}
        />
        <Textarea
          label={t('form.includes')}
          description={t('form.includesHint')}
          autosize
          minRows={3}
          maxRows={8}
          maxLength={EXCURSION_INCLUDES_MAX}
          value={form.includes}
          onChange={(event) => change('includes', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.arrivalFee')}
          description={t('form.arrivalFeeHint')}
          value={form.arrivalFee}
          maxLength={EXCURSION_FEE_MAX}
          onChange={(event) => change('arrivalFee', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.singleFee')}
          description={t('form.singleFeeHint')}
          value={form.singleFee}
          maxLength={EXCURSION_FEE_MAX}
          onChange={(event) => change('singleFee', event.currentTarget.value)}
        />
        <Textarea
          label={t('form.program')}
          description={t('form.programHint', {
            length: [...form.program].length,
            max: EXCURSION_PROGRAM_MAX,
          })}
          autosize
          minRows={4}
          maxRows={14}
          maxLength={EXCURSION_PROGRAM_MAX}
          value={form.program}
          onChange={(event) => change('program', event.currentTarget.value)}
        />
        <Textarea
          label={t('form.facts')}
          description={t('form.factsHint')}
          autosize
          minRows={3}
          maxRows={10}
          maxLength={EXCURSION_FACTS_MAX}
          value={form.facts}
          onChange={(event) => change('facts', event.currentTarget.value)}
        />
        <TextInput
          label={t('form.partner')}
          description={t('form.partnerHint')}
          value={form.partner}
          maxLength={EXCURSION_PARTNER_MAX}
          onChange={(event) => change('partner', event.currentTarget.value)}
        />
        <Textarea
          label={t('form.note')}
          description={t('form.noteHint')}
          rows={2}
          maxLength={EXCURSION_NOTE_MAX}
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
  );
}

/**
 * The window of an excursion tour (stage 10, part 97): a new one (`id` null), or a tour of the list
 * read whole first (the list has no texts). The name, the country, the route and the city are
 * required (said once a save was tried).
 */
export function ExcursionTourDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, common } = useExcursionsTranslation();
  const tour = useExcursionTour(id);
  // Stage 10, part 99: the managers work from their phones — the window takes the whole screen.
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  return (
    <Modal
      opened
      onClose={onClose}
      title={id === null ? t('form.newTitle') : t('form.editTitle')}
      size="xl"
      fullScreen={phone}
      // A click beside the window must not lose what was typed: Esc and «Отмена» close it.
      closeOnClickOutside={false}
    >
      {id === null ? (
        <TourFields tour={null} onClose={onClose} />
      ) : tour.data !== undefined ? (
        <Stack>
          <TourFields tour={tour.data} onClose={onClose} />
          <Divider />
          <ExcursionTourMedia tour={tour.data} />
        </Stack>
      ) : tour.isError ? (
        <Alert color="red" role="alert">
          {errorMessage(tour.error, common)}
        </Alert>
      ) : (
        <Center py="md">
          <Loader aria-label={common('app.loading')} />
        </Center>
      )}
    </Modal>
  );
}
