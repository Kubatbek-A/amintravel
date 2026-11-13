import { describe, expect, it } from 'vitest';
import type { SystemAlertKind } from '../db/schema.js';
import { type BackupStatus, parseBackupStatus } from './backup-status.js';
import {
  AREA_OF,
  alertCode,
  type ChannelReading,
  evaluate,
  pingBody,
  type Readings,
  Streaks,
  WATCHED_KINDS,
  WORKER_AREAS,
} from './system-rules.js';

const NOW = new Date('2026-10-17T08:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GB = 1024 ** 3;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const iso = (ms: number) => ago(ms).toISOString();
const NONE: ReadonlySet<SystemAlertKind> = new Set();
const open = (...kinds: SystemAlertKind[]): ReadonlySet<SystemAlertKind> => new Set(kinds);

const WORKING: ChannelReading = {
  session: 'WORKING',
  sessionSince: ago(HOUR),
  checkedAt: ago(30_000),
  restriction: null,
  restrictedUntil: null,
  connected: true,
};

const verdict = (readings: Readings, kind: SystemAlertKind, isOpen = NONE) =>
  evaluate(readings, isOpen, NOW).get(kind);

const status = (
  backup: Partial<BackupStatus['backup']> | null,
  check?: Partial<BackupStatus['check']> | null,
): BackupStatus => ({
  version: 1,
  backup:
    backup === null
      ? null
      : { outcome: 'ok', target: 'local', lastOkAt: iso(2 * HOUR), error: null, ...backup },
  check:
    check === null
      ? null
      : { outcome: 'ok', target: 'local', lastOkAt: iso(24 * HOUR), error: null, ...check },
});

/** The rules of system.watch (stage 6, part 2; the map of stage 6, section 3б). */
describe('the rules of the alerts', () => {
  it('reads every rule of the map, and the probe only by hand', () => {
    // Stage 9, part 3: `model_rate_limited`.
    expect(WATCHED_KINDS).toHaveLength(18);
    expect(WATCHED_KINDS).not.toContain('probe');
  });

  it('WhatsApp: down for five minutes, a silent watchdog, unlinked, restricted', () => {
    expect(verdict({ channel: WORKING }, 'whatsapp_down')).toBeNull();
    expect(
      verdict(
        { channel: { ...WORKING, session: 'FAILED', sessionSince: ago(4 * MINUTE) } },
        'whatsapp_down',
      ),
    ).toBeNull();
    expect(
      verdict(
        { channel: { ...WORKING, session: 'unavailable', sessionSince: ago(6 * MINUTE) } },
        'whatsapp_down',
      ),
    ).toEqual({ code: 'unavailable', value: 6 });
    expect(
      verdict({ channel: { ...WORKING, checkedAt: ago(4 * MINUTE) } }, 'whatsapp_down'),
    ).toEqual({
      code: 'watchdog_silent',
      value: 4,
    });
    expect(
      verdict({ channel: { ...WORKING, session: 'SCAN_QR_CODE' } }, 'whatsapp_unpaired'),
    ).toEqual({ code: 'scan_qr_code', value: null });
    // Never linked yet: waiting for the first QR code is no alert.
    expect(
      verdict(
        { channel: { ...WORKING, session: 'SCAN_QR_CODE', connected: false } },
        'whatsapp_unpaired',
      ),
    ).toBeNull();
    expect(
      verdict(
        {
          channel: {
            ...WORKING,
            restriction: 'timelock',
            restrictedUntil: new Date(NOW.getTime() + 30 * MINUTE),
          },
        },
        'whatsapp_restricted',
      ),
    ).toEqual({ code: 'timelock', value: 30 });
    // No WAHA here, or the watchdog never looked: all clean.
    for (const kind of ['whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted'] as const) {
      expect(verdict({ channel: null }, kind)).toBeNull();
    }
  });

  it('OpenAI: a refusal within 10 minutes with no success after it; open until a success', () => {
    const openai = {
      lastQuotaAt: ago(3 * MINUTE),
      lastKeyAt: null,
      lastOkAt: ago(HOUR),
      failedRuns: 0,
      rateLimited: 0,
      rateLimitedRecent: 0,
    };
    expect(verdict({ openai }, 'openai_quota')).toEqual({ code: 'quota_exceeded', value: null });
    expect(verdict({ openai }, 'openai_key')).toBeNull();
    const later = { ...openai, lastQuotaAt: ago(40 * MINUTE) };
    expect(verdict({ openai: later }, 'openai_quota')).toBeNull();
    expect(verdict({ openai: later }, 'openai_quota', open('openai_quota'))).toEqual({
      code: 'quota_exceeded',
      value: null,
    });
    const healed = { ...openai, lastOkAt: ago(MINUTE) };
    expect(verdict({ openai: healed }, 'openai_quota', open('openai_quota'))).toBeNull();
    expect(
      verdict({ openai: { ...openai, lastQuotaAt: null, lastKeyAt: ago(MINUTE) } }, 'openai_key'),
    ).toEqual({ code: 'unauthorized', value: null });
  });

  it('the AI fails: 3 passes within 15 minutes open it, none closes it', () => {
    const runs = (failedRuns: number) => ({
      openai: {
        lastQuotaAt: null,
        lastKeyAt: null,
        lastOkAt: null,
        failedRuns,
        rateLimited: 0,
        rateLimitedRecent: 0,
      },
    });
    expect(verdict(runs(2), 'ai_failing')).toBeNull();
    expect(verdict(runs(3), 'ai_failing')).toEqual({ code: null, value: 3 });
    expect(verdict(runs(1), 'ai_failing', open('ai_failing'))).toEqual({ code: null, value: 1 });
    expect(verdict(runs(0), 'ai_failing', open('ai_failing'))).toBeNull();
  });

  it('the limit of the model: 3 passes in a row within 10 minutes open it, the first success closes it (stage 9, part 3)', () => {
    const limited = (rateLimited: number, rateLimitedRecent = rateLimited) => ({
      openai: {
        lastQuotaAt: null,
        lastKeyAt: null,
        lastOkAt: null,
        failedRuns: 0,
        rateLimited,
        rateLimitedRecent,
      },
    });
    expect(verdict(limited(2), 'model_rate_limited')).toBeNull();
    expect(verdict(limited(3), 'model_rate_limited')).toEqual({ code: null, value: 3 });
    expect(verdict(limited(5), 'model_rate_limited')).toEqual({ code: null, value: 5 });
    // Three since the last success, but not within 10 minutes: not yet.
    expect(verdict(limited(3, 1), 'model_rate_limited')).toBeNull();
    // Open: stays while no pass succeeded since; a success leaves none since it.
    expect(verdict(limited(1, 0), 'model_rate_limited', open('model_rate_limited'))).toEqual({
      code: null,
      value: 1,
    });
    expect(verdict(limited(0), 'model_rate_limited', open('model_rate_limited'))).toBeNull();
  });

  it('the daily limit of the AI: spent or not', () => {
    expect(verdict({ budget: { spentUsd: 4.99, budgetUsd: 5 } }, 'ai_budget')).toBeNull();
    expect(verdict({ budget: { spentUsd: 5.01, budgetUsd: 5 } }, 'ai_budget')).toEqual({
      code: null,
      value: 501,
    });
  });

  it('the suppliers: an auth within the hour, a catalog not synced for 48 hours', () => {
    const suppliers = {
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 0,
      staleSupplier: null,
    };
    expect(verdict({ suppliers }, 'supplier_auth')).toEqual({ code: 'kompas', value: 2 });
    expect(verdict({ suppliers }, 'catalog_stale')).toBeNull();
    expect(
      verdict(
        { suppliers: { ...suppliers, staleCatalogs: 1, staleSupplier: 'crystalbay' } },
        'catalog_stale',
      ),
    ).toEqual({ code: 'crystalbay', value: 1 });
  });

  it('the queue: a waiting job, dead letters, failed deliveries, lost messages', () => {
    const queue = { stuckJobs: 0, stuckQueue: null, deadLetters: 0, failedDeliveries: 2 };
    expect(verdict({ queue }, 'queue_stuck')).toBeNull();
    expect(
      verdict({ queue: { ...queue, stuckJobs: 4, stuckQueue: 'ai.reply' } }, 'queue_stuck'),
    ).toEqual({
      code: 'ai.reply',
      value: 4,
    });
    expect(verdict({ queue: { ...queue, deadLetters: 1 } }, 'dead_letter')).toEqual({
      code: null,
      value: 1,
    });
    expect(verdict({ queue }, 'delivery_failed')).toBeNull();
    expect(verdict({ queue: { ...queue, failedDeliveries: 3 } }, 'delivery_failed')).toEqual({
      code: null,
      value: 3,
    });
    expect(
      verdict(
        { queue: { ...queue, failedDeliveries: 1 } },
        'delivery_failed',
        open('delivery_failed'),
      ),
    ).toEqual({
      code: null,
      value: 1,
    });
    expect(verdict({ lostMessages: 2 }, 'lost_messages')).toEqual({ code: null, value: 2 });
    expect(verdict({ lostMessages: 0 }, 'lost_messages')).toBeNull();
    expect(verdict({ lostMessages: null }, 'lost_messages')).toBeNull();
  });

  it('the disk: below 15 % or 5 GB opens it, above 20 % and 6 GB closes it', () => {
    const disk = (freeGb: number, totalGb: number) => ({
      disk: { freeBytes: freeGb * GB, totalBytes: totalGb * GB },
    });
    expect(verdict(disk(14, 100), 'disk_low')).toEqual({ code: null, value: 14 });
    expect(verdict(disk(4, 20), 'disk_low')).toEqual({ code: null, value: 20 });
    expect(verdict(disk(18, 100), 'disk_low')).toBeNull();
    expect(verdict(disk(18, 100), 'disk_low', open('disk_low'))).toEqual({ code: null, value: 18 });
    expect(verdict(disk(21, 100), 'disk_low', open('disk_low'))).toBeNull();
    expect(verdict({ disk: null }, 'disk_low')).toBeNull();
  });

  it('the backups: missing, off, failed, stale — and the restore check the same way', () => {
    const backup = (reading: Readings['backup'], kind: SystemAlertKind) =>
      verdict({ backup: reading }, kind);
    expect(backup(status({}), 'backup_stale')).toBeNull();
    expect(backup(status({}), 'backup_check_stale')).toBeNull();
    expect(backup('missing', 'backup_stale')).toEqual({ code: 'missing', value: null });
    expect(backup('unreadable', 'backup_stale')).toEqual({ code: 'unreadable', value: null });
    expect(backup(status(null), 'backup_stale')).toEqual({ code: 'missing', value: null });
    expect(backup(status({ outcome: 'off', lastOkAt: null }), 'backup_stale')).toEqual({
      code: 'off',
      value: null,
    });
    expect(
      backup(status({ outcome: 'off', lastOkAt: null }, null), 'backup_check_stale'),
    ).toBeNull();
    expect(backup(status({ outcome: 'failed', error: 'disk_space' }), 'backup_stale')).toEqual({
      code: 'disk_space',
      value: 2,
    });
    expect(backup(status({ lastOkAt: iso(27 * HOUR) }), 'backup_stale')).toEqual({
      code: 'stale',
      value: 27,
    });
    expect(backup(status({}, null), 'backup_check_stale')).toEqual({
      code: 'missing',
      value: null,
    });
    expect(backup(status({}, { lastOkAt: iso(9 * 24 * HOUR) }), 'backup_check_stale')).toEqual({
      code: 'stale',
      value: 216,
    });
    expect(
      backup(status({}, { outcome: 'failed', error: 'repo_check' }), 'backup_check_stale'),
    ).toEqual({
      code: 'repo_check',
      value: 24,
    });
    expect(backup(null, 'backup_stale')).toBeNull();
  });

  it('the panel from outside: down with its code', () => {
    expect(verdict({ public: { ok: true, code: null } }, 'public_down')).toBeNull();
    expect(verdict({ public: { ok: false, code: 'http_502' } }, 'public_down')).toEqual({
      code: 'http_502',
      value: null,
    });
    expect(verdict({ public: null }, 'public_down')).toBeNull();
  });

  it('says nothing of a group it could not read', () => {
    const verdicts = evaluate({ budget: { spentUsd: 0, budgetUsd: 5 } }, NONE, NOW);
    expect([...verdicts.keys()]).toEqual(['ai_budget']);
  });
});

describe('the status of the backups', () => {
  it('reads what backup.sh writes, and nothing else', () => {
    const text =
      '{"version":1,"backup":{"outcome":"ok","target":"local","startedAt":"2026-10-16T21:00:01Z","finishedAt":"2026-10-16T21:00:22Z","durationSeconds":21,"lastOkAt":"2026-10-16T21:00:22Z","error":null,"messages":12},"check":null}\n';
    expect(parseBackupStatus(text)).toEqual({
      version: 1,
      backup: { outcome: 'ok', target: 'local', lastOkAt: '2026-10-16T21:00:22Z', error: null },
      check: null,
    });
    expect(parseBackupStatus('{"version":2}')).toBe('unreadable');
    expect(parseBackupStatus('not json')).toBe('unreadable');
  });
});

describe('the hysteresis of the alerts', () => {
  it('opens after two findings in a row, closes after three clean checks in a row', () => {
    const streaks = new Streaks();
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('dead_letter', false, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('open');
    expect(streaks.step('dead_letter', true, true)).toBe('seen');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', true, true)).toBe('seen');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('resolve');
  });

  it('the panel from outside: three to open, two to close', () => {
    const streaks = new Streaks();
    expect(streaks.step('public_down', true, false)).toBe('none');
    expect(streaks.step('public_down', true, false)).toBe('none');
    expect(streaks.step('public_down', true, false)).toBe('open');
    expect(streaks.step('public_down', false, true)).toBe('none');
    expect(streaks.step('public_down', false, true)).toBe('resolve');
  });

  it('keeps the count of each kind apart', () => {
    const streaks = new Streaks();
    expect(streaks.step('disk_low', true, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('disk_low', true, false)).toBe('open');
  });
});

describe('what goes to the monitor', () => {
  it('names each kind by its area; the backups are pinged by their scripts', () => {
    expect(AREA_OF.openai_key).toBe('amin-openai');
    expect(AREA_OF.queue_stuck).toBe('amin-queue');
    expect(AREA_OF.backup_stale).toBe('amin-backup');
    expect(WORKER_AREAS).not.toContain('amin-backup');
    expect(WORKER_AREAS).not.toContain('amin-backup-check');
    expect(WORKER_AREAS).not.toContain('amin-heartbeat');
  });

  it('puts the kind and the code of each alert in the body, sorted, and nothing else', () => {
    expect(
      pingBody([
        { kind: 'queue_stuck', code: 'ai.reply' },
        { kind: 'dead_letter', code: null },
      ]),
    ).toBe('dead_letter -\nqueue_stuck ai.reply');
    expect(pingBody([])).toBe('ok');
  });

  it('keeps a code to the words of the rules', () => {
    expect(alertCode('SCAN_QR_CODE')).toBe('scan_qr_code');
    expect(alertCode('ai.reply')).toBe('ai.reply');
    expect(alertCode('two words')).toBe('other');
    expect(alertCode(null)).toBeNull();
  });
});
