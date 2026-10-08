import type { SupplierErrorKind } from '@amin/contracts';
import type { TFunction } from 'i18next';

/** A supplier's failure in a few words (`Нет доступа`). */
export function supplierErrorLabel(code: SupplierErrorKind, t: TFunction): string {
  return t(`errorLog.codes.${code}.label`);
}

/** What the failure means and what to do about it, in a sentence or two. */
export function supplierErrorHint(code: SupplierErrorKind, t: TFunction): string {
  return t(`errorLog.codes.${code}.hint`);
}

/** The texts of the application's queues, by queue (`APP_QUEUES` of the API). */
const QUEUE_TEXTS = {
  'cleanup.run': 'cleanup',
  'catalog.sync': 'catalogSync',
  'catalog.sync-all': 'catalogSyncAll',
} as const;

const isKnownQueue = (name: string): name is keyof typeof QUEUE_TEXTS =>
  Object.hasOwn(QUEUE_TEXTS, name);

/** A queue by what its jobs do; one the panel does not know, by its name. */
export function queueLabel(name: string | null, t: TFunction): string {
  if (name === null) return t('errorLog.jobs.noSource');
  return isKnownQueue(name) ? t(`errorLog.jobs.queues.${QUEUE_TEXTS[name]}`) : name;
}

const secondsFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

/** `1234` → `1,2 с`. */
export function formatDuration(ms: number, t: TFunction): string {
  return t('errorLog.suppliers.seconds', { value: secondsFormat.format(ms / 1000) });
}
