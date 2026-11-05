import { describe, expect, it } from 'vitest';
import { InstagramCallError } from './instagram-client.js';
import {
  InstagramSenders,
  SENDER_KNOWN_MS,
  SENDER_UNKNOWN_MS,
  SENDERS_MAX,
} from './instagram-senders.js';

function sendersOver(answer: (igsid: string) => Promise<string | undefined>) {
  const asked: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  let now = 1_000_000;
  const senders = new InstagramSenders(
    {
      usernameOf: (igsid) => {
        asked.push(igsid);
        return answer(igsid);
      },
    },
    { warn: (fields) => warnings.push(fields) },
    () => now,
  );
  return {
    senders,
    asked,
    warnings,
    later: (ms: number) => {
      now += ms;
    },
  };
}

describe('the senders of Instagram', () => {
  it('asks for a username once and remembers it for an hour', async () => {
    const { senders, asked, later } = sendersOver(() => Promise.resolve('second.account'));

    expect(await senders.usernameOf('1')).toBe('second.account');
    expect(await senders.usernameOf('1')).toBe('second.account');
    expect(asked).toEqual(['1']);
    later(SENDER_KNOWN_MS + 1);
    await senders.usernameOf('1');
    expect(asked).toEqual(['1', '1']);
  });

  it('asks once for lookups made at the same time', async () => {
    const { senders, asked } = sendersOver(() => Promise.resolve('second.account'));

    await Promise.all([senders.usernameOf('1'), senders.usernameOf('1')]);
    expect(asked).toEqual(['1']);
  });

  it('takes a failure for no username, counts it and logs its numbers only', async () => {
    const { senders, asked, warnings, later } = sendersOver(() =>
      Promise.reject(new InstagramCallError('read a profile', 400, 100, 33)),
    );

    expect(await senders.usernameOf('1234567890')).toBeUndefined();
    expect(await senders.usernameOf('1234567890')).toBeUndefined();
    expect(asked).toHaveLength(1);
    expect(senders.failures).toBe(1);
    expect(warnings).toEqual([{ status: 400, code: 100, failures: 1 }]);
    expect(JSON.stringify(warnings)).not.toContain('1234567890');
    later(SENDER_UNKNOWN_MS + 1);
    await senders.usernameOf('1234567890');
    expect(asked).toHaveLength(2);
  });

  it('remembers SENDERS_MAX senders at most, the oldest going first', async () => {
    const { senders, asked } = sendersOver((igsid) => Promise.resolve(`user${igsid}`));

    for (let n = 0; n <= SENDERS_MAX; n += 1) await senders.usernameOf(String(n));
    asked.length = 0;
    await senders.usernameOf(String(SENDERS_MAX));
    expect(asked).toEqual([]);
    await senders.usernameOf('0');
    expect(asked).toEqual(['0']);
  });
});
