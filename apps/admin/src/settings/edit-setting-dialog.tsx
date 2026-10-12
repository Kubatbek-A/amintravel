import {
  formatPhoneNumber,
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, readPhoneLines, settingHint, settingLabel } from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;
type PhonesInput = Extract<SettingInput, { kind: 'phones' }>;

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

/**
 * The texts of the fields for a value: `value` for a number and for a list of phone numbers (one
 * per line, with the plus sign), one per currency for the som rates (empty: no rate). The kinds the
 * section does not change yet (`isEditable`) have none.
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
  if (input.kind === 'phones') {
    const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    return { value: numbers.map(formatPhoneNumber).join('\n') };
  }
  if (input.kind !== 'rates') return {};
  const rates = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return Object.fromEntries(
    input.currencies.map((currency) => {
      const rate = rates[currency];
      return [currency, typeof rate === 'number' ? numberText(rate) : ''];
    }),
  );
}

/**
 * The value the texts of the fields make, for the setting's schema to check. A list of numbers is
 * read by `readPhoneLines` before this, so here its lines are numbers.
 */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  if (input.kind === 'integer') return parseNumber(texts['value'] ?? '');
  if (input.kind === 'phones') {
    const read = readPhoneLines(texts['value'] ?? '');
    return 'numbers' in read ? read.numbers : undefined;
  }
  if (input.kind !== 'rates') return undefined;
  return Object.fromEntries(
    input.currencies.flatMap((currency) => {
      const rate = parseNumber(texts[currency] ?? '');
      return rate === undefined ? [] : [[currency, rate]];
    }),
  );
}

/** The message of a refused field, by the kind of the setting. */
function fieldError(input: SettingInput, t: TFunction): string {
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
    case 'switch':
    case 'choice':
    case 'workHours':
    case 'texts':
      return '';
  }
}

/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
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
  const { input } = setting;
  const [texts, setTexts] = useState(() => textsOf(input, setting.value));
  /** Fields whose text the schema refused: `value`, or a currency. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
      const read = readPhoneLines(texts['value'] ?? '');
      setBadLine('line' in read ? t('settings.edit.phonesInvalid', read) : undefined);
      if ('line' in read) return;
    }
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(
        new Set(
          parsed.error.issues.map((issue) =>
            input.kind === 'rates' ? String(issue.path[0] ?? '') : 'value',
          ),
        ),
      );
      return;
    }
    setRefused(new Set());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
    // A message about the text as it was no longer holds once it changes (stage 3, part 1
    // «Переносы»): it comes back at the next «Сохранить» if the new text is wrong too.
    setBadLine(undefined);
    setRefused((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  return (
    <Modal opened onClose={onClose} title={settingLabel(setting.key, t)}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' && (
            <IntegerField
              input={input}
              label={settingLabel(setting.key, t)}
              text={texts['value'] ?? ''}
              error={refused.has('value') ? fieldError(input, t) : undefined}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'phones' && (
            <PhonesField
              input={input}
              text={texts['value'] ?? ''}
              error={badLine ?? (refused.has('value') ? fieldError(input, t) : undefined)}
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
                  error={refused.has(currency) ? fieldError(input, t) : undefined}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
          )}
          {update.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('settings.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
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
