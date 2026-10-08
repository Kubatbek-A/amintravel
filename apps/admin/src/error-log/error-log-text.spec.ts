import { SUPPLIER_ERROR_KINDS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  formatDuration,
  queueLabel,
  supplierErrorHint,
  supplierErrorLabel,
} from './error-log-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the «Ошибки» section', () => {
  it.each(SUPPLIER_ERROR_KINDS)('says in plain words what %s means', (code) => {
    expect(i18n.exists(`errorLog.codes.${code}.label`)).toBe(true);
    expect(i18n.exists(`errorLog.codes.${code}.hint`)).toBe(true);
    expect(supplierErrorLabel(code, t)).not.toBe(supplierErrorHint(code, t));
  });

  it('names the queues of the application by what their jobs do, and others by their name', () => {
    expect(queueLabel('catalog.sync', t)).toBe('Обновление каталога поставщика');
    expect(queueLabel('catalog.sync-all', t)).toBe('Ежедневное обновление каталогов');
    expect(queueLabel('cleanup.run', t)).toBe('Очистка старых данных');
    expect(queueLabel('message.send', t)).toBe('message.send');
    expect(queueLabel('toString', t)).toBe('toString');
    expect(queueLabel(null, t)).toBe('Неизвестная очередь');
  });

  it('shows how long a request took in seconds', () => {
    expect(formatDuration(1234, t)).toBe('1,2 с');
    expect(formatDuration(15_000, t)).toBe('15 с');
  });
});
