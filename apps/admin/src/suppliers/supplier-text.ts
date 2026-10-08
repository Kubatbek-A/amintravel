import type {
  CatalogSyncJob,
  CatalogSyncSummary,
  SupplierView,
  SyncSupplierResponse,
} from '@amin/contracts';
import type { TFunction } from 'i18next';
import { formatDateTime, formatDecimal } from '../format.js';

/**
 * How a supplier works, in one word: `working` — the last sync succeeded; `broken` — the supplier
 * refused us (`auth`: a token or the server's IP it does not accept; spec, section 11 — marked not
 * working); `failed` — the last sync failed otherwise; `empty` — no sync has finished yet.
 */
export type SupplierHealth = 'working' | 'broken' | 'failed' | 'empty';

export function supplierHealth(supplier: SupplierView): SupplierHealth {
  const { outcome } = supplier.catalog;
  if (outcome === null) return 'empty';
  if (outcome === 'ok') return 'working';
  return outcome === 'auth' ? 'broken' : 'failed';
}

/** Up to five ids and how many more: `6, 7, 8, 9, 10 и ещё 3`. */
function idList(ids: readonly string[], t: TFunction): string {
  const shown = ids.slice(0, 5).join(', ');
  return ids.length > 5
    ? t('suppliers.moreIds', { ids: shown, more: formatDecimal(ids.length - 5) })
    : shown;
}

/** What the last successful sync saw, read nothing of and held back, a line each. */
function summaryLines(summary: CatalogSyncSummary, t: TFunction): string[] {
  const lines: string[] = [
    t('suppliers.counts', {
      departures: formatDecimal(summary.departures),
      countries: formatDecimal(summary.countries),
      resorts: formatDecimal(summary.resorts),
      meals: formatDecimal(summary.meals),
      hotels: formatDecimal(summary.hotels),
    }),
  ];
  const { skipped, held } = summary;
  if (skipped.resorts + skipped.meals + skipped.hotels > 0) {
    lines.push(
      t('suppliers.skipped', {
        resorts: formatDecimal(skipped.resorts),
        meals: formatDecimal(skipped.meals),
        hotels: formatDecimal(skipped.hotels),
      }),
    );
  }
  if (held.all) lines.push(t('suppliers.heldAll'));
  if (!held.all && held.countries.length > 0) {
    lines.push(
      t('suppliers.heldCountries', {
        hotels: formatDecimal(held.hotels),
        resorts: formatDecimal(held.resorts),
        ids: idList(held.countries, t),
      }),
    );
  }
  if (!held.all && held.departures.length > 0) {
    lines.push(
      t('suppliers.heldDepartures', {
        routes: formatDecimal(held.routes),
        ids: idList(held.departures, t),
      }),
    );
  }
  return lines;
}

/**
 * The state of the supplier's catalog in Russian, a line each: how the last sync ended and when,
 * the last success, what it saw. The server's own sentence about a failure (English, for whoever
 * looks into it) is the last line, as details.
 */
export function catalogLines(supplier: SupplierView, t: TFunction): string[] {
  const { catalog } = supplier;
  if (catalog.outcome === null || catalog.lastAttemptAt === null) {
    return [t('suppliers.neverSynced')];
  }
  const lines: string[] = [];
  if (catalog.outcome !== 'ok') {
    lines.push(
      t(`suppliers.outcomes.${catalog.outcome}`),
      t('suppliers.lastAttempt', { date: formatDateTime(catalog.lastAttemptAt) }),
    );
  }
  if (catalog.lastSuccessAt !== null) {
    lines.push(t('suppliers.lastSuccess', { date: formatDateTime(catalog.lastSuccessAt) }));
  }
  if (catalog.summary !== null) lines.push(...summaryLines(catalog.summary, t));
  if (catalog.outcome !== 'ok' && catalog.error !== null) {
    lines.push(t('suppliers.details', { error: catalog.error }));
  }
  return lines;
}

/** The sync in the queue: queued, running, or waiting for its next attempt and until when. */
export function syncStateText(job: CatalogSyncJob, t: TFunction): string {
  switch (job.state) {
    case 'queued':
      return t('suppliers.sync.queued', { date: formatDateTime(job.requestedAt) });
    case 'running':
      return t('suppliers.sync.running', { date: formatDateTime(job.requestedAt) });
    case 'waiting_retry':
      return t('suppliers.sync.waitingRetry', {
        date: formatDateTime(job.retryAt ?? job.requestedAt),
      });
  }
}

/** What «Обновить каталог» did: queued a sync, or found one already queued, running or waiting. */
export function syncResultText(response: SyncSupplierResponse, t: TFunction): string {
  const { supplier } = response;
  const job = supplier.catalog.job;
  if (response.queued || job === null) return t('suppliers.sync.done', { name: supplier.name });
  switch (job.state) {
    case 'queued':
      return t('suppliers.sync.alreadyQueued', { name: supplier.name });
    case 'running':
      return t('suppliers.sync.alreadyRunning', { name: supplier.name });
    case 'waiting_retry':
      return t('suppliers.sync.alreadyWaiting', {
        name: supplier.name,
        date: formatDateTime(job.retryAt ?? job.requestedAt),
      });
  }
}
