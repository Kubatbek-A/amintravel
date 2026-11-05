import { describe, expect, it } from 'vitest';
import { DEFAULT_INSTAGRAM_GRAPH_URL, instagramConfigOf, loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const APP_SECRET = '0123456789abcdef0123456789abcdef';
const VERIFY_TOKEN = 'verify-token-0123456789abcdef';
const ACCESS_TOKEN = 'IGAAtest-access-token-0123456789abcdef';
const INSTAGRAM = {
  INSTAGRAM_APP_SECRET: APP_SECRET,
  INSTAGRAM_VERIFY_TOKEN: VERIFY_TOKEN,
  INSTAGRAM_ACCESS_TOKEN: ACCESS_TOKEN,
  INSTAGRAM_ACCOUNT_ID: '17841400000000000',
};

function messageOf(env: Record<string, string>): string {
  try {
    loadConfig({ DATABASE_URL, ...env });
  } catch (error) {
    return (error as Error).message;
  }
  return '';
}

describe('the Instagram variables', () => {
  it('leave Instagram unconnected by default and when empty', () => {
    for (const config of [
      loadConfig({ DATABASE_URL }),
      loadConfig({
        DATABASE_URL,
        INSTAGRAM_APP_SECRET: '',
        INSTAGRAM_VERIFY_TOKEN: '',
        INSTAGRAM_ACCESS_TOKEN: '',
        INSTAGRAM_ACCOUNT_ID: '',
        INSTAGRAM_ALLOWED_USERNAMES: '',
        INSTAGRAM_GRAPH_URL: '',
      }),
    ]) {
      expect(instagramConfigOf(config)).toBeUndefined();
      expect(config.INSTAGRAM_ALLOWED_USERNAMES).toEqual([]);
    }
  });

  it('connect Instagram with all four, the secrets held as secrets and the default address', () => {
    const config = loadConfig({ DATABASE_URL, ...INSTAGRAM });
    const instagram = instagramConfigOf(config);

    expect(instagram?.appSecret).toBeInstanceOf(Secret);
    expect(instagram?.appSecret.reveal()).toBe(APP_SECRET);
    expect(instagram?.verifyToken.reveal()).toBe(VERIFY_TOKEN);
    expect(instagram?.accessToken.reveal()).toBe(ACCESS_TOKEN);
    expect(instagram?.accountId).toBe('17841400000000000');
    expect(instagram?.allowedUsernames).toEqual([]);
    expect(instagram?.graphUrl).toBe(DEFAULT_INSTAGRAM_GRAPH_URL);
    const printed = JSON.stringify(config);
    for (const secret of [APP_SECRET, VERIFY_TOKEN, ACCESS_TOKEN]) {
      expect(printed).not.toContain(secret);
    }
  });

  it('read the usernames in lower case, without @, spaces or repeats', () => {
    const config = loadConfig({
      DATABASE_URL,
      ...INSTAGRAM,
      INSTAGRAM_ALLOWED_USERNAMES: ' @Second.Account , third_one,,second.account ',
    });

    expect(instagramConfigOf(config)?.allowedUsernames).toEqual(['second.account', 'third_one']);
  });

  it('refuse a username of another form', () => {
    expect(messageOf({ INSTAGRAM_ALLOWED_USERNAMES: 'good, not good' })).toContain(
      'INSTAGRAM_ALLOWED_USERNAMES',
    );
  });

  it('take another address of the Graph API, without its trailing slash', () => {
    const config = loadConfig({
      DATABASE_URL,
      ...INSTAGRAM,
      INSTAGRAM_GRAPH_URL: 'https://graph.instagram.com/v27.0/',
    });

    expect(instagramConfigOf(config)?.graphUrl).toBe('https://graph.instagram.com/v27.0');
  });

  it.each([
    ['plain http', 'http://graph.facebook.com/v27.0'],
    ['a query', 'https://graph.facebook.com/v27.0?access_token=1'],
    ['credentials', 'https://user:pass@graph.facebook.com/v27.0'],
  ])('refuse an address of the Graph API with %s', (_name, value) => {
    expect(messageOf({ INSTAGRAM_GRAPH_URL: value })).toContain('INSTAGRAM_GRAPH_URL');
  });

  it.each(Object.keys(INSTAGRAM))('refuse the others without %s, showing no secret', (missing) => {
    const env: Record<string, string> = { ...INSTAGRAM };
    delete env[missing];
    const message = messageOf(env);

    expect(message).toContain(missing);
    for (const secret of [APP_SECRET, VERIFY_TOKEN, ACCESS_TOKEN]) {
      expect(message).not.toContain(secret);
    }
  });

  it.each([
    ['INSTAGRAM_VERIFY_TOKEN', 'short'],
    ['INSTAGRAM_VERIFY_TOKEN', 'with a space in it 0123456789'],
    ['INSTAGRAM_ACCESS_TOKEN', 'short'],
    ['INSTAGRAM_APP_SECRET', 'short'],
    ['INSTAGRAM_ACCOUNT_ID', 'kubat'],
  ])('refuse %s of another form, without showing it', (name, value) => {
    const message = messageOf({ ...INSTAGRAM, [name]: value });

    expect(message).toContain(name);
    expect(message).not.toContain(value);
  });
});
