import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileTooLargeError } from './file-storage.js';
import { LocalFileStorage } from './local-file-storage.js';

const chunks = (...parts: string[]) => Readable.from(parts.map((part) => Buffer.from(part)));

describe('files in a directory of the server', () => {
  let root: string;
  let storage: LocalFileStorage;
  const options = () => ({ maxBytes: 10, signal: new AbortController().signal });

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'amin-files-'));
    storage = new LocalFileStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes a file under its key, reads it back and removes it', async () => {
    expect(await storage.put('whatsapp/2026/10/abc-1', chunks('hello', ' you'), options())).toEqual(
      {
        size: 9,
      },
    );

    expect(await readFile(join(root, 'whatsapp/2026/10/abc-1'), 'utf8')).toBe('hello you');
    expect((await buffer(storage.read('whatsapp/2026/10/abc-1'))).toString()).toBe('hello you');
    await storage.remove('whatsapp/2026/10/abc-1');
    await storage.remove('whatsapp/2026/10/abc-1');
    expect(await readdir(join(root, 'whatsapp/2026/10'))).toEqual([]);
  });

  it('replaces a file written under the same key', async () => {
    await storage.put('a/b', chunks('first'), options());
    await storage.put('a/b', chunks('second'), options());

    expect(await readFile(join(root, 'a/b'), 'utf8')).toBe('second');
    expect(await readdir(join(root, 'a'))).toEqual(['b']);
  });

  it('keeps nothing of a file over the limit', async () => {
    const failure = await storage
      .put('a/big', chunks('12345', '67890', '1'), options())
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(FileTooLargeError);
    expect((failure as Error).message).toBe('the file is larger than 10 bytes');
    expect(await readdir(join(root, 'a'))).toEqual([]);
  });

  it('keeps nothing of a write that was aborted', async () => {
    const controller = new AbortController();
    async function* slow(): AsyncIterable<Uint8Array> {
      yield Buffer.from('12');
      controller.abort();
      await new Promise((resolve) => setTimeout(resolve, 10));
      yield Buffer.from('34');
    }

    await expect(
      storage.put('a/slow', slow(), { maxBytes: 10, signal: controller.signal }),
    ).rejects.toThrow();
    expect(await readdir(join(root, 'a'))).toEqual([]);
  });

  it.each(['../escape', '/absolute', 'a//b', 'A/b', 'a/b.txt', 'a/../b', '', 'a/'])(
    'refuses the key %j',
    async (key) => {
      await expect(storage.put(key, chunks('x'), options())).rejects.toThrow(
        'a file key must be lower-case letters, digits, - and /',
      );
      expect(() => storage.read(key)).toThrow();
    },
  );

  it('sweeps the temporary files of writes older than a moment, and nothing else', async () => {
    const day = 24 * 60 * 60_000;
    await mkdir(join(root, 'whatsapp/2026/10'), { recursive: true });
    const write = async (name: string, ageMs: number) => {
      const path = join(root, 'whatsapp/2026/10', name);
      await writeFile(path, 'x');
      const at = new Date(Date.now() - ageMs);
      await utimes(path, at, at);
    };
    await write('abc-1.0123456789ab.part', 2 * day);
    await write('abc-2.ba9876543210.part', 60_000);
    await write('abc-3', 2 * day);
    await write('notes.part', 2 * day);

    expect(await storage.sweep(new Date(Date.now() - day))).toBe(1);

    expect((await readdir(join(root, 'whatsapp/2026/10'))).sort()).toEqual([
      'abc-2.ba9876543210.part',
      'abc-3',
      'notes.part',
    ]);
  });

  it('sweeps nothing before anything was written', async () => {
    expect(await new LocalFileStorage(join(root, 'not-yet')).sweep(new Date())).toBe(0);
  });
});
