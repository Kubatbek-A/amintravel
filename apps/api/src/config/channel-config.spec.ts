import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const KEY = 'test-webhook-key-0123456789abcdef0123';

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
});
