import { text } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const KEY = 'test-waha-api-key-0123456789abcdef01234';
const CHAT = '996555000001@c.us';
const PICTURE = 'https://pps.whatsapp.net/v/t61.24694-24/1234_n.jpg?oh=x&oe=y';
const signal = AbortSignal.timeout(5_000);

interface Seen {
  url: string;
  headers: Record<string, string>;
}

/** WAHA, and WhatsApp's host of pictures, as one function: answers in turn, records each request. */
function fakeWaha(answers: Response[]) {
  const seen: Seen[] = [];
  const fetchStub = ((input: string | URL | Request, init: RequestInit = {}) => {
    seen.push({
      url: input instanceof Request ? input.url : input.toString(),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
    });
    const answer = answers.shift();
    if (answer === undefined) return Promise.reject(new Error('no answer left'));
    return Promise.resolve(answer);
  }) as typeof fetch;
  const client = new WahaClient({ baseUrl: BASE, apiKey: new Secret(KEY), fetch: fetchStub });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const jpeg = (body: string, type = 'image/jpeg', status = 200) =>
  new Response(body, { status, headers: { 'content-type': type } });

/** What WhatsApp says of a listed contact's profile (stage 3, live fixes). */
describe('the WAHA client and the profile of a contact', () => {
  it('reads the names of a contact, cleaned, and none of a contact WAHA does not know', async () => {
    const { client, seen } = fakeWaha([
      json({ id: CHAT, name: '  Айгуль\u200b  турагент ', pushname: 'Aigul\n' }),
      json({ id: CHAT, name: null }),
      json({}, 404),
    ]);

    expect(await client.contact(CHAT, signal)).toEqual({
      name: 'Айгуль турагент',
      pushName: 'Aigul',
    });
    expect(await client.contact(CHAT, signal)).toEqual({ name: null, pushName: null });
    expect(await client.contact(CHAT, signal)).toBeNull();
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe('/api/contacts');
    expect(Object.fromEntries(url.searchParams)).toEqual({ contactId: CHAT, session: 'default' });
  });

  it('keeps the joiner of a compound emoji in a name, and drops the other invisible characters', async () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    const { client } = fakeWaha([
      json({ id: CHAT, name: `${family}\u200B\u202E Mama`, pushname: null }),
    ]);

    expect(await client.contact(CHAT, signal)).toEqual({ name: `${family} Mama`, pushName: null });
  });

  it('reads the address of a profile picture from the cache of WAHA, none when hidden', async () => {
    const { client, seen } = fakeWaha([
      json({ profilePictureURL: PICTURE }),
      json({ profilePictureURL: null }),
      json({ profilePictureURL: '' }),
    ]);

    expect(await client.profilePictureUrl(CHAT, signal)).toBe(PICTURE);
    expect(await client.profilePictureUrl(CHAT, signal)).toBeNull();
    expect(await client.profilePictureUrl(CHAT, signal)).toBeNull();
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe('/api/contacts/profile-picture');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      contactId: CHAT,
      session: 'default',
      refresh: 'false',
    });
  });

  it('fetches a JPEG from WhatsApp itself, without the key of WAHA', async () => {
    const { client, seen } = fakeWaha([jpeg('photo')]);

    const picture = await client.picture(PICTURE, signal);

    expect(await text(picture!.stream)).toBe('photo');
    expect(seen).toEqual([{ url: PICTURE, headers: { accept: 'image/jpeg' } }]);
  });

  it('gives no picture for an expired address or another kind of file', async () => {
    const { client } = fakeWaha([jpeg('', 'text/html', 403), jpeg('<svg/>', 'image/svg+xml')]);

    expect(await client.picture(PICTURE, signal)).toBeNull();
    expect(await client.picture(PICTURE, signal)).toBeNull();
  });

  it('fetches no picture from anywhere but WhatsApp, over https', async () => {
    const { client, seen } = fakeWaha([]);

    for (const url of [
      'http://pps.whatsapp.net/a.jpg',
      'https://evil.example/a.jpg',
      'https://whatsapp.net.evil.example/a.jpg',
      'https://pps.whatsapp.net:8443/a.jpg',
      `${BASE}/api/files/a.jpg`,
      'not an address',
    ]) {
      await expect(client.picture(url, signal)).rejects.toThrow(
        'WAHA could not fetch a picture WhatsApp did not give',
      );
    }
    expect(seen).toEqual([]);
  });
});
