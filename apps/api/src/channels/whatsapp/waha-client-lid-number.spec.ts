import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const LID = '123456789012345';
const signal = AbortSignal.timeout(5_000);

/** WAHA as a function of the order of its answers, recording the addresses asked. */
function fakeWaha(answers: Response[]) {
  const urls: string[] = [];
  const fetchStub = ((input: string | URL | Request) => {
    urls.push(input instanceof Request ? input.url : input.toString());
    return Promise.resolve(answers.shift()!);
  }) as typeof fetch;
  const client = new WahaClient({
    baseUrl: BASE,
    apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
    fetch: fetchStub,
  });
  return { client, urls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The number of a LID (stage 6, part 5: a customer «Отвечать всем» admits by a LID alone). */
describe('the number of a LID', () => {
  it('is the number WAHA gives for it, or none when WAHA knows none', async () => {
    const { client, urls } = fakeWaha([
      json({ lid: `${LID}@lid`, pn: '996555000111@c.us' }),
      json({ lid: `${LID}@lid`, pn: null }),
      json({}, 404),
      json({ lid: `${LID}@lid`, pn: '120363012345678901@g.us' }),
    ]);

    expect(await client.numberOfLid(LID, signal)).toBe('996555000111');
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    // Anything but a person's number is none.
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(urls[0]).toBe(`${BASE}/api/default/lids/${LID}%40lid`);
  });

  it('fails without the LID in its message when WAHA does not answer', async () => {
    const { client } = fakeWaha([json({ message: `no ${LID}` }, 500)]);

    await expect(client.numberOfLid(LID, signal)).rejects.toThrow(
      'WAHA could not find the number of a LID: HTTP 500',
    );
  });
});
