import {
  formatPhoneNumber,
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
  WEEKDAYS,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  choiceLabel,
  formatNumber,
  formatSettingValue,
  readPhoneLines,
  settingHint,
  settingLabel,
  weekdayLabel,
} from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useResetSetting, useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;
type PhonesInput = Extract<SettingInput, { kind: 'phones' }>;
type ChoiceInput = Extract<SettingInput, { kind: 'choice' }>;
type TextsInput = Extract<SettingInput, { kind: 'texts' }>;

/**
 * A number as typed: digits with an optional fraction after `,` or `.`; NaN for anything else, so
 * the setting's schema refuses it. Empty is undefined.
 */
function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}

/** A number as the field shows it: `87,45`. */
const numberText = (value: number): string => String(value).replace('.', ',');

/** True for an object (not a list, not null). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The texts of the fields for a value: `value` for a number, a list of phone numbers (one per line,
 * with the plus sign), a switch (`on` or empty) and a choice; one per currency for the som rates
 * (empty: no rate); `days` (`1,2,3`), `from` and `to` for the hours of work; one per field for texts.
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  switch (input.kind) {
    case 'integer':
      return { value: typeof value === 'number' ? numberText(value) : '' };
    case 'phones': {
      const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
      return { value: numbers.map(formatPhoneNumber).join('\n') };
    }
    case 'rates': {
      const rates = isRecord(value) ? value : {};
      return Object.fromEntries(
        input.currencies.map((currency) => {
          const rate = rates[currency];
          return [currency, typeof rate === 'number' ? numberText(rate) : ''];
        }),
      );
    }
    case 'switch':
      return { value: value === true ? 'on' : '' };
    case 'choice':
      return { value: typeof value === 'string' ? value : (input.options[0] ?? '') };
    case 'workHours': {
      const hours = isRecord(value) ? value : {};
      const days = Array.isArray(hours['days']) ? hours['days'] : [];
      return {
        days: days.filter((day) => typeof day === 'number').join(','),
        from: typeof hours['from'] === 'string' ? hours['from'] : '',
        to: typeof hours['to'] === 'string' ? hours['to'] : '',
      };
    }
    case 'texts': {
      const texts = isRecord(value) ? value : {};
      return Object.fromEntries(
        input.fields.map((field) => {
          const text = texts[field];
          return [field, typeof text === 'string' ? text : ''];
        }),
      );
    }
  }
}

/**
 * The value the texts of the fields make, for the setting's schema to check. A list of numbers is
 * read by `readPhoneLines` before this, so here its lines are numbers. The days of work go in
 * their order, whatever order they were ticked in.
 */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  switch (input.kind) {
    case 'integer':
      return parseNumber(texts['value'] ?? '');
    case 'phones': {
      const read = readPhoneLines(texts['value'] ?? '');
      return 'numbers' in read ? read.numbers : undefined;
    }
    case 'rates':
      return Object.fromEntries(
        input.currencies.flatMap((currency) => {
          const rate = parseNumber(texts[currency] ?? '');
          return rate === undefined ? [] : [[currency, rate]];
        }),
      );
    case 'switch':
      return texts['value'] === 'on';
    case 'choice':
      return texts['value'];
    case 'workHours':
      return {
        days: WEEKDAYS.filter((day) => dayList(texts).includes(day)),
        from: (texts['from'] ?? '').trim(),
        to: (texts['to'] ?? '').trim(),
      };
    case 'texts':
      return Object.fromEntries(input.fields.map((field) => [field, texts[field] ?? '']));
  }
}

/** The days ticked in the field of the hours of work. */
function dayList(texts: Record<string, string>): number[] {
  return (texts['days'] ?? '')
    .split(',')
    .filter((day) => day !== '')
    .map(Number);
}

/**
 * The field a refusal of the schema is about: the currency of a rate, `days`, `from` or `to` of the
 * hours of work, the field of a text; `value` for the settings of one field.
 */
function refusedField(input: SettingInput, path: readonly PropertyKey[]): string {
  if (input.kind === 'rates' || input.kind === 'workHours' || input.kind === 'texts') {
    return String(path[0] ?? 'value');
  }
  return 'value';
}

/** The message of a refused field, by the kind of the setting and the field. */
function fieldError(input: SettingInput, field: string, t: TFunction): string {
  switch (input.kind) {
    case 'integer':
      return t('settings.edit.integerInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
      });
    case 'rates':
      return t('settings.edit.rateInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
        digits: input.fractionDigits,
      });
    case 'phones':
      return t('settings.edit.phonesTooMany', { max: input.maxItems });
    case 'workHours':
      return field === 'days' ? t('settings.edit.daysInvalid') : t('settings.edit.timeInvalid');
    case 'texts':
      return t('settings.edit.textInvalid', { max: input.maxLength });
    case 'switch':
    case 'choice':
      return '';
  }
}

/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again. Switching «Отвечать всем» on asks
 * the administrator to confirm it first (stage 6, part 5): the AI then answers every chat of the
 * number; switching it off asks nothing — that is the way back.
 */
export function EditSettingDialog({
  setting,
  onClose,
}: {
  setting: SettingView & { key: SettingKey };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSetting();
  const reset = useResetSetting();
  const { input } = setting;
  const [texts, setTexts] = useState(() => textsOf(input, setting.value));
  /**
   * Fields whose text the schema refused: `value`, a currency, a part of the hours, a text — each
   * with the message of the schema the panel shows as it is (stage 10, part 4: `params.shown`, a
   * line of the rules of the meal and why), or none: the field's own message.
   */
  const [refused, setRefused] = useState<ReadonlyMap<string, string | undefined>>(new Map());
  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  /** «Отвечать всем» is being switched on: the administrator ticked that they understand. */
  const [confirmed, setConfirmed] = useState(false);
  const confirming =
    setting.key === 'whatsapp.answerAll' && setting.value !== true && texts['value'] === 'on';
  const label = settingLabel(setting.key, t);
  const errorOf = (field: string) =>
    refused.has(field) ? (refused.get(field) ?? fieldError(input, field, t)) : undefined;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (confirming && !confirmed) return;
    if (input.kind === 'phones') {
      const read = readPhoneLines(texts['value'] ?? '');
      setBadLine('line' in read ? t('settings.edit.phonesInvalid', read) : undefined);
      if ('line' in read) return;
    }
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      const refusals = new Map<string, string | undefined>();
      for (const issue of parsed.error.issues) {
        const field = refusedField(input, issue.path);
        const shown =
          issue.code === 'custom' && issue.params?.['shown'] === true ? issue.message : undefined;
        const before = refusals.get(field);
        refusals.set(
          field,
          before === undefined ? shown : shown === undefined ? before : `${before} ${shown}`,
        );
      }
      setRefused(refusals);
      return;
    }
    setRefused(new Map());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
    // A message about the text as it was no longer holds once it changes (stage 3, part 1
    // «Переносы»): it comes back at the next «Сохранить» if the new text is wrong too.
    setBadLine(undefined);
    setRefused((current) => {
      if (!current.has(field)) return current;
      const next = new Map(current);
      next.delete(field);
      return next;
    });
  };

  return (
    <Modal opened onClose={onClose} title={label}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
            {settingHint(setting.key, t)}
          </Text>
          <Text size="xs" c="dimmed">
            {t('settings.defaultIs', { value: formatSettingValue(input, setting.default, t) })}
          </Text>
          {input.kind === 'integer' && (
            <IntegerField
              input={input}
              label={label}
              text={texts['value'] ?? ''}
              error={errorOf('value')}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'phones' && (
            <PhonesField
              input={input}
              text={texts['value'] ?? ''}
              error={badLine ?? errorOf('value')}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'rates' && (
            <>
              <Text size="sm">{t('settings.edit.ratesHint')}</Text>
              {input.currencies.map((currency) => (
                <RateField
                  key={currency}
                  currency={currency}
                  text={texts[currency] ?? ''}
                  error={errorOf(currency)}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
          )}
          {input.kind === 'switch' && (
            <Switch
              label={label}
              checked={texts['value'] === 'on'}
              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
          {confirming && (
            <>
              <Alert color="orange">{t('settings.edit.answerAllWarning')}</Alert>
              <Checkbox
                label={t('settings.edit.answerAllConfirm')}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.currentTarget.checked)}
              />
            </>
          )}
          {input.kind === 'choice' && (
            <ChoiceField
              settingKey={setting.key}
              input={input}
              label={label}
              value={texts['value'] ?? ''}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'workHours' && (
            <WorkHoursField texts={texts} errorOf={errorOf} onChange={setText} />
          )}
          {input.kind === 'texts' && (
            <TextsField
              settingKey={setting.key}
              input={input}
              texts={texts}
              errorOf={errorOf}
              onChange={setText}
            />
          )}
          {update.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(update.error, t)}
            </Alert>
          )}
          {reset.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(reset.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            {(setting.overridden || setting.storedValueIgnored) && (
              <Button
                variant="subtle"
                color="red"
                mr="auto"
                loading={reset.isPending}
                onClick={() => reset.mutate(setting.key, { onSuccess: onClose })}
              >
                {t('settings.reset')}
              </Button>
            )}
            <Button variant="default" onClick={onClose}>
              {t('settings.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending} disabled={confirming && !confirmed}>
              {t('settings.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function IntegerField({
  input,
  label,
  text,
  error,
  onChange,
}: {
  input: IntegerInput;
  label: string;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={label}
      description={t('settings.edit.integerRange', {
        min: t(`settings.units.${input.unit}`, { value: formatNumber(input.min) }),
        max: t(`settings.units.${input.unit}`, { value: formatNumber(input.max) }),
      })}
      inputMode="numeric"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

function RateField({
  currency,
  text,
  error,
  onChange,
}: {
  currency: KgsRateCurrency;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={t('settings.edit.rateLabel', { currency })}
      inputMode="decimal"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
    />
  );
}

function PhonesField({
  input,
  text,
  error,
  onChange,
}: {
  input: PhonesInput;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Textarea
      label={t('settings.edit.phonesLabel')}
      description={t('settings.edit.phonesHint')}
      // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
      rows={Math.min(input.maxItems, 6)}
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

/** One of the options the code has: a list of the browser's own, readable by every reader. */
function ChoiceField({
  settingKey,
  input,
  label,
  value,
  onChange,
}: {
  settingKey: SettingKey;
  input: ChoiceInput;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <NativeSelect
      label={label}
      data={input.options.map((option) => ({
        value: option,
        label: choiceLabel(settingKey, option, t),
      }))}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      data-autofocus
    />
  );
}

/** The days of work, a box each, and the hours, `ЧЧ:ММ`, by Bishkek time. */
function WorkHoursField({
  texts,
  errorOf,
  onChange,
}: {
  texts: Record<string, string>;
  errorOf: (field: string) => string | undefined;
  onChange: (field: string, text: string) => void;
}) {
  const { t } = useTranslation();
  const days = dayList(texts);
  return (
    <>
      <Checkbox.Group
        label={t('settings.edit.daysLabel')}
        value={days.map(String)}
        onChange={(ticked) => onChange('days', ticked.join(','))}
        error={errorOf('days')}
      >
        <Group gap="sm" mt={4}>
          {WEEKDAYS.map((day) => (
            <Checkbox key={day} value={String(day)} label={weekdayLabel(day)} />
          ))}
        </Group>
      </Checkbox.Group>
      <Group grow align="flex-start">
        <TextInput
          label={t('settings.edit.fromLabel')}
          description={t('settings.edit.timeHint')}
          inputMode="numeric"
          value={texts['from'] ?? ''}
          onChange={(event) => onChange('from', event.currentTarget.value)}
          error={errorOf('from')}
        />
        <TextInput
          label={t('settings.edit.toLabel')}
          description={t('settings.edit.timeHint')}
          inputMode="numeric"
          value={texts['to'] ?? ''}
          onChange={(event) => onChange('to', event.currentTarget.value)}
          error={errorOf('to')}
        />
      </Group>
    </>
  );
}

/** The lines of the field of a text, by the setting; 3 for another. */
const TEXT_ROWS: Partial<Record<SettingKey, number>> = {
  'ai.seasonNotes': 9,
  'search.defaultMeals': 5,
  // Stage 10, part 31.
  'search.countrySuppliers': 4,
  // Stage 10, part 11.
  'ai.mealWords': 10,
  'search.directionNames': 6,
  // Stage 10, part 110.
  'search.countryDepartures': 3,
  // Stage 10, part 58.
  'search.supplierSearchPages': 3,
  'ai.mandatoryHandoff': 5,
  'search.defaultDeparture': 1,
  'search.nightFlightUntil': 1,
  'search.lateArrivalFrom': 1,
  'search.earlyDepartureUntil': 1,
  'ai.listPriceLine': 1,
};

/** The label of a field of a text of the setting; the field's name for one the panel has no words of. */
function textFieldLabel(settingKey: SettingKey, field: string, t: TFunction): string {
  switch (`${settingKey}:${field}`) {
    case 'business.replyPromise:workHours':
      return t('settings.edit.replyPromise.workHours');
    case 'business.replyPromise:offHours':
      return t('settings.edit.replyPromise.offHours');
    case 'storage.privacyOperator:name':
      return t('settings.edit.privacyOperator.name');
    case 'storage.privacyOperator:address':
      return t('settings.edit.privacyOperator.address');
    case 'storage.privacyOperator:contact':
      return t('settings.edit.privacyOperator.contact');
    case 'ai.stoppedDestinations:countries':
      return t('settings.edit.stoppedDestinations.countries');
    case 'ai.stoppedDestinations:reason':
      return t('settings.edit.stoppedDestinations.reason');
    case 'ai.seasonNotes:notes':
      return t('settings.edit.seasonNotes.notes');
    case 'search.fallbackDepartures:cities':
      return t('settings.edit.fallbackDepartures.cities');
    case 'search.defaultMeals:rules':
      return t('settings.edit.defaultMeals.rules');
    case 'search.noDirectionCountries:countries':
      return t('settings.edit.noDirectionCountries.countries');
    case 'hotels.bookingPhotoCountries:countries':
      return t('settings.edit.bookingPhotoCountries.countries');
    case 'search.countrySuppliers:main':
      return t('settings.edit.countrySuppliers.main');
    case 'search.countrySuppliers:countries':
      return t('settings.edit.countrySuppliers.countries');
    case 'search.defaultDeparture:city':
      return t('settings.edit.defaultDeparture.city');
    case 'search.nightFlightUntil:time':
    case 'search.lateArrivalFrom:time':
    case 'search.earlyDepartureUntil:time':
      return t('settings.edit.timeOfDay');
    case 'search.directionNames:names':
      return t('settings.edit.directionNames.names');
    case 'search.countryDepartures:departures':
      return t('settings.edit.countryDepartures.departures');
    case 'search.supplierSearchPages:pages':
      return t('settings.edit.supplierSearchPages.pages');
    case 'ai.mandatoryHandoff:cases':
      return t('settings.edit.mandatoryHandoff.cases');
    case 'ai.mealWords:words':
      return t('settings.edit.mealWords.words');
    case 'ai.listPriceLine:line':
      return t('settings.edit.listPriceLine.line');
    default:
      return field;
  }
}

/** A text for each field of the setting, with how many characters it may have. */
function TextsField({
  settingKey,
  input,
  texts,
  errorOf,
  onChange,
}: {
  settingKey: SettingKey;
  input: TextsInput;
  texts: Record<string, string>;
  errorOf: (field: string) => string | undefined;
  onChange: (field: string, text: string) => void;
}) {
  const { t } = useTranslation();
  return input.fields.map((field) => (
    <Textarea
      key={field}
      label={textFieldLabel(settingKey, field, t)}
      description={t('settings.edit.textHint', { max: input.maxLength })}
      rows={TEXT_ROWS[settingKey] ?? 3}
      maxLength={input.maxLength}
      value={texts[field] ?? ''}
      onChange={(event) => onChange(field, event.currentTarget.value)}
      error={errorOf(field)}
    />
  ));
}
