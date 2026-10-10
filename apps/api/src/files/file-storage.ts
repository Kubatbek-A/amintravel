import type { Readable } from 'node:stream';

/**
 * Where the files of messages are kept (spec, section 2: an S3-compatible storage; until the owner
 * has one, a directory on the server — stage 3 plan, section 6). A key names a file and says
 * nothing of its content or its customer (`whatsapp/2026/10/<attachment id>`).
 */
export interface FileStorage {
  /**
   * Writes the bytes under `key`, replacing a file there, and gives their size. More than
   * `maxBytes` is refused (FileTooLargeError) and nothing is kept; an aborted `signal` stops the
   * write and keeps nothing either.
   */
  put(
    key: string,
    source: AsyncIterable<Uint8Array>,
    options: { maxBytes: number; signal: AbortSignal },
  ): Promise<{ size: number }>;
  /** The bytes of the file under `key`. */
  read(key: string): Readable;
  /** Removes the file under `key`; nothing when there is none. */
  remove(key: string): Promise<void>;
  /**
   * Removes what writes left half-done before `before` (a worker killed in the middle of a `put`:
   * its temporary file stays) and says how many. Whole files are never touched. A storage that
   * leaves nothing half-done has none.
   */
  sweep?(before: Date): Promise<number>;
}

/** The file storage of the process; null when none is configured (`MEDIA_DIR` unset). */
export const FILE_STORAGE = Symbol('FILE_STORAGE');

/** A file over the limit of a put: nothing of it was kept. */
export class FileTooLargeError extends Error {
  override readonly name = 'FileTooLargeError';

  constructor(readonly maxBytes: number) {
    super(`the file is larger than ${maxBytes} bytes`);
  }
}
