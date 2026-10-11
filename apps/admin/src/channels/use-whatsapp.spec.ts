import { describe, expect, it } from 'vitest';
import { UNAVAILABLE_POLL_MS, WHATSAPP_POLL_MS, whatsAppPollInterval } from './use-whatsapp.js';

describe('how often the «Каналы» section asks for the state of WhatsApp', () => {
  it('asks often while the session is on its way, less often while WAHA does not answer', () => {
    expect(whatsAppPollInterval('STARTING')).toBe(WHATSAPP_POLL_MS);
    expect(whatsAppPollInterval('SCAN_QR_CODE')).toBe(WHATSAPP_POLL_MS);
    expect(whatsAppPollInterval('unavailable')).toBe(UNAVAILABLE_POLL_MS);
    expect(UNAVAILABLE_POLL_MS).toBeGreaterThan(WHATSAPP_POLL_MS);
  });

  it('does not ask on its own while the session works, is stopped or there is none', () => {
    expect(whatsAppPollInterval('WORKING')).toBe(false);
    expect(whatsAppPollInterval('STOPPED')).toBe(false);
    expect(whatsAppPollInterval('none')).toBe(false);
    expect(whatsAppPollInterval(undefined)).toBe(false);
  });
});
