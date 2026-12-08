import { describe, expect, it } from 'vitest';
import { systemWatchOptions } from '../system/system-watch-options.js';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const PING_KEY = 'pingkey_0123456789';

/** The variables of the alerts of the platform (stage 6, part 2): all three may be left out. */
describe('the variables of the alerts', () => {
  it('takes the host name of the panel in lower case; unset or empty — none', () => {
    expect(loadConfig({ DATABASE_URL, DOMAIN: 'Admin.Example.com' }).DOMAIN).toBe(
      'admin.example.com',
    );
    expect(loadConfig({ DATABASE_URL, DOMAIN: '' }).DOMAIN).toBeUndefined();
    expect(loadConfig({ DATABASE_URL }).DOMAIN).toBeUndefined();
  });

  it('refuses a host name with a scheme, a path, a port or a space', () => {
    for (const value of [
      'https://admin.example.com',
      'admin.example.com/api',
      'admin.example.com:443',
      'admin example.com',
    ]) {
      expect(() => loadConfig({ DATABASE_URL, DOMAIN: value })).toThrow(/DOMAIN/);
    }
  });

  it('holds the ping key as a secret, and never names its value', () => {
    const key = loadConfig({ DATABASE_URL, MONITOR_PING_KEY: PING_KEY }).MONITOR_PING_KEY;
    expect(key).toBeInstanceOf(Secret);
    expect(key?.reveal()).toBe(PING_KEY);
    expect(JSON.stringify({ key })).not.toContain(PING_KEY);
    expect(loadConfig({ DATABASE_URL, MONITOR_PING_KEY: '' }).MONITOR_PING_KEY).toBeUndefined();
    let message = '';
    try {
      loadConfig({ DATABASE_URL, MONITOR_PING_KEY: 'a key/with=odd&signs' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/MONITOR_PING_KEY/);
    expect(message).not.toContain('a key/with=odd&signs');
  });

  it('takes the status of the backups by an absolute path', () => {
    expect(
      loadConfig({ DATABASE_URL, BACKUP_STATUS_FILE: '/var/lib/amin/status/backups.json' })
        .BACKUP_STATUS_FILE,
    ).toBe('/var/lib/amin/status/backups.json');
    expect(() => loadConfig({ DATABASE_URL, BACKUP_STATUS_FILE: 'status/backups.json' })).toThrow(
      /BACKUP_STATUS_FILE/,
    );
  });

  it('takes the address of the browser of the night of Booking.com; unset or empty — none (stage 10, part 70)', () => {
    expect(
      loadConfig({ DATABASE_URL, BOOKING_BROWSER_WS: 'ws://browser:3000/' }).BOOKING_BROWSER_WS,
    ).toBe('ws://browser:3000/');
    expect(loadConfig({ DATABASE_URL, BOOKING_BROWSER_WS: '' }).BOOKING_BROWSER_WS).toBeUndefined();
    expect(loadConfig({ DATABASE_URL }).BOOKING_BROWSER_WS).toBeUndefined();
    for (const value of [
      'http://browser:3000/',
      'browser:3000',
      'ws://user:pw@browser:3000/',
      'ws://browser:3000/?token=1',
    ]) {
      expect(() => loadConfig({ DATABASE_URL, BOOKING_BROWSER_WS: value })).toThrow(
        /BOOKING_BROWSER_WS/,
      );
    }
  });

  it('watches the panel from outside by its domain, never the local stack', () => {
    const options = (env: Record<string, string>) =>
      systemWatchOptions(loadConfig({ DATABASE_URL, ...env }));
    expect(options({ DOMAIN: 'admin.example.com' }).publicUrl).toBe(
      'https://admin.example.com/api/health/ready',
    );
    expect(options({ DOMAIN: 'localhost' }).publicUrl).toBeUndefined();
    expect(options({}).publicUrl).toBeUndefined();
    expect(options({}).pingKey).toBeUndefined();
    expect(options({}).pingBaseUrl).toBe('https://hc-ping.com');
    expect(
      options({
        SUPPLIER_2_BASE_URL: 'https://booking.example.com',
        SUPPLIER_2_API_TOKEN: 'token',
        MEDIA_DIR: '/var/lib/amin/media',
      }),
    ).toMatchObject({ suppliers: [2], mediaDir: '/var/lib/amin/media', whatsapp: false });
  });
});
