import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';

describe('the WAHA client and redirects', () => {
  it('never follows a redirect, for a call or a file: the key would go where it points', async () => {
    const seen: RequestInit['redirect'][] = [];
    const fetchStub = ((_input: string | URL | Request, init: RequestInit = {}) => {
      seen.push(init.redirect);
      return Promise.resolve(
        new Response(JSON.stringify({ name: 'default', status: 'WORKING' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }) as typeof fetch;
    const client = new WahaClient({
      baseUrl: BASE,
      apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
      fetch: fetchStub,
    });
    const signal = AbortSignal.timeout(5_000);

    await client.session(signal);
    const file = await client.file(`${BASE}/api/files/default/3EB0AABB.jpeg`, signal);
    file?.stream.destroy();

    expect(seen).toEqual(['error', 'error']);
  });
});
