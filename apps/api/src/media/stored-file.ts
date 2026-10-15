import type { FileStorage } from '../files/file-storage.js';
import { FileTooLargeError } from '../files/file-storage.js';

/**
 * The bytes of a stored file, at most `maxBytes` (FileTooLargeError past them): what the
 * recognition of speech sends goes in the body of one request, so it is read whole. A missing file
 * fails as the storage's read does (ENOENT for LocalFileStorage).
 */
export async function readStoredFile(
  storage: FileStorage,
  key: string,
  maxBytes: number,
): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of storage.read(key)) {
    const bytes = chunk as Buffer;
    size += bytes.length;
    if (size > maxBytes) throw new FileTooLargeError(maxBytes);
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}
