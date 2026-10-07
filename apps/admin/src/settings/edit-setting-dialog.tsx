import {
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, settingHint, settingLabel } from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;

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
 * The texts of the fields for a value: `value` for a number, one per currency for the som rates
 * (empty: no rate).
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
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

/** The value the texts of the fields make, for the setting's schema to check. */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  if (input.kind === 'integer') return parseNumber(texts['value'] ?? '');
  return Object.fromEntries(
    input.currencies.flatMap((currency) => {
      const rate = parseNumber(texts[currency] ?? '');
      return rate === undefined ? [] : [[currency, rate]];
    }),
  );
}

/** The message of a refused field, by the kind of the setting. */
function fieldError(input: SettingInput, t: TFunction): string {
  return input.kind === 'integer'
    ? t('settings.edit.integerInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
      })
    : t('settings.edit.rateInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
        digits: input.fractionDigits,
      });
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

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(
        new Set(
          parsed.error.issues.map((issue) =>
            input.kind === 'integer' ? 'value' : String(issue.path[0] ?? ''),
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
  };

  return (
    <Modal opened onClose={onClose} title={settingLabel(setting.key, t)}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' ? (
            <IntegerField
              input={input}
              label={settingLabel(setting.key, t)}
              text={texts['value'] ?? ''}
              error={refused.has('value') ? fieldError(input, t) : undefined}
              onChange={(text) => setText('value', text)}
            />
          ) : (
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
