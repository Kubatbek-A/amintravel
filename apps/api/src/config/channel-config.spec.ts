import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const KEY = 'test-webhook-key-0123456789abcdef0123';
const API_KEY = 'test-waha-api-key-0123456789abcdef01234';

describe('the channel variables', () => {
  it('leaves the webhook key and the media directory unset by default and when empty', () => {
    for (const config of [
      loadConfig({ DATABASE_URL }),
      loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: '', MEDIA_DIR: '' }),
    ]) {
      expect(config.WAHA_WEBHOOK_HMAC_KEY).toBeUndefined();
      expect(config.MEDIA_DIR).toBeUndefined();
    }
  });

  it('holds the webhook key as a secret', () => {
    const config = loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: KEY });

    expect(config.WAHA_WEBHOOK_HMAC_KEY).toBeInstanceOf(Secret);
    expect(config.WAHA_WEBHOOK_HMAC_KEY?.reveal()).toBe(KEY);
    expect(JSON.stringify(config)).not.toContain(KEY);
  });

  it.each([
    ['short', 'short-key'],
    ['with a space', `${KEY} x`],
  ])('refuses a webhook key that is %s, without showing it', (_name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, WAHA_WEBHOOK_HMAC_KEY: value });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('WAHA_WEBHOOK_HMAC_KEY');
    expect(message).not.toContain(value);
  });

  it('takes an absolute media directory and refuses a relative one', () => {
    expect(loadConfig({ DATABASE_URL, MEDIA_DIR: '/var/lib/amin/media' }).MEDIA_DIR).toBe(
      '/var/lib/amin/media',
    );
    expect(() => loadConfig({ DATABASE_URL, MEDIA_DIR: 'media' })).toThrow(/MEDIA_DIR/);
  });

  it('leaves WAHA unconfigured by default, its webhooks going to the web service', () => {
    const config = loadConfig({ DATABASE_URL, WAHA_URL: '', WAHA_API_KEY: '' });

    expect(config.WAHA_URL).toBeUndefined();
    expect(config.WAHA_API_KEY).toBeUndefined();
    expect(config.WAHA_WEBHOOK_URL).toBe('http://web:3000/api/webhooks/whatsapp');
  });

  it('takes the address of WAHA as its origin, and its key as a secret', () => {
    const config = loadConfig({
      DATABASE_URL,
      WAHA_URL: 'http://waha:3000/',
      WAHA_API_KEY: API_KEY,
    });

    expect(config.WAHA_URL).toBe('http://waha:3000');
    expect(config.WAHA_API_KEY?.reveal()).toBe(API_KEY);
    expect(JSON.stringify(config)).not.toContain(API_KEY);
  });

  it.each([
    ['a path', 'http://waha:3000/api'],
    ['credentials', 'http://admin:secret@waha:3000'],
    ['a query', 'http://waha:3000/?x-api-key=1'],
    ['another scheme', 'ftp://waha:3000'],
  ])('refuses an address of WAHA with %s', (_name, value) => {
    expect(() => loadConfig({ DATABASE_URL, WAHA_URL: value, WAHA_API_KEY: API_KEY })).toThrow(
      /WAHA_URL/,
    );
  });

  it.each([
    ['WAHA_URL', { WAHA_URL: 'http://waha:3000' }, 'WAHA_API_KEY'],
    ['WAHA_API_KEY', { WAHA_API_KEY: API_KEY }, 'WAHA_URL'],
  ])('refuses %s without the other, naming it and showing no key', (_name, env, missing) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain(missing);
    expect(message).not.toContain(API_KEY);
  });

  it('refuses a short key of WAHA without showing it', () => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, WAHA_URL: 'http://waha:3000', WAHA_API_KEY: 'short' });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('WAHA_API_KEY');
    expect(message).not.toContain('short');
  });
});
