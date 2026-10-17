import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export interface ScryptParams {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}

/**
 * OWASP's recommendation for scrypt (N=2^16, r=8, p=2): about 64 MiB of memory and a quarter
 * of a second of CPU per verification on this project's hardware. Slow on purpose: it is what
 * makes a stolen table of hashes expensive to crack.
 */
export const PASSWORD_HASH_PARAMS: ScryptParams = { N: 65_536, r: 8, p: 2 };
const ALGORITHM = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/**
 * scrypt needs 128 · N · r bytes; with the parameters above that is 64 MiB. Node's default
 * limit is 32 MiB, so the limit is raised to twice what the current parameters need.
 * A stored hash that asks for more is refused rather than run.
 */
const MAX_MEMORY_BYTES = 128 * 1024 * 1024;

/**
 * Hashes a password for storage as `scrypt$N$r$p$<salt>$<key>` (salt and key in base64url).
 * The parameters travel with the hash, so they can be raised later without resetting
 * anyone's password: an old hash still verifies with its own parameters, and the next
 * password change writes the new ones.
 */
export async function hashPassword(
  password: string,
  params: ScryptParams = PASSWORD_HASH_PARAMS,
): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, params);
  return [ALGORITHM, params.N, params.r, params.p, encode(salt), encode(key)].join('$');
}

/**
 * True when `password` is the one `stored` was made from. False for a wrong password and for
 * a stored value this code cannot read or run (another algorithm, a damaged row, parameters
 * scrypt refuses): a hash that cannot be checked is a hash that does not match, never a crash.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (parsed === undefined) return false;
  let key: Buffer;
  try {
    key = await derive(password, parsed.salt, parsed.params);
  } catch {
    return false;
  }
  return key.length === parsed.key.length && timingSafeEqual(key, parsed.key);
}

/** A random password for an account an administrator creates: 20 URL-safe characters (120 bits). */
export function generatePassword(): string {
  return encode(randomBytes(15));
}

/**
 * At most this many derivations run at once (stage 6, part 3): each takes 64 MiB outside the heap,
 * and web has 512 MiB (compose.yaml) — the eight the thread pool would run at once
 * (UV_THREADPOOL_SIZE) are more than that. The others wait their turn, in order.
 */
export const SCRYPT_CONCURRENCY = 4;
let scryptRunning = 0;
const scryptWaiting: (() => void)[] = [];

async function oneAtATurn<T>(task: () => Promise<T>): Promise<T> {
  if (scryptRunning < SCRYPT_CONCURRENCY) scryptRunning += 1;
  else await new Promise<void>((resolve) => scryptWaiting.push(resolve));
  try {
    return await task();
  } finally {
    // The slot passes to the next one waiting, or is freed.
    const next = scryptWaiting.shift();
    if (next === undefined) scryptRunning -= 1;
    else next();
  }
}

function derive(password: string, salt: Buffer, params: ScryptParams): Promise<Buffer> {
  // Runs on the libuv thread pool, so a login does not block the event loop for a quarter second.
  return oneAtATurn(
    () =>
      new Promise((resolve, reject) => {
        scrypt(
          password.normalize('NFC'),
          salt,
          KEY_BYTES,
          { ...params, maxmem: MAX_MEMORY_BYTES },
          (error, key) => (error ? reject(error) : resolve(key)),
        );
      }),
  );
}

function parse(stored: string): { params: ScryptParams; salt: Buffer; key: Buffer } | undefined {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== ALGORITHM) return undefined;
  const [, n, r, p, salt, key] = parts as [string, string, string, string, string, string];
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  // What scrypt accepts (N a power of two above 1) and what this process is willing to spend
  // (memory strictly below the limit, r and p within sane bounds).
  const wellFormed =
    Number.isInteger(params.N) &&
    params.N > 1 &&
    (params.N & (params.N - 1)) === 0 &&
    Number.isInteger(params.r) &&
    params.r >= 1 &&
    params.r <= 32 &&
    Number.isInteger(params.p) &&
    params.p >= 1 &&
    params.p <= 16;
  if (!wellFormed || 128 * params.N * params.r >= MAX_MEMORY_BYTES) return undefined;
  return { params, salt: Buffer.from(salt, 'base64url'), key: Buffer.from(key, 'base64url') };
}

const encode = (bytes: Buffer): string => bytes.toString('base64url');
