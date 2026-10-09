import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type FileStorage, FileTooLargeError } from './file-storage.js';

/** Lower-case letters, digits and dashes, in parts separated by single slashes. */
const KEY = /^[a-z0-9-]{1,100}(?:\/[a-z0-9-]{1,100}){0,5}$/;

/**
 * FileStorage in a directory of the server (`MEDIA_DIR`). A file is written next to its place under
 * a temporary name and renamed into it once complete, so a reader never sees half a file and two
 * writes of one key leave one whole file. Keys are checked: nothing outside the directory is ever
 * named.
 */
export class LocalFileStorage implements FileStorage {
  constructor(private readonly root: string) {}

  async put(
    key: string,
    source: AsyncIterable<Uint8Array>,
    options: { maxBytes: number; signal: AbortSignal },
  ): Promise<{ size: number }> {
    const path = this.#path(key);
    await mkdir(dirname(path), { recursive: true });
    const partial = `${path}.${randomBytes(6).toString('hex')}.part`;
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > options.maxBytes) done(new FileTooLargeError(options.maxBytes));
        else done(null, chunk);
      },
    });
    try {
      await pipeline(source, limit, createWriteStream(partial), { signal: options.signal });
      await rename(partial, path);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    return { size };
  }

  read(key: string): Readable {
    return createReadStream(this.#path(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  #path(key: string): string {
    if (!KEY.test(key)) throw new Error('a file key must be lower-case letters, digits, - and /');
    return join(this.root, key);
  }
}
