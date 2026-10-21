import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const signal = AbortSignal.timeout(5_000);

function fakeWaha(answers: Response[]) {
  const seen: { method: string; url: string }[] = [];
  const fetchStub = ((input: string | URL | Request, init: RequestInit = {}) => {
    seen.push({
      method: init.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
    });
    return Promise.resolve(answers.shift()!);
  }) as typeof fetch;
  const client = new WahaClient({
    baseUrl: BASE,
    apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
    fetch: fetchStub,
  });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The deletion of the session with WAHA's data of the number (stage 6, part 5). */
describe('the deletion of the session', () => {
  it('deletes the session, and takes one WAHA does not have for deleted', async () => {
    const { client, seen } = fakeWaha([json({}), json({ message: 'not found' }, 404)]);

    await client.deleteSession(signal);
    await client.deleteSession(signal);

    expect(seen).toEqual([
      { method: 'DELETE', url: `${BASE}/api/sessions/default` },
      { method: 'DELETE', url: `${BASE}/api/sessions/default` },
    ]);
  });

  it('fails by its operation and status when WAHA refuses', async () => {
    const { client } = fakeWaha([json({}, 500)]);

    await expect(client.deleteSession(signal)).rejects.toThrow(
      'WAHA could not delete the session: HTTP 500',
    );
  });
});
